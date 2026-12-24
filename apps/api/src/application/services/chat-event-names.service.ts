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
  ownMentionOrigins,
  type ChatPushForwardedCopy,
  type EventMentionWords,
} from './chat-push-preview';
import {
  filterVisibleEvents,
  isEventVisibleWith,
  type EventViewer,
} from './event-role-targeting';
import { eventLine } from './push-copy';
import { RbacService } from './rbac.service';

/** What of a message may mention an event: its text, and a forward's copy. */
export interface EventMentioningText {
  content?: string | null;
  forwarded_from?: ChatPushForwardedCopy | null;
}

/** Nothing to name: every mention reads "an event". */
const NO_WORDS: EventMentionWords = new Map();

/** The events a set of messages mentions, loaded once for any number of readers. */
export class ChatEventNames {
  /** One map per set of visible events, so equal readers share theirs. */
  private readonly wordsBySet = new Map<string, EventMentionWords>();

  constructor(private readonly events: readonly Event[]) {}

  /** The words `viewer` reads for the events they may see, and no others. */
  forViewer(viewer: EventViewer): EventMentionWords {
    const visible = this.events.filter((event) =>
      isEventVisibleWith(event, viewer),
    );
    if (visible.length === 0) return NO_WORDS;
    const key = visible.map((event) => event.id).join(' ');
    let words = this.wordsBySet.get(key);
    if (!words) {
      words = wordsFor(visible);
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
  ) {}

  /**
   * The events `messages` mention, for a caller that already holds its
   * readers' roles and permissions: one read however many messages and
   * readers, and none when no event is mentioned. Never throws.
   */
  async load(
    messages: readonly EventMentioningText[],
    chapterId: string,
  ): Promise<ChatEventNames> {
    try {
      return new ChatEventNames(await this.eventsIn(messages, chapterId));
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
      const events = await this.eventsIn(messages, chapterId);
      if (events.length === 0) return NO_WORDS;
      return wordsFor(
        await filterVisibleEvents(events, chapterId, userId, {
          rbac: this.rbac,
          memberRepo: this.memberRepo,
        }),
      );
    } catch (error) {
      this.report(chapterId, error);
      return NO_WORDS;
    }
  }

  private async eventsIn(
    messages: readonly EventMentioningText[],
    chapterId: string,
  ): Promise<Event[]> {
    const ids = new Set<string>();
    const origins = ownMentionOrigins();
    for (const { content, forwarded_from: copy } of messages) {
      for (const text of [content, copy?.content]) {
        if (typeof text !== 'string') continue;
        for (const span of findRecordMentionSpans(text, origins)) {
          if (span.kind === 'event') ids.add(span.id);
        }
      }
    }
    return ids.size === 0 ? [] : this.eventRepo.findByIds([...ids], chapterId);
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

function wordsFor(events: readonly Event[]): EventMentionWords {
  return new Map(
    events.map((event) => [
      event.id.toLowerCase(),
      { name: event.name, line: eventLine(event) },
    ]),
  );
}
