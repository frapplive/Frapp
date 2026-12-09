import { HeldLookups } from './held-lookups';

/**
 * How long after a lookup starts a later request may still join it. A mobile
 * resume's requests leave the phone together but can reach the API spread over
 * a few hundred milliseconds; past that, a request makes its own lookup.
 */
export const IN_FLIGHT_JOIN_WINDOW_MS = 250;

/**
 * Lets requests that arrive together share one lookup instead of each making
 * its own (#3728).
 *
 * A mobile app resuming from a push fires about seven requests at once, and
 * a cold app open about seventy, all with the same token and chapter, and
 * each ran the same guard lookups before any handler started.
 *
 * What a joiner gives up, and its bound: a request that joins gets an answer
 * whose query left up to `joinWindowMs` before the request arrived, so a
 * change committed inside that window is not seen by it. Paul accepted that
 * bound for the session check, membership and roles on 2026-11-13 (#3752,
 * reopened after an app open of about 70 requests filled PostgREST's pool),
 * and spec/behavior/rbac.md and multi-tenancy.md state it. A request arriving
 * after the window, or after the call settled, makes its own lookup. Nothing
 * is cached beyond the call.
 *
 * Joiners share the call's fate: if the call stalls, every request that
 * joined it stalls with it, until the Supabase client gives up on the call
 * (`SUPABASE_CALL_TIMEOUT_MS`, #3771) and they all fail with it. The window
 * limits that to requests arriving within `joinWindowMs` of the call's start;
 * the next request after that starts a fresh call and takes the key over.
 *
 * Results are shared by reference, so callers copy what they put on the
 * request (`structuredClone`) rather than hand two requests one object.
 *
 * A rejection is shared too: every joiner gets it. The guards' loads resolve
 * to a `{ data, error }` result and decide per caller what to throw; the
 * repository reads behind `readSharedInBurst` reject on a PostgREST error, so
 * one failed read fails every request that joined it.
 */
export class InFlightLookups<T> {
  // A held lookup that keeps no answer past its call (#7465): one
  // implementation of the join, the takeover and the clean-up.
  private readonly lookups: HeldLookups<T>;

  constructor(options: { joinWindowMs?: number; now?: () => number } = {}) {
    this.lookups = new HeldLookups<T>(() => false, {
      holdMs: options.joinWindowMs ?? IN_FLIGHT_JOIN_WINDOW_MS,
      ...(options.now ? { now: options.now } : {}),
    });
  }

  run(key: string, load: () => PromiseLike<T>): Promise<T> {
    return this.lookups.run(key, '', load);
  }

  /** How many lookups are in flight; for tests. */
  get size(): number {
    return this.lookups.size;
  }
}
