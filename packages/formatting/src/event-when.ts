import {
  EVENT_ALL_DAY_LABEL,
  EVENT_TENTATIVE_LABEL,
  EVENT_TIME_TBD_LABEL,
  eventDaySpan,
  checkInWindowBounds,
  eventLastDay,
  eventTakesAttendance,
  eventTiming,
  type EventTimingFields,
} from "@repo/validation";
import { parseBareDateLocalNoon } from "./bare-date";
import { dayDelta } from "./calendar-days";
import { parseInstant } from "./instant";
import { formatTimeOfDay } from "./locale";
import {
  formatDay,
  formatDayTimeRange,
  formatEventWindow,
  formatRelativeDayTime,
  formatTimeRange,
  formatWeekdayDay,
} from "./display";

/**
 * An event's when, in every shape it can take (`spec/behavior/events.md`
 * § Dates, tentative and on the calendar only, #6098). A timed event reads
 * as it always has, through `display.ts`. An all-day or time-TBD event reads
 * by its zone-free days and never by its stored times, which are the saver's
 * midnights: "Friday · All day", "January 22 – February 12",
 * "Tomorrow · Time TBD". Google Calendar and Apple Calendar word an all-day
 * event this way (the day, then "All day"; a span as its first and last day).
 *
 * Every event surface on both apps (rows, the event page, chat's card,
 * Activity, search) reads one of these, so a dated event never shows
 * "12:00 AM" anywhere.
 */
export interface EventWhenFields extends EventTimingFields {
  start_time?: unknown;
  end_time?: unknown;
  /** How early check-in opens; only the window's bounds read it. */
  check_in_opens_minutes?: unknown;
}

function dayOf(value: string | null | undefined): Date | null {
  return value ? parseBareDateLocalNoon(value) : null;
}

/** "Today", "Tomorrow", the weekday within the week, else "Saturday, March 14". */
function relativeDay(at: Date, now: Date): string {
  const days = dayDelta(now, at);
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  if (days === -1) return "Yesterday";
  if (days > 1 && days < 7) {
    return at.toLocaleDateString(undefined, { weekday: "long" });
  }
  return formatWeekdayDay(at, now) ?? "";
}

/** "January 22 – February 12", the year on each end outside the current one. */
function daySpan(first: Date, last: Date, now: Date): string {
  return `${formatDay(first, now)} – ${formatDay(last, now)}`;
}

/** "All day" or "Time TBD", the word a dated event takes where a time would go. */
export function eventDatedWord(event: EventTimingFields): string | null {
  const timing = eventTiming(event);
  if (timing === "all_day") return EVENT_ALL_DAY_LABEL;
  if (timing === "time_tbd") return EVENT_TIME_TBD_LABEL;
  return null;
}

/**
 * An all-day event's check-in, by its days (#6144). Its window is stored
 * around the saver's midnights, so a clock reads "opens 11:50 PM" or "closes
 * 12:15 AM"; the phone's card says these instead (web's row, already named
 * Check-in, says "Open all day").
 */
export const ALL_DAY_CHECK_IN_OPEN = "Check-in is open all day";

/**
 * What an all-day event's check-in may say by its days rather than a clock,
 * for this viewer: null for any other shape or days that don't read.
 *
 * - `opens`: when it opens, mid-sentence ("tomorrow", "Sunday", "Saturday,
 *   March 14"), only when the window opens no later than the viewer's own
 *   start of its first day. Otherwise (a viewer east of the saver, where it
 *   opens mid-morning) null, and the caller says the clock.
 * - `openAllDay`: only when the window stays open through the end of the
 *   viewer's last day. A viewer west of the saver sees it close in their
 *   evening, so the caller keeps saying when it closes.
 */
export function allDayCheckInWords(
  event: EventTimingFields,
  window: { opensAt: Date | null; closesAt: Date | null },
  now: Date = new Date(),
): { opens: string | null; openAllDay: boolean } | null {
  const days = eventTiming(event) === "all_day" ? datedDays(event) : null;
  if (!days) return null;
  const [first, last] = days;
  const firstStart = new Date(
    first.getFullYear(),
    first.getMonth(),
    first.getDate(),
  );
  const afterLast = new Date(
    last.getFullYear(),
    last.getMonth(),
    last.getDate() + 1,
  );
  const opens =
    window.opensAt && window.opensAt.getTime() <= firstStart.getTime()
      ? midLineDay(first, now)
      : null;
  return {
    opens,
    openAllDay:
      !!window.closesAt && window.closesAt.getTime() >= afterLast.getTime(),
  };
}

/** The dated event's first and last day, or null for a timed one. */
function datedDays(event: EventTimingFields): [Date, Date] | null {
  if (eventTiming(event) === "timed") return null;
  const first = dayOf(event.start_date);
  const last = dayOf(eventLastDay(event));
  return first && last ? [first, last] : null;
}

/**
 * For someone deciding whether to go (chat's event card, the event page's
 * head, Activity): {@link formatEventWindow} for a timed event; else
 * `"Tonight · …"`-style relative words for the day and "All day" or
 * "Time TBD", or a span's first and last day.
 */
export function formatEventWhen(
  event: EventWhenFields,
  now: Date = new Date(),
): string | null {
  const days = datedDays(event);
  if (eventTiming(event) === "timed") {
    return formatEventWindow(event.start_time, event.end_time, now);
  }
  if (!days) return null;
  const [first, last] = days;
  if (eventDaySpan(event) > 1) return daySpan(first, last, now);
  return `${relativeDay(first, now)} · ${eventDatedWord(event)}`;
}

/**
 * The full date, no relative words (a record's details, a search result):
 * {@link formatDayTimeRange} for a timed event; `"Friday, November 6 · All
 * day"`, or `"Thursday, January 22 – Thursday, February 12"` for a span.
 */
export function formatEventDayTime(
  event: EventWhenFields,
  now: Date = new Date(),
): string | null {
  if (eventTiming(event) === "timed") {
    return formatDayTimeRange(event.start_time, event.end_time, now);
  }
  const days = datedDays(event);
  if (!days) return null;
  const [first, last] = days;
  if (eventDaySpan(event) > 1) {
    return `${formatWeekdayDay(first, now)} – ${formatWeekdayDay(last, now)}`;
  }
  return `${formatWeekdayDay(first, now)} · ${eventDatedWord(event)}`;
}

/**
 * A row under a day heading that already says the day: {@link formatTimeRange}
 * for a timed event; "All day", "Time TBD", or "All day · January 22 –
 * February 12" for a span, so a row on one of its days says how long it runs.
 */
export function formatEventRowTime(
  event: EventWhenFields,
  now: Date = new Date(),
): string | null {
  if (eventTiming(event) === "timed") {
    return formatTimeRange(event.start_time, event.end_time, now);
  }
  const days = datedDays(event);
  if (!days) return eventDatedWord(event);
  const [first, last] = days;
  if (eventDaySpan(event) > 1) {
    return `${EVENT_ALL_DAY_LABEL} · ${daySpan(first, last, now)}`;
  }
  return eventDatedWord(event);
}

/** Until when an event that started earlier is carried onto today. */
function carriedUntil(event: EventWhenFields, end: Date): number {
  if (!eventTakesAttendance(event)) return end.getTime();
  const start = parseInstant(event.start_time) ?? end;
  return checkInWindowBounds(
    start,
    end,
    event.check_in_opens_minutes,
  ).closesAt.getTime();
}

/**
 * Whether a timed event began before `now`'s local midnight and is still on
 * at `now`, or still takes check-ins (the grace after its end, #5879): a
 * late meeting or an overnight event past midnight. The day lists list it
 * under today too, where its check-in is, as well as on the day it started:
 * Google Calendar and Apple Calendar list an event that runs past midnight
 * on each day it touches. Never an all-day or time-TBD event, which sits on
 * its own days, nor one with no readable end.
 */
export function eventRunsIntoToday(event: EventWhenFields, now: Date): boolean {
  if (eventTiming(event) !== "timed") return false;
  const start = parseInstant(event.start_time);
  const end = parseInstant(event.end_time);
  if (!start || !end) return false;
  return dayDelta(now, start) < 0 && carriedUntil(event, end) >= now.getTime();
}

const RELATIVE_WORDS = new Set(["Today", "Tomorrow", "Yesterday"]);

/** "yesterday" and "tomorrow" mid-line; a weekday or date as it is. */
function midLineDay(at: Date, now: Date): string {
  const word = relativeDay(at, now);
  return RELATIVE_WORDS.has(word) ? word.toLowerCase() : word;
}

/** "1:00 AM" today, otherwise "tomorrow at 1:00 AM". */
function clockFromToday(at: Date, now: Date): string {
  return dayDelta(now, at) === 0
    ? formatTimeOfDay(at)
    : `${midLineDay(at, now)} at ${formatTimeOfDay(at)}`;
}

/**
 * The row's time for an event {@link eventRunsIntoToday} lists under today:
 * when it began and when it lets out, "Started yesterday · until 1:00 AM"
 * ("until tomorrow at 1:00 AM" past today), or "Started yesterday · ended
 * yesterday at 11:55 PM" in its check-in's grace. Null for any other event,
 * which reads {@link formatEventRowTime}.
 */
export function formatContinuingRowTime(
  event: EventWhenFields,
  now: Date,
): string | null {
  if (!eventRunsIntoToday(event, now)) return null;
  const start = parseInstant(event.start_time)!;
  const end = parseInstant(event.end_time)!;
  const close =
    end.getTime() > now.getTime()
      ? `until ${clockFromToday(end, now)}`
      : `ended ${clockFromToday(end, now)}`;
  return `Started ${midLineDay(start, now)} · ${close}`;
}

/**
 * A list row with no day heading over it: {@link formatRelativeDayTime} for a
 * timed event; `"Friday · All day"`, `"Today · Time TBD"`, or a span's first
 * and last day.
 */
export function formatEventRelativeWhen(
  event: EventWhenFields,
  now: Date = new Date(),
): string | null {
  if (eventTiming(event) === "timed") {
    return formatRelativeDayTime(event.start_time, now);
  }
  const days = datedDays(event);
  if (!days) return null;
  const [first, last] = days;
  if (eventDaySpan(event) > 1) return daySpan(first, last, now);
  const delta = dayDelta(now, first);
  const day =
    delta === 0 || delta === 1 || delta === -1 || (delta > 1 && delta < 7)
      ? relativeDay(first, now)
      : formatDay(first, now);
  const word = eventDatedWord(event);
  return `${day} · ${word}`;
}

/**
 * An event's when on a surface that words a timed event its own way (a
 * meeting picker's day and time, the welcome card's day, Up next): an
 * all-day or time-TBD event reads by its days instead, "Friday · All day",
 * never the midnight it is stored at. `timed` words a timed event from its
 * start; `dated` overrides the words for a dated one.
 */
export function formatEventWhenOr(
  event: EventWhenFields,
  timed: (start: string) => string | null,
  dated: (event: EventWhenFields) => string | null = (shape) =>
    formatEventRelativeWhen(shape),
): string {
  if (eventTiming(event) !== "timed") return dated(event) ?? "";
  return typeof event.start_time === "string"
    ? (timed(event.start_time) ?? "")
    : "";
}

/**
 * What a calendar chip for an event says, on both apps' hour grids and
 * all-day strips (#6098), so web and the phone read one product: the name,
 * then `when` (the timed clock range, or "All day" or "Time TBD"), then
 * "required" and "tentative". `visible` is the chip's muted second part
 * beside the name; `label` is what a screen reader says when it opens.
 */
export function eventChipWords(
  name: string,
  when: string | null,
  flags: { required?: boolean; tentative?: boolean },
): { label: string; visible: string | null } {
  const parts = [
    name,
    when,
    flags.required ? "required" : null,
    flags.tentative ? EVENT_TENTATIVE_LABEL.toLowerCase() : null,
  ].filter((part): part is string => !!part);
  return {
    label: `Open ${parts.join(", ")}`,
    visible: when,
  };
}

/**
 * A channel header's word for its next meeting (#7689): "Tomorrow at
 * 6:30 PM", "Today at 6:30 PM", "Saturday at 6:30 PM" within the week, else
 * "Saturday, December 20 at 6:30 PM"; a dated event reads
 * {@link formatEventRelativeWhen} ("Friday · All day"). Null when the event
 * has no readable start.
 */
export function formatEventStartsAt(
  event: EventWhenFields,
  now: Date = new Date(),
): string | null {
  if (eventTiming(event) !== "timed") {
    return formatEventRelativeWhen(event, now);
  }
  const start = parseInstant(event.start_time);
  if (!start) return null;
  return `${relativeDay(start, now)} at ${formatTimeOfDay(start)}`;
}

/** Which day a meeting is, as a line's owner: "tomorrow's", "today's", "Saturday's". */
export function formatEventDayOwner(
  event: EventWhenFields,
  now: Date = new Date(),
): string | null {
  const start =
    eventTiming(event) === "timed"
      ? parseInstant(event.start_time)
      : dayOf(event.start_date);
  if (!start) return null;
  const days = dayDelta(now, start);
  if (days === 0) return "today's";
  if (days === 1) return "tomorrow's";
  if (days > 1 && days < 7) {
    return `${start.toLocaleDateString(undefined, { weekday: "long" })}'s`;
  }
  return null;
}
