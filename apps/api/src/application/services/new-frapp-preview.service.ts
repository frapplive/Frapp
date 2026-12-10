import { Inject, Injectable } from '@nestjs/common';
import {
  NEW_FRAPP_PREVIEW_REPOSITORY,
  type INewFrappPreviewRepository,
} from '#domain/repositories/new-frapp-preview.repository.interface';

/** What an account sees of the new Frapp preview switch. */
export interface NewFrappPreviewState {
  /**
   * The account sees the "New Frapp" switch. True for every signed-in account
   * since 2026-12-10; kept because shipped phone builds draw the switch only
   * when it is true.
   */
  allowed: boolean;
  /** The switch is on: the account sees the new app. */
  on: boolean;
}

/**
 * The new Frapp preview switch (cutover Stage 0, #6443; `spec/ui/cutover.md`).
 *
 * Paul, 2026-12-10: every account can go back and forth between today's app
 * and the new Frapp until the flip, so he can gather feedback first. Until
 * then only accounts added by hand could. An account with no row reads as off;
 * its first press adds the row. Removed at the cutover sweep (#6440).
 */
@Injectable()
export class NewFrappPreviewService {
  constructor(
    @Inject(NEW_FRAPP_PREVIEW_REPOSITORY)
    private readonly previews: INewFrappPreviewRepository,
  ) {}

  async state(userId: string): Promise<NewFrappPreviewState> {
    const row = await this.previews.findByUser(userId);
    return { allowed: true, on: row?.switched_on ?? false };
  }

  async set(userId: string, on: boolean): Promise<NewFrappPreviewState> {
    // Setting it to what it already is writes nothing, so `switched_at` stays
    // when the switch last changed, and turning off an account that never
    // turned it on adds no row.
    const current = await this.previews.findByUser(userId);
    if ((current?.switched_on ?? false) === on) {
      return { allowed: true, on };
    }
    const row = await this.previews.setSwitchedOn(userId, on);
    return { allowed: true, on: row.switched_on };
  }
}
