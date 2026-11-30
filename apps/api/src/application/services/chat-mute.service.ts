import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { CHAT_MUTE_REASON_MAX, chatMuteApplies } from '@repo/validation';
import { CHAT_CHANNEL_MUTE_REPOSITORY } from '#domain/repositories/chat-channel-mute.repository.interface';
import type { IChatChannelMuteRepository } from '#domain/repositories/chat-channel-mute.repository.interface';
import { MEMBER_REPOSITORY } from '#domain/repositories/member.repository.interface';
import type { IMemberRepository } from '#domain/repositories/member.repository.interface';
import { USER_REPOSITORY } from '#domain/repositories/user.repository.interface';
import type { IUserRepository } from '#domain/repositories/user.repository.interface';
import type { ChatChannel } from '#domain/entities/chat.entity';
import type { ChatChannelMute } from '#domain/entities/chat-channel-mute.entity';
import type { Member } from '#domain/entities/member.entity';
import { ChannelAccessService } from './channel-access.service';
import { ChapterAuditLogService } from './chapter-audit-log.service';
import { CHAT_TIMEOUT_NOTIFICATION_CATEGORY } from './chat-timeout.service';
import { NotificationService } from './notification.service';
import { RbacService } from './rbac.service';
import { chatTimeoutBlock, memberHoldsWildcard } from './member-rank';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';

/** One channel a member is muted in, as the member and moderators read it. */
export interface ChatMuteEntry {
  channel_id: string;
  reason: string | null;
}

/** A member's mute in one channel after an officer set or lifted it. */
export interface MemberChatMute {
  member_id: string;
  channel_id: string;
  /** Whether they are muted there now. */
  muted: boolean;
  reason: string | null;
}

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
 * posting, replying or reacting in one channel until an officer unmutes them.
 * DMs and group DMs are never muted, and the member still reads the channel.
 *
 * This service mutes, unmutes and reads mutes. `ChannelAccessService`
 * enforces one on every channel write. The rank rule is a timeout's
 * (`chatTimeoutBlock`), so the two can't disagree on who may moderate whom.
 */
@Injectable()
export class ChatMuteService {
  private readonly logger = new Logger(ChatMuteService.name);

  constructor(
    @Inject(CHAT_CHANNEL_MUTE_REPOSITORY)
    private readonly muteRepo: IChatChannelMuteRepository,
    @Inject(MEMBER_REPOSITORY) private readonly memberRepo: IMemberRepository,
    @Inject(USER_REPOSITORY) private readonly userRepo: IUserRepository,
    private readonly channelAccess: ChannelAccessService,
    private readonly rbac: RbacService,
    private readonly auditLog: ChapterAuditLogService,
    private readonly notifications: NotificationService,
  ) {}

  /** The channels the caller is muted in, in this chapter. */
  async mine(chapterId: string, userId: string): Promise<ChatMuteEntry[]> {
    const member = await this.memberRepo.findByUserAndChapter(
      userId,
      chapterId,
    );
    if (!member) return [];
    return entriesOf(await this.muteRepo.listForMember(chapterId, member.id));
  }

  /**
   * Mute `memberId` in `channelId`, or replace the reason on a mute already
   * there. The caller must read the channel themselves, so a mute never names
   * a channel to someone who can't see it; the rank rule
   * ({@link refusalFor}) decides on whom. The route's guard is
   * `members:mute`.
   */
  async mute(input: {
    chapterId: string;
    memberId: string;
    channelId: string;
    actorUserId: string;
    reason?: string | null;
  }): Promise<MemberChatMute> {
    const channel = await this.channelFor(input);
    const member = await this.memberInChapter(input.memberId, input.chapterId);
    await this.assertCanModerate(member, input.chapterId, input.actorUserId);
    // The push and their banner name the channel, so it must be one they
    // read: a mute never tells a member a channel they can't see exists.
    if (!(await this.reads(channel.id, input.chapterId, member.user_id))) {
      throw new BadRequestException(CHAT_MUTE_REFUSALS.cantRead);
    }

    const reason = input.reason?.trim() || null;
    // Counted in code points, as the column's check (`char_length`) counts.
    if (reason && [...reason].length > CHAT_MUTE_REASON_MAX) {
      throw new BadRequestException(
        `A reason can be at most ${CHAT_MUTE_REASON_MAX} characters`,
      );
    }
    const already = await this.muteRepo.find(
      input.chapterId,
      channel.id,
      member.id,
    );
    const saved = await this.muteRepo.upsert({
      chapterId: input.chapterId,
      channelId: channel.id,
      memberId: member.id,
      reason,
      mutedBy: input.actorUserId,
    });

    // A changed reason on a mute already there is not a new mute: nothing to
    // log, and nothing new to tell the member.
    if (!already) {
      await this.auditLog.record({
        chapterId: input.chapterId,
        actorUserId: input.actorUserId,
        action: 'member_muted',
        targetType: 'member',
        targetId: member.id,
        // No reason: Logs is read by `chapter-config:view` holders who may not
        // be able to mute (as for a timeout, #6006).
        diff: {
          user_id: member.user_id,
          channel_id: channel.id,
          channel: `#${channel.name}`,
        },
      });
      const actor = await this.nameOf(input.actorUserId);
      await this.push(member, input.chapterId, {
        title: `Muted in #${channel.name}`,
        body: `${actor} muted you in #${channel.name}.${
          reason ? ` Reason: ${reason}` : ''
        }`,
      });
    }

    return {
      member_id: member.id,
      channel_id: channel.id,
      muted: true,
      reason: saved.reason ?? null,
    };
  }

  /**
   * Unmute `memberId` in `channelId`. Under the same rank rule as muting, so
   * a member can't be let out by someone who couldn't have put them there.
   * Unmuting where there's no mute changes nothing and tells nobody.
   */
  async unmute(input: {
    chapterId: string;
    memberId: string;
    channelId: string;
    actorUserId: string;
  }): Promise<MemberChatMute> {
    const channel = await this.channelFor(input);
    const member = await this.memberInChapter(input.memberId, input.chapterId);
    await this.assertCanModerate(member, input.chapterId, input.actorUserId);

    const removed = await this.muteRepo.delete(
      input.chapterId,
      channel.id,
      member.id,
    );
    if (removed) {
      await this.auditLog.record({
        chapterId: input.chapterId,
        actorUserId: input.actorUserId,
        action: 'member_unmuted',
        targetType: 'member',
        targetId: member.id,
        diff: {
          user_id: member.user_id,
          channel_id: channel.id,
          channel: `#${channel.name}`,
        },
      });
      // Told only while they still read it (a role taken away since can
      // leave a mute behind), so the push never names a channel they can't
      // see.
      if (await this.reads(channel.id, input.chapterId, member.user_id)) {
        const actor = await this.nameOf(input.actorUserId);
        await this.push(member, input.chapterId, {
          title: `Unmuted in #${channel.name}`,
          body: `${actor} unmuted you. You can post in #${channel.name} again.`,
        });
      }
    }
    return {
      member_id: member.id,
      channel_id: channel.id,
      muted: false,
      reason: null,
    };
  }

  /**
   * Who may mute or unmute `member`, past the route's `members:mute`: never
   * themselves, never a `*` holder (the President), and only a member ranked
   * below the caller (`spec/behavior/rbac.md` § Rank), the rule a timeout
   * uses.
   */
  async refusalFor(
    member: Member,
    chapterId: string,
    actorUserId: string,
  ): Promise<string | null> {
    if (member.user_id === actorUserId) return CHAT_MUTE_REFUSALS.self;
    const context = await this.rbac.getRankContext(chapterId, actorUserId);
    switch (
      chatTimeoutBlock(
        member,
        actorUserId,
        memberHoldsWildcard(context, member),
        context,
      )
    ) {
      case 'self':
        return CHAT_MUTE_REFUSALS.self;
      case 'wildcard':
        return CHAT_MUTE_REFUSALS.wildcard;
      case 'out-of-reach':
        return CHAT_MUTE_REFUSALS.outOfReach;
    }
    return null;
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
      throw new BadRequestException(CHAT_MUTE_REFUSALS.direct);
    }
    return channel;
  }

  /** Whether `userId` reads the channel, by the one channel predicate. */
  private async reads(
    channelId: string,
    chapterId: string,
    userId: string,
  ): Promise<boolean> {
    try {
      await this.channelAccess.assertChannelAccess(
        channelId,
        chapterId,
        userId,
        'read',
      );
      return true;
    } catch (error) {
      if (error instanceof ForbiddenException) return false;
      if (error instanceof NotFoundException) return false;
      throw error;
    }
  }

  private async assertCanModerate(
    member: Member,
    chapterId: string,
    actorUserId: string,
  ): Promise<void> {
    const refusal = await this.refusalFor(member, chapterId, actorUserId);
    if (refusal) throw new ForbiddenException(refusal);
  }

  private async memberInChapter(
    memberId: string,
    chapterId: string,
  ): Promise<Member> {
    const member = await this.memberRepo.findById(memberId);
    if (!member || member.chapter_id !== chapterId) {
      throw new NotFoundException('Member not found');
    }
    return member;
  }

  private async nameOf(userId: string): Promise<string> {
    try {
      const [identity] = await this.userRepo.findDisplayIdentitiesByIds([
        userId,
      ]);
      const name = identity?.display_name?.trim();
      return name || 'An officer';
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'chat-mute-actor-name',
        message: `Could not read the name of ${userId}; the push names no one`,
        error,
      });
      return 'An officer';
    }
  }

  /**
   * One push to the member, under the timeout's `moderation` category, which
   * no notification switch silences. A failure is reported and swallowed:
   * the mute is set (or lifted) either way, and the composer says so.
   */
  private async push(
    member: Member,
    chapterId: string,
    copy: { title: string; body: string },
  ): Promise<void> {
    try {
      await this.notifications.notifyUser(member.user_id, chapterId, {
        ...copy,
        priority: 'NORMAL',
        category: CHAT_TIMEOUT_NOTIFICATION_CATEGORY,
        data: {},
      });
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'chat-mute-push',
        message: `Could not tell member ${member.id} about their chat mute`,
        error,
      });
    }
  }
}

/** Mute rows as the API serves them: the channel and the reason. */
export function entriesOf(rows: readonly ChatChannelMute[]): ChatMuteEntry[] {
  return rows.map((row) => ({
    channel_id: row.channel_id,
    reason: row.reason ?? null,
  }));
}
