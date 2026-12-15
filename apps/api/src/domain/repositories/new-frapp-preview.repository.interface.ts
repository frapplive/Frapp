import type { NewFrappPreview } from '../entities/new-frapp-preview.entity';

export const NEW_FRAPP_PREVIEW_REPOSITORY = 'NEW_FRAPP_PREVIEW_REPOSITORY';

/**
 * The new Frapp preview switch (`new_frapp_preview`, #6443). Since 2026-12-10
 * every signed-in account may preview the new Frapp; a row is the account's
 * switch, added the first time it presses it (`spec/ui/cutover.md`).
 */
export interface INewFrappPreviewRepository {
  /** The caller's switch row, or null when they have never pressed it. */
  findByUser(userId: string): Promise<NewFrappPreview | null>;
  /**
   * Write the account's pick of look, adding its row if it has none: the
   * preview switch (`switched_on`, read by shipped phone builds) and the pick
   * under the new default (`new_look`, #8023). Each column given is written
   * with its own time; one left out is untouched.
   */
  setLook(
    userId: string,
    look: { switched_on?: boolean; new_look?: boolean },
  ): Promise<NewFrappPreview>;
  /**
   * Record that the account closed the first-time notice (#6484), adding its
   * row if it has none. Never touches the switch.
   */
  markNoticeSeen(userId: string): Promise<NewFrappPreview>;
  /**
   * Record that the account closed the one-time "new look" notice (#8023),
   * adding its row if it has none. Never touches the look.
   */
  markAnnouncementSeen(userId: string): Promise<NewFrappPreview>;
}
