import { Inject, Injectable, Logger } from '@nestjs/common';
import { chatMuteApplies } from '@repo/validation';
import { CHAT_MUTE_REPOSITORY } from '#domain/repositories/chat-mute.repository.interface';
import type { IChatMuteRepository } from '#domain/repositories/chat-mute.repository.interface';
import { MEMBER_REPOSITORY } from '#domain/repositories/member.repository.interface';
import type { IMemberRepository } from '#domain/repositories/member.repository.interface';
import { USER_REPOSITORY } from '#domain/repositories/user.repository.interface';
import type { IUserRepository } from '#domain/repositories/user.repository.interface';
import type { ChatChannel } from '#domain/entities/chat.entity';
import type { ChatMute } from '#domain/entities/chat-mute.entity';
import type { Member } from '#domain/entities/member.entity';
import { ChannelAccessService } from './channel-access.service';
import type { ChatTimeoutService } from './chat-timeout.service';
import { ChapterAuditLogService } from './chapter-audit-log.service';
import { NotificationService } from './notification.service';
import { RbacService } from './rbac.service';
import {
  moderatedMember,
  moderationRefusal,
  moderatorName,
  pushModeration,
} from './chat-moderation';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import {
  InvalidInputError,
  NotAllowedError,
} from '#domain/errors/domain-error';

/** One mute a member has, as the member and moderators read it. */
export interface ChatMuteEntry {
  /** The muted channel, or `null` for every channel. */
  channel_id: string | null;
  /**
   * Always null: mutes carry no reason since #8299 (Paul, 2026-12-19).
   * Served so phone builds already in stores, which read it, keep working.
   */
  reason: null;
}

/** A member's mute after an officer set or lifted it. */
export interface MemberChatMute {
  member_id: string;
  /** The channel, or `null` for every channel. */
  channel_id: string | null;
  /** Whether they are muted there now. */
  muted: boolean;
  /** Always null since #8299, as {@link ChatMuteEntry}'s. */
  reason: null;
}

/** Where a mute reaches, as a push and Logs name it. */
const EVERY_CHANNEL = 'every channel';

/** The officer-facing refusals, in the rank rule's order. */
export const CHAT_MUTE_REFUSALS = {
  self: "You can't mute yourself.",
  wildcard: "You can't mute the President.",
  outOfReach: 'You can only mute members ranked below you.',
  direct: 'Only a channel can be muted, not a DM.',
  cantRead: "They can't see this channel, so there's nothing to mute.",
} as const;

/**
 * Chat mutes (#6334, `spec/behavior/chat/README.md` § Mutes; Slack's channel
 * posting restrictions and Telegram's restrict-member are the models). An
 * officer holding `members:mute` stops a member ranked below them from
 * posting, replying or reacting in one channel, or in every channel of the
 * chapter, until an officer unmutes them. DMs and group DMs are never muted,
 * and the member still reads.
 *
 * This service mutes, unmutes and reads mutes. `ChannelAccessService`
 * enforces one on every channel write. The rank rule is a timeout's
 * (`chatTimeoutBlock`), so the two can't disagree on who may moderate whom.
 */
@Injectable()
export class ChatMuteService {
  private readonly logger = new Logger(ChatMuteService.name);

  constructor(
    @Inject(CHAT_MUTE_REPOSITORY)
    private readonly muteRepo: IChatMuteRepository,
    @Inject(MEMBER_REPOSITORY) private readonly memberRepo: IMemberRepository,
    @Inject(USER_REPOSITORY) private readonly userRepo: IUserRepository,
    private readonly channelAccess: ChannelAccessService,
    private readonly rbac: RbacService,
    private readonly auditLog: ChapterAuditLogService,
    private readonly notifications: NotificationService,
  ) {}

  /** The caller's mutes in this chapter, on channels or (`null`) on all of them. */
  async mine(chapterId: string, userId: string): Promise<ChatMuteEntry[]> {
    const member = await this.memberRepo.findByUserAndChapter(
      userId,
      chapterId,
    );
    if (!member) return [];
    try {
      const mutes = await this.muteRepo.listForMember(chapterId, member.id);
      if (mutes.length === 0) return [];
      // A `*` holder posts through a mute (`ChannelAccessService`): one left
      // from before they held it (a transfer of the presidency) doesn't
      // hold, so the composer must not stand in for it either (#8299).
      const { reach } = await this.rbac.getRankContext(chapterId, userId);
      return reach.wildcard ? [] : entriesOf(mutes);
    } catch (error) {
      // Served beside the member's timeout (`GET /v1/chat/timeout`), which
      // must not fail with it: the server still refuses a muted write, and
      // its `chat.muted` makes the client read again.
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'chat-mute-mine',
        message: `Could not read member ${member.id}'s chat mutes; served none`,
        error,
      });
      return [];
    }
  }

  /**
   * Mute `memberId` in `channelId`, or in every channel when it is `null`;
   * muting where they already are changes nothing. For one
   * channel, the caller and the member must both read it, so a mute never
   * names a channel to someone who can't see it. The rank rule
   * ({@link refusalFor}) decides on whom; the route's guard is
   * `members:mute`.
   */
  async mute(input: {
    chapterId: string;
    memberId: string;
    channelId: string | null;
    actorUserId: string;
  }): Promise<MemberChatMute> {
    const channel =
      input.channelId === null
        ? null
        : await this.channelFor({ ...input, channelId: input.channelId });
    const member = await moderatedMember(
      this.memberRepo,
      input.memberId,
      input.chapterId,
    );
    await this.assertCanModerate(member, input.chapterId, input.actorUserId);
    // The push and their banner name the channel, so it must be one they
    // read: a mute never tells a member a channel they can't see exists.
    if (
      channel &&
      !(await this.channelAccess.canRead(
        channel.id,
        input.chapterId,
        member.user_id,
      ))
    ) {
      throw new InvalidInputError(CHAT_MUTE_REFUSALS.cantRead);
    }

    const { created } = await this.muteRepo.upsert({
      chapterId: input.chapterId,
      channelId: channel?.id ?? null,
      memberId: member.id,
      mutedBy: input.actorUserId,
    });

    // A mute already there is not a new mute: nothing to log, and nothing
    // new to tell the member.
    if (created) {
      const where = channel ? `#${channel.name}` : EVERY_CHANNEL;
      await this.auditLog.record({
        chapterId: input.chapterId,
        actorUserId: input.actorUserId,
        action: 'member_muted',
        targetType: 'member',
        targetId: member.id,
        diff: {
          user_id: member.user_id,
          channel_id: channel?.id ?? null,
          channel: where,
        },
      });
      const actor = await this.nameOf(input.actorUserId);
      await this.push(member, input.chapterId, {
        title: channel ? `Muted in ${where}` : 'Muted in every channel',
        body: `${actor} muted you in ${
          channel ? where : "every one of the chapter's channels"
        }.`,
      });
    }

    return {
      member_id: member.id,
      channel_id: channel?.id ?? null,
      muted: true,
      reason: null,
    };
  }

  /**
   * Unmute `memberId` in `channelId`, or lift their every-channel mute when
   * it is `null`. Under the same rank rule as muting, so a member can't be
   * let out by someone who couldn't have put them there. Unmuting where
   * there's no mute changes nothing and tells nobody.
   */
  async unmute(input: {
    chapterId: string;
    memberId: string;
    channelId: string | null;
    actorUserId: string;
  }): Promise<MemberChatMute> {
    const channel =
      input.channelId === null
        ? null
        : await this.channelFor({ ...input, channelId: input.channelId });
    const member = await moderatedMember(
      this.memberRepo,
      input.memberId,
      input.chapterId,
    );
    await this.assertCanModerate(member, input.chapterId, input.actorUserId, {
      liftingFromPresident: true,
    });

    const removed = await this.muteRepo.delete(
      input.chapterId,
      channel?.id ?? null,
      member.id,
    );
    if (removed) {
      const where = channel ? `#${channel.name}` : EVERY_CHANNEL;
      await this.auditLog.record({
        chapterId: input.chapterId,
        actorUserId: input.actorUserId,
        action: 'member_unmuted',
        targetType: 'member',
        targetId: member.id,
        diff: {
          user_id: member.user_id,
          channel_id: channel?.id ?? null,
          channel: where,
        },
      });
      // A channel's unmute is told only while they still read it (a role
      // taken away since can leave a mute behind), so the push never names a
      // channel they can't see.
      if (
        !channel ||
        (await this.channelAccess.canRead(
          channel.id,
          input.chapterId,
          member.user_id,
        ))
      ) {
        const actor = await this.nameOf(input.actorUserId);
        await this.push(member, input.chapterId, {
          title: channel ? `Unmuted in ${where}` : 'Unmuted everywhere',
          body: channel
            ? `${actor} unmuted you. You can post in ${where} again.`
            : `${actor} unmuted you. You can post in the chapter's channels again.`,
        });
      }
    }
    return {
      member_id: member.id,
      channel_id: channel?.id ?? null,
      muted: false,
      reason: null,
    };
  }

  /**
   * Who may mute or unmute `member`, past the route's `members:mute`: a
   * timeout's rank rule (`moderationRefusal`). An unmute may also reach the
   * President, so a mute left from before they held `*` can be lifted.
   */
  refusalFor(
    member: Member,
    chapterId: string,
    actorUserId: string,
    options: { liftingFromPresident?: boolean } = {},
  ): Promise<string | null> {
    return moderationRefusal(
      this.rbac,
      member,
      chapterId,
      actorUserId,
      CHAT_MUTE_REFUSALS,
      options,
    );
  }

  /**
   * The channel, which the caller must be able to read (404 in another
   * chapter, 403 when they can't see it), and which must be a channel a mute
   * reaches: never a DM or group DM.
   */
  private async channelFor(input: {
    chapterId: string;
    channelId: string;
    actorUserId: string;
  }): Promise<ChatChannel> {
    const channel = await this.channelAccess.assertChannelAccess(
      input.channelId,
      input.chapterId,
      input.actorUserId,
      'read',
    );
    if (!chatMuteApplies(channel)) {
      throw new InvalidInputError(CHAT_MUTE_REFUSALS.direct);
    }
    return channel;
  }

  private async assertCanModerate(
    member: Member,
    chapterId: string,
    actorUserId: string,
    options: { liftingFromPresident?: boolean } = {},
  ): Promise<void> {
    const refusal = await this.refusalFor(
      member,
      chapterId,
      actorUserId,
      options,
    );
    if (refusal) throw new NotAllowedError(refusal);
  }

  private nameOf(userId: string): Promise<string> {
    return moderatorName(
      this.userRepo,
      this.logger,
      userId,
      'chat-mute-actor-name',
    );
  }

  private push(
    member: Member,
    chapterId: string,
    copy: { title: string; body: string },
  ): Promise<void> {
    return pushModeration(
      this.notifications,
      this.logger,
      member,
      chapterId,
      copy,
      'chat-mute-push',
    );
  }
}

/** Mute rows as the API serves them: the channel. */
function entriesOf(rows: readonly ChatMute[]): ChatMuteEntry[] {
  return rows.map((row) => ({
    channel_id: row.channel_id,
    reason: null,
  }));
}

/**
 * The caller's own chat moderation in one chapter, their timeout and their
 * mutes: `GET /v1/chat/timeout`, and the bootstrap's `chat_timeout` section.
 */
export async function readMyChatModeration(
  timeouts: ChatTimeoutService,
  mutes: ChatMuteService,
  chapterId: string,
  userId: string,
) {
  const [timeout, mine] = await Promise.all([
    timeouts.mine(chapterId, userId),
    mutes.mine(chapterId, userId),
  ]);
  return { ...timeout, mutes: mine };
}
