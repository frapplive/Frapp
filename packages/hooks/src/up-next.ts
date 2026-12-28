import {
  dayDelta,
  formatClockShort,
  formatDayHeading,
  parseInstant,
  parseInstantOrBareLocalNoon,
} from "@repo/formatting";
import {
  eventDatedPhase,
  eventIsDated,
  eventTimingFieldsOf,
  type EventTimingFields,
} from "@repo/validation";
import { records } from "./narrow";

/**
 * The viewer's next event (Up next over the channel list, `now-or-next.ts`),
 * and the words for a day and a due date.
 */

/**
 * A minimal shape. `GET /v1/events` has a response schema, and moving this
 * onto it is #4952.
 */
export interface UpNextEvent extends EventTimingFields {
  id: string;
  name: string;
  location: string | null;
  start_time: string;
  event_type_id: string | null;
}

/**
 * A non-empty string, or `null`. Length-checked, not trimmed like
 * `./narrow`'s `str()`: a whitespace-only event name the API accepted still
 * shows rather than being skipped for the next one (#2100).
 */
function str(row: Record<string, unknown>, key: string): string | null {
  const raw = row[key];
  return typeof raw === "string" && raw.length > 0 ? raw : null;
}

/** Soonest event whose start is still ahead of `now`. */
export function selectNextEvent(
  events: unknown,
  now: Date,
): UpNextEvent | null {
  const upcoming = records(events)
    .map((row) => {
      const id = str(row, "id");
      const name = str(row, "name");
      const startTime = str(row, "start_time");
      if (!id || !name || !startTime) return null;
      const start = parseInstant(startTime);
      if (!start) return null;
      const at = start.getTime();
      const shape = eventTimingFieldsOf(row);
      // An all-day or time-TBD event is next by its own days, not its
      // stored midnight (#6098): still ahead until its first day, then it's
      // under way rather than next.
      if (eventIsDated(shape)) {
        if (eventDatedPhase(shape, now) !== "before") return null;
      } else if (at < now.getTime()) return null;
      return {
        at,
        event: {
          id,
          name,
          location: str(row, "location"),
          start_time: startTime,
          event_type_id: str(row, "event_type_id"),
          ...shape,
        },
      };
    })
    .filter((entry): entry is { at: number; event: UpNextEvent } => !!entry);

  upcoming.sort((a, b) => a.at - b.at);
  return upcoming[0]?.event ?? null;
}

/**
 * The day in words, never abbreviated (owner, 2026-11-07): "Today",
 * "Tomorrow", a weekday inside the coming week ("Sunday"), else the full date
 * ("November 14", or "January 5, 2027" outside this year). `@repo/formatting`'s
 * `formatDayHeading`, which the calendar heads its days with, so both say a
 * day the same way.
 */
export function formatDayWord(at: Date, now: Date): string {
  return formatDayHeading(at, now) ?? "";
}

/** `formatDayWord` inside a line: "today", "yesterday", "Friday", "December 14". */
export function dayInLine(at: Date, now: Date): string {
  const day = formatDayWord(at, now);
  return /^(Today|Tomorrow|Yesterday)$/.test(day) ? day.toLowerCase() : day;
}

/** The day in words, then the clock time while it is inside the coming week. */
export function formatEventTime(startTime: string, now: Date): string {
  const start = parseInstant(startTime);
  if (!start) return "";
  const day = formatDayWord(start, now);
  const days = dayDelta(now, start);
  if (days < 0 || days >= 7) return day;
  const clock = start.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
  return `${day} ${clock}`;
}

/**
 * A task due date as an instant.
 *
 * `tasks.due_date` is a bare `YYYY-MM-DD`, which `new Date()` reads as UTC
 * **midnight** — the previous local day for everyone west of Greenwich. Fed to
 * the local-calendar `dayDelta`, that made every due date land one day
 * early: a task due Saturday painted `destructive` on Thursday for every US
 * user. Local noon is the fix the phone's `lib/more/service-hours.ts` already documents.
 *
 * A full timestamp is passed through untouched, because the chat `kind:"task"`
 * card can carry one and forcing `T12:00:00` onto it would produce `NaN`.
 */
function parseDueInstant(value: string): Date | null {
  // Bare YYYY-MM-DD at local noon (protected cluster) so no timezone shifts
  // the due date a day. Full timestamps pass through — appending T12:00:00
  // to one yields NaN.
  return parseInstantOrBareLocalNoon(value);
}

export function formatDueDate(dueDate: string, now: Date): string {
  const due = parseDueInstant(dueDate);
  if (!due) return "";
  const days = dayDelta(now, due);
  // A task due at a time (a full timestamp, #4003) is overdue from that
  // minute, and today it says when.
  const timed = dueDate.length > 10;
  if (days < 0 || (timed && due.getTime() <= now.getTime())) return "Overdue";
  if (days === 0)
    return timed ? `Due at ${formatClockShort(due)}` : "Due today";
  if (days === 1) return "Due tomorrow";
  return `Due ${formatDayWord(due, now)}`;
}
