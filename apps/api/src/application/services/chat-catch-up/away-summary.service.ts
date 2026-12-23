import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import {
  AWAY_SUMMARY_MAX_DAYS,
  AWAY_SUMMARY_MIN_MESSAGES,
  isAnnouncementChannel,
  type AwaySummaryStatus,
  type AwaySummaryUnavailableReason,
} from '@repo/validation';
import { aiCatalogEntry } from '#domain/constants/ai-model-catalog';
import { InvalidInputError } from '#domain/errors/domain-error';
import { sealChatSummaryReportReceipt } from '#domain/utils/ai-report-receipt';
import {
  CHAPTER_CHANNEL_TYPES,
  CHAT_CATCH_UP_PROMPT_VERSION,
  CatchUpOutputSchema,
  buildCatchUpLines,
  catchUpMessages,
  catchUpSystem,
  checkCatchUpPoints,
  type CatchUpOutput,
  type CatchUpPoint,
} from '#domain/utils/chat-catch-up';
import { aiStoredTextKeyRing } from '../../../config/ai-stored-text-config';
import { reportCaughtFailure } from '../../../infrastructure/observability/report-caught-failure';
import { aiConsentRefusal } from '../ai/ai-consent-refusal';
import { AiConsentService } from '../ai/ai-consent.service';
import { AiGatewayService, type AiUnavailable } from '../ai/ai-gateway.service';
import { ChatNotificationPreferenceService } from '../chat-notification-preference.service';
import { ChatChannelListService } from '../chat-channel-list.service';
import { ChatCatchUpService, type ChatReader } from './chat-catch-up.service';

const TASK = 'chat.catch-up';
const DAY_MS = 86_400_000;
/** The most channels one summary reads. */
const MAX_CHANNELS = 12;
/** The newest messages read of each. */
const MAX_MESSAGES_PER_CHANNEL = 60;

const CHANNEL_TYPES: readonly string[] = CHAPTER_CHANNEL_TYPES;

export interface AwaySummaryInput extends ChatReader {
  /** When the member was last here, as their app kept it. */
  since: string;
  /** The reader's IANA time zone, for the days a message names. */
  timeZone: string;
  signal?: AbortSignal;
}

export interface AwaySummaryPoint {
  kind: string;
  text: string;
  channel_id: string;
  message_id: string;
  thread_root_id: string | null;
  author_name: string | null;
}

export interface AwaySummary {
  status: AwaySummaryStatus;
  reason: AwaySummaryUnavailableReason | null;
  points: AwaySummaryPoint[];
  summary_id: string | null;
  report_receipt: string | null;
}

function without(
  status: Exclude<AwaySummaryStatus, 'summarized'>,
  reason: AwaySummaryUnavailableReason | null = null,
): AwaySummary {
  return {
    status,
    reason,
    points: [],
    summary_id: null,
    report_receipt: null,
  };
}

/** Why a gateway call was not made, in the words the clients know. */
function unavailableReason(
  refusal: AiUnavailable,
): AwaySummaryUnavailableReason {
  if (refusal.reason === 'consent') {
    return refusal.detail === 'chapter_off'
      ? 'chapter_off'
      : 'consent_required';
  }
  if (refusal.reason === 'spend_cap') {
    if (refusal.detail === 'chapter_cap') return 'chapter_limit';
    if (refusal.detail === 'member_cap') return 'member_limit';
  }
  return 'not_available';
}

function longDate(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone,
  }).format(date);
}

/**
 * Catch me up (#3946, #8298, `spec/behavior/ai.md` § Catch me up): what a
 * member missed across their channels while they were away, as a few lines
 * that each open the message they came from.
 *
 * The member's own app asks, once, when they come back after hours away.
 * Nothing here is scheduled and nothing is stored: the summary is the
 * response and exists nowhere else (ADR-28 decision 8). The one way any of
 * it is kept is the reader reporting it (`AiReportService`), from the sealed
 * receipt the response carries. No message, name or point is logged.
 *
 * 1. **The chapter and the reader said yes.** The president's switch and the
 *    reader's answer on the AI sheet, as for Ask (the gateway checks the
 *    same again before the call).
 * 2. **The reader's unread channels.** From the unread counts their own app
 *    draws, so only channels they can open. Never a direct message or the
 *    audit log, and a channel they muted only when someone named them in it.
 * 3. **Only messages whose authors said yes**, newer than the member's last
 *    visit and their own place in the channel (`ChatCatchUpService.readNew`).
 * 4. **Too little, no model call.** A few messages are quicker to read.
 * 5. **One call.** The conversation is the user turn, as data; the
 *    instructions are the system channel. No tools (C8).
 * 6. **No point without its message** (`checkCatchUpPoints`).
 */
@Injectable()
export class AwaySummaryService {
  private readonly logger = new Logger(AwaySummaryService.name);

  constructor(
    private readonly chatChannelLists: ChatChannelListService,
    private readonly preferences: ChatNotificationPreferenceService,
    private readonly reader: ChatCatchUpService,
    private readonly consent: AiConsentService,
    private readonly gateway: AiGatewayService,
  ) {}

  async summarize(
    input: AwaySummaryInput,
    now: Date = new Date(),
  ): Promise<AwaySummary> {
    const { chapterId, userId } = input;
    const since = Date.parse(input.since);
    if (Number.isNaN(since)) {
      throw new InvalidInputError('since must be a date and time');
    }

    // 1. Refusals a client acts on arrive as ordinary errors, as Ask's do.
    const entry = aiCatalogEntry(TASK);
    const decision = await this.consent.check({
      chapterId,
      actingUserId: userId,
      task: TASK,
      family: entry.family,
      provider: entry.provider,
      model: entry.model,
      promptVersion: CHAT_CATCH_UP_PROMPT_VERSION,
    });
    if (!decision.allowed) throw aiConsentRefusal(decision.reason);

    // 2.
    const channels = await this.unreadChannels(input, since, now);
    if (channels.length === 0) return without('too_little');

    // 3.
    const read = await this.reader.readNew(
      { chapterId, userId },
      channels,
      MAX_MESSAGES_PER_CHANNEL,
    );
    if (!read) return without('unavailable', 'chat_off');
    const lines = buildCatchUpLines(
      // A channel holding only the reader's own words has nothing new.
      read.channels.filter(({ messages }) =>
        messages.some((message) => message.senderId !== userId),
      ),
    );

    // 4.
    const fromOthers = lines.filter((line) => line.message.senderId !== userId);
    if (fromOthers.length < AWAY_SUMMARY_MIN_MESSAGES) {
      return without('too_little');
    }

    // 5.
    const { readerName } = read;
    const conversation = catchUpMessages(lines, {
      readerName,
      now,
      timeZone: input.timeZone,
    });
    const generated = await this.gateway.generateObject(
      TASK,
      {
        promptVersion: CHAT_CATCH_UP_PROMPT_VERSION,
        system: catchUpSystem({
          readerName,
          today: longDate(now, input.timeZone),
        }),
        messages: conversation,
        schema: CatchUpOutputSchema,
        ...(input.signal === undefined ? {} : { signal: input.signal }),
      },
      { chapterId, actingUserId: userId },
    );
    if (generated.status === 'unavailable') {
      return without('unavailable', unavailableReason(generated));
    }
    if (generated.status === 'refused') return without('refused');
    if (generated.status === 'invalid_output') return without('not_found');

    // 6.
    const { points } = checkCatchUpPoints(generated.value, lines);
    if (points.length === 0) return without('not_found');
    const names = new Map(
      lines.map(({ message }) => [message.id, message.senderName.trim()]),
    );
    // "Report this" (#4315): an id to report under, and the exchange sealed
    // for the reader to hand back. Still nothing is stored here.
    const summaryId = randomUUID();
    return {
      status: 'summarized',
      reason: null,
      points: points.map((point) => ({
        kind: point.kind,
        text: point.text,
        channel_id: point.channel_id,
        message_id: point.message_id,
        thread_root_id: point.thread_root_id,
        author_name: names.get(point.message_id) || null,
      })),
      summary_id: summaryId,
      report_receipt: this.receipt(input, now, {
        summaryId,
        given: conversation.map((turn) => turn.content).join('\n'),
        authors: lines.map((line) => line.message.senderId),
        written: generated.value,
        points,
      }),
    };
  }

  /**
   * The channels with something new, the ones that matter most first:
   * where the reader was named, then announcements, then the busiest. Each
   * is read from the later of their last visit and their place in it.
   *
   * New is a latest message since that visit: a channel left unread for
   * weeks with nothing said in it since would take the place of one with
   * news. A thread's replies are in neither the unread count nor the latest
   * message, so a mention can also be a reply the two don't show. A channel
   * whose only news may be one is kept: with its place when everything else
   * in it is read, so the mention is all that is left, else after the rest.
   */
  private async unreadChannels(
    { chapterId, userId }: ChatReader,
    since: number,
    now: Date,
  ): Promise<{ id: string; name: string; from: string }[]> {
    const [counts, latest, list, preferences] = await Promise.all([
      this.chatChannelLists.getUnreadCounts(chapterId, userId),
      this.chatChannelLists.getLatestMessages(chapterId, userId),
      this.chatChannelLists.getChannelList(chapterId, userId),
      this.preferences.getChannelNotificationPreferences(chapterId, userId),
    ]);
    const byId = new Map(list.map((channel) => [channel.id, channel]));
    const muted = new Set(
      preferences.flatMap(({ channel_id, level }) =>
        level === 'off' ? [channel_id] : [],
      ),
    );
    const floor = Math.max(
      since,
      now.getTime() - AWAY_SUMMARY_MAX_DAYS * DAY_MS,
    );
    const spokenIn = new Set(
      latest.flatMap(({ channel_id, created_at }) =>
        Date.parse(created_at) > floor ? [channel_id] : [],
      ),
    );
    return counts
      .flatMap((count) => {
        const channel = byId.get(count.channel_id);
        const isNew = count.unread_count > 0 && spokenIn.has(count.channel_id);
        if (
          !channel ||
          (!isNew && count.mention_count === 0) ||
          !CHANNEL_TYPES.includes(channel.type) ||
          channel.is_audit_log ||
          (muted.has(channel.id) && count.mention_count === 0)
        ) {
          return [];
        }
        // Their place in the channel is the last message they saw.
        const read = count.last_read_at
          ? Date.parse(count.last_read_at) + 1
          : floor;
        return [
          {
            id: channel.id,
            name: channel.name,
            from: new Date(Math.max(floor, read)).toISOString(),
            mentions:
              isNew || count.unread_count === 0 ? count.mention_count : 0,
            announcements: isNew && isAnnouncementChannel(channel),
            unread: isNew ? count.unread_count : 0,
          },
        ];
      })
      .sort(
        (a, b) =>
          b.mentions - a.mentions ||
          Number(b.announcements) - Number(a.announcements) ||
          b.unread - a.unread,
      )
      .slice(0, MAX_CHANNELS)
      .map(({ id, name, from }) => ({ id, name, from }));
  }

  /**
   * The exchange, sealed into the response so a report can hand it back.
   * Null when the server holds no sealing key. Never throws: a receipt that
   * could not be made costs the member only the text in a report, never
   * their summary.
   */
  private receipt(
    reader: ChatReader,
    now: Date,
    exchange: {
      summaryId: string;
      /** The conversation as the model was handed it. */
      given: string;
      /** Who wrote the messages in it. */
      authors: readonly string[];
      written: CatchUpOutput;
      points: readonly CatchUpPoint[];
    },
  ): string | null {
    try {
      const quoted = new Set(exchange.authors);
      quoted.delete(reader.userId);
      return sealChatSummaryReportReceipt(
        aiStoredTextKeyRing(),
        {
          v: 1,
          summary_id: exchange.summaryId,
          issued_at: now.toISOString(),
          given: exchange.given,
          written: exchange.written.points,
          shown: {
            points: exchange.points.map(
              ({ kind, text, message_id, quote }) => ({
                kind,
                text,
                message_id,
                quote,
              }),
            ),
          },
          model: aiCatalogEntry(TASK).model,
          prompt_version: CHAT_CATCH_UP_PROMPT_VERSION,
          quoted_user_ids: [...quoted],
        },
        { chapterId: reader.chapterId, userId: reader.userId },
      );
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'chat-catch-up-report-receipt',
        message: 'Catch me up: the report receipt could not be sealed',
        // A cipher or encoding error; neither carries the text.
        error,
      });
      return null;
    }
  }
}
