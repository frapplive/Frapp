import {
  MAX_CHECK_IN_OPENS_MINUTES,
  checkInWindowBounds,
  eventTakesAttendance,
} from '@repo/validation';
import type { IAttendanceRepository } from '#domain/repositories/attendance.repository.interface';
import type { EventAttendanceStatus } from '#domain/entities/event-attendance.entity';
import type { Event } from '#domain/entities/event.entity';
import type { EventService } from './event.service';
import { memberAttendance } from './event-role-targeting';

/**
 * A member's required events this semester and how each went for them
 * (`spec/behavior/activity.md` § Standing and § Required events).
 *
 * One rule, read twice: the standing counts these ("9 of 11"), and the
 * Calendar's Required filter lists them (#6449). Both go through
 * {@link readRequiredEvents} and {@link requiredEventMark}, so the count and
 * the list can't come apart.
 */

/**
 * How a required event went for the member, or `null` while it isn't held
 * against them yet: it hasn't happened, or its check-in is still open and
 * they haven't checked in.
 */
export type RequiredEventMark = EventAttendanceStatus | null;

/** One required event with the member's own mark on it. */
export interface RequiredEventOfMember {
  event: Event;
  status: RequiredEventMark;
  /**
   * Who set the mark, when a person did: an officer marking by hand, or
   * whoever decided the member's excuse. `null` for the member's own
   * check-in, for the absence sweep, and for a miss with no row yet.
   */
  marked_by: string | null;
}

/** How far ahead the read looks. */
export type RequiredEventsReach =
  /** As far as a check-in can already be open: all the standing can count. */
  | 'open_check_ins'
  /** Every required event still to come, for the list. */
  | 'all_upcoming';

/** Later than any event: the list's "no upper bound". */
const FAR_FUTURE = '9999-12-31T23:59:59.999Z';

/** Whether the event's check-in has closed by `now` (its times unparseable: no). */
function checkInClosed(event: Event, now: Date): boolean {
  const start = new Date(event.start_time);
  const end = new Date(event.end_time);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return false;
  }
  const { closesAt } = checkInWindowBounds(
    start,
    end,
    event.check_in_opens_minutes,
  );
  return closesAt.getTime() <= now.getTime();
}

/**
 * The member's mark on one required event.
 *
 * Present, late and excused stand as soon as they are written, before the
 * event starts included. Anything else is a miss once check-in has closed,
 * and nothing until then: an event still open for check-in is not held
 * against them.
 */
export function requiredEventMark(
  event: Event,
  row: { status: EventAttendanceStatus; marked_by: string | null } | undefined,
  now: Date,
): Pick<RequiredEventOfMember, 'status' | 'marked_by'> {
  if (
    row &&
    (row.status === 'PRESENT' ||
      row.status === 'LATE' ||
      row.status === 'EXCUSED')
  ) {
    return { status: row.status, marked_by: row.marked_by };
  }
  if (!checkInClosed(event, now)) return { status: null, marked_by: null };
  return { status: 'ABSENT', marked_by: row?.marked_by ?? null };
}

/**
 * The events that hold `userId` to them since the semester began (or since
 * they joined, if later), oldest first, each with their own mark.
 *
 * "Holds them" is the absence sweep's rule (`memberAttendance`), read with the
 * member as viewer, so an event that leaves them out is never among these.
 */
export async function readRequiredEvents(
  deps: {
    eventService: Pick<EventService, 'findByChapter'>;
    attendanceRepo: Pick<IAttendanceRepository, 'findByUserForEvents'>;
  },
  args: {
    chapterId: string;
    userId: string;
    member: { role_ids: readonly string[]; created_at: string } | null;
    alumniRoleId: string | null;
    /** The semester's start, or `null` when the chapter never rolled over. */
    since: Date | null;
    now: Date;
    reach: RequiredEventsReach;
  },
): Promise<RequiredEventOfMember[]> {
  const { chapterId, userId, member, alumniRoleId, since, now } = args;
  if (!member) return [];

  // Nothing from before they joined holds them, however the event reads.
  const joined = new Date(member.created_at);
  const from = [since, Number.isNaN(joined.getTime()) ? null : joined]
    .filter((date): date is Date => date !== null)
    .reduce<Date | null>(
      (latest, date) => (latest === null || date > latest ? date : latest),
      null,
    );

  // With the viewer, as Activity's Coming up reads them, so an event that
  // leaves the member out is never counted against them. The standing's
  // window reaches as far ahead as check-in can open, so an event checked in
  // to (or excused) before it starts counts at once.
  const events = await deps.eventService.findByChapter(chapterId, userId, {
    endsAfter: (from ?? new Date(0)).toISOString(),
    startsBefore:
      args.reach === 'all_upcoming'
        ? FAR_FUTURE
        : new Date(
            now.getTime() + MAX_CHECK_IN_OPENS_MINUTES * 60 * 1000,
          ).toISOString(),
  });
  const required = events.filter(
    (event) =>
      (from === null || new Date(event.start_time) > from) &&
      // Nobody can attend one that takes no attendance (#6098), so it
      // counts neither way.
      eventTakesAttendance(event) &&
      memberAttendance(event, member.role_ids, alumniRoleId, userId) ===
        'required',
  );
  if (required.length === 0) return [];

  const rows = await deps.attendanceRepo.findByUserForEvents(
    userId,
    required.map((event) => event.id),
  );
  const rowOf = new Map(rows.map((row) => [row.event_id, row]));
  return required.map((event) => ({
    event,
    ...requiredEventMark(event, rowOf.get(event.id), now),
  }));
}

/**
 * The standing's three numbers from the list: excused ones apart, the ones
 * not held against the member yet left out, and the rest counted, attended
 * when present or late.
 */
export function tallyRequiredEvents(
  list: readonly Pick<RequiredEventOfMember, 'status'>[],
): { required: number; attended: number; excused: number } {
  let required = 0;
  let attended = 0;
  let excused = 0;
  for (const { status } of list) {
    if (status === null) continue;
    if (status === 'EXCUSED') {
      excused += 1;
      continue;
    }
    required += 1;
    if (status === 'PRESENT' || status === 'LATE') attended += 1;
  }
  return { required, attended, excused };
}
