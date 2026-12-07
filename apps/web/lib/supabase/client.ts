"use client";

import { createBrowserClient } from "@supabase/ssr";

import { logAuthClientDebug } from "@/lib/sentry/auth-failures";

import { withAuthRequestTimeout } from "./auth-fetch";

export function createSupabaseBrowserClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      // Read `fetch` at call time, not now, so a test's stub (and Sentry's
      // fetch instrumentation, which wraps the global later) is what runs.
      global: { fetch: withAuthRequestTimeout((input, init) => fetch(input, init)) },
      // Not logging: auth-js's debug log is the only place a refused
      // background refresh shows its error, so it is reported from there
      // (#4438). Every other line is dropped.
      auth: { debug: logAuthClientDebug },
    },
  );
}
