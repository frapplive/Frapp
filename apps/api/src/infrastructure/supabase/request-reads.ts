import { AsyncLocalStorage } from 'node:async_hooks';
import { InFlightLookups } from './in-flight-lookups';

/**
 * One read per request for the lookups every chat request repeats (#3728).
 *
 * A request's guards read the caller's membership and roles, and the handler's
 * access checks (`ChannelAccessService`, `RbacService`) then read the same
 * rows again, two or three times on a channel list, one after another. On a
 * resume burst every one of those is a round trip to Supabase. Inside one
 * request they now share the first read, and the guards' reads start while
 * the session check is still in flight (`prefetchChapterContext`). The keys
 * are `readMemberByUserAndChapter` and `readRolesByIds` (so every
 * `findByUserAndChapter` / `findByIds` call in the request) and
 * `ChapterGuard`'s user and chapter rows. With a chapter named, the prefetch
 * gets all four from one call (`get_request_context`, #3583): the user and
 * chapter rows through `readOncePerRequest` as before, the membership and
 * roles recorded with `keepForRequest`.
 *
 * **Across requests, only a burst's in-flight reads.** The store is created
 * per request by `requestReadsMiddleware` and dies with it. `GET` and `HEAD`
 * requests that arrive together may also join a membership or role read (and
 * the guards' session and `get_request_context` checks) that another such
 * request started at most `IN_FLIGHT_JOIN_WINDOW_MS` earlier
 * (`sharesBurstLookups`, `readSharedInBurst`), the bound Paul accepted on
 * 2026-11-13 (#3752; `spec/behavior/rbac.md` § Permission Check Algorithm,
 * `spec/behavior/multi-tenancy.md`). A request that may write makes every
 * check itself, so a role change or a removal stops a write at once, and
 * every read that arrives after the window sees it too.
 *
 * **A write's handler reads afresh.** A `GET` or `HEAD` keeps its store to the
 * end. Any other method keeps it only through the guards:
 * `RequestReadsInterceptor` seals it before the handler runs, and from then on
 * every read goes to the database unless the handler opens an explicit
 * `runWithSharedReads` scope around a read-only phase (once that scope ends,
 * reads go straight to the database again). So a handler that changes a
 * membership or a role and then reads it back is never handed the row as it
 * was before its own write. A few busy handlers that change neither (sending a
 * message, marking a channel read) are marked `@KeepsGuardReads()` and keep
 * the store to the end, as a `GET` does.
 *
 * Code that runs outside a request (workers, crons, tests that build a service
 * by hand) has no store and reads straight through.
 */
const READ_METHODS = new Set(['GET', 'HEAD']);

const burstReads = new InFlightLookups<unknown>();

/**
 * Runs `read`, or joins the same `key`'s read that another request started at
 * most `IN_FLIGHT_JOIN_WINDOW_MS` ago (#3752). Only in a `GET` or `HEAD`
 * request (`sharesBurstLookups`): a request that may write, a worker or a
 * cron reads the database itself. The answer is shared by reference, so call
 * it inside `readOncePerRequest`, which hands each caller a copy.
 */
export function readSharedInBurst<T>(
  key: string,
  read: () => Promise<T>,
): Promise<T> {
  if (!sharesBurstLookups()) return read();
  return burstReads.run(key, read) as Promise<T>;
}

interface RequestReads {
  readonly reads: Map<string, Promise<unknown>>;
  /**
   * True for a method that may write. Such a store is sealed at the handler,
   * unless the route is marked `@KeepsGuardReads()`.
   */
  readonly writes: boolean;
  sealed: boolean;
  /** What {@link readEarly} started for this request's handler. */
  early?: Promise<ReadonlyMap<string, unknown>>;
  /** When it did (`Date.now()`). */
  earlySince?: number;
}

const storage = new AsyncLocalStorage<RequestReads>();

/** Runs `fn` with a fresh store for one request made with `method`. */
export function runWithRequestReads<T>(method: string, fn: () => T): T {
  return storage.run(
    {
      reads: new Map(),
      writes: !READ_METHODS.has(method.toUpperCase()),
      sealed: false,
    },
    fn,
  );
}

/**
 * Called as the handler is about to run. A write request's store stops
 * answering, so the handler's own reads see its own writes.
 */
export function sealRequestReadsForWrites(): void {
  const store = storage.getStore();
  if (store?.writes) store.sealed = true;
}

/**
 * Whether this request may join a lookup another request already started
 * (#3752): only a `GET` or `HEAD` request, inside its store. A request that
 * may write checks its session, membership and roles itself, so a revocation
 * committed a moment earlier still stops it.
 */
export function sharesBurstLookups(): boolean {
  const store = storage.getStore();
  return store !== undefined && !store.writes;
}

/** Whether a read made now would be kept for the rest of the request. */
export function requestReadsActive(): boolean {
  const store = storage.getStore();
  return store !== undefined && !store.sealed;
}

/**
 * Returns the request's earlier result for `key`, or runs `read` and keeps its
 * promise for the rest of the request. Concurrent callers within the request
 * share one in-flight read. A failed read is forgotten, so a later caller in
 * the same request tries again.
 *
 * When the request store is absent or sealed (for example, inside a `POST`
 * handler's read-only fan-out wrapped in {@link runWithSharedReads}), falls
 * back to the active shared-read scope before reading straight through.
 *
 * Each caller gets its own copy (`structuredClone`), so one consumer mutating
 * a row cannot change what another sees.
 */
export async function readOncePerRequest<T>(
  key: string,
  read: () => Promise<T>,
): Promise<T> {
  const store = storage.getStore();
  if (store && !store.sealed) return readOnceIn(store.reads, key, read);
  const shared = sharedScope.getStore();
  if (shared) return readOnceIn(shared, key, read);
  return read();
}

/**
 * The memo both stores share: the first caller's read is kept under `key`,
 * concurrent callers join it, a failed read is forgotten so a later caller
 * tries again, and every caller gets its own copy (`structuredClone`).
 */
async function readOnceIn<T>(
  reads: Map<string, Promise<unknown>>,
  key: string,
  read: () => Promise<T>,
): Promise<T> {
  let pending = reads.get(key) as Promise<T> | undefined;
  if (!pending) {
    pending = read();
    reads.set(key, pending);
    const settled = pending;
    settled.catch(() => {
      if (reads.get(key) === settled) reads.delete(key);
    });
  }
  return structuredClone(await pending);
}

/**
 * One read per scope for the rows a read-only fan-out asks for again and
 * again (#5755): `GET /v1/bootstrap` runs about twenty route handlers at once,
 * and several of them read the caller's `users` row, the chapter, the role
 * list, the channel list, the block list and so on, each for itself.
 *
 * Narrower than {@link readOncePerRequest} on purpose. That store holds two
 * keys every request repeats (membership, roles by id) for the whole of a
 * `GET`; these keys cover rows a `GET` handler could itself change and read
 * back (an auth sync writes `users`, for one), so they are kept only inside
 * an explicit {@link runWithSharedReads} that the caller opens around reads
 * alone. Everywhere else `readOnceShared` reads straight through, so a route
 * on its own behaves exactly as it did.
 */
const sharedScope = new AsyncLocalStorage<Map<string, Promise<unknown>>>();

/**
 * Runs `fn` with a fresh shared-read scope. Only for code that makes no
 * writes: a row read inside it is handed to every later reader in it as it
 * was first read.
 */
export function runWithSharedReads<T>(fn: () => T): T {
  return openSharedReads()(fn);
}

/**
 * {@link runWithSharedReads} for reads that one function can't wrap: every
 * `fn` handed to the returned runner shares the same rows. An Ask round's
 * look-ups start one by one, between the lines that tell the member about
 * each, and nearly all of them first ask who the member is and what they may
 * open.
 */
export function openSharedReads(): <T>(fn: () => T) => T {
  const reads = new Map<string, Promise<unknown>>();
  return (fn) => sharedScope.run(reads, fn);
}

/**
 * Starts one call that answers many of the handler's reads, while the guards
 * are still checking the session. `load` answers the rows by shared-read key.
 *
 * Nothing it reads is used unless the guards let the request through: the
 * rows wait here until the handler opens {@link runWithEarlyReads}, and the
 * handler's own access rules then judge them as they judge rows they read
 * themselves. `load` must not reject; one that finds nothing answers an empty
 * map, and the handler makes each read itself.
 *
 * A route that writes may use it for its access check alone: it opens the scope
 * around that check and closes it before its first write, so nothing it reads
 * back can predate the write. Does nothing outside a request.
 */
export function readEarly(
  load: () => Promise<ReadonlyMap<string, unknown>>,
): void {
  const store = storage.getStore();
  if (!store || store.early) return;
  store.earlySince = Date.now();
  store.early = load();
}

/**
 * Drops what {@link readEarly} started, unless that was after `changedAt`: for
 * a row it may hold that this request, or another a moment ago, has written.
 * The handler then reads afresh.
 */
export function forgetEarlyReads(changedAt = Infinity): void {
  const store = storage.getStore();
  if (store && (store.earlySince ?? 0) <= changedAt) store.early = undefined;
}

/**
 * {@link runWithSharedReads}, starting from the rows {@link readEarly} fetched
 * for this request, if it did.
 */
export async function runWithEarlyReads<T>(fn: () => Promise<T>): Promise<T> {
  const early = await storage.getStore()?.early;
  const reads = new Map<string, Promise<unknown>>();
  for (const [key, value] of early ?? []) {
    reads.set(key, Promise.resolve(value));
  }
  return sharedScope.run(reads, fn);
}

/** Every row of one kind that hangs off a set of ids, as an early read keeps them. */
export interface CoveredRows {
  ids: readonly string[];
  rows: readonly object[];
}

/**
 * The rows whose `column` is one of `ids`: picked out of the
 * {@link CoveredRows} an early read kept under `key` when it covers every one
 * of them, or `read`'s own.
 */
export async function readCoveredRows<T extends object>(
  key: string,
  column: keyof T,
  ids: readonly string[],
  read: () => Promise<T[]>,
): Promise<T[]> {
  const kept = sharedScope.getStore()?.get(key) as
    Promise<CoveredRows> | undefined;
  if (kept) {
    const { ids: covered, rows } = await kept;
    const known = new Set(covered);
    if (ids.every((id) => known.has(id))) {
      const wanted = new Set<unknown>(ids);
      return structuredClone(
        (rows as readonly T[]).filter((row) => wanted.has(row[column])),
      );
    }
  }
  return read();
}

/**
 * Whether this scope has already started (or finished) the read for `key`,
 * so a narrower read can be answered from it at no cost. False outside a
 * scope, and for a read that failed.
 */
export function hasSharedRead(key: string): boolean {
  return sharedScope.getStore()?.has(key) ?? false;
}

/**
 * Inside {@link runWithSharedReads}, the scope's earlier result for `key`, or
 * `read`'s, kept for the rest of the scope (a copy for each caller; a failure
 * is forgotten). Outside one, just `read()`.
 */
export function readOnceShared<T>(
  key: string,
  read: () => Promise<T>,
): Promise<T> {
  const reads = sharedScope.getStore();
  return reads ? readOnceIn(reads, key, read) : read();
}

/**
 * Records `value` as the request's answer for `key`, as if a read had just
 * returned it, unless something already holds that key. For one call that
 * answers several keys' reads at once (`get_request_context`, #3583): each
 * reader then finds its own row. Does nothing outside a request or once the
 * store is sealed, so it never hands a write's handler a row from before its
 * own write.
 */
export function keepForRequest(key: string, value: unknown): void {
  const store = storage.getStore();
  if (!store || store.sealed || store.reads.has(key)) return;
  store.reads.set(key, Promise.resolve(value));
}
