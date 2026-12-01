import type { NewFrappPreview } from '../entities/new-frapp-preview.entity';

export const NEW_FRAPP_PREVIEW_REPOSITORY = 'NEW_FRAPP_PREVIEW_REPOSITORY';

/**
 * The new Frapp preview allowlist and switch (`new_frapp_preview`, #6443).
 * There is no insert: rows are added by hand on staging (`spec/ui/cutover.md`).
 */
export interface INewFrappPreviewRepository {
  /** The caller's allowlist row, or null when they aren't on the allowlist. */
  findByUser(userId: string): Promise<NewFrappPreview | null>;
  /**
   * Turn the switch on or off for an account already on the allowlist.
   * Answers null, and writes nothing, when the account has no row.
   */
  setSwitchedOn(
    userId: string,
    switchedOn: boolean,
  ): Promise<NewFrappPreview | null>;
}
