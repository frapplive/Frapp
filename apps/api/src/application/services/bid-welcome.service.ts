import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  BID_WORDS,
  FIRST_WEEK_MESSAGE,
  classChannelName,
} from '@repo/validation';
import { SystemPermissions, WILDCARD } from '#domain/constants/permissions';
import { RUSH_BID_REPOSITORY } from '#domain/repositories/rush-bid.repository.interface';
import type {
  ClassBidCounts,
  IRushBidRepository,
} from '#domain/repositories/rush-bid.repository.interface';
import { PLEDGE_CLASS_REPOSITORY } from '#domain/repositories/pledge-class.repository.interface';
import type { IPledgeClassRepository } from '#domain/repositories/pledge-class.repository.interface';
import { CHAPTER_GROUP_REPOSITORY } from '#domain/repositories/chapter-group.repository.interface';
import type { IChapterGroupRepository } from '#domain/repositories/chapter-group.repository.interface';
import { ROLE_REPOSITORY } from '#domain/repositories/role.repository.interface';
import type { IRoleRepository } from '#domain/repositories/role.repository.interface';
import { CHAT_MESSAGE_REPOSITORY } from '#domain/repositories/chat.repository.interface';
import type { IChatMessageRepository } from '#domain/repositories/chat.repository.interface';
import type { RushCandidateRow } from '#domain/entities/rush-candidate.entity';
import type { PledgeClass } from '#domain/entities/pledge-class.entity';
import { logThrowable } from '../../infrastructure/observability/log-throwable';
import { ChatChannelService } from './chat-channel.service';
import { ChatSendService } from './chat-send.service';
import { RbacService } from './rbac.service';
import { RushSettingsService } from './rush-settings.service';

/** The # Rush card's payload (`kind: "bid_accepted"`, #6561). */
export interface BidAcceptedCardPayload {
  candidate_id: string;
  display_name: string;
  class_id: string | null;
  class_name: string | null;
  /** The class's accepted bids, this one included. */
  class_yes: number;
  /** The class's bids in play: accepted, and still out. */
  class_size: number;
  /** The class's own channel, once it has one. */
  class_channel_id: string | null;
}

/** A class's bids as the bid page and the card count them. */
export interface ClassTally {
  klass: PledgeClass | null;
  counts: ClassBidCounts;
  /** Accepted plus still out: the "of" in "4 of 12". */
  size: number;
}

/**
 * What a yes to a bid sets going in the house (#6561, Cutover 4.3;
 * `spec/behavior/ifc-recruitment.md` § Bids):
 *
 * - **The # Rush card.** A server-written `bid_accepted` message in the
 *   chapter's card channel: "Leo Park said yes · Spring 2027 · 4 of 12". The
 *   channel's rule (everyone who reads it holds `rush:view`) is checked again
 *   at each post, since roles and lists change after it was picked. A build
 *   that doesn't know the kind shows `content`.
 * - **The class channel.** On the first join into a class through a bid, a
 *   channel named for the class, read by the class's group and every role
 *   that manages recruitment, with one pinned message, "Your first week",
 *   from the chair. Its id is stored on the class only while it has none, so
 *   two first joins at once keep one channel.
 *
 * Both are cosmetic: nothing here throws, and a failure is logged while the
 * yes stands.
 */
@Injectable()
export class BidWelcomeService {
  private readonly logger = new Logger(BidWelcomeService.name);

  constructor(
    @Inject(RUSH_BID_REPOSITORY) private readonly bidRepo: IRushBidRepository,
    @Inject(PLEDGE_CLASS_REPOSITORY)
    private readonly pledgeClassRepo: IPledgeClassRepository,
    @Inject(CHAPTER_GROUP_REPOSITORY)
    private readonly groupRepo: IChapterGroupRepository,
    @Inject(ROLE_REPOSITORY) private readonly roleRepo: IRoleRepository,
    @Inject(CHAT_MESSAGE_REPOSITORY)
    private readonly messageRepo: IChatMessageRepository,
    private readonly chatChannels: ChatChannelService,
    private readonly chatSends: ChatSendService,
    private readonly rbac: RbacService,
    private readonly settings: RushSettingsService,
  ) {}

  /** A class's bids counted, and the class itself (null: the classless). */
  async tally(
    chapterId: string,
    classId: string | null,
    now: Date = new Date(),
  ): Promise<ClassTally> {
    const [klass, counts] = await Promise.all([
      classId
        ? this.pledgeClassRepo.findById(classId, chapterId)
        : Promise.resolve(null),
      this.bidRepo.countClassBids(chapterId, classId, now.toISOString()),
    ]);
    return { klass, counts, size: counts.yes + counts.out };
  }

  /**
   * The class's own channel's id, or null when it has none (no class, or no
   * channel made yet). Never throws: the yes stands without it, and the
   * clients find the channel by its name instead.
   */
  async classChannelId(
    chapterId: string,
    classId: string | null,
  ): Promise<string | null> {
    if (!classId) return null;
    try {
      return await this.pledgeClassRepo.findChannelId(classId, chapterId);
    } catch (error) {
      logThrowable(
        this.logger,
        'warn',
        `The class channel was not read (class ${classId})`,
        error,
      );
      return null;
    }
  }

  /**
   * The # Rush card for an accepted bid. Posted as a reader of the channel:
   * whoever answered, recorded or extended the bid when they read it, else
   * the reader whose id sorts first. Never throws.
   *
   * **Once per bid, whoever asks.** Every call that could be the first to
   * see the bid accepted posts it (the paper confirm, the prospect's winning
   * yes, the walk-in that finally makes the membership), each with the same
   * `client_message_id` (`bidAcceptedCardKey`) and the same sender, so chat's
   * dedupe on (channel, sender, client_message_id) keeps one card.
   */
  async postAcceptedCard(
    row: RushCandidateRow,
    chapterId: string,
    now: Date = new Date(),
  ): Promise<void> {
    try {
      const target = await this.settings.postableCardChannel(chapterId);
      if (!target) return;
      const readers = new Set(target.readerIds);
      const sender =
        [
          row.bid_answered_by,
          row.bid_acceptance_recorded_by,
          row.bid_extended_by,
        ].find((id): id is string => id !== null && readers.has(id)) ??
        [...target.readerIds].sort()[0];
      if (!sender) return;
      const [{ klass, counts, size }, classChannelId] = await Promise.all([
        this.tally(chapterId, row.pledge_class_id, now),
        row.pledge_class_id
          ? this.pledgeClassRepo.findChannelId(row.pledge_class_id, chapterId)
          : Promise.resolve(null),
      ]);
      const payload: BidAcceptedCardPayload = {
        candidate_id: row.id,
        display_name: row.display_name,
        class_id: klass?.id ?? null,
        class_name: klass?.name ?? null,
        class_yes: counts.yes,
        class_size: size,
        class_channel_id: classChannelId,
      };
      await this.chatSends.sendMessage({
        chapter_id: chapterId,
        channel_id: target.channel.id,
        sender_id: sender,
        content: BID_WORDS.rushCard(
          row.display_name,
          payload.class_name,
          payload.class_yes,
          payload.class_size,
        ),
        kind: 'bid_accepted',
        payload: { ...payload },
        client_message_id: bidAcceptedCardKey(row.id),
        system_originated: true,
      });
    } catch (error) {
      logThrowable(
        this.logger,
        'warn',
        `The # Rush card for a yes was not posted (candidate ${row.id})`,
        error,
      );
    }
  }

  /**
   * The class's own channel, made on its first join through a bid. `chairs`
   * are the members to post "Your first week" as, in order of preference
   * (whoever extended the bid); the first who manages recruitment is used,
   * else anyone who does. Answers the channel's id, or null when there is
   * no class, no group for it yet, or no one to post as. Never throws.
   */
  async ensureClassChannel(
    chapterId: string,
    classId: string | null,
    chairs: readonly (string | null)[],
  ): Promise<string | null> {
    if (!classId) return null;
    try {
      const existing = await this.pledgeClassRepo.findChannelId(
        classId,
        chapterId,
      );
      if (existing) return existing;
      const [klass, groups, roles, access] = await Promise.all([
        this.pledgeClassRepo.findById(classId, chapterId),
        this.groupRepo.findByChapter(chapterId),
        this.roleRepo.findByChapter(chapterId),
        this.rbac.getChapterMemberAccess(chapterId),
      ]);
      const group = groups.find(
        (g) => g.kind === 'pledge_class' && g.pledge_class_id === classId,
      );
      if (!klass || !group) return null;
      const manages = (permissions: ReadonlySet<string>) =>
        permissions.has(WILDCARD) ||
        permissions.has(SystemPermissions.RUSH_MANAGE);
      const managers = access.filter((member) => manages(member.permissions));
      const chair =
        chairs.find(
          (id): id is string =>
            id !== null && managers.some((m) => m.user_id === id),
        ) ??
        managers.find((m) => !m.permissions.has(WILDCARD))?.user_id ??
        managers[0]?.user_id;
      if (!chair) return null;
      // The class, and every role that manages recruitment. The President's
      // `*` passes every list, so it needs no entry.
      const whoCanSee = [
        `group:${group.id}`,
        ...roles
          .filter(
            (role) =>
              role.chapter_id === chapterId &&
              !role.permissions.includes(WILDCARD) &&
              role.permissions.includes(SystemPermissions.RUSH_MANAGE),
          )
          .map((role) => `role:${role.id}`),
      ];
      const channel = await this.chatChannels.createChannel(
        {
          chapter_id: chapterId,
          name: classChannelName(klass.name),
          description: `${klass.name} class`,
          type: 'ROLE_GATED',
          who_can_see: whoCanSee,
          who_can_post: null,
        },
        chair,
      );
      const stored = await this.pledgeClassRepo.setChannelIfUnset(
        classId,
        chapterId,
        channel.id,
      );
      if (!stored) {
        // Another first join made one at the same moment: keep theirs.
        await this.chatChannels
          .deleteChannel(channel.id, chapterId)
          .catch((error: unknown) =>
            logThrowable(
              this.logger,
              'warn',
              `A spare class channel was not deleted (channel ${channel.id})`,
              error,
            ),
          );
        return await this.pledgeClassRepo.findChannelId(classId, chapterId);
      }
      await this.postFirstWeek(chapterId, channel.id, chair);
      return channel.id;
    } catch (error) {
      logThrowable(
        this.logger,
        'warn',
        `The class channel was not made (class ${classId})`,
        error,
      );
      return null;
    }
  }

  /** "Your first week", posted as the chair and pinned. Never throws. */
  private async postFirstWeek(
    chapterId: string,
    channelId: string,
    chair: string,
  ): Promise<void> {
    try {
      const { message } = await this.chatSends.sendMessage({
        chapter_id: chapterId,
        channel_id: channelId,
        sender_id: chair,
        content: FIRST_WEEK_MESSAGE,
        system_originated: true,
      });
      await this.messageRepo.update(message.id, {
        is_pinned: true,
        pinned_at: new Date().toISOString(),
        pinned_by: chair,
      });
    } catch (error) {
      logThrowable(
        this.logger,
        'warn',
        `"Your first week" was not posted (channel ${channelId})`,
        error,
      );
    }
  }
}

/** The # Rush card's idempotency key: one card per accepted bid (#6561). */
export function bidAcceptedCardKey(candidateId: string): string {
  return `bid-accepted:${candidateId}`;
}
