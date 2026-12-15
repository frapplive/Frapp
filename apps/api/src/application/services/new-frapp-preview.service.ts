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
  /**
   * The preview switch as phone builds from before #8023 read it: on only
   * once the account turned it on.
   */
  on: boolean;
  /** The account has closed the new Frapp's first-time notice (#6484). */
  notice_seen: boolean;
  /**
   * The account sees the new look (#8023): its pick, or the new look when it
   * hasn't picked. What web and the phone read since the default flipped.
   */
  new_look: boolean;
  /** The account has closed the one-time "new look" notice (#8023). */
  announcement_seen: boolean;
}

/** One write to the switch: any of its parts. */
export interface NewFrappPreviewChange {
  /** The account's pick of look, written to both `on` and `new_look`. */
  on?: boolean;
  /** Only ever true: a seen notice is never unseen. */
  notice_seen?: true;
  /** Only ever true, as `notice_seen`. */
  announcement_seen?: true;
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
 *
 * Paul, 2026-12-15 (#8023): the new look is every account's default, on the
 * phone and on web, with a way back. `new_look` is that default: the
 * account's pick, or true when it has none. `on` keeps its old reading
 * (off until turned on) for the phone builds already installed, so they
 * aren't moved until they take the update. A press writes both, so the
 * latest pick holds wherever it was made. The one-time notice that the look
 * changed is `announcement_seen`.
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
    // Setting the switch to what it already is writes nothing, so each
    // time stays when its column last changed, and turning off an account
    // that never turned it on adds no row. Each column is compared with its
    // own default: off for `switched_on`, the new look for `new_look`.
    if (change.on !== undefined) {
      const look = {
        ...((row?.switched_on ?? false) !== change.on
          ? { switched_on: change.on }
          : {}),
        ...((row?.new_look ?? true) !== change.on
          ? { new_look: change.on }
          : {}),
      };
      if (Object.keys(look).length > 0) {
        row = await this.previews.setLook(userId, look);
      }
    }
    // Marked once: a second close keeps the first one's time.
    if (change.notice_seen === true && !row?.notice_seen_at) {
      row = await this.previews.markNoticeSeen(userId);
    }
    if (change.announcement_seen === true && !row?.announcement_seen_at) {
      row = await this.previews.markAnnouncementSeen(userId);
    }
    return toState(row);
  }
}

function toState(row: NewFrappPreview | null): NewFrappPreviewState {
  return {
    allowed: true,
    on: row?.switched_on ?? false,
    notice_seen: Boolean(row?.notice_seen_at),
    new_look: row?.new_look ?? true,
    announcement_seen: Boolean(row?.announcement_seen_at),
  };
}
