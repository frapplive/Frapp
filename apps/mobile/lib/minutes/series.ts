import type { MeetingSummary } from "@repo/hooks";
import {
  dayDelta,
  formatDay,
  formatRelativeDayTime,
  formatTimeOfDay,
} from "@repo/formatting";
import { localWeekStart } from "@repo/validation";

/**
 * One repeating meeting's minutes, for the series screen
 * (`app/(app)/minutes-series.tsx`, #5290). What is left of the phone's
 * Minutes list helpers once that list was folded into Documents (#5949),
 * where a series' posted minutes are filed in their own folder.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

const startOf = (row: { event_start_time: string }) =>
  Date.parse(row.event_start_time);

/** The meetings of one series, newest first. */
export function seriesRows(
  rows: readonly MeetingSummary[],
  key: string,
): MeetingSummary[] {
  return rows
    .filter((row) => row.series_key === key)
    .sort((a, b) => startOf(b) - startOf(a));
}

/**
 * The time on a row's right, written out (`writing.md` § 5a): `Today`,
 * `Yesterday` or the weekday with the time for a meeting this calendar week
 * (`"Monday · 7:00 PM"`), else the date (`"November 6"`), with the year only
 * when it isn't this one.
 */
export function minutesRowTime(start: string, now: number): string {
  const at = new Date(start);
  if (Number.isNaN(at.getTime())) return "";
  const today = new Date(now);
  // A weekday names one day only inside this calendar week.
  const week = localWeekStart(today).getTime();
  if (at.getTime() >= week && at.getTime() < week + 7 * DAY_MS) {
    // Today, yesterday and later this week read as every list row does;
    // an earlier day this week keeps its weekday rather than a date.
    if (dayDelta(today, at) >= -1) {
      return formatRelativeDayTime(at, today) ?? "";
    }
    const weekday = at.toLocaleDateString(undefined, { weekday: "long" });
    return `${weekday} · ${formatTimeOfDay(at)}`;
  }
  return formatDay(at, today) ?? "";
}
