/**
 * Repeating events as an Events list shows them: one row per series (#3707).
 * Web's Events agenda collapses a series (#5560; its two-week horizon and
 * Later fold went with it). The phone has no list since #5310: its Calendar and
 * an event's page read only a series' cadence (`seriesCadenceOf`), as web's
 * rows and event page do too.
 *
 * A series is stored as rows, one per meeting (the "Recurring events" rules
 * under [`spec/behavior/events.md` § Event Creation](../../../spec/behavior/events.md#event-creation)):
 * the head carries the `recurrence_rule` and is itself
 * the first meeting, and each generated occurrence points at the head through
 * `parent_event_id` with a `null` rule. So the rule says nothing about a
 * generated occurrence; the series key below is what groups them.
 *
 * Pure functions over plain rows: no React, no query.
 */

import { parseBareDateLocalMidnight, parseInstant } from "@repo/formatting";
import {
  describeRepeatPattern,
  eventIsDated,
  eventSeriesKey,
  ordinal,
  parseRepeatRule,
} from "@repo/validation";

/** The fields this module reads off an event row. */
export type SeriesEventLike = {
  id?: unknown;
  start_time?: unknown;
  recurrence_rule?: unknown;
  parent_event_id?: unknown;
  /** `timed`, `all_day` or `time_tbd`; a row from before the column is timed. */
  timing?: unknown;
  /** An all-day or time-TBD event's first day, `YYYY-MM-DD`. */
  start_date?: unknown;
};

/** One list row: the occurrence it shows, and its series when it has one. */
export type EventListEntry<T> = {
  event: T;
  /**
   * The series' occurrences that haven't started, soonest first, `event`
   * included. `null` for a one-time event, or for a meeting that already
   * happened, which stays its own row.
   */
  series: T[] | null;
};

function nonEmptyString(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

/**
 * When the meeting starts, for ordering a series and telling an upcoming
 * meeting from one that already happened. An all-day or time-TBD meeting
 * starts at the viewer's own midnight of its first day (#6098): its stored
 * time is the saver's midnight, which can be another day in another zone.
 * `null` when the start can't be read.
 */
export function eventStartMs(event: SeriesEventLike): number | null {
  const timing = typeof event.timing === "string" ? event.timing : null;
  if (eventIsDated({ timing })) {
    return typeof event.start_date === "string"
      ? (parseBareDateLocalMidnight(event.start_date)?.getTime() ?? null)
      : null;
  }
  return parseInstant(event.start_time)?.getTime() ?? null;
}

/** `members` soonest first (`eventStartMs`), in place. */
function bySoonest<T extends SeriesEventLike>(members: T[]): T[] {
  return members.sort(
    (a, b) => (eventStartMs(a) ?? 0) - (eventStartMs(b) ?? 0),
  );
}

/** Which series a row belongs to (`eventSeriesKey` in `@repo/validation`). */
export { eventSeriesKey };

/** Whether the row is a meeting of a repeating series, head or generated. */
export function isSeriesEvent(event: SeriesEventLike): boolean {
  return eventSeriesKey(event) !== null;
}

/**
 * The series' head: the row whose id is the series key, which carries the
 * rule. `null` when the head isn't among `events`.
 */
export function seriesHeadOf<T extends SeriesEventLike>(
  key: string,
  events: readonly T[],
): T | null {
  return events.find((event) => nonEmptyString(event.id) === key) ?? null;
}

/** Whether the meeting's start reads and is at or after `now`. */
function hasNotStarted(event: SeriesEventLike, now: number): boolean {
  const start = eventStartMs(event);
  return start !== null && start >= now;
}

/**
 * The meetings of series `key` among `events` that haven't started, soonest
 * first: what an open series lists under the meeting it opened, and what
 * `collapseSeries` folds into one row. Empty for a `null` key.
 */
export function seriesMembersOf<T extends SeriesEventLike>(
  key: string | null,
  events: readonly T[],
  now: number,
): T[] {
  if (key === null) return [];
  return bySoonest(
    events.filter(
      (event) => eventSeriesKey(event) === key && hasNotStarted(event, now),
    ),
  );
}

/**
 * One row per series: its soonest occurrence that hasn't started, carrying the
 * rest of its upcoming occurrences. A meeting that already happened, and a
 * row whose start can't be read, stays its own row: each past meeting has its
 * own attendance, which is what an officer opens it for.
 *
 * Order is kept: the entry sits where its shown occurrence sat in `events`.
 */
export function collapseSeries<T extends SeriesEventLike>(
  events: readonly T[],
  now: number,
): EventListEntry<T>[] {
  const upcomingBySeries = new Map<string, T[]>();
  for (const event of events) {
    const key = eventSeriesKey(event);
    if (key === null || !hasNotStarted(event, now)) continue;
    const members = upcomingBySeries.get(key);
    if (members) members.push(event);
    else upcomingBySeries.set(key, [event]);
  }
  for (const members of upcomingBySeries.values()) bySoonest(members);

  const entries: EventListEntry<T>[] = [];
  for (const event of events) {
    const key = eventSeriesKey(event);
    const members = key === null ? undefined : upcomingBySeries.get(key);
    if (!members || !members.includes(event)) {
      entries.push({ event, series: null });
      continue;
    }
    if (members[0] === event) entries.push({ event, series: members });
  }
  return entries;
}

/**
 * A rule token in sentence case (`DAILY` → `"Daily"`): how a rule outside the
 * catalog (one a retired rule left on an old row) reads, on the list row and
 * in web's `recurrenceLabel` alike. `null` for no rule.
 */
export function ruleTokenLabel(rule: unknown): string | null {
  const token = nonEmptyString(rule);
  if (!token) return null;
  const words = token.trim().replace(/_/g, " ").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Every readable start in `starts`, as a local `Date`. */
function readableStarts(starts: readonly unknown[]): Date[] {
  const dates: Date[] = [];
  for (const start of starts) {
    if (typeof start !== "string") continue;
    const at = new Date(start);
    if (!Number.isNaN(at.getTime())) dates.push(at);
  }
  return dates;
}

/** Whether `at` falls on the last day of its month (local time). */
function isLastDayOfMonth(at: Date): boolean {
  return (
    new Date(at.getFullYear(), at.getMonth() + 1, 0).getDate() === at.getDate()
  );
}

/**
 * Of the `candidates` tied for the most votes, the one whose meeting nearest
 * to `now` is furthest from it (#3903). An officer moves the meeting coming
 * up ("this event only"), so the meeting nearest to now is the one most
 * likely moved on its own: the soonest in a list of upcoming meetings, the
 * latest in a list of past ones (the minutes of a series). Input order never
 * decides it.
 */
function breakTie(
  candidates: ReadonlyMap<number, readonly Date[]>,
  votes: (key: number) => number,
  now: number,
): number | null {
  const nearest = (meetings: readonly Date[]) =>
    Math.min(...meetings.map((at) => Math.abs(at.getTime() - now)));
  let best: { key: number; votes: number; nearest: number } | null = null;
  for (const [key, meetings] of candidates) {
    const entry = { key, votes: votes(key), nearest: nearest(meetings) };
    if (
      !best ||
      entry.votes > best.votes ||
      (entry.votes === best.votes && entry.nearest > best.nearest)
    ) {
      best = entry;
    }
  }
  return best?.key ?? null;
}

/** `dates` grouped by `keyOf`. */
function groupBy(
  dates: readonly Date[],
  keyOf: (at: Date) => number,
): Map<number, Date[]> {
  const groups = new Map<number, Date[]>();
  for (const at of dates) {
    const key = keyOf(at);
    const group = groups.get(key);
    if (group) group.push(at);
    else groups.set(key, [at]);
  }
  return groups;
}

/**
 * The day of the month a monthly series meets on: the day most of its
 * meetings fall on. Not the head's own date, which an instance edit can move
 * or a promotion can replace with a clamped meeting (a series on the 31st
 * meets on Feb 28), and not one meeting's date, for the same clamp. `null`
 * with no readable start.
 *
 * A meeting on the last day of its month also votes for every later day
 * among the meetings, because it may be one the API clamped: Apr 30 and
 * Jun 30 beside May 31 read as the 31st. Where that reading competes with a
 * meeting moved on its own (Jan 29 and Feb 28 is a series on the 29th
 * clamped in February, or one on the 28th whose January meeting moved a day
 * later), the clamp wins: every short month clamps, while a move is a
 * one-off. A tie left after that goes by `breakTie`.
 */
function monthlyAnchorDay(
  starts: readonly unknown[],
  now: number,
): number | null {
  const byDay = groupBy(readableStarts(starts), (at) => at.getDate());
  const monthEnds = readableStarts(starts).filter(isLastDayOfMonth);
  return breakTie(
    byDay,
    (day) =>
      (byDay.get(day)?.length ?? 0) +
      monthEnds.filter((at) => at.getDate() < day).length,
    now,
  );
}

/**
 * A date on the weekday most of `starts` fall on (local time), or `null`
 * when none can be read. A tie goes by `breakTie`, so the head moved from
 * Sunday to Monday doesn't rename a series that meets on Sundays.
 */
function majorityWeekday(starts: readonly unknown[], now: number): Date | null {
  const byWeekday = groupBy(readableStarts(starts), (at) => at.getDay());
  const weekday = breakTie(
    byWeekday,
    (day) => byWeekday.get(day)?.length ?? 0,
    now,
  );
  return weekday === null ? null : (byWeekday.get(weekday)?.[0] ?? null);
}

/**
 * How a series row says when it repeats, from its rule and a meeting's start:
 * `"Every Sunday"`, `"Every other Sunday"`, `"Every month on the 9th"`, and
 * for a structured rule `"Every Monday and Thursday"` or `"Every month on the second
 * Tuesday"` (`describeRepeatPattern` in `@repo/validation`).
 *
 * The day it names is read from `seriesStarts` (every meeting of the series
 * the caller holds), so one meeting moved on its own doesn't rename the
 * series: the weekday most of them fall on for a weekly series, the day of the
 * month for a monthly one (`monthlyAnchorDay`). Without them it falls back to
 * `start`. `now` decides which of two tied days a meeting was moved off
 * (`breakTie`). A rule outside the catalog reads in sentence
 * case (`ruleTokenLabel`). `null` for a missing rule or a start it can't
 * read, so the caller leaves the cadence out rather than guessing.
 */
export function seriesCadenceLabel(
  rule: unknown,
  start: unknown,
  seriesStarts: readonly unknown[] = [],
  now: number = Date.now(),
): string | null {
  if (typeof start !== "string") return null;
  const at = new Date(start);
  if (Number.isNaN(at.getTime())) return null;
  const weekday = (majorityWeekday(seriesStarts, now) ?? at).toLocaleDateString(
    "en-US",
    { weekday: "long" },
  );
  switch (rule) {
    case "WEEKLY":
      return `Every ${weekday}`;
    case "BIWEEKLY":
      return `Every other ${weekday}`;
    case "MONTHLY": {
      const day = monthlyAnchorDay(seriesStarts, now) ?? at.getDate();
      return `Every month on the ${ordinal(day)}`;
    }
    default: {
      // A structured rule names its own days (#4488), so it reads straight
      // from the rule, in the words push copy uses and, like the rows and the
      // tokens above, on this device's calendar. A by-date monthly rule
      // without BYMONTHDAY takes the series' usual day, as MONTHLY does
      // above, not the shown meeting's, which a short month clamps.
      const parsed = parseRepeatRule(rule);
      const monthDay =
        parsed?.freq === "MONTHLY" && !parsed.nthWeekday
          ? monthlyAnchorDay(seriesStarts, now)
          : null;
      return (
        describeRepeatPattern(rule, at, {
          monthDay,
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        }) ?? ruleTokenLabel(rule)
      );
    }
  }
}

/**
 * How often `event`'s series meets ("Every Sunday"), as a series row says it
 * on web's Events list and on mobile's list, calendar and event page, or
 * `null` for a one-time event or a generated meeting whose head isn't among
 * `events`. A head carries its own rule, so it is labelled even when `events`
 * leaves it out.
 *
 * The rule is the head's (`event`'s own when it is the head; a generated
 * meeting carries none); the day is the one most of the series' meetings in
 * `events` share (`seriesCadenceLabel`), never `event`'s own: an occurrence the
 * API clamped to the 30th, or one an officer moved to a Monday, belongs to a
 * series that still meets on the 31st or on Sundays.
 */
export function seriesCadenceOf(
  events: readonly SeriesEventLike[],
  event: SeriesEventLike,
): string | null {
  const key = eventSeriesKey(event);
  if (!key) return null;
  const rule =
    key === event.id
      ? event.recurrence_rule
      : seriesHeadOf(key, events)?.recurrence_rule;
  if (!rule) return null;
  return seriesCadenceLabel(
    rule,
    event.start_time,
    events
      .filter((row) => eventSeriesKey(row) === key)
      .map((row) => row.start_time),
  );
}
