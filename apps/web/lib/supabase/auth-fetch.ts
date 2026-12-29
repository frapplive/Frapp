/**
 * How long one token request to Supabase Auth (`/auth/v1/token`: the sign-in
 * refresh, a password sign-in, the OAuth and emailed-link code exchange) may
 * wait for an answer.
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
 * Of the rest, only a sign-out is bounded. The calls that send an email before
 * they answer (`/otp`, `/signup`, `/resend`, `/recover`, an email change) can
 * wait on a slow mail provider, and aborting one doesn't stop the email: the
 * member would see an error for a code already on its way, then the
 * per-email cooldown on a second try. A sign-out (`/logout`) has its own,
 * shorter one ({@link SIGN_OUT_TIMEOUT_MS}). Token requests
 * answer in well under a second; 15 seconds also keeps the refresh's own
 * retries (supabase-js tries again while inside its 30-second tick) to two.
 *
 * The bound ends when the response's headers arrive. A body that stalls after
 * them still holds the refresh; aborting there would fail as a non-retryable
 * error, which supabase-js reads as a refused refresh and, once the access
 * token has expired, signs out on, so it is left alone. A token body is a few hundred bytes sent with its headers.
 */
export const AUTH_REQUEST_TIMEOUT_MS = 15_000;

/**
 * How long a sign-out waits for Auth to end the session (`/auth/v1/logout`).
 * supabase-js has dropped this browser's copy before it asks, so the page is
 * already signed out and only waiting to leave for sign-in.
 */
export const SIGN_OUT_TIMEOUT_MS = 3_000;

/**
 * Wraps `fetch` so a token request or a sign-out sent to Supabase Auth is
 * aborted once its limit passes without an answer. Every other request
 * (the rest of Auth, Storage, PostgREST) goes through untouched; an upload
 * sets its own limit by size. A caller's own signal still stops the request.
 */
export function withAuthRequestTimeout(base: typeof fetch): typeof fetch {
  return (input, init) => {
    const timeoutMs = timeoutFor(input);
    if (timeoutMs === null) return base(input, init);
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

function timeoutFor(input: RequestInfo | URL): number | null {
  const url =
    typeof input === "string"
      ? input
      : input instanceof URL
        ? input.href
        : input.url;
  if (/\/auth\/v1\/token(?:\?|$)/.test(url)) return AUTH_REQUEST_TIMEOUT_MS;
  if (/\/auth\/v1\/logout(?:\?|$)/.test(url)) return SIGN_OUT_TIMEOUT_MS;
  return null;
}
