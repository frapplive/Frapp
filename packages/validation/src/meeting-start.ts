import { checkInOpenAt, checkInWindowBounds } from "./check-in-window";
import {
  eventIsDated,
  eventTimingFieldsOf,
  type EventTimingFields,
} from "./event-timing";

/**
 * Which meeting a set of minutes starts on (`spec/behavior/meetings.md`
 * § Writing minutes by hand, § Recording in the app). Every set of minutes
 * belongs to an event (#4935), so starting them, on the web's New minutes or
 * the phone's +, first picks one. Pure: no React, no query.
 */

/** The fields this module reads off an event row. */
export type MeetingEventLike = {
  id: string;
  name: string;
  start_time: string;
  end_time?: string | null;
  check_in_opens_minutes?: number | null;
} & EventTimingFields;

/** The name a meeting gets when the officer types none (#5219). */
export const DEFAULT_MEETING_NAME = "Chapter meeting";

/**
 * How long a meeting made by the phone's + runs before anyone changes it,
 * the same hour web's New minutes gives a meeting with no end typed.
 */
export const NEW_MEETING_MINUTES = 60;

/**
 * A Standards hearing has no minutes in Frapp: it is never recorded and never
 * drafted, and its minutes are written by hand outside Frapp (§ Standards
 * meetings). The phone's + neither picks nor lists an event whose name reads
 * as one, so one tap can't land on a hearing.
 */
const HEARING_NAME = /\bstandards?\b|\bhearing\b|\bj[- ]?board\b/i;

export function looksLikeHearing(name: string): boolean {
  return HEARING_NAME.test(name);
}

/**
 * Whether `event`'s check-in window is open at `now`: the meeting is on. An
 * all-day, time-TBD or calendar-only event is never the meeting in the room
 * (#6098): its window is a whole day, and minutes belong to a meeting.
 */
export function meetingIsOn(event: MeetingEventLike, now: number): boolean {
  if (eventIsDated(event) || event.calendar_only) return false;
  const start = new Date(event.start_time);
  const end = new Date(event.end_time ?? "");
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return false;
  }
  // "On" is its check-in window, as the live-meeting card reads it.
  const { opensAt, closesAt } = checkInWindowBounds(
    start,
    end,
    event.check_in_opens_minutes,
  );
  return opensAt.getTime() <= now && now <= closesAt.getTime();
}

/**
 * The meeting New minutes opens on (#5219): one on now, else the newest one
 * that has started and has no minutes. Null when every recent one has them.
 */
export function likelyMeeting<T extends MeetingEventLike>(
  events: readonly T[],
  withMinutes: ReadonlySet<string>,
  now: number,
): T | null {
  // A dated or calendar-only event is no meeting to take minutes on.
  const open = events.filter(
    (event) =>
      !withMinutes.has(event.id) &&
      !eventIsDated(event) &&
      !event.calendar_only,
  );
  const on = open.find((event) => meetingIsOn(event, now));
  if (on) return on;
  return (
    open
      .filter((event) => Date.parse(event.start_time) <= now)
      .sort((a, b) => Date.parse(b.start_time) - Date.parse(a.start_time))[0] ??
    null
  );
}

/**
 * The meeting in the room now, as the phone's Record meeting and New minutes
 * read it (#5287): one whose check-in window is open. Of two, the one whose
 * start is nearest now, so the meeting about to start beats the one that
 * just ended within its grace, and a short meeting beats an all-day event
 * whose window spans it. Never a hearing.
 *
 * Null means nothing on the calendar is in the room right now. Whether the
 * meeting already has minutes is the caller's to say.
 */
export function meetingInTheRoom<T extends MeetingEventLike>(
  events: readonly T[],
  now: number,
): T | null {
  const distance = (event: T) => Math.abs(Date.parse(event.start_time) - now);
  return (
    events
      .filter(
        (event) => !looksLikeHearing(event.name) && meetingIsOn(event, now),
      )
      .sort((a, b) => distance(a) - distance(b))[0] ?? null
  );
}

/** The fields {@link liveMeetingFor} reads off an event row. */
export type LiveMeetingEvent = {
  id: string;
  name: string;
  start_time: string;
  end_time: string;
  check_in_opens_minutes?: number | null;
  created_by?: string | null;
} & Record<string, unknown>;

/**
 * The event the viewer runs that is on now and has no minutes they can see
 * (#5219): they created it, its check-in window is open, and it isn't one
 * they waved off. The newest start wins when two overlap.
 */
export function liveMeetingFor<T extends LiveMeetingEvent>(
  events: readonly T[],
  viewerId: string,
  withMinutes: ReadonlySet<string>,
  dismissed: ReadonlySet<string>,
  now: number,
): T | null {
  let best: T | null = null;
  for (const event of events) {
    if (event?.created_by !== viewerId) continue;
    if (withMinutes.has(event.id) || dismissed.has(event.id)) continue;
    // An all-day, time-TBD or calendar-only event is never a meeting on now
    // (#6098): its stored times are midnights.
    const shape = eventTimingFieldsOf(event);
    if (eventIsDated(shape) || shape.calendar_only) continue;
    const start = new Date(event.start_time);
    const end = new Date(event.end_time);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) continue;
    if (!checkInOpenAt(start, end, event.check_in_opens_minutes, now)) {
      continue;
    }
    if (!best || Date.parse(best.start_time) < start.getTime()) best = event;
  }
  return best;
}
