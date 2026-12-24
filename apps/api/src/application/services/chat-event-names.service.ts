import { Inject, Injectable, Logger } from '@nestjs/common';
import { findRecordMentionSpans } from '@repo/validation';
import type { Event } from '#domain/entities/event.entity';
import {
  EVENT_REPOSITORY,
  type IEventRepository,
} from '#domain/repositories/event.repository.interface';
import {
  MEMBER_REPOSITORY,
  type IMemberRepository,
} from '#domain/repositories/member.repository.interface';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import {
  eventOfCard,
  ownMentionOrigins,
  type ChatPushForwardedCopy,
  type EventCardRow,
  type EventMentionWords,
} from './chat-push-preview';
import {
  filterVisibleEvents,
  isEventVisibleWith,
  type EventViewer,
} from './event-role-targeting';
import { NotificationService } from './notification.service';
import {
  DEFAULT_PUSH_TIME_ZONE,
  eventLine,
  formatEventWhen,
} from './push-copy';
import { RbacService } from './rbac.service';

/** What of a message may name an event: its text, a forward's copy, its card. */
export interface EventMentioningText extends EventCardRow {
  content?: string | null;
  forwarded_from?: ChatPushForwardedCopy | null;
}

/** Nothing to name: every mention reads "an event". */
const NO_WORDS: EventMentionWords = new Map();

/** The events a set of messages mentions, loaded once for any number of readers. */
export class ChatEventNames {
  /** One map per set of visible events and zone, so equal readers share theirs. */
  private readonly wordsBySet = new Map<string, EventMentionWords>();

  constructor(
    private readonly events: readonly Event[],
    private readonly zones: ReadonlyMap<string, string | null> = new Map(),
  ) {}

  /** The words `viewer` reads for the events they may see, and no others. */
  forViewer(viewer: EventViewer): EventMentionWords {
    const visible = this.events.filter((event) =>
      isEventVisibleWith(event, viewer),
    );
    if (visible.length === 0) return NO_WORDS;
    const zone = (viewer.user_id && this.zones.get(viewer.user_id)) || null;
    const key = [zone, ...visible.map((event) => event.id)].join(' ');
    let words = this.wordsBySet.get(key);
    if (!words) {
      words = wordsFor(visible, zone);
      this.wordsBySet.set(key, words);
    }
    return words;
  }
}

/**
 * Names the events a message mentions, to the readers who may see them
 * (`spec/behavior/chat/README.md` § Mentioning a task, an event or a
 * document). A message holds only an event's address, and most events leave
 * someone out (#8816), so a preview that can't tell its readers apart says
 * "an event" to people who are invited.
 *
 * Who may see an event is the read gate's answer (`isEventVisibleWith`). A
 * read that fails names nothing: the preview says "an event", and the
 * notification it is for still goes out.
 */
@Injectable()
export class ChatEventNamesService {
  private readonly logger = new Logger(ChatEventNamesService.name);

  constructor(
    @Inject(EVENT_REPOSITORY) private readonly eventRepo: IEventRepository,
    @Inject(MEMBER_REPOSITORY) private readonly memberRepo: IMemberRepository,
    private readonly rbac: RbacService,
    private readonly notifications: NotificationService,
  ) {}

  /**
   * The events `messages` name, for a caller that already holds its readers'
   * roles and permissions: one read of the events and one of the readers'
   * zones, however many there are, and none when no event is named. Never
   * throws.
   */
  async load(
    messages: readonly EventMentioningText[],
    chapterId: string,
    readerIds: readonly string[],
  ): Promise<ChatEventNames> {
    try {
      const ids = eventIdsIn(messages);
      if (ids.length === 0) return new ChatEventNames([]);
      const [events, zones] = await Promise.all([
        this.eventRepo.findByIds(ids, chapterId),
        this.zonesOf(readerIds),
      ]);
      return new ChatEventNames(events, zones);
    } catch (error) {
      this.report(chapterId, error);
      return new ChatEventNames([]);
    }
  }

  /** The words one member reads in `messages`. Never throws. */
  async forMember(
    messages: readonly EventMentioningText[],
    chapterId: string,
    userId: string,
  ): Promise<EventMentionWords> {
    try {
      const ids = eventIdsIn(messages);
      if (ids.length === 0) return NO_WORDS;
      const events = await this.eventRepo.findByIds(ids, chapterId);
      if (events.length === 0) return NO_WORDS;
      const [visible, zone] = await Promise.all([
        filterVisibleEvents(events, chapterId, userId, {
          rbac: this.rbac,
          memberRepo: this.memberRepo,
        }),
        this.notifications.timeZoneFor(userId),
      ]);
      return wordsFor(visible, zone);
    } catch (error) {
      this.report(chapterId, error);
      return NO_WORDS;
    }
  }

  /** The readers' zones; a failed read leaves the default, which is labelled. */
  private async zonesOf(readerIds: readonly string[]) {
    try {
      return await this.notifications.timeZonesFor(readerIds);
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'chat-event-names-zones',
        message: `Could not read the time zones of ${readerIds.length} readers; their previews give an event's time in the default zone`,
        error,
      });
      return undefined;
    }
  }

  private report(chapterId: string, error: unknown): void {
    reportCaughtFailure(this.logger, {
      level: 'warning',
      site: 'chat-event-names-read',
      message: `Could not read the events a message mentions in chapter ${chapterId}; its preview says "an event"`,
      error,
    });
  }
}

/** The events `messages` name, each once. */
function eventIdsIn(messages: readonly EventMentioningText[]): string[] {
  const ids = new Set<string>();
  const origins = ownMentionOrigins();
  for (const message of messages) {
    const { content, forwarded_from: copy } = message;
    const card = eventOfCard(message);
    if (card) ids.add(card.id);
    for (const text of [content, copy?.content]) {
      if (typeof text !== 'string') continue;
      for (const span of findRecordMentionSpans(text, origins)) {
        if (span.kind === 'event') ids.add(span.id);
      }
    }
  }
  return [...ids];
}

/**
 * What each event reads as on a clock in `zone`, worded as its own
 * notification words a time (`formatEventWhen`). A reader whose zone nobody
 * knows gets the default one, named. A meeting of a series reads as its day,
 * since the message is about that one.
 */
function wordsFor(
  events: readonly Event[],
  zone: string | null,
): EventMentionWords {
  return new Map(
    events.map((event) => {
      const when = formatEventWhen(event.start_time, event.end_time, {
        timeZone: zone ?? DEFAULT_PUSH_TIME_ZONE,
        labelZone: zone === null,
        dates: event,
      });
      return [
        event.id.toLowerCase(),
        { name: event.name, line: eventLine(event, when) },
      ];
    }),
  );
}
