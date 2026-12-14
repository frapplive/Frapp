import { pruneBefore, type Db } from "./db.js";
import type { Env } from "./speed.js";
import type { SpeedRange } from "../web/routes.js";

/**
 * The API's own speed record (#7512): what the API's recorder
 * (apps/api/src/infrastructure/observability/route-speed/) counted, every
 * request and exactly, posted here once a minute to `POST /ingest/api-speed`
 * with a Google identity token for the API's own runtime account
 * (google-identity.ts), and added into hours (migration 0055).
 *
 * Only route templates, counts, times and the calling app and version come in:
 * never a member, an address, a concrete path or a body. A report with a missing
 * or malformed field is refused whole.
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
/** A minute older than this is left out: past it, `api_speed_minutes` may have forgotten it was counted. */
export const OLDEST_MINUTE_MS = 86_400_000;
/** How far ahead of the console's clock a minute may be and still count: the API's and the console's clocks drift a little. */
export const CLOCK_DRIFT_MS = 60_000;
/** Minutes remembered (and the 7-day view's cold starts read from them): a day past the longest view. */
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
  /** Minutes left out for being older than a day or from the future. */
  skipped: number;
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
  const parsed: MinuteReport[] = [];
  let skipped = 0;
  for (const minute of minutes) {
    if (!isRecord(minute)) bad("a minute that is not an object");
    const at = new Date(typeof minute.at === "string" ? minute.at : Number.NaN);
    const time = at.getTime();
    if (!Number.isFinite(time) || time % 60_000 !== 0) bad("a minute's time");
    if (seen.has(time)) bad("a minute sent twice in one report");
    seen.add(time);
    if (typeof minute.cold !== "boolean") bad("a minute's cold start");
    if (!Array.isArray(minute.routes) || minute.routes.length > MOST_ROUTES) bad("a minute's routes");
    if (!Array.isArray(minute.callers) || minute.callers.length > MOST_CALLERS) bad("a minute's callers");
    const routes = minute.routes.map(routeOf);
    if (new Set(routes.map((one) => one.route)).size !== routes.length) bad("a route named twice in one minute");
    const callers = minute.callers.map(callerOf);
    // A minute from past the last day, or ahead of this clock by more than the two clocks' drift, is left out and the
    // rest is kept: one stale minute held through an outage must not cost the instance every minute after it.
    if (time > now.getTime() + CLOCK_DRIFT_MS || time < now.getTime() - OLDEST_MINUTE_MS) {
      skipped += 1;
      continue;
    }
    parsed.push({ at, cold: minute.cold, routes, callers });
  }
  return { env, instance, revision, minutes: parsed, skipped };
}

export const hourOf = (at: Date) => new Date(Math.floor(at.getTime() / 3_600_000) * 3_600_000);

/** Versions kept apart for one app in one hour; past it a new version is counted as `(other)`, so a caller cannot grow the table by inventing versions. */
export const VERSIONS_PER_APP = 20;

type HourRoute = Omit<RouteMinute, "counts"> & { at: Date; buckets: Map<number, number>; hidden: number };

/** The fresh minutes' routes summed by hour and route, so one statement adds each pair once. */
function routeHours(minutes: readonly MinuteReport[]): HourRoute[] {
  const kept = new Map<string, HourRoute>();
  for (const minute of minutes) {
    const at = hourOf(minute.at);
    // The hidden calls of each route, summed from the callers (the recorder counts them by caller).
    const hidden = new Map<string, number>();
    for (const one of minute.callers) hidden.set(one.route, (hidden.get(one.route) ?? 0) + one.hidden);
    for (const one of minute.routes) {
      const key = `${at.getTime()}\n${one.route}`;
      let row = kept.get(key);
      if (!row) {
        row = { route: one.route, at, calls: [0, 0, 0, 0], buckets: new Map(), hidden: 0, ...Object.fromEntries([...MS_FIELDS, ...COUNT_FIELDS].map((field) => [field, 0])) } as HourRoute;
        kept.set(key, row);
      }
      for (let i = 0; i < 4; i += 1) row.calls[i] = (row.calls[i] as number) + (one.calls[i] as number);
      for (let i = 0; i < one.counts.length; i += 2) {
        const index = one.counts[i] as number;
        row.buckets.set(index, (row.buckets.get(index) ?? 0) + (one.counts[i + 1] as number));
      }
      for (const field of MS_FIELDS) row[field] += one[field];
      for (const field of COUNT_FIELDS) row[field] += one[field];
      row.hidden += Math.min(hidden.get(one.route) ?? 0, one.calls.reduce((sum, calls) => sum + calls, 0));
    }
  }
  return [...kept.values()];
}

/** The fresh minutes' callers summed by hour, app and version. */
function callerHours(minutes: readonly MinuteReport[]) {
  const kept = new Map<string, { at: Date; app: string; version: string; calls: number; hidden: number }>();
  for (const minute of minutes) {
    const at = hourOf(minute.at);
    for (const one of minute.callers) {
      const key = `${at.getTime()}\n${one.app}\n${one.version}`;
      const row = kept.get(key) ?? { at, app: one.app, version: one.version, calls: 0, hidden: 0 };
      row.calls += one.calls;
      row.hidden += one.hidden;
      kept.set(key, row);
    }
  }
  return [...kept.values()];
}

/**
 * Adds a report in one transaction of three statements: its minutes are noted first, and only the ones this instance
 * had not sent before are added into the hours, so a report sent again after its answer was lost counts once. Each
 * statement writes its rows in key order, so two reports landing at once take their row locks in the same order. Returns
 * how many minutes were added and how many were already counted.
 */
export async function storeReport(db: Db, report: SpeedReport): Promise<{ added: number; repeated: number }> {
  if (!report.minutes.length) return { added: 0, repeated: 0 };
  return db.transaction(async (tx) => {
    const minutes = [...report.minutes].sort((a, b) => a.at.getTime() - b.at.getTime());
    const { rows } = await tx.query<{ at: Date | string }>(
      `insert into console.api_speed_minutes (env, instance, at, cold, revision)
       select $1, $2, m.at, m.cold, $3 from jsonb_to_recordset($4::jsonb) as m(at timestamptz, cold boolean) order by m.at
       on conflict do nothing returning at`,
      [report.env, report.instance, report.revision, JSON.stringify(minutes.map((minute) => ({ at: minute.at.toISOString(), cold: minute.cold })))],
    );
    const added = new Set(rows.map((row) => new Date(row.at).getTime()));
    const fresh = minutes.filter((minute) => added.has(minute.at.getTime()));
    const routes = routeHours(fresh);
    if (routes.length) {
      await tx.query(
        `insert into console.api_speed_hours as h (env, at, route, calls_2xx, calls_3xx, calls_4xx, calls_5xx, bucket_ix, bucket_n, total_ms, wait_ms, checks_ms, db_ms, code_ms, db_calls, auth_calls, storage_calls, other_calls, held_hits, held_misses, hidden)
         select $1, r.at, r.route, r.c2, r.c3, r.c4, r.c5, r.ix, r.n, r.total_ms, r.wait_ms, r.checks_ms, r.db_ms, r.code_ms, r.db_calls, r.auth_calls, r.storage_calls, r.other_calls, r.held_hits, r.held_misses, r.hidden
         from jsonb_to_recordset($2::jsonb) as r(at timestamptz, route text, c2 bigint, c3 bigint, c4 bigint, c5 bigint, ix smallint[], n bigint[], total_ms float8, wait_ms float8, checks_ms float8, db_ms float8, code_ms float8, db_calls bigint, auth_calls bigint, storage_calls bigint, other_calls bigint, held_hits bigint, held_misses bigint, hidden bigint)
         order by r.at, r.route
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
        [
          report.env,
          JSON.stringify(
            routes.map((one) => {
              const buckets = [...one.buckets.entries()].sort((a, b) => a[0] - b[0]);
              return {
                at: one.at.toISOString(),
                route: one.route,
                c2: one.calls[0],
                c3: one.calls[1],
                c4: one.calls[2],
                c5: one.calls[3],
                ix: buckets.map(([index]) => index),
                n: buckets.map(([, count]) => count),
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
                hidden: one.hidden,
              };
            }),
          ),
        ],
      );
    }
    const callers = callerHours(fresh);
    if (callers.length) {
      // A version this hour already has keeps its row; a new one gets its own only while the app has fewer than
      // VERSIONS_PER_APP, and is otherwise counted as "(other)".
      await tx.query(
        `with r as (select * from jsonb_to_recordset($2::jsonb) as r(at timestamptz, app text, version text, calls bigint, hidden bigint)),
         k as (
           select r.*,
             exists (select 1 from console.api_speed_callers c where c.env = $1 and c.at = r.at and c.app = r.app and c.version = r.version) as known,
             (select count(*) from console.api_speed_callers c where c.env = $1 and c.at = r.at and c.app = r.app and c.version <> '(other)') as had
           from r
         ),
         n as (select k.*, row_number() over (partition by k.at, k.app, k.known order by k.calls desc, k.version) as rn from k),
         f as (select at, app, case when known or version = '(other)' or had + rn <= $3 then version else '(other)' end as version, calls, hidden from n)
         insert into console.api_speed_callers as c (env, at, app, version, calls, hidden)
         select $1, f.at, f.app, f.version, sum(f.calls), sum(f.hidden) from f group by f.at, f.app, f.version order by f.at, f.app, f.version
         on conflict (env, at, app, version) do update set calls = c.calls + excluded.calls, hidden = c.hidden + excluded.hidden`,
        [report.env, JSON.stringify(callers.map((one) => ({ ...one, at: one.at.toISOString() }))), VERSIONS_PER_APP],
      );
    }
    return { added: fresh.length, repeated: minutes.length - fresh.length };
  });
}

/**
 * The database size past which the hours are kept only `MINUTES_KEPT_DAYS`: the console's database is on Supabase's
 * free plan (500 MB), and at 50 chapters the record is expected to take roughly 100 to 150 MB, so this only bites if
 * that estimate is badly wrong.
 */
export const SIZE_GUARD_BYTES = 400 * 1024 * 1024;

/**
 * Deletes minutes past `MINUTES_KEPT_DAYS` and hours past `HOURS_KEPT_DAYS` (past `MINUTES_KEPT_DAYS` while the
 * database is over `ceiling`); the hourly job runs it. Returns how many rows went.
 */
export async function pruneApiSpeed(db: Db, now = new Date(), ceiling = SIZE_GUARD_BYTES): Promise<number> {
  const day = 86_400_000;
  const { rows } = await db.query<{ size: string | number }>("select pg_database_size(current_database()) as size");
  const hoursKept = Number(rows[0]?.size ?? 0) > ceiling ? MINUTES_KEPT_DAYS : HOURS_KEPT_DAYS;
  const gone = await Promise.all([
    pruneBefore(db, "api_speed_minutes", new Date(now.getTime() - MINUTES_KEPT_DAYS * day)),
    pruneBefore(db, "api_speed_hours", new Date(now.getTime() - hoursKept * day)),
    pruneBefore(db, "api_speed_callers", new Date(now.getTime() - hoursKept * day)),
  ]);
  return gone.reduce((sum, one) => sum + one, 0);
}

const RANGE_HOURS: Record<SpeedRange, number> = { "24h": 24, "7d": 7 * 24 };
/** Routes read for the page: the ones that took the most of the API's time. */
export const RECORD_ROUTES = 25;
/** Callers read for the page: the ones that called most. */
export const RECORD_CALLERS = 15;

/** The first hour a range covers: the hour now is in, and the ones before it. */
export const rangeStart = (range: SpeedRange, now: Date) => new Date(hourOf(now).getTime() - (RANGE_HOURS[range] - 1) * 3_600_000);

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
  all: { calls: number; failed: number; ms: number };
  callers: { app: string; version: string; calls: number; hidden: number }[];
  /** Cold starts: minutes an instance reported as its first. */
  starts: number;
  /** The newest minute this environment ever reported, or null for never. */
  lastAt: Date | null;
}

type Raw = {
  routes: (Record<string, number | string> & { route: string; ix50: number; f50: number; ix95: number; f95: number })[];
  all: { calls: number | string; failed: number | string; ms: number | string };
  callers: { app: string; version: string; calls: number | string; hidden: number | string }[];
  starts: number | string;
  last: string | null;
};

const QUANTILE = (name: string, q: number) =>
  `${name} as (select distinct on (route) route, ix, ((${q} * total - (cum - n)) / n)::float8 as f from c where cum >= ${q} * total order by route, ix)`;

/**
 * The record over a range in one query, worked out in the database: each route's sums, its median and slowest 5% from
 * its summed time buckets (the bucket where the rank falls, and how far into it, read on a log scale here as the API
 * reads one), the callers, and the minutes' cold starts. Only the rows the page draws come back.
 */
export async function readApiRecord(db: Db, env: Env, range: SpeedRange, now: Date): Promise<ApiRecord> {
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
       'all', (select json_build_object('calls', coalesce(sum(c2 + c3 + c4 + c5), 0), 'failed', coalesce(sum(c5), 0), 'ms', coalesce(sum(total_ms), 0)) from r),
       'callers', (select coalesce(json_agg(x order by x.calls desc, x.app, x.version), '[]'::json) from (
           select app, version, sum(calls) as calls, sum(hidden) as hidden from console.api_speed_callers where env = $1 and at >= $2
           group by app, version order by sum(calls) desc, app, version limit $4) as x),
       'starts', (select count(*) from console.api_speed_minutes where env = $1 and at >= $2 and cold),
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
    all: { calls: n(read.all.calls), failed: n(read.all.failed), ms: n(read.all.ms) },
    callers: read.callers.map((row) => ({ app: row.app, version: row.version, calls: n(row.calls), hidden: n(row.hidden) })),
    starts: n(read.starts),
    lastAt: read.last ? new Date(read.last) : null,
  };
}
