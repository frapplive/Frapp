import { pruneBefore, type Db } from "./db.js";
import type { Env } from "./speed.js";

/**
 * The API's own speed record (#7512): what the API's recorder
 * (apps/api/src/infrastructure/observability/route-speed/) counted, every
 * request and exactly, posted here once a minute to `POST /ingest/api-speed`
 * with a Google identity token for the API's own runtime account
 * (google-identity.ts), and added into hours (migration 0055).
 *
 * Only route templates, counts, times and the calling app and version come in:
 * never a member, an address, a concrete path or a body. A report that is not
 * shaped exactly as the recorder sends it is refused whole.
 *
 * A minute is added once: `api_speed_minutes` remembers each instance's minutes,
 * so a minute sent again after an answer was lost is skipped. Every sum and the
 * merge of the time buckets happen in the database, so nothing is read back
 * while a report is stored, and a read of the record returns only what the page
 * draws (Speed's egress, #7776).
 */

export const INGEST_API_SPEED = "/ingest/api-speed";
/** The API's runtime accounts (`scripts/ci/lib/environments.mjs` `cloudRunRuntime`); api-speed.spec.ts holds them to `.github/environments.json`. */
export const RUNTIME_ACCOUNTS: Readonly<Record<Env, string>> = {
  staging: "frapp-api-runtime@cs-project-6vw9f5xp.iam.gserviceaccount.com",
  production: "frapp-api-runtime@cs-project-nyit2x59.iam.gserviceaccount.com",
};
/** The largest report taken: thirty held minutes of a busy instance fit well inside it. */
export const MAX_REPORT_BYTES = 4 * 1024 * 1024;
/** The recorder holds at most 30 minutes for a console it cannot reach; a little room over that. */
export const MOST_MINUTES = 40;
/** The recorder's caps (route-speed-recorder.ts `MOST_ROUTES`, `MOST_CALLERS`), each plus its `(other)` row. */
export const MOST_ROUTES = 301;
export const MOST_CALLERS = 201;
/** A minute older than this is refused: past it, `api_speed_minutes` may have forgotten it was counted. */
export const OLDEST_MINUTE_MS = 86_400_000;
/** Minutes remembered (and the 7-day view's cold starts read from them). */
export const MINUTES_KEPT_DAYS = 8;
/** Hours kept: as long as the other speed windows (speed.ts `KEPT_DAYS`). */
export const HOURS_KEPT_DAYS = 31;

/**
 * The time buckets, the same as the API's `speed-buckets.ts`: bucket 0 holds
 * answers under 1 ms, bucket `i` (1 to 127) holds `[2^((i-1)/8), 2^(i/8))` ms,
 * and the last also takes everything past it. Both specs check the same test
 * vector, so neither side can change alone.
 */
export const SPEED_BUCKETS = 128;
const STEPS_PER_DOUBLING = 8;

export function speedBucket(ms: number): number {
  if (!(ms >= 1)) return 0;
  return Math.min(SPEED_BUCKETS - 1, 1 + Math.floor(Math.log2(ms) * STEPS_PER_DOUBLING));
}

export function bucketBounds(index: number): [number, number] {
  if (index <= 0) return [0, 1];
  return [2 ** ((index - 1) / STEPS_PER_DOUBLING), 2 ** (index / STEPS_PER_DOUBLING)];
}

/**
 * A quantile read inside its bucket on a log scale, as the API's `quantileOf`
 * reads one: `within` is how far into the bucket the rank falls, 0 to 1.
 */
export function withinBucket(index: number, within: number): number {
  const [low, high] = bucketBounds(index);
  if (low === 0) return high * within;
  return low * (high / low) ** within;
}

/** The `q` quantile of sparse counts (`[bucket, count, …]`), or null for none: the API's `quantileOf`, for the specs to hold the SQL to. */
export function quantileOf(sparse: readonly number[], q: number): number | null {
  let total = 0;
  for (let i = 1; i < sparse.length; i += 2) total += sparse[i] as number;
  if (total === 0) return null;
  const rank = q * total;
  let seen = 0;
  for (let i = 0; i < sparse.length; i += 2) {
    const count = sparse[i + 1] as number;
    if (seen + count >= rank) return withinBucket(sparse[i] as number, count === 0 ? 0.5 : (rank - seen) / count);
    seen += count;
  }
  return bucketBounds(sparse[sparse.length - 2] as number)[1];
}

/** One route's minute as the recorder sends it (route-speed-recorder.ts `RouteMinute`). */
export interface RouteMinute {
  route: string;
  calls: [number, number, number, number];
  counts: number[];
  totalMs: number;
  waitMs: number;
  checksMs: number;
  dbMs: number;
  codeMs: number;
  dbCalls: number;
  authCalls: number;
  storageCalls: number;
  otherCalls: number;
  heldHits: number;
  heldMisses: number;
}

export interface CallerMinute {
  route: string;
  app: string;
  version: string;
  calls: number;
  hidden: number;
}

export interface MinuteReport {
  at: Date;
  cold: boolean;
  routes: RouteMinute[];
  callers: CallerMinute[];
}

export interface SpeedReport {
  env: Env;
  instance: string;
  revision: string;
  minutes: MinuteReport[];
}

/** A report that is not what the recorder sends; its words name the part, never the value. */
export class BadReport extends Error {}

const MS_FIELDS = ["totalMs", "waitMs", "checksMs", "dbMs", "codeMs"] as const;
const COUNT_FIELDS = ["dbCalls", "authCalls", "storageCalls", "otherCalls", "heldHits", "heldMisses"] as const;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isCount = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const isMs = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;
const text = (value: unknown, most: number, least = 1): value is string => typeof value === "string" && value.length >= least && value.length <= most;

function bad(what: string): never {
  throw new BadReport(what);
}

function routeOf(value: unknown): RouteMinute {
  if (!isRecord(value)) bad("a route that is not an object");
  const { route, calls, counts } = value;
  if (!text(route, 200)) bad("a route's name");
  if (!Array.isArray(calls) || calls.length !== 4 || !calls.every(isCount)) bad("a route's calls");
  if (!Array.isArray(counts) || counts.length % 2 !== 0 || counts.length > 2 * SPEED_BUCKETS) bad("a route's time buckets");
  let last = -1;
  let counted = 0;
  for (let i = 0; i < counts.length; i += 2) {
    const index = counts[i];
    const count = counts[i + 1];
    if (!isCount(index) || index >= SPEED_BUCKETS || index <= last || !isCount(count) || count === 0) bad("a route's time buckets");
    last = index;
    counted += count;
  }
  const answered = (calls as number[]).reduce((sum, one) => sum + one, 0);
  // Every answer is counted once by class and once by time: the two must agree.
  if (counted !== answered || answered === 0) bad("a route's time buckets against its calls");
  for (const field of MS_FIELDS) if (!isMs(value[field])) bad(`a route's ${field}`);
  for (const field of COUNT_FIELDS) if (!isCount(value[field])) bad(`a route's ${field}`);
  return {
    route,
    calls: calls as [number, number, number, number],
    counts: counts as number[],
    ...(Object.fromEntries(MS_FIELDS.map((field) => [field, value[field] as number])) as Pick<RouteMinute, (typeof MS_FIELDS)[number]>),
    ...(Object.fromEntries(COUNT_FIELDS.map((field) => [field, value[field] as number])) as Pick<RouteMinute, (typeof COUNT_FIELDS)[number]>),
  };
}

function callerOf(value: unknown): CallerMinute {
  if (!isRecord(value)) bad("a caller that is not an object");
  const { route, app, version, calls, hidden } = value;
  if (!text(route, 200) || !text(app, 40) || !text(version, 40, 0) || !isCount(calls) || !isCount(hidden) || hidden > calls) bad("a caller");
  return { route, app, version, calls, hidden };
}

/** The report in `body`, checked field by field against what the recorder sends (console-speed-sender.ts `SpeedReport`). */
export function parseReport(body: unknown, now: Date): SpeedReport {
  if (!isRecord(body) || body.v !== 1) bad("not a version 1 report");
  const { env, instance, revision, minutes } = body;
  if (env !== "staging" && env !== "production") bad("its environment");
  if (typeof instance !== "string" || !/^[0-9a-f]{8}$/.test(instance)) bad("its instance");
  if (!text(revision, 100, 0)) bad("its revision");
  if (!Array.isArray(minutes) || minutes.length > MOST_MINUTES) bad("its minutes");
  const seen = new Set<number>();
  const parsed = minutes.map((minute): MinuteReport => {
    if (!isRecord(minute)) bad("a minute that is not an object");
    const at = new Date(typeof minute.at === "string" ? minute.at : Number.NaN);
    const time = at.getTime();
    // A minute on its mark, from the last day, and none from the future (a minute of the two clocks' drift allowed).
    if (!Number.isFinite(time) || time % 60_000 !== 0 || time > now.getTime() || time < now.getTime() - OLDEST_MINUTE_MS) bad("a minute's time");
    if (seen.has(time)) bad("a minute sent twice in one report");
    seen.add(time);
    if (typeof minute.cold !== "boolean") bad("a minute's cold start");
    if (!Array.isArray(minute.routes) || minute.routes.length > MOST_ROUTES) bad("a minute's routes");
    if (!Array.isArray(minute.callers) || minute.callers.length > MOST_CALLERS) bad("a minute's callers");
    const routes = minute.routes.map(routeOf);
    if (new Set(routes.map((one) => one.route)).size !== routes.length) bad("a route named twice in one minute");
    return { at, cold: minute.cold, routes, callers: minute.callers.map(callerOf) };
  });
  return { env, instance, revision, minutes: parsed };
}

const hourOf = (at: Date) => new Date(Math.floor(at.getTime() / 3_600_000) * 3_600_000);

/**
 * Adds a report's minutes, each in its own transaction: a minute this instance already sent is skipped whole. Returns
 * how many minutes were added and how many were already counted.
 */
export async function storeReport(db: Db, report: SpeedReport): Promise<{ added: number; repeated: number }> {
  let added = 0;
  let repeated = 0;
  for (const minute of report.minutes) {
    const fresh = await db.transaction(async (tx) => {
      const { rows } = await tx.query<{ at: Date }>(
        "insert into console.api_speed_minutes (env, instance, at, cold, revision) values ($1, $2, $3, $4, $5) on conflict do nothing returning at",
        [report.env, report.instance, minute.at, minute.cold, report.revision],
      );
      if (!rows.length) return false;
      const hour = hourOf(minute.at);
      // The hidden calls of each route, summed from the callers (the recorder counts them by caller).
      const hidden = new Map<string, number>();
      const callers = new Map<string, { app: string; version: string; calls: number; hidden: number }>();
      for (const one of minute.callers) {
        hidden.set(one.route, (hidden.get(one.route) ?? 0) + one.hidden);
        const key = `${one.app}\n${one.version}`;
        const kept = callers.get(key) ?? { app: one.app, version: one.version, calls: 0, hidden: 0 };
        kept.calls += one.calls;
        kept.hidden += one.hidden;
        callers.set(key, kept);
      }
      if (minute.routes.length) {
        const rows = minute.routes.map((one) => ({
          route: one.route,
          c2: one.calls[0],
          c3: one.calls[1],
          c4: one.calls[2],
          c5: one.calls[3],
          ix: one.counts.filter((_, i) => i % 2 === 0),
          n: one.counts.filter((_, i) => i % 2 === 1),
          total_ms: one.totalMs,
          wait_ms: one.waitMs,
          checks_ms: one.checksMs,
          db_ms: one.dbMs,
          code_ms: one.codeMs,
          db_calls: one.dbCalls,
          auth_calls: one.authCalls,
          storage_calls: one.storageCalls,
          other_calls: one.otherCalls,
          held_hits: one.heldHits,
          held_misses: one.heldMisses,
          hidden: Math.min(hidden.get(one.route) ?? 0, one.calls.reduce((sum, calls) => sum + calls, 0)),
        }));
        await tx.query(
          `insert into console.api_speed_hours as h (env, at, route, calls_2xx, calls_3xx, calls_4xx, calls_5xx, bucket_ix, bucket_n, total_ms, wait_ms, checks_ms, db_ms, code_ms, db_calls, auth_calls, storage_calls, other_calls, held_hits, held_misses, hidden)
           select $1, $2, r.route, r.c2, r.c3, r.c4, r.c5, r.ix, r.n, r.total_ms, r.wait_ms, r.checks_ms, r.db_ms, r.code_ms, r.db_calls, r.auth_calls, r.storage_calls, r.other_calls, r.held_hits, r.held_misses, r.hidden
           from jsonb_to_recordset($3::jsonb) as r(route text, c2 bigint, c3 bigint, c4 bigint, c5 bigint, ix smallint[], n bigint[], total_ms float8, wait_ms float8, checks_ms float8, db_ms float8, code_ms float8, db_calls bigint, auth_calls bigint, storage_calls bigint, other_calls bigint, held_hits bigint, held_misses bigint, hidden bigint)
           on conflict (env, at, route) do update set
             calls_2xx = h.calls_2xx + excluded.calls_2xx, calls_3xx = h.calls_3xx + excluded.calls_3xx,
             calls_4xx = h.calls_4xx + excluded.calls_4xx, calls_5xx = h.calls_5xx + excluded.calls_5xx,
             (bucket_ix, bucket_n) = (
               select array_agg(m.ix order by m.ix), array_agg(m.n order by m.ix)
               from (select u.ix, sum(u.n)::bigint as n from (select * from unnest(h.bucket_ix, h.bucket_n) union all select * from unnest(excluded.bucket_ix, excluded.bucket_n)) as u(ix, n) group by u.ix) as m
             ),
             total_ms = h.total_ms + excluded.total_ms, wait_ms = h.wait_ms + excluded.wait_ms, checks_ms = h.checks_ms + excluded.checks_ms,
             db_ms = h.db_ms + excluded.db_ms, code_ms = h.code_ms + excluded.code_ms,
             db_calls = h.db_calls + excluded.db_calls, auth_calls = h.auth_calls + excluded.auth_calls,
             storage_calls = h.storage_calls + excluded.storage_calls, other_calls = h.other_calls + excluded.other_calls,
             held_hits = h.held_hits + excluded.held_hits, held_misses = h.held_misses + excluded.held_misses,
             hidden = h.hidden + excluded.hidden`,
          [report.env, hour, JSON.stringify(rows)],
        );
      }
      if (callers.size) {
        await tx.query(
          `insert into console.api_speed_callers as c (env, at, app, version, calls, hidden)
           select $1, $2, r.app, r.version, r.calls, r.hidden from jsonb_to_recordset($3::jsonb) as r(app text, version text, calls bigint, hidden bigint)
           on conflict (env, at, app, version) do update set calls = c.calls + excluded.calls, hidden = c.hidden + excluded.hidden`,
          [report.env, hour, JSON.stringify([...callers.values()])],
        );
      }
      return true;
    });
    if (fresh) added += 1;
    else repeated += 1;
  }
  return { added, repeated };
}

/** Deletes minutes past `MINUTES_KEPT_DAYS` and hours past `HOURS_KEPT_DAYS`; the hourly job runs it. Returns how many rows went. */
export async function pruneApiSpeed(db: Db, now = new Date()): Promise<number> {
  const day = 86_400_000;
  const gone = await Promise.all([
    pruneBefore(db, "api_speed_minutes", new Date(now.getTime() - MINUTES_KEPT_DAYS * day)),
    pruneBefore(db, "api_speed_hours", new Date(now.getTime() - HOURS_KEPT_DAYS * day)),
    pruneBefore(db, "api_speed_callers", new Date(now.getTime() - HOURS_KEPT_DAYS * day)),
  ]);
  return gone.reduce((sum, one) => sum + one, 0);
}

/** The spans the record is read over. */
export const RECORD_RANGES = ["24h", "7d"] as const;
export type RecordRange = (typeof RECORD_RANGES)[number];
const RANGE_HOURS: Record<RecordRange, number> = { "24h": 24, "7d": 7 * 24 };
/** Routes read for the page: the ones that took the most of the API's time. */
export const RECORD_ROUTES = 25;
/** Callers read for the page: the ones that called most. */
export const RECORD_CALLERS = 15;

/** The first hour a range covers: the hour now is in, and the ones before it. */
export const rangeStart = (range: RecordRange, now: Date) => new Date(hourOf(now).getTime() - (RANGE_HOURS[range] - 1) * 3_600_000);

/** One route over a range, as the page reads it. */
export interface RecordRoute {
  route: string;
  /** By class: 2xx, 3xx, 4xx, 5xx. */
  calls: [number, number, number, number];
  totalMs: number;
  waitMs: number;
  checksMs: number;
  dbMs: number;
  codeMs: number;
  dbCalls: number;
  authCalls: number;
  storageCalls: number;
  otherCalls: number;
  heldHits: number;
  heldMisses: number;
  hidden: number;
  medianMs: number;
  slowMs: number;
}

export interface ApiRecord {
  /** The routes that took the most time, most first. */
  routes: RecordRoute[];
  /** Every route together. */
  all: { calls: number; failed: number; ms: number; routes: number };
  callers: { app: string; version: string; calls: number; hidden: number }[];
  minutes: { reported: number; starts: number; instances: number };
  /** The newest minute this environment ever reported, or null for never. */
  lastAt: Date | null;
}

type Raw = {
  routes: (Record<string, number | string> & { route: string; ix50: number; f50: number; ix95: number; f95: number })[];
  all: { calls: number | string; failed: number | string; ms: number | string; routes: number | string };
  callers: { app: string; version: string; calls: number | string; hidden: number | string }[];
  minutes: { reported: number | string; starts: number | string; instances: number | string };
  last: string | null;
};

const QUANTILE = (name: string, q: number) =>
  `${name} as (select distinct on (route) route, ix, ((${q} * total - (cum - n)) / n)::float8 as f from c where cum >= ${q} * total order by route, ix)`;

/**
 * The record over a range in one query, worked out in the database: each route's sums, its median and slowest 5% from
 * its summed time buckets (the bucket where the rank falls, and how far into it, read on a log scale here as the API
 * reads one), the callers, and the minutes' cold starts. Only the rows the page draws come back.
 */
export async function readApiRecord(db: Db, env: Env, range: RecordRange, now: Date): Promise<ApiRecord> {
  const since = rangeStart(range, now);
  const { rows } = await db.query<{ record: Raw | string }>(
    `with h as (select * from console.api_speed_hours where env = $1 and at >= $2),
     r as (
       select route, sum(calls_2xx) as c2, sum(calls_3xx) as c3, sum(calls_4xx) as c4, sum(calls_5xx) as c5,
         sum(total_ms) as total_ms, sum(wait_ms) as wait_ms, sum(checks_ms) as checks_ms, sum(db_ms) as db_ms, sum(code_ms) as code_ms,
         sum(db_calls) as db_calls, sum(auth_calls) as auth_calls, sum(storage_calls) as storage_calls, sum(other_calls) as other_calls,
         sum(held_hits) as held_hits, sum(held_misses) as held_misses, sum(hidden) as hidden
       from h group by route
     ),
     top as (select * from r order by total_ms desc, route limit $3),
     b as (select h.route, u.ix, sum(u.n) as n from h join top using (route), unnest(h.bucket_ix, h.bucket_n) as u(ix, n) group by h.route, u.ix),
     c as (select route, ix, n, sum(n) over (partition by route order by ix) as cum, sum(n) over (partition by route) as total from b),
     ${QUANTILE("p50", 0.5)},
     ${QUANTILE("p95", 0.95)}
     select json_build_object(
       'routes', (select coalesce(json_agg(json_build_object(
           'route', top.route, 'c2', c2, 'c3', c3, 'c4', c4, 'c5', c5, 'totalMs', total_ms, 'waitMs', wait_ms, 'checksMs', checks_ms,
           'dbMs', db_ms, 'codeMs', code_ms, 'dbCalls', db_calls, 'authCalls', auth_calls, 'storageCalls', storage_calls,
           'otherCalls', other_calls, 'heldHits', held_hits, 'heldMisses', held_misses, 'hidden', hidden,
           'ix50', p50.ix, 'f50', p50.f, 'ix95', p95.ix, 'f95', p95.f) order by total_ms desc, top.route), '[]'::json)
         from top join p50 using (route) join p95 using (route)),
       'all', (select json_build_object('calls', coalesce(sum(c2 + c3 + c4 + c5), 0), 'failed', coalesce(sum(c5), 0), 'ms', coalesce(sum(total_ms), 0), 'routes', count(*)) from r),
       'callers', (select coalesce(json_agg(x order by x.calls desc, x.app, x.version), '[]'::json) from (
           select app, version, sum(calls) as calls, sum(hidden) as hidden from console.api_speed_callers where env = $1 and at >= $2
           group by app, version order by sum(calls) desc, app, version limit $4) as x),
       'minutes', (select json_build_object('reported', count(*), 'starts', count(*) filter (where cold), 'instances', count(distinct instance))
         from console.api_speed_minutes where env = $1 and at >= $2),
       'last', (select max(at) from console.api_speed_minutes where env = $1)
     ) as record`,
    [env, since, RECORD_ROUTES, RECORD_CALLERS],
  );
  const raw = rows[0]?.record;
  const read: Raw = typeof raw === "string" ? (JSON.parse(raw) as Raw) : (raw as Raw);
  const n = (value: unknown) => Number(value ?? 0);
  return {
    routes: read.routes.map((row) => ({
      route: row.route,
      calls: [n(row.c2), n(row.c3), n(row.c4), n(row.c5)],
      totalMs: n(row.totalMs),
      waitMs: n(row.waitMs),
      checksMs: n(row.checksMs),
      dbMs: n(row.dbMs),
      codeMs: n(row.codeMs),
      dbCalls: n(row.dbCalls),
      authCalls: n(row.authCalls),
      storageCalls: n(row.storageCalls),
      otherCalls: n(row.otherCalls),
      heldHits: n(row.heldHits),
      heldMisses: n(row.heldMisses),
      hidden: n(row.hidden),
      medianMs: withinBucket(row.ix50, row.f50),
      slowMs: withinBucket(row.ix95, row.f95),
    })),
    all: { calls: n(read.all.calls), failed: n(read.all.failed), ms: n(read.all.ms), routes: n(read.all.routes) },
    callers: read.callers.map((row) => ({ app: row.app, version: row.version, calls: n(row.calls), hidden: n(row.hidden) })),
    minutes: { reported: n(read.minutes.reported), starts: n(read.minutes.starts), instances: n(read.minutes.instances) },
    lastAt: read.last ? new Date(read.last) : null,
  };
}
