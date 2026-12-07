import { describe, expect, it, vi } from "vitest";

const createBrowserClient = vi.hoisted(() =>
  vi.fn((...args: [url: string, key: string, options: unknown]) => ({ args })),
);
vi.mock("@supabase/ssr", () => ({ createBrowserClient }));

import { logAuthClientDebug } from "@/lib/sentry/auth-failures";

import { createSupabaseBrowserClient } from "./client";

describe("createSupabaseBrowserClient", () => {
  it("gives the client the fetch that bounds a sign-in refresh (#5402)", async () => {
    vi.useFakeTimers();
    try {
      createSupabaseBrowserClient();
      const options = createBrowserClient.mock.calls[0]![2] as {
        global: { fetch: typeof fetch };
      };
      // A token request the network never answers is aborted, so the
      // refresh fails instead of holding every later Retry.
      const hang = vi.fn(
        (_input: RequestInfo | URL, init?: RequestInit) =>
          new Promise<Response>((_, reject) => {
            init?.signal?.addEventListener("abort", () =>
              reject(new DOMException("aborted", "AbortError")),
            );
          }),
      );
      vi.stubGlobal("fetch", hang);
      const attempt = options.global.fetch(
        "https://project.supabase.co/auth/v1/token?grant_type=refresh_token",
        { method: "POST" },
      );
      const assertion = expect(attempt).rejects.toMatchObject({ name: "AbortError" });
      await vi.advanceTimersByTimeAsync(15_000);
      await assertion;
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });

  it("reports a refused background refresh through auth-js's debug log (#4438)", () => {
    createSupabaseBrowserClient();
    const options = createBrowserClient.mock.calls.at(-1)![2] as { auth: { debug: unknown } };
    expect(options.auth.debug).toBe(logAuthClientDebug);
  });
});
