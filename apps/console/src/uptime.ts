import { pruneBefore, type Db } from "./db.js";
import { metadataToken } from "./secrets.js";

/**
 * Uptime on Health (#7071, #7183): the console checks each domain itself, keeps
 * one row per check (migration 0026). Health says each domain's state from
 * the newest checks and draws a 30-day strip from the days.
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
  /**
   * A 2xx, or Vercel's sign-in wall (401): the staging landing site sits behind Vercel Authentication (#1951), and the
   * wall answering means the site does. Since 2026-12-09 its wall is a redirect to vercel.com's sign-in, which the
   * probe follows to a 200. Staging web has no wall any more (#7464) and is judged as `answers`.
   */
  | "behind-wall"
  /**
   * Cloud Run's own word on a service, never a request to it (#7183): the service's latest revision is ready and
   * serving traffic. Read from Google's control plane with the console's identity, so it never wakes a service that
   * scales to zero.
   */
  | "serving";

export interface Target {
  /** What its rows are stored under. Kept when a target is renamed, so its days carry over. */
  key: string;
  /** The domain it stands for, which is its name on Health. */
  name: string;
  /** What is fetched: the domain's own address, or for `serving` the service in Cloud Run's admin API. */
  url: string;
  /** Checked every this many minutes. */
  every: number;
  rule: Rule;
}

/** The staging API's Cloud Run service (docs/ops/deployment/cloud-run.md), as Cloud Run's admin API names it. */
export const STAGING_API_SERVICE = "https://run.googleapis.com/v2/projects/cs-project-6vw9f5xp/locations/us-east4/services/frapp-api";

/**
 * Every domain Health shows, in its order. The staging API is never sent a request: it scales to zero, Cloud Run bills
 * the ~15 minutes after every request, and a regular check would keep it billed all day (docs/ops/deployment/cloud-run.md
 * § Why staging sleeps; Paul, 2026-12-07). Cloud Run is asked instead whether its latest revision is ready (`serving`),
 * which needs `roles/run.viewer` on that one service for the console's identity. The staging sites are on Vercel and
 * cost nothing to ask; they are checked every 15 minutes. Staging web's `/` redirects a signed-out member to `/sign-in`,
 * and the probe follows it, so its time is the page a member lands on, cold start and redirect included (#7464). Every
 * 15 minutes and no more often: a check every minute would keep its function warm and hide the cold starts members hit.
 */
export const TARGETS: readonly Target[] = [
  { key: "console", name: "console.frapp.live", url: "https://console.frapp.live/healthz", every: 1, rule: "answers" },
  { key: "api", name: "api.frapp.live", url: "https://api.frapp.live/health/ready", every: 1, rule: "ready" },
  { key: "web", name: "app.frapp.live", url: "https://app.frapp.live/", every: 1, rule: "answers" },
  { key: "landing", name: "frapp.live", url: "https://frapp.live/", every: 1, rule: "answers" },
  { key: "web-staging", name: "app.staging.frapp.live", url: "https://app.staging.frapp.live/", every: 15, rule: "answers" },
  { key: "landing-staging", name: "staging.frapp.live", url: "https://staging.frapp.live/", every: 15, rule: "behind-wall" },
  { key: "api-staging", name: "api-staging.frapp.live", url: STAGING_API_SERVICE, every: 5, rule: "serving" },
];

/**
 * The `[human]` issue that holds the grant Cloud Run needs for the `serving` read (the one `gcloud` command, and how to
 * see it worked). A row that needs access links to it.
 */
export const GRANT_ISSUE = 7380;

/** A `serving` answer Google refused: the console's identity has no grant on the service yet. Not counted as up or down. */
export const REFUSED = 403;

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
  if (rule !== "ready" && rule !== "serving") return true;
  try {
    const read = JSON.parse(body) as { status?: unknown; terminalCondition?: { state?: unknown }; latestReadyRevision?: unknown; latestCreatedRevision?: unknown };
    if (rule === "ready") return read.status === "ok";
    // Ready, and the revision serving is the newest made: a deploy that failed to become ready leaves the old one serving.
    return read.terminalCondition?.state === "CONDITION_SUCCEEDED" && typeof read.latestReadyRevision === "string" && read.latestReadyRevision === read.latestCreatedRevision;
  } catch {
    return false;
  }
}

interface ProbeOptions {
  fetchImpl?: typeof fetch;
  now?: () => Date;
  clock?: () => number;
  /** The console's own Google token, for a `serving` target; made from the metadata server when not given. */
  token?: () => Promise<string>;
}

/** One check of one target. Never throws: a timeout or a refused connection is a check that was down. */
export async function probe(target: Target, { fetchImpl = fetch, now = () => new Date(), clock = () => performance.now(), token = () => metadataToken(fetchImpl) }: ProbeOptions = {}): Promise<Check> {
  const at = now();
  const began = clock();
  const took = () => Math.max(0, Math.round(clock() - began));
  try {
    // Cloud Run is asked as the console itself; any other target is asked as a stranger would.
    const authorization: Record<string, string> = target.rule === "serving" ? { Authorization: `Bearer ${await token()}` } : {};
    const response = await fetchImpl(target.url, {
      // A site's redirect is followed, as a member's browser does (staging web's `/` to `/sign-in`), so the time is
      // the page they land on. Cloud Run's admin API never redirects, and the console's token goes only to googleapis.com.
      redirect: target.rule === "serving" ? "error" : "follow",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { "user-agent": "frapp-console-uptime", ...authorization },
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
export async function probePass(db: Db, options: ProbeOptions & { targets?: readonly Target[] } = {}): Promise<Check[]> {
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
export function pruneUptime(db: Db, now = new Date()): Promise<number> {
  return pruneBefore(db, "uptime_checks", new Date(now.getTime() - KEPT_DAYS * 86_400_000));
}

/** A domain's state: up, slow or one miss, down three in a row, nothing recent to say, or Google refused the console's read. */
export type ChipState = "up" | "warn" | "down" | "none" | "access";

/**
 * The state from the newest checks, newest first: grey with none, or none in
 * three of the target's intervals; "needs access" when the newest was a
 * `serving` read Google refused; red when the last three all missed; amber
 * when the newest was slow or any of the last three missed; green otherwise.
 */
export function chipState(newest: readonly (Pick<Check, "at" | "up" | "ms"> & { status?: number | null })[], every: number, now: Date, rule: Rule = "answers"): ChipState {
  const latest = newest[0];
  if (!latest || now.getTime() - latest.at.getTime() > 3 * every * 60_000 + 60_000) return "none";
  if (rule === "serving" && latest.status === REFUSED) return "access";
  // An older refused read says nothing of the service either (as in the day counts): only real answers count as misses.
  const last3 = (rule === "serving" ? newest.filter((one) => one.status !== REFUSED) : newest).slice(0, 3);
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
      "from console.uptime_checks where at >= $1 and not (status is not distinct from $3 and target = any($4::text[])) group by target, 3 " +
      "union all " +
      "select 'n', target, null, null, null, at, up, ms, status from (select *, row_number() over (partition by target order by at desc) as n from console.uptime_checks where at >= $2) as recent where n <= 3",
    // A `serving` read Google refused says nothing of the service, so it is no day's check, up or down. `is not distinct from`,
    // not `=`: a check that got no answer has no status, and `null = 403` would drop it too, hiding a real miss.
    [since, new Date(now.getTime() - 86_400_000), REFUSED, targets.filter((target) => target.rule === "serving").map((target) => target.key)],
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
    return { target, chip: chipState(recent, target.every, now, target.rule), latest: recent[0] ?? null, days: strip, share: checks ? ups / checks : null };
  });
}
