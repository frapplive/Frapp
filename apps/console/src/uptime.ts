import type { Db } from "./db.js";

/**
 * Uptime on Health (#7071): the console checks four services itself, keeps
 * one row per check (migration 0026), and Health draws a status chip from
 * the newest checks and a 30-day strip from the days.
 *
 * This is a picture, not the pager: Google's uptime check and Sentry's
 * monitor still raise the alarms (docs/ops/alert-routing.md). When the
 * console itself is down, or can't reach its database, it writes no rows:
 * those minutes are missing from its strip's count, not counted as down, so
 * a day it was down for an hour can still read 100%. The cell's number of
 * checks is where such a gap shows.
 */

/** How a check's answer is judged. */
type Rule =
  /** Any 2xx. */
  | "answers"
  /** The API's readiness: 200 with JSON `status: "ok"`. */
  | "ready"
  /** A 2xx, or Vercel's sign-in wall (401): staging web sits behind Vercel Authentication (#1951), and the wall answering means the site does. */
  | "behind-wall";

export interface Target {
  key: string;
  name: string;
  url: string;
  /** Checked every this many minutes. */
  every: number;
  rule: Rule;
}

/**
 * The staging API is not checked. It scales to zero, Cloud Run bills the
 * ~15 minutes after every request, and any regular check keeps it billed all
 * day, which Paul ruled out (docs/ops/deployment/cloud-run.md § Why staging
 * sleeps). Whether to pay for it is his call (#7084). Web staging
 * is on Vercel and costs nothing to ask; it is checked every 15 minutes.
 */
export const TARGETS: readonly Target[] = [
  { key: "console", name: "Console", url: "https://console.frapp.live/healthz", every: 1, rule: "answers" },
  { key: "api", name: "API production", url: "https://api.frapp.live/health/ready", every: 1, rule: "ready" },
  { key: "web", name: "Web production", url: "https://app.frapp.live/", every: 1, rule: "answers" },
  { key: "web-staging", name: "Web staging", url: "https://app.staging.frapp.live/", every: 15, rule: "behind-wall" },
];

/** A check that has not answered in this long is down. */
export const TIMEOUT_MS = 10_000;
/** An answer slower than this makes the chip amber. */
export const SLOW_MS = 1_000;
/** Rows are kept this many days. */
export const KEPT_DAYS = 31;
/** The strip's length, in days. */
export const STRIP_DAYS = 30;

export interface Check {
  target: string;
  at: Date;
  up: boolean;
  ms: number;
  status: number | null;
}

/** Whether an answer counts as up, by the target's rule. */
export function judged(rule: Rule, status: number, body: string): boolean {
  if (rule === "behind-wall" && status === 401) return true;
  if (status < 200 || status > 299) return false;
  if (rule !== "ready") return true;
  try {
    return (JSON.parse(body) as { status?: unknown }).status === "ok";
  } catch {
    return false;
  }
}

/** One check of one target. Never throws: a timeout or a refused connection is a check that was down. */
export async function probe(target: Target, { fetchImpl = fetch, now = () => new Date(), clock = () => performance.now() }: { fetchImpl?: typeof fetch; now?: () => Date; clock?: () => number } = {}): Promise<Check> {
  const at = now();
  const began = clock();
  const took = () => Math.max(0, Math.round(clock() - began));
  try {
    const response = await fetchImpl(target.url, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { "user-agent": "frapp-console-uptime" },
    });
    // The body is read only where the rule needs it, and always drained so the socket is let go.
    const body = await response.text();
    return { target: target.key, at, up: judged(target.rule, response.status, body), ms: took(), status: response.status };
  } catch {
    return { target: target.key, at, up: false, ms: took(), status: null };
  }
}

/**
 * The targets due at this minute: every minute's always, a 15-minute one on the quarter hour. The minute is the
 * nearest one, not the one begun, so a timer that fires a little early or late still lands on its minute.
 */
export function dueAt(at: Date, targets: readonly Target[] = TARGETS): Target[] {
  const minute = Math.round(at.getTime() / 60_000);
  return targets.filter((target) => minute % target.every === 0);
}

/** One pass: check every target due now, together, and store the rows. Returns what was stored. */
export async function probePass(db: Db, options: { fetchImpl?: typeof fetch; now?: () => Date; clock?: () => number; targets?: readonly Target[] } = {}): Promise<Check[]> {
  const now = options.now ?? (() => new Date());
  const due = dueAt(now(), options.targets);
  if (!due.length) return [];
  const checks = await Promise.all(due.map((target) => probe(target, options)));
  await db.query(
    "insert into console.uptime_checks (target, at, up, ms, status) select * from unnest($1::text[], $2::timestamptz[], $3::boolean[], $4::integer[], $5::smallint[])",
    [checks.map((one) => one.target), checks.map((one) => one.at.toISOString()), checks.map((one) => one.up), checks.map((one) => one.ms), checks.map((one) => one.status)],
  );
  return checks;
}

/** Deletes rows older than `KEPT_DAYS`; the hourly job runs it. */
export async function pruneUptime(db: Db, now = new Date()): Promise<number> {
  const { rows } = await db.query<{ n: string | number }>(
    "with gone as (delete from console.uptime_checks where at < $1 returning 1) select count(*) as n from gone",
    [new Date(now.getTime() - KEPT_DAYS * 86_400_000)],
  );
  return Number(rows[0]?.n ?? 0);
}

/** A chip's state: up, slow or one miss, down three in a row, or nothing recent to say. */
export type ChipState = "up" | "warn" | "down" | "none";

/**
 * The chip from the newest checks, newest first: grey with none, or none in
 * three of the target's intervals; red when the last three all missed; amber
 * when the newest was slow or any of the last three missed; green otherwise.
 */
export function chipState(newest: readonly Pick<Check, "at" | "up" | "ms">[], every: number, now: Date): ChipState {
  const latest = newest[0];
  if (!latest || now.getTime() - latest.at.getTime() > 3 * every * 60_000 + 60_000) return "none";
  const last3 = newest.slice(0, 3);
  if (last3.length === 3 && last3.every((one) => !one.up)) return "down";
  if (!latest.up || latest.ms > SLOW_MS || last3.some((one) => !one.up)) return "warn";
  return "up";
}

/** One day of one target: its checks and how many were up. `day` is the UTC day, 2026-12-05. */
export interface UptimeDay {
  day: string;
  checks: number;
  ups: number;
}

export interface UptimeRow {
  target: Target;
  chip: ChipState;
  /** The newest check, or null with none. */
  latest: Check | null;
  /** `STRIP_DAYS` days, oldest first, today last; a day with no rows has 0 checks. */
  days: UptimeDay[];
  /** Share of checks up over the strip, 0 to 1, or null with no rows. */
  share: number | null;
}

const utcDay = (at: Date) => at.toISOString().slice(0, 10);

/** The days of the strip, oldest first, ending today (UTC). */
export function stripDays(now: Date, length = STRIP_DAYS): string[] {
  const today = Date.parse(`${utcDay(now)}T00:00:00Z`);
  return Array.from({ length }, (_, index) => utcDay(new Date(today - (length - 1 - index) * 86_400_000)));
}

type CountRow = { target: string; day: string; checks: number; ups: number };

/**
 * The closed days' counts, kept per database for the UTC day they were read on: a day that has ended gets no new
 * rows, so Health counts 29 of its 30 days once a day and only today on each look.
 */
const closedDays = new WeakMap<Db, { today: string; rows: CountRow[] }>();

/** What Health draws: a row per target, in `TARGETS` order. */
export async function uptimeView(db: Db, now = new Date(), targets: readonly Target[] = TARGETS): Promise<UptimeRow[]> {
  const days = stripDays(now);
  const today = days.at(-1) as string;
  const kept = closedDays.get(db);
  const cached = kept?.today === today ? kept.rows : null;
  // Count from today when the closed days are kept, else from the strip's first day.
  const since = new Date(`${cached ? today : days[0]}T00:00:00Z`);
  // One query (Health's query budget, timing.spec.ts): the day counts, then the last three checks of each target, read from the last day only.
  const { rows } = await db.query<{ kind: "d" | "n"; target: string; day: string | null; checks: string | number | null; ups: string | number | null; at: Date | string | null; up: boolean | null; ms: number | null; status: number | null }>(
    "select 'd' as kind, target, to_char(at at time zone 'UTC', 'YYYY-MM-DD') as day, count(*) as checks, count(*) filter (where up) as ups, null::timestamptz as at, null::boolean as up, null::integer as ms, null::smallint as status " +
      "from console.uptime_checks where at >= $1 group by target, 3 " +
      "union all " +
      "select 'n', target, null, null, null, at, up, ms, status from (select *, row_number() over (partition by target order by at desc) as n from console.uptime_checks where at >= $2) as recent where n <= 3",
    [since, new Date(now.getTime() - 86_400_000)],
  );
  const counted: CountRow[] = rows.filter((row) => row.kind === "d").map((row) => ({ target: row.target, day: String(row.day), checks: Number(row.checks), ups: Number(row.ups) }));
  if (!cached) closedDays.set(db, { today, rows: counted.filter((row) => row.day < today) });
  const byDay = cached ? [...cached, ...counted.filter((row) => row.day === today)] : counted;
  const newest = rows.filter((row) => row.kind === "n").sort((a, b) => new Date(b.at as Date).getTime() - new Date(a.at as Date).getTime());
  return targets.map((target) => {
    const mine = new Map(byDay.filter((row) => row.target === target.key).map((row) => [row.day, { checks: row.checks, ups: row.ups }]));
    const strip = days.map((day) => ({ day, ...(mine.get(day) ?? { checks: 0, ups: 0 }) }));
    const checks = strip.reduce((sum, one) => sum + one.checks, 0);
    const ups = strip.reduce((sum, one) => sum + one.ups, 0);
    const recent: Check[] = newest
      .filter((row) => row.target === target.key)
      .map((row) => ({ target: row.target, at: new Date(row.at as Date), up: Boolean(row.up), ms: Number(row.ms), status: row.status === null ? null : Number(row.status) }));
    return { target, chip: chipState(recent, target.every, now), latest: recent[0] ?? null, days: strip, share: checks ? ups / checks : null };
  });
}
