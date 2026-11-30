import { checkInWindowBounds } from "./check-in-window";
import {
  eventDatedPhase,
  eventTakesAttendance,
  type EventTimingFields,
} from "./event-timing";
import {
  eventAttendanceFor,
  type EventAttendanceFields,
} from "./event-attendance";

/**
 * Where an event stands for its page, both apps (Paul, 2026-11-22: "why is
 * the attendance fully out to see right off the bat for an event a month in
 * the future?"). The page follows the event's clock:
 *
 * - `upcoming` until check-in opens: when, where and who's coming. No roster,
 *   nothing to mark, because nothing can be marked yet.
 * - `live` while check-in is open (its opening through the end's grace):
 *   the check-in card on top, and the roster fills as people check in.
 * - `past` once check-in has closed: the record and the minutes first.
 *
 * The boundaries are the server's own window (`checkInWindowBounds`), so the
 * roster appears at the instant a check-in can first be accepted. Times that
 * don't parse read as `upcoming`, the phase that shows the least.
 *
 * An event that takes no attendance (on the calendar only, or time TBD) is
 * never `live`: there is no check-in to lead with. Such an event that is
 * dated is upcoming until its last day ends and past after it, by the
 * viewer's own days; a calendar-only timed one is past after its end. An
 * all-day event that takes attendance follows its check-in window like any
 * other, across its days (#6098). Pass the event as `shape` for that.
 */
export type EventPagePhase = "upcoming" | "live" | "past";

export function eventPagePhase(
  start: unknown,
  end: unknown,
  opensMinutes: unknown,
  now: number,
  shape?: EventTimingFields,
): EventPagePhase {
  if (shape) {
    const dated = eventDatedPhase(shape, new Date(now));
    if (dated !== null && !eventTakesAttendance(shape)) {
      return dated === "after" ? "past" : "upcoming";
    }
    if (!eventTakesAttendance(shape)) {
      const to = typeof end === "string" ? new Date(end) : null;
      return to && !Number.isNaN(to.getTime()) && now > to.getTime()
        ? "past"
        : "upcoming";
    }
  }
  const from = typeof start === "string" ? new Date(start) : null;
  const to = typeof end === "string" ? new Date(end) : null;
  if (!from || !to) return "upcoming";
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
    return "upcoming";
  }
  const { opensAt, closesAt } = checkInWindowBounds(from, to, opensMinutes);
  if (now < opensAt.getTime()) return "upcoming";
  if (now <= closesAt.getTime()) return "live";
  return "past";
}

/** A member as the invite list reads one: who, and which roles they hold. */
export interface EventInviteCandidate {
  user_id: string;
  role_ids?: readonly string[] | null;
  /** An alumnus is held to an event only when one of their roles is named. */
  is_alumni?: boolean | null;
}

/**
 * The members an event invites (required or optional by the role rule,
 * `eventAttendanceFor`), in the order given, with the server's alumni rule
 * (`holdsTo` in the API's attendance service): an alumnus counts only when a
 * role of theirs is set apart, since the event's default doesn't reach them
 * (they can't check in, and the sweep never marks them). The page's Who's
 * coming list and headcount, and the roster's rows, read this one list, so
 * "15 people" on the page and the roster under it never disagree.
 */
export function eventInvitees<T extends EventInviteCandidate>(
  event: EventAttendanceFields,
  members: readonly T[],
): T[] {
  return members.filter((member) => {
    const attendance = eventAttendanceFor(
      event,
      member.role_ids ?? [],
      member.user_id,
    );
    if (attendance.status === "not_invited") return false;
    return attendance.byRole || member.is_alumni !== true;
  });
}

/**
 * The words the event page says the same way on both apps
 * (`spec/behavior/events.md` § Event page).
 */
export const EVENT_PAGE_COPY = {
  /** The viewer's chip in the state line when the event requires them. */
  required: "Required",
  /** Before "Can't make it?", in the Who's coming row. */
  youreRequired: "You're required",
  cantMakeIt: "Can't make it?",
  people: (count: number) => (count === 1 ? "1 person" : `${count} people`),
  /** The roster's heading count, live and after. */
  checkedIn: (here: number, of: number) => `${here} of ${of} checked in`,
  came: (here: number, of: number) => `${here} of ${of} came`,
  /** The roster's view switch, live and after. */
  filterAll: "All",
  filterHere: (phase: EventPagePhase) =>
    phase === "past" ? "Came" : "Checked in",
  filterNotHere: (phase: EventPagePhase) =>
    phase === "past" ? "Didn't come" : "Not here",
  notHere: "Not here",
  showAll: (count: number) => `Show all ${count}`,
  showFewer: "Show fewer",
  /** The officer's check-in control once check-in opens (#6288). */
  takeRollCall: "Take roll call",
  /** The code screen, under Take roll call on the phone. */
  showCheckInCode: "Show check-in code",
  /** A roster row's tick, read aloud. */
  isHere: (name: string) => `${name} is here`,
} as const;
