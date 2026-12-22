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
  | "cross_subdomain_cookie"
  | "before_send"
> &
  Partial<Pick<PostHogConfig, "persistence_name">>;

/**
 * Deletes the cookie earlier builds set on `.frapp.live`, which would otherwise
 * go on reaching every subdomain for up to a year. Off frapp.live the browser
 * ignores it. Call it before `posthog.init`.
 */
export function dropSharedPostHogCookie(
  key: string,
  persistenceName?: string,
): void {
  const name = persistenceName ? `ph_${persistenceName}` : `ph_${key}_posthog`;
  document.cookie = `${name}=; domain=.frapp.live; path=/; max-age=0; secure`;
}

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
 * `cross_subdomain_cookie: false` keeps the cookie on the app's own host.
 * posthog-js stores the first address and referrer it sees in it, whole, and
 * `before_send` never looks there, so it can hold a `/join?token=`. On
 * `.frapp.live` it would also go to `www.frapp.live/help`, which Mintlify
 * answers (#8559).
 *
 * `persistence_name` keeps staging's identity apart from production's, since
 * both send to one project with one token (Paul, 2026-12-02).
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
    cross_subdomain_cookie: false,
    before_send: sanitizeIdentifiedPostHogCapture,
    ...(environment === "production"
      ? {}
      : { persistence_name: `frapp_${environment}` }),
  };
}
