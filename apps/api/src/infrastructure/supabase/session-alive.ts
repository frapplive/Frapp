import type { FrappSupabaseClient } from './database.types';
import { InFlightLookups } from './in-flight-lookups';
import { SupabaseQueryError } from './supabase-query-error';
import { rememberBounded } from '#domain/utils/bounded-memo';

/**
 * How long this process trusts that a session it found live is still live.
 * A device signed out from another one is refused by every instance within
 * this, and by the instance that signed it out at once (`forgetSession`).
 */
export const SESSION_ALIVE_FOR_MS = 30_000;

/** How many sessions one process remembers. */
const REMEMBERED = 20_000;

/** Session id → when it was last found live. Process-wide. */
const alive = new Map<string, number>();

/**
 * Session id → when this process signed it out. A lookup that began before
 * then may still answer "live" from a read taken before the delete, and must
 * not put the session back in `alive` (#6564 review).
 */
const forgotten = new Map<string, number>();

/** One lookup per session across a burst of reads. */
const lookups = new InFlightLookups<boolean>();

/**
 * Whether an Auth session still exists (`member_session_alive`, #6564).
 *
 * `auth.getUser` already refuses a token whose session was deleted, so this
 * matters only for a read the auth guard verifies on the token alone (#5043),
 * which Auth never sees: without it, a device signed out from Signed-in
 * devices could keep reading until its access token expired, up to an hour.
 *
 * Throws when the lookup fails; the caller decides what a failure means.
 */
export async function sessionIsAlive(
  supabase: FrappSupabaseClient,
  sessionId: string,
  now: () => number = Date.now,
): Promise<boolean> {
  const at = alive.get(sessionId);
  if (at !== undefined && now() - at < SESSION_ALIVE_FOR_MS) return true;
  const asked = now();
  const live = await lookups.run(sessionId, async () => {
    const { data, error } = await supabase.rpc('member_session_alive', {
      p_session_id: sessionId,
    });
    if (error) throw new SupabaseQueryError(error);
    return data === true;
  });
  const signedOut = forgotten.get(sessionId);
  if (signedOut !== undefined && signedOut >= asked) {
    // Signed out here while the lookup ran: its answer predates the delete.
    alive.delete(sessionId);
    return false;
  }
  if (live) rememberBounded(alive, sessionId, now(), REMEMBERED);
  else alive.delete(sessionId);
  return live;
}

/** Drop what this process remembers of a session it just signed out. */
export function forgetSession(
  sessionId: string,
  now: () => number = Date.now,
): void {
  alive.delete(sessionId);
  rememberBounded(forgotten, sessionId, now(), REMEMBERED);
}

/** For specs: forget every session. */
export function forgetAllSessions(): void {
  alive.clear();
  forgotten.clear();
}
