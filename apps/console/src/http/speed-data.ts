/**
 * Health › Speed as the React page reads it (#7184, web/routes.ts
 * `SpeedData`): one bar per page or route with its median against a 300 ms
 * goal, and one line of the median over time. Every word is written here.
 *
 * - Console pages: the console's own loads, from the in-memory ring
 *   (timing.ts), so the line starts again when the console restarts.
 * - API and Web: first what members wait for (#7464): page load and screen
 *   change on the web and the phone, from Sentry, each bar its median with its
 *   slowest 5% behind it. Then the routes' 24-hour summaries, median and
 *   slowest 5% (speed.ts, migrations 0030 and 0041), and a line of the
 *   median over the last 24 hours, the calls-weighted median of the
 *   five-minute windows' medians, in the smallest bucket at which most buckets hold enough calls to
 *   mean anything (`lineOf`).
 */

import { dayIn, ZONE } from "../day.js";
import type { Db } from "../db.js";
import { MEMBER_WAIT_WORD, SPEED_MEANS, SPEED_WORD } from "../facts.js";
import { keyMissing, keyNotStored, MEMBER_PROJECTS, MEMBER_SOURCES, type MemberSource, type SpeedRead } from "../speed.js";
import type { LineAction } from "../../web/routes.js";
import type { Timings } from "../timing.js";
import type { OpenRow } from "../opens.js";
import { speedHref, SPEED_ENVS, SPEED_RANGES, SPEED_SOURCES, type ApiLoadView, type ApiRecordView, type LoadChart, type SpeedBar, type SpeedBars, type SpeedData, type SpeedEnv, type SpeedRange, type SpeedSource } from "../../web/routes.js";
import { rangeStart, readApiRecord, type ApiRecord } from "../api-speed.js";
import { CLOUD_RUN_SETUP_ISSUE, DAY_STEP_MINUTES, PRODUCTION_DB_SETUP_ISSUE, readApiLoad, type ApiLoad, type LoadHour, type LoadSource } from "../api-load.js";
import { SETUP_ISSUE as STAGING_DB_SETUP_ISSUE } from "../staging-read.js";
import { SENTRY_ORG } from "../sentry.js";
import { count, plural } from "./text.js";

/** The goal every bar is drawn against, and the median past which a bar is drawn in the bad colour. */
export const GOAL_MS = 300;
export const BAD_MS = 1_000;
/** The most bars a source draws: its slowest. */
export const BARS_MOST = 12;
/**
 * The line's floor: a window or bucket with fewer calls is not drawn. With one or two calls a window, one cold start
 * (838 ms on staging's `/`) was the whole point and the line swung 0 to 800 ms; at 10, one call is a tenth of a point.
 */
export const LINE_FLOOR = 10;
/**
 * The line's buckets, smallest first: the first at which at least half the last 24 hours' buckets reach the floor is
 * drawn, so production keeps five-minute points and thin staging traffic is summed into hours.
 */
export const LINE_BUCKETS = [
  { minutes: 5, every: "every 5 minutes", unit: "5-minute windows" },
  { minutes: 15, every: "every 15 minutes", unit: "15-minute spans" },
  { minutes: 60, every: "hourly", unit: "hours" },
  { minutes: 180, every: "every 3 hours", unit: "3-hour spans" },
] as const;
/** A kind of member wait with fewer than this many timed in 24 hours is shown over 7 days instead (staging). */
export const MEMBERS_FLOOR = 20;

const SOURCE_WORD: Record<SpeedSource, string> = { console: "Console pages", api: "API", web: "Web" };
const ENV_WORD: Record<SpeedEnv, string> = { staging: "Staging", production: "Production" };

const ms = (value: number) => `${count(value < 10 ? Math.round(value * 10) / 10 : Math.round(value))} ms`;
const TIME = new Intl.DateTimeFormat("en-US", { timeZone: ZONE, hour: "numeric", minute: "2-digit" });
const DAY_TIME = new Intl.DateTimeFormat("en-US", { timeZone: ZONE, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** Each window's words along the line: its time, with its day once the line runs over more than one (the owner's). */
export function windowLabels(ats: readonly Date[]): string[] {
  const days = new Set(ats.map((at) => dayIn(at)));
  return ats.map((at) => (days.size > 1 ? DAY_TIME : TIME).format(at));
}

const pointsOf = (points: readonly { at: Date; ms: number }[]) => {
  const labels = windowLabels(points.map((point) => point.at));
  return points.map((point, index) => ({ label: labels[index] as string, ms: point.ms }));
};

/** A wait in the unit that reads best: "820 ms", or "3.8 s" from a second up. */
export const time = (value: number) => (value < 1_000 ? ms(value) : `${(Math.round(value / 100) / 10).toFixed(1)} s`);

const bar = (key: string, label: string, median: number, tip: string): SpeedBar => ({ key, label, ms: median, said: ms(median), bad: median > BAD_MS, tip, slowMs: null });

/** A bar with its slowest 5% behind it: both numbers at its end ("3.8 s · 7.4 s"). */
const twoBar = (key: string, label: string, median: number, slowest: number | null, tip: string): SpeedBar => ({
  key,
  label,
  ms: median,
  said: slowest === null ? time(median) : `${time(median)} · ${time(slowest)}`,
  bad: median > BAD_MS,
  tip,
  slowMs: slowest,
});

const LEGEND: readonly [string, string] = [SPEED_WORD.median, SPEED_WORD.slowest];

/** The switches: every source, and for the app's sources, each environment, each keeping the span read (the API's alone has one). */
function switches(source: SpeedSource, env: SpeedEnv, range: SpeedRange = "24h"): Pick<SpeedData, "sources" | "envs" | "goalMs" | "goal"> {
  return {
    sources: SPEED_SOURCES.map((one) => ({ label: SOURCE_WORD[one], href: speedHref(one, env, range), on: one === source })),
    envs: source === "console" ? null : SPEED_ENVS.map((one) => ({ label: ENV_WORD[one], href: speedHref(source, one, range), on: one === env })),
    goalMs: GOAL_MS,
    goal: `Goal ${ms(GOAL_MS)}`,
  };
}


const OPEN_WORD: Record<OpenRow["kind"], string> = { load: "full load", first: "first open", repeat: "repeat open" };
const kb = (bytes: number) => `${count(Math.round(bytes / 102.4) / 10)} KB`;

/** The opens' bars (#7665): each page and kind of open, its median click to content with its slowest 5% behind it. */
export function opensBars(rows: readonly OpenRow[]): SpeedBars & { empty: string | null } {
  return {
    title: "Click to content in the browser, slowest first",
    note: "From the click, or the start of a full load, to the page's content drawn, as people's browsers measured it since the console last started. A repeat open is one whose read the browser already kept.",
    legend: LEGEND,
    bars: rows.slice(0, BARS_MOST * 2).map((row) => twoBar(`${row.route}/${row.kind}`, `${row.path} · ${OPEN_WORD[row.kind]}`, row.medianMs, row.p95Ms, `${plural(row.opens, "open")} · ${plural(row.reads, "read")} · ${kb(row.bytes)}`)),
    empty: rows.length ? null : "No opens measured since the console last started.",
  };
}

/** Speed for the console's own pages, from what timing.ts kept and what browsers measured (opens.ts). */
export function consoleSpeed(read: ReturnType<Timings["read"]>, opens: readonly OpenRow[] = []): SpeedData {
  const stats = [
    ...(read.roundTrip !== null ? [{ label: "Database round trip", value: ms(read.roundTrip) }] : []),
    ...(read.loop ? [{ label: "Event loop delay", value: `${ms(read.loop.p99Ms)} at worst for 99%` }] : []),
    // A query that queued for one of the pool's connections (#7665): time the database was not the one taking.
    ...(read.pool ? [{ label: "Wait for a database connection", value: `${ms(read.pool.medianMs)} median · ${ms(read.pool.p95Ms)} slowest 5%` }] : []),
  ];
  return {
    ...switches("console", "staging"),
    stats,
    members: null,
    routes: {
      title: "Median time, slowest first",
      note: null,
      legend: null,
      bars: read.slowest.map((row) => bar(row.path, row.path, row.medianMs, `worst ${ms(row.worstMs)} · ${plural(row.queries, "read")} a load · ${plural(row.loads, "load")}`)),
    },
    line: { title: "Median page time over the console's last 500 loads", points: pointsOf(read.series.map((point) => ({ at: new Date(point.at), ms: point.medianMs }))), note: null },
    empty: read.slowest.length ? null : "No pages timed since the console last started.",
    emptyAction: null,
    opens: opensBars(opens),
    recorded: null,
    load: null,
  };
}

/** Why an app source has nothing to draw, in the "Speed data" line's words (health-lines.ts `speedDataLine`). */
function whyEmpty(read: SpeedRead | undefined, none = "No requests in the last 24 hours."): string {
  if (!read) return "Not read yet.";
  if (!read.ok && keyNotStored(read.reason)) return `Not reading: ${read.reason ?? ""}.`;
  if (!read.ok) return `Failing: ${read.reason ?? ""}`;
  return none;
}

/** The most routes the time split draws: the ten that took the most of the API's time. */
export const SPLIT_MOST = 10;
/** A version is flagged when at least this share of its calls, and this many, came from hidden tabs. */
export const HIDDEN_FLAG_SHARE = 0.5;
export const HIDDEN_FLAG_LEAST = 30;
const RANGE_WORD: Record<SpeedRange, string> = { "24h": "Last 24 hours", "7d": "Last 7 days" };
const RANGE_SPAN: Record<SpeedRange, string> = { "24h": "last 24 hours", "7d": "last 7 days" };
const APP_WORD: Record<string, string> = { web: "Web", desktop: "Desktop", mobile: "Phone", other: "Other", "(other)": "Everything else" };
const SPLIT_LEGEND = ["Waiting", "Checks", "Database", "Our code"] as const;
const percent = (part: number, whole: number) => {
  if (!whole) return "0%";
  const value = (100 * part) / whole;
  return value > 0 && value < 1 ? "<1%" : `${count(Math.round(value))}%`;
};
const perCall = (value: number) => (value < 10 ? (Math.round(value * 10) / 10).toFixed(1) : count(Math.round(value)));
const callsOf = (calls: readonly number[]) => calls.reduce((sum, one) => sum + one, 0);

/** A route's sample requests in Sentry's trace explorer, for the same environment and span. Not for the routes the recorder could not name. */
export function sentryTracesHref(route: string, env: SpeedEnv, range: SpeedRange): string | null {
  if (route.endsWith("(unmatched)") || route === "(other)") return null;
  const query = new URLSearchParams({ query: `transaction:"${route}"`, environment: env, statsPeriod: range === "7d" ? "7d" : "24h" });
  return `https://${SENTRY_ORG}.sentry.io/explore/traces/?${query}`;
}

/**
 * The API's own record as Speed › API draws it (#7512): the totals, where each of the busiest routes' time went, the
 * routes by their share of the API's time, and who called. Every word is written here.
 */
export function recordedView(record: ApiRecord, env: SpeedEnv, range: SpeedRange, now: Date): ApiRecordView {
  const span = RANGE_SPAN[range];
  const all = record.all;
  const last = record.lastAt ? (dayIn(record.lastAt) === dayIn(now) ? TIME : DAY_TIME).format(record.lastAt) : "Never";
  const stats = [
    { label: "Requests", value: count(all.calls) },
    { label: "Failed (5xx)", value: `${count(all.failed)} · ${percent(all.failed, all.calls)}` },
    { label: "Cold starts", value: count(record.starts) },
    { label: "Last report", value: last },
  ];
  const bars = record.routes.slice(0, SPLIT_MOST).map((row) => {
    const calls = Math.max(1, callsOf(row.calls));
    const parts = [row.waitMs, row.checksMs, row.dbMs, row.codeMs].map((part) => part / calls);
    const whole = parts.reduce((sum, part) => sum + part, 0);
    const dbCalls = (row.dbCalls + row.authCalls + row.storageCalls + row.otherCalls) / calls;
    return {
      key: row.route,
      label: row.route,
      ms: whole,
      said: `${time(whole)} · ${perCall(dbCalls)} DB`,
      // The parts carry their own colours, so a slow split bar is told by its length and the table's slowest 5%.
      bad: false,
      tip: `${SPLIT_LEGEND.map((word, index) => `${word} ${time(parts[index] as number)}`).join(" · ")} · ${perCall(dbCalls)} database calls · ${plural(callsOf(row.calls), "call")}`,
      slowMs: null,
      parts,
    };
  });
  const rows = record.routes.map((row) => {
    const calls = callsOf(row.calls);
    const held = row.heldHits + row.heldMisses;
    return {
      key: row.route,
      route: row.route,
      href: sentryTracesHref(row.route, env, range),
      cells: [
        count(calls),
        percent(row.totalMs, all.ms),
        `${time(row.medianMs)} · ${time(row.slowMs)}`,
        perCall((row.dbCalls + row.authCalls + row.storageCalls + row.otherCalls) / Math.max(1, calls)),
        held ? percent(row.heldHits, held) : "None",
        row.hidden ? percent(row.hidden, calls) : "None",
        row.calls[3] ? count(row.calls[3]) : "None",
      ],
      hot: row.slowMs > BAD_MS,
    };
  });
  const callerRows = record.callers.map((row) => {
    const flagged = row.hidden >= HIDDEN_FLAG_LEAST && row.hidden >= HIDDEN_FLAG_SHARE * row.calls;
    return {
      key: `${row.app}\n${row.version}`,
      cells: [APP_WORD[row.app] ?? row.app, row.version || "Unknown", count(row.calls), percent(row.calls, all.calls), row.hidden ? percent(row.hidden, row.calls) : "None"],
      flag: flagged ? "Polls while hidden" : null,
    };
  });
  return {
    title: `Every request, counted by the API, ${span}`,
    note: SPEED_MEANS.recorded,
    ranges: SPEED_RANGES.map((one) => ({ label: RANGE_WORD[one], href: speedHref("api", env, one), on: one === range })),
    stats,
    empty: record.lastAt
      ? all.calls
        ? null
        : `No requests in the ${span}. The API sends nothing while it has nothing to count.`
      : "The API has not sent its own count yet. It sends one each minute from the first deploy that carries the recorder.",
    split: { title: "Where a request's time went, the 10 routes that took the most", note: SPEED_MEANS.split, legend: SPLIT_LEGEND, bars },
    routes: {
      title: `Routes by share of the API's time, ${span}`,
      note: SPEED_MEANS.routeTable,
      columns: ["Route", "Calls", "Share", `${SPEED_WORD.median} · ${SPEED_WORD.slowest}`, "DB calls each", "Checks kept", "Hidden tabs", "Failed"],
      rows,
    },
    callers: {
      title: `Who is calling, ${span}`,
      note: SPEED_MEANS.callers,
      columns: ["App", "Version", "Calls", "Share", "Hidden tabs"],
      rows: callerRows,
    },
  };
}

/** A slow hour's slowest 5% is at least this many times the quiet hours' median (#7513); first guesses, for the owner to tune. */
export const BUSY_FACTOR = 2;
/** CPU at or past this share counts as near 100%. */
export const CPU_NEAR_FULL = 0.85;
/** Hours with requests, CPU and speed all read before the verdict says anything. */
export const VERDICT_LEAST_HOURS = 6;

const middle = (values: readonly number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const half = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? (sorted[half] as number) : ((sorted[half - 1] as number) + (sorted[half] as number)) / 2;
};
const share = (value: number) => `${count(Math.round(value * 100))}%`;

/**
 * Whether busy-hour slowness matches CPU near 100%, in one plain sentence (#7513). The quiet hours are the ones with no
 * more requests than the middle hour; a slow hour is one whose slowest 5% is `BUSY_FACTOR` times the quiet hours'
 * middle or more; and the verdict reads the highest CPU of the slow hours against `CPU_NEAR_FULL`. With fewer than
 * `VERDICT_LEAST_HOURS` hours read it says so rather than guess.
 */
export function loadVerdict(hours: readonly LoadHour[]): string {
  const read = hours.filter((hour) => hour.requests > 0 && hour.latencyP95Ms !== null && hour.cpuPeak !== null);
  if (read.length < VERDICT_LEAST_HOURS) {
    return `Too little to say yet: ${plural(read.length, "hour")} with requests, CPU and speed all read, and the verdict needs ${VERDICT_LEAST_HOURS}.`;
  }
  const busiest = middle(read.map((hour) => hour.requests));
  const quiet = middle(read.filter((hour) => hour.requests <= busiest).map((hour) => hour.latencyP95Ms as number));
  const slow = read.filter((hour) => (hour.latencyP95Ms as number) >= BUSY_FACTOR * quiet);
  if (!slow.length) return `No slow hours: no hour's slowest 5% reached ${BUSY_FACTOR} times the quiet hours' ${time(quiet)}, so there is no busy-hour slowness to explain.`;
  const peak = Math.max(...slow.map((hour) => hour.cpuPeak as number));
  const busy = slow.filter((hour) => hour.requests > busiest).length;
  const which = `${plural(slow.length, "slow hour")} (slowest 5% at least ${time(BUSY_FACTOR * quiet)}; ${count(busy)} of them busier than the middle hour)`;
  return peak >= CPU_NEAR_FULL
    ? `Busy-hour slowness matches CPU near 100%: in the ${which}, the API's CPU reached ${share(peak)}.`
    : `Busy-hour slowness does not match CPU near 100%: in the ${which}, CPU peaked at ${share(peak)}.`;
}

const SOURCE_NAME: Record<LoadSource, string> = { "cloud-run": "Cloud Run", database: "The database", members: "Members active" };
const ISSUE = (number: number): LineAction => ({ label: "Set up", href: `https://github.com/frapplive/Frapp/issues/${number}`, outside: true });

/** What each source not reading says, with the owner's step: never read, refused, or failing. */
function loadNeeds(load: ApiLoad, env: SpeedEnv, posthogConnect: readonly LineAction[]): ApiLoadView["needs"] {
  const step: Record<LoadSource, LineAction | null> = {
    "cloud-run": ISSUE(CLOUD_RUN_SETUP_ISSUE),
    database: ISSUE(env === "production" ? PRODUCTION_DB_SETUP_ISSUE : STAGING_DB_SETUP_ISSUE),
    members: posthogConnect[0] ?? null,
  };
  return (["cloud-run", "database", "members"] as const).flatMap((source) => {
    const read = load.reads.find((one) => one.source === source);
    if (read?.ok) return [];
    if (!read) return [{ key: source, words: `${SOURCE_NAME[source]}: not read yet.`, action: null }];
    if (read.refused) return [{ key: source, words: `${SOURCE_NAME[source]}: Needs access. ${read.reason ?? ""}`.trim(), action: step[source] }];
    return [{ key: source, words: `${SOURCE_NAME[source]}: the last read failed. ${read.reason ?? ""}`.trim(), action: null }];
  });
}

/** Load beside speed as Speed › API draws it (#7513). Every word is written here. */
export function loadView(load: ApiLoad, env: SpeedEnv, range: SpeedRange, posthogConnect: readonly LineAction[] = []): ApiLoadView {
  const span = RANGE_SPAN[range];
  const stepMinutes = range === "24h" ? DAY_STEP_MINUTES : 60;
  const labels = windowLabels(load.steps.map((step) => step.at));
  const perMinute = (requests: number) => Math.round((10 * requests) / stepMinutes) / 10;
  const chart = (key: string, title: string, kind: LoadChart["kind"], series: string, suffix: string, value: (step: ApiLoad["steps"][number]) => number): LoadChart => ({
    key,
    title,
    kind,
    series,
    suffix,
    points: load.steps.map((step, index) => ({
      label: labels[index] as string,
      value: value(step),
      said: [
        `${plural(step.requests, "request")}${step.failed ? `, ${count(step.failed)} failed` : ""}`,
        ...(step.coldStarts ? [plural(step.coldStarts, "cold start")] : []),
        // A day's steps are ten minutes of an hour whose members were counted; a week's are the hour itself.
        ...(step.activeMembers
          ? [range === "24h" ? `${plural(step.activeMembers, "member")} active that hour` : `${plural(step.activeMembers, "member")} active, ${perCall(step.requests / step.activeMembers)} requests each`]
          : []),
      ],
    })),
  });
  const charts = load.steps.length
    ? [
        chart("requests", `Requests a minute, ${range === "24h" ? "every 10 minutes" : "hourly"}`, "bar", "Requests a minute", "", (step) => perMinute(step.requests)),
        chart("cpu", "API CPU, slowest 5% of instances", "line", "CPU", "%", (step) => Math.round((step.cpuP95 ?? 0) * 100)),
        chart("latency", `${SPEED_WORD.slowest}, at Cloud Run's front door`, "line", `${SPEED_WORD.slowest} ms`, " ms", (step) => Math.round(step.latencyP95Ms ?? 0)),
        chart("instances", "Instances", "line", "Instances", "", (step) => step.instances ?? 0),
      ]
    : [];
  const members = load.hours.filter((hour) => hour.activeMembers);
  const memberHours = members.reduce((sum, hour) => sum + (hour.activeMembers as number), 0);
  const cpus = load.steps.flatMap((step) => (step.cpuP95 === null ? [] : [step.cpuP95]));
  const instances = load.steps.flatMap((step) => (step.instances === null ? [] : [step.instances]));
  const stats = [
    { label: "Requests", value: count(load.steps.reduce((sum, step) => sum + step.requests, 0)) },
    { label: "Highest CPU", value: cpus.length ? share(Math.max(...cpus)) : "Not read" },
    { label: "Most instances", value: instances.length ? count(Math.max(...instances)) : "Not read" },
    { label: "Cold starts", value: count(load.steps.reduce((sum, step) => sum + step.coldStarts, 0)) },
    {
      label: "Requests per active member",
      value: memberHours ? `${perCall(members.reduce((sum, hour) => sum + hour.requests, 0) / memberHours)} an hour` : "Not read",
    },
  ];
  const total = load.dbTotal;
  const rows = load.queries.map((one) => ({
    key: `${one.queryid}
${one.role}`,
    query: one.query,
    cells: [one.role, count(one.calls), time(one.ms), time(one.calls ? one.ms / one.calls : 0), total?.ms ? percent(one.ms, total.ms) : "Not read"],
  }));
  return {
    title: `Load beside speed, ${span}`,
    note: SPEED_MEANS.load,
    needs: loadNeeds(load, env, posthogConnect),
    verdict: loadVerdict(load.hours),
    verdictNote: SPEED_MEANS.verdict,
    stats,
    empty: load.steps.length ? null : `No Cloud Run figures for the ${span} yet.`,
    charts,
    database: {
      title: `Database time by statement, ${span}`,
      note: SPEED_MEANS.database,
      empty: rows.length ? null : total ? `No statement's time was told apart in the ${span}: it takes two hourly reads.` : `No hourly read of the database in the ${span} yet.`,
      realtime: total?.ms ? `Realtime polling: ${percent(total.realtimeMs, total.ms)} of the database's time (${time(total.realtimeMs)} of ${time(total.ms)}).` : null,
      columns: ["Statement", "Run by", "Calls", "Time", "Each", "Share"],
      rows,
    },
  };
}

/** One stored window: its start, its calls, and its calls-weighted median. */
export interface LineWindow {
  at: Date;
  calls: number;
  ms: number;
}

/**
 * The calls-weighted median of windows' medians: the window median at which half the calls are counted. With one call a
 * window it is the median of the calls, so one slow call moves the point no further than the next one up, where a
 * weighted mean (11 calls at 100 ms and one at 5 s: 508 ms) would still spike.
 */
export function weightedMedian(windows: readonly { calls: number; ms: number }[]): number {
  const sorted = [...windows].sort((a, b) => a.ms - b.ms);
  const half = sorted.reduce((sum, one) => sum + one.calls, 0) / 2;
  let counted = 0;
  for (const one of sorted) {
    counted += one.calls;
    if (counted >= half) return Math.round(one.ms);
  }
  return Math.round(sorted.at(-1)?.ms ?? 0);
}

/**
 * The line: the five-minute windows gathered into the smallest of `LINE_BUCKETS` at which at least half the buckets of
 * the last 24 hours reach `LINE_FLOOR` calls (else the largest), each point the calls-weighted median of its windows'
 * medians (`weightedMedian`). Buckets under the floor are left out, not drawn as zero.
 */
export function lineOf(windows: readonly LineWindow[], now: Date): { bucket: (typeof LINE_BUCKETS)[number]; points: { at: Date; ms: number }[] } {
  const since = now.getTime() - 86_400_000;
  const shown = windows.filter((one) => one.at.getTime() >= since && one.calls > 0);
  let chosen: { bucket: (typeof LINE_BUCKETS)[number]; points: { at: Date; ms: number }[] } | null = null;
  for (const bucket of LINE_BUCKETS) {
    const size = bucket.minutes * 60_000;
    const groups = new Map<number, LineWindow[]>();
    for (const one of shown) {
      const at = Math.floor(one.at.getTime() / size) * size;
      groups.set(at, [...(groups.get(at) ?? []), one]);
    }
    const points = [...groups]
      .filter(([, group]) => group.reduce((sum, one) => sum + one.calls, 0) >= LINE_FLOOR)
      .sort(([a], [b]) => a - b)
      .map(([at, group]) => ({ at: new Date(at), ms: weightedMedian(group) }));
    chosen = { bucket, points };
    if (points.length * 2 >= 1_440 / bucket.minutes) break;
  }
  return chosen as NonNullable<typeof chosen>;
}

type MemberRow = { source: MemberSource; range: "24h" | "7d"; route: string; calls: number; p50_ms: number; p95_ms: number | null };

/** What members wait for: each kind's 24-hour figures, or its 7-day ones when a day holds fewer than `MEMBERS_FLOOR`. */
export function memberBars(rows: readonly MemberRow[]): SpeedBar[] {
  // Every op read is drawn, in the order read; one the glossary has no words for yet is named by its op, never dropped.
  return MEMBER_SOURCES.flatMap((source) => MEMBER_PROJECTS[source].ops.map((op) => [source, op] as const)).flatMap(([source, op]) => {
    const key = `${source}/${op}`;
    const word = MEMBER_WAIT_WORD[key] ?? op;
    const mine = (range: "24h" | "7d") => rows.find((row) => row.source === source && row.route === op && row.range === range);
    const day = mine("24h");
    const week = mine("7d");
    const picked = day && day.calls >= MEMBERS_FLOOR ? day : (week ?? day);
    if (!picked) return [];
    const weekly = picked.range === "7d";
    return [twoBar(key, weekly ? `${word} (7 days)` : word, picked.p50_ms, picked.p95_ms, `${count(picked.calls)} timed in ${weekly ? "7 days" : "24 hours"}`)];
  });
}

/**
 * Speed for the app's API or web in one environment: two queries, both on the collector's tables. `connect` is the
 * owner's press for a source whose key is missing ("Connect Vercel", #7401); nothing for anyone else. A source that
 * read before its key went missing still has its last 24-hour figures, so it says it is not reading above them.
 */
export async function appSpeed(
  db: Db,
  source: Exclude<SpeedSource, "console">,
  env: SpeedEnv,
  reads: readonly SpeedRead[],
  now: Date,
  connect: (source: Exclude<SpeedSource, "console">) => readonly LineAction[] = () => [],
  range: SpeedRange = "24h",
  posthogConnect: readonly LineAction[] = [],
): Promise<SpeedData> {
  // Two queries (Speed's budget, timing.spec.ts): the routes' 24-hour summaries with the members' figures, and the windows;
  // and for the API a third, its own record (#7512), in one query, and a fourth, its load (#7513), in one more.
  const [summaries, windows, record, load] = await Promise.all([
    db.query<MemberRow & { kind: "r" | "m"; cold: number | null }>(
      "(select 'r' as kind, source, range, route, calls, p50_ms, p95_ms, cold from console.speed_summaries where source = $1 and env = $2 and range = '24h' and p50_ms is not null order by p50_ms desc, route limit $3) " +
        "union all " +
        "(select 'm', source, range, route, calls, p50_ms, p95_ms, cold from console.speed_summaries where source = any($4::text[]) and env = $2 and range in ('24h', '7d') and p50_ms is not null)",
      [source, env, BARS_MOST, MEMBER_SOURCES],
    ),
    db.query<{ at: Date | string; calls: number | string; ms: number | string }>(
      "select at, sum(calls) as calls, sum(calls::float8 * p50_ms) / sum(calls) as ms from console.speed_windows where source = $1 and env = $2 and at >= $3 and p50_ms is not null and calls > 0 group by at order by at",
      [source, env, new Date(now.getTime() - 86_400_000)],
    ),
    source === "api" ? readApiRecord(db, env, range, now) : null,
    source === "api" ? readApiLoad(db, env, range, rangeStart(range, now)) : null,
  ]);
  // A union keeps no order, so the slowest-first order is put back here.
  const routes = { rows: summaries.rows.filter((row) => row.kind === "r").sort((a, b) => b.p50_ms - a.p50_ms || a.route.localeCompare(b.route)) };
  const members = { rows: summaries.rows.filter((row) => row.kind === "m") };
  const read = reads.find((one) => one.source === source && one.env === env);
  const missing = Boolean(read && !read.ok && keyMissing(read.reason));
  const memberRead = reads.find((one) => one.source === "members" && one.env === env);
  const waits = memberBars(members.rows);
  const line = lineOf(
    windows.rows.map((row) => ({ at: new Date(row.at), calls: Number(row.calls), ms: Number(row.ms) })),
    now,
  );
  const serverWord = source === "web" ? "server first byte" : "server time";
  const routesBars: SpeedBars = {
    title: `${source === "web" ? "Server first byte" : "Server time"} by route, last 24 hours`,
    note: source === "web" ? SPEED_MEANS.firstByte : SPEED_MEANS.serverTime,
    legend: LEGEND,
    bars: routes.rows.map((row) => {
      const cold = row.cold !== null && row.calls > 0 ? ` · ${Math.round((100 * Math.min(row.cold, row.calls)) / row.calls)}% cold starts` : "";
      return twoBar(row.route, row.route, row.p50_ms, row.p95_ms, `${plural(row.calls, "call")} in 24 hours${cold}`);
    }),
  };
  return {
    ...switches(source, env, range),
    stats: [],
    members: {
      title: `What members wait for in ${ENV_WORD[env]}, last 24 hours`,
      note: `${SPEED_MEANS.members} ${SPEED_MEANS.median} ${SPEED_MEANS.slowest}`,
      legend: LEGEND,
      bars: waits,
      // Over figures already read, a failing read says so: they are the last ones read, not the last 24 hours'.
      empty: waits.length
        ? memberRead && !memberRead.ok
          ? `${whyEmpty(memberRead).replace(/(?<!\.)$/, ".")} These are the last figures read.`
          : null
        : whyEmpty(memberRead, "Nothing timed in members' browsers or phones in the last 7 days."),
    },
    routes: routesBars,
    line: {
      title: `${SOURCE_WORD[source]} ${serverWord} median, ${line.bucket.every}, ${line.bucket.unit} with ${LINE_FLOOR}+ calls, ${ENV_WORD[env]}, last 24 hours`,
      points: pointsOf(line.points),
      note:
        line.points.length > 1
          ? line.bucket.minutes > 5
            ? `Each point is the middle of its five-minute medians, weighed by their calls: close to the ${line.bucket.every === "hourly" ? "hour's" : "span's"} median, and exact when each window holds one call.`
            : null
          : routes.rows.length
            ? `No line: fewer than two ${line.bucket.unit} in the last 24 hours had ${LINE_FLOOR} calls or more.`
            : null,
    },
    empty: routes.rows.length ? (missing ? `${whyEmpty(read)} These are the last figures read.` : null) : whyEmpty(read),
    emptyAction: missing ? (connect(source)[0] ?? null) : null,
    opens: null,
    recorded: record ? recordedView(record, env, range, now) : null,
    load: load ? loadView(load, env, range, posthogConnect) : null,
  };
}
