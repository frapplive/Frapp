import { Inject, Injectable } from '@nestjs/common';
import { canChangeMessageFlag, type ChatMessageFlag } from '@repo/validation';
import { CHAT_MESSAGE_REPOSITORY } from '#domain/repositories/chat.repository.interface';
import type { IChatMessageRepository } from '#domain/repositories/chat.repository.interface';
import type { ChatMessage } from '#domain/entities/chat.entity';
import { ChannelAccessService } from './channel-access.service';
import {
  redactDeletedMessage,
  type MaskedChatMessage,
} from './chat-block-mask';
import { ChatMessageReadService } from './chat-message-read.service';
import {
  ConflictError,
  InvalidInputError,
  NotAllowedError,
} from '#domain/errors/domain-error';

const MAX_PINNED_MESSAGES = 50;

/** Pins and flags on a message. */
@Injectable()
export class ChatMarkService {
  constructor(
    @Inject(CHAT_MESSAGE_REPOSITORY)
    private readonly messageRepo: IChatMessageRepository,
    private readonly channelAccess: ChannelAccessService,
    private readonly chatMessageReads: ChatMessageReadService,
  ) {}

  // ── Flags (#3921) ────────────────────────────────────────────────────

  /**
   * Put `flag` on a message, or replace the one it carries.
   *
   * Anyone who can read the channel may flag a message that has none; once it
   * is flagged, only its sender, whoever added the flag, or a
   * `channels:manage` holder may replace it (`canChangeMessageFlag` in
   * `@repo/validation`, which the clients share). Authorized as a `flag`, a
   * `modify`: a flag adds no content, so a member in a read-only channel
   * may still flag (spec/behavior/chat/README.md § Message flags), but the
   * audit log takes none, since a flag there would raise its Important strip
   * over the chapter's record (#3909).
   *
   * The write is a compare-and-set on the flag and flagger the check was made
   * against, and on the message still being live, so two members flagging the
   * same unflagged message at once cannot both win, and the loser, who may
   * not be allowed to replace the winner's flag, gets a 409 rather than
   * silently overwriting it. A delete that lands mid-request is a 409 too.
   *
   * The answer is masked for the caller like any message read, since the
   * caller may have blocked the sender.
   */
  async setMessageFlag(
    messageId: string,
    chapterId: string,
    userId: string,
    hasManagePermission: boolean,
    flag: ChatMessageFlag,
  ): Promise<MaskedChatMessage> {
    const message = await this.channelAccess.assertMessageAccess(
      messageId,
      chapterId,
      userId,
      'flag',
    );
    if (message.is_deleted) {
      throw new InvalidInputError('Cannot flag a deleted message');
    }
    if (message.flag === flag) {
      return this.chatMessageReads.maskOne(message, chapterId, userId);
    }
    this.assertMayChangeFlag(message, userId, hasManagePermission);

    const updated = await this.messageRepo.compareAndSetFlag(
      messageId,
      {
        flag: message.flag ?? null,
        flagged_by: message.flagged_by ?? null,
        requireLive: true,
      },
      { flag, flagged_by: userId, flagged_at: new Date().toISOString() },
    );
    if (!updated) throw this.flagRaceConflict();
    return this.chatMessageReads.maskOne(updated, chapterId, userId);
  }

  /**
   * Take a message's flag off. Idempotent; same rule as replacing one. An
   * `unflag`, which the audit log takes too, so a flag put on one of its
   * lines before it was read-only can still come off.
   */
  async clearMessageFlag(
    messageId: string,
    chapterId: string,
    userId: string,
    hasManagePermission: boolean,
  ): Promise<MaskedChatMessage> {
    const message = await this.channelAccess.assertMessageAccess(
      messageId,
      chapterId,
      userId,
      'unflag',
    );
    if (message.flag == null) {
      return this.chatMessageReads.maskOne(message, chapterId, userId);
    }
    this.assertMayChangeFlag(message, userId, hasManagePermission);

    // No `requireLive`: a tombstone that still carries a flag (one deleted
    // while an API without this rule was serving) must stay clearable.
    const updated = await this.messageRepo.compareAndSetFlag(
      messageId,
      {
        flag: message.flag,
        flagged_by: message.flagged_by ?? null,
        requireLive: false,
      },
      { flag: null, flagged_by: null, flagged_at: null },
    );
    if (!updated) throw this.flagRaceConflict();
    return this.chatMessageReads.maskOne(updated, chapterId, userId);
  }

  private assertMayChangeFlag(
    message: ChatMessage,
    userId: string,
    hasManagePermission: boolean,
  ): void {
    if (
      !canChangeMessageFlag(
        {
          sender_id: message.sender_id,
          flagged_by: message.flagged_by ?? null,
          flag: message.flag ?? null,
        },
        userId,
        hasManagePermission,
      )
    ) {
      throw new NotAllowedError(
        'Only the sender, whoever added the flag, or an officer can change it',
      );
    }
  }

  private flagRaceConflict(): ConflictError {
    return new ConflictError(
      'This message’s flag changed, or the message was deleted, just now. Reload and try again.',
    );
  }

  // ── Pins ─────────────────────────────────────────────────────────────

  async pinMessage(
    messageId: string,
    chapterId: string,
    userId: string,
  ): Promise<ChatMessage> {
    // Pin/unpin are moderation controls: `channels:manage` in the caller's own
    // chapter must not reach a message in someone else's. A `pin`, which the
    // audit log takes on none of its lines (#3909).
    const message = await this.channelAccess.assertMessageAccess(
      messageId,
      chapterId,
      userId,
      'pin',
    );

    // Nothing to elevate, and pinning a tombstone would make it the
    // channel's durable, prominent row (#1575).
    if (message.is_deleted) {
      throw new InvalidInputError('Cannot pin a deleted message');
    }

    if (message.is_pinned) {
      throw new InvalidInputError('Message is already pinned');
    }

    const pinnedCount = await this.messageRepo.countPinnedByChannel(
      message.channel_id,
    );
    if (pinnedCount >= MAX_PINNED_MESSAGES) {
      throw new InvalidInputError(
        `Maximum of ${MAX_PINNED_MESSAGES} pinned messages per channel. Unpin an older message first.`,
      );
    }

    return this.messageRepo.update(messageId, {
      is_pinned: true,
      pinned_at: new Date().toISOString(),
      pinned_by: userId,
    });
  }

  async unpinMessage(
    messageId: string,
    chapterId: string,
    userId: string,
  ): Promise<ChatMessage> {
    // An `unpin`, which the audit log takes too: a pin from before it was
    // read-only can still come off.
    const message = await this.channelAccess.assertMessageAccess(
      messageId,
      chapterId,
      userId,
      'unpin',
    );

    if (!message.is_pinned) {
      throw new InvalidInputError('Message is not pinned');
    }

    return redactDeletedMessage(
      await this.messageRepo.update(messageId, {
        is_pinned: false,
        pinned_at: null,
        pinned_by: null,
      }),
    );
  }
}
