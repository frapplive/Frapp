import {
  createNoPseudonymScrubHooks,
  dropMessageStack,
  SENTRY_ERROR_SAMPLE_RATE,
  SENTRY_REPLAY_ENABLED,
} from "@repo/observability";
import type { ReactNativeOptions } from "@sentry/react-native";
import { mobileTracePropagationTargets } from "./trace-targets";

/**
 * The single source of truth for how mobile Sentry is configured (issue #1299),
 * except the navigation-timing integration, which `app/_layout.tsx` adds
 * because building it needs the SDK at runtime (#4342).
 *
 * Modelled on `apps/web/lib/sentry/options.ts`, which is itself modelled on
 * `apps/api/src/infrastructure/observability/sentry-options.ts`, and for the
 * same reason all three give: extracting the option object is what lets a spec
 * assert against the configuration the app actually ships rather than a copy of
 * it. A copy drifts silently, and a test that asserts against its own literals
 * proves nothing about production.
 *
 * The import of `@sentry/react-native` here is **type-only on purpose**. It
 * keeps this module free of any native binding, so the spec can exercise the
 * real shipped options under vitest — where `react-native` is aliased to
 * `react-native-web` and the SDK's native module does not exist. PostHog
 * correlation is wrapped around `beforeSend` in `app/_layout.tsx` so this
 * module never imports `posthog-react-native`.
 *
 * ## The bundle holds no salt, and that is the whole design
 *
 * A React Native bundle is as readable as a browser bundle, so the reasoning
 * `apps/web` records applies here unchanged: `ANALYTICS_HMAC_SALT` is API-only
 * (`ENV_REFERENCE.md`), because exposing it to a client would let the analytics
 * dataset be rainbow-tabled back to raw user ids. So this binding passes
 * `NO_PSEUDONYMS`, and every identifier the free-text sweep finds is
 * replaced with a placeholder (`[redacted:id]`) instead of a stable hash
 * (`[id:<hmac>]`). That is the shared scrubber's existing fail-closed branch —
 * the one the API takes when its own salt is unset — not new behavior.
 *
 * The one identifier that *does* survive is the user pseudonym, and it survives
 * because the **server** derived it: `observability-identity-provider.tsx`
 * uses `@repo/observability/identified-posthog` to read it from
 * `GET /v1/analytics/identity` and hand it to `Sentry.setUser`.
 * The scrubber's `/^[0-9a-f]{64}$/` gate accepts that value and rejects
 * everything else, so a raw id put there by a stray `setUser` call is still
 * dropped.
 *
 * Sentry Replay stays off ({@link SENTRY_REPLAY_ENABLED}). Session replay is
 * PostHog's, and production PostHog replay is itself off until #2038. Do not
 * add `mobileReplayIntegration`, and while replay is off do not pass either
 * replay rate, not even `0`: the SDK's `getDefaultIntegrations` installs
 * `mobileReplayIntegration` whenever either rate is a number, whatever its
 * value. Nothing records at `0`, but the integration still hooks every
 * request breadcrumb and wraps `beforeSend` (#3110).
 */

const { scrubError, scrubTransaction, scrubRecordedBreadcrumb } =
  createNoPseudonymScrubHooks();

/**
 * Derived from the option type rather than imported by name, matching the web
 * and API modules: the SDK exports the option shape but not the event ones, and
 * naming the events through the hooks keeps them in lockstep with the installed
 * SDK. A changed signature stops compiling here instead of silently scrubbing a
 * shape the SDK no longer sends.
 */
type ErrorEvent = Parameters<NonNullable<ReactNativeOptions["beforeSend"]>>[0];
type TransactionEvent = Parameters<
  NonNullable<ReactNativeOptions["beforeSendTransaction"]>
>[0];
type Breadcrumb = Parameters<
  NonNullable<ReactNativeOptions["beforeBreadcrumb"]>
>[0];

/**
 * The DSN, or `undefined` when Sentry must stay dark.
 *
 * Written as a direct `process.env.EXPO_PUBLIC_SENTRY_DSN` reference on purpose:
 * Expo inlines `EXPO_PUBLIC_*` reads at build time by static analysis, and a
 * dynamic lookup (`process.env[name]`) is not replaced, so it would read
 * `undefined` in a built app no matter what is configured. Same constraint as
 * `NEXT_PUBLIC_*` on web.
 *
 * Empty string is treated as unset so a blank EAS variable no-ops rather than
 * sending the SDK a malformed DSN.
 *
 * **There is no Infisical→EAS sync** — the live syncs are Render only
 * (`SECRETS_MANAGEMENT.md` §5) — so unlike every `NEXT_PUBLIC_*`, which the web
 * deploy injects, this does not arrive by itself. It is entered per build
 * profile in the EAS dashboard.
 * A DSN authorizes *writing* events, not reading them, so `EXPO_PUBLIC_` is the
 * correct prefix.
 */
export function mobileSentryDsn(): string | undefined {
  return process.env.EXPO_PUBLIC_SENTRY_DSN || undefined;
}

/**
 * The environment tag.
 *
 * Unlike web there is no platform-supplied signal to derive this from: Vercel
 * sets `VERCEL_ENV` for the browser build, but an EAS build profile exposes
 * nothing equivalent to the bundle (`EAS_BUILD_PROFILE` is unprefixed, so it is
 * never inlined). So it is set per profile in the committed `eas.json`
 * alongside `EXPO_PUBLIC_API_URL`, which keeps the mapping in the repo and
 * reviewable rather than hidden in a dashboard.
 *
 * The default matters: Sentry treats an unset `environment` as `production`, so
 * omitting this would file every simulator and Expo Go error under the same tag
 * as a real member's crash. `development` is the safe default for a build that
 * never went through EAS.
 */
function environment(): string {
  return process.env.EXPO_PUBLIC_SENTRY_ENVIRONMENT || "development";
}

/**
 * The environment a Firebase Test Lab device reports under, whatever build it
 * runs (#3749).
 *
 * Google Play's pre-launch report installs every store build, production and
 * Frapp Staging alike, on Test Lab devices and drives it with a robot that
 * taps every button, signs in as `crawlerrobo@gmail.com`, and runs on Google's
 * own network. That network answered two of its sign-in requests with a 504
 * that never reached Supabase (FRAPP-MOBILE-X and FRAPP-MOBILE-W, 2026-11-30),
 * and the production paging rule emailed it as a sign-in outage. Filing the
 * robot under its own environment takes it out of every rule that names
 * `production` or `staging` at once, with no rule having to know about it,
 * while its crashes stay readable in Sentry under `test-lab`.
 */
export const TEST_LAB_SENTRY_ENVIRONMENT = "test-lab";

/**
 * The environment Apple's review iPhones report under (FRAPP-MOBILE-20, #7615).
 *
 * App Review presses every sign-in button on its own iPhones, where the
 * native Apple and Google sheets have no account to use and give out, and
 * each visit paged as a members' sign-in failure. Those iPhones run Apple's
 * internal `DEVELOPMENT` kernel, where a shipped iPhone runs `RELEASE`, and
 * Sentry's native device context carries it as `contexts.os.kernel_version`,
 * merged before `beforeSend`. Evidence: `spec/behavior/observability.md`
 * § Test Lab devices.
 *
 * Unlike Test Lab, this is known only per event, so only JS error events are
 * refiled. A native crash or app hang, a transaction and a session on a
 * review iPhone keep the profile's environment.
 */
export const APP_REVIEW_SENTRY_ENVIRONMENT = "app-review";

const DEVELOPMENT_KERNEL = /\/DEVELOPMENT_/;

function isAppleReviewDevice(event: ErrorEvent): boolean {
  const kernel = event.contexts?.os?.kernel_version;
  return typeof kernel === "string" && DEVELOPMENT_KERNEL.test(kernel);
}

/**
 * A store robot's event: its own environment, and its own fingerprint, the
 * environment's name then whatever the event already had (a reporter's
 * `['signed-out-auth', …]`), or Sentry's default grouping.
 *
 * The environment alone doesn't keep the robot apart. A Sentry issue spans
 * environments and regresses as a whole: a robot event in a resolved member
 * issue would reopen it without paging (no rule names `test-lab` or
 * `app-review`), and the next member's failure in it would then page no one
 * either, because the issue was already unresolved. Native crashes skip JS
 * `beforeSend` and so still group with members'; a crash pages on its first
 * event anyway.
 */
function asRobot(event: ErrorEvent, environment: string): ErrorEvent {
  const own = event.fingerprint?.length ? event.fingerprint : ["{{ default }}"];
  return { ...event, environment, fingerprint: [environment, ...own] };
}

function classifyRobot(event: ErrorEvent, testLab: boolean): ErrorEvent {
  if (testLab) return asRobot(event, TEST_LAB_SENTRY_ENVIRONMENT);
  if (isAppleReviewDevice(event)) {
    return asRobot(event, APP_REVIEW_SENTRY_ENVIRONMENT);
  }
  return event;
}

/**
 * Tracing sample rate.
 *
 * A constant rather than an environment variable, which is a deliberate
 * departure from web and the API. Both of those can be retuned per environment
 * through Infisical without a rebuild; mobile cannot — there is no sync into
 * EAS, and an `EXPO_PUBLIC_*` value is inlined at build time anyway, so a
 * variable here would buy no tuning that editing this line does not.
 *
 * Every trace, for the beta (2026-11-06). One chapter's phones send so few
 * that the shared `DEFAULT_TRACES_SAMPLE_RATE` of `0.1` kept about nine
 * spans of a whole afternoon's testing, too few to say where a screen is slow.
 * A literal `1`, so it cannot be `NaN`. It covers mobile's own spans only:
 * since #3580 the API samples the requests mobile starts at its own rate
 * rather than following this decision (`spec/behavior/observability.md`
 * § Sampling, which also holds the span budget). Lower it back to
 * `DEFAULT_TRACES_SAMPLE_RATE` before a second chapter joins, or sooner if
 * the budget is under pressure: a change here ships only with the next store
 * build or OTA update.
 */
const TRACES_SAMPLE_RATE = 1;

export type MobileSentryReleaseExtras = {
  /** `bundleId@version+nativeBuildNumber`. Never a git SHA. */
  release?: string;
  /** Native build number only. */
  dist?: string;
  /** Git SHA as metadata, never as `release`. */
  gitSha?: string;
  /**
   * Running on a Firebase Test Lab device (`lib/test-lab.ts`), which files
   * every event under {@link TEST_LAB_SENTRY_ENVIRONMENT}.
   */
  testLab?: boolean;
};

/**
 * The options the app actually ships.
 *
 * `sendDefaultPii: false` is the v10 SDK's key-name filter (this app is on
 * `@sentry/react-native` 8, which runs `@sentry/core` 10), not a content
 * filter: values under innocuously-named keys are still collected, so it is
 * a floor and the scrubber does the real work. Web and the API are on SDK 11
 * and set an explicit `dataCollection` instead (`sentryDataCollection()` in
 * `@repo/observability`).
 *
 * Both hooks are wired. Setting only one leaves the other event class shipping
 * unscrubbed, which is the gap #896 closed on the API.
 *
 * `beforeBreadcrumb` holds every breadcrumb to the scrubber's breadcrumb
 * allowlist as it is recorded, not only in `beforeSend`. The SDK copies each
 * breadcrumb into the native SDK's scope once this hook has returned, and a
 * native crash report carries that copy without passing any JS hook. So the
 * copy has to be clean already: a touch crumb names the element by code, not
 * by a member's name or a message's body (#2982); a request crumb's URL has
 * no query string, which is where a typed search goes; and a `console`
 * crumb has no raw arguments (#3104). `lib/sentry/touch-breadcrumbs.spec.ts`
 * and `lib/sentry/recorded-breadcrumbs.spec.ts` drive the real SDK to show
 * the order.
 *
 * Two native options close what the native SDKs record on their own, which
 * no JS hook ever sees. Both are iOS-only:
 *
 *  - `enableNetworkBreadcrumbs: false`: sentry-cocoa's own `http` crumb keeps
 *    the query string as `http.query`. For a request made from JS it only
 *    duplicates the JS request crumb. A request React Native makes natively
 *    has no JS crumb, though, so native crash reports lose those: an
 *    `<Image>` loading a chat attachment, a profile photo or the chapter
 *    logo. That loss is accepted: a chat attachment's URL is a signed
 *    storage URL, and its query is the token.
 *  - `reportAccessibilityIdentifier: false`: sentry-cocoa names a tapped
 *    native control by its `accessibilityIdentifier`, which is React Native's
 *    `testID`.
 *
 * What the native SDKs still record is in `spec/behavior/observability.md`
 * § Error Tracking.
 *
 * `release` / `dist` are optional extras resolved at init from expo-application
 * so this module stays free of native imports. Git SHA is a tag, not the
 * release name. `testLab` is read the same way, from the device at launch,
 * and replaces the environment when it is set. An Apple review device is
 * known only from each event's kernel, so `beforeSend` refiles it.
 */
export function buildMobileSentryOptions(
  dsn: string,
  extras: MobileSentryReleaseExtras = {},
): ReactNativeOptions {
  return {
    dsn,
    environment: extras.testLab ? TEST_LAB_SENTRY_ENVIRONMENT : environment(),
    tracesSampleRate: TRACES_SAMPLE_RATE,
    sendDefaultPii: false,
    ...(SENTRY_REPLAY_ENABLED
      ? { replaysSessionSampleRate: 0.1, replaysOnErrorSampleRate: 0.1 }
      : {}),
    tracePropagationTargets: mobileTracePropagationTargets(),
    ...(SENTRY_ERROR_SAMPLE_RATE === 1
      ? {}
      : { sampleRate: SENTRY_ERROR_SAMPLE_RATE }),
    ...(extras.release ? { release: extras.release } : {}),
    ...(extras.dist ? { dist: extras.dist } : {}),
    ...(extras.gitSha
      ? { initialScope: { tags: { git_sha: extras.gitSha } } }
      : {}),
    // `dropMessageStack` first, so a `captureMessage` event is titled by its
    // message rather than the top frame's function (#8113).
    beforeSend: (event: ErrorEvent) =>
      scrubError(
        classifyRobot(dropMessageStack(event), extras.testLab === true),
      ),
    beforeSendTransaction: (event: TransactionEvent) => scrubTransaction(event),
    beforeBreadcrumb: (breadcrumb: Breadcrumb) =>
      scrubRecordedBreadcrumb(breadcrumb),
    enableNetworkBreadcrumbs: false,
    reportAccessibilityIdentifier: false,
  };
}
