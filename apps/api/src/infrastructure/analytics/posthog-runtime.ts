import { createHash, randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  DEFAULT_POSTHOG_LOGS_SAMPLE_RATE,
  POSTHOG_EXCEPTION_AUTOCAPTURE,
  SENTRY_ERROR_CORRELATED_EVENT,
  formatSampleRateWarning,
  parseSampleRate,
  pickSentryErrorCorrelatedProperties,
} from '@repo/observability';
import type { AnalyticsEvent } from '@repo/validation';
import * as Sentry from '@sentry/nestjs';
import { CaptureError, PostHog, type EventMessage } from 'posthog-node';
import type { IAnalyticsProvider } from '#domain/adapters/analytics.interface';
import { NoopAnalyticsProvider } from './noop-analytics.provider';
import { parsePosthogConfig, type PosthogConfig } from './posthog-config';
import type { PosthogFetch } from './posthog-transport';
import { logThrowable } from '../observability/log-throwable';
import { getRequestId } from '../observability/request-als';

/** posthog-node 6 sends every analytics event here (capture v1). */
const CAPTURE_PATH = '/i/v1/analytics/events';

/**
 * Properties the SDK itself sets before `beforeSend` runs (posthog-node 6;
 * 5.x added them after the hook). The sentry-error-correlated allowlist keeps
 * them, because `$geoip_disable` is what `disableGeoip: true` sends: stripping
 * it would let PostHog geolocate the event from the API host's IP.
 */
const SDK_SET_PROPERTIES = [
  '$geoip_disable',
  '$lib',
  '$lib_version',
  '$is_server',
] as const;

export interface SanitizedLogRecord {
  body: string;
  severity: 'INFO' | 'WARN' | 'ERROR';
  attributes: Record<string, string | number | boolean>;
}

export interface PosthogRuntimeOptions {
  config: PosthogConfig;
  /**
   * Which deployment sends: `production`, `staging` or `development`. Staging
   * and production share one PostHog project (Paul, 2026-12-02), so every
   * event carries it as `environment` and every log batch as the
   * `deployment.environment` resource attribute.
   */
  environment?: PosthogEnvironment;
  fetch?: PosthogFetch;
  flushAt?: number;
  flushInterval?: number;
  fetchRetryCount?: number;
  fetchRetryDelay?: number;
  disableCompression?: boolean;
  logsSampleRate?: number;
}

export type PosthogEnvironment = 'production' | 'staging' | 'development';

/**
 * One PostHog Node client for the process: product events and sanitized
 * logs. Init once. No-op without a valid project key.
 *
 * Do **not** install `@opentelemetry/sdk-node` here. Sentry owns the API's
 * tracing, and a second tracer's spans would never reach it. Logs are an independent HTTP transform to
 * `{host}/i/v1/logs`, not a pipe from Render stdout and not a second OTEL SDK.
 */
export class PosthogRuntime {
  private readonly logger = new Logger(PosthogRuntime.name);
  private readonly client: PostHog;
  private readonly logQueue: SanitizedLogRecord[] = [];
  private logTimer: ReturnType<typeof setTimeout> | undefined;
  private shuttingDown = false;
  /**
   * Last HTTP status from a capture call. `captureImmediate` resolves whether
   * or not the event was delivered, so forget cannot treat "the promise
   * settled" as an ack.
   */
  private lastCaptureHttpStatus: number | undefined;
  /**
   * Event uuids posthog-node reported lost through `'error'`: dropped inside
   * a 2xx (capture v1 answers per event), dropped locally, or unsent when
   * retries ran out. Only forget's own uuid is ever added.
   */
  private readonly lostForgetUuids = new Set<string>();
  private pendingForgetUuid: string | undefined;

  readonly analytics: IAnalyticsProvider;

  constructor(private readonly options: PosthogRuntimeOptions) {
    const userFetch = options.fetch ?? defaultFetch;
    const trackedFetch: PosthogFetch = async (url, init) => {
      const response = await userFetch(url, init);
      if (url.includes(CAPTURE_PATH)) {
        this.lastCaptureHttpStatus = response.status;
      }
      return response;
    };

    this.client = new PostHog(options.config.apiKey, {
      host: options.config.host,
      fetch: trackedFetch,
      flushAt: options.flushAt ?? 20,
      flushInterval: options.flushInterval ?? 10_000,
      fetchRetryCount: options.fetchRetryCount ?? 3,
      fetchRetryDelay: options.fetchRetryDelay ?? 3_000,
      disableCompression: options.disableCompression ?? false,
      disableGeoip: true,
      enableExceptionAutocapture: POSTHOG_EXCEPTION_AUTOCAPTURE,
      enableLocalEvaluation: false,
      preloadFeatureFlags: false,
      disableRemoteConfig: true,
      disableSurveys: true,
      sendFeatureFlagEvent: false,
      beforeSend: (event) => this.beforeSend(event),
    });
    // With a listener attached the SDK no longer logs its own one-line
    // warning per lost batch, so this logs the same counts (never event
    // content or uuids) and records a lost forget sentinel.
    this.client.on('error', (error: unknown) => this.onCaptureError(error));
    this.analytics = new PosthogAnalyticsProvider(this);
  }

  get environment(): PosthogEnvironment {
    return this.options.environment ?? 'development';
  }

  get logsSampleRate(): number {
    return this.options.logsSampleRate ?? DEFAULT_POSTHOG_LOGS_SAMPLE_RATE;
  }

  /**
   * An event with groups is person-processed, because PostHog links a group
   * only on such an event; its distinct id is the user pseudonym the client
   * identifies with, so it lands on the same person. Every other event stays
   * personless (`$process_person_profile: false`): PostHog still attributes
   * it to an identified person with that distinct id, without creating or
   * updating one (`spec/behavior/observability.md` § Correlation schema).
   */
  captureEvent(event: AnalyticsEvent): void {
    const groups =
      event.groups && Object.keys(event.groups).length > 0
        ? { ...event.groups }
        : undefined;
    this.client.capture({
      distinctId: event.distinctId,
      event: event.name,
      properties: { ...(event.properties ?? {}) },
      ...(groups ? { groups } : { options: { process_person_profile: false } }),
      sendFeatureFlags: false,
    });
  }

  /**
   * Account-deletion sentinel. Waits for the batch ack (unlike captureEvent)
   * because the auth delete gates on this boolean.
   *
   * `posthog-node`'s `captureImmediate` awaits the wire but resolves on
   * failure too. Delivery is a 2xx from the capture endpoint after retries
   * and no `'error'` naming this event's uuid: capture v1 can drop one event
   * inside a 2xx answer (a quota, an invalid option), and the SDK reports
   * that, a local drop, or an exhausted retry before the call resolves.
   */
  async forget(distinctId: string): Promise<boolean> {
    const uuid = randomUUID();
    this.lastCaptureHttpStatus = undefined;
    this.pendingForgetUuid = uuid;
    try {
      await this.client.captureImmediate({
        distinctId,
        event: 'account-deleted',
        uuid,
        options: { process_person_profile: false },
        sendFeatureFlags: false,
      });
      return (
        !this.lostForgetUuids.has(uuid) &&
        this.lastCaptureHttpStatus !== undefined &&
        this.lastCaptureHttpStatus >= 200 &&
        this.lastCaptureHttpStatus < 300
      );
    } catch (error) {
      logThrowable(this.logger, 'warn', 'PostHog forget flush failed', error);
      return false;
    } finally {
      this.pendingForgetUuid = undefined;
      this.lostForgetUuids.delete(uuid);
    }
  }

  private onCaptureError(error: unknown): void {
    if (!(error instanceof CaptureError)) {
      this.logger.warn('PostHog client reported a non-capture error');
      return;
    }
    const lost = [
      ...error.drops.map((drop) => drop.uuid),
      ...error.retryExhausted,
    ];
    const forgetUuid = this.pendingForgetUuid;
    if (forgetUuid && lost.includes(forgetUuid)) {
      this.lostForgetUuids.add(forgetUuid);
    }
    const reasons = [
      ...new Set(error.drops.map((drop) => String(drop.details ?? 'unknown'))),
    ];
    this.logger.warn(
      `PostHog did not deliver ${lost.length} event(s) to ${error.endpoint}` +
        (error.drops.length > 0
          ? ` (${error.drops.length} dropped: ${reasons.join(', ')})`
          : '') +
        (error.retryExhausted.length > 0
          ? ` (${error.retryExhausted.length} unsent after retries)`
          : '') +
        (error.requestId ? ` request ${error.requestId}` : ''),
    );
  }

  captureSentryErrorCorrelated(
    distinctId: string,
    properties: Record<string, unknown>,
  ): void {
    this.client.capture({
      distinctId,
      event: SENTRY_ERROR_CORRELATED_EVENT,
      properties: pickSentryErrorCorrelatedProperties(properties),
      options: { process_person_profile: false },
      sendFeatureFlags: false,
    });
  }

  enqueueSanitizedLog(record: SanitizedLogRecord): void {
    if (this.shuttingDown) return;
    if (!this.sampleLog()) return;
    this.logQueue.push(record);
    if (this.logQueue.length >= 20) {
      void this.flushLogs();
      return;
    }
    if (!this.logTimer) {
      this.logTimer = setTimeout(() => {
        this.logTimer = undefined;
        void this.flushLogs();
      }, 1_000);
    }
  }

  /**
   * The sampling verdict for one log record. `shouldSample` is deterministic
   * in its key, so the key must identify an occurrence, never a class of
   * records: a key composed from the record's own fields (`push_delivery:
   * billing:1:0`, `GET:/v1/members:404`) keeps or drops that whole class
   * forever instead of sampling it (#2374). The request id is the key, so a
   * request's records share one verdict; a record with no request (or an
   * empty inbound `x-request-id`) gets a fresh key and is sampled on its own.
   * Callers never choose the key. The HTTP client still can: the request id
   * honours an inbound `x-request-id`, so a client that pins one gets one
   * verdict for all its records (#2737).
   */
  private sampleLog(): boolean {
    const rate = this.logsSampleRate;
    if (rate >= 1) return true;
    return shouldSample(getRequestId() || randomUUID(), rate);
  }

  async flush(): Promise<void> {
    // capture() enqueues via prepareEventMessage (microtasks). flush() does
    // not join that queue — only shutdown() does. Yield so a pending item is
    // in the buffer before we drain it. Product capture must still return
    // before this runs; only explicit flush/shutdown wait.
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 0);
    });
    await this.flushLogs();
    await this.client.flush();
  }

  async shutdown(timeoutMs = 5_000): Promise<void> {
    this.shuttingDown = true;
    if (this.logTimer) {
      clearTimeout(this.logTimer);
      this.logTimer = undefined;
    }
    await this.flushLogs();
    await Promise.resolve(this.client.shutdown(timeoutMs));
  }

  /**
   * Every event leaves with the deployment's `environment`, set last so an
   * event's own properties can't claim another one.
   */
  private beforeSend(event: EventMessage | null): EventMessage | null {
    const next = this.dropOrSanitize(event);
    if (!next) return null;
    return {
      ...next,
      properties: {
        ...((next.properties ?? {}) as Record<string, unknown>),
        environment: this.environment,
      },
    };
  }

  private dropOrSanitize(event: EventMessage | null): EventMessage | null {
    if (!event) return null;
    if (event.event === '$exception') return null;
    if (event.event === SENTRY_ERROR_CORRELATED_EVENT) {
      const props: Record<string, unknown> = {
        ...((event.properties ?? {}) as Record<string, unknown>),
      };
      const next: Record<string, unknown> = {
        ...pickSentryErrorCorrelatedProperties(props),
      };
      for (const key of SDK_SET_PROPERTIES) {
        if (key in props) next[key] = props[key];
      }
      // Spread keeps `options` (process_person_profile): a rebuilt message
      // without it would be sent person-processed (posthog-node 6).
      return { ...event, properties: next };
    }
    return event;
  }

  private async flushLogs(): Promise<void> {
    if (this.logTimer) {
      clearTimeout(this.logTimer);
      this.logTimer = undefined;
    }
    if (this.logQueue.length === 0) return;
    const batch = this.logQueue.splice(0, this.logQueue.length);
    const url = `${this.options.config.host}/i/v1/logs`;
    const payload = JSON.stringify(buildOtlpLogs(batch, this.environment));
    const fetchFn = this.options.fetch ?? defaultFetch;
    const retries = this.options.fetchRetryCount ?? 3;
    const delay = this.options.fetchRetryDelay ?? 0;
    for (let attempt = 0; attempt <= retries; attempt += 1) {
      try {
        const res = await fetchFn(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${this.options.config.apiKey}`,
          },
          body: payload,
        });
        if (res.status >= 200 && res.status < 400) return;
      } catch {
        // retry then drop — logs must not block the request
      }
      if (attempt < retries && delay > 0) {
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
    this.logger.warn(
      `Dropped ${batch.length} sanitized PostHog log record(s) after retries`,
    );
  }
}

@Injectable()
export class PosthogAnalyticsProvider implements IAnalyticsProvider {
  private readonly logger = new Logger(PosthogAnalyticsProvider.name);

  constructor(private readonly runtime: PosthogRuntime) {}

  capture(event: AnalyticsEvent): Promise<void> {
    try {
      this.runtime.captureEvent(event);
    } catch (error) {
      logThrowable(
        this.logger,
        'warn',
        'PostHog capture enqueue failed',
        error,
      );
    }
    return Promise.resolve();
  }

  forget(distinctId: string): Promise<boolean> {
    return this.runtime.forget(distinctId);
  }
}

class DisabledPosthogRuntime {
  readonly analytics = new NoopAnalyticsProvider();

  captureSentryErrorCorrelated(): void {}
  enqueueSanitizedLog(): void {}
  async flush(): Promise<void> {}
  async shutdown(): Promise<void> {}
}

export type ActivePosthogRuntime = PosthogRuntime | DisabledPosthogRuntime;

let singleton: ActivePosthogRuntime | null = null;

export async function resetPosthogRuntimeForTests(): Promise<void> {
  const current = singleton;
  singleton = null;
  if (current) {
    await current.shutdown(1_000);
  }
}

export async function shutdownPosthogRuntime(): Promise<void> {
  const current = singleton;
  singleton = null;
  if (current) await current.shutdown();
}

export function startPosthogRuntime(
  options: PosthogRuntimeOptions,
): PosthogRuntime {
  const runtime = new PosthogRuntime(options);
  singleton = runtime;
  return runtime;
}

/**
 * Bind the process-wide runtime from env. Idempotent. Missing / blank /
 * malformed credentials leave a disabled runtime so callers can no-op.
 */
export function ensurePosthogRuntime(
  config: ConfigService,
  extras?: Partial<PosthogRuntimeOptions>,
): ActivePosthogRuntime {
  if (singleton) return singleton;

  const parsed = parsePosthogConfig({
    POSTHOG_API_KEY: config.get<string>('POSTHOG_API_KEY'),
    POSTHOG_HOST: config.get<string>('POSTHOG_HOST'),
  });

  if (!parsed.config) {
    singleton = new DisabledPosthogRuntime();
    return singleton;
  }

  const logsSample = parseSampleRate(
    config.get<string>('POSTHOG_LOGS_SAMPLE_RATE'),
    DEFAULT_POSTHOG_LOGS_SAMPLE_RATE,
  );
  const warning = formatSampleRateWarning(
    'POSTHOG_LOGS_SAMPLE_RATE',
    logsSample,
  );
  if (warning) {
    Logger.warn(warning, 'PosthogRuntime');
  }

  const runtime = new PosthogRuntime({
    config: parsed.config,
    logsSampleRate: logsSample.value,
    ...extras,
  });
  singleton = runtime;
  return runtime;
}

export function captureSentryErrorCorrelated(
  distinctId: string,
  properties: Record<string, unknown>,
): void {
  try {
    singleton?.captureSentryErrorCorrelated(distinctId, properties);
  } catch {
    // Never fail the HTTP response because the marker could not be queued.
  }
}

export function enqueueSanitizedLog(record: SanitizedLogRecord): void {
  try {
    singleton?.enqueueSanitizedLog(record);
  } catch {
    // Operational log export must never affect the request.
  }
}

export function shouldSample(key: string, rate: number): boolean {
  if (rate >= 1) return true;
  if (rate <= 0) return false;
  const digest = createHash('sha256').update(key).digest();
  const n = digest.readUInt32BE(0) / 0x1_0000_0000;
  return n < rate;
}

function buildOtlpLogs(
  records: SanitizedLogRecord[],
  environment: PosthogEnvironment,
): Record<string, unknown> {
  const now = BigInt(Date.now()) * 1_000_000n;
  return {
    resourceLogs: [
      {
        resource: {
          attributes: [
            {
              key: 'service.name',
              value: { stringValue: 'frapp-api' },
            },
            {
              key: 'deployment.environment',
              value: { stringValue: environment },
            },
          ],
        },
        scopeLogs: [
          {
            logRecords: records.map((record, index) => ({
              timeUnixNano: (now + BigInt(index)).toString(),
              severityText: record.severity,
              body: { stringValue: record.body },
              attributes: Object.entries(record.attributes).map(
                ([key, value]) => ({
                  key,
                  value:
                    typeof value === 'number'
                      ? { doubleValue: value }
                      : typeof value === 'boolean'
                        ? { boolValue: value }
                        : { stringValue: String(value) },
                }),
              ),
            })),
          },
        ],
      },
    ],
  };
}

/**
 * The real network path for every PostHog upload (events and logs), run with
 * Sentry tracing suppressed. Without it Sentry's fetch instrumentation turned
 * each log flush, which a timer starts outside any request, into its own
 * `POST /i/v1/logs` transaction: 98k of them in the week to 2026-11-11, about
 * a third of every span the org accepted on Sentry's free plan, and all of
 * them about telemetry rather than about a member's request. Suppression also
 * drops the upload's fetch breadcrumb. Exported for its spec.
 */
export const defaultFetch: PosthogFetch = (url, options) =>
  Sentry.suppressTracing(async () => {
    const response = await fetch(url, {
      method: options.method,
      headers: options.headers,
      body: options.body,
      signal: options.signal,
      // posthog-node 6 follows capture redirects itself and needs a 3xx back
      // unchanged.
      redirect: options.redirect,
    });
    return {
      status: response.status,
      text: () => response.text(),
      json: () => response.json() as Promise<unknown>,
      headers: {
        get: (name: string) => response.headers.get(name),
      },
    };
  });
