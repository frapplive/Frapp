import {
  eventDatedDays,
  eventIsDated,
  eventTimingFieldsOf,
  type EventTimingFields,
} from "@repo/validation";
import { eventRunsIntoToday } from "./event-when";
import { parseInstant } from "./instant";
import { localIsoDate } from "./local-date";

/**
 * Which calendar days an event sits on, for the Calendar's month and its Day
 * screen (#6098, `spec/behavior/events.md` § Dates, tentative and on the
 * calendar only).
 *
 * A timed event sits on the viewer's local day of its start. An all-day or
 * time-TBD event sits on each of its own days, read from its zone-free
 * `start_date` to its last day (`eventCoversDay`'s rule), never from its
 * stored instants, which are the saver's midnights and would land a member
 * in another zone a day early. Google Calendar and Apple Calendar draw a
 * multi-day event on every day it spans the same way.
 *
 * Shared by both apps (#7000): the phone's month and Day screens file by
 * {@link eventsByDay}, and web's agenda and its navigator's dots place a dated
 * event by {@link datedEventDays}.
 */

/**
 * The days (`YYYY-MM-DD`) an all-day or time-TBD event is on, first to last
 * (#6098), or null for a timed event, read off a loosely typed row (a list
 * row, a Realtime payload).
 */
export function datedEventDays(event: unknown): string[] | null {
  if (!event || typeof event !== "object") return null;
  const days = eventDatedDays(
    eventTimingFieldsOf(event as Record<string, unknown>),
  );
  return days.length > 0 ? days : null;
}

/** The `YYYY-MM-DD` days `event` sits on; none for a row that doesn't read. */
export function eventDayKeys(
  event: EventTimingFields & { start_time?: unknown },
): string[] {
  if (eventIsDated(event)) return eventDatedDays(event);
  const start = parseInstant(event.start_time);
  return start ? [localIsoDate(start)] : [];
}

/**
 * Events filed by day. Within a day the dated ones lead, as Google Calendar
 * lists the day's all-day events above its timed ones; each part keeps the
 * order `events` came in (start order, from `selectAllEventRows`).
 *
 * With `now`, a timed event that started before today and is still on (or
 * still takes check-ins) is filed under today too (#5879,
 * `eventRunsIntoToday`), where its check-in is, first among the timed ones
 * since it began first, as well as on the day it started: web's agenda
 * lists it the same way.
 */
export function eventsByDay<
  E extends EventTimingFields & { start_time?: unknown; end_time?: unknown },
>(events: readonly E[], now?: Date): Map<string, E[]> {
  const map = new Map<string, E[]>();
  const file = (event: E) => {
    const keys = eventDayKeys(event);
    if (now && eventRunsIntoToday(event, now)) keys.push(localIsoDate(now));
    for (const key of keys) {
      const list = map.get(key);
      if (list) list.push(event);
      else map.set(key, [event]);
    }
  };
  for (const event of events) if (eventIsDated(event)) file(event);
  for (const event of events) if (!eventIsDated(event)) file(event);
  return map;
}
