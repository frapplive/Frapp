/**
 * Health › Speed as the React page reads it (#7184, web/routes.ts
 * `SpeedData`): one bar per page or route with its median against a 300 ms
 * goal, and one line of the median over time. Every word is written here.
 *
 * - Console pages: the console's own loads, from the in-memory ring
 *   (timing.ts), so the line starts again when the console restarts.
 * - API and Web: the app's speed as the collector keeps it (speed.ts,
 *   migration 0030): the routes' 24-hour summaries for the bars, and the
 *   five-minute windows of the last 24 hours, weighted by calls, for the line.
 */

import { dayIn, ZONE } from "../day.js";
import type { Db } from "../db.js";
import { keyNotStored, type SpeedRead } from "../speed.js";
import type { LineAction } from "../../web/routes.js";
import type { Timings } from "../timing.js";
import { speedHref, SPEED_ENVS, SPEED_SOURCES, type SpeedBar, type SpeedData, type SpeedEnv, type SpeedSource } from "../../web/routes.js";
import { count, plural } from "./text.js";

/** The goal every bar is drawn against, and the median past which a bar is drawn in the bad colour. */
export const GOAL_MS = 300;
export const BAD_MS = 1_000;
/** The most bars a source draws: its slowest. */
export const BARS_MOST = 12;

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

const bar = (key: string, label: string, median: number, tip: string): SpeedBar => ({ key, label, ms: median, said: ms(median), bad: median > BAD_MS, tip });

/** The switches: every source, and for the app's sources, each environment. */
function switches(source: SpeedSource, env: SpeedEnv): Pick<SpeedData, "sources" | "envs" | "goalMs" | "goal"> {
  return {
    sources: SPEED_SOURCES.map((one) => ({ label: SOURCE_WORD[one], href: speedHref(one, env), on: one === source })),
    envs: source === "console" ? null : SPEED_ENVS.map((one) => ({ label: ENV_WORD[one], href: speedHref(source, one), on: one === env })),
    goalMs: GOAL_MS,
    goal: `Goal ${ms(GOAL_MS)}`,
  };
}


/** Speed for the console's own pages, from what timing.ts kept. */
export function consoleSpeed(read: ReturnType<Timings["read"]>): SpeedData {
  const stats = [
    ...(read.roundTrip !== null ? [{ label: "Database round trip", value: ms(read.roundTrip) }] : []),
    ...(read.loop ? [{ label: "Event loop delay", value: `${ms(read.loop.p99Ms)} at worst for 99%` }] : []),
  ];
  return {
    ...switches("console", "staging"),
    stats,
    bars: read.slowest.map((row) => bar(row.path, row.path, row.medianMs, `worst ${ms(row.worstMs)} · ${plural(row.queries, "read")} a load · ${plural(row.loads, "load")}`)),
    line: { title: "Median page time over the console's last 500 loads", points: pointsOf(read.series.map((point) => ({ at: new Date(point.at), ms: point.medianMs }))) },
    empty: read.slowest.length ? null : "No pages timed since the console last started.",
    emptyAction: null,
  };
}

/** True when the source's read in this environment did not happen because its key is not stored. */
const unstored = (reads: readonly SpeedRead[], source: Exclude<SpeedSource, "console">, env: SpeedEnv) => {
  const read = reads.find((one) => one.source === source && one.env === env);
  return Boolean(read && !read.ok && keyNotStored(read.reason));
};

/** Why an app source has nothing to draw, in the "Speed data" line's words (health-lines.ts `speedDataLine`). */
function whyEmpty(reads: readonly SpeedRead[], source: Exclude<SpeedSource, "console">, env: SpeedEnv): string {
  const read = reads.find((one) => one.source === source && one.env === env);
  if (!read) return "Not read yet.";
  if (!read.ok && keyNotStored(read.reason)) return `Not reading: ${read.reason ?? ""}.`;
  if (!read.ok) return `Failing: ${read.reason ?? ""}`;
  return "No requests in the last 24 hours.";
}

/**
 * Speed for the app's API or web in one environment: two queries, both on the collector's tables. `connect` is the
 * owner's press for a source whose key is not stored ("Connect Vercel", #7401); nothing for anyone else.
 */
export async function appSpeed(
  db: Db,
  source: Exclude<SpeedSource, "console">,
  env: SpeedEnv,
  reads: readonly SpeedRead[],
  now: Date,
  connect: (source: Exclude<SpeedSource, "console">) => readonly LineAction[] = () => [],
): Promise<SpeedData> {
  const [routes, windows] = await Promise.all([
    db.query<{ route: string; calls: number; p50_ms: number; p95_ms: number | null }>(
      "select route, calls, p50_ms, p95_ms from console.speed_summaries where source = $1 and env = $2 and range = '24h' and p50_ms is not null order by p50_ms desc, route limit $3",
      [source, env, BARS_MOST],
    ),
    db.query<{ at: Date | string; ms: number | string }>(
      "select at, sum(calls::float8 * p50_ms) / sum(calls) as ms from console.speed_windows where source = $1 and env = $2 and at >= $3 and p50_ms is not null and calls > 0 group by at order by at",
      [source, env, new Date(now.getTime() - 86_400_000)],
    ),
  ]);
  return {
    ...switches(source, env),
    stats: [],
    bars: routes.rows.map((row) =>
      bar(row.route, row.route, row.p50_ms, `${row.p95_ms === null ? "slowest 5% not known" : `slowest 5% ${ms(row.p95_ms)}`} · ${plural(row.calls, "call")} in 24 hours`),
    ),
    line: {
      title: `${SOURCE_WORD[source]} median in ${ENV_WORD[env]}, last 24 hours`,
      points: pointsOf(windows.rows.map((row) => ({ at: new Date(row.at), ms: Math.round(Number(row.ms)) }))),
    },
    empty: routes.rows.length ? null : whyEmpty(reads, source, env),
    emptyAction: routes.rows.length ? null : (unstored(reads, source, env) ? (connect(source)[0] ?? null) : null),
  };
}
