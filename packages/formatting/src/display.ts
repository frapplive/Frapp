/**
 * The house date shapes: how a screen prints a day, a time or a span of them.
 *
 * Every helper here writes the date out, never abbreviated
 * (`spec/ui/design-system/writing.md` § 5a): the month and day
 * ("November 6"), a weekday where the day matters ("Friday, November 6"), the
 * time after a middle dot ("Friday, November 6 · 5:00 PM"), and an en-dashed range that says the
 * day period once ("5:00 – 7:00 PM"). None prints seconds, and none prints a
 * numeric date ("11/6/2026"), which is what a generic locale formatter gives.
 * The year appears only when the date is outside the current one.
 *
 * Each takes a timestamp, a `Date` (the instant it is, #4976), or a bare
 * `YYYY-MM-DD` (read at local noon, so a `date` column keeps its calendar day
 * in every zone), and returns `null` for
 * a missing or unparseable value so the caller can leave the fact out rather
 * than print a placeholder (`spec/ui/web-dashboard/README.md`: an absent
 * value is absent, not a glyph).
 *
 * The relative forms ("Today · 5:00 PM", "Due tomorrow") read the same on
 * both apps, so a member reads one product. Mobile's Events headings and
 * up-next strip read `formatDayHeading` here, and since #4135 its task due
 * lines (`formatDueSubtitle`, `formatDueDate`) and event window read
 * `formatDueLabel`, `formatDueOn` and `formatEventWindow`.
 */

import {
  DEFAULT_POINT_WORDS,
  pointWord,
  type PointWords,
} from "@repo/validation";
import { parseInstantOrBareLocalNoon } from "./bare-date";
import { dayDelta } from "./calendar-days";
import { parseInstant, readInstant } from "./instant";
import { formatTimeOfDay, formatTimeOfDayShort } from "./locale";

function toDate(value: unknown): Date | null {
  if (value instanceof Date) return readInstant(value);
  if (typeof value !== "string" || value === "") return null;
  return parseInstantOrBareLocalNoon(value) ?? parseInstant(value);
}

function sameYear(at: Date, now: Date): boolean {
  return at.getFullYear() === now.getFullYear();
}

function monthDay(
  at: Date,
  now: Date,
  month: "long" | "short" = "long",
): string {
  return at.toLocaleDateString(undefined, {
    month,
    day: "numeric",
    ...(sameYear(at, now) ? {} : { year: "numeric" }),
  });
}

function weekdayMonthDay(at: Date, now: Date): string {
  return at.toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
    ...(sameYear(at, now) ? {} : { year: "numeric" }),
  });
}

/** The clock read off the parsed instant, so a bare date and a timestamp agree. */
function time(at: Date): string {
  return formatTimeOfDay(at);
}

function weekdayName(at: Date): string {
  return at.toLocaleDateString(undefined, { weekday: "long" });
}

/** The days a month's columns are headed with, Sunday first, and each one's letter. */
export function weekdayColumns(): { name: string; letter: string }[] {
  return Array.from({ length: 7 }, (_, index) => {
    // 2023-01-01 was a Sunday.
    const at = new Date(2023, 0, 1 + index);
    return {
      name: weekdayName(at),
      letter: at.toLocaleDateString(undefined, { weekday: "narrow" }),
    };
  });
}

/** `"November 6"`, or `"November 6, 2025"` outside the current year. */
export function formatDay(
  value: unknown,
  now: Date = new Date(),
): string | null {
  const at = toDate(value);
  return at ? monthDay(at, now) : null;
}

/**
 * Two days and the ones between: `"October 10 to 12"`, `"January 31 to
 * February 6"`, `"August 23 to today"`, or one day alone. The last day says
 * its year outside the current one, and the first only when it is a year or
 * more before it, since the nearer one needs no telling.
 */
export function formatDaySpan(
  first: unknown,
  last: unknown,
  now: Date = new Date(),
): string | null {
  const from = toDate(first);
  const to = toDate(last);
  if (!from || !to) return null;
  const today = dayDelta(now, to) === 0;
  const days = dayDelta(from, to);
  if (days === 0) return today ? "Today" : monthDay(to, now);
  const start = monthDay(from, days < 365 ? from : to);
  if (today) return `${start} to today`;
  const oneMonth = sameYear(from, to) && from.getMonth() === to.getMonth();
  const end = oneMonth
    ? `${to.getDate()}${sameYear(to, now) ? "" : `, ${to.getFullYear()}`}`
    : monthDay(to, now);
  return `${start} to ${end}`;
}

/** `"Friday, November 6"`, with the year outside the current one. */
export function formatWeekdayDay(
  value: unknown,
  now: Date = new Date(),
): string | null {
  const at = toDate(value);
  return at ? weekdayMonthDay(at, now) : null;
}

/** `"Friday, November 6 · 5:00 PM"`, with the year outside the current one. */
export function formatDayTime(
  value: unknown,
  now: Date = new Date(),
): string | null {
  const at = toDate(value);
  return at ? `${weekdayMonthDay(at, now)} · ${time(at)}` : null;
}

/**
 * `"Friday, November 6 · 5:00 – 7:00 PM"`. The day period is said once when both ends
 * share it, and an end on another day names that day:
 * `"Friday, November 6 · 10:00 PM – Saturday, November 7 · 1:00 AM"`. Without a readable end it
 * is {@link formatDayTime}.
 */
export function formatDayTimeRange(
  start: unknown,
  end: unknown,
  now: Date = new Date(),
): string | null {
  const from = toDate(start);
  if (!from) return null;
  return withTimes(weekdayMonthDay(from, now), from, toDate(end), now);
}

/**
 * `"<day> · 5:00 – 7:00 PM"`: a day label followed by a time range. The day
 * period is said once when both ends share it; an end on another day names
 * that day (`"<day> · 10:00 PM – Saturday, November 7 · 1:00 AM"`); without a readable
 * end it is just the start time. Shared by {@link formatDayTimeRange} and
 * {@link formatEventWindow}, so the two can't word a range differently.
 */
function withTimes(
  day: string,
  from: Date,
  to: Date | null,
  now: Date,
): string {
  return `${day} · ${timesOf(from, to, now)}`;
}

/** The time half of {@link withTimes}, which {@link formatTimeRange} reads too. */
function timesOf(from: Date, to: Date | null, now: Date): string {
  if (!to) return time(from);
  if (dayDelta(from, to) !== 0) {
    return `${time(from)} – ${weekdayMonthDay(to, now)} · ${time(to)}`;
  }
  return `${formatTimeOfDayShort(from, to)} – ${time(to)}`;
}

/**
 * `"7:00 – 9:00 PM"`: a start and end with no day, for a row under a day
 * heading that already says it (both apps' event rows, 2026-11-19). The day
 * period is said once when both ends share it; an end on another day names
 * that day (`"10:00 PM – Saturday, November 7 · 1:00 AM"`); without a readable end it is
 * the start time alone, and without a start it is `null`.
 */
export function formatTimeRange(
  start: unknown,
  end: unknown,
  now: Date = new Date(),
): string | null {
  const from = toDate(start);
  if (!from) return null;
  return timesOf(from, toDate(end), now);
}

/**
 * An event's when, worded for someone deciding whether to go:
 * `"Tonight · 6:00 – 7:00 PM"` (today from 5 PM on), `"Today · 9:00 –
 * 10:00 AM"`, `"Tomorrow · …"`, the weekday within the coming week
 * (`"Friday · …"`), otherwise `"Saturday, March 14 · …"` with the year outside the
 * current one. An end on another day names that day, as
 * {@link formatDayTimeRange} does. Both apps' chat event cards and the phone's
 * event detail read this one (#4135), so a member reads the same line on each.
 */
export function formatEventWindow(
  start: unknown,
  end: unknown,
  now: Date = new Date(),
): string | null {
  const from = toDate(start);
  if (!from) return null;
  const days = dayDelta(now, from);
  let day: string;
  if (days === 0) {
    // "Tonight" only when it reads true: a 9am meeting today is not tonight,
    // and one that has ended is no longer ahead (#5777: "Tonight" over an
    // event that ended an hour ago read as still to come).
    const ended = toDate(end);
    day =
      from.getHours() >= 17 && !(ended && ended.getTime() <= now.getTime())
        ? "Tonight"
        : "Today";
  } else if (days === 1) {
    day = "Tomorrow";
  } else if (days > 1 && days < 7) {
    day = weekdayName(from);
  } else {
    day = weekdayMonthDay(from, now);
  }
  return withTimes(day, from, toDate(end), now);
}

/**
 * A point count in a sentence or a metadata line: `"1 point"`, `"10
 * points"`, or in the chapter's own word, `"10 merits"` (#7551). Both apps
 * write a count this way wherever it is read as text (#4135).
 */
export function formatPoints(
  value: number,
  words: PointWords = DEFAULT_POINT_WORDS,
): string {
  return `${value} ${pointWord(value, words)}`;
}

/**
 * A list row's when: `"Today · 5:00 PM"`, `"Tomorrow · 5:00 PM"`, the weekday
 * within the coming week (`"Friday · 5:00 PM"`), otherwise
 * `"November 6 · 5:00 PM"`, and `"Yesterday · 5:00 PM"` for the day before.
 */
export function formatRelativeDayTime(
  value: unknown,
  now: Date = new Date(),
): string | null {
  const at = toDate(value);
  if (!at) return null;
  const days = dayDelta(now, at);
  const clock = time(at);
  if (days === 0) return `Today · ${clock}`;
  if (days === 1) return `Tomorrow · ${clock}`;
  if (days === -1) return `Yesterday · ${clock}`;
  if (days > 1 && days < 7) return `${weekdayName(at)} · ${clock}`;
  return `${monthDay(at, now)} · ${clock}`;
}

/**
 * A chat message's time (Paul, 2026-12-21, #8536): the clock alone today,
 * always with its minutes (`"2:00 PM"`, never `"2 PM"`), and before today the
 * day first, in the past-day words of `writing.md` § 5a: `"Yesterday at 2:00
 * PM"`, the weekday within the week (`"Friday at 2:00 PM"`), then the date
 * (`"December 14 at 2:00 PM"`, with the year outside this one). A time ahead
 * of the device clock reads as a clock. Empty when it doesn't parse.
 */
export function formatMessageTime(
  value: unknown,
  now: Date = new Date(),
): string {
  const at = toDate(value);
  if (!at) return "";
  const day = pastDayWords(at, now);
  return day ? `${day} at ${time(at)}` : time(at);
}

/**
 * When the last thing in a list of conversations was said: the clock today,
 * and before that the day alone. Empty when it doesn't parse.
 */
export function formatListTime(value: unknown, now: Date = new Date()): string {
  const at = toDate(value);
  return at ? (pastDayWords(at, now) ?? time(at)) : "";
}

/**
 * When a thread's last reply came, after "Last reply": `"at 2:00 PM"` today,
 * then the day alone (`"yesterday"`, `"Friday"`, `"December 14"`), short
 * enough to share one line with the reply count on a phone. Empty when it
 * doesn't parse.
 */
export function formatLastReplyWhen(
  value: unknown,
  now: Date = new Date(),
): string {
  const at = toDate(value);
  if (!at) return "";
  const day = pastDayWords(at, now);
  if (!day) return `at ${time(at)}`;
  return day === "Yesterday" ? "yesterday" : day;
}

/** A past day's words (§ 5a), or `null` for today or a time ahead of now. */
function pastDayWords(at: Date, now: Date): string | null {
  const days = dayDelta(at, now);
  if (days <= 0) return null;
  if (days === 1) return "Yesterday";
  if (days < 7) return weekdayName(at);
  return monthDay(at, now);
}

/**
 * When a file last changed, as a library row says it (Resources, boards
 * R4Docs and R4Search): `"Today"`, `"Yesterday"`, the month and day within
 * the current year (`"November 20"`), else the month and year
 * (`"October 2025"`, `"May 2013"`), since a file from another year is told
 * apart by its year, not its day. A time ahead of the device clock reads as
 * today.
 */
export function formatChangedDay(
  value: unknown,
  now: Date = new Date(),
): string | null {
  const at = toDate(value);
  if (!at) return null;
  const days = dayDelta(now, at);
  if (days >= 0) return "Today";
  if (days === -1) return "Yesterday";
  if (sameYear(at, now)) return monthDay(at, now);
  return at.toLocaleDateString(undefined, { month: "long", year: "numeric" });
}

/** A day as a ticket's stub writes it: `"Dec"` over `"19"`. */
export function formatDayStub(value: unknown): { month: string; date: string } {
  const at = toDate(value);
  if (!at) return { month: "", date: "" };
  return {
    month: at.toLocaleDateString(undefined, { month: "short" }),
    date: String(at.getDate()),
  };
}

/** In days. */
const HALF_A_YEAR = 183;

/**
 * What a ticket says beside a stub that already has the day's month and date:
 * `"Today"`, `"Monday"`, or the whole day in another year, which the stub
 * doesn't say. Within half a year of now the month says which year it is.
 */
export function formatStubDay(
  value: unknown,
  now: Date = new Date(),
): string | null {
  const at = toDate(value);
  if (!at) return null;
  if (dayDelta(now, at) === 0) return "Today";
  return stubSaysYear(at, now) ? weekdayName(at) : weekdayMonthDay(at, now);
}

/** Whether the month on a stub is enough to tell which year it was. */
const stubSaysYear = (at: Date, now: Date) =>
  sameYear(at, now) || Math.abs(dayDelta(now, at)) < HALF_A_YEAR;

/** The year a stub's day was in, `"2025"`, where its month doesn't say it. */
export function formatStubYear(
  value: unknown,
  now: Date = new Date(),
): string | null {
  const at = toDate(value);
  return at && !stubSaysYear(at, now) ? String(at.getFullYear()) : null;
}

/** The month a list's rows stand under: `"December"`, `"December 2025"`. */
export function formatMonthHeading(
  value: unknown,
  now: Date = new Date(),
): string | null {
  const at = toDate(value);
  if (!at) return null;
  return at.toLocaleDateString(undefined, {
    month: "long",
    ...(sameYear(at, now) ? {} : { year: "numeric" }),
  });
}

/**
 * A list's day heading, written out: `"Today"`, `"Tomorrow"`, `"Yesterday"`,
 * the weekday within the coming week (`"Sunday"`), otherwise the month and
 * day (`"November 14"`, `"January 3, 2027"` outside the current year). The
 * Events lists group their rows under these (#3707); a row under one then
 * says only its time.
 */
export function formatDayHeading(
  value: unknown,
  now: Date = new Date(),
): string | null {
  const at = toDate(value);
  if (!at) return null;
  const days = dayDelta(now, at);
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  if (days === -1) return "Yesterday";
  if (days > 1 && days < 7) return weekdayName(at);
  return monthDay(at, now);
}

/**
 * A list of past days' heading, as History says it (R11History, #7369):
 * `"Today"`, `"Yesterday"`, the weekday within the last week (`"Saturday"`),
 * otherwise the weekday and date (`"Wednesday, November 18"`, with the year
 * outside the current one). A time ahead of the device clock reads as today.
 */
export function formatPastDayHeading(
  value: unknown,
  now: Date = new Date(),
): string | null {
  const at = toDate(value);
  if (!at) return null;
  const days = dayDelta(now, at);
  if (days >= 0) return "Today";
  if (days === -1) return "Yesterday";
  if (days > -7) return weekdayName(at);
  return weekdayMonthDay(at, now);
}

/**
 * When something was sent, in words: `"Sent today at 4:46 PM"`,
 * `"Sent yesterday at 9:00 AM"`, `"Sent November 3 at …"` (a past day reads as its
 * date; only a time ahead of the device clock could read as a weekday).
 * Read by web's and mobile's invite lists.
 */
export function formatSentLabel(
  value: unknown,
  now: Date = new Date(),
): string | null {
  return formatActedLabel("Sent", value, now);
}

/**
 * When something was done, led by what was done: `"Submitted today at
 * 9:04 PM"`, `"Resubmitted yesterday at 8:00 AM"`, `"Submitted November 3 at …"`.
 * `formatSentLabel` is this with `"Sent"`; a task review says when the work
 * was handed in with it (#4693).
 */
export function formatActedLabel(
  verb: string,
  value: unknown,
  now: Date = new Date(),
): string | null {
  const when = formatRelativeDayTime(value, now);
  if (!when) return null;
  const [day = when, clock] = when.split(" · ");
  const spoken = /^(Today|Yesterday|Tomorrow)$/.test(day)
    ? day.toLowerCase()
    : day;
  return clock ? `${verb} ${spoken} at ${clock}` : `${verb} ${spoken}`;
}

/**
 * A due date as a countdown: `"Due today"`, `"Due tomorrow"`, `"Due Friday"`
 * within the week, `"Due November 6"` beyond it, and `"Overdue by 2 days"` once it
 * has passed. Both apps' task due lines read this one (#4135), through
 * `@repo/hooks`' `taskDueLine` and mobile's `formatDueSubtitle`.
 *
 * A task due at a time of day passes its `due_at` instant instead of its
 * `due_date` (#4003), and the countdown names the time: `"Due today at
 * 5 PM"`, `"Due Friday at 11:59 PM"`, `"Due November 14 at 9 AM"`. Once that
 * minute has passed it is overdue by the minute or hour within the first
 * day (`"Overdue by 40 minutes"`, `"Overdue by 3 hours"`), then by the day.
 */
export function formatDueLabel(
  value: unknown,
  now: Date = new Date(),
): string | null {
  const due = toDate(value);
  if (!due) return null;
  if (isInstant(value)) return timedDueLabel(due, now);
  const days = dayDelta(now, due);
  if (days < 0) return `Overdue by ${-days} ${days === -1 ? "day" : "days"}`;
  if (days === 0) return "Due today";
  if (days === 1) return "Due tomorrow";
  if (days < 7) return `Due ${weekdayName(due)}`;
  return `Due ${monthDay(due, now)}`;
}

/**
 * When an end time still ahead comes, in the countdown's words led by `verb`:
 * `"Closes tomorrow at 6 PM"` (a form card), `"Ends Friday at 6 PM"` (a
 * sign-up card). `null` unless `value` is a date string or `Date` still to
 * come: a card past its end says Closed itself. The one adapter both chat cards' end lines take, so neither
 * reads `formatDueLabel`'s "Due" prefix on its own (#3926).
 */
export function formatEndsLabel(
  verb: string,
  value: unknown,
  now: Date = new Date(),
): string | null {
  if (!(value instanceof Date) && !parseInstant(value)) return null;
  const due = formatDueLabel(value, now);
  return due?.startsWith("Due ") ? `${verb} ${due.slice("Due ".length)}` : null;
}

/**
 * Whether a due date has passed: a bare day once that day is over, a task
 * due at a time (#4003) from that minute. The one rule both apps draw a due
 * date in red by (Shawn's pick, #4133, 2026-11-12): due today or tomorrow
 * stays plain. `false` for a missing or unreadable date.
 */
export function isDueOverdue(value: unknown, now: Date = new Date()): boolean {
  return formatDueLabel(value, now)?.startsWith("Overdue") ?? false;
}

/** A full timestamp (or a `Date`) rather than a bare `YYYY-MM-DD` day. */
function isInstant(value: unknown): boolean {
  if (value instanceof Date) return true;
  return typeof value === "string" && value.length > 10;
}

function timedDueLabel(due: Date, now: Date): string {
  const minutesLeft = (due.getTime() - now.getTime()) / 60_000;
  if (minutesLeft <= 0) {
    const late = -minutesLeft;
    if (late < 60) {
      const minutes = Math.max(1, Math.floor(late));
      return `Overdue by ${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
    }
    if (late < 24 * 60) {
      const hours = Math.floor(late / 60);
      return `Overdue by ${hours} ${hours === 1 ? "hour" : "hours"}`;
    }
    const days = Math.max(1, -dayDelta(now, due));
    return `Overdue by ${days} ${days === 1 ? "day" : "days"}`;
  }
  return `Due ${dueDayWords(due, now)} at ${formatClockShort(due)}`;
}

/**
 * "today", "tomorrow", "Friday" within the week, else "November 14": the day
 * words a due label and a chat timeout's end (#6006) both say before "at".
 */
export function formatDayWords(value: unknown, now: Date = new Date()): string {
  const at = toDate(value);
  return at ? dueDayWords(at, now) : "";
}

/** "today", "tomorrow", "Friday" within the week, else "November 14". */
function dueDayWords(due: Date, now: Date): string {
  const days = dayDelta(now, due);
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  if (days > 1 && days < 7) return weekdayName(due);
  return monthDay(due, now);
}

/**
 * `"5 PM"`, `"5:30 PM"`: a time of day as a calendar writes it, the minutes
 * only when there are some. For a due time, where `"5:00 PM"` is noise.
 */
export function formatClockShort(value: Date | string): string {
  const at = typeof value === "string" ? toDate(value) : value;
  if (!at || Number.isNaN(at.getTime())) return "";
  return at
    .toLocaleTimeString(undefined, {
      hour: "numeric",
      ...(at.getMinutes() === 0 ? {} : { minute: "2-digit" }),
    })
    .replace(/\u202f/g, " ");
}

/**
 * A task's due without a countdown, for one whose countdown would not be
 * true (handed in, or read by someone who can't see its status): `"Due November
 * 14"`, or `"Due November 14 at 5 PM"` for a task due at a time (#4003). Takes the
 * task's `due_at` when it has one, else its `due_date`.
 */
export function formatDueOn(
  value: unknown,
  now: Date = new Date(),
): string | null {
  const due = toDate(value);
  if (!due) return null;
  const day = monthDay(due, now);
  return isInstant(value)
    ? `Due ${day} at ${formatClockShort(due)}`
    : `Due ${day}`;
}

/**
 * `"November 6, 2026 at 5:00 PM"`: always the year, never seconds. For a tooltip or
 * an accessible name, where the whole instant is wanted and space is not
 * scarce; a visible row takes one of the shorter forms above.
 */
export function formatTimestampFull(value: unknown): string | null {
  const at = toDate(value);
  if (!at) return null;
  return at
    .toLocaleString(undefined, {
      month: "long",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    })
    .replace(/\u202f/g, " ");
}
