import { Inject, Injectable } from '@nestjs/common';
import { SYSTEM_SENDER_ID } from '#domain/constants/chat';
import type { BlockedPerson } from '#domain/entities/chat-moderation.entity';
import { InvalidInputError, NotFoundError } from '#domain/errors/domain-error';
import {
  CHAT_MEMBER_BLOCK_REPOSITORY,
  type IChatMemberBlockRepository,
} from '#domain/repositories/chat-moderation.repository.interface';
import {
  SHARED_CONVERSATION_REPOSITORY,
  type ISharedConversationRepository,
} from '#domain/repositories/shared-conversation.repository.interface';
import { ChannelAccessService } from './channel-access.service';
import { ProfilePhotoUrlService } from './profile-photo-url.service';

/**
 * A person's blocks in the conversations between chapters
 * (`spec/behavior/chat/between-chapters.md`). They follow the person, not a
 * chapter: `ChatBlockService` keeps the ones a chapter's own chat has, and its
 * rule holds here, that nothing refuses because a block exists.
 */
@Injectable()
export class PersonBlockService {
  constructor(
    @Inject(CHAT_MEMBER_BLOCK_REPOSITORY)
    private readonly blocks: IChatMemberBlockRepository,
    @Inject(SHARED_CONVERSATION_REPOSITORY)
    private readonly shared: ISharedConversationRepository,
    private readonly channelAccess: ChannelAccessService,
    private readonly photos: ProfilePhotoUrlService,
  ) {}

  /** Everyone the caller blocked, in any chapter. */
  async list(userId: string): Promise<BlockedPerson[]> {
    return this.photos.signRows(
      await this.blocks.listPeopleBlocked(userId),
      (person) => person.user_id,
    );
  }

  /**
   * `channelId` is a conversation the caller is in, and the target is in it or
   * wrote what the caller can still see. Anyone else is not found, so this
   * can't be used to learn whether an id is someone's.
   */
  async block(
    chapterId: string,
    userId: string,
    target: { userId: string; channelId: string },
  ): Promise<BlockedPerson> {
    if (target.userId === userId) {
      throw new InvalidInputError('You cannot block yourself');
    }
    if (target.userId === SYSTEM_SENDER_ID) {
      throw new InvalidInputError('This account cannot be blocked');
    }
    const channel = await this.channelAccess.assertChannelAccess(
      target.channelId,
      chapterId,
      userId,
      'read',
      { between: true },
    );
    // A chapter's own channel has `POST /v1/chat/blocks`.
    const found = channel.seat
      ? await this.shared.findPeople(channel.id, userId)
      : null;
    const person = found?.people.find((one) => one.user_id === target.userId);
    if (!person) throw new NotFoundError('Member not found');

    await this.blocks.blockPerson(userId, target.userId, person.chapter_id);
    // Read back, so a repeat answers as the first did.
    const blocked = (await this.list(userId)).find(
      (one) => one.user_id === target.userId,
    );
    if (!blocked) throw new NotFoundError('Member not found');
    return blocked;
  }

  /** Ends every block the caller made on that person. */
  unblock(userId: string, blockedUserId: string): Promise<void> {
    return this.blocks.unblockPerson(userId, blockedUserId);
  }
}
