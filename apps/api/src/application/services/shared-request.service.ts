import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  SHARED_REQUESTS_PER_DAY,
  SHARED_REQUESTS_PER_WEEK,
  SHARED_REQUESTS_TO_A_CHAPTER_PER_WEEK,
  SHARED_START_AFTER_HOURS,
  SHARED_STARTS_PER_DAY,
} from '@repo/validation';
import { NotFoundError } from '#domain/errors/domain-error';
import { sharedChatRefusal } from '#domain/errors/shared-chat-refusal';
import {
  SHARED_CONVERSATION_REPOSITORY,
  type ISharedConversationRepository,
  type OutsidePersonRef,
} from '#domain/repositories/shared-conversation.repository.interface';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import { AnalyticsService } from './analytics.service';
import { betweenNotice, nameWithChapter } from './between-chapters-notice';
import { ChatBlockService } from './chat-block.service';
import { chatPushThreadId } from './chat-push-preview';
import { NotificationService } from './notification.service';
import { ProfilePhotoUrlService } from './profile-photo-url.service';
import {
  SharedConversationService,
  type SharedDirectView,
  type StartedDirectView,
} from './shared-conversation.service';
import { sentRequestView, type SentRequestView } from './shared-request-views';

/** The iOS stack every request's push shares, so several make one. */
const REQUESTS_THREAD_ID = 'chat-requests';

const DIRECT = { type: 'SHARED_DM', chapter_id: null };

/** One of the two: the request, or the conversation to send the words in. */
export type SentSharedRequestView =
  | { request: SentRequestView; conversation: null }
  | { request: null; conversation: StartedDirectView };

/**
 * A first message to someone at another chapter that waits for them to accept
 * it (`spec/behavior/chat/between-chapters.md` § Requests).
 *
 * A sender must never be able to tell a declined or blocked request from one
 * that waits. So nothing here reads a request for them but through
 * `findRequestsSent`, which has no column that could say, and nothing waits to
 * learn whether the person asked was told.
 */
@Injectable()
export class SharedRequestService {
  private readonly logger = new Logger(SharedRequestService.name);

  constructor(
    @Inject(SHARED_CONVERSATION_REPOSITORY)
    private readonly shared: ISharedConversationRepository,
    private readonly conversations: SharedConversationService,
    private readonly notifications: NotificationService,
    private readonly blocks: ChatBlockService,
    private readonly photos: ProfilePhotoUrlService,
    private readonly analytics: AnalyticsService,
  ) {}

  async send(
    chapterId: string,
    userId: string,
    person: OutsidePersonRef,
    message: { words: string; clientMessageId: string },
  ): Promise<SentSharedRequestView> {
    const sent = await this.shared.sendRequest(
      chapterId,
      userId,
      person,
      message,
      {
        startsPerDay: SHARED_STARTS_PER_DAY,
        afterHours: SHARED_START_AFTER_HOURS,
        perDay: SHARED_REQUESTS_PER_DAY,
        perWeek: SHARED_REQUESTS_PER_WEEK,
        perChapter: SHARED_REQUESTS_TO_A_CHAPTER_PER_WEEK,
      },
    );
    if (sent.refused) {
      void this.analytics.trackForChapter('shared-request-refused', chapterId, {
        reason: sent.refused,
      });
      throw sharedChatRefusal(sent.refused);
    }
    if (sent.channel_id !== undefined) {
      return {
        request: null,
        conversation: await this.conversations.started(chapterId, userId, sent),
      };
    }

    const requestId = sent.request_id;
    const [row] = await this.photos.signRows(
      await this.shared.findRequestsSent(chapterId, userId, requestId),
      ({ user_id }) => user_id,
    );
    if (sent.created) {
      void this.tellAsked(person, requestId);
      void this.analytics.trackForChapter('shared-request-sent', chapterId, {
        chapter_kind: row?.chapter_kind ?? null,
      });
    }
    if (row) return { request: sentRequestView(row), conversation: null };
    // Accepted between the write and this read, which makes it a conversation,
    // or the other chapter was deleted meanwhile.
    const conversation = await this.conversations.direct(
      chapterId,
      userId,
      ({ request_id }) => request_id === requestId,
    );
    if (!conversation) throw sharedChatRefusal('not_found');
    return {
      request: null,
      conversation: { ...conversation, accepted: false },
    };
  }

  /** The person asked looked at it. */
  async open(chapterId: string, userId: string, id: string): Promise<void> {
    if (!(await this.shared.openRequest(chapterId, userId, id))) {
      throw new NotFoundError('Request not found');
    }
    await this.notifications.markRequestNotificationRead(userId, chapterId, id);
  }

  /** The conversation it becomes. Accepting again answers the same one. */
  async accept(
    chapterId: string,
    userId: string,
    id: string,
  ): Promise<SharedDirectView> {
    const answer = await this.shared.acceptRequest(chapterId, userId, id);
    if (!answer) throw new NotFoundError('Request not found');
    if (answer.refused) throw sharedChatRefusal(answer.refused);
    if (answer.accepted) {
      void this.analytics.trackForChapter(
        'shared-request-accepted',
        chapterId,
        { how: 'accept' },
      );
      void this.tellSender(answer, userId);
    }
    const conversation = await this.conversations.direct(
      chapterId,
      userId,
      ({ channel_id }) => channel_id === answer.channel_id,
    );
    if (!conversation) throw new NotFoundError('Request not found');
    return conversation;
  }

  /** The sender hears nothing of it, and neither does anyone else. */
  async decline(
    chapterId: string,
    userId: string,
    id: string,
    block: boolean,
  ): Promise<void> {
    if (!(await this.shared.declineRequest(chapterId, userId, id, block))) {
      throw new NotFoundError('Request not found');
    }
  }

  /**
   * Tells the person asked, if they are shown the request at all: someone who
   * blocked the sender isn't. The words stay out, because they would be on a
   * lock screen before anyone accepted them. Never throws, and never awaited.
   */
  private async tellAsked(
    { user_id, chapter_id }: OutsidePersonRef,
    requestId: string,
  ): Promise<void> {
    try {
      const [request] = await this.shared.findRequestsReceived(
        chapter_id,
        user_id,
        requestId,
      );
      if (!request) return;
      await this.notifications.notifyUser(user_id, chapter_id, {
        title: nameWithChapter(request.name, request.chapter_name),
        body: 'Sent you a request',
        category: 'chat',
        priority: 'NORMAL',
        threadId: REQUESTS_THREAD_ID,
        data: {
          // `chat`, so an app that doesn't know requests keeps it off its icon.
          target: { screen: 'chat', requestId },
          senderId: request.user_id,
          chatKind: 'dm',
          ...betweenNotice(DIRECT, request.name),
        },
      });
    } catch (error) {
      this.reportNotice('shared-request-notice', error);
    }
  }

  /**
   * Tells the sender it was accepted, naming the other person as the sender
   * reads them. Only for a press of Accept: someone who accepts by writing is
   * told of by their message. Never throws, and never awaited.
   */
  private async tellSender(
    {
      channel_id,
      from_user_id,
      from_chapter_id,
    }: { channel_id: string; from_user_id: string; from_chapter_id: string },
    acceptedBy: string,
  ): Promise<void> {
    try {
      const [told] = await this.blocks.filterOutBlockersIn(DIRECT, acceptedBy, [
        from_user_id,
      ]);
      if (!told) return;
      const directs = await this.shared.findDirects(
        from_chapter_id,
        from_user_id,
      );
      const accepted = directs.find((row) => row.channel_id === channel_id);
      if (!accepted) return;
      await this.notifications.notifyUser(from_user_id, from_chapter_id, {
        title: nameWithChapter(
          accepted.name,
          accepted.chapter_name ?? undefined,
        ),
        body: 'Accepted your request',
        category: 'chat',
        priority: 'NORMAL',
        threadId: chatPushThreadId(channel_id),
        data: {
          target: { screen: 'chat', channelId: channel_id },
          senderId: acceptedBy,
          chatKind: 'dm',
          ...betweenNotice(DIRECT, accepted.name),
        },
      });
    } catch (error) {
      this.reportNotice('shared-request-accepted-notice', error);
    }
  }

  private reportNotice(site: string, error: unknown): void {
    reportCaughtFailure(this.logger, {
      level: 'warning',
      site,
      message: 'Could not tell someone about a request between chapters',
      error,
    });
  }
}
