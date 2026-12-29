import { afterEach, describe, expect, it, vi } from "vitest";
import { createClient, isAuthRetryableFetchError } from "@supabase/supabase-js";
import {
  AUTH_REQUEST_TIMEOUT_MS,
  SIGN_OUT_TIMEOUT_MS,
  withAuthRequestTimeout,
} from "./auth-fetch";

const SUPABASE_URL = "https://project.supabase.co";

/** A fetch that never answers until its signal aborts: a dead network. */
function hangingFetch() {
  return vi.fn(
    (_input: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_, reject) => {
        init?.signal?.addEventListener("abort", () =>
          reject(new DOMException("The operation was aborted.", "AbortError")),
        );
      }),
  );
}

afterEach(() => {
  vi.useRealTimers();
});

describe("withAuthRequestTimeout", () => {
  it.each([
    ["/auth/v1/token?grant_type=refresh_token", AUTH_REQUEST_TIMEOUT_MS],
    // The browser is already signed out and waits only to leave the page.
    ["/auth/v1/logout?scope=local", SIGN_OUT_TIMEOUT_MS],
  ])("gives up on %s when it never answers", async (path, limit) => {
    vi.useFakeTimers();
    const base = hangingFetch();
    const bounded = withAuthRequestTimeout(base);

    const attempt = bounded(`${SUPABASE_URL}${path}`, { method: "POST" });
    const settled = vi.fn();
    attempt.then(settled, settled);

    await vi.advanceTimersByTimeAsync(limit - 1);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await expect(attempt).rejects.toMatchObject({ name: "AbortError" });
  });

  it.each([
    // An upload keeps its own limit, by size.
    "/storage/v1/object/upload/sign/a.pdf",
    // These send an email before they answer; aborting one doesn't stop it.
    "/auth/v1/otp",
    "/auth/v1/signup",
    "/auth/v1/resend",
  ])("leaves %s alone", async (path) => {
    const base = vi.fn(async () => new Response(null, { status: 200 }));
    const bounded = withAuthRequestTimeout(base);
    const init = { method: "POST" };

    await bounded(`${SUPABASE_URL}${path}`, init);

    expect(base).toHaveBeenCalledWith(`${SUPABASE_URL}${path}`, init);
  });

  it("still stops on the caller's own signal", async () => {
    const bounded = withAuthRequestTimeout(hangingFetch());
    const caller = new AbortController();

    const attempt = bounded(
      new URL(`${SUPABASE_URL}/auth/v1/token?grant_type=pkce`),
      {
        signal: caller.signal,
      },
    );
    caller.abort();

    await expect(attempt).rejects.toMatchObject({ name: "AbortError" });
  });

  it("turns a stuck sign-in refresh into the retryable failure the request token reads, and the next try goes through (#5402)", async () => {
    vi.useFakeTimers();
    let networkUp = false;
    const base = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (networkUp) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              access_token: "fresh",
              refresh_token: "next",
              token_type: "bearer",
              expires_in: 3600,
              expires_at: Math.floor(Date.now() / 1000) + 3600,
              user: {
                id: "u1",
                aud: "authenticated",
                app_metadata: {},
                user_metadata: {},
                created_at: "",
              },
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          ),
        );
      }
      return hangingFetch()(input, init);
    });
    const supabase = createClient(SUPABASE_URL, "anon", {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: withAuthRequestTimeout(base) },
    });

    const stuck = supabase.auth.refreshSession({ refresh_token: "r1" });
    await vi.advanceTimersByTimeAsync(2 * AUTH_REQUEST_TIMEOUT_MS + 5_000);
    const { error } = await stuck;
    expect(isAuthRetryableFetchError(error)).toBe(true);
    // supabase-js tries again only inside its 30-second tick: two attempts.
    expect(base).toHaveBeenCalledTimes(2);

    // supabase-js serves the same failure for a minute without asking Auth;
    // after that, with the network back, a try goes through with no reload.
    networkUp = true;
    await vi.advanceTimersByTimeAsync(60_000);
    const retried = supabase.auth.refreshSession({ refresh_token: "r1" });
    await vi.advanceTimersByTimeAsync(1_000);
    const { data, error: retryError } = await retried;
    expect(retryError).toBeNull();
    expect(data.session?.access_token).toBe("fresh");
  });
});
