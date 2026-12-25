import type { LakeChapterWeek, LakeState } from '#domain/entities';

export const LAKE_STATE_REPOSITORY = 'LAKE_STATE_REPOSITORY';

/**
 * What the nightly count asks the database, across every chapter. Whatever
 * counts people leaves `team` out. Both throw when the database gives no
 * answer, so a failure is never taken for a zero.
 */
export interface ILakeStateRepository {
  /** How each chapter stands, and every deleted account. */
  readState(team: string[]): Promise<LakeState>;
  /** What each chapter's people did in every week since the one that holds `from` (`YYYY-MM-DD`). */
  readWeeks(from: string, team: string[]): Promise<LakeChapterWeek[]>;
}
