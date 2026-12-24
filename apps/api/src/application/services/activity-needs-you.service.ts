import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  can,
  COUNCIL_JOBS,
  isModuleEnabled,
  NEEDS_YOU_BILLING_KINDS,
  type NeedsYouBillingKind,
} from '@repo/validation';
import { SystemPermissions } from '#domain/constants/permissions';
import { AFFILIATION_REPOSITORY } from '#domain/repositories/affiliation.repository.interface';
import type { IAffiliationRepository } from '#domain/repositories/affiliation.repository.interface';
import { COUNCIL_OFFICER_REPOSITORY } from '#domain/repositories/council-officer.repository.interface';
import type { ICouncilOfficerRepository } from '#domain/repositories/council-officer.repository.interface';
import { ACTIVITY_ITEM_READ_REPOSITORY } from '#domain/repositories/activity-item-read.repository.interface';
import type { IActivityItemReadRepository } from '#domain/repositories/activity-item-read.repository.interface';
import type { ActivityItemKind } from '#domain/entities/activity-item-read.entity';
import { CHAPTER_REPOSITORY } from '#domain/repositories/chapter.repository.interface';
import type { IChapterRepository } from '#domain/repositories/chapter.repository.interface';
import { billingReminder } from '#domain/utils/billing-reminders';
import { CHAT_MESSAGE_REPOSITORY } from '#domain/repositories/chat.repository.interface';
import type { IChatMessageRepository } from '#domain/repositories/chat.repository.interface';
import type {
  ActivityCardReads,
  ChannelType,
} from '#domain/entities/chat.entity';
import type { RushBidVoteWaiting } from '#domain/entities/rush-bid-vote.entity';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import {
  byClosing,
  CARD_SCAN_LIMIT,
  cardReadKind,
  unansweredCards,
  unvotedPolls,
} from './activity-chat-cards';
import type { ActivityCard } from './activity-chat-cards';
import { itemKey, snoozesAt } from './activity-snoozes';
import { councilsOfChapter } from './council-invites';
import type { CouncilInvite } from './council-invites';
import { ChatBlockService } from './chat-block.service';
import { ChatChannelListService } from './chat-channel-list.service';
import {
  ChatReminderService,
  REMINDER_LIST_LIMIT,
} from './chat-reminder.service';
import type { ActivityReminder } from './chat-reminder.service';
import type { EnabledModules } from './module-gate';
import { RbacService } from './rbac.service';
import { RushBidVoteService } from './rush-bid-vote.service';

/** The most asks one read serves: a chapter's pile, not a page of history. */
export const NEEDS_YOU_ASK_LIMIT = 25;

/**
 * How long a card with no closing time keeps asking. Nothing ends such a card,
 * so without this every old poll a member skipped would stay for good.
 */
export const OPEN_ENDED_ASK_DAYS = 14;

/** A chat card waiting on the caller's answer, as one row. */
export interface NeedsYouAsk {
  kind: 'poll' | ActivityCard['kind'];
  message_id: string;
  /** Set when the card is a thread reply: opening the row opens the thread. */
  thread_root_id: string | null;
  channel_id: string;
  /** The channel's name; a direct message's is server-generated, so use `channel_type`. */
  channel_name: string;
  channel_type: ChannelType;
  /** The poll's question, or the card's title. */
  title: string;
  /** When it stops taking answers; `null` when it has no end time. */
  closes_at: string | null;
  created_at: string;
}

/** What the chapter's plan waits on an officer for (#8877). */
export interface NeedsYouBilling {
  kind: NeedsYouBillingKind;
  on: string;
}

/** The jobs an officer hasn't matched to a role of the chapter's (#8921). */
export interface NeedsYouCouncilJobs {
  council_name: string;
  left: number;
}

export interface NeedsYou {
  asks: NeedsYouAsk[];
  council_invites: CouncilInvite[];
  council_jobs: NeedsYouCouncilJobs | null;
  reminders: ActivityReminder[];
  /** The running vote on bids (#7674) while names in it wait on them, else null. */
  bid_vote: RushBidVoteWaiting | null;
  billing: NeedsYouBilling | null;
}

/**
 * What waits on the caller in chat (#8301, `spec/behavior/activity.md` § Needs
 * you): the cards they haven't answered, the council invites they can answer
 * for the chapter, the jobs its council looks for that no role is matched to
 * yet, the vote on bids they haven't finished, what the chapter's
 * plan needs from its officers and the reminders they set. Their tasks are not
 * here; both apps already hold those.
 *
 * Its own small read, so the first screen of the app doesn't read the whole
 * Activity page. Which card waits on whom is Activity's own rule
 * (`activity-chat-cards.ts`). A failed chat read fails whole: the client
 * keeps the list it has, where half a list would read as "answered". The vote
 * is one row with other doors to it, so its read never costs the rest.
 */
@Injectable()
export class ActivityNeedsYouService {
  private readonly logger = new Logger(ActivityNeedsYouService.name);

  constructor(
    private readonly chatChannelLists: ChatChannelListService,
    private readonly chatBlocks: ChatBlockService,
    @Inject(CHAT_MESSAGE_REPOSITORY)
    private readonly messageRepo: IChatMessageRepository,
    @Inject(ACTIVITY_ITEM_READ_REPOSITORY)
    private readonly readRepo: IActivityItemReadRepository,
    private readonly reminderService: ChatReminderService,
    @Inject(AFFILIATION_REPOSITORY)
    private readonly affiliations: IAffiliationRepository,
    private readonly rbac: RbacService,
    private readonly bidVotes: RushBidVoteService,
    @Inject(CHAPTER_REPOSITORY)
    private readonly chapters: IChapterRepository,
    @Inject(COUNCIL_OFFICER_REPOSITORY)
    private readonly councilOfficers: ICouncilOfficerRepository,
  ) {}

  async getNeedsYou(
    chapterId: string,
    userId: string,
    enabledModules: EnabledModules,
    now: Date,
  ): Promise<NeedsYou> {
    const [
      channels,
      blockedUserIds,
      cards,
      member,
      councils,
      bidVote,
      billing,
    ] = await Promise.all([
      this.chatChannelLists.getChannels(chapterId, userId),
      this.chatBlocks.listBlockedUserIds(chapterId, userId),
      this.messageRepo.readActivityCards(chapterId, userId, {
        limit: CARD_SCAN_LIMIT,
        polls: isModuleEnabled(enabledModules, 'polls'),
        cards: true,
      }),
      this.readRepo.readMember(chapterId, userId, {
        now: now.toISOString(),
        // Only the snoozes that still hold matter here.
        snoozesEndedAfter: now.toISOString(),
        reminderLimit: REMINDER_LIST_LIMIT,
      }),
      this.councils(chapterId, userId),
      this.bidVote(chapterId, userId, enabledModules),
      this.billing(chapterId, userId, now),
    ]);
    const reads = { channels, blockedUserIds };
    const hidden = snoozesAt(member.snoozes, now.getTime()).active;
    const threads = threadRootsOf(cards);

    const polls = unvotedPolls(userId, now, reads, cards).map((poll) => ({
      ...poll,
      kind: 'poll' as const,
      title: poll.question,
    }));
    const { open } = unansweredCards(userId, now.getTime(), reads, cards);
    const openEndedSince =
      now.getTime() - OPEN_ENDED_ASK_DAYS * 24 * 60 * 60 * 1000;

    const asks = [...polls, ...open]
      .filter((row) => !hidden.has(itemKey(askItemKind(row), row.message_id)))
      .filter(
        (row) =>
          row.closes_at !== null || Date.parse(row.created_at) > openEndedSince,
      )
      .sort(byClosing)
      .slice(0, NEEDS_YOU_ASK_LIMIT)
      .map((row): NeedsYouAsk => ({
        kind: row.kind,
        message_id: row.message_id,
        thread_root_id: threads.get(row.message_id) ?? null,
        channel_id: row.channel_id,
        channel_name: row.channel_name,
        channel_type: row.channel_type,
        title: row.title,
        closes_at: row.closes_at,
        created_at: row.created_at,
      }));

    return {
      asks,
      council_invites: councils.invites,
      council_jobs: councils.jobs,
      reminders: await this.reminderService.listFor(
        member.reminders,
        now.getTime(),
        reads,
      ),
      bid_vote: bidVote,
      billing,
    };
  }

  /**
   * A council's invite is the chapter's to answer, and so is which of its
   * roles do the council's jobs, so only whoever can answer sees either
   * (`chapter-config:manage`, both routes' key; the jobs' page also needs
   * `view` to open). Permissions are read only
   * for a chapter with a council: this read runs every two minutes for every
   * member.
   */
  private async councils(
    chapterId: string,
    userId: string,
  ): Promise<{ invites: CouncilInvite[]; jobs: NeedsYouCouncilJobs | null }> {
    const nothing = { invites: [], jobs: null };
    const { invites, joined } = await councilsOfChapter(
      this.affiliations,
      chapterId,
    );
    if (!invites.length && !joined.length) return nothing;
    const permissions = await this.rbac.getEffectivePermissions(
      chapterId,
      userId,
    );
    if (!can(SystemPermissions.CHAPTER_CONFIG_MANAGE, permissions)) {
      return nothing;
    }
    return {
      invites,
      jobs: can(SystemPermissions.CHAPTER_CONFIG_VIEW, permissions)
        ? await this.councilJobs(chapterId, joined)
        : null,
    };
  }

  /** Settings holds the same rows, so a failed read costs only this one. */
  private async councilJobs(
    chapterId: string,
    joined: { name: string }[],
  ): Promise<NeedsYouCouncilJobs | null> {
    if (!joined.length) return null;
    try {
      const rows = await this.councilOfficers.jobRoles(chapterId, COUNCIL_JOBS);
      const left = rows.filter((row) => row.state === 'open').length;
      return left > 0 ? { council_name: joined[0].name, left } : null;
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'error',
        site: 'needs-you-council-jobs',
        message: `Could not read chapter ${chapterId}'s council roles for Needs you`,
        error,
      });
      return null;
    }
  }

  /**
   * From the first reminder until somebody acts. Permissions are read only
   * while one is due, as for a council's invite.
   */
  private async billing(
    chapterId: string,
    userId: string,
    now: Date,
  ): Promise<NeedsYouBilling | null> {
    try {
      const chapter = await this.chapters.findById(chapterId);
      const reminder = chapter && billingReminder(chapter, now);
      const kind = NEEDS_YOU_BILLING_KINDS.find(
        (known) => known === reminder?.kind,
      );
      if (!reminder || !kind) return null;
      const permissions = await this.rbac.getEffectivePermissions(
        chapterId,
        userId,
      );
      return can(SystemPermissions.BILLING_VIEW, permissions)
        ? { kind, on: reminder.on }
        : null;
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'error',
        site: 'needs-you-billing',
        message: `Could not read chapter ${chapterId}'s plan for Needs you`,
        error,
      });
      return null;
    }
  }

  /** Null too when Recruitment is off, and for a council, which runs no votes. */
  private async bidVote(
    chapterId: string,
    userId: string,
    enabledModules: EnabledModules,
  ): Promise<RushBidVoteWaiting | null> {
    if (!isModuleEnabled(enabledModules, 'rush')) return null;
    try {
      return await this.bidVotes.waitingOn(chapterId, userId);
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'error',
        site: 'needs-you-bid-vote',
        message: `Could not read chapter ${chapterId}'s bid vote for Needs you`,
        error,
      });
      return null;
    }
  }
}

/** The Activity item an ask is hidden under (`PUT /v1/activity/snoozes`). */
function askItemKind(row: Pick<NeedsYouAsk, 'kind'>): ActivityItemKind {
  return row.kind === 'poll' ? 'poll' : cardReadKind({ kind: row.kind });
}

function threadRootsOf(cards: ActivityCardReads): Map<string, string> {
  return new Map(
    [...cards.polls, ...cards.signups, ...cards.forms].flatMap((message) =>
      message.thread_root_id ? [[message.id, message.thread_root_id]] : [],
    ),
  );
}
