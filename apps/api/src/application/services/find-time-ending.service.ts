import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import {
  EVENT_CREATE_PERMISSIONS,
  attendanceToWire,
  canAll,
  conversationAttendance,
  findTimeResult,
  isChatOnly,
  isModuleEnabled,
  tallyFindTimeAnswers,
  type FindTimeAnswerRow,
  type FindTimeResult,
} from '@repo/validation';
import type { ChatMessage } from '#domain/entities/chat.entity';
import {
  CHAPTER_REPOSITORY,
  type IChapterRepository,
} from '#domain/repositories/chapter.repository.interface';
import {
  CHAT_CHANNEL_REPOSITORY,
  CHAT_MESSAGE_ACTION_REPOSITORY,
  CHAT_MESSAGE_REPOSITORY,
  type IChatChannelRepository,
  type IChatMessageActionRepository,
  type IChatMessageRepository,
} from '#domain/repositories/chat.repository.interface';
import {
  EVENT_REPOSITORY,
  type IEventRepository,
} from '#domain/repositories/event.repository.interface';
import type { Event } from '#domain/entities/event.entity';
import type { SweepFindTimeRow } from '#domain/repositories/scheduled-jobs.repository.interface';
import { isCardClosed } from '#domain/utils/card-closing';
import { nameBasedUuid } from '#domain/utils/name-based-uuid';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import {
  AVAILABILITY_ACTION_TYPE,
  isFindTimeScheduled,
  readUnendedFindTime,
  type FindTimeCard,
  type FindTimeOption,
} from '#domain/utils/find-time-card-rules';
import { AnalyticsService } from './analytics.service';
import {
  ChannelAccessService,
  type ChannelAccessFields,
} from './channel-access.service';
import { ChatCardService } from './chat-card.service';
import { EventAnnouncementService } from './event-announcement.service';
import { EventService } from './event.service';
import { isInvited } from './event-role-targeting';
import { NotificationService } from './notification.service';
import { DEFAULT_PUSH_TIME_ZONE, findTimeEndedLine } from './push-copy';
import { RbacService, type ChapterMemberAccess } from './rbac.service';

/**
 * How long after the last person starts answering a card ends by itself. An
 * answer saves as it is tapped, so the last person's first tap isn't their
 * last word: this is their time to finish the other rows, or change one.
 */
const EVERYONE_SETTLE_MS = 5 * 60 * 1000;

/**
 * How far back an ending is still acted on: after a card closed, or after the
 * last of an open one's times. Longer than a restart or a failed tick, and
 * short enough that a chapter turning Events back on isn't handed events for
 * cards that closed while it was off.
 */
const ENDING_LOOKBACK_MS = 24 * 60 * 60 * 1000;

/** Why no more answers are coming. */
type EndedBy = 'everyone' | 'time' | 'closed';

/**
 * What became of a card: its event was made, its organizer was asked, they
 * closed it themselves so the card asks them, or they can't make an event
 * any more.
 */
type Outcome = 'made' | 'asked' | 'shown' | 'no_organizer';

/** What an ending works from, read once. */
interface Ending {
  chapterId: string;
  channel: ChannelAccessFields;
  message: ChatMessage;
  card: FindTimeCard;
  by: EndedBy;
  result: FindTimeResult<FindTimeOption>;
  /** Who gave each answer, and who has answered. */
  tally: ReturnType<typeof tallyFindTimeAnswers>;
  readers: ChapterMemberAccess[];
  now: Date;
}

/**
 * What happens when a Find a time card's answers are in (#9181): the event is
 * made at the time that won, or whoever posted the card is asked, as they
 * chose when they posted it (`on_end`).
 *
 * It ends when its closing time comes, when it is closed early, or once
 * everyone in the conversation has answered. The five-minute sweep
 * (`ScheduledJobsService.sweepFindTimes`) finds the first and last;
 * `ChatCardService.onFindTimeClosed` tells it of a close at once.
 *
 * It asks, whatever they chose, when there is nothing to go on: times tied,
 * nobody said yes, or the time that won has passed (`findTimeResult`, which
 * the card reads too).
 *
 * It ends once, on any number of replicas: the card is stamped `ended_at`
 * only while it has neither ended nor been scheduled, and the event is keyed
 * by the card's id, so two sweeps at once make one event between them.
 *
 * Here rather than with the chat services because `EventModule` imports
 * `ChatModule`, never the other way round.
 */
@Injectable()
export class FindTimeEndingService implements OnModuleInit {
  private readonly logger = new Logger(FindTimeEndingService.name);

  constructor(
    @Inject(CHAT_MESSAGE_REPOSITORY)
    private readonly messageRepo: IChatMessageRepository,
    @Inject(CHAT_MESSAGE_ACTION_REPOSITORY)
    private readonly actionRepo: IChatMessageActionRepository,
    @Inject(CHAT_CHANNEL_REPOSITORY)
    private readonly channelRepo: IChatChannelRepository,
    @Inject(CHAPTER_REPOSITORY)
    private readonly chapterRepo: IChapterRepository,
    @Inject(EVENT_REPOSITORY)
    private readonly eventRepo: IEventRepository,
    private readonly cards: ChatCardService,
    private readonly channelAccess: ChannelAccessService,
    private readonly events: EventService,
    private readonly announcements: EventAnnouncementService,
    private readonly notifications: NotificationService,
    private readonly rbac: RbacService,
    private readonly analytics: AnalyticsService,
  ) {}

  onModuleInit(): void {
    this.cards.onFindTimeClosed((chapterId, message) =>
      this.endClosed(chapterId, message),
    );
  }

  /** A card its organizer or a `channels:manage` holder just closed. */
  private async endClosed(
    chapterId: string,
    message: ChatMessage,
  ): Promise<void> {
    if (!readUnendedFindTime(message.payload)) return;
    const channel = await this.channelRepo.findById(
      message.channel_id,
      chapterId,
    );
    if (!channel) return;
    await this.end({
      messageId: message.id,
      chapterId,
      channel,
      by: 'closed',
      now: new Date(),
    });
  }

  /**
   * Ends every card of `rows` whose answers are in, the closed ones first:
   * they are taken up again only until {@link ENDING_LOOKBACK_MS} after they
   * closed, so no failed read about the open ones may hold them up. One bad
   * card, or one chapter's failed read, doesn't stop the rest.
   */
  async endFinished(
    rows: readonly SweepFindTimeRow[],
    now: Date,
  ): Promise<{ ended: number }> {
    if (rows.length === 0) return { ended: 0 };
    const closed: { row: SweepFindTimeRow; by: EndedBy }[] = [];
    const open: SweepFindTimeRow[] = [];
    for (const row of rows) {
      if (isCardClosed(row.payload, now.getTime())) {
        const by = closedBy(row.payload, now);
        if (by) closed.push({ row, by });
      } else {
        open.push(row);
      }
    }
    const ended = await this.endEach(closed, now);
    const complete = await this.everyoneAnswered(open, now);
    return {
      ended:
        ended +
        (await this.endEach(
          complete.map((row) => ({ row, by: 'everyone' as const })),
          now,
        )),
    };
  }

  private async endEach(
    finished: readonly { row: SweepFindTimeRow; by: EndedBy }[],
    now: Date,
  ): Promise<number> {
    let ended = 0;
    for (const { row, by } of finished) {
      try {
        const outcome = await this.end({
          messageId: row.id,
          chapterId: row.chapter_id,
          channel: row.channel,
          by,
          now,
        });
        if (outcome) ended += 1;
      } catch (error) {
        reportCaughtFailure(this.logger, {
          level: 'error',
          site: 'find-time-ending',
          message: `Ending Find a time ${row.id} failed; the next sweep tries again`,
          error,
        });
      }
    }
    return ended;
  }

  /**
   * Which of `open` everyone in the conversation has answered: the last of
   * them, or whoever was left having gone. A card nobody has answered, or
   * whose times went by over a day ago, is passed over, so one left open for
   * months doesn't cost its chapter's roster every five minutes.
   */
  private async everyoneAnswered(
    open: readonly SweepFindTimeRow[],
    now: Date,
  ): Promise<SweepFindTimeRow[]> {
    if (open.length === 0) return [];
    const rowsByMessage = new Map<string, FindTimeAnswerRow[]>();
    try {
      for (const action of await this.actionRepo.findAllActionsOnMessages(
        open.map((row) => row.id),
        AVAILABILITY_ACTION_TYPE,
      )) {
        const rows = rowsByMessage.get(action.message_id) ?? [];
        rows.push(action);
        rowsByMessage.set(action.message_id, rows);
      }
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'error',
        site: 'find-time-ending-answers',
        message:
          'Reading the answers of open Find a time cards failed; the next sweep tries again',
        error,
      });
      return [];
    }

    const byChapter = new Map<
      string,
      { row: SweepFindTimeRow; answered: Set<string> }[]
    >();
    for (const row of open) {
      const card = readUnendedFindTime(row.payload);
      if (!card) continue;
      const lastTime = latestOf(card.options.map((each) => each.starts_at));
      if (now.getTime() - lastTime > ENDING_LOOKBACK_MS) continue;
      const rows = rowsByMessage.get(row.id) ?? [];
      const { answered } = tallyFindTimeAnswers(
        card.options.map((option) => option.id),
        rows,
      );
      const lastAnswer = latestOf(rows.map((each) => each.created_at));
      if (
        answered.length === 0 ||
        now.getTime() - lastAnswer < EVERYONE_SETTLE_MS
      ) {
        continue;
      }
      const cards = byChapter.get(row.chapter_id) ?? [];
      cards.push({ row, answered: new Set(answered) });
      byChapter.set(row.chapter_id, cards);
    }

    const complete: SweepFindTimeRow[] = [];
    for (const [chapterId, cards] of byChapter) {
      try {
        const readers = await this.channelAccess.readersOf(
          chapterId,
          cards.map(({ row }) => row.channel),
        );
        for (const { row, answered } of cards) {
          const who = [...(readers.get(row.channel.id) ?? [])];
          if (who.length > 0 && who.every((id) => answered.has(id))) {
            complete.push(row);
          }
        }
      } catch (error) {
        reportCaughtFailure(this.logger, {
          level: 'error',
          site: 'find-time-ending-readers',
          message: `Reading who is in a Find a time's conversation failed for chapter ${chapterId}; the next sweep tries again`,
          error,
        });
      }
    }
    return complete;
  }

  /**
   * End one card, or do nothing (`null`) when it has ended, was scheduled or
   * deleted meanwhile, or its chapter can't make events now: with Events off,
   * or while it is chat only, the card is frozen as its answers are.
   */
  private async end(input: {
    messageId: string;
    chapterId: string;
    channel: ChannelAccessFields;
    by: EndedBy;
    now: Date;
  }): Promise<Outcome | null> {
    const { chapterId, channel, by, now } = input;
    // Read again: the sweep's row can be minutes old by now.
    const message = await this.messageRepo.findById(input.messageId);
    if (!message || message.is_deleted || channel.archived_at) return null;
    const card = readUnendedFindTime(message.payload);
    if (!card) return null;
    const chapter = await this.chapterRepo.findById(chapterId);
    if (
      !chapter ||
      !isModuleEnabled(chapter.enabled_modules, 'events') ||
      isChatOnly(chapter, now.getTime())
    ) {
      return null;
    }

    const [actions, readers] = await Promise.all([
      this.actionRepo.findAllActionsOnMessages(
        [message.id],
        AVAILABILITY_ACTION_TYPE,
      ),
      this.channelAccess.channelReaders(channel, chapterId),
    ]);
    const tally = tallyFindTimeAnswers(
      card.options.map((option) => option.id),
      actions,
    );
    const ending: Ending = {
      chapterId,
      channel,
      message,
      card,
      by,
      result: findTimeResult(card.options, tally.byOption, now.getTime()),
      tally,
      readers,
      now,
    };
    const outcome = await this.finish(ending);
    if (outcome) {
      void this.analytics.trackForChapter('find-time-ended', chapterId, {
        feature: 'events',
        outcome,
        verdict: ending.result.verdict,
        ended_by: by,
        on_end: card.on_end,
        time_count: card.options.length,
        answered_count: tally.answered.length,
        member_count: readers.length,
      });
    }
    return outcome;
  }

  private async finish(ending: Ending): Promise<Outcome | null> {
    const { card, chapterId, message, readers, result } = ending;
    // Someone who left the chapter or the conversation, or whose role can't
    // make events any more, has nothing to be asked and no event to be given.
    const organizer = readers.find(
      (each) => each.user_id === message.sender_id,
    );
    if (
      !organizer ||
      !canAll(EVENT_CREATE_PERMISSIONS, [...organizer.permissions])
    ) {
      return (await this.stampEnded(ending)) ? 'no_organizer' : null;
    }
    if (card.on_end === 'make') {
      // The event is keyed by the card. One there already is an earlier run's
      // that couldn't link it, and it stands whatever the answers say by now.
      // Any other took the key, so nothing can be made under it: ask.
      const keyed = await this.eventRepo.findByClientMessageId(
        chapterId,
        message.id,
      );
      const madeAt =
        keyed?.created_by === organizer.user_id
          ? card.options.find(
              (option) =>
                Date.parse(option.starts_at) === Date.parse(keyed.start_time),
            )
          : undefined;
      if (keyed && madeAt) {
        return (await this.linkEvent(ending, organizer, keyed, madeAt))
          ? 'made'
          : null;
      }
      if (!keyed && result.verdict === 'won') {
        const [option] = result.best;
        const event = await this.makeEvent(ending, organizer, option);
        return (await this.linkEvent(ending, organizer, event, option))
          ? 'made'
          : null;
      }
    }
    const stamped = await this.stampEnded(ending);
    if (!stamped) return null;
    // They closed it themselves a moment ago: the card in front of them asks.
    if (stamped.closed_by === organizer.user_id) return 'shown';
    await this.askOrganizer(ending, organizer.user_id);
    return 'asked';
  }

  /**
   * Mark the card ended, so nothing here acts on it again, and closed when
   * it was still taking answers. Answers the card as stored, or `null` when
   * it had already ended, been scheduled or been deleted.
   */
  private async stampEnded(
    { message, card, now }: Ending,
    scheduled: { scheduled_option_id: string; event_id: string } | null = null,
  ): Promise<FindTimeCard | null> {
    const at = now.toISOString();
    const row = await this.messageRepo.updateIfLiveAndUnended(message.id, {
      payload: {
        ...message.payload,
        ...(isCardClosed(card, now.getTime()) ? {} : { closed_at: at }),
        ended_at: at,
        ...scheduled,
      },
    });
    return row ? (row.payload as unknown as FindTimeCard) : null;
  }

  /**
   * Make the event at the time that won, as the organizer would have from
   * the card: their name on it, for the people in the conversation, worth
   * nothing and required of nobody. It is made quietly, and announced only
   * once the card links it ({@link linkEvent}).
   */
  private async makeEvent(
    ending: Ending,
    organizer: ChapterMemberAccess,
    option: FindTimeOption,
  ): Promise<Event> {
    const { card, chapterId, message } = ending;
    const startsAt = new Date(option.starts_at);
    return this.events.create({
      chapter_id: chapterId,
      created_by: organizer.user_id,
      name: card.title,
      description: card.note ?? null,
      start_time: startsAt.toISOString(),
      end_time: new Date(
        startsAt.getTime() + card.duration_minutes * 60_000,
      ).toISOString(),
      point_value: 0,
      ...(await this.audienceOf(ending, organizer)),
      client_message_id: message.id,
      silent: true,
    });
  }

  /**
   * Link the card to its event, then tell everyone it is for. Someone can have
   * pressed Make the event now in the same moment, and then theirs stands and
   * this one goes before anyone has heard of it.
   */
  private async linkEvent(
    ending: Ending,
    organizer: ChapterMemberAccess,
    event: Event,
    option: FindTimeOption,
  ): Promise<boolean> {
    const { chapterId, message } = ending;
    const stamped = await this.stampEnded(ending, {
      scheduled_option_id: option.id,
      event_id: event.id,
    });
    if (!stamped) {
      const now = await this.messageRepo.findById(message.id);
      const linked = (now?.payload as { event_id?: unknown } | null)?.event_id;
      // Another replica's sweep made and linked this same event.
      if (now && isFindTimeScheduled(now.payload) && linked === event.id) {
        return false;
      }
      await this.eventRepo.delete(event.id, chapterId);
      return false;
    }
    await this.announcements.notifyEventCreated(
      chapterId,
      event,
      organizer.user_id,
      { tellActor: true },
    );
    await this.announcements.tryPostEventCard(
      {
        chapter_id: chapterId,
        channel_id: message.channel_id,
        // Its own key, never the Find a time's id: an app takes the row a new
        // message's key names for the draft it replaces, and would drop the
        // Find a time from the conversation.
        client_message_id: nameBasedUuid(`frapp-find-time-event:${message.id}`),
        created_by: organizer.user_id,
      },
      event,
    );
    return true;
  }

  /**
   * Who the event is for: whom New event offers from this conversation
   * (`conversationAttendance`), and by name anyone who answered whom that
   * leaves out: a member who reads the channel without holding its roles or
   * tiers (`channel_access` has theirs, as the channel's list writes them), or
   * one the chapter's Events switches keep out of everyone (#8816). The
   * organizer is one of them whether they answered or not.
   */
  private async audienceOf(
    { chapterId, channel, readers, tally }: Ending,
    organizer: ChapterMemberAccess,
  ) {
    const wire = attendanceToWire(
      conversationAttendance(
        channel,
        readers.map((reader) => reader.user_id),
      ),
    );
    const inclusions = wire.others_invited
      ? await this.rbac.inclusions(chapterId)
      : null;
    const answered = new Set([...tally.answered, organizer.user_id]);
    const leftOut = readers.filter(
      (reader) =>
        answered.has(reader.user_id) &&
        (inclusions
          ? !inclusions.includes('events', reader.role_ids)
          : !isInvited(
              wire,
              [...reader.role_ids, ...reader.channel_access.entries],
              reader.user_id,
            )),
    );
    return {
      ...wire,
      optional_user_ids: [
        ...wire.optional_user_ids,
        ...leftOut.map((reader) => reader.user_id),
      ],
    };
  }

  /**
   * Tell the organizer alone that the answers are in, what they say, and that
   * the event is theirs to make. Opens the conversation at the card, which
   * offers it. Best-effort: the card says the same to them when they look.
   */
  private async askOrganizer(
    { chapterId, message, card, by, result, now }: Ending,
    organizerId: string,
  ): Promise<void> {
    const line = (timeZone: string | null) =>
      findTimeEndedLine(
        {
          everyone: by === 'everyone',
          verdict: result.verdict,
          best: result.best,
        },
        {
          timeZone: timeZone ?? DEFAULT_PUSH_TIME_ZONE,
          labelZone: !timeZone,
          now,
        },
      );
    const threadRootId = message.thread_root_id ?? null;
    try {
      await this.notifications.notifyUser(organizerId, chapterId, {
        title: card.title,
        body: line(null),
        personalize: (recipient) => ({
          title: card.title,
          body: line(recipient.timeZone),
        }),
        category: 'events',
        data: {
          target: {
            screen: 'chat',
            channelId: message.channel_id,
            ...(threadRootId ? { threadRootId } : {}),
          },
          // Their own card, so the inbox never withholds the row as a
          // blocked sender's.
          senderId: organizerId,
          messageId: message.id,
        },
      });
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'error',
        site: 'find-time-ending-ask',
        message: `Find a time ${message.id} ended but its organizer wasn't told`,
        error,
      });
    }
  }
}

/** The latest of `times` (ISO), or 0 with none that can be read. */
function latestOf(times: readonly (string | null | undefined)[]): number {
  return Math.max(0, ...times.map((at) => Date.parse(at ?? '') || 0));
}

/**
 * How a closed card closed, or `null` when that was too long ago to act on
 * ({@link ENDING_LOOKBACK_MS}).
 */
function closedBy(payload: unknown, now: Date): EndedBy | null {
  const card = payload as Pick<FindTimeCard, 'closed_at' | 'closes_at'>;
  const at = Date.parse(card.closed_at ?? card.closes_at ?? '');
  if (now.getTime() - at > ENDING_LOOKBACK_MS) return null;
  return card.closed_at ? 'closed' : 'time';
}
