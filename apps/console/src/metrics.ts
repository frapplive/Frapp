/**
 * The Metrics page's numbers (#6949), from the console's own database only:
 * pull requests merged, issues opened and closed (console.github_items),
 * agent starts by account (console.agent_starts) and tool calls by account
 * (console.agent_calls), for a period of 7, 14 or 30 days and the period of
 * the same length before it, for the change.
 *
 * A day is a day in the owner's time zone (day.ts). Every read is bounded by
 * the start of the earlier period, so none grows with its table.
 *
 * Hours from a build start to its merged pull request are matched by issue:
 * a merged pull request whose "Fixes #N" names the start's issue and that was
 * opened after the start. A pull request that says only "Part of #N" is not
 * matched, so the page says how many were.
 */

import type { Db } from "./db.js";
import { dayIn, dayStart, ZONE } from "./day.js";
import type { DayValue, DayValues } from "./http/charts.js";

/** The periods the page offers, in days; the first time it opens, the middle one. */
export const PERIODS = [7, 14, 30] as const;
export type Period = (typeof PERIODS)[number];
export const PERIOD_DEFAULT: Period = 14;

/** The period asked for in the address, or the default for anything else. */
export const periodOf = (text: string | null): Period => PERIODS.find((days) => String(days) === text) ?? PERIOD_DEFAULT;

/** A count over the period, its days, and the same count over the period before. */
export interface Counted {
  days: DayValue[];
  total: number;
  before: number;
}

/** A count by account over the period, its days, and the same count over the period before. */
export interface CountedBy {
  days: DayValues[];
  total: number;
  before: number;
}

export interface Metrics {
  period: Period;
  merged: Counted;
  closed: Counted;
  opened: Counted;
  starts: CountedBy;
  calls: CountedBy;
  /** Median hours from a build start to its merged pull request, for pull requests merged in each period; null with none matched. */
  startToMerge: { hours: number | null; before: number | null; matched: number; byDay: DayValue[] };
}

/** The midnights `count` days begin at, oldest first, today last; each worked out from its own day, across a change of the clocks. */
export function dayStartsFor(now: Date, count: number): Date[] {
  const starts = [dayStart(now)];
  while (starts.length < count) starts.unshift(dayStart(new Date((starts[0] as Date).getTime() - 12 * 3_600_000)));
  return starts;
}

const asNumber = (value: string | number) => Number(value);

/** The median of some values, or null with none. */
export function median(values: readonly number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? (sorted[middle] as number) : ((sorted[middle - 1] as number) + (sorted[middle] as number)) / 2;
}

/** The day, as the tracker writes it, that an SQL timestamp falls on in the owner's time zone. */
const DAY_SQL = (column: string) => `to_char((${column} at time zone '${ZONE}')::date, 'YYYY-MM-DD')`;

/** Reads the page's numbers for `period` at `now`: four reads, each bounded by the earlier period's start. */
export async function readMetrics(db: Db, period: Period, now: Date): Promise<Metrics> {
  const bounds = dayStartsFor(now, period * 2);
  const since = bounds[0] as Date;
  const days = bounds.slice(period).map(dayIn);
  const current = new Set(days);
  const earlier = new Set(bounds.slice(0, period).map(dayIn));

  const [items, starts, calls, matched] = await Promise.all([
    db.query<{ day: string; kind: "merged" | "closed" | "opened"; n: string | number }>(
      `select day, kind, count(*) as n from (` +
        `select ${DAY_SQL("merged_at")} as day, 'merged' as kind from console.github_items where is_pull and merged_at >= $1 and merged_at <= $2 ` +
        `union all select ${DAY_SQL("closed_at")}, 'closed' from console.github_items where not is_pull and state = 'closed' and closed_at >= $1 and closed_at <= $2 ` +
        `union all select ${DAY_SQL("created_at")}, 'opened' from console.github_items where not is_pull and created_at >= $1 and created_at <= $2` +
        `) as x group by day, kind`,
      [since, now],
    ),
    db.query<{ day: string; label: string; n: string | number }>(
      `select ${DAY_SQL("created_at")} as day, account_label as label, count(*) as n from console.agent_starts ` +
        `where created_at >= $1 and created_at <= $2 and outcome <> 'failed' group by 1, 2`,
      [since, now],
    ),
    db.query<{ day: string; label: string; n: string | number }>(
      `select ${DAY_SQL("c.at")} as day, coalesce(k.label, c.label, 'No account') as label, count(*) as n from console.agent_calls c ` +
        `left join console.agent_connections k on k.id = c.connection_id ` +
        `where c.at >= $1 and c.at <= $2 and c.method = 'tools/call' group by 1, 2`,
      [since, now],
    ),
    // A build start and the first merged pull request that names its issue and was opened after it.
    db.query<{ started_at: Date | string; merged_at: Date | string }>(
      `select s.created_at as started_at, min(p.merged_at) as merged_at from console.agent_starts s ` +
        `join console.github_items p on p.is_pull and p.merged_at >= $1 and p.merged_at <= $2 and p.created_at >= s.created_at and p.closes @> jsonb_build_array(s.issue) ` +
        `where s.kind = 'build' and s.outcome <> 'failed' and s.issue is not null and s.created_at >= $1 group by s.id, s.created_at`,
      [since, now],
    ),
  ]);

  const counted = (kind: "merged" | "closed" | "opened"): Counted => {
    const byDay = new Map<string, number>();
    for (const row of items.rows) if (row.kind === kind) byDay.set(row.day, (byDay.get(row.day) ?? 0) + asNumber(row.n));
    const series = days.map((day) => ({ day, value: byDay.get(day) ?? 0 }));
    let before = 0;
    for (const [day, value] of byDay) if (earlier.has(day)) before += value;
    return { days: series, total: series.reduce((sum, row) => sum + row.value, 0), before };
  };

  const countedBy = (rows: readonly { day: string; label: string; n: string | number }[]): CountedBy => {
    const byDay = new Map<string, Record<string, number>>(days.map((day) => [day, {}]));
    let total = 0;
    let before = 0;
    for (const row of rows) {
      const value = asNumber(row.n);
      const values = byDay.get(row.day);
      if (values) {
        values[row.label] = (values[row.label] ?? 0) + value;
        total += value;
      } else if (earlier.has(row.day)) {
        before += value;
      }
    }
    return { days: days.map((day) => ({ day, values: byDay.get(day) ?? {} })), total, before };
  };

  const hoursNow: number[] = [];
  const hoursBefore: number[] = [];
  const hoursByDay = new Map<string, number[]>();
  for (const row of matched.rows) {
    const merged = new Date(row.merged_at);
    const hours = (merged.getTime() - new Date(row.started_at).getTime()) / 3_600_000;
    const day = dayIn(merged);
    if (current.has(day)) {
      hoursNow.push(hours);
      hoursByDay.set(day, [...(hoursByDay.get(day) ?? []), hours]);
    } else if (earlier.has(day)) {
      hoursBefore.push(hours);
    }
  }

  return {
    period,
    merged: counted("merged"),
    closed: counted("closed"),
    opened: counted("opened"),
    starts: countedBy(starts.rows),
    calls: countedBy(calls.rows),
    startToMerge: {
      hours: median(hoursNow),
      before: median(hoursBefore),
      matched: hoursNow.length,
      byDay: days.map((day) => ({ day, value: median(hoursByDay.get(day) ?? []) ?? 0 })),
    },
  };
}
