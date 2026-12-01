import { ForbiddenException, Inject, Injectable } from '@nestjs/common';
import {
  NEW_FRAPP_PREVIEW_REPOSITORY,
  type INewFrappPreviewRepository,
} from '#domain/repositories/new-frapp-preview.repository.interface';

/** What an account sees of the new Frapp preview switch. */
export interface NewFrappPreviewState {
  /** On the allowlist: the account sees the "New Frapp" switch. */
  allowed: boolean;
  /** The switch is on: the account sees the new app. Always false when not allowed. */
  on: boolean;
}

/**
 * The new Frapp preview switch (cutover Stage 0, #6443; `spec/ui/cutover.md`).
 *
 * Only an account on the allowlist (a `new_frapp_preview` row, added by hand
 * on staging) sees the switch or can turn it on. Everyone else reads
 * `{ allowed: false, on: false }` and gets 403 for turning it on, so the new
 * app stays invisible to members until the flip. Turning it off is never
 * refused: an account taken off the allowlist while its app still shows the
 * new Frapp has to be able to leave. Removed at the cutover sweep (#6440).
 */
@Injectable()
export class NewFrappPreviewService {
  constructor(
    @Inject(NEW_FRAPP_PREVIEW_REPOSITORY)
    private readonly previews: INewFrappPreviewRepository,
  ) {}

  async state(userId: string): Promise<NewFrappPreviewState> {
    const row = await this.previews.findByUser(userId);
    return row
      ? { allowed: true, on: row.switched_on }
      : { allowed: false, on: false };
  }

  async set(userId: string, on: boolean): Promise<NewFrappPreviewState> {
    // Setting it to what it already is writes nothing, so `switched_at` stays
    // when the switch last changed.
    const current = await this.previews.findByUser(userId);
    if (current && current.switched_on === on) {
      return { allowed: true, on };
    }
    const row = current ? await this.previews.setSwitchedOn(userId, on) : null;
    if (!row) {
      // No row: off is already this account's answer, and nothing is written.
      if (!on) return { allowed: false, on: false };
      throw new ForbiddenException({
        code: 'new_frapp.not_allowed',
        message: 'This account can’t preview the new Frapp.',
      });
    }
    return { allowed: true, on: row.switched_on };
  }
}
