import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Makes a private join wait for the member's token instead of going out as
 * nobody.
 *
 * realtime-js copies its cached token (`accessTokenValue`) into a channel's
 * join at `subscribe()` time, without waiting. supabase-js only fills that
 * cache asynchronously: from `getSession()` once auth has loaded the stored
 * session (and refreshed it, when the app was asleep long enough for it to
 * expire), and from its own `INITIAL_SESSION` / `TOKEN_REFRESHED` listener.
 * Until then the cache is empty, or holds the project's API key, which is what
 * `getSession()` answers while it has no session. A join sent in that window
 * is checked by `realtime.messages` RLS as the anonymous role and refused
 * with `Unauthorized: You do not have permissions to read from this Channel
 * topic`.
 *
 * On staging on 2026-12-03 that was 153 of the dashboard's 156 Realtime
 * errors in the previous 24 hours (Supabase logs, `source = 'realtime_logs'`,
 * grouped by `log_attributes['error_code']` and `['iss']`): every one a
 * `chat:channel:`, `notif:`, `presence:chapter:` or `events:` join checked
 * with the API key's claims, from phones opened after a while asleep and from
 * web page loads, on channels the member could read. Most passed on the next
 * attempt, but some were still refused 10 s on, past `REFUSAL_CONFIRM_MS`,
 * which gives the topic up until the next new token (#5765): the open thread
 * says it is no longer available, and notification pings stop.
 *
 * So, before a private join: when the cache holds no member token, ask
 * Realtime to read it (`setAuth()`, which goes through `getSession()` and so
 * waits for auth to finish loading), and join once that settles. One read is
 * shared by every join waiting on the same client, and it is capped at
 * `REALTIME_AUTH_WAIT_MS` so a session that can't be read (offline with an
 * expired token) joins as before and the refusal handling takes it from there.
 *
 * Returns `null` when the cache already holds a member token, which is every
 * join once auth has loaded, so a caller can stay synchronous on that path
 * (the chat manager installs a channel in the same tick as its attach then).
 * Only a join made before that, on a cold start or a page load, waits.
 */
export const REALTIME_AUTH_WAIT_MS = 5_000;

type RealtimeAuthSurface = {
  accessTokenValue?: string | null;
  setAuth?: (token?: string | null) => Promise<void>;
};

const pending = new WeakMap<object, Promise<void>>();

export function realtimeAuthPending(
  client: SupabaseClient,
): Promise<void> | null {
  const realtime = (client as Partial<SupabaseClient>).realtime as
    RealtimeAuthSurface | undefined;
  // A test double without Realtime auth: nothing to wait for.
  if (!realtime || typeof realtime.setAuth !== "function") return null;
  const apiKey = (client as unknown as { supabaseKey?: unknown }).supabaseKey;
  const token = realtime.accessTokenValue;
  if (token && token !== apiKey) return null;

  const inFlight = pending.get(realtime);
  if (inFlight) return inFlight;

  let timer: ReturnType<typeof setTimeout> | null = null;
  const read = Promise.race([
    Promise.resolve()
      .then(() => realtime.setAuth?.())
      // supabase-js may have started its own `setAuth(token)` meanwhile, and
      // Realtime lets the newer one win: ours then returns before the token
      // lands, so wait for that one too.
      .then(
        () =>
          (realtime as { _authPromise?: Promise<void> | null })._authPromise ??
          undefined,
      )
      .catch(() => {
        // A failed read leaves the join to go out as it would have; the
        // refusal handling covers what follows.
      }),
    new Promise<void>((resolve) => {
      timer = setTimeout(resolve, REALTIME_AUTH_WAIT_MS);
    }),
  ]).finally(() => {
    if (timer) clearTimeout(timer);
    pending.delete(realtime);
  });
  pending.set(realtime, read);
  return read;
}
