import * as Sentry from "@sentry/nextjs";
import { buildWebSentryOptions, webSentryDsn } from "@/lib/sentry/options";
import { sentryEnvelopeScrubIntegration } from "@repo/observability/next";
import { withPostHogSentryCorrelation } from "@repo/observability/identified-posthog";
import { startRecorder } from "@/lib/observability/recorder";
import { initWebPostHog } from "@/lib/posthog/client";
import { noteOpening } from "@/frapp/shell/opening";
import { servedReleaseRing } from "@/lib/ring-cookie";

/**
 * Browser Sentry + PostHog initialization for apps/web.
 *
 * `instrumentation-client.ts` at the app root is the Next 16 convention,
 * verified against `node_modules/next/dist/docs/01-app/03-api-reference/
 * 03-file-conventions/instrumentation-client.md` per `apps/web/AGENTS.md`. It
 * runs after the document loads and **before React hydration**, which is what
 * makes it the right place to install error tracking: an exception thrown
 * during hydration is still captured.
 *
 * Only synchronous top-level code is guaranteed to finish before hydration, so
 * Sentry is initialized directly rather than behind a dynamic import. PostHog
 * binds its adapter here, synchronously, but loads its SDK after the page's
 * `load` event (`lib/posthog/client.ts`). Nothing it does has to happen
 * before hydration: calls made meanwhile are queued, then sent once it loads,
 * stamped with the time they were made. On a slow connection it was the
 * largest download standing between a cold open and the first screen (#3716).
 *
 * **No DSN / no PostHog key means no initialization at all** — tests and CI
 * report nowhere, matching the API's behavior and this app's own analytics
 * gating. A local `npm run dev:web` gets Infisical `dev`'s DSN, so Sentry does
 * report from it, tagged `development` (ENV_REFERENCE.md § apps/web).
 *
 * Landing is a different app (WS6) and stays out of this file.
 */
initWebPostHog();

const dsn = webSentryDsn();
if (dsn) {
  const options = buildWebSentryOptions(dsn);
  const ring = servedReleaseRing();
  Sentry.init({
    ...options,
    // Which ring's build this page is (#7341), to tell a fault in the newest
    // build from one everybody has.
    initialScope: ring ? { tags: { ring } } : undefined,
    beforeSend: withPostHogSentryCorrelation(options.beforeSend),
    integrations: [
      // Added to the defaults. SDK v11 moved `performance.mark`/`measure`
      // spans out of `browserTracingIntegration` into this opt-in
      // integration; without it any mark the app sets stops reaching
      // Sentry with no error (#2722).
      Sentry.userTimingIntegration(),
      // Scrubs what the SDK sends without an event: the standalone INP span,
      // named after the clicked element's selector, member and channel
      // names included (#2736). See `sentryEnvelopeScrubIntegration`.
      sentryEnvelopeScrubIntegration(),
    ],
  });
}

// Before the app draws, so the first call and the first screen have it, and
// after Sentry, which hears if it can't start. It needs neither key.
startRecorder();

/**
 * Navigation breadcrumbs for App Router transitions. The SDK expects this hook
 * to be re-exported from here so client-side navigations are instrumented; it
 * is a no-op when `Sentry.init` was never called.
 *
 * The URL becomes a breadcrumb message, so it goes through the free-text sweep
 * with everything else — query strings on a navigation are exactly the place a
 * token or an email turns up.
 *
 * The page being left hears of it too (`frapp/shell/opening.ts`).
 */
export const onRouterTransitionStart: typeof Sentry.captureRouterTransitionStart =
  (href, navigationType) => {
    noteOpening(href);
    Sentry.captureRouterTransitionStart(href, navigationType);
  };
