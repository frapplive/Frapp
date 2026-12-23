/** Every week from the week it was set, or one amount by a date. */
export type StudyRequirementKind = 'weekly' | 'once';

/**
 * The study hours one member owes (#8758), set by whoever manages study hours
 * and seen by them and the member only. A change of amount ends one row
 * (`ends_on`) and starts another, so a past week reads what was owed then.
 */
export interface StudyHourRequirement {
  id: string;
  chapter_id: string;
  user_id: string;
  minutes: number;
  kind: StudyRequirementKind;
  /** `YYYY-MM-DD`, the Sunday of the week it was set in. Hours count from it. */
  starts_on: string;
  /** `once`: the last day to get them done, `YYYY-MM-DD`. */
  due_on: string | null;
  /** The Sunday it stopped holding, or null while it holds. */
  ends_on: string | null;
  set_by: string | null;
  created_at: string;
  updated_at: string;
}

/** A session that counts, as `study_hours_entries` returns it. */
export interface StudyHoursEntry {
  /** At an event, where a host marked them, or alone on the timer. */
  kind: 'hosted' | 'alone';
  /** The attendance row's id, or the study session's. */
  id: string;
  user_id: string;
  event_id: string | null;
  /** The event's name; null for time alone. */
  name: string | null;
  location: string | null;
  starts_at: string;
  ends_at: string | null;
  minutes: number;
  marked_by: string | null;
  /**
   * Whether it can be taken off: time alone, unless the old timer paid points
   * for it, which would stay behind.
   */
  removable: boolean;
}

/** Each member's study in a window, as `study_hours_totals` returns it. */
export interface StudyHoursTotals {
  /** Events at which someone earned hours. */
  hosted_sessions: number;
  members: { user_id: string; sessions: number; minutes: number }[];
}
