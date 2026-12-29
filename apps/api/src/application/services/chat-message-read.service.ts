import { Inject, Injectable } from '@nestjs/common';
import { CHAT_SINCE_NOT_FOUND_CODE } from '@repo/validation';
import {
  CHAT_MESSAGE_REPOSITORY,
  ChatMessageCursorNotFoundError,
} from '#domain/repositories/chat.repository.interface';
import type { IChatMessageRepository } from '#domain/repositories/chat.repository.interface';
import { clampListLimit } from '#domain/constants/list-query-limits';
import { instantOrThrow } from './instant-bound';
import type { ChatMessage } from '#domain/entities/chat.entity';
import { ChannelAccessService } from './channel-access.service';
import { ChatBlockService } from './chat-block.service';
import { maskBlockedMessages, type MaskedChatMessage } from './chat-block-mask';
import { NotFoundError } from '#domain/errors/domain-error';

/** A channel's messages as one member may see them, with blocked senders masked. */
@Injectable()
export class ChatMessageReadService {
  constructor(
    @Inject(CHAT_MESSAGE_REPOSITORY)
    private readonly messageRepo: IChatMessageRepository,
    private readonly channelAccess: ChannelAccessService,
    // Whom the reader blocked (#2257), to mask what it serves.
    private readonly chatBlocks: ChatBlockService,
  ) {}

  // ── Messages ─────────────────────────────────────────────────────────

  /**
   * Channel history for one viewer, with that viewer's block list applied
   * (#2257, `spec/behavior/chat/README.md` § The masking contract).
   *
   * The masking is per-caller, which is why it cannot live in the repository or
   * in a database view: the same row reads differently for two members of the
   * same channel. `maskBlockedMessages` is the shared rule — a pure function in
   * `chat-block-mask.ts` — so a second read surface owes the same guarantee
   * without a second copy of it.
   *
   * **The block-list read is not defended against.** If it throws, this throws:
   * the contract is explicit that "a block list that cannot be read is not an
   * empty block list", and a `.catch(() => [])` here would quietly unmask every
   * blocked member for as long as the table was unreachable — failing open on
   * the one feature whose entire value is that it does not.
   *
   * Server masking is necessary but not sufficient on its own, and nothing
   * downstream may key off the `BLOCKED_MESSAGE_CONTENT` sentinel. Clients also receive
   * rows over a Supabase Realtime `postgres_changes` echo, which carries no
   * viewer and so cannot be masked here; they apply their own list, fetched from
   * `GET /v1/chat/blocks`, and read `sender_blocked` rather than the sentinel.
   */
  async getMessages(
    channelId: string,
    chapterId: string,
    userId: string,
    options?: { limit?: number; before?: string; since?: string },
  ): Promise<MaskedChatMessage[]> {
    const channel = await this.channelAccess.assertChannelAccess(
      channelId,
      chapterId,
      userId,
      'read',
      { between: true },
    );
    instantOrThrow('before', options?.before);
    const [messages, blockedUserIds] = await Promise.all([
      this.messageRepo
        .findByChannel(channelId, {
          ...options,
          limit: clampListLimit(options?.limit),
          ...(channel.seat?.since ? { notBefore: channel.seat.since } : {}),
        })
        .catch((error: unknown) => {
          // Coded, because "Channel not found" is a 404 on this route too and
          // the backfill drops its cursor only for this one (#2807).
          if (error instanceof ChatMessageCursorNotFoundError) {
            throw new NotFoundError({
              code: CHAT_SINCE_NOT_FOUND_CODE,
              message: 'The since message is not in this channel',
            });
          }
          throw error;
        }),
      this.chatBlocks.blockedIn(channel, chapterId, userId),
    ]);
    return maskBlockedMessages(messages, blockedUserIds);
  }

  /**
   * The channel's pinned messages, masked for this viewer exactly like
   * {@link getMessages}.
   *
   * Pinning is an officer action but the pinned list is not an officer
   * moderation surface — every member of the channel reads it, so a pinned
   * message from a blocked member is channel content and the contract's
   * "Channel messages → Hidden" row covers it. Leaving this unmasked would have
   * been a durable hole in the mask, since a pin is precisely the message that
   * stays in front of the blocker indefinitely.
   */
  async getPinnedMessages(
    channelId: string,
    chapterId: string,
    userId: string,
  ): Promise<MaskedChatMessage[]> {
    await this.channelAccess.assertChannelAccess(channelId, chapterId, userId);
    const [messages, blockedUserIds] = await Promise.all([
      this.messageRepo.findPinnedByChannel(channelId),
      this.chatBlocks.listBlockedUserIds(chapterId, userId),
    ]);
    return maskBlockedMessages(messages, blockedUserIds);
  }

  async maskOne(
    message: ChatMessage,
    chapterId: string,
    userId: string,
  ): Promise<MaskedChatMessage> {
    const blocked = await this.chatBlocks.listBlockedUserIds(chapterId, userId);
    return maskBlockedMessages([message], blocked)[0];
  }
}
