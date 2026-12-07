/**
 * How long one request to Supabase Auth (`/auth/v1/`) may wait for an answer.
 *
 * supabase-js gives its Auth requests no time limit, and shares one sign-in
 * refresh between every caller. A refresh the network never answered (a
 * laptop waking onto a dead Wi-Fi, a captive portal) held that refresh
 * forever: each session read now gives up after `SESSION_READ_TIMEOUT_MS`,
 * but a Retry ran into the same stuck refresh until the page was reloaded
 * (staging, 2026-11-17, #5402).
 *
 * Bounded, the stuck request fails like a dropped connection: supabase-js
 * turns any failed fetch into an `AuthRetryableFetchError`, which
 * `readRequestToken` already reads as "couldn't reach sign-in", keeps the
 * stored session, and retries. supabase-js then serves that failure for a
 * minute without asking Auth (`REFRESH_FAILURE_COOLDOWN_MS`); the first
 * refresh after it, with the network back, goes through without a reload, and
 * `refetchFailedReadsOnTokenRefresh` brings the failed reads back.
 *
 * Sized for the slowest Auth call that answers normally: sign-in, the OAuth
 * code exchange and sign-out answer in well under a second, and the emailed
 * sign-in code, which waits on the mail provider, in a few. It also keeps the
 * refresh's own retries (supabase-js tries again while it is inside its
 * 30-second tick) to two attempts.
 */
export const AUTH_REQUEST_TIMEOUT_MS = 15_000;

/**
 * Wraps `fetch` so a request to Supabase Auth is aborted once
 * {@link AUTH_REQUEST_TIMEOUT_MS} pass without an answer. Every other request
 * (Storage, PostgREST) goes through untouched, since an upload sets its own
 * limit by size. A caller's own signal still stops the request.
 */
export function withAuthRequestTimeout(
  base: typeof fetch,
  timeoutMs = AUTH_REQUEST_TIMEOUT_MS,
): typeof fetch {
  return (input, init) => {
    if (!isAuthRequest(input)) return base(input, init);
    const controller = new AbortController();
    const callerSignal =
      init?.signal ?? (input instanceof Request ? input.signal : undefined);
    const stop = () => controller.abort(callerSignal?.reason);
    if (callerSignal?.aborted) stop();
    else callerSignal?.addEventListener("abort", stop, { once: true });
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    return base(input, { ...init, signal: controller.signal }).finally(() => {
      clearTimeout(timer);
      callerSignal?.removeEventListener("abort", stop);
    });
  };
}

function isAuthRequest(input: RequestInfo | URL): boolean {
  const url =
    typeof input === "string"
      ? input
      : input instanceof URL
        ? input.href
        : input.url;
  return url.includes("/auth/v1/");
}
