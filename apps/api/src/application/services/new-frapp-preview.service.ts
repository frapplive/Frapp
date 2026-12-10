import { Inject, Injectable } from '@nestjs/common';
import {
  NEW_FRAPP_PREVIEW_REPOSITORY,
  type INewFrappPreviewRepository,
} from '#domain/repositories/new-frapp-preview.repository.interface';
import type { NewFrappPreview } from '#domain/entities/new-frapp-preview.entity';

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
  /** The account has closed the new Frapp's first-time notice (#6484). */
  notice_seen: boolean;
}

/** One write to the switch: either half, or both. */
export interface NewFrappPreviewChange {
  on?: boolean;
  /** Only ever true: a seen notice is never unseen. */
  notice_seen?: true;
}

/**
 * The new Frapp preview switch (cutover Stage 0, #6443; `spec/ui/cutover.md`).
 *
 * Paul, 2026-12-10: every account can go back and forth between today's app
 * and the new Frapp until the flip, so he can gather feedback first. Until
 * then only accounts added by hand could. An account with no row reads as off;
 * its first press adds the row. The first time an account arrives in the new
 * Frapp it is shown a short notice, once per account (#6484), recorded here
 * as `notice_seen`. Removed at the cutover sweep (#6440).
 */
@Injectable()
export class NewFrappPreviewService {
  constructor(
    @Inject(NEW_FRAPP_PREVIEW_REPOSITORY)
    private readonly previews: INewFrappPreviewRepository,
  ) {}

  async state(userId: string): Promise<NewFrappPreviewState> {
    return toState(await this.previews.findByUser(userId));
  }

  async set(
    userId: string,
    change: NewFrappPreviewChange,
  ): Promise<NewFrappPreviewState> {
    let row = await this.previews.findByUser(userId);
    // Setting the switch to what it already is writes nothing, so
    // `switched_at` stays when the switch last changed, and turning off an
    // account that never turned it on adds no row.
    if (change.on !== undefined && (row?.switched_on ?? false) !== change.on) {
      row = await this.previews.setSwitchedOn(userId, change.on);
    }
    // Marked once: a second close keeps the first one's time.
    if (change.notice_seen === true && !row?.notice_seen_at) {
      row = await this.previews.markNoticeSeen(userId);
    }
    return toState(row);
  }
}

function toState(row: NewFrappPreview | null): NewFrappPreviewState {
  return {
    allowed: true,
    on: row?.switched_on ?? false,
    notice_seen: Boolean(row?.notice_seen_at),
  };
}
