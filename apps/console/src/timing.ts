/**
 * Where a request's time goes (#6947). Each request the server answers runs
 * inside a meter: the database calls and the waits on GitHub made while it
 * runs add to it, wherever in the code they happen, because the meter rides
 * on the request's async context rather than being passed by hand.
 *
 * What leaves the process is numbers and fixed names only: the
 * `Server-Timing` header, four fields on the request's log line, and the
 * Health page's table of the slowest pages. Never a query's text, a path's
 * query string, a cookie or a token.
 */

import { AsyncLocalStorage } from "node:async_hooks";

import type { Db } from "./db.js";

/** What one request spent. */
export interface Meter {
  startedAt: number;
  queries: number;
  dbMs: number;
  ghMs: number;
  /** Set when the answer was a page (HTML): only pages go in Health's table. */
  page?: boolean;
  /** Set once the request is known to come from a signed-in person: only theirs go in Health's table. */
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
  const meter: Meter = { startedAt: clock(), queries: 0, dbMs: 0, ghMs: 0, ...(reading ? { shared: new Map() } : {}) };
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

async function counted<T>(field: "dbMs" | "ghMs", work: () => Promise<T>): Promise<T> {
  const meter = meters.getStore();
  if (!meter) return work();
  const at = performance.now();
  if (field === "dbMs") meter.queries += 1;
  try {
    return await work();
  } finally {
    meter[field] += performance.now() - at;
  }
}

/** Runs `work` outside any request's meter: a read that may outlive the request that started it. */
export const detached = <T>(work: () => T): T => meters.exit(work);

/** Times a wait on GitHub for the current request. A page should have none (#6947). */
export const onGithub = <T>(work: Promise<T>): Promise<T> => counted("ghMs", () => work);

/**
 * The same database, counting each call against the current request. Time
 * spent waiting for a free connection counts as database time, since that
 * is time the request waited on the database.
 */
export function meteredDb(db: Db): Db {
  return {
    query: (text, params) => counted("dbMs", () => db.query(text, params)),
    exec: (sql) => counted("dbMs", () => db.exec(sql)),
    // The statements inside count one by one; the transaction itself is not a round trip of its own.
    transaction: (work) => db.transaction((tx) => work(meteredDb(tx))),
    close: () => db.close(),
  };
}

const round = (ms: number) => Math.round(ms * 10) / 10;

/** The `Server-Timing` header for a meter, as it stands at `at`: numbers and fixed names only. */
export function serverTiming(meter: Meter, at: number = performance.now()): string {
  return `total;dur=${round(at - meter.startedAt)}, db;dur=${round(meter.dbMs)};desc="${meter.queries} queries", gh;dur=${round(meter.ghMs)}`;
}

/** The fields the request's log line carries. */
export const logFields = (meter: Meter) => ({ db_ms: round(meter.dbMs), queries: meter.queries, gh_ms: round(meter.ghMs) });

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

/** One request, as Health's table keeps it. */
export interface Timed {
  path: string;
  ms: number;
  queries: number;
  /** Fetched again by an open page because something changed, not opened by a click (script.ts). */
  live: boolean;
}

/** One row of Health's table: a page pattern and how its loads went. */
export interface SlowRow {
  path: string;
  loads: number;
  medianMs: number;
  worstMs: number;
  queries: number;
}

export interface Timings {
  /** What Health's table keeps; only pages a person or their open tab asked for. */
  record(timed: Timed): void;
  /** A sample of the database round trip, in milliseconds. */
  roundTrip(ms: number): void;
  read(): { slowest: SlowRow[]; requests: number; liveShare: number | null; roundTrip: { median: number; latest: number; samples: number } | null };
}

/** The middle of some values; the mean of the two middle ones for an even count. Callers pass at least one. */
export const median = (values: readonly number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? (sorted[middle] as number) : ((sorted[middle - 1] as number) + (sorted[middle] as number)) / 2;
};

/** The last `most` requests and `samplesMost` round trips, in memory: a restart starts them again. */
export function createTimings({ most = 500, samplesMost = 60, rows = 8 } = {}): Timings {
  const kept: Timed[] = [];
  const samples: number[] = [];
  return {
    record(timed) {
      kept.push(timed);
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
        requests: kept.length,
        liveShare: kept.length ? kept.filter((one) => one.live).length / kept.length : null,
        roundTrip: samples.length ? { median: round(median(samples)), latest: round(samples[samples.length - 1] as number), samples: samples.length } : null,
      };
    },
  };
}
