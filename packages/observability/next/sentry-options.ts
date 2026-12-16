import {
  createNoPseudonymScrubHooks,
  dropMessageStack,
  MOVE_SPAN_OP,
  parseTracesSampleRate,
  SENTRY_ERROR_SAMPLE_RATE,
  SENTRY_REPLAY_ENABLED,
  sentryDataCollection,
} from "../src/index";

/**
 * Anonymous Next.js Sentry options: scrubber with `NO_PSEUDONYMS`,
 * both `beforeSend` hooks, explicit `dataCollection`, Sentry Replay off.
 * `beforeSend` first drops the synthetic stack `captureMessage` attaches, so
 * a message event is titled by its message (`dropMessageStack`, #8113).
 *
 * This module does not read `process.env`. Callers pass already-inlined
 * `NEXT_PUBLIC_*` values so Next's static analysis stays in the app file
 * that names the DSN (`NEXT_PUBLIC_SENTRY_DSN` vs
 * `NEXT_PUBLIC_LANDING_SENTRY_DSN`).
 *
 * No identify / `setUser` / `posthog_distinct_id`. Identified web/mobile
 * attach those via `@repo/observability/identified-posthog`. Landing must not.
 */

export interface AnonymousNextSentryRuntime {
  dsn: string;
  environment: string;
  release?: string;
  tracesSampleRateRaw?: string;
  /**
   * The rate for a move's `ui.move` span (#7604), which is cheap (one span,
   * no children) and is the click-to-content record: kept at 1 unless set.
   * Browser only, and only with `timesMoves`; everything else keeps
   * `tracesSampleRateRaw`.
   */
  moveSampleRateRaw?: string;
  /**
   * The app times moves (the web dashboard's new look). Without it the
   * browser options carry no traces sampler, so `tracesSampleRate` alone
   * decides, and a caller may still override it (the landing site).
   */
  timesMoves?: boolean;
  tracePropagationTargets?: string[];
}

/** What a traces sampler is asked, as far as this package reads it. */
interface MoveSamplingContext {
  attributes?: Record<string, unknown>;
  inheritOrSampleWith: (fallbackSampleRate: number) => number;
}

/**
 * A sampler that keeps a move's span at its own rate and leaves every other
 * span on the app's rate, following its parent's decision as Sentry does.
 */
export function moveTracesSampler(tracesSampleRate: number, moveRate: number) {
  return (context: MoveSamplingContext): number =>
    context.attributes?.["sentry.op"] === MOVE_SPAN_OP
      ? moveRate
      : context.inheritOrSampleWith(tracesSampleRate);
}

const { scrubError, scrubTransaction, scrubEnvelope } =
  createNoPseudonymScrubHooks();

function sharedRuntimeOptions(runtime: AnonymousNextSentryRuntime) {
  const release = runtime.release || undefined;
  return {
    environment: runtime.environment,
    ...(release ? { release } : {}),
    tracesSampleRate: parseTracesSampleRate(runtime.tracesSampleRateRaw, {
      envName: "NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE",
    }),
    // v11 defaults every collection category to on; each is named in
    // `sentryDataCollection`, with the reason for its value (#2722).
    dataCollection: sentryDataCollection(),
    // v11's default, `'stream'`, never calls `beforeSendTransaction`, so the
    // transaction scrubber below would be skipped and spans would ship raw.
    // Streaming needs that scrubber ported to `beforeSendSpan` first.
    traceLifecycle: "static" as const,
    ...(SENTRY_ERROR_SAMPLE_RATE === 1
      ? {}
      : { sampleRate: SENTRY_ERROR_SAMPLE_RATE }),
  };
}

/**
 * The one client hook `sentryEnvelopeScrubIntegration` needs, described
 * structurally so this package still imports nothing from `@sentry/*`.
 */
interface SentryEnvelopeHookClient {
  on(hook: "beforeEnvelope", callback: (envelope: unknown) => void): unknown;
}

/**
 * Runs the scrubber's third entry point, `scrubSentryEnvelope`, on every
 * envelope the browser SDK is about to send (#2736). Each app adds it to its
 * `integrations`.
 *
 * It exists for **INP**, which the SDK sends as a standalone span: straight
 * from the span, past `beforeSend` and `beforeSendTransaction`, named after
 * the clicked element's selector. That selector carries the element's
 * `aria-label` and `title`, which in `apps/web` hold member and channel
 * names, and it also becomes the envelope's `trace.transaction` header,
 * which no event hook can reach. `beforeEnvelope` sees the whole envelope,
 * header included, just before the transport, and the SDK's own
 * `moduleMetadata` integration strips data there the same way.
 *
 * A static `beforeSendSpan` was tried in #2722 and dropped: it couldn't touch
 * the header, and v11 serialises a static standalone span from `data` alone,
 * so the span arrived with no op or value. INP was off until this existed.
 *
 * An integration rather than an init option: `beforeEnvelope` is a client
 * hook, and `setup` is where an integration gets the client.
 */
export function sentryEnvelopeScrubIntegration() {
  return {
    name: "FrappEnvelopeScrub",
    setup(client: SentryEnvelopeHookClient) {
      client.on("beforeEnvelope", scrubEnvelope);
    },
  };
}

/**
 * Browser Sentry options. Replay sample rates stay 0 while
 * {@link SENTRY_REPLAY_ENABLED} is false.
 */
export function buildAnonymousBrowserSentryOptions(
  runtime: AnonymousNextSentryRuntime,
) {
  const shared = sharedRuntimeOptions(runtime);
  const sampler = runtime.timesMoves
    ? {
        tracesSampler: moveTracesSampler(
          shared.tracesSampleRate,
          parseTracesSampleRate(runtime.moveSampleRateRaw, {
            envName: "NEXT_PUBLIC_SENTRY_MOVE_SAMPLE_RATE",
            fallback: 1,
          }),
        ),
      }
    : {};
  return {
    dsn: runtime.dsn,
    ...shared,
    ...sampler,
    replaysSessionSampleRate: SENTRY_REPLAY_ENABLED ? 0.1 : 0,
    replaysOnErrorSampleRate: SENTRY_REPLAY_ENABLED ? 0.1 : 0,
    tracePropagationTargets: runtime.tracePropagationTargets ?? [],
    beforeSend: <T>(event: T) => scrubError(dropMessageStack(event)),
    beforeSendTransaction: <T>(event: T) => scrubTransaction(event),
  };
}

/**
 * Server/edge counterpart. Same scrubbing; no replay keys (Node options
 * do not take them).
 */
export function buildAnonymousServerSentryOptions(
  runtime: AnonymousNextSentryRuntime,
) {
  return {
    dsn: runtime.dsn,
    ...sharedRuntimeOptions(runtime),
    beforeSend: <T>(event: T) => scrubError(dropMessageStack(event)),
    beforeSendTransaction: <T>(event: T) => scrubTransaction(event),
  };
}
