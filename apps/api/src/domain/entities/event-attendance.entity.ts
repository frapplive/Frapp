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
  created_at: string;
}
