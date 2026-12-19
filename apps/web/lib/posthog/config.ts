import {
  APP_CLICK_CAPTURE_OPTIONS,
  POSTHOG_PROPERTY_DENYLIST,
  buildAnonymousPostHogBrowserOptions,
  sanitizeIdentifiedPostHogCapture,
} from "@repo/observability/next";
import type { PostHogConfig } from "posthog-js";

/**
 * Write-only PostHog project token (`phc_…`). Public by design, like a Sentry
 * DSN — it authorizes ingest, not read. The salt and any personal API key stay
 * out of this bundle.
 *
 * Direct `process.env.NEXT_PUBLIC_*` member access so Next inlines it at build
 * time. A dynamic lookup would stay `undefined` in the browser.
 */
export function webPostHogKey(): string | undefined {
  return process.env.NEXT_PUBLIC_POSTHOG_KEY || undefined;
}

export function webPostHogHost(): string {
  return process.env.NEXT_PUBLIC_POSTHOG_HOST || "https://us.i.posthog.com";
}

/**
 * `production`, `staging` or `development`, derived at build from Vercel's
 * own `VERCEL_ENV` (never configured). Staging and production share one
 * PostHog project (Paul, 2026-12-02), so every event carries it as the
 * `environment` super property.
 */
export function webPostHogEnvironment(): string {
  return process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT ?? "development";
}

export function isPostHogConfigured(): boolean {
  return Boolean(webPostHogKey());
}

export type WebPostHogInitOptions = Pick<
  PostHogConfig,
  | "api_host"
  | "autocapture"
  | "capture_pageview"
  | "capture_pageleave"
  | "capture_exceptions"
  | "capture_heatmaps"
  | "capture_dead_clicks"
  | "rageclick"
  | "mask_all_text"
  | "mask_all_element_attributes"
  | "disable_session_recording"
  | "person_profiles"
  | "session_recording"
  | "property_denylist"
  | "before_send"
> &
  Partial<Pick<PostHogConfig, "persistence_name">>;

/**
 * Web extras on the anonymous Next PostHog options. Identity is *not* in
 * this object — `applyAnalyticsIdentity` on
 * `@repo/observability/identified-posthog` calls `identify` after
 * `GET /v1/analytics/identity`. `person_profiles: "identified_only"`
 * is the web-only person-profile mode.
 *
 * `before_send` is the identified sanitizer, not landing's anonymous one:
 * `$set` / hex `$groups` must survive. URL-shaped SDK properties still go
 * path-only so `/join?token=` never leaves.
 *
 * Click capture is on (`APP_CLICK_CAPTURE_OPTIONS`, #8313): every click is
 * recorded, named only by its kit control's `track` or fixed words.
 *
 * `persistence_name` keeps staging's identity apart from production's.
 * Both send to one project with one token (Paul, 2026-12-02), and posthog-js
 * names its cookie after the token on `.frapp.live`, so without it
 * `app.staging.frapp.live` and `app.frapp.live` would share one browser
 * identity. Production keeps the default name, so its cookies are untouched.
 */
export function buildWebPostHogInitOptions(opts?: {
  environment?: string;
}): WebPostHogInitOptions {
  const environment = opts?.environment ?? webPostHogEnvironment();

  return {
    ...buildAnonymousPostHogBrowserOptions({
      apiHost: webPostHogHost(),
      environment,
    }),
    ...APP_CLICK_CAPTURE_OPTIONS,
    person_profiles: "identified_only",
    property_denylist: [...POSTHOG_PROPERTY_DENYLIST],
    before_send: sanitizeIdentifiedPostHogCapture,
    ...(environment === "production"
      ? {}
      : { persistence_name: `frapp_${environment}` }),
  };
}
