import { Inject, Injectable, Logger } from '@nestjs/common';
import { CHANNEL_READ_RECEIPT_REPOSITORY } from '#domain/repositories/chat.repository.interface';
import { runWithEarlyReads } from '../../infrastructure/supabase/request-reads';
import type { IChannelReadReceiptRepository } from '#domain/repositories/chat.repository.interface';
import type {
  ChannelReadReceipt,
  ChannelUnreadCount,
} from '#domain/entities/chat.entity';
import { ChannelAccessService } from './channel-access.service';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import { NotificationService } from './notification.service';
import { InvalidInputError } from '#domain/errors/domain-error';

/** How far a member has read a channel, and the notifications that clears. */
@Injectable()
export class ChatReadStateService {
  private readonly logger = new Logger(ChatReadStateService.name);

  constructor(
    @Inject(CHANNEL_READ_RECEIPT_REPOSITORY)
    private readonly readReceiptRepo: IChannelReadReceiptRepository,
    private readonly channelAccess: ChannelAccessService,
    // A channel read also clears the chat notifications about it (#3788).
    private readonly notifications: NotificationService,
  ) {}

  // ── Read Receipts ────────────────────────────────────────────────────

  /**
   * Stamp the caller's read receipt, then clear the chat notifications the
   * read covers (#3788): the inbox row for a message is "viewed" once its
   * channel is, however the member got there.
   *
   * `previous` (#6081): also answer with the cursor and counts the stamp
   * replaced, read just before it, by the unread counts' own rules. The stamp
   * that opens a channel asks, so a thread opened without fresh counts (a
   * phone launched from a push, a web reload) can still draw its "New
   * messages" line. Only that stamp asks: the re-stamps as messages arrive
   * pay nothing. A failed read answers `null` and never stops the stamp.
   *
   * All of it is one database call (`mark_channel_read`), which also keeps the
   * order: the counts, the stamp, then the clear. Only a failed stamp fails
   * the request.
   */
  async markChannelRead(
    channelId: string,
    chapterId: string,
    userId: string,
    options: { previous?: boolean } = {},
  ): Promise<ChannelReadReceipt & { previous?: ChannelUnreadCount | null }> {
    await runWithEarlyReads(() =>
      this.channelAccess.assertChannelAccess(
        channelId,
        chapterId,
        userId,
        'read',
        { between: true },
      ),
    );
    const read = await this.readReceiptRepo.markRead({
      channelId,
      chapterId,
      userId,
      readAt: new Date().toISOString(),
      withPrevious: options.previous === true,
    });
    if (read.previousError) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'chat-read-previous-counts',
        message: `Read before stamp failed for channel ${channelId}`,
        error: new Error(read.previousError),
      });
    }
    if (read.clearError) {
      this.reportFailedClear(channelId, new Error(read.clearError));
    }
    return options.previous
      ? { ...read.receipt, previous: read.previous }
      : read.receipt;
  }

  /**
   * Mark unread (#3723): move the caller's read cursor in the message's
   * channel back to just before it, so it and everything after it count as
   * unread again, as Discord's and Slack's Mark unread do. One millisecond
   * before, because a `Date` holds milliseconds and the column microseconds:
   * the cursor lands strictly before the message, which is what makes it
   * count (`get_channel_unread_counts` counts `created_at > last_read_at`).
   *
   * A timeline message only. A thread reply never counts toward its channel
   * (#3785), so moving the channel's cursor to it would mark the wrong
   * things unread; a deleted message has nothing to come back to. The chat
   * notifications the read cleared stay cleared: the badge is the reminder.
   */
  async markMessageUnread(
    messageId: string,
    chapterId: string,
    userId: string,
  ) {
    const { message } = await this.channelAccess.messageAndChannel(
      messageId,
      chapterId,
      userId,
      'read',
      { between: true },
    );
    if (message.thread_root_id) {
      throw new InvalidInputError(
        "A thread reply can't be marked unread in its channel",
      );
    }
    if (message.is_deleted) {
      throw new InvalidInputError("A deleted message can't be marked unread");
    }
    const before = new Date(Date.parse(message.created_at) - 1).toISOString();
    return this.readReceiptRepo.upsert(message.channel_id, userId, before);
  }

  /**
   * Mark the caller's chat notifications for a channel read, through the
   * instant its receipt now reads (#3788). Awaited, so a client's refetch
   * after the request sees the rows cleared, but best-effort: a failed clear
   * leaves a stale dot in the inbox, which must not fail the read receipt
   * that drives every unread badge.
   */
  async clearChannelNotifications(
    channelId: string,
    chapterId: string,
    userId: string,
    readThrough: string,
  ): Promise<void> {
    try {
      await this.notifications.markChatChannelNotificationsRead(
        userId,
        chapterId,
        channelId,
        readThrough,
      );
    } catch (error) {
      this.reportFailedClear(channelId, error);
    }
  }

  private reportFailedClear(channelId: string, error: unknown): void {
    reportCaughtFailure(this.logger, {
      level: 'warning',
      site: 'chat-read-clears-notifications',
      message: `Could not clear chat notifications for channel ${channelId}`,
      error,
    });
  }
}
