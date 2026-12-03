import { HttpException, Inject, Injectable, Logger } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { readMeetingContent, type MeetingActionItem } from '@repo/validation';
import type { Meeting } from '#domain/entities';
import {
  MEETING_ACTION_ITEM_MESSAGE_REPOSITORY,
  type IMeetingActionItemMessageRepository,
} from '#domain/repositories/meeting-action-item-message.repository.interface';
import { actionItemKey } from '#domain/utils/minutes-action-item-key';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import { ChatService } from './chat.service';

/**
 * The message id an item's send uses, the same on every try, so a retried
 * send of one item is the same message (`sendMessage` dedupes on it). Shaped
 * as a name-based UUID (version 5) of the minutes and the item.
 */
export function minutesMessageId(meetingId: string, itemKey: string): string {
  const hex = createHash('sha1')
    .update(`frapp-minutes-message:${meetingId}:${itemKey}`)
    .digest('hex');
  const variant = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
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
 *   permission to post: a direct message to the member, or a post in the
 *   channel, exactly as if they had typed it. A channel they can't post in
 *   refuses it, as it would refuse them.
 * - **Once per item**, keyed like its task (`actionItemKey`). An item sent
 *   is never also made a task or suggested as one.
 * - **Never fails the post.** An item that can't be sent (its member left,
 *   the channel is gone) stays an ordinary item and is suggested as a task.
 */
@Injectable()
export class MinutesMessagesService {
  private readonly logger = new Logger(MinutesMessagesService.name);

  constructor(
    private readonly chat: ChatService,
    @Inject(MEETING_ACTION_ITEM_MESSAGE_REPOSITORY)
    private readonly sent: IMeetingActionItemMessageRepository,
  ) {}

  /** Sends the posted minutes' messages. Returns the keys of items sent. */
  async sendPosted(meeting: Meeting, posterId: string): Promise<Set<string>> {
    const done = new Set<string>();
    if (meeting.status !== 'posted') return done;
    for (const { key, item } of tellItems(
      readMeetingContent(meeting.content).action_items,
    )) {
      const tell = item.tell!;
      if (tell.to_user_id === posterId) continue;
      const claimed = await this.sent.claim({
        meeting_id: meeting.id,
        item_key: key,
        chapter_id: meeting.chapter_id,
        sent_by: posterId,
      });
      if (!claimed) continue;
      try {
        const channelId =
          tell.to_channel_id ??
          (
            await this.chat.getOrCreateDm({
              chapter_id: meeting.chapter_id,
              member_ids: [posterId, tell.to_user_id!],
            })
          ).id;
        const { message } = await this.chat.sendMessage({
          chapter_id: meeting.chapter_id,
          channel_id: channelId,
          sender_id: posterId,
          content: tell.message,
          client_message_id: minutesMessageId(meeting.id, key),
          // A plain message: no module toggle can refuse it.
          enabled_modules: null,
        });
        await this.sent.setMessage(meeting.chapter_id, meeting.id, key, {
          channel_id: channelId,
          message_id: message.id,
        });
        done.add(key);
      } catch (error) {
        await this.sent
          .release(meeting.chapter_id, meeting.id, key)
          .catch(() => undefined);
        const text = `an action item of minutes ${meeting.id} could not be sent as a message`;
        // The chat's own refusal (the member left, the channel is gone or
        // closed to the poster) is how an item stays a task: no fault.
        if (error instanceof HttpException && error.getStatus() < 500) {
          this.logger.warn(`${text}: ${error.message}`);
        } else {
          reportCaughtFailure(this.logger, {
            level: 'warning',
            site: 'meeting-posted-message',
            message: text,
            error,
          });
        }
      }
    }
    return done;
  }

  /** The keys of these minutes' items already sent (or being sent). */
  async sentKeys(chapterId: string, meetingId: string): Promise<Set<string>> {
    return new Set(
      (await this.sent.listForMeeting(chapterId, meetingId)).map(
        (row) => row.item_key,
      ),
    );
  }
}

/**
 * The items that carry a message and someone to send it to, in the
 * minutes' order, each wording once.
 */
export function tellItems(
  items: readonly MeetingActionItem[],
): { key: string; item: MeetingActionItem }[] {
  const empty = actionItemKey('');
  const seen = new Set<string>();
  return items.flatMap((item) => {
    const text = item.text.trim();
    const key = actionItemKey(text);
    const tell = item.tell;
    if (!text || key === empty || seen.has(key)) return [];
    if (!tell?.message.trim() || (!tell.to_user_id && !tell.to_channel_id)) {
      return [];
    }
    seen.add(key);
    return [{ key, item }];
  });
}
