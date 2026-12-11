/**
 * Where a request's time goes (#6947). Each request the server answers runs
 * inside a meter: the database calls and the waits on GitHub made while it
 * runs add to it, wherever in the code they happen, because the meter rides
 * on the request's async context rather than being passed by hand.
 *
 * Queries that run together are not added up (#7074): the meter keeps how
 * many are in flight, and counts the time with at least one in flight
 * (`dbWallMs`) and how many times a request had to start waiting on the
 * database afresh (`waves`, round trips in a row). What is left once the
 * database and GitHub waits are taken out is `other`: rendering, or the event
 * loop held up by a background job.
 *
 * What leaves the process is numbers and fixed names only: the
 * `Server-Timing` header, a few fields on the request's log line, and the
 * bars of Health › Speed. Never a query's text, a path's
 * query string, a cookie or a token.
 */

import { AsyncLocalStorage } from "node:async_hooks";
import { monitorEventLoopDelay } from "node:perf_hooks";

import type { Db } from "./db.js";

/** What one request spent. */
export interface Meter {
  startedAt: number;
  /** The meter's clock; `performance.now` outside a test. */
  clock: () => number;
  queries: number;
  /** Round trips in a row: each time the request went from no query in flight to one. */
  waves: number;
  /** Time with at least one query in flight, closed spans only (`walls` adds an open one). */
  dbWallMs: number;
  /** Time with at least one GitHub wait in flight, closed spans only. */
  ghWallMs: number;
  /** Time with a query or a GitHub wait in flight, closed spans only. */
  busyMs: number;
  /** How many waits on GitHub the request made (#7665): a page should make none. */
  ghCalls: number;
  /**
   * Time its queries spent waiting for a free database connection before they were sent (#7665), added up over its
   * queries: ten queries that each waited 100 ms say 1,000 ms, more than the request took. A request whose queries
   * queue behind others' for the pool shows it here, not as a slow database.
   */
  poolMs: number;
  /** What is in flight now, and since when each kind has been. */
  inFlight: { db: number; gh: number; dbSince: number; ghSince: number; busySince: number };
  /** Set when the answer was a page (HTML) or a React page's JSON read: only those go in Health › Speed. */
  page?: boolean;
  /** Set once the request is known to come from a signed-in person: only theirs go in Health › Speed. */
  signedIn?: boolean;
  /** Reads shared inside this one request (`once`); only a request that reads keeps any. */
  shared?: Map<string, Promise<unknown>>;
}

const meters = new AsyncLocalStorage<Meter>();

/**
 * Runs `work` as one request, with its own meter. A request that only reads
 * (`reading`) also shares a read made twice inside it (`once`); one that
 * writes never does, since what it read before its change is stale after.
 */
export function metered<T>(work: (meter: Meter) => Promise<T>, { reading = false, clock = () => performance.now() }: { reading?: boolean; clock?: () => number } = {}): Promise<T> {
  const meter: Meter = {
    startedAt: clock(),
    clock,
    queries: 0,
    waves: 0,
    dbWallMs: 0,
    ghWallMs: 0,
    busyMs: 0,
    ghCalls: 0,
    poolMs: 0,
    inFlight: { db: 0, gh: 0, dbSince: 0, ghSince: 0, busySince: 0 },
    ...(reading ? { shared: new Map() } : {}),
  };
  return meters.run(meter, () => work(meter));
}

/**
 * One read made once per request: the sidebar and the page under it both
 * want the same board, and the second asks for the first's answer. `key`
 * names the read and everything its answer depends on, except the clock,
 * which does not move far in one request. Outside a request that only
 * reads, `work` simply runs.
 */
export function once<T>(key: string, work: () => Promise<T>): Promise<T> {
  const shared = meters.getStore()?.shared;
  if (!shared) return work();
  const kept = shared.get(key) as Promise<T> | undefined;
  if (kept) return kept;
  const read = work();
  shared.set(key, read);
  // A read that failed is not kept for the next caller in the request.
  read.catch(() => shared.delete(key));
  return read;
}

/** The meter of the request this code runs for, or undefined outside one (a background job). */
export const currentMeter = (): Meter | undefined => meters.getStore();

type Kind = "db" | "gh";

/** One wait of `kind` begins: a first one in flight opens its span, and a first query opens a wave. */
export function begin(meter: Meter, kind: Kind, query = true): void {
  const at = meter.clock();
  const flight = meter.inFlight;
  if (flight.db + flight.gh === 0) flight.busySince = at;
  if (kind === "db") {
    if (query) meter.queries += 1;
    if (flight.db === 0) {
      flight.dbSince = at;
      meter.waves += 1;
    }
    flight.db += 1;
  } else {
    meter.ghCalls += 1;
    if (flight.gh === 0) flight.ghSince = at;
    flight.gh += 1;
  }
}

/** One wait of `kind` ends: the last one in flight closes its span. */
export function end(meter: Meter, kind: Kind): void {
  const at = meter.clock();
  const flight = meter.inFlight;
  if (kind === "db") {
    flight.db -= 1;
    if (flight.db === 0) meter.dbWallMs += at - flight.dbSince;
  } else {
    flight.gh -= 1;
    if (flight.gh === 0) meter.ghWallMs += at - flight.ghSince;
  }
  if (flight.db + flight.gh === 0) meter.busyMs += at - flight.busySince;
}

async function counted<T>(kind: Kind, work: () => Promise<T>, query = true): Promise<T> {
  const meter = meters.getStore();
  if (!meter) return work();
  begin(meter, kind, query);
  try {
    return await work();
  } finally {
    end(meter, kind);
  }
}

/** A meter's spans as they stand at `at`, a span still open counted up to then. */
export function walls(meter: Meter, at: number = meter.clock()) {
  const flight = meter.inFlight;
  const total = at - meter.startedAt;
  const db = meter.dbWallMs + (flight.db ? at - flight.dbSince : 0);
  const gh = meter.ghWallMs + (flight.gh ? at - flight.ghSince : 0);
  const busy = meter.busyMs + (flight.db + flight.gh ? at - flight.busySince : 0);
  return { total, db, gh, other: Math.max(0, total - busy) };
}

/** The last few hundred waits for a free database connection, a request's or a background job's: what Speed's stats say (#7665). */
const POOL_WAITS_MOST = 500;
const poolWaits: number[] = [];

/**
 * A query waited `ms` for a free connection of the pool (db.ts `connect`). Added to the current request's meter, and kept
 * for Speed's stats whoever asked: the pool's connections (db.ts `connect`) are shared by the pages, the agents' calls and
 * the background jobs, which queue up when they are all in use, and that wait is otherwise read as a slow database.
 */
export function poolWaited(ms: number): void {
  const meter = meters.getStore();
  if (meter) meter.poolMs += ms;
  poolWaits.push(ms);
  if (poolWaits.length > POOL_WAITS_MOST) poolWaits.shift();
}

/** The waits for a connection as Speed says them: the middle one and the slowest 5%, or null before any query. */
export function poolWaitsRead(): { medianMs: number; p95Ms: number; count: number } | null {
  if (!poolWaits.length) return null;
  return { medianMs: round(median(poolWaits)), p95Ms: round(p95(poolWaits)), count: poolWaits.length };
}

/** Runs `work` outside any request's meter: a read that may outlive the request that started it. */
export const detached = <T>(work: () => T): T => meters.exit(work);

/** Times a wait on GitHub for the current request. A page should have none (#6947). */
export const onGithub = <T>(work: Promise<T>): Promise<T> => counted("gh", () => work);

/**
 * The same database, counting each call against the current request. Time
 * spent waiting for a free connection counts as database time, since that
 * is time the request waited on the database.
 */
export function meteredDb(db: Db): Db {
  return {
    query: (text, params) => counted("db", () => db.query(text, params)),
    exec: (sql) => counted("db", () => db.exec(sql)),
    // The whole transaction is database time (the wait for a connection, `begin`, `commit`), so it opens a span
    // without counting a query; the statements inside count one by one, in that span.
    transaction: (work) => counted("db", () => db.transaction((tx) => work(meteredDb(tx))), false),
    close: () => db.close(),
  };
}

const round = (ms: number) => Math.round(ms * 10) / 10;

/** The `Server-Timing` header for a meter, as it stands at `at`: numbers and fixed names only. */
export function serverTiming(meter: Meter, at: number = meter.clock()): string {
  const { total, db, gh, other } = walls(meter, at);
  return `total;dur=${round(total)}, db;dur=${round(db)};desc="${meter.queries} queries, ${meter.waves} waves", pool;dur=${round(meter.poolMs)};desc="added up over its queries", gh;dur=${round(gh)};desc="${meter.ghCalls} calls", other;dur=${round(other)}`;
}

/** The fields the request's log line carries. */
export function logFields(meter: Meter, at: number = meter.clock()) {
  const { db, gh, other } = walls(meter, at);
  return { db_wall_ms: round(db), queries: meter.queries, waves: meter.waves, pool_ms: round(meter.poolMs), gh_ms: round(gh), gh_calls: meter.ghCalls, other_ms: round(other) };
}

/**
 * A path as a pattern, so pages group by what they are and not by which:
 * a number or a long token in a segment becomes `:n` or `:id`.
 */
export function pathPattern(path: string): string {
  return (
    path
      .split("/")
      .map((segment) => (/^\d+$/.test(segment) ? ":n" : segment.length > 24 || /^[0-9a-f-]{16,}$/i.test(segment) ? ":id" : segment))
      .join("/")
      .slice(0, 80) || "/"
  );
}

/** One request, as Health › Speed keeps it. */
export interface Timed {
  path: string;
  ms: number;
  queries: number;
  /** When it was answered, in milliseconds since the epoch; set by `record` when left out. */
  at?: number;
}

/** One bar of Health › Speed: a page pattern and how its loads went. */
export interface SlowRow {
  path: string;
  loads: number;
  medianMs: number;
  worstMs: number;
  /** The median number of queries a load. */
  queries: number;
}

export interface Timings {
  /** What Health › Speed keeps: only pages and JSON reads a person or their open tab asked for. */
  record(timed: Timed): void;
  /** A sample of the database round trip, in milliseconds. */
  roundTrip(ms: number): void;
  read(): {
    slowest: SlowRow[];
    /** The median of the round trips sampled. */
    roundTrip: number | null;
    /** The event loop's delay over the last full window, or null before the first window has ended. */
    loop: LoopDelay | null;
    /** The median load per `SERIES_MS` window, oldest first: what Speed's line draws. Windows with no load are left out. */
    series: { at: number; medianMs: number }[];
    /** The waits for a free database connection (`poolWaited`), or null before any query. */
    pool: ReturnType<typeof poolWaitsRead>;
  };
}

/** Speed's line: one point per five minutes, the same windows as the app's speed data (speed.ts `WINDOW_MS`). */
export const SERIES_MS = 300_000;

/** The middle of some values; the mean of the two middle ones for an even count. Callers pass at least one. */
export const median = (values: readonly number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? (sorted[middle] as number) : ((sorted[middle - 1] as number) + (sorted[middle] as number)) / 2;
};

/** The slowest 5%: the value under which 95% of them sit. Callers pass at least one. Speed's every "slowest 5%" of the console's own is this. */
export const p95 = (values: readonly number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] as number;
};

/** The event loop's delay over the last full window: its 99th percentile and its worst, in milliseconds. */
export interface LoopDelay {
  p99Ms: number;
  maxMs: number;
}

/**
 * Watches the event loop's delay in windows of `windowMs`: a background job
 * (the GitHub copy, a backup) holding the loop shows in the window it held it
 * in, where it held up pages, and is not drowned by the process's whole life.
 * Node's histogram counts each whole tick, the `resolution` included, so that
 * is taken off. Its timers hold no process open.
 */
export function watchEventLoop({ windowMs = 60_000, resolution = 20 } = {}): { read(): LoopDelay | null; stop(): void } {
  const histogram = monitorEventLoopDelay({ resolution });
  histogram.enable();
  let last: LoopDelay | null = null;
  const beyond = (ns: number) => round(Math.max(0, ns / 1e6 - resolution));
  const timer = setInterval(() => {
    if (histogram.count > 0) last = { p99Ms: beyond(histogram.percentile(99)), maxMs: beyond(histogram.max) };
    histogram.reset();
  }, windowMs);
  timer.unref();
  return {
    read: () => last,
    stop() {
      clearInterval(timer);
      histogram.disable();
    },
  };
}

let processLoop: ReturnType<typeof watchEventLoop> | undefined;
/** The process's own event loop, watched once however many servers it runs. */
const eventLoop = () => (processLoop ??= watchEventLoop()).read();

/** The last `most` requests and `samplesMost` round trips, in memory: a restart starts them again. */
export function createTimings({
  most = 500,
  samplesMost = 60,
  rows = 8,
  loop = eventLoop,
  pool = poolWaitsRead,
  clock = () => Date.now(),
}: { most?: number; samplesMost?: number; rows?: number; loop?: () => LoopDelay | null; pool?: () => ReturnType<typeof poolWaitsRead>; clock?: () => number } = {}): Timings {
  const kept: Timed[] = [];
  const samples: number[] = [];
  return {
    record(timed) {
      kept.push({ ...timed, at: timed.at ?? clock() });
      if (kept.length > most) kept.shift();
    },
    roundTrip(ms) {
      samples.push(ms);
      if (samples.length > samplesMost) samples.shift();
    },
    read() {
      const byPath = new Map<string, Timed[]>();
      for (const one of kept) byPath.set(one.path, [...(byPath.get(one.path) ?? []), one]);
      const slowest = [...byPath]
        .map(([path, loads]): SlowRow => ({
          path,
          loads: loads.length,
          medianMs: round(median(loads.map((load) => load.ms))),
          worstMs: round(Math.max(...loads.map((load) => load.ms))),
          queries: Math.round(median(loads.map((load) => load.queries))),
        }))
        .sort((a, b) => b.medianMs - a.medianMs)
        .slice(0, rows);
      return {
        slowest,
        roundTrip: samples.length ? round(median(samples)) : null,
        loop: loop(),
        series: seriesOf(kept),
        pool: pool(),
      };
    },
  };
}

/** The median load per window, oldest first. */
function seriesOf(kept: readonly Timed[]): { at: number; medianMs: number }[] {
  const byWindow = new Map<number, number[]>();
  for (const one of kept) {
    const at = Math.floor((one.at ?? 0) / SERIES_MS) * SERIES_MS;
    byWindow.set(at, [...(byWindow.get(at) ?? []), one.ms]);
  }
  return [...byWindow]
    .sort(([a], [b]) => a - b)
    .map(([at, loads]) => ({ at, medianMs: round(median(loads)) }));
}
