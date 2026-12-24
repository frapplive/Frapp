import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * How many outbound calls one request made, by where they went (#7606).
 *
 * Sentry's `http.client` spans per `http.server` span count every outbound
 * HTTPS call, so "12 trips" on a read mixed database reads with Auth and
 * Storage calls. This counts them apart, for every request and with no
 * sampling: `db` is a PostgREST call (`/rest/v1/`, RPCs included), `auth` is Supabase Auth
 * (`/auth/v1/`), `storage` is Supabase Storage (`/storage/v1/`), and `other`
 * is anything else that went through the Supabase client's fetch.
 *
 * `requestTripsMiddleware` opens one store per request, and the totals go on
 * the request's Sentry span as `db.trips`, `db.ms`, `auth.calls` and
 * `storage.calls` when the response finishes. The same store gives #7512's
 * speed recorder its time split: the wall time with any call in flight,
 * before and after the checks end (`markChecksDone`), and the held lookups.
 * A job opens one too (`runJob`). Code outside both has no store and counts
 * nothing.
 */
export interface RequestTrips {
  /** PostgREST calls. */
  db: number;
  /**
   * Milliseconds spent waiting on `db` calls, summed (parallel calls overlap).
   * A call is timed to its response's headers, so a large body's transfer is
   * not in it.
   */
  dbMs: number;
  auth: number;
  storage: number;
  other: number;
  /**
   * Each call's kind and target, in the order they ended, kept only when
   * `LOG_REQUEST_TRIPS=1` (measuring on the local stack); otherwise empty.
   */
  calls: string[];
  /**
   * When the count opened (`performance.now()`), for #7512's time split.
   */
  openedAt: number;
  /**
   * When the guards finished and the handler's side began
   * ({@link markChecksDone}), or `undefined` while the request is still in
   * its checks (a request a guard refused never leaves them).
   */
  checksDoneAt?: number;
  /**
   * Wall time with at least one call of any kind in flight, by side: during
   * the checks (middleware and guards) and after them (the handler). Unlike
   * `dbMs`, parallel calls are counted once, so each side's figure fits
   * inside that side's own time (#7512).
   */
  callWallMs: { checks: number; handler: number };
  /** Calls in flight now, and since when at least one has been. */
  inFlight: number;
  busySince: number;
  /**
   * Request-context lookups (`requestContextLookups`) answered from a held
   * or in-flight read, and read afresh (#7512). The other joined lookups
   * are not counted here.
   */
  heldHits: number;
  heldMisses: number;
  /** What this request's or job's own row will say (`rows.ts`). */
  row: RowInProgress;
}

export type Facts = Record<string, string | number | boolean>;

/** Who a row is about, as raw ids; only their codes are ever written. */
export interface RowWho {
  userId?: string;
  chapterId?: string;
  /** Whether the request uses a quiet feature (`quiet-features.ts`); unset outside one. */
  quiet?: boolean;
}

interface RowInProgress {
  /** `record()`'s facts, by name. */
  facts: Record<string, Facts>;
  /** The refusal's code, or where something went wrong although it answered. */
  code?: string;
  /** Whether what `code` names cost the job the work it ran for. */
  lost?: boolean;
  sentryId?: string;
  /** Why its body was refused, before any route was looked for. */
  unread?: string;
  /** Who the request is about, as far as its guards have got, or the job. */
  about?: () => RowWho;
  written: boolean;
}

export type TripKind = 'db' | 'auth' | 'storage' | 'other';

const storage = new AsyncLocalStorage<RequestTrips>();

function emptyTrips(): RequestTrips {
  return {
    db: 0,
    dbMs: 0,
    auth: 0,
    storage: 0,
    other: 0,
    calls: [],
    openedAt: performance.now(),
    callWallMs: { checks: 0, handler: 0 },
    inFlight: 0,
    busySince: 0,
    heldHits: 0,
    heldMisses: 0,
    row: { facts: {}, written: false },
  };
}

/** Runs `fn` with a fresh count; every trip made inside it is counted there. */
export function runCountingTrips<T>(fn: () => T): T {
  return storage.run(emptyTrips(), fn);
}

/**
 * Runs `fn` and answers what it made, for a test or a measurement script.
 * A count already open around the caller is left as it was.
 */
export async function countTrips<T>(
  fn: () => Promise<T>,
): Promise<{ result: T; trips: RequestTrips }> {
  const trips = emptyTrips();
  const result = await storage.run(trips, fn);
  return {
    result,
    trips: {
      ...trips,
      calls: [...trips.calls],
      callWallMs: { ...trips.callWallMs },
    },
  };
}

/** The open count, or `undefined` outside one. */
export function currentTrips(): Readonly<RequestTrips> | undefined {
  return storage.getStore();
}

/** Where a call to the Supabase origin went, by its path. */
export function tripKindOf(pathname: string): TripKind {
  if (pathname.startsWith('/rest/v1/')) return 'db';
  if (pathname.startsWith('/auth/v1/')) return 'auth';
  if (pathname.startsWith('/storage/v1/')) return 'storage';
  return 'other';
}

/**
 * Records one call that took `ms` (only a `db` call's time is kept), and
 * names it (`target`: a path, never a query string) when calls are kept.
 */
export function recordTrip(kind: TripKind, ms: number, target?: string): void {
  const trips = storage.getStore();
  if (!trips) return;
  trips[kind] += 1;
  if (kind === 'db') trips.dbMs += ms;
  // Read each time, as the middleware reads it, so the two can't disagree
  // when the flag comes from an env file loaded after this module.
  if (target && process.env.LOG_REQUEST_TRIPS === '1') {
    trips.calls.push(`${kind} ${target}`);
  }
}

/**
 * Counts `call` as one trip of `kind`, timing it from the start to when its
 * promise settles. Outside a count it only runs `call`.
 */
export function countedTrip<T>(
  kind: TripKind,
  call: () => Promise<T>,
  target?: string,
): Promise<T> {
  const trips = storage.getStore();
  if (!trips) return call();
  const started = performance.now();
  callStarted(trips, started);
  let pending: Promise<T>;
  try {
    pending = call();
  } catch (error) {
    callEnded(trips, performance.now());
    recordTrip(kind, performance.now() - started, target);
    throw error;
  }
  return pending.finally(() => {
    const ended = performance.now();
    callEnded(trips, ended);
    recordTrip(kind, ended - started, target);
  });
}

function callStarted(trips: RequestTrips, now: number): void {
  if (trips.inFlight === 0) trips.busySince = now;
  trips.inFlight += 1;
}

function callEnded(trips: RequestTrips, now: number): void {
  trips.inFlight = Math.max(0, trips.inFlight - 1);
  if (trips.inFlight === 0) addBusy(trips, now);
}

/** Adds the busy stretch since `busySince` to the side the request is on. */
function addBusy(trips: RequestTrips, now: number): void {
  const side = trips.checksDoneAt === undefined ? 'checks' : 'handler';
  trips.callWallMs[side] += Math.max(0, now - trips.busySince);
  trips.busySince = now;
}

/**
 * Marks the end of the request's checks (#7512): the guards have passed and
 * the handler's side begins. A call still in flight is split at this moment,
 * its time before it to the checks and after it to the handler. Only the
 * first mark counts.
 */
export function markChecksDone(now: number = performance.now()): void {
  const trips = storage.getStore();
  if (!trips || trips.checksDoneAt !== undefined) return;
  if (trips.inFlight > 0) addBusy(trips, now);
  trips.checksDoneAt = now;
}

/**
 * Wall time with a call in flight so far, by side, counting a stretch still
 * open at `now`. For reading when the response finishes.
 */
export function callWallAt(
  trips: Readonly<RequestTrips>,
  now: number,
): { checks: number; handler: number } {
  const open = trips.inFlight > 0 ? Math.max(0, now - trips.busySince) : 0;
  const side = trips.checksDoneAt === undefined ? 'checks' : 'handler';
  return {
    ...trips.callWallMs,
    [side]: trips.callWallMs[side] + open,
  };
}

/**
 * Waits on a call another request started (a joined lookup), counting the
 * wait as call time in this request's split, but not as a trip of its own:
 * the request that started it counted that (#7512).
 */
export function awaitShared<T>(call: Promise<T>): Promise<T> {
  const trips = storage.getStore();
  if (!trips) return call;
  callStarted(trips, performance.now());
  return call.finally(() => callEnded(trips, performance.now()));
}

/**
 * Records whether a request-context lookup was answered by a held or
 * in-flight read (`hit`) or read afresh (#7512). Outside a count, nothing.
 */
export function noteHeldLookup(hit: boolean): void {
  const trips = storage.getStore();
  if (!trips) return;
  if (hit) trips.heldHits += 1;
  else trips.heldMisses += 1;
}

/** Notes on the open row why it ended as it did. */
export function noteOnRow(
  note: Pick<RowInProgress, 'code' | 'lost' | 'sentryId' | 'unread'>,
): void {
  const row = storage.getStore()?.row;
  if (row) Object.assign(row, note);
}

/**
 * Notes on the open row where a catch kept a failure: the first that lost
 * work, else the first there was.
 */
export function noteCaughtOnRow(site: string, lost: boolean): void {
  const row = storage.getStore()?.row;
  if (row && (!row.code || (lost && !row.lost))) {
    noteOnRow({ code: site, lost });
  }
}

/** The span attributes a request's count becomes. */
export function tripAttributes(
  trips: Readonly<
    Pick<RequestTrips, 'db' | 'dbMs' | 'auth' | 'storage' | 'other'>
  >,
): Record<string, number> {
  return {
    'db.trips': trips.db,
    'db.ms': Math.round(trips.dbMs),
    'auth.calls': trips.auth,
    'storage.calls': trips.storage,
    'other.calls': trips.other,
  };
}
