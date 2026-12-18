export const MEMBER_NUDGE_REPOSITORY = 'MEMBER_NUDGE_REPOSITORY';

/**
 * What is left of `member_nudges` (#4781) now that the feature is out (Paul,
 * 2026-12-18; epic #4777 keeps the idea): the two cleanups that keep the
 * privacy promise for words the AI wrote on cards that were showing when it
 * went (`spec/behavior/ai.md` § Nudges). Nothing creates a card any more.
 * Deleting an account deletes a person's rows in `anonymize_user`.
 */
export interface IMemberNudgeRepository {
  /**
   * The member answered No on the AI sheet: their showing cards with words
   * the model wrote go, in every chapter. Closed rows hold no words and stay.
   * Safe to run twice.
   */
  deleteWrittenByUser(userId: string): Promise<void>;
  /**
   * Closes every showing card, in every chapter, as `expired`, deleting its
   * words in the same write (the table's check holds a closed row to none).
   * No card can show any more, so none waits for its time to pass. Returns
   * how many it closed.
   */
  closeAllShowing(now: string): Promise<number>;
}
