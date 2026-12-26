import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  minutesCardFallback,
  recordMentionToken,
  CHAT_MESSAGE_CONTENT_MAX_LENGTH,
  type RecordMentionKind,
  type MentionPick,
  type MinutesCardPayload,
} from '@repo/validation';
import { loadOrganizedCard, stampCardClosed } from './card-close';
import { isCardClosed } from '#domain/utils/card-closing';
import { typedCardNote } from '#domain/utils/card-note';
import { CHAT_MESSAGE_REPOSITORY } from '#domain/repositories/chat.repository.interface';
import type { IChatMessageRepository } from '#domain/repositories/chat.repository.interface';
import {
  MEMBER_REPOSITORY,
  type IMemberRepository,
} from '#domain/repositories/member.repository.interface';
import type { ChatMessage } from '#domain/entities/chat.entity';
import { ChannelAccessService } from './channel-access.service';
import { assertModuleEnabled, type EnabledModules } from './module-gate';
import { type MaskedChatMessage } from './chat-block-mask';
import { chatPushPreview } from './chat-push-preview';
import { NotificationService } from './notification.service';
import { ChatSendService } from './chat-send.service';
import { ChatMessageReadService } from './chat-message-read.service';
import { InvalidInputError } from '#domain/errors/domain-error';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';

/** Told of a Find a time card just closed early (`onFindTimeClosed`). */
type FindTimeClosedListener = (
  chapterId: string,
  message: ChatMessage,
) => Promise<void>;

/**
 * `ChatCardService.closeCard`'s refusals for each kind it closes. The sign-up
 * wording is step 2's, which `@repo/validation`'s member copy keys on.
 */
const CLOSE_COPY: Readonly<
  Record<
    'signup' | 'form' | 'find_time',
    {
      deleted: string;
      forbidden: string;
      malformed: string;
      alreadyClosed: string;
    }
  >
> = {
  signup: {
    deleted: 'Cannot close a deleted sign-up',
    forbidden:
      'Only the sign-up’s creator or a member who manages channels can close it',
    malformed: 'Malformed sign-up card',
    alreadyClosed: 'Sign-ups are already closed',
  },
  form: {
    deleted: 'Cannot close a deleted form',
    forbidden:
      'Only the form’s creator or a member who manages channels can close it',
    malformed: 'Malformed form card',
    alreadyClosed: 'This form is already closed',
  },
  find_time: {
    deleted: 'Cannot close a deleted Find a time',
    forbidden:
      'Only the organizer or a member who manages channels can close Find a time',
    malformed: 'Malformed Find a time card',
    alreadyClosed: 'Find a time is already closed',
  },
};

/**
 * Cards in chat that stand for something else in Frapp: posting one for a
 * meeting's minutes or a record, taking an event's private, closing one early.
 */
@Injectable()
export class ChatCardService {
  private readonly logger = new Logger(ChatCardService.name);
  private readonly findTimeClosedListeners: FindTimeClosedListener[] = [];

  constructor(
    @Inject(CHAT_MESSAGE_REPOSITORY)
    private readonly messageRepo: IChatMessageRepository,
    @Inject(MEMBER_REPOSITORY)
    private readonly memberRepo: IMemberRepository,
    private readonly channelAccess: ChannelAccessService,
    // The poster's time zone, and the preview an event card's notifications
    // carry once the event is made private.
    private readonly notifications: NotificationService,
    private readonly chatMessageReads: ChatMessageReadService,
    private readonly chatSends: ChatSendService,
  ) {}

  /**
   * Send posted minutes to a channel or DM as a card (#7285,
   * `spec/behavior/meetings.md` § Sending minutes to a channel): the card the
   * caller (`MeetingController.send`) read with `MeetingService.channelCardFor`,
   * which refuses a draft and minutes the sender can't read. The channel's own
   * rules apply as to any send. With no note typed, `content` is the card's
   * one line in the sender's zone, which a build that can't draw the card
   * shows instead. A retry with the same `client_message_id` answers the
   * message already sent.
   */
  async sendMinutesCard(input: {
    card: Omit<MinutesCardPayload, 'content_is_label'>;
    chapter_id: string;
    sender_id: string;
    channel_id: string;
    content?: string | null;
    client_message_id?: string | null;
    mention_picks?: readonly MentionPick[] | null;
  }): Promise<MaskedChatMessage & { deduplicated: boolean }> {
    const note = typedCardNote(input.content);
    const typed = note !== null;
    const content = typed
      ? note
      : minutesCardFallback(
          input.card,
          (await this.notifications.timeZoneFor(input.sender_id)) ?? undefined,
        );
    const payload: MinutesCardPayload = {
      ...input.card,
      content_is_label: !typed,
    };
    const { message, deduplicated } = await this.chatSends.sendMessage({
      chapter_id: input.chapter_id,
      channel_id: input.channel_id,
      sender_id: input.sender_id,
      content,
      kind: 'minutes',
      payload: { ...payload },
      client_message_id: input.client_message_id ?? null,
      mention_picks: typed ? (input.mention_picks ?? null) : null,
      system_originated: true,
    });
    const masked = await this.chatMessageReads.maskOne(
      message,
      input.chapter_id,
      input.sender_id,
    );
    return { ...masked, deduplicated };
  }

  /**
   * Send a record to a channel or DM as a member's own message (#8187): the
   * record's mention token (`recordMentionToken`, the address the composer's
   * `+` writes), then the member's note on its own line when they typed one.
   * An ordinary text message, sent as {@link ChatSendService.sendMessage} sends one: the
   * channel's rules apply, the note's mentions reach people, and a retry with
   * the same `client_message_id` answers the message already sent. Each
   * reader's client draws the token as the record's pill, named only to a
   * reader who may open it; sending changes no one's access to the record.
   * The caller has checked that the sender may read the record.
   */
  async sendRecordMention(input: {
    record: { kind: RecordMentionKind; id: string };
    chapter_id: string;
    sender_id: string;
    channel_id: string;
    content?: string | null;
    client_message_id: string;
    mention_picks?: readonly MentionPick[] | null;
  }): Promise<MaskedChatMessage & { deduplicated: boolean }> {
    const token = recordMentionToken(input.record.kind, input.record.id);
    const note = typedCardNote(input.content);
    const content = note === null ? token : `${token}\n${note}`;
    if (content.length > CHAT_MESSAGE_CONTENT_MAX_LENGTH) {
      throw new InvalidInputError(
        'That note is too long to send with the link. Shorten it and try again.',
      );
    }
    const { message, deduplicated } = await this.chatSends.sendMessage({
      chapter_id: input.chapter_id,
      channel_id: input.channel_id,
      sender_id: input.sender_id,
      content,
      kind: 'text',
      client_message_id: input.client_message_id,
      mention_picks: note === null ? null : (input.mention_picks ?? null),
    });
    const masked = await this.chatMessageReads.maskOne(
      message,
      input.chapter_id,
      input.sender_id,
    );
    return { ...masked, deduplicated };
  }

  /**
   * An edit has left people out of these events (#8279): each live
   * `kind:"event"` card posted for one of them becomes the event's record
   * mention, as {@link sendRecordMention} would have sent it, so the
   * snapshot of its name, times, place and points leaves the row. The
   * sender's note stays under the token; a card that carried only its own
   * line keeps the token alone. The row keeps its id, sender and time, and
   * is not marked edited: nobody changed what was said.
   *
   * The in-app rows the card produced quote its old line (#4418), so they
   * are rewritten too, for every member of the chapter: what replaces it
   * ("an event", then the note) tells nobody more than they were sent. A
   * push already on a phone can't be called back. Returns how many cards
   * changed.
   */
  async privatizeEventCards(
    chapterId: string,
    eventIds: readonly string[],
  ): Promise<number> {
    const cards = await this.messageRepo.findLiveEventCards(
      chapterId,
      eventIds,
    );
    if (cards.length === 0) return 0;
    const members = await this.memberRepo.findByChapter(chapterId);
    const memberIds = members.map((member) => member.user_id);
    for (const card of cards) {
      const payload = (card.payload ?? {}) as Record<string, unknown>;
      const eventId = payload.event_id;
      if (typeof eventId !== 'string') continue;
      const token = recordMentionToken('event', eventId);
      const note =
        payload.content_is_label === false ? typedCardNote(card.content) : null;
      // A note that filled the row leaves room for the token first.
      const room = CHAT_MESSAGE_CONTENT_MAX_LENGTH - token.length - 1;
      const content =
        note === null ? token : `${token}\n${note.slice(0, Math.max(room, 0))}`;
      const changed = await this.messageRepo.update(card.id, {
        kind: 'text',
        payload: null,
        content,
      });
      await this.notifications.rewriteChatMessagePreview(
        chapterId,
        changed.id,
        chatPushPreview(changed),
        memberIds,
      );
    }
    return cards.length;
  }

  /**
   * Runs after a Find a time card is closed early (#9181), so its ending
   * doesn't wait for the next sweep. A listener rather than a call: ending
   * one makes an event, and `EventModule` imports this module.
   */
  onFindTimeClosed(listener: FindTimeClosedListener): void {
    this.findTimeClosedListeners.push(listener);
  }

  /**
   * Not awaited by {@link closeCard}: the close is saved, so it answers now,
   * and what the ending writes reaches every open card over Realtime. The
   * API keeps its CPU between requests (`cpuIdle: false` in
   * scripts/ci/deploy-cloud-run.mjs), so it finishes; one that fails is taken
   * up by the sweep.
   */
  private async tellFindTimeClosed(
    chapterId: string,
    message: ChatMessage,
  ): Promise<void> {
    for (const listener of this.findTimeClosedListeners) {
      try {
        await listener(chapterId, message);
      } catch (error) {
        reportCaughtFailure(this.logger, {
          level: 'warning',
          site: 'find-time-closed-listener',
          message: `Ending Find a time ${message.id} after its close failed; the next sweep tries again`,
          error,
        });
      }
    }
  }

  // ── Sign-up cards (#3926) ────────────────────────────────────────────

  /**
   * Close a sign-up card (#3926 step 2), a form card (step 3) or a Find a
   * time card (#6335) early, as
   * `PollService.closeCard` closes a poll card: its creator may, whatever
   * their permissions now, and so may a `channels:manage` holder
   * (`canModerate`, asked only when the caller isn't the creator). Channel
   * access is a `close`: read access, with archive and the audit log refusing
   * it, but not who can post, so a card whose creator lost post rights can
   * still be closed.
   *
   * Stamps `payload.closed_at` / `closed_by`, which `ChatSendService.sendMessage`
   * never takes from a client (`normalizeSignupCard` and `normalizeFormCard`
   * rebuild the card). The row update reaches every open card as a Realtime
   * UPDATE; `claim_signup_slots` and `ChatFormService.saveResponse` refuse
   * every answer once it is set. Answers already made stay.
   */
  async closeCard(
    messageId: string,
    chapterId: string,
    userId: string,
    canModerate: () => Promise<boolean> = () => Promise.resolve(false),
    enabledModules: EnabledModules = null,
  ): Promise<ChatMessage> {
    const { message, payload, copy } = await loadOrganizedCard(
      { messageRepo: this.messageRepo, channelAccess: this.channelAccess },
      {
        messageId,
        chapterId,
        userId,
        copyFor: (kind) =>
          CLOSE_COPY[kind as 'signup' | 'form' | 'find_time'] ?? null,
        notThisKind: 'Message is not a sign-up, form or Find a time card',
        canModerate,
      },
    );
    const findTime = message.kind === 'find_time';
    // Find a time is the Events module's (#6335), frozen with it as a poll
    // card's close is with Polls.
    if (findTime) assertModuleEnabled(enabledModules, 'events');
    if (isCardClosed(payload)) {
      throw new InvalidInputError(
        (copy as (typeof CLOSE_COPY)['signup']).alreadyClosed,
      );
    }
    const closed = await stampCardClosed(
      this.messageRepo,
      message,
      payload,
      userId,
      copy.deleted,
      // A Schedule or its ending landing after this read closed the card and
      // may have linked its event; writing this copy over it would erase that.
      findTime
        ? async (id, data) => {
            const row = await this.messageRepo.updateIfLiveAndUnended(id, data);
            if (row) return row;
            const now = await this.messageRepo.findById(id);
            if (now && !now.is_deleted) {
              throw new InvalidInputError(CLOSE_COPY.find_time.alreadyClosed);
            }
            return null;
          }
        : undefined,
    );
    if (findTime) void this.tellFindTimeClosed(chapterId, closed);
    return closed;
  }
}
