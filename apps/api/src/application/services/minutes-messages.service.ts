import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  MINUTES_MESSAGES_PER_POST_MAX,
  meetingTellIsReady,
  readMeetingContent,
  type MeetingActionItem,
  type MeetingActionItemTell,
} from '@repo/validation';
import type { Meeting } from '#domain/entities';
import {
  MEETING_ACTION_ITEM_MESSAGE_REPOSITORY,
  type IMeetingActionItemMessageRepository,
} from '#domain/repositories/meeting-action-item-message.repository.interface';
import {
  MEMBER_REPOSITORY,
  type IMemberRepository,
} from '#domain/repositories/member.repository.interface';
import { keyedActionItems } from '#domain/utils/minutes-action-item-who';
import { nameBasedUuid } from '#domain/utils/name-based-uuid';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import { ChatConversationService } from './chat-conversation.service';
import { ChatSendService } from './chat-send.service';
import { isRefusal } from '#domain/errors/domain-error';

/** The cap lives in `@repo/validation`, which the page a draft is written on reads too. */
export { MINUTES_MESSAGES_PER_POST_MAX };

/**
 * How long a claim with no message counts as sending. A claim left from a
 * send that died between the two writes stops hiding its item from
 * Suggested tasks after this.
 */
const CLAIM_FRESH_MS = 10 * 60 * 1000;

/**
 * The message id an item's send uses, the same on every try, so a retried
 * send of one item is the same message (`sendMessage` dedupes on it).
 */
export function minutesMessageId(meetingId: string, itemKey: string): string {
  return nameBasedUuid(`frapp-minutes-message:${meetingId}:${itemKey}`);
}

/**
 * Action items that only tell someone something, sent as messages when
 * their minutes post (Paul, 2026-12-03: "we should just tell people instead
 * of assigning someone to do the job of sending a message";
 * `spec/behavior/meetings.md` § Messages sent at posting).
 *
 * - **Only when the post asks** (`send_messages`), so a post from an app
 *   that never showed the officer these messages sends none.
 * - **From the officer who posts** (Paul's pick, 2026-12-03), under their own
 *   permission to post: a direct message to a member still in the chapter,
 *   or a post in the channel, exactly as if they had typed it. A channel
 *   they can't post in refuses it, as it would refuse them.
 * - **Once per item**, keyed like its task (`actionItemKey`), claimed before
 *   it is sent. Once the chat has the message, the item counts as sent even
 *   if recording where it went fails, so it is never also made a task.
 * - **Never fails the post.** An item that can't be sent (its member left,
 *   the channel is gone) stays an ordinary item and is suggested as a task.
 */
@Injectable()
export class MinutesMessagesService {
  private readonly logger = new Logger(MinutesMessagesService.name);

  constructor(
    private readonly chatConversations: ChatConversationService,
    private readonly chatSends: ChatSendService,
    @Inject(MEETING_ACTION_ITEM_MESSAGE_REPOSITORY)
    private readonly sent: IMeetingActionItemMessageRepository,
    @Inject(MEMBER_REPOSITORY)
    private readonly members: IMemberRepository,
  ) {}

  /** Sends the posted minutes' messages. Returns the keys of items sent. */
  async sendPosted(meeting: Meeting, posterId: string): Promise<Set<string>> {
    const done = new Set<string>();
    if (meeting.status !== 'posted') return done;
    const items = tellItems(
      readMeetingContent(meeting.content).action_items,
    ).filter(({ tell }) => tell.to_user_id !== posterId);
    for (const { key, tell } of items.slice(0, MINUTES_MESSAGES_PER_POST_MAX)) {
      let claimed = false;
      let delivered = false;
      try {
        claimed = await this.sent.claim({
          meeting_id: meeting.id,
          item_key: key,
          chapter_id: meeting.chapter_id,
          sent_by: posterId,
        });
        if (!claimed) continue;
        const channelId = await this.channelFor(
          meeting.chapter_id,
          posterId,
          tell,
        );
        if (!channelId) {
          await this.release(meeting, key);
          continue;
        }
        const { message } = await this.chatSends.sendMessage({
          chapter_id: meeting.chapter_id,
          channel_id: channelId,
          sender_id: posterId,
          content: tell.message,
          client_message_id: minutesMessageId(meeting.id, key),
          // A plain message: no module toggle can refuse it.
          enabled_modules: null,
        });
        delivered = true;
        done.add(key);
        await this.sent.setMessage(meeting.chapter_id, meeting.id, key, {
          channel_id: channelId,
          message_id: message.id,
        });
      } catch (error) {
        // Delivered but not recorded: the claim stays, and the item stays
        // sent, so nobody is given a task for news already told.
        if (claimed && !delivered) await this.release(meeting, key);
        this.report(
          error,
          delivered
            ? `a message sent for minutes ${meeting.id} could not be recorded`
            : `an action item of minutes ${meeting.id} could not be sent as a message`,
        );
      }
    }
    return done;
  }

  /**
   * The keys of these minutes' items sent, or being sent now. A claim with
   * no message from longer ago is a send that died, and its item is free to
   * be suggested again.
   */
  async sentKeys(chapterId: string, meetingId: string): Promise<Set<string>> {
    const freshSince = Date.now() - CLAIM_FRESH_MS;
    return new Set(
      (await this.sent.listForMeeting(chapterId, meetingId))
        .filter(
          (row) =>
            row.message_id !== null || Date.parse(row.created_at) >= freshSince,
        )
        .map((row) => row.item_key),
    );
  }

  /**
   * Where the message goes: the channel, or the poster's direct message
   * with a member who is still in the chapter. An existing DM outlives a
   * member who left (§ Direct Messages), so membership is read here, at
   * posting, not only when the minutes were saved.
   */
  private async channelFor(
    chapterId: string,
    posterId: string,
    tell: MeetingActionItemTell,
  ): Promise<string | null> {
    if (tell.to_channel_id) return tell.to_channel_id;
    const to = tell.to_user_id;
    if (!to || !(await this.members.findByUserAndChapter(to, chapterId))) {
      return null;
    }
    const dm = await this.chatConversations.getOrCreateDm({
      chapter_id: chapterId,
      member_ids: [posterId, to],
    });
    return dm.id;
  }

  private async release(meeting: Meeting, key: string): Promise<void> {
    try {
      await this.sent.release(meeting.chapter_id, meeting.id, key);
    } catch (error) {
      // The claim stops hiding the item once it is stale (`sentKeys`).
      this.report(
        error,
        `a message claim for minutes ${meeting.id} could not be given back`,
      );
    }
  }

  private report(error: unknown, message: string): void {
    // The chat's own refusal (the channel is gone or closed to the poster)
    // is how an item stays a task: logged, and no fault to report.
    if (isRefusal(error) && error.getStatus() < 500) {
      this.logger.warn(`${message}: ${error.message}`);
      return;
    }
    reportCaughtFailure(this.logger, {
      level: 'warning',
      site: 'meeting-posted-message',
      message,
      error,
    });
  }
}

/**
 * The items that carry a message and someone to send it to, in the
 * minutes' order, keyed as their tasks are (`keyedActionItems`).
 */
export function tellItems(items: readonly MeetingActionItem[]): {
  key: string;
  item: MeetingActionItem;
  tell: MeetingActionItemTell;
}[] {
  return keyedActionItems(items, (item) =>
    meetingTellIsReady(item.tell) ? item.tell : null,
  ).map(({ key, item, value }) => ({ key, item, tell: value }));
}
