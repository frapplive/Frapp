import { Inject, Injectable } from '@nestjs/common';
import { isModuleEnabled } from '@repo/validation';
import { ACTIVITY_ITEM_READ_REPOSITORY } from '#domain/repositories/activity-item-read.repository.interface';
import type { IActivityItemReadRepository } from '#domain/repositories/activity-item-read.repository.interface';
import type { ActivityItemKind } from '#domain/entities/activity-item-read.entity';
import { CHAT_MESSAGE_REPOSITORY } from '#domain/repositories/chat.repository.interface';
import type { IChatMessageRepository } from '#domain/repositories/chat.repository.interface';
import type {
  ActivityCardReads,
  ChannelType,
} from '#domain/entities/chat.entity';
import {
  byClosing,
  CARD_SCAN_LIMIT,
  cardReadKind,
  unansweredCards,
  unvotedPolls,
} from './activity-chat-cards';
import type { ActivityCard } from './activity-chat-cards';
import { itemKey, snoozesAt } from './activity-snoozes';
import { ChatBlockService } from './chat-block.service';
import { ChatChannelListService } from './chat-channel-list.service';
import {
  ChatReminderService,
  REMINDER_LIST_LIMIT,
} from './chat-reminder.service';
import type { ActivityReminder } from './chat-reminder.service';
import type { EnabledModules } from './module-gate';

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

export interface NeedsYou {
  asks: NeedsYouAsk[];
  reminders: ActivityReminder[];
}

/**
 * What waits on the caller in chat (#8301, `spec/behavior/activity.md` § Needs
 * you on Channels): the cards they haven't answered and the reminders they
 * set. Their tasks are not here; both apps already hold those.
 *
 * Its own small read, so the first screen of the app doesn't read the whole
 * Activity page. Which card waits on whom is Activity's own rule
 * (`activity-chat-cards.ts`). A failed read fails whole: the client keeps the
 * list it has, where half a list would read as "answered".
 */
@Injectable()
export class ActivityNeedsYouService {
  constructor(
    private readonly chatChannelLists: ChatChannelListService,
    private readonly chatBlocks: ChatBlockService,
    @Inject(CHAT_MESSAGE_REPOSITORY)
    private readonly messageRepo: IChatMessageRepository,
    @Inject(ACTIVITY_ITEM_READ_REPOSITORY)
    private readonly readRepo: IActivityItemReadRepository,
    private readonly reminderService: ChatReminderService,
  ) {}

  async getNeedsYou(
    chapterId: string,
    userId: string,
    enabledModules: EnabledModules,
    now: Date,
  ): Promise<NeedsYou> {
    const [channels, blockedUserIds, cards, member] = await Promise.all([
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
      reminders: await this.reminderService.listFor(
        member.reminders,
        now.getTime(),
        reads,
      ),
    };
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
