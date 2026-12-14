import { HOURS_KEPT_DAYS } from "./api-speed.js";
import { pruneBefore, type Db } from "./db.js";
import { firstProject, posthogRequest } from "./posthog-http.js";
import { metadataToken } from "./secrets.js";
import type { Env } from "./speed.js";
import type { SpeedRange } from "../web/routes.js";

/**
 * Load beside speed (#7513): how busy the API was, so Speed › API can say whether its busy-hour slowness matches its
 * CPU. Three sources, each read by the console itself and stored as numbers only:
 *
 * - **Cloud Run**, from Cloud Monitoring, every 10 minutes: the API service's CPU and memory (the slowest-5% share
 *   across instances), its instances, requests by class, Cloud Run's own slowest-5% latency, and cold starts, per
 *   minute. The console reads as its own runtime account through the metrics scope of `frapp-console`, which holds the
 *   staging and production projects (the owner's step, #7866): it holds `monitoring.viewer` on its own project only,
 *   never a role on an API project (console-bootstrap.sh's check).
 * - **PostHog**, hourly: members active per hour in each environment, a count and never an id, with the key connected
 *   on Health (connections.ts).
 * - **The database** (db-load.ts), hourly: its costliest statements.
 *
 * A source the console may not read yet is recorded as refused, and the page says "Needs access" with the owner's step.
 * No read ever throws into the pass that runs it.
 */

/** The Cloud Monitoring API; the console's token goes nowhere else from here, and a redirect is refused. */
export const MONITORING = "https://monitoring.googleapis.com/v3";
/** The scoping project whose metrics scope holds both API projects (#7866). */
export const SCOPING_PROJECT = "frapp-console";
/** The API's Cloud Run service, the same name in both projects (scripts/gcp/bootstrap.sh). */
export const API_SERVICE = "frapp-api";
/** The API's Google Cloud projects (`.github/environments.json` `cloudRun.projectId`); api-load.spec.ts holds them to it. */
export const API_PROJECTS: Readonly<Record<Env, string>> = { staging: "cs-project-6vw9f5xp", production: "cs-project-nyit2x59" };
export const ENVS: readonly Env[] = ["staging", "production"];
/** The owner's steps: the metrics scope and `monitoring.viewer` (#7866), and production's database reader (#7867). */
export const CLOUD_RUN_SETUP_ISSUE = 7866;
export const PRODUCTION_DB_SETUP_ISSUE = 7867;

/** How often Cloud Run is read, and how far back each read goes: the last few minutes are read again once complete. */
export const LOAD_EVERY_MS = 10 * 60_000;
export const LOAD_SPAN_MS = 15 * 60_000;
/** Kept: minutes a day past the 7-day view, hours 90 days. */
export const LOAD_MINUTES_KEPT_DAYS = 8;
export const LOAD_HOURS_KEPT_DAYS = 90;
/** The database's statements and totals: as long as the other speed windows (api-speed.ts `HOURS_KEPT_DAYS`). */
export const DB_KEPT_DAYS = HOURS_KEPT_DAYS;
/** A page of time series is followed at most this many times a metric, so a read is bounded in calls. */
const MOST_PAGES = 3;

export type LoadSource = "cloud-run" | "database" | "members";

/**
 * The six metrics read, each once a pass per environment (12 calls every 10 minutes, about 52,000 a month: inside
 * Cloud Monitoring's free first million read calls). Every distribution is merged across its series here, never by
 * Monitoring, so nothing hangs on which reducers a distribution takes. CPU and memory are shares, 0 to 1.
 */
export const METRICS = [
  { key: "cpu", type: "run.googleapis.com/container/cpu/utilizations", aligner: "ALIGN_DELTA" },
  { key: "memory", type: "run.googleapis.com/container/memory/utilizations", aligner: "ALIGN_DELTA" },
  { key: "instances", type: "run.googleapis.com/container/instance_count", aligner: "ALIGN_MAX" },
  { key: "requests", type: "run.googleapis.com/request_count", aligner: "ALIGN_DELTA" },
  { key: "latency", type: "run.googleapis.com/request_latencies", aligner: "ALIGN_DELTA" },
  { key: "startup", type: "run.googleapis.com/container/startup_latencies", aligner: "ALIGN_DELTA" },
] as const;
type MetricKey = (typeof METRICS)[number]["key"];

/** One minute of the API service, as stored in `api_load_minutes`. */
export interface LoadMinute {
  at: Date;
  cpuP95: number | null;
  memoryP95: number | null;
  instances: number | null;
  /** 2xx, 3xx, 4xx, 5xx. */
  requests: [number, number, number, number];
  latencyP95Ms: number | null;
  coldStarts: number;
  startupP95Ms: number | null;
}

/** A read the console was turned away from: the owner's step, not a failure. */
export class LoadRefused extends Error {}

// ── Distributions ────────────────────────────────────────────────────────────

/** Cloud Monitoring's bucket layout (`BucketOptions`), as its JSON spells it. */
export interface BucketOptions {
  linearBuckets?: { numFiniteBuckets?: number; width?: number; offset?: number };
  exponentialBuckets?: { numFiniteBuckets?: number; growthFactor?: number; scale?: number };
  explicitBuckets?: { bounds?: number[] };
}

/** The lower and upper bound of bucket `i` (0 is the underflow, the last the overflow), or null for a layout not known. */
export function bucketRange(options: BucketOptions, i: number): [number, number] | null {
  if (options.exponentialBuckets) {
    const { numFiniteBuckets: n = 0, growthFactor: g = 2, scale = 1 } = options.exponentialBuckets;
    if (i <= 0) return [0, scale];
    if (i > n) return [scale * g ** n, scale * g ** n];
    return [scale * g ** (i - 1), scale * g ** i];
  }
  if (options.linearBuckets) {
    const { numFiniteBuckets: n = 0, width = 1, offset = 0 } = options.linearBuckets;
    if (i <= 0) return [Math.min(0, offset), offset];
    if (i > n) return [offset + width * n, offset + width * n];
    return [offset + width * (i - 1), offset + width * i];
  }
  if (options.explicitBuckets) {
    const bounds = options.explicitBuckets.bounds ?? [];
    if (!bounds.length) return null;
    if (i <= 0) return [Math.min(0, bounds[0] as number), bounds[0] as number];
    if (i >= bounds.length) return [bounds.at(-1) as number, bounds.at(-1) as number];
    return [bounds[i - 1] as number, bounds[i] as number];
  }
  return null;
}

/** A merged distribution: its layout and its counts by bucket. */
export interface Merged {
  options: BucketOptions;
  counts: number[];
}

/** The `q` quantile of a merged distribution, read inside its bucket on a straight line, or null for an empty one. */
export function quantileOfDistribution(merged: Merged, q: number): number | null {
  const total = merged.counts.reduce((sum, one) => sum + one, 0);
  if (!total) return null;
  const rank = q * total;
  let seen = 0;
  for (let i = 0; i < merged.counts.length; i += 1) {
    const count = merged.counts[i] as number;
    if (!count) continue;
    if (seen + count >= rank) {
      const range = bucketRange(merged.options, i);
      if (!range) return null;
      const [low, high] = range;
      return low + (high - low) * ((rank - seen) / count);
    }
    seen += count;
  }
  return bucketRange(merged.options, merged.counts.length - 1)?.[1] ?? null;
}

const whole = (value: unknown): number => {
  const n = typeof value === "string" ? Number(value) : typeof value === "number" ? value : Number.NaN;
  return Number.isFinite(n) && n >= 0 ? n : 0;
};

// ── Cloud Monitoring's answer ────────────────────────────────────────────────

interface Point {
  interval?: { startTime?: string; endTime?: string };
  value?: { int64Value?: string | number; doubleValue?: number; distributionValue?: { count?: string | number; bucketOptions?: BucketOptions; bucketCounts?: (string | number)[] } };
}
export interface TimeSeries {
  metric?: { labels?: Record<string, string> };
  points?: Point[];
}

/** The minute a point counts for: the start of its one-minute alignment window, or null for a point with no good end. */
function minuteOf(point: Point): number | null {
  const end = Date.parse(point.interval?.endTime ?? "");
  if (!Number.isFinite(end)) return null;
  return Math.floor((end - 1) / 60_000) * 60_000;
}

/** A distribution metric's series merged per minute. A series laid out unlike the first is left out rather than mixed in. */
export function mergeDistributions(series: readonly TimeSeries[]): Map<number, Merged> {
  const out = new Map<number, Merged>();
  let layout: string | null = null;
  for (const one of series) {
    for (const point of one.points ?? []) {
      const at = minuteOf(point);
      const value = point.value?.distributionValue;
      if (at === null || !value || !whole(value.count)) continue;
      const options = value.bucketOptions ?? {};
      const key = JSON.stringify(options);
      layout ??= key;
      if (key !== layout) continue;
      const merged = out.get(at) ?? { options, counts: [] };
      (value.bucketCounts ?? []).forEach((count, i) => {
        merged.counts[i] = (merged.counts[i] ?? 0) + whole(count);
      });
      for (let i = 0; i < merged.counts.length; i += 1) merged.counts[i] ??= 0;
      out.set(at, merged);
    }
  }
  return out;
}

/** A number metric's series summed per minute; `by` keeps a label's values apart (the response class). */
export function sumSeries(series: readonly TimeSeries[], by?: string): Map<number, Map<string, number>> {
  const out = new Map<number, Map<string, number>>();
  for (const one of series) {
    const label = by ? (one.metric?.labels?.[by] ?? "") : "";
    for (const point of one.points ?? []) {
      const at = minuteOf(point);
      if (at === null) continue;
      const value = point.value?.int64Value ?? point.value?.doubleValue;
      const minute = out.get(at) ?? new Map<string, number>();
      minute.set(label, (minute.get(label) ?? 0) + whole(value));
      out.set(at, minute);
    }
  }
  return out;
}

const CLASSES = ["2xx", "3xx", "4xx", "5xx"] as const;

/** The six metrics' series as one row per minute, oldest first. A minute any metric has is kept. */
export function minutesOf(read: Readonly<Record<MetricKey, readonly TimeSeries[]>>): LoadMinute[] {
  const cpu = mergeDistributions(read.cpu);
  const memory = mergeDistributions(read.memory);
  const latency = mergeDistributions(read.latency);
  const startup = mergeDistributions(read.startup);
  const instances = sumSeries(read.instances);
  const requests = sumSeries(read.requests, "response_code_class");
  const ats = new Set<number>([...cpu.keys(), ...memory.keys(), ...latency.keys(), ...startup.keys(), ...instances.keys(), ...requests.keys()]);
  const p95 = (map: Map<number, Merged>, at: number) => {
    const merged = map.get(at);
    return merged ? quantileOfDistribution(merged, 0.95) : null;
  };
  return [...ats]
    .sort((a, b) => a - b)
    .map((at) => {
      const classes = requests.get(at);
      const started = startup.get(at);
      return {
        at: new Date(at),
        cpuP95: p95(cpu, at),
        memoryP95: p95(memory, at),
        instances: instances.has(at) ? Math.round(instances.get(at)?.get("") ?? 0) : null,
        requests: CLASSES.map((one) => Math.round(classes?.get(one) ?? 0)) as LoadMinute["requests"],
        latencyP95Ms: p95(latency, at),
        coldStarts: started ? Math.round(started.counts.reduce((sum, one) => sum + one, 0)) : 0,
        startupP95Ms: started ? quantileOfDistribution(started, 0.95) : null,
      };
    });
}

/** The `timeSeries.list` address for one metric of one environment over `[start, end)`, aligned to the minute. */
export function timeSeriesUrl(env: Env, metric: (typeof METRICS)[number], start: Date, end: Date, pageToken?: string): string {
  const filter = [
    `metric.type = "${metric.type}"`,
    'resource.type = "cloud_run_revision"',
    `resource.labels.service_name = "${API_SERVICE}"`,
    `resource.labels.project_id = "${API_PROJECTS[env]}"`,
  ].join(" AND ");
  const query = new URLSearchParams({
    filter,
    "interval.startTime": start.toISOString(),
    "interval.endTime": end.toISOString(),
    "aggregation.alignmentPeriod": "60s",
    "aggregation.perSeriesAligner": metric.aligner,
  });
  if (pageToken) query.set("pageToken", pageToken);
  return `${MONITORING}/projects/${SCOPING_PROJECT}/timeSeries?${query}`;
}

export interface LoadReadOptions {
  fetchImpl?: typeof fetch;
  token?: () => Promise<string>;
  now?: Date;
}

/** One environment's last `LOAD_SPAN_MS` of Cloud Run, as minutes. Throws `LoadRefused` on a 401 or 403. */
export async function readCloudRun(env: Env, { fetchImpl = fetch, token, now = new Date() }: LoadReadOptions = {}): Promise<LoadMinute[]> {
  const bearer = await (token ?? (() => metadataToken(fetchImpl)))();
  const end = new Date(Math.floor(now.getTime() / 60_000) * 60_000);
  const start = new Date(end.getTime() - LOAD_SPAN_MS);
  const read = {} as Record<MetricKey, TimeSeries[]>;
  let answered = 0;
  for (const metric of METRICS) {
    const series: TimeSeries[] = [];
    let pageToken: string | undefined;
    for (let page = 0; page < MOST_PAGES; page += 1) {
      const response = await fetchImpl(timeSeriesUrl(env, metric, start, end, pageToken), {
        headers: { Authorization: `Bearer ${bearer}`, Accept: "application/json" },
        redirect: "error",
        signal: AbortSignal.timeout(10_000),
      });
      if (response.status === 401 || response.status === 403) {
        await response.body?.cancel().catch(() => {});
        throw new LoadRefused(`Cloud Monitoring refused the console's identity (HTTP ${response.status}).`);
      }
      if (!response.ok) {
        await response.body?.cancel().catch(() => {});
        throw new Error(`Cloud Monitoring answered HTTP ${response.status} for ${metric.key}.`);
      }
      const body = (await response.json()) as { timeSeries?: TimeSeries[]; nextPageToken?: string };
      series.push(...(body.timeSeries ?? []));
      answered += body.timeSeries?.length ?? 0;
      pageToken = body.nextPageToken || undefined;
      if (!pageToken) break;
    }
    read[metric.key] = series;
  }
  // An answer with no series at all: the service sent nothing (staging asleep), or the API project is not in the
  // metrics scope yet, which Monitoring answers the same way, with 200 and nothing (#7866). The pass tells them apart.
  if (!answered) throw new NoFigures(`Cloud Monitoring answered with no figures for ${API_SERVICE} in ${API_PROJECTS[env]}.`);
  return minutesOf(read);
}

/** Every metric answered with no series. */
export class NoFigures extends Error {}

// ── PostHog: members active per hour ─────────────────────────────────────────

/** The landing site's hosts: its visitors are not members, and it never names who they are. */
export const LANDING_HOSTS = ["frapp.live", "www.frapp.live", "staging.frapp.live"] as const;
/** Hours read back each time, so the hour just ended is read once complete. */
export const MEMBER_HOURS_READ = 26;

/**
 * The HogQL for members active per hour in one environment: distinct people per hour among the events that environment
 * sent (`properties.environment`, one PostHog project for both, observability.md § Provider ownership), the landing
 * site's left out. Only the count comes back, never an id; the environment is a placeholder's value.
 */
export function membersHogql(): string {
  return [
    "select toStartOfHour(timestamp) as hour, count(distinct person_id) as members",
    "from events",
    `where timestamp >= toStartOfHour(now()) - interval ${MEMBER_HOURS_READ} hour`,
    "and properties.environment = {env}",
    `and not (properties.$lib = 'web' and properties.$host in (${LANDING_HOSTS.map((host) => `'${host}'`).join(", ")}))`,
    "group by hour",
    "order by hour",
  ].join(" ");
}

/** Members active per hour in `env`, with the PostHog key connected on Health. Throws `LoadRefused` on a 401 or 403. */
export async function readActiveMembers(env: Env, key: { key: string; host: string }, fetchImpl: typeof fetch = fetch): Promise<{ at: Date; members: number }[]> {
  const call = async (path: string, body?: unknown) => {
    const response = await fetchImpl(...posthogRequest(key, path, body, AbortSignal.timeout(20_000)));
    if (response.status === 401 || response.status === 403) {
      await response.body?.cancel().catch(() => {});
      throw new LoadRefused(`PostHog refused the key (HTTP ${response.status}): it needs project:read and query:read.`);
    }
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      throw new Error(`PostHog answered HTTP ${response.status}.`);
    }
    return (await response.json()) as Record<string, unknown>;
  };
  const project = firstProject(await call("/api/projects/"));
  if (!project) throw new Error("PostHog's key sees no project.");
  const answer = await call(`/api/projects/${project.id}/query/`, { query: { kind: "HogQLQuery", query: membersHogql(), values: { env } } });
  const rows = Array.isArray(answer.results) ? answer.results : [];
  return rows.flatMap((row) => {
    if (!Array.isArray(row)) return [];
    const at = Date.parse(typeof row[0] === "string" ? `${row[0].replace(" ", "T")}${/Z|[+-]\d\d:?\d\d$/.test(row[0]) ? "" : "Z"}` : "");
    if (!Number.isFinite(at)) return [];
    return [{ at: new Date(at), members: Math.round(whole(row[1])) }];
  });
}

// ── Storage ──────────────────────────────────────────────────────────────────

/** Stores minutes (a minute read again replaces the one before) and rolls up the hours they touch. */
export async function storeLoadMinutes(db: Db, env: Env, minutes: readonly LoadMinute[]): Promise<void> {
  if (!minutes.length) return;
  await db.transaction(async (tx) => {
    await tx.query(
      `insert into console.api_load_minutes as m (env, at, cpu_p95, memory_p95, instances, requests_2xx, requests_3xx, requests_4xx, requests_5xx, latency_p95_ms, cold_starts, startup_p95_ms)
       select $1, r.at, r.cpu, r.memory, r.instances, r.c2, r.c3, r.c4, r.c5, r.latency, r.cold, r.startup
       from jsonb_to_recordset($2::jsonb) as r(at timestamptz, cpu float8, memory float8, instances int, c2 bigint, c3 bigint, c4 bigint, c5 bigint, latency float8, cold int, startup float8)
       order by r.at
       on conflict (env, at) do update set cpu_p95 = excluded.cpu_p95, memory_p95 = excluded.memory_p95, instances = excluded.instances,
         requests_2xx = excluded.requests_2xx, requests_3xx = excluded.requests_3xx, requests_4xx = excluded.requests_4xx, requests_5xx = excluded.requests_5xx,
         latency_p95_ms = excluded.latency_p95_ms, cold_starts = excluded.cold_starts, startup_p95_ms = excluded.startup_p95_ms`,
      [
        env,
        JSON.stringify(
          minutes.map((one) => ({
            at: one.at.toISOString(),
            cpu: one.cpuP95,
            memory: one.memoryP95,
            instances: one.instances,
            c2: one.requests[0],
            c3: one.requests[1],
            c4: one.requests[2],
            c5: one.requests[3],
            latency: one.latencyP95Ms,
            cold: one.coldStarts,
            startup: one.startupP95Ms,
          })),
        ),
      ],
    );
    const first = Math.floor(Math.min(...minutes.map((one) => one.at.getTime())) / 3_600_000) * 3_600_000;
    const last = Math.floor(Math.max(...minutes.map((one) => one.at.getTime())) / 3_600_000) * 3_600_000 + 3_600_000;
    // The hours touched, worked out again from all their minutes; the members' count, written apart, is kept.
    await tx.query(
      `insert into console.api_load_hours as h (env, at, minutes, cpu_p95_peak, cpu_p95_mean, memory_p95_peak, instances_peak, requests_2xx, requests_3xx, requests_4xx, requests_5xx, latency_p95_ms, latency_p95_peak, cold_starts)
       select env, date_bin('1 hour', at, timestamptz '2000-01-01 00:00:00+00') as hour, count(*), max(cpu_p95), avg(cpu_p95), max(memory_p95), max(instances),
         sum(requests_2xx), sum(requests_3xx), sum(requests_4xx), sum(requests_5xx),
         sum(latency_p95_ms * (requests_2xx + requests_3xx + requests_4xx + requests_5xx)) / nullif(sum(requests_2xx + requests_3xx + requests_4xx + requests_5xx) filter (where latency_p95_ms is not null), 0),
         max(latency_p95_ms), sum(cold_starts)
       from console.api_load_minutes where env = $1 and at >= $2 and at < $3
       group by env, hour order by hour
       on conflict (env, at) do update set minutes = excluded.minutes, cpu_p95_peak = excluded.cpu_p95_peak, cpu_p95_mean = excluded.cpu_p95_mean,
         memory_p95_peak = excluded.memory_p95_peak, instances_peak = excluded.instances_peak,
         requests_2xx = excluded.requests_2xx, requests_3xx = excluded.requests_3xx, requests_4xx = excluded.requests_4xx, requests_5xx = excluded.requests_5xx,
         latency_p95_ms = excluded.latency_p95_ms, latency_p95_peak = excluded.latency_p95_peak, cold_starts = excluded.cold_starts`,
      [env, new Date(first), new Date(last)],
    );
  });
}

/** Stores members active per hour; the hour's load figures, written apart, are kept. */
export async function storeActiveMembers(db: Db, env: Env, hours: readonly { at: Date; members: number }[]): Promise<void> {
  if (!hours.length) return;
  await db.query(
    `insert into console.api_load_hours as h (env, at, active_members)
     select $1, r.at, r.members from jsonb_to_recordset($2::jsonb) as r(at timestamptz, members int) order by r.at
     on conflict (env, at) do update set active_members = excluded.active_members`,
    [env, JSON.stringify(hours.map((one) => ({ at: one.at.toISOString(), members: one.members })))],
  );
}

/** How a source's last read went: null for a good read. */
export async function storeLoadRead(db: Db, source: LoadSource, env: Env, at: Date, failure: { refused: boolean; reason: string } | null): Promise<void> {
  await db.query(
    "insert into console.api_load_reads (source, env, at, ok, refused, reason) values ($1, $2, $3, $4, $5, $6) on conflict (source, env) do update set at = excluded.at, ok = excluded.ok, refused = excluded.refused, reason = excluded.reason",
    [source, env, at, failure === null, failure?.refused ?? false, failure?.reason.slice(0, 300) ?? null],
  );
}

const reasonOf = (error: unknown) => (error instanceof Error ? error.message : String(error)).slice(0, 300);

/** A read's failure as stored: refused for the owner's step, failed otherwise. */
export const failureOf = (error: unknown) => ({ refused: error instanceof LoadRefused, reason: reasonOf(error) });

/** The Cloud Run pass, both environments, each on its own: one refused or failing never stops the other. Never throws. */
export async function cloudRunPass(db: Db, options: LoadReadOptions & { log?: (line: string) => void } = {}): Promise<void> {
  const now = options.now ?? new Date();
  for (const env of ENVS) {
    try {
      let minutes: LoadMinute[];
      try {
        minutes = await readCloudRun(env, { ...options, now });
      } catch (error) {
        if (!(error instanceof NoFigures)) throw error;
        // Nothing, ever, from an environment is the owner's step not done yet; nothing after figures is a quiet span.
        const { rows } = await db.query<{ any: boolean }>("select exists (select 1 from console.api_load_minutes where env = $1) as any", [env]);
        if (!rows[0]?.any) throw new LoadRefused(`${error.message} None has ever come: the project is not in ${SCOPING_PROJECT}'s metrics scope yet.`);
        minutes = [];
      }
      await storeLoadMinutes(db, env, minutes);
      await storeLoadRead(db, "cloud-run", env, now, null);
    } catch (error) {
      options.log?.(JSON.stringify({ event: "api_load_failed", source: "cloud-run", env, reason: reasonOf(error) }));
      await storeLoadRead(db, "cloud-run", env, now, failureOf(error)).catch(() => {});
    }
  }
}

/** The members pass, both environments; with no PostHog key connected, both say so. Never throws. */
export async function membersPass(db: Db, key: { key: string; host: string } | null, { fetchImpl = fetch, now = new Date(), log }: { fetchImpl?: typeof fetch; now?: Date; log?: (line: string) => void } = {}): Promise<void> {
  for (const env of ENVS) {
    try {
      if (!key) throw new LoadRefused("PostHog is not connected: connect it on Health.");
      await storeActiveMembers(db, env, await readActiveMembers(env, key, fetchImpl));
      await storeLoadRead(db, "members", env, now, null);
    } catch (error) {
      log?.(JSON.stringify({ event: "api_load_failed", source: "members", env, reason: reasonOf(error) }));
      await storeLoadRead(db, "members", env, now, failureOf(error)).catch(() => {});
    }
  }
}

/** Deletes load minutes past 8 days, hours past 90, and the database's statements past 31; the hourly job runs it. */
export async function pruneApiLoad(db: Db, now = new Date()): Promise<number> {
  const day = 86_400_000;
  const gone = await Promise.all([
    pruneBefore(db, "api_load_minutes", new Date(now.getTime() - LOAD_MINUTES_KEPT_DAYS * day)),
    pruneBefore(db, "api_load_hours", new Date(now.getTime() - LOAD_HOURS_KEPT_DAYS * day)),
    pruneBefore(db, "db_top_queries", new Date(now.getTime() - DB_KEPT_DAYS * day)),
    pruneBefore(db, "db_query_totals", new Date(now.getTime() - DB_KEPT_DAYS * day)),
  ]);
  return gone.reduce((sum, one) => sum + one, 0);
}

// ── The page's read ──────────────────────────────────────────────────────────

/** The 24-hour chart's step: ten minutes, so a day is 144 bars, not 1,440. */
export const DAY_STEP_MINUTES = 10;
/** The statements the page lists. */
export const QUERIES_SHOWN = 15;

/** One step of the chart. */
export interface LoadStep {
  at: Date;
  requests: number;
  failed: number;
  cpuP95: number | null;
  latencyP95Ms: number | null;
  instances: number | null;
  coldStarts: number;
  activeMembers: number | null;
}

/** One hour with Cloud Run figures, for the verdict and the requests per active member. */
export interface LoadHour {
  at: Date;
  requests: number;
  cpuPeak: number | null;
  latencyP95Ms: number | null;
  activeMembers: number | null;
}

export interface LoadQuery {
  queryid: string;
  role: string;
  query: string;
  calls: number;
  ms: number;
}

export interface ApiLoad {
  steps: LoadStep[];
  hours: LoadHour[];
  queries: LoadQuery[];
  /** Every statement's time over the range and Realtime polling's part, or null with no two hours to tell them by. */
  dbTotal: { ms: number; realtimeMs: number; calls: number } | null;
  reads: { source: LoadSource; at: Date; ok: boolean; refused: boolean; reason: string | null }[];
}

type RawLoad = {
  steps: { at: string; requests: number | string; failed: number | string; cpu: number | null; latency: number | null; instances: number | null; cold: number | string; members: number | null }[];
  hours: { at: string; requests: number | string; cpu: number | null; latency: number | null; members: number | null }[];
  queries: { queryid: string | number; role: string; query: string; calls: number | string; ms: number }[];
  total: { ms: number | null; realtime: number | null; calls: number | string | null; hours: number | string };
  reads: { source: LoadSource; at: string; ok: boolean; refused: boolean; reason: string | null }[];
};

/**
 * The load over a range in one query: the chart's steps (ten minutes over a day, hours over a week), the hours for the
 * verdict, the costliest statements by what the range's hours added, and how each source's last read went.
 */
export async function readApiLoad(db: Db, env: Env, range: SpeedRange, since: Date): Promise<ApiLoad> {
  const step = range === "24h" ? `${DAY_STEP_MINUTES} minutes` : "1 hour";
  const { rows } = await db.query<{ load: RawLoad | string }>(
    `with h as (select * from console.api_load_hours where env = $1 and at >= $2),
     m as (
       select date_bin($3::interval, at, timestamptz '2000-01-01 00:00:00+00') as at,
         date_bin('1 hour', at, timestamptz '2000-01-01 00:00:00+00') as hour,
         sum(requests_2xx + requests_3xx + requests_4xx + requests_5xx) as requests, sum(requests_5xx) as failed,
         max(cpu_p95) as cpu, max(latency_p95_ms) as latency, max(instances) as instances, sum(cold_starts) as cold
       from console.api_load_minutes where env = $1 and at >= $2 and $4 group by 1, 2
     ),
     q as (
       select queryid, role_name, sum(calls_delta) as calls, sum(ms_delta) as ms,
         (array_agg(query order by at desc))[1] as query
       from console.db_top_queries where env = $1 and at >= $2 and ms_delta is not null
       group by queryid, role_name order by sum(ms_delta) desc limit $5
     )
     select json_build_object(
       'steps', case when $4 then
           (select coalesce(json_agg(json_build_object('at', m.at, 'requests', m.requests, 'failed', m.failed, 'cpu', m.cpu, 'latency', m.latency,
             'instances', m.instances, 'cold', m.cold, 'members', h.active_members) order by m.at), '[]'::json) from m left join h on h.at = m.hour)
         else
           (select coalesce(json_agg(json_build_object('at', h.at, 'requests', h.requests_2xx + h.requests_3xx + h.requests_4xx + h.requests_5xx,
             'failed', h.requests_5xx, 'cpu', h.cpu_p95_peak, 'latency', h.latency_p95_peak, 'instances', h.instances_peak, 'cold', h.cold_starts,
             'members', h.active_members) order by h.at), '[]'::json) from h where h.minutes > 0)
         end,
       'hours', (select coalesce(json_agg(json_build_object('at', h.at, 'requests', h.requests_2xx + h.requests_3xx + h.requests_4xx + h.requests_5xx,
           'cpu', h.cpu_p95_peak, 'latency', h.latency_p95_ms, 'members', h.active_members) order by h.at), '[]'::json) from h where h.minutes > 0),
       'queries', (select coalesce(json_agg(json_build_object('queryid', q.queryid::text, 'role', q.role_name, 'query', q.query, 'calls', q.calls, 'ms', q.ms) order by q.ms desc), '[]'::json) from q),
       'total', (select json_build_object('ms', sum(ms_delta), 'realtime', sum(realtime_delta), 'calls', sum(calls_delta), 'hours', count(ms_delta))
           from console.db_query_totals where env = $1 and at >= $2),
       'reads', (select coalesce(json_agg(json_build_object('source', source, 'at', at, 'ok', ok, 'refused', refused, 'reason', reason) order by source), '[]'::json)
           from console.api_load_reads where env = $1)
     ) as load`,
    [env, since, step, range === "24h", QUERIES_SHOWN],
  );
  const raw = rows[0]?.load;
  const read: RawLoad = typeof raw === "string" ? (JSON.parse(raw) as RawLoad) : (raw as RawLoad);
  const n = (value: unknown) => Number(value ?? 0);
  const maybe = (value: number | null | undefined) => (value === null || value === undefined ? null : Number(value));
  return {
    steps: read.steps.map((row) => ({
      at: new Date(row.at),
      requests: n(row.requests),
      failed: n(row.failed),
      cpuP95: maybe(row.cpu),
      latencyP95Ms: maybe(row.latency),
      instances: maybe(row.instances),
      coldStarts: n(row.cold),
      activeMembers: maybe(row.members),
    })),
    hours: read.hours.map((row) => ({ at: new Date(row.at), requests: n(row.requests), cpuPeak: maybe(row.cpu), latencyP95Ms: maybe(row.latency), activeMembers: maybe(row.members) })),
    queries: read.queries.map((row) => ({ queryid: String(row.queryid), role: row.role, query: row.query, calls: n(row.calls), ms: n(row.ms) })),
    dbTotal: n(read.total.hours) ? { ms: n(read.total.ms), realtimeMs: n(read.total.realtime), calls: n(read.total.calls) } : null,
    reads: read.reads.map((row) => ({ source: row.source, at: new Date(row.at), ok: row.ok, refused: row.refused, reason: row.reason })),
  };
}
