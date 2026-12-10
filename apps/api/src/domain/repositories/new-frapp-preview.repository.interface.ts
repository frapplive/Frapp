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
  /** Turn the switch on or off, adding the account's row if it has none. */
  setSwitchedOn(userId: string, switchedOn: boolean): Promise<NewFrappPreview>;
  /**
   * Record that the account closed the first-time notice (#6484), adding its
   * row if it has none. Never touches the switch.
   */
  markNoticeSeen(userId: string): Promise<NewFrappPreview>;
}
