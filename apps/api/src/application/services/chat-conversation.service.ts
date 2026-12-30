import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  isGroupConversation,
  isOneToOne,
  isUnnamedGroupDmName,
  unnamedGroupDmName,
} from '@repo/validation';
import { MAX_GROUP_DM_MEMBERS } from '#domain/constants/chat';
import {
  CHAT_CHANNEL_REPOSITORY,
  CHANNEL_READ_RECEIPT_REPOSITORY,
} from '#domain/repositories/chat.repository.interface';
import type {
  IChatChannelRepository,
  IChannelReadReceiptRepository,
} from '#domain/repositories/chat.repository.interface';
import {
  MEMBER_REPOSITORY,
  type IMemberRepository,
} from '#domain/repositories/member.repository.interface';
import {
  SHARED_CONVERSATION_REPOSITORY,
  type ISharedConversationRepository,
} from '#domain/repositories/shared-conversation.repository.interface';
import type {
  ChatChannel,
  ChatChannelView,
  SharedChannel,
} from '#domain/entities/chat.entity';
import { ChannelAccessService } from './channel-access.service';
import { ChannelCacheService } from './channel-cache.service';
import { logThrowable } from '../../infrastructure/observability/log-throwable';
import { type CreateDmInput } from './chat-inputs';
import { ChatReadStateService } from './chat-read-state.service';
import { InvalidInputError, NotFoundError } from '#domain/errors/domain-error';
import { sharedChatRefusal } from '#domain/errors/shared-chat-refusal';

/** What naming a group between chapters answers. */
export interface NamedSharedGroup {
  id: string;
  /** Null once it goes by its people again. */
  name: string | null;
}

/**
 * The member ids a DM or group DM is made of, lowercased. A UUID is the same
 * id in either case, and Postgres stores it lowercase, so an id compared or
 * counted as sent (the self-DM check, a group's duplicates) would let
 * `ABC…` and `abc…` pass as two people.
 */
function normalizedMemberIds(memberIds: readonly string[]): string[] {
  return memberIds.map((id) => id.toLowerCase());
}

/** DMs and group DMs: started, named and left by the people in them. */
@Injectable()
export class ChatConversationService {
  private readonly logger = new Logger(ChatConversationService.name);

  constructor(
    @Inject(CHAT_CHANNEL_REPOSITORY)
    private readonly channelRepo: IChatChannelRepository,
    @Inject(CHANNEL_READ_RECEIPT_REPOSITORY)
    private readonly readReceiptRepo: IChannelReadReceiptRepository,
    @Inject(MEMBER_REPOSITORY)
    private readonly memberRepo: IMemberRepository,
    private readonly channelAccess: ChannelAccessService,
    private readonly channelCache: ChannelCacheService,
    private readonly chatReadState: ChatReadStateService,
    @Inject(SHARED_CONVERSATION_REPOSITORY)
    private readonly shared: ISharedConversationRepository,
  ) {}

  /**
   * @param openedBy the member opening the DM, when a member is (the
   *   `POST /v1/channels/dm` route). Opening a DM you hid is the explicit way
   *   back to it, so it clears your hide (#2303) — and only yours: the other
   *   member's list is theirs. Server-originated callers (the invite-accept
   *   system DM) pass nothing, because nobody opened anything; their message
   *   resurfaces a hidden thread the ordinary way, as a new message.
   *
   * Race-safe (#2788): two overlapping calls for one pair can both miss
   * `findDm`, but the database holds one DM per pair, so `createDm` hands the
   * slower one the row the faster one inserted. Both callers get the same
   * channel.
   *
   * A new DM is only between two members of the chapter
   * ({@link assertChapterMembers}), so a conversation can't be opened with
   * someone who isn't there to read it, or used to learn whether an id is a
   * user. An existing one reopens whoever is in it now: DMs keep a member who
   * left (§ Direct Messages), and reopening reveals nothing new.
   */
  async getOrCreateDm(
    input: CreateDmInput,
    openedBy?: string,
  ): Promise<ChatChannel> {
    const memberIds = normalizedMemberIds(input.member_ids);
    if (memberIds.length !== 2) {
      throw new InvalidInputError('A DM requires exactly 2 members');
    }
    if (memberIds[0] === memberIds[1]) {
      throw new InvalidInputError("You can't start a DM with yourself");
    }

    const existing = await this.channelRepo.findDm(input.chapter_id, memberIds);
    if (existing) {
      if (openedBy) {
        // Never at the cost of the open itself: a member messaging someone
        // must reach the thread even if their list stays behind. The thread
        // still resurfaces on its next message.
        await this.readReceiptRepo
          .unhideChannel(existing.id, openedBy)
          .catch((error: unknown) => {
            logThrowable(
              this.logger,
              'warn',
              `Could not unhide reopened DM ${existing.id} in chapter ${input.chapter_id}`,
              error,
            );
          });
      }
      return existing;
    }

    await this.assertChapterMembers(input.chapter_id, memberIds);
    return this.channelRepo.createDm(input.chapter_id, memberIds);
  }

  /**
   * A new group DM. `members` is everyone in it, the creator included, and
   * every one of them must be a member of the chapter
   * ({@link assertChapterMembers}). Each id counts once, however it is
   * spelled ({@link normalizedMemberIds}).
   */
  async createGroupDm(
    chapterId: string,
    members: string[],
    name?: string,
  ): Promise<ChatChannel> {
    const memberIds = [...new Set(normalizedMemberIds(members))];
    if (memberIds.length < 2 || memberIds.length > MAX_GROUP_DM_MEMBERS) {
      throw new InvalidInputError(
        `Group DMs require 2 to ${MAX_GROUP_DM_MEMBERS} members`,
      );
    }
    await this.assertChapterMembers(chapterId, memberIds);

    return this.channelRepo.create({
      chapter_id: chapterId,
      name: name ?? unnamedGroupDmName(),
      type: 'GROUP_DM',
      member_ids: memberIds,
    });
  }

  /**
   * `PUT /v1/channels/:id/name`: a member of a group conversation names it,
   * or sends `null` to go back to a conversation named for its people
   * (#6449; R15Messages "A group conversation", "Name the conversation").
   *
   * Its own route, not a loosening of {@link ChatChannelService.updateChannel}: that one is the
   * officers' settings route and keeps refusing a direct conversation whole
   * (#3633), because none of its fields is a `channels:manage` setting. A
   * group's name belongs to its members, as the rest of it does, so any
   * current member may set it and no permission is asked beyond reading the
   * conversation. `assertChannelAccess` is that check: a group admits only
   * the ids in `member_ids`, with no wildcard, so an officer who is not in it
   * gets the same 403 as anyone, and a channel in another chapter 404.
   *
   * Authorization runs before the type check, so the 400 tells nobody
   * without access what kind of channel an id is. A one-to-one has no name
   * (each side reads the other's), and a chapter channel is renamed by an
   * officer through `PATCH /v1/channels/{id}`.
   *
   * An archived group (everyone else left) is refused: it is frozen to every
   * write (`canAccessChannel`, #348), and the read that authorizes this does
   * not check that, so it is checked here.
   *
   * "No name" is stored as the server's own `group-dm-<timestamp>`
   * (`unnamedGroupDmName` in `@repo/validation`), the value a group made
   * without a name has always had, which every reader (`isUnnamedGroupDmName`
   * there: both apps' `directChannelDisplayName`, the push title) treats as
   * unnamed. So clearing writes a fresh one rather than a null the column
   * does not allow, and a name a member types that reads that way is refused,
   * since no screen would ever show it.
   *
   * Answers what {@link ChatChannelListService.getChannel} answers, so a client can put it straight
   * where it keeps the channel. A group between chapters answers its id and its
   * name alone ({@link nameSharedGroup}): that view is of a chapter's channel.
   */
  async nameGroupConversation(
    channelId: string,
    chapterId: string,
    userId: string,
    name: string | null,
  ): Promise<ChatChannelView | NamedSharedGroup> {
    const channel = await this.channelAccess.assertChannelAccess(
      channelId,
      chapterId,
      userId,
      'read',
      { between: true },
    );
    if (channel.seat && channel.type !== 'SHARED_GROUP') {
      throw new NotFoundError('Channel not found');
    }
    if (!isGroupConversation(channel)) {
      throw new InvalidInputError('Only a group conversation can be named');
    }
    if (channel.archived_at) {
      throw new InvalidInputError(
        "This conversation has ended, so its name can't change",
      );
    }
    if (name !== null && isUnnamedGroupDmName(name)) {
      throw new InvalidInputError("That name can't be used. Try another.");
    }
    if (channel.seat) return this.nameSharedGroup(channel, userId, name);
    const updated = await this.channelRepo.update(channelId, chapterId, {
      name: name ?? unnamedGroupDmName(),
    });
    // The push worker titles a group's pushes with its name from the cached
    // row, so a rename must not wait out the cache.
    this.channelCache.invalidate(channelId);
    const [view] = await this.channelAccess.withPostCapability(
      chapterId,
      userId,
      [updated],
    );
    return view;
  }

  /**
   * The same for a group between chapters. Nobody names one before somebody of
   * another chapter has written in it, because the name is on every push: a
   * client offers it once `texts_left` is null, and the 404 is for one that asked
   * anyway.
   */
  private async nameSharedGroup(
    { id, seat }: SharedChannel,
    userId: string,
    name: string | null,
  ): Promise<NamedSharedGroup> {
    if (seat.closed) throw sharedChatRefusal('closed');
    const named = await this.shared.nameGroup(
      id,
      seat.chapter_id,
      userId,
      name ?? unnamedGroupDmName(),
    );
    if (!named) {
      throw (await this.shared.findStop(userId))
        ? sharedChatRefusal('stopped')
        : new NotFoundError('Channel not found');
    }
    this.channelCache.invalidate(id);
    return { id, name };
  }

  /**
   * Refuse a direct conversation with anyone who isn't a member of the
   * chapter. One 404 for every such id, whether it is no user at all or
   * someone in another chapter, naming none of them, so the answer says
   * nothing about who exists. At most {@link MAX_GROUP_DM_MEMBERS} lookups,
   * run together.
   */
  private async assertChapterMembers(
    chapterId: string,
    userIds: readonly string[],
  ): Promise<void> {
    const members = await Promise.all(
      userIds.map((userId) =>
        this.memberRepo.findByUserAndChapter(userId, chapterId),
      ),
    );
    if (members.some((member) => !member)) {
      throw new NotFoundError(
        'Only members of your chapter can be in a direct message. Check who you picked and try again.',
      );
    }
  }

  /**
   * `POST /v1/channels/:id/leave`: the one exit from a direct conversation,
   * and it means a different thing per type (`spec/behavior/chat/README.md`
   * § Direct Messages).
   *
   * - **Group DM:** the member leaves. They are removed from `member_ids`,
   *   and once one member remains the channel is archived.
   * - **A group between chapters:** they leave too, for good. Their place goes and
   *   their words stay, and the last one left keeps it with nobody to write to.
   * - **1:1 DM, or a conversation between two people at two chapters:** the
   *   member hides it from their own list (#2303). It cannot take the Group-DM
   *   path: a 1:1 DM whose member list drops to one is not a conversation that
   *   ended, it is one the other member can no longer be reached in — and an
   *   archive would take it off *their* list too. So nothing about the channel
   *   changes, no message is deleted, and the other member's view is untouched;
   *   the caller's read receipt records the hide.
   * - **Anything else:** rejected, as before. There is no leave for a chapter
   *   channel (`spec/behavior/chat/README.md` § Direct Messages).
   *
   * `assertChannelAccess` alone would accept leaving a PUBLIC, PRIVATE or
   * ROLE_GATED channel the caller can read, so the type dispatch below is what
   * rejects those.
   *
   * The Group-DM removal goes through the `leave_group_dm` RPC
   * (`channelRepo.leaveGroupDm`), not a read-then-write `update()`: two
   * members leaving at nearly the same time would otherwise each compute
   * their target `member_ids` from the same stale snapshot, and whichever
   * `update()` commits last would silently discard the other's removal
   * (`/diff-review` caught this in the first pass — see the RPC's migration
   * comment for why the SQL-side `array_remove` is what makes it safe).
   */
  async leaveChannel(
    channelId: string,
    chapterId: string,
    userId: string,
  ): Promise<void> {
    const channel = await this.channelAccess.assertChannelAccess(
      channelId,
      chapterId,
      userId,
      'read',
      { between: true },
    );
    if (channel.type === 'SHARED_GROUP') {
      const left = await this.shared.leaveGroup(channelId, chapterId, userId);
      if (!left) throw new NotFoundError('Channel not found');
      await this.chatReadState.clearChannelNotifications(
        channelId,
        chapterId,
        userId,
        new Date().toISOString(),
      );
      this.channelCache.invalidate(channelId);
      return;
    }
    if (channel.seat && channel.type !== 'SHARED_DM') {
      // A place in a council's channel comes with a job and isn't left.
      throw new NotFoundError('Channel not found');
    }

    if (isOneToOne(channel)) {
      const receipt = await this.readReceiptRepo.hideDirectMessage(
        channelId,
        chapterId,
        userId,
      );
      if (!receipt) {
        // Lost a race with a concurrent delete — `assertChannelAccess` proved
        // this row existed and was a DM a moment ago, and a type never changes.
        throw new NotFoundError('Channel not found');
      }
      // Hiding marks the DM read, so it clears the notifications about it as
      // a read does (#3788).
      await this.chatReadState.clearChannelNotifications(
        channelId,
        chapterId,
        userId,
        receipt.last_read_at,
      );
      // No cache eviction: the push worker's cached row is unchanged, and a
      // hidden DM still notifies — a new message is what brings it back.
      return;
    }

    if (channel.type !== 'GROUP_DM') {
      throw new InvalidInputError('Only a direct message can be left');
    }

    const updated = await this.channelRepo.leaveGroupDm(
      channelId,
      chapterId,
      userId,
    );
    if (!updated) {
      // Lost a race with a concurrent delete, or the type changed under us
      // between the check above and the RPC — `assertChannelAccess` already
      // proved this row existed and was a GROUP_DM a moment ago.
      throw new NotFoundError('Channel not found');
    }
    // A left/archived Group DM must not keep serving the push worker's stale
    // member list — same reasoning as `updateChannel`'s cache invalidation.
    this.channelCache.invalidate(channelId);
  }
}
