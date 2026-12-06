/**
 * The Metrics page's numbers (#6949), from the console's own database only:
 * pull requests merged, issues opened and closed (console.github_items),
 * agent starts by account (console.agent_starts) and tool calls by account
 * (console.agent_calls), for a period of 7, 14 or 30 days and the period of
 * the same length before it, for the change.
 *
 * A day is a day in the owner's time zone (day.ts). Every read is bounded by
 * the start of the earlier period on an indexed column (github_items by
 * `updated_at`, which is never earlier than an item's opening, closing or
 * merge), so none grows with its table.
 *
 * Hours from a build start to its merged pull request are matched by issue,
 * one per pull request: a merged pull request that closes the start's issue
 * ("Fixes", "Closes", "Resolves #N"), and the latest build start on that issue
 * before it was opened, so a retried build counts once and from its own start.
 * A pull request that says only "Part of #N" is not matched, so the page says
 * how many were. Tool calls count under the account of their connection, as
 * the Agents page counts them (usage.ts).
 */

import type { Db } from "./db.js";
import { dayIn, dayStartsFor, ZONE } from "./day.js";
import type { DayValue, DayValues } from "./http/charts.js";
import { median } from "./timing.js";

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
  startToMerge: { hours: number | null; before: number | null; matched: number };
}

const asNumber = (value: string | number) => Number(value);

/** The median of some values, or null with none. */
const middleOf = (values: readonly number[]): number | null => (values.length ? median(values) : null);

/** How far before the earlier period a build start may lie and still be matched to a pull request merged in it. */
export const BUILD_LOOKBACK_DAYS = 30;

/** The day, as the tracker writes it, that an SQL timestamp falls on in the owner's time zone. */
const DAY_SQL = (column: string) => `to_char((${column} at time zone '${ZONE}')::date, 'YYYY-MM-DD')`;

/** Reads the page's numbers for `period` at `now`: four reads, each bounded by a date. */
export async function readMetrics(db: Db, period: Period, now: Date): Promise<Metrics> {
  const bounds = dayStartsFor(now, period * 2);
  const since = bounds[0] as Date;
  const lookback = new Date(since.getTime() - BUILD_LOOKBACK_DAYS * 86_400_000);
  const days = bounds.slice(period).map(dayIn);
  const current = new Set(days);
  const earlier = new Set(bounds.slice(0, period).map(dayIn));

  const [items, starts, calls, matched] = await Promise.all([
    db.query<{ day: string; kind: "merged" | "closed" | "opened"; n: string | number }>(
      `select day, kind, count(*) as n from (` +
        `select ${DAY_SQL("merged_at")} as day, 'merged' as kind from console.github_items where updated_at >= $1 and is_pull and merged_at >= $1 and merged_at <= $2 ` +
        `union all select ${DAY_SQL("closed_at")}, 'closed' from console.github_items where updated_at >= $1 and not is_pull and state = 'closed' and closed_at >= $1 and closed_at <= $2 ` +
        `union all select ${DAY_SQL("created_at")}, 'opened' from console.github_items where updated_at >= $1 and not is_pull and created_at >= $1 and created_at <= $2` +
        `) as x group by day, kind`,
      [since, now],
    ),
    db.query<{ day: string; label: string; n: string | number }>(
      `select ${DAY_SQL("created_at")} as day, account_label as label, count(*) as n from console.agent_starts ` +
        `where created_at >= $1 and created_at <= $2 and outcome <> 'failed' group by 1, 2`,
      [since, now],
    ),
    db.query<{ day: string; label: string; n: string | number }>(
      `select ${DAY_SQL("c.at")} as day, k.label as label, count(*) as n from console.agent_calls c ` +
        `join console.agent_connections k on k.id = c.connection_id ` +
        `where c.at >= $1 and c.at <= $2 and c.method = 'tools/call' group by 1, 2`,
      [since, now],
    ),
    // Each merged pull request and the latest build start on an issue it closes, made before it was opened.
    db.query<{ started_at: Date | string; merged_at: Date | string }>(
      `select max(s.created_at) as started_at, p.merged_at from console.github_items p ` +
        `join console.agent_starts s on s.kind = 'build' and s.outcome <> 'failed' and s.issue is not null and s.created_at >= $3 and s.created_at <= p.created_at and p.closes @> jsonb_build_array(s.issue) ` +
        `where p.updated_at >= $1 and p.is_pull and p.merged_at >= $1 and p.merged_at <= $2 group by p.number, p.merged_at`,
      [since, now, lookback],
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
  for (const row of matched.rows) {
    const merged = new Date(row.merged_at);
    const hours = (merged.getTime() - new Date(row.started_at).getTime()) / 3_600_000;
    const day = dayIn(merged);
    if (current.has(day)) {
      hoursNow.push(hours);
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
      hours: middleOf(hoursNow),
      before: middleOf(hoursBefore),
      matched: hoursNow.length,
    },
  };
}
