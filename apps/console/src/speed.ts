import { pruneBefore, type Db } from "./db.js";
import { refusalWords, SENTRY_ORG } from "./sentry.js";

/**
 * Speed data for Metrics (#7111): how fast the app answers and how often it
 * fails, read every five minutes and kept in the console's own tables
 * (migration 0030), so the page never waits on a provider.
 *
 * - API: the `frapp-api` project's transactions in Sentry's traces (the spans
 *   dataset), by route.
 * - Web: the web app's server responses (Vercel function invocations, time to
 *   first byte) by route, with staging and production told apart by hostname.
 *   Staging web is a branch of Vercel's `preview` environment, which also
 *   holds every pull request's preview, so the hostname is the exact filter.
 *
 * - Members (#7464): what a member waits for, from Sentry's browser and phone
 *   transactions, by kind (`MEMBER_PROJECTS`): page load and screen change on the
 *   web (frapp-web), app open and screen change on the phone (frapp-mobile).
 *   Only the 24-hour and 7-day figures are kept, read with the API's key.
 *
 * Kept: route names and numbers only (calls, p50, p95, 5xx count). Never a
 * request, a user, a token or a response body; a failed read keeps its HTTP
 * status, never what the provider said.
 *
 * Calls go one at a time, only to sentry.io and api.vercel.com, refuse
 * redirects (a token never follows one to another host), and give up after
 * 10 seconds. A source whose key is not stored makes no request at all.
 * The API's last three windows are read again on every pass, so spans that
 * reach Sentry late, or a pass that failed or was skipped, are made good; the
 * longer ranges are read less often (`REFRESH_MS`), since `SENTRY_API_TOKEN`
 * also reads New errors every minute and shares Sentry's rate limit.
 */

export type Source = "api" | "web";
/** What a read is recorded under in `speed_reads`: a source, or the members' read (migration 0040). */
export type ReadSource = Source | "members";
/** The two members' kinds of row in `speed_summaries`: the web's and the phone's. */
export type MemberSource = "members-web" | "members-mobile";
export type Env = "staging" | "production";
export type Range = "1h" | "6h" | "24h" | "7d";

export const ENVS: readonly Env[] = ["staging", "production"];
export const RANGES: readonly Range[] = ["1h", "6h", "24h", "7d"];
const RANGE_MS: Record<Range, number> = { "1h": 3_600_000, "6h": 6 * 3_600_000, "24h": 86_400_000, "7d": 7 * 86_400_000 };

/** A pass every five minutes, on the five-minute mark; the chart's points are five-minute windows. */
export const WINDOW_MS = 300_000;
/** Windows are kept this many days. */
export const KEPT_DAYS = 31;
/** The API's closed windows read on every pass, newest last: the one just closed and the two before it. */
export const WINDOWS_READ = 3;
/** How stale each range's summary may get before a pass reads it again. */
export const REFRESH_MS: Record<Range, number> = { "1h": 0, "6h": 15 * 60_000, "24h": 30 * 60_000, "7d": 60 * 60_000 };
/** The routes kept per range: the most costly by calls × p95. */
export const TOP_ROUTES = 50;
/** The most rows asked of a provider in one answer: enough that the top 50 by cost are among them. */
const ASKED_ROWS = 100;
const TIMEOUT_MS = 10_000;
const ROUTE_MOST = 200;

/** The secret names a person stores; Health names the missing one, never a value. */
export const KEY_NAMES: Record<Source, string> = { api: "SENTRY_API_TOKEN", web: "VERCEL_READ_TOKEN" };
/** True for a read that did not happen because its key is not stored ("VERCEL_READ_TOKEN not stored"), not a refusal. */
export const keyNotStored = (reason: string | null) => /^[A-Z_]+ not stored$/.test(reason ?? "");
/** True for a read that did not happen for want of a key: not stored, or Secret Manager would not give it. Connecting one on Health mends either (#7401). */
export const keyMissing = (reason: string | null) => keyNotStored(reason) || /^Can't read [A-Z_]+: /.test(reason ?? "");

/** Sentry: the API's project id (frapp-api), as Sentry's events endpoint asks for it. */
export const SENTRY_API_PROJECT = "4511001018040320";
/**
 * Sentry: the browser's and the phone's project ids (frapp-web, frapp-mobile), the numbers in each app's DSN
 * (`NEXT_PUBLIC_SENTRY_DSN`, `EXPO_PUBLIC_SENTRY_DSN` in apps/mobile/eas.json), and the ops their SDKs give a page load
 * or app open and a screen change.
 */
export const MEMBER_PROJECTS: Record<MemberSource, { project: string; ops: readonly string[] }> = {
  "members-web": { project: "4511920505225216", ops: ["pageload", "navigation"] },
  "members-mobile": { project: "4511991231676416", ops: ["ui.load", "navigation"] },
};
/** The members' ranges: 24 hours, and 7 days for a kind with too few in a day (staging). */
export const MEMBER_RANGES: readonly Range[] = ["24h", "7d"];
export const MEMBER_SOURCES = Object.keys(MEMBER_PROJECTS) as MemberSource[];
/**
 * The row an app's members' read keeps when Sentry timed nothing in its range: no times, so no reader draws it, but its
 * `read_at` says the range was read, so an empty range waits its `REFRESH_MS` like any other instead of being asked
 * again on every pass (an environment with no members yet is the usual case, and New errors shares Sentry's limit).
 */
export const NOTHING_TIMED = "(nothing timed)";
const SENTRY_EVENTS = `https://sentry.io/api/0/organizations/${SENTRY_ORG}/events/`;

/** Vercel: the team and the web project (frapp-web), and the hostname each environment answers on. */
export const VERCEL_TEAM = "team_j9XLIANou5EpvALrr4bM9Nee";
export const VERCEL_WEB_PROJECT = "prj_xkn32taKrJCgYRZoN6pZRfGfPT9T";
export const WEB_HOSTS: Record<Env, string> = { staging: "app.staging.frapp.live", production: "app.frapp.live" };
export const VERCEL_QUERY = `https://api.vercel.com/v2/observability/query?teamId=${VERCEL_TEAM}`;
/** Vercel's bucket per range: five minutes for the last hour (those are the chart's windows), coarser beyond. */
const VERCEL_MINUTES: Record<Range, number> = { "1h": 5, "6h": 60, "24h": 60, "7d": 1440 };

/** One route's figures over a window or a range. A route seen with no timed answer has null times. */
export interface RouteSpeed {
  route: string;
  calls: number;
  p50Ms: number | null;
  p95Ms: number | null;
  failed: number;
  /** Web, 24 hours only: how many calls started a cold function; absent where not read. */
  cold?: number | null;
}

/** Thrown for an answer that was not a success. Its message names the provider and status, never the token or the body. */
export class SpeedRefused extends Error {
  constructor(provider: "Sentry" | "Vercel", readonly status: number) {
    super(refusalWords(provider, status));
  }
}

/** Thrown when what was read could not be stored: the console's own fault, never the provider's. */
export class StoreFailed extends Error {}

const routeOf = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim().slice(0, ROUTE_MOST) : null);
const whole = (value: unknown) => {
  const n = typeof value === "string" ? Number(value) : value;
  return typeof n === "number" && Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
};

/** The most costly routes first (calls × p95), at most `TOP_ROUTES`. */
export function topRoutes(rows: readonly RouteSpeed[], most = TOP_ROUTES): RouteSpeed[] {
  return [...rows].sort((a, b) => b.calls * (b.p95Ms ?? 0) - a.calls * (a.p95Ms ?? 0) || b.calls - a.calls || a.route.localeCompare(b.route)).slice(0, most);
}

/** The window that closed last before `now`: its start, on the five-minute mark. */
export function lastWindow(now: Date): Date {
  return new Date(Math.floor(now.getTime() / WINDOW_MS) * WINDOW_MS - WINDOW_MS);
}

type Fetch = typeof fetch;

async function ask<T>(provider: "Sentry" | "Vercel", fetchImpl: Fetch, url: string, init: RequestInit): Promise<T> {
  // `redirect: "error"`: the token is never sent on to another host.
  const response = await fetchImpl(url, { ...init, redirect: "error", signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) {
    // Drained so the socket is let go; never kept.
    await response.body?.cancel().catch(() => {});
    throw new SpeedRefused(provider, response.status);
  }
  return (await response.json()) as T;
}

// ── Sentry ───────────────────────────────────────────────────────────────────

const SENTRY_FIELDS = ["transaction", "count()", "p50(span.duration)", "p95(span.duration)"] as const;

/** A Sentry events answer's rows as route figures; anything not whole is dropped. */
export function sentryRows(body: unknown): { route: string; calls: number; p50Ms: number | null; p95Ms: number | null }[] {
  const data = (body as { data?: unknown } | null)?.data;
  if (!Array.isArray(data)) throw new Error("Sentry's answer had no rows.");
  // Two names can trim or cut to one route: the first (Sentry's answer is busiest first) is kept, so no insert names a route twice.
  const seen = new Set<string>();
  return data.flatMap((raw: Record<string, unknown>) => {
    const route = routeOf(raw?.transaction);
    const calls = whole(raw?.["count()"]);
    if (!route || calls === null || seen.has(route)) return [];
    seen.add(route);
    return [{ route, calls, p50Ms: whole(raw["p50(span.duration)"]), p95Ms: whole(raw["p95(span.duration)"]) }];
  });
}

/**
 * The API's routes in Sentry over a span of time: one read for counts and times, one for the 5xx answers
 * (`span.status_code` is text, so they are matched as `5*`).
 */
export async function readSentry(token: string, env: Env, span: { range: Range } | { start: Date; end: Date }, fetchImpl: Fetch = fetch): Promise<RouteSpeed[]> {
  const base = (query: string, fields: readonly string[]) => {
    const params = new URLSearchParams({ dataset: "spans", project: SENTRY_API_PROJECT, environment: env, query, sort: "-count()", per_page: String(ASKED_ROWS), referrer: "frapp-console.speed" });
    for (const field of fields) params.append("field", field);
    if ("range" in span) params.set("statsPeriod", span.range);
    else {
      params.set("start", span.start.toISOString());
      params.set("end", span.end.toISOString());
    }
    return `${SENTRY_EVENTS}?${params.toString()}`;
  };
  const init = { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" } };
  const timed = sentryRows(await ask<unknown>("Sentry", fetchImpl, base("is_transaction:true", SENTRY_FIELDS), init));
  const broken = sentryRows(await ask<unknown>("Sentry", fetchImpl, base("is_transaction:true span.status_code:5*", ["transaction", "count()"]), init));
  const failed = new Map(broken.map((row) => [row.route, row.calls]));
  return timed.map((row) => ({ ...row, failed: Math.min(row.calls, failed.get(row.route) ?? 0) }));
}

/**
 * What members wait for in one app over a range: each of its ops' transactions (`MEMBER_PROJECTS`), counted, with
 * their p50 and p95. One read; `route` is the op. A member's wait has no 5xx, so `failed` is 0.
 */
export async function readMembers(token: string, source: MemberSource, env: Env, range: Range, fetchImpl: Fetch = fetch): Promise<RouteSpeed[]> {
  const { project, ops } = MEMBER_PROJECTS[source];
  const params = new URLSearchParams({
    dataset: "spans",
    project,
    environment: env,
    query: `is_transaction:true span.op:[${ops.join(",")}]`,
    sort: "-count()",
    per_page: String(ops.length),
    statsPeriod: range,
    referrer: "frapp-console.speed",
  });
  for (const field of ["span.op", "count()", "p50(span.duration)", "p95(span.duration)"]) params.append("field", field);
  const body = await ask<{ data?: unknown } | null>("Sentry", fetchImpl, `${SENTRY_EVENTS}?${params.toString()}`, { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" } });
  const data = body?.data;
  if (!Array.isArray(data)) throw new Error("Sentry's answer had no rows.");
  return sentryRows({ data: data.map((row: Record<string, unknown>) => ({ ...row, transaction: row?.["span.op"] })) })
    .filter((row) => ops.includes(row.route))
    .map((row) => ({ ...row, failed: 0 }));
}

// ── Vercel ───────────────────────────────────────────────────────────────────

type VercelRow = Record<string, unknown> & { timestamp?: unknown; route?: unknown; http_status?: unknown };
interface VercelAnswer {
  data: VercelRow[];
  summary: VercelRow[];
}

/** A Vercel observability answer's two lists. The API answers them at the top; the MCP connector wraps them in `result`. */
export function vercelAnswer(body: unknown): VercelAnswer {
  const top = body as { result?: unknown; data?: unknown; summary?: unknown } | null;
  const inner = (top && typeof top.result === "object" && top.result !== null ? top.result : top) as { data?: unknown; summary?: unknown } | null;
  if (!inner || !Array.isArray(inner.data) || !Array.isArray(inner.summary)) throw new Error("Vercel's answer had no rows.");
  return { data: inner.data as VercelRow[], summary: inner.summary as VercelRow[] };
}

/** Merges the three answers (count by route and status, p50, p95) into route figures, keyed by `key` (the bucket, or one key for the summary). */
function merged(counts: readonly VercelRow[], p50: readonly VercelRow[], p95: readonly VercelRow[], key: (row: VercelRow) => string | null): Map<string, Map<string, RouteSpeed>> {
  const out = new Map<string, Map<string, RouteSpeed>>();
  const slot = (row: VercelRow) => {
    const at = key(row);
    const route = routeOf(row.route);
    if (at === null || !route) return null;
    let routes = out.get(at);
    if (!routes) out.set(at, (routes = new Map()));
    let speed = routes.get(route);
    if (!speed) routes.set(route, (speed = { route, calls: 0, p50Ms: null, p95Ms: null, failed: 0 }));
    return speed;
  };
  for (const row of counts) {
    const calls = whole(row.vercel_function_invocation_count_sum);
    if (!calls) continue;
    const speed = slot(row);
    if (!speed) continue;
    speed.calls += calls;
    if (typeof row.http_status === "string" && row.http_status.startsWith("5")) speed.failed += calls;
  }
  for (const [rows, field, name] of [
    [p50, "vercel_function_invocation_ttfb_ms_p50", "p50Ms"],
    [p95, "vercel_function_invocation_ttfb_ms_p95", "p95Ms"],
  ] as const) {
    for (const row of rows) {
      const ms = whole(row[field]);
      if (ms === null) continue;
      const speed = slot(row);
      if (speed) speed[name] = ms;
    }
  }
  // A route with times but no counted calls in that slot is noise from bucket edges.
  for (const routes of out.values()) for (const [route, speed] of routes) if (!speed.calls) routes.delete(route);
  return out;
}

/**
 * The web app's routes on Vercel over a range: its summary over the range and, per bucket, the same figures.
 * For "1h" the buckets are the chart's five-minute windows. Three reads: calls by route and status, p50, p95.
 */
/**
 * One observability query's body: a metric of the web project (frapp-web) on one environment's hostname, over a
 * range ending on the five-minute mark at or before `now`. The Connect dialog's test call (connections.ts) sends
 * the first of `readVercel`'s bodies, so a token that passes its test reads speed.
 */
export function vercelQueryBody(metric: string, aggregation: string, groupBy: readonly string[], env: Env, range: Range, now: Date): string {
  const end = new Date(Math.floor(now.getTime() / WINDOW_MS) * WINDOW_MS);
  return JSON.stringify({
    metric,
    aggregation,
    scope: { type: "project", ownerId: VERCEL_TEAM, projectIds: [VERCEL_WEB_PROJECT] },
    filter: `request_hostname eq '${WEB_HOSTS[env]}'`,
    groupBy,
    startTime: new Date(end.getTime() - RANGE_MS[range]).toISOString(),
    endTime: end.toISOString(),
    granularity: { minutes: VERCEL_MINUTES[range] },
    limit: ASKED_ROWS,
  });
}

export async function readVercel(token: string, env: Env, range: Range, now: Date, fetchImpl: Fetch = fetch): Promise<{ summary: RouteSpeed[]; buckets: Map<string, RouteSpeed[]> }> {
  const body = (metric: string, aggregation: string, groupBy: string[]) => vercelQueryBody(metric, aggregation, groupBy, env, range, now);
  const post = (payload: string) =>
    ask<unknown>("Vercel", fetchImpl, VERCEL_QUERY, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" }, body: payload }).then(vercelAnswer);
  const counts = await post(body("vercel.function_invocation.count", "sum", ["route", "http_status"]));
  const p50 = await post(body("vercel.function_invocation.ttfb_ms", "p50", ["route"]));
  const p95 = await post(body("vercel.function_invocation.ttfb_ms", "p95", ["route"]));
  const summary = [...(merged(counts.summary, p50.summary, p95.summary, () => "all").get("all")?.values() ?? [])];
  if (range === "24h") {
    // Cold starts per route (#7464), for the bars' tooltips. Best effort: a refusal of this one query leaves the share
    // unknown and never fails the read, so the figures above are kept whatever Vercel says of it.
    const cold = await post(body("vercel.function_invocation.count", "sum", ["route", "function_start_type"])).catch(() => null);
    if (cold) {
      // Only a route the answer names gets a share; one it left out (past its row limit) stays unknown, never 0%.
      const counted = new Map<string, number>();
      for (const row of cold.summary) {
        const route = routeOf(row.route);
        if (!route) continue;
        const calls = whole(row.vercel_function_invocation_count_sum) ?? 0;
        const isCold = typeof row.function_start_type === "string" && /cold/i.test(row.function_start_type);
        counted.set(route, (counted.get(route) ?? 0) + (isCold ? calls : 0));
      }
      for (const speed of summary) speed.cold = counted.get(speed.route) ?? null;
    }
  }
  const bucketAt = (row: VercelRow) => {
    const at = typeof row.timestamp === "string" ? new Date(row.timestamp) : null;
    return at && !Number.isNaN(at.getTime()) ? at.toISOString() : null;
  };
  const buckets = new Map([...merged(counts.data, p50.data, p95.data, bucketAt)].map(([at, routes]) => [at, [...routes.values()]]));
  return { summary, buckets };
}

// ── Storing ──────────────────────────────────────────────────────────────────

/** Stores one window's routes for a source and environment; a window read again is replaced route by route. */
export async function storeWindow(db: Db, source: Source, env: Env, at: Date, rows: readonly RouteSpeed[]): Promise<void> {
  if (!rows.length) return;
  await db.query(
    `insert into console.speed_windows (source, env, route, at, calls, p50_ms, p95_ms, failed)
     select $1, $2, route, $3, calls, p50, p95, failed from unnest($4::text[], $5::integer[], $6::integer[], $7::integer[], $8::integer[]) as r(route, calls, p50, p95, failed)
     on conflict (source, env, route, at) do update set calls = excluded.calls, p50_ms = excluded.p50_ms, p95_ms = excluded.p95_ms, failed = excluded.failed`,
    [source, env, at, rows.map((row) => row.route), rows.map((row) => row.calls), rows.map((row) => row.p50Ms), rows.map((row) => row.p95Ms), rows.map((row) => row.failed)],
  );
}

/** Replaces a range's summary for a source and environment with the most costly routes. */
export async function storeSummary(db: Db, source: Source | MemberSource, env: Env, range: Range, rows: readonly RouteSpeed[], readAt: Date): Promise<void> {
  const top = topRoutes(rows);
  await db.transaction(async (tx) => {
    await tx.query("delete from console.speed_summaries where source = $1 and env = $2 and range = $3", [source, env, range]);
    if (!top.length) return;
    await tx.query(
      `insert into console.speed_summaries (source, env, range, route, calls, p50_ms, p95_ms, failed, cold, read_at)
       select $1, $2, $3, route, calls, p50, p95, failed, cold, $4 from unnest($5::text[], $6::integer[], $7::integer[], $8::integer[], $9::integer[], $10::integer[]) as r(route, calls, p50, p95, failed, cold)`,
      [source, env, range, readAt, top.map((row) => row.route), top.map((row) => row.calls), top.map((row) => row.p50Ms), top.map((row) => row.p95Ms), top.map((row) => row.failed), top.map((row) => row.cold ?? null)],
    );
  });
}

/** Records how a source's read for one environment went. */
export async function storeRead(db: Db, source: ReadSource, env: Env, at: Date, reason: string | null): Promise<void> {
  await db.query(
    "insert into console.speed_reads (source, env, at, ok, reason) values ($1, $2, $3, $4, $5) on conflict (source, env) do update set at = excluded.at, ok = excluded.ok, reason = excluded.reason",
    [source, env, at, reason === null, reason?.slice(0, 300) ?? null],
  );
}

/** Deletes windows older than `KEPT_DAYS`; the hourly job runs it. */
export function pruneSpeed(db: Db, now = new Date()): Promise<number> {
  return pruneBefore(db, "speed_windows", new Date(now.getTime() - KEPT_DAYS * 86_400_000));
}

// ── One pass ─────────────────────────────────────────────────────────────────

/**
 * The keys a pass reads with, or null for one not stored. Held in memory only. `blocked` is why a key could not be
 * read (Secret Manager refused or did not answer) while none is held, so Health says that and not "not stored".
 */
export interface SpeedKeys {
  sentry: string | null;
  vercel: string | null;
  blocked?: Partial<Record<Source, string | null>>;
}

/** A failed read's reason: the console's own words, never the provider's body or a token. */
function reasonOf(error: unknown): string {
  if (error instanceof SpeedRefused) return error.message;
  if (error instanceof StoreFailed) return "The console could not store what it read.";
  if (error instanceof Error && /answer had no rows/.test(error.message)) return error.message;
  return "The provider did not answer.";
}

/** The ranges whose summary is due for a source and environment: never read, or older than its `REFRESH_MS`. */
async function dueRanges(db: Db, sources: readonly (Source | MemberSource)[], env: Env, now: Date, ranges: readonly Range[] = RANGES): Promise<Range[]> {
  const { rows } = await db.query<{ range: Range; read_at: Date | string }>(
    "select range, max(read_at) as read_at from console.speed_summaries where source = any($1::text[]) and env = $2 group by range",
    [sources, env],
  );
  const readAt = new Map(rows.map((row) => [row.range, new Date(row.read_at).getTime()]));
  return ranges.filter((range) => !readAt.has(range) || now.getTime() - (readAt.get(range) as number) >= REFRESH_MS[range] - 30_000);
}

interface Read {
  windows: { at: Date; rows: RouteSpeed[] }[];
  summaries: { source?: MemberSource; range: Range; rows: RouteSpeed[] }[];
}

/** The API's due reads for one environment, all read before anything is stored. */
async function readApi(token: string, env: Env, ranges: readonly Range[], now: Date, fetchImpl: Fetch): Promise<Read> {
  const newest = lastWindow(now).getTime();
  const windows: Read["windows"] = [];
  for (let back = WINDOWS_READ - 1; back >= 0; back--) {
    const at = new Date(newest - back * WINDOW_MS);
    windows.push({ at, rows: await readSentry(token, env, { start: at, end: new Date(at.getTime() + WINDOW_MS) }, fetchImpl) });
  }
  const summaries: Read["summaries"] = [];
  for (const range of ranges) summaries.push({ range, rows: await readSentry(token, env, { range }, fetchImpl) });
  return { windows, summaries };
}

/** The web's due reads for one environment. The last hour (always due) carries the chart's windows; only closed ones are kept. */
async function readWeb(token: string, env: Env, ranges: readonly Range[], now: Date, fetchImpl: Fetch): Promise<Read> {
  const closedBy = lastWindow(now).getTime();
  const read: Read = { windows: [], summaries: [] };
  for (const range of ranges) {
    const { summary, buckets } = await readVercel(token, env, range, now, fetchImpl);
    read.summaries.push({ range, rows: summary });
    if (range !== "1h") continue;
    for (const [at, rows] of buckets) if (Date.parse(at) <= closedBy) read.windows.push({ at: new Date(at), rows });
  }
  return read;
}

/** The members' due reads for one environment: each app's ops over each due range. */
async function readMembersDue(token: string, env: Env, ranges: readonly Range[], _now: Date, fetchImpl: Fetch): Promise<Read> {
  const summaries: Read["summaries"] = [];
  for (const range of ranges) {
    for (const source of MEMBER_SOURCES) {
      const rows = await readMembers(token, source, env, range, fetchImpl);
      summaries.push({ source, range, rows: rows.length ? rows : [{ route: NOTHING_TIMED, calls: 0, p50Ms: null, p95Ms: null, failed: 0 }] });
    }
  }
  return { windows: [], summaries };
}

/**
 * One pass: for each source with a key, each environment, read the API's last three windows (or the web's last
 * hour of them) and each due range's summary, and only once every read answered, store them all; then record how it
 * went. So a refusal part way leaves the tables as the last whole pass left them. A source with no key stores only
 * that its key is not stored, or could not be read. Returns whether a read's outcome changed from the one stored,
 * so Health redraws only then.
 */
export async function speedPass(db: Db, keys: SpeedKeys, { fetchImpl = fetch, now = () => new Date(), log = () => {} }: { fetchImpl?: Fetch; now?: () => Date; log?: (line: string) => void } = {}): Promise<boolean> {
  const { rows: before } = await db.query<{ source: ReadSource; env: Env; ok: boolean; reason: string | null }>("select source, env, ok, reason from console.speed_reads");
  const was = new Map(before.map((row) => [`${row.source}/${row.env}`, `${row.ok}/${row.reason ?? ""}`]));
  let changed = false;
  const record = async (source: ReadSource, env: Env, reason: string | null) => {
    await storeRead(db, source, env, now(), reason);
    if (was.get(`${source}/${env}`) !== `${reason === null}/${reason ?? ""}`) changed = true;
  };
  // The members' read uses the API's key (Sentry) and is recorded apart, so a key that can't read the browser's or the
  // phone's project never marks the API's speed as failing. Its two apps' rows decide together what is due.
  const sources = [
    { source: "api" as const, keyOf: "api" as const, key: keys.sentry, stored: ["api"] as const, ranges: RANGES, read: readApi },
    { source: "web" as const, keyOf: "web" as const, key: keys.vercel, stored: ["web"] as const, ranges: RANGES, read: readWeb },
    { source: "members" as const, keyOf: "api" as const, key: keys.sentry, stored: ["members-web", "members-mobile"] as const, ranges: MEMBER_RANGES, read: readMembersDue },
  ];
  for (const env of ENVS) {
    for (const { source, keyOf, key, stored, ranges, read } of sources) {
      if (!key) {
        const blocked = keys.blocked?.[keyOf];
        await record(source, env, blocked ? `Can't read ${KEY_NAMES[keyOf]}: ${blocked}` : `${KEY_NAMES[keyOf]} not stored`);
        continue;
      }
      try {
        const got = await read(key, env, await dueRanges(db, stored, env, now(), ranges), now(), fetchImpl);
        try {
          for (const window of got.windows) await storeWindow(db, source as Source, env, window.at, window.rows);
          for (const summary of got.summaries) await storeSummary(db, summary.source ?? (source as Source), env, summary.range, summary.rows, now());
        } catch (error) {
          throw new StoreFailed(error instanceof Error ? error.message : String(error));
        }
        await record(source, env, null);
      } catch (error) {
        // The log keeps a store's own error, for whoever looks into it; Health and the table keep the console's words.
        const detail = error instanceof StoreFailed ? { detail: error.message.slice(0, 300) } : {};
        log(JSON.stringify({ event: "speed_read_failed", source, env, reason: reasonOf(error), ...detail }));
        await record(source, env, reasonOf(error));
      }
    }
  }
  return changed;
}

/**
 * Runs `run` one at a time (main.ts `keepSpeed`). `tick` is the five-minute mark: skipped while a pass runs.
 * `now` is a Vercel key kept or removed on Health (#7401): it starts a pass at once, or, while one runs, one more
 * once it ends, so the change is never left for the next mark. `run` catches its own errors.
 */
export function oneAtATime(run: () => Promise<void>): { tick(): Promise<void>; now(): void } {
  let running = false;
  let again = false;
  const tick = async (): Promise<void> => {
    if (running) return;
    running = true;
    try {
      await run();
    } finally {
      running = false;
      if (again) {
        again = false;
        void tick();
      }
    }
  };
  return {
    tick,
    now() {
      if (running) again = true;
      else void tick();
    },
  };
}

// ── For Health ───────────────────────────────────────────────────────────────

export interface SpeedRead {
  source: ReadSource;
  env: Env;
  at: Date;
  ok: boolean;
  reason: string | null;
}

/** How each source's last read went, per environment: Health's "Speed data" line. One query. */
export async function speedReads(db: Db): Promise<SpeedRead[]> {
  const { rows } = await db.query<{ source: ReadSource; env: Env; at: Date | string; ok: boolean; reason: string | null }>("select source, env, at, ok, reason from console.speed_reads order by source, env");
  return rows.map((row) => ({ source: row.source, env: row.env, at: new Date(row.at), ok: row.ok, reason: row.reason }));
}
