import type {
  StudyHourRequirement,
  StudyHoursEntry,
  StudyHoursTotals,
  StudyRequirementKind,
} from '../entities/study-hour-requirement.entity';
import type { StudySession } from '../entities/study.entity';

export const STUDY_SESSION_REPOSITORY = 'STUDY_SESSION_REPOSITORY';

/** The solo timer's sessions (#8758). A session taken off is never returned. */
export interface IStudySessionRepository {
  findActiveByUserAndChapter(
    userId: string,
    chapterId: string,
  ): Promise<StudySession | null>;
  findById(id: string, chapterId: string): Promise<StudySession | null>;
  /** Newest first. */
  findByUserAndChapter(
    userId: string,
    chapterId: string,
  ): Promise<StudySession[]>;
  create(data: Partial<StudySession>): Promise<StudySession>;
  /**
   * Stops a running session with the minutes it earned. `null` when another
   * request stopped it first, whose minutes then stand.
   */
  finish(
    id: string,
    chapterId: string,
    finish: { end_time: string; minutes: number },
  ): Promise<StudySession | null>;
  /** Takes a stopped session off, keeping its row. False when it was already. */
  remove(
    id: string,
    chapterId: string,
    removal: { removed_by: string; removed_at: string },
  ): Promise<boolean>;
}

export const STUDY_HOURS_REPOSITORY = 'STUDY_HOURS_REPOSITORY';

/** A stretch of time: from `from` up to, not including, `to`. */
export interface StudyWindow {
  from: Date | null;
  to: Date | null;
  /** The reader's: where the day of an event set by day begins. */
  timeZone: string;
}

/** What counts, and who owes it (#8758; migration 20261222211308). */
export interface IStudyHoursRepository {
  /** Every session that counts, newest first (RPC `study_hours_entries`). */
  entries(
    chapterId: string,
    window: StudyWindow,
    userIds?: readonly string[],
  ): Promise<StudyHoursEntry[]>;
  /** Each member's sessions and minutes (RPC `study_hours_totals`). */
  totals(chapterId: string, window: StudyWindow): Promise<StudyHoursTotals>;
  /**
   * What members were set to owe: those standing in the week that starts on
   * `week`, or every one there has been, ended ones included.
   */
  requirements(
    chapterId: string,
    filter: { userId?: string; week?: string },
  ): Promise<StudyHourRequirement[]>;
  /** The ids whose hours changed (RPC `set_study_hour_requirements`). */
  setRequirements(
    chapterId: string,
    set: {
      userIds: readonly string[];
      minutes: number;
      kind: StudyRequirementKind;
      dueOn: string | null;
      week: string;
      /** The setter's day: a one-time amount due before it is over. */
      today: string;
      setBy: string;
    },
  ): Promise<string[]>;
  /** False when nothing was standing (RPC `end_study_hour_requirement`). */
  endRequirement(
    chapterId: string,
    userId: string,
    week: string,
  ): Promise<boolean>;
}
