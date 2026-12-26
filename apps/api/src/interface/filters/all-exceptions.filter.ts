import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { LanguageModelError } from '#domain/adapters/language-model.interface';
import { errorCodeOf, errorMessagesOf } from '#domain/utils/error-code';
import { DomainError } from '#domain/errors/domain-error';
import { httpExceptionFor } from './domain-error-status';
import * as Sentry from '@sentry/nestjs';
import type { SeverityLevel } from '@sentry/nestjs';
import {
  httpStatusClass,
  isPseudonymHex,
  trustedWord,
} from '@repo/observability';
import type { ApiErrorResponseDto } from '../dtos/api-error.dto';
import type { RequestContext } from '../types/request-context.types';
import { forwardedCount } from '../middleware/proxy-chain-tripwire.middleware';
import {
  isQuiet,
  routePathOf,
  routeTemplateOf,
} from '../middleware/request-trips.middleware';
import { pathOnly } from '../utils/path-only';
import { getRequestId } from '../../infrastructure/observability/request-als';
import {
  pseudonymizeChapterId,
  pseudonymizeIp,
  pseudonymizeUserId,
} from '../../infrastructure/observability/pseudonyms';
import {
  authFailureAttributes,
  authFailureFields,
  buildSecurityEvent,
  securityEventKind,
  type AuthFailureContext,
  type AuthFailureDetail,
} from '../../infrastructure/observability/security-events';
import {
  CLIENT_VERSION_HEADER,
  clientVersionForLog,
} from '#domain/constants/client-version';
import { authFailureDetail } from '../guards/auth-rejected.exception';
import { clientAddress } from '../guards/custom-throttler.guard';
import { requestApp } from '../http/request-app';
import { AuthFailureSpikeDetector } from '../../infrastructure/observability/auth-failure-spike';
import { toReportableError } from '../../infrastructure/observability/reportable-error';
import { logThrowable } from '../../infrastructure/observability/log-throwable';
import { reportSwallowed } from '../../infrastructure/observability/report-swallowed';
import { captureSentryErrorCorrelated } from '../../infrastructure/analytics/posthog-runtime';
import { noteOnRow } from '../../infrastructure/observability/request-trips';
import {
  isRecordingOff,
  neverFails,
  record,
} from '../../infrastructure/observability/rows';
import { thrownAt } from '../../infrastructure/observability/thrown-at';
import { readDeployedCommit } from '../../infrastructure/observability/deployed-commit';

/**
 * The message a client should see, preserving whatever Nest actually built.
 *
 * `HttpException.message` is a *string* by construction: `initMessage()` uses
 * the response's `message` only when it is itself a string, and otherwise falls
 * back to the humanized class name. `ValidationPipe` builds its response with
 * `message` as an **array** of per-field failures, so every validation error
 * reaching this filter used to be flattened to the literal string
 * "Bad Request Exception" (fixed in #1312): the field detail was assembled,
 * attached to the exception, and then dropped one line before serialisation.
 * Reading the response object first keeps the array intact; `errorMessagesOf`
 * is that read, shared with the services that report a refusal as data (#6583).
 *
 * Structured throws are unaffected: `ForbiddenException({ code, message })`
 * carries a string `message`. Its `code` travels separately, through
 * {@link extractCode}.
 */
function extractMessage(exception: HttpException): string | string[] {
  return errorMessagesOf(exception.getResponse()) ?? exception.message;
}

/**
 * The structured `code` a client can branch on, or `undefined` (#1020).
 *
 * A throw opts in by passing an object that carries one:
 * `new NotAllowedError({ code: 'chapter.module.disabled', message })`.
 * Only a non-empty string counts, so a numeric or blank `code` leaves the key
 * off the body rather than sending a value no client could match.
 *
 * Only a refusal is read, as the Nest exception it is or stands for. A raw
 * error that reaches this filter as a 500 can carry a `code` of its own
 * (PostgREST's `{ code: '23505', … }`, Node's `ECONNRESET`), and that one names
 * an implementation detail, not a refusal, so it stays in the server log.
 */
function extractCode(exception: HttpException): string | undefined {
  return errorCodeOf(exception.getResponse());
}

/**
 * The single seam for error-shaped observability (issues #846, #481).
 *
 * Every denial the API issues — 401 from the auth guard, 403 from a guard or a
 * service, 429 from the throttler or a service's own limit — arrives here,
 * so the refusal's own facts are recorded here and nowhere else.
 *
 * Three behaviors, by status class:
 *
 *  - **401 / 403 / 429** → a `warn`-level `security_event` line, the same
 *    facts on the request's row, plus (401 only) the sliding-window spike
 *    detector.
 *  - **>= 500** → the existing `error` log, and now `Sentry.captureException`,
 *    which nothing previously called, sent through `reportSwallowed`.
 *    `beforeSend` (built in `sentry-options.ts`) does the PII scrubbing; the
 *    capture context built here carries only pre-pseudonymized ids. There is
 *    no scope fork, so a tag set on the current scope would reach other
 *    events.
 *    `@SentryExceptionCaptured` / `SentryGlobalFilter` are deliberately not
 *    used: they would `captureException` the raw value (a non-Error
 *    throwable, such as a bare `{ code, message, details }` record, becomes
 *    `[object Object]`) and double-report every 5xx this filter already sends
 *    through `toReportableError`.
 *  - **Every status** → the response body, one `ApiErrorResponseDto`. Its
 *    contract, `code` included, is `spec/architecture/README.md` § 10.
 *
 * A `DomainError` from a service (`domain/errors/domain-error.ts`) is read
 * through the Nest exception it stands for (`domain-error-status.ts`), so it
 * takes every branch above exactly as that exception would.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('ExceptionFilter');

  /**
   * The detector is constructor-injected with a default so the filter stays
   * zero-arg constructible — `main.ts` builds it with `new`, outside the Nest
   * container, and tests need to supply a deterministic one.
   */
  constructor(
    private readonly spikeDetector = new AuthFailureSpikeDetector(),
  ) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<{
      headersSent?: boolean;
      writableEnded?: boolean;
      destroyed?: boolean;
      status: (code: number) => { json: (body: unknown) => void };
    }>();
    const request = ctx.getRequest<RequestContext>();
    const requestId = request.requestId ?? getRequestId() ?? 'unknown';

    // The caller went away before the provider finished: write no error log,
    // send nothing to Sentry, and do not write to a closed response. An
    // `aborted` error on a still-writable response came from a server-side
    // deadline (e.g. `boundedFillSignal`), not a departed caller, so it falls
    // through to the 500 error path below.
    if (
      exception instanceof LanguageModelError &&
      exception.kind === 'aborted' &&
      (response.headersSent || response.writableEnded || response.destroyed)
    ) {
      return;
    }

    // A service's refusal (#7760) is read through the Nest exception it
    // stands for, so its status, message and code come from the one path.
    // A retryable provider failure (`LanguageModelError`) takes the same path
    // as a 503 with `ai.provider.unavailable` (#8387).
    // `exception` itself still goes to the log, Sentry and the auth-failure
    // reader below: its stack is the service's.
    const http =
      exception instanceof DomainError
        ? httpExceptionFor(exception)
        : exception instanceof LanguageModelError
          ? languageModelHttpException(exception)
          : exception instanceof HttpException
            ? exception
            : undefined;

    const status = http ? http.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;

    const message = http ? extractMessage(http) : 'Internal server error';

    const code = http ? extractCode(http) : undefined;
    neverFails(() => noteOnRow({ code: code ?? thrownAt(exception) }));

    if (status >= 500) {
      const retryableProviderError =
        exception instanceof LanguageModelError && exception.retryable;
      const logLine = JSON.stringify({
        requestId,
        ...whoAndWhere(request),
        method: request.method,
        statusCode: status,
        error: toReportableError(exception).stack,
        // A guard's 503 says only "could not verify" (#3143); what failed
        // is its cause. Sentry follows the cause, so the log line does too.
        // Through `toReportableError`, so a PostgREST record's `details`
        // (row values) stays out here as well.
        cause:
          exception instanceof Error && exception.cause !== undefined
            ? toReportableError(exception.cause).stack
            : undefined,
      });
      if (retryableProviderError) {
        this.logger.warn(logLine);
      } else {
        // caught-failure-exempt: this is the 5xx report; reportToSentry below sends it
        this.logger.error(logLine);
      }
      this.reportToSentry(
        exception,
        request,
        status,
        requestId,
        retryableProviderError ? 'warning' : 'error',
      );
    } else {
      this.recordSecurityEvent(
        request,
        status,
        requestId,
        authFailureDetail(exception),
      );
    }

    const body: ApiErrorResponseDto = {
      statusCode: status,
      error: HttpStatus[status] || 'Error',
      message,
      requestId,
      // Absent rather than `null` when there is none, so a code-less error
      // serialises exactly as it did before `code` joined the contract.
      ...(code ? { code } : {}),
    };
    response.status(status).json(body);
  }

  /**
   * Emit the `security_event` record for a denial, and escalate an auth-failure
   * spike to Sentry.
   *
   * Wrapped so an observability failure can never turn a clean 403 into a 500 —
   * the response has not been written yet at this point.
   */
  private recordSecurityEvent(
    request: RequestContext,
    status: number,
    requestId: string,
    authFailure: AuthFailureDetail | undefined,
  ): void {
    const kind = securityEventKind(status);
    if (!kind) return;

    try {
      // The address the throttler counts the caller under (an IPv6 one by its
      // /64), hashed before it goes anywhere.
      const originHash = pseudonymizeIp(clientAddress(request));
      // What may be said of it: it stands for the person as their code does.
      const origin = isQuiet(request) ? undefined : originHash;
      const from = whoAndWhere(request);
      // Which app, from what the clients already send (#3907): enough to tell
      // a stale mobile build from a dashboard tab. Never the raw header.
      const context: AuthFailureContext = {
        authFailure,
        clientApp: request.headers ? requestApp(request) : undefined,
        clientVersion: clientVersionForLog(
          request.headers?.[CLIENT_VERSION_HEADER],
        ),
      };
      this.logger.warn(
        JSON.stringify(
          buildSecurityEvent({
            kind,
            statusCode: status,
            method: request.method,
            requestId,
            ...from,
            originHash: origin,
            xffCount: forwardedCount(request),
            ...context,
          }),
        ),
      );
      record('security-event', {
        kind,
        reason: authFailure?.reason,
        auth_error_code: trustedWord(authFailure?.authErrorCode),
        token_expired: authFailure?.tokenExpired,
      });

      if (kind !== 'auth_failure' || isSignedOutStranger(context)) return;

      // Key the window the same way the throttler keys its buckets
      // (`custom-throttler.guard.ts`): authenticated subject when there is one,
      // otherwise the address `clientAddress` gives, the one the throttler
      // counts under. Sharing the notion of "who" means this degrades
      // exactly as the rate limiter does behind a proxy rather than inventing a
      // second, differently-wrong one. `trust proxy` is set to the measured
      // hop count in `configureApp` (#864, #5269), so behind the deployed
      // proxies this resolves to the real caller rather than collapsing every
      // unauthenticated request into one bucket.
      const originKey =
        request.appUser?.id ??
        originHash ??
        clientAddress(request) ??
        'unknown';
      // An absent reason counts under the detector's `other`.
      const trip = this.spikeDetector.record(
        originKey,
        undefined,
        authFailure?.reason,
      );
      if (!trip) return;

      // Which 401s tripped it (#3907): the window's mix, and the tripping
      // request's detail and client, which a burst from one origin shares.
      // The record keeps the per-request field names, which here describe the
      // tripping request, and adds the mix as one flat string.
      const reasons = describeReasons(trip.labels);
      this.logger.warn(
        JSON.stringify({
          event: 'security_event',
          kind: 'auth_failure_spike',
          count: trip.count,
          threshold: trip.threshold,
          windowMs: trip.windowMs,
          originHash: origin,
          ...authFailureFields(context),
          reasons: reasons.summary,
          timestamp: new Date().toISOString(),
        }),
      );

      reportSwallowed(this.logger, 'an auth-failure spike', () => ({
        message: `Auth failure spike: ${trip.count} failures from one origin in ${
          trip.windowMs / 60_000
        }m`,
        level: 'warning',
        tags: {
          security_event: 'auth_failure_spike',
          ...(origin ? { origin } : {}),
          failure_count: String(trip.count),
          window_ms: String(trip.windowMs),
          ...spikeTags(context),
          auth_failure_reason: reasons.reason,
          auth_failure_reasons: reasons.summary,
        },
        fingerprint: ['auth-failure-spike'],
      }));
    } catch (error) {
      logThrowable(
        this.logger,
        'warn',
        'security-event emission failed',
        error,
      );
    }
  }

  /**
   * Report a 5xx to Sentry with pseudonymous identity only.
   *
   * The ids are hashed *here* rather than left for `beforeSend` because the
   * scrubber's rule for `event.user.id` is "keep it only if it already looks
   * like a pseudonym" — passing a raw uuid would simply drop it, losing the
   * grouping. Hashing at the source keeps the tag and the hashed uuids inside
   * the exception message identical, which is what makes them correlatable.
   */
  private reportToSentry(
    exception: unknown,
    request: RequestContext,
    status: number,
    requestId: string,
    level: SeverityLevel = 'error',
  ): void {
    const eventId = reportSwallowed(this.logger, `a ${status}`, () => {
      const { person, chapter, path } = whoAndWhere(request);
      return {
        error: exception,
        level,
        tags: {
          ...(chapter ? { chapter } : {}),
          request_id: requestId,
          status_code: String(status),
          ...(request.method ? { http_method: request.method } : {}),
          ...(path ? { route: path } : {}),
        },
        ...(person ? { user: { id: person } } : {}),
      };
    });
    noteOnRow({ sentryId: eventId });
    this.emitSentryErrorCorrelated(request, status, requestId, eventId);
  }

  /**
   * Content-free PostHog timeline marker. Never the exception, stack, body,
   * query, or message. Errors are counted only in Sentry.
   *
   * Guarded on its own, for the same reason the capture is: it reads the
   * active trace from the Sentry SDK, and the response has not been written.
   */
  private emitSentryErrorCorrelated(
    request: RequestContext,
    status: number,
    requestId: string,
    sentryEventId: string | undefined,
  ): void {
    if (!sentryEventId) return;
    try {
      const { appUser, chapterId } = request;
      if (isRecordingOff({ userId: appUser?.id, chapterId })) return;
      const { person, chapter } = whoAndWhere(request);
      const distinctId =
        (isPseudonymHex(person) ? person : undefined) ??
        (isPseudonymHex(chapter) ? chapter : undefined) ??
        `req:${requestId}`;
      captureSentryErrorCorrelated(distinctId, {
        sentry_event_id: sentryEventId,
        trace_id: sentryTraceId(),
        request_id: requestId,
        route: routeTemplateOf(request),
        status_class: httpStatusClass(status),
        release: readDeployedCommit(),
      });
    } catch (error) {
      logThrowable(
        this.logger,
        'warn',
        'sentry-error-correlated emission failed',
        error,
      );
    }
  }
}

/**
 * Whom and which address a log line, Sentry and PostHog may name for a request,
 * as codes. A quiet feature's names only its chapter and its route's template:
 * the address can hold the id of whoever was reported or excused.
 *
 * The path never holds the query string, which can carry a token (#1260).
 */
function whoAndWhere(request: RequestContext): {
  person?: string;
  chapter?: string;
  path?: string;
} {
  const chapter = pseudonymizeChapterId(request.chapterId);
  if (isQuiet(request)) {
    return { chapter, path: routePathOf(request) ?? undefined };
  }
  return {
    person: pseudonymizeUserId(request.appUser?.id),
    chapter,
    path: pathOnly(request.url),
  };
}

/**
 * Whether a 401 was a request with no sign-in from none of our apps: a bot or
 * a script trying addresses. Anyone can send those and the auth guard refuses
 * them before it looks anything up, so they never count towards a spike. The
 * same refusal from the phone app or the dashboard is our bug, and counts.
 */
function isSignedOutStranger(context: AuthFailureContext): boolean {
  return (
    context.authFailure?.reason === 'no_bearer' &&
    context.clientApp === undefined
  );
}

/**
 * The tripping request's detail as Sentry tags: the shared attributes, with
 * values as strings (tags take nothing else) and `client_app` always present,
 * so a spike from a client neither header places reads `unknown`. The 401's
 * own `reason` stays off: the window's mix below replaces it.
 */
function spikeTags(context: AuthFailureContext): Record<string, string> {
  const tags: Record<string, string> = { client_app: 'unknown' };
  for (const [key, value] of Object.entries(authFailureAttributes(context))) {
    if (key !== 'reason') tags[key] = String(value);
  }
  return tags;
}

/**
 * A spike's reason mix as Sentry tags (#3907). `reason` is the one reason when
 * every failure in the window shared it, else `mixed`; `summary` lists each
 * with its count, largest first (`token_rejected:18,no_bearer:2`). The labels
 * are the guard's reasons (`AuthFailureReason`) plus the detector's `other`, so
 * the summary stays short.
 */
function describeReasons(labels: Readonly<Record<string, number>>): {
  reason: string;
  summary: string;
} {
  const entries = Object.entries(labels).sort(
    ([a, countA], [b, countB]) => countB - countA || a.localeCompare(b),
  );
  return {
    reason: entries.length === 1 ? entries[0][0] : 'mixed',
    summary: entries.map(([label, count]) => `${label}:${count}`).join(','),
  };
}

/**
 * The Nest exception a retryable `LanguageModelError` stands for (#8387).
 * Non-retryable kinds stay `undefined` so they remain a 500 at `error` level.
 */
function languageModelHttpException(
  error: LanguageModelError,
): HttpException | undefined {
  if (!error.retryable) return undefined;
  return new ServiceUnavailableException({
    code: 'ai.provider.unavailable',
    message: 'The AI service is temporarily unavailable. Please try again.',
  });
}

function sentryTraceId(): string | undefined {
  const getTraceData = (
    Sentry as typeof Sentry & {
      getTraceData?: () => Record<string, string> | undefined;
    }
  ).getTraceData;
  const header = getTraceData?.()?.['sentry-trace'];
  if (typeof header !== 'string' || header.length === 0) return undefined;
  const traceId = header.split('-')[0];
  return /^[0-9a-f]{16,32}$/i.test(traceId) ? traceId.toLowerCase() : undefined;
}
