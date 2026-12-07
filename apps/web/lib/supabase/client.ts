"use client";

import { createBrowserClient } from "@supabase/ssr";

import { withAuthRequestTimeout } from "./auth-fetch";

export function createSupabaseBrowserClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    // Read `fetch` at call time, not now, so a test's stub (and Sentry's
    // fetch instrumentation, which wraps the global later) is what runs.
    { global: { fetch: withAuthRequestTimeout((input, init) => fetch(input, init)) } },
  );
}
