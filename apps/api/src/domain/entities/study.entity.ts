export type StudySessionStatus =
  'ACTIVE' | 'COMPLETED' | 'EXPIRED' | 'PAUSED_EXPIRED' | 'LOCATION_INVALID';

/**
 * A stretch one member studied alone, timed by Start and Stop (#8758).
 *
 * Rows from before 20261222211308 were made by the old timer, which ran inside
 * a study zone and paid points: they keep their `geofence_id`,
 * `points_awarded` and the statuses only that timer wrote (`EXPIRED`,
 * `PAUSED_EXPIRED`, `LOCATION_INVALID`), and their minutes still count.
 */
export interface StudySession {
  id: string;
  chapter_id: string;
  user_id: string;
  /** The zone an old session ran in; null on every session since. */
  geofence_id: string | null;
  status: StudySessionStatus;
  start_time: string;
  end_time: string | null;
  last_heartbeat_at: string;
  paused_at: string | null;
  /** The minutes the session counts for, written when it is stopped. */
  total_foreground_minutes: number;
  points_awarded: boolean;
  location_reject_streak: number;
  /** When it was taken off the member's hours, and by whom. */
  removed_at?: string | null;
  removed_by?: string | null;
  created_at: string;
}
