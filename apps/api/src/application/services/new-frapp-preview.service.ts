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
 * on staging) sees the switch or can set it. Everyone else reads
 * `{ allowed: false, on: false }` and gets 403 on a write, so the new app stays
 * invisible to members until the flip. Removed at the cutover sweep (#6440).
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
    const row = await this.previews.setSwitchedOn(userId, on);
    if (!row) {
      throw new ForbiddenException({
        code: 'new_frapp.not_allowed',
        message: 'This account can’t preview the new Frapp.',
      });
    }
    return { allowed: true, on: row.switched_on };
  }
}
