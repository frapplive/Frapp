export type EventAttendanceStatus = 'PRESENT' | 'EXCUSED' | 'ABSENT' | 'LATE';

export interface EventAttendance {
  id: string;
  event_id: string;
  user_id: string;
  status: EventAttendanceStatus;
  check_in_time: string | null;
  excuse_reason: string | null;
  marked_by: string | null;
  /**
   * The officer whose roll-call tick made this row (#6288), or null for a
   * member's own check-in and every other mark. Only such a row can be
   * unticked.
   */
  checked_in_by: string | null;
  /**
   * When a person set the row's current mark (`marked_by`). Null on a
   * member's own check-in, on the absence sweep's rows, on a roll-call tick
   * (its row is made by the tick, so `created_at` is its time) and on rows
   * marked before the column existed (#6449). Optional so a fixture, or a
   * row read before the column, still fits.
   */
  marked_at?: string | null;
  /**
   * The study time a host's Here gave (#8758), in minutes. Null when the
   * event's type counts no study hours, on a member's own check-in and on any
   * other mark. Optional so a fixture, or a row read before the column, still
   * fits.
   */
  study_minutes?: number | null;
  created_at: string;
}

/** The three marks an organizer sets on Take attendance (#6449). */
export type AttendanceMark = Exclude<EventAttendanceStatus, 'ABSENT'>;

/**
 * What one mark write did (RPC `set_event_attendance_mark`). `changed` is
 * false when the member already stood as asked, and then nothing was written:
 * no row, no points, no excuse. `attendance` is the member's row afterwards,
 * or null when they have none.
 */
export interface AttendanceMarkWrite {
  changed: boolean;
  attendance: EventAttendance | null;
  /** The mark approved the member's waiting excuse, so they are told. */
  excuse_approved: boolean;
}
