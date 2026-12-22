import type {
  AttendanceMark,
  AttendanceMarkWrite,
  EventAttendance,
} from '../entities/event-attendance.entity';

export const ATTENDANCE_REPOSITORY = 'ATTENDANCE_REPOSITORY';

export interface IAttendanceRepository {
  findByEvent(eventId: string): Promise<EventAttendance[]>;
  findByEventAndUser(
    eventId: string,
    userId: string,
  ): Promise<EventAttendance | null>;
  /**
   * One member's rows for many events, in one read. Events with no row for
   * the member are simply absent from the result.
   */
  findByUserForEvents(
    userId: string,
    eventIds: readonly string[],
  ): Promise<EventAttendance[]>;
  /**
   * Every row for many events, in one read: Activity's count of who has
   * checked in to the events a member made (#4792).
   */
  findByEvents(eventIds: readonly string[]): Promise<EventAttendance[]>;
  /** Whether a mark at any of these events gave study time (#8758). */
  anyStudyMinutes(eventIds: readonly string[]): Promise<boolean>;
  createMany(data: Partial<EventAttendance>[]): Promise<EventAttendance[]>;
  update(id: string, data: Partial<EventAttendance>): Promise<EventAttendance>;
  /**
   * Atomically insert the attendance row and award the event's ATTENDANCE
   * points in a single DB transaction (RPC `check_in_event`). Returns null when
   * the member is already checked in (the unique (event_id, user_id) index wins
   * the race), which the caller maps to a 409 Conflict.
   */
  checkInAtomic(
    eventId: string,
    userId: string,
    chapterId: string,
    checkInTime: string,
    pointValue: number,
    eventName: string,
  ): Promise<EventAttendance | null>;
  /**
   * A roll-call tick (#6288, RPC `roll_call_check_in`): `checkInAtomic`'s
   * write, with the officer recorded in `checked_in_by` and `marked_by`.
   * Null when the member already has a row.
   */
  rollCallCheckInAtomic(
    eventId: string,
    userId: string,
    chapterId: string,
    checkInTime: string | null,
    pointValue: number,
    eventName: string,
    checkedInBy: string,
  ): Promise<EventAttendance | null>;
  /**
   * Undoes a roll-call tick (RPC `undo_roll_call_check_in`): removes the row
   * when a tick made it and it is still PRESENT, and writes the inverse of
   * the member's attendance points for the event, in one transaction. False
   * when there was no such row.
   */
  undoRollCallCheckIn(
    eventId: string,
    userId: string,
    chapterId: string,
    eventName: string,
  ): Promise<boolean>;
  /**
   * Sets or clears (`status` null) one organizer's mark (#6449, RPC
   * `set_event_attendance_mark`): the row, the event's points and the
   * member's excuse move in one transaction, under the row's lock, so two
   * writers for one member never pay twice. Here and Late earn `pointValue`
   * once; Excused and no mark take back what the member's attendance for the
   * event earned. `checkInTime` is stamped only on a new PRESENT row.
   */
  setMarkAtomic(mark: AttendanceMarkArgs): Promise<AttendanceMarkWrite>;
  /**
   * "Mark all here" (RPC `mark_event_attendance_here`): PRESENT for each of
   * `userIds` who has no mark yet (no row, or the absence sweep's), in one
   * transaction. The ids marked now; anyone already marked is left out.
   */
  markHereAtomic(mark: AttendanceMarkHereArgs): Promise<string[]>;
}

/** What {@link IAttendanceRepository.setMarkAtomic} writes. */
export interface AttendanceMarkArgs {
  eventId: string;
  userId: string;
  chapterId: string;
  /** The mark to set, or null to clear the one that stands. */
  status: AttendanceMark | null;
  markedBy: string;
  pointValue: number;
  eventName: string;
  /** Now while check-in is open, else null (a late mark is no check-in). */
  checkInTime: string | null;
  /**
   * A clear leaves the row the absence sweep would have written (ABSENT, no
   * marker) instead of none: for a member the event requires, once check-in
   * has closed and the sweep has passed. Ignored when a mark is set.
   */
  absentWhenCleared: boolean;
  /**
   * Leave an ABSENT another person set as it is: for an organizer without
   * `events:update`, who may not reverse an officer's decision. The write
   * then answers `changed: false` with that row.
   */
  keepOthersAbsent: boolean;
  /** The study time a Here or Late gives (#8758), or null for none. */
  studyMinutes: number | null;
}

/** What {@link IAttendanceRepository.markHereAtomic} writes. */
export type AttendanceMarkHereArgs = Omit<
  AttendanceMarkArgs,
  'userId' | 'status' | 'absentWhenCleared' | 'keepOthersAbsent'
> & { userIds: readonly string[] };
