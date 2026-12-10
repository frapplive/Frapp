import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  REACTION_NOTIFICATION_CATEGORY,
  SYSTEM_SENDER_ID,
} from '@repo/validation';
import type { ChatMessage } from '#domain/entities/chat.entity';
import {
  CHAT_CHANNEL_REPOSITORY,
  CHAT_MESSAGE_ACTION_REPOSITORY,
  type IChatChannelRepository,
  type IChatMessageActionRepository,
} from '#domain/repositories/chat.repository.interface';
import {
  CHAT_NOTIFICATION_PREFERENCE_REPOSITORY,
  type IChatNotificationPreferenceRepository,
} from '#domain/repositories/chat-notification-preference.repository.interface';
import {
  CHAT_REACTION_PUSH_REPOSITORY,
  type IChatReactionPushRepository,
} from '#domain/repositories/chat-reaction-push.repository.interface';
import {
  USER_REPOSITORY,
  type IUserRepository,
} from '#domain/repositories/user.repository.interface';
import {
  isReactionActionType,
  REACTION_ACTION_PREFIX,
} from '#domain/utils/message-action-types';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import { ChannelAccessService } from './channel-access.service';
import { ChatBlockService } from './chat-block.service';
import { chatPushPreview } from './chat-push-preview';
import { NotificationService } from './notification.service';
import { resolveLevel } from './push-rules';

/**
 * How long after a reaction pings its message's author the reactions after it
 * fold into the same in-app row without pinging again (Paul, 2026-12-10:
 * "First pings, rest fold in"). Ten minutes is long enough that a popular
 * post pings once while the chapter reacts to it, and short enough that a
 * reaction later in the day is news again.
 */
export const REACTION_FOLD_WINDOW_MS = 10 * 60 * 1000;

/**
 * Who a reaction notification names, newest first: "Sam reacted 👍 to your
 * message", "Sam and Alex reacted to your message", "Sam and 3 others reacted
 * to your message". `names` holds the first two reactors' names; `total` is
 * how many members reacted.
 */
export function reactionTitle(
  names: readonly string[],
  total: number,
  emoji: string | null,
): string {
  const [first, second] = names;
  if (total <= 1 || !second) {
    return emoji
      ? `${first} reacted ${emoji} to your message`
      : `${first} reacted to your message`;
  }
  if (total === 2) return `${first} and ${second} reacted to your message`;
  return `${first} and ${total - 1} others reacted to your message`;
}

/**
 * Slack for comparing a reaction's `created_at` (the database's clock, taken
 * as the reaction was saved) with the claim's `pushed_at` (taken a moment
 * later), so the reaction that opened a window counts in it.
 */
const SAME_WINDOW_SLACK_MS = 60 * 1000;

/**
 * Tells a message's author when someone reacts to it (#7559, a chapter
 * member's ask). Only the author, never the channel: a reaction is said to
 * the person who wrote the message.
 *
 * Nothing is sent for a reaction on your own message, on an imported or
 * system message, between members where either has blocked the other, to an
 * author who can no longer read the channel, or in a channel or DM the author
 * has set to Off. A channel on Mentions still tells them, because a reaction
 * on their message is about them, as a mention is. The member's "Reactions to
 * your messages" switch and quiet hours apply in `NotificationService`.
 *
 * The first reaction pings; the ones in the next
 * {@link REACTION_FOLD_WINDOW_MS} fold into the in-app row it wrote ("Sam and
 * 3 others reacted to your message") and ping nobody.
 *
 * Best-effort: the reaction has already been saved, so a failure here is
 * reported and swallowed, never thrown at the member who reacted.
 */
@Injectable()
export class ChatReactionNotifyService {
  private readonly logger = new Logger(ChatReactionNotifyService.name);

  constructor(
    @Inject(CHAT_REACTION_PUSH_REPOSITORY)
    private readonly claims: IChatReactionPushRepository,
    @Inject(CHAT_MESSAGE_ACTION_REPOSITORY)
    private readonly actionRepo: IChatMessageActionRepository,
    @Inject(CHAT_CHANNEL_REPOSITORY)
    private readonly channelRepo: IChatChannelRepository,
    @Inject(CHAT_NOTIFICATION_PREFERENCE_REPOSITORY)
    private readonly prefRepo: IChatNotificationPreferenceRepository,
    @Inject(USER_REPOSITORY)
    private readonly userRepo: IUserRepository,
    private readonly channelAccess: ChannelAccessService,
    private readonly chatBlocks: ChatBlockService,
    private readonly notifications: NotificationService,
  ) {}

  async onReaction(
    message: ChatMessage,
    chapterId: string,
    reactorId: string,
    actionType: string,
  ): Promise<void> {
    if (!isReactionActionType(actionType)) return;
    const authorId = message.sender_id;
    if (!authorId || authorId === reactorId || authorId === SYSTEM_SENDER_ID) {
      return;
    }
    try {
      await this.notifyAuthor(
        message,
        chapterId,
        authorId,
        reactorId,
        actionType,
      );
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'chat-reaction-notify',
        message: `Could not tell the author of message ${message.id} about a reaction`,
        error,
      });
    }
  }

  private async notifyAuthor(
    message: ChatMessage,
    chapterId: string,
    authorId: string,
    reactorId: string,
    actionType: string,
  ): Promise<void> {
    if (!(await this.allowed(message, chapterId, authorId, reactorId))) return;

    const emoji = actionType.slice(REACTION_ACTION_PREFIX.length) || null;
    const claim = await this.claims.claim(message.id, REACTION_FOLD_WINDOW_MS);
    if (claim.outcome === 'gone') return;

    if (claim.outcome === 'push') {
      const [reactorName] = await this.namesOf([reactorId]);
      const target = message.thread_root_id
        ? {
            screen: 'chat',
            channelId: message.channel_id,
            threadRootId: message.thread_root_id,
          }
        : { screen: 'chat', channelId: message.channel_id };
      const notificationId = await this.notifications.notifyUser(
        authorId,
        chapterId,
        {
          title: reactionTitle([reactorName], 1, emoji),
          body: chatPushPreview(message),
          category: REACTION_NOTIFICATION_CATEGORY,
          priority: 'NORMAL',
          // The conversation's iOS stack, so reading it clears this too.
          threadId: `chat:${message.channel_id}`,
          data: { target, senderId: reactorId, reaction: true },
          chatMessageId: message.id,
        },
      );
      if (notificationId) {
        await this.claims.recordNotification(message.id, notificationId);
      }
      return;
    }

    // A fold: rename the row after everyone who reacted since it was written.
    if (!claim.notificationId) return;
    const reactors = await this.reactorsSince(
      message.id,
      chapterId,
      authorId,
      claim.since,
    );
    // The reaction that woke this may already be gone again; keep the row.
    if (!reactors.includes(reactorId)) return;
    const names = await this.namesOf(reactors.slice(0, 2));
    const lone = reactors.length === 1;
    await this.notifications.foldIntoRow(
      claim.notificationId,
      authorId,
      chapterId,
      {
        title: reactionTitle(names, reactors.length, lone ? emoji : null),
        data: { senderId: reactors[0] },
      },
    );
  }

  /** Whether this author may hear about this reactor at all. */
  private async allowed(
    message: ChatMessage,
    chapterId: string,
    authorId: string,
    reactorId: string,
  ): Promise<boolean> {
    const [authorBlocks, reactorBlocks] = await Promise.all([
      this.chatBlocks.listBlockedUserIds(chapterId, authorId),
      this.chatBlocks.listBlockedUserIds(chapterId, reactorId),
    ]);
    if (authorBlocks.includes(reactorId) || reactorBlocks.includes(authorId)) {
      return false;
    }
    const [canRead, channel, prefs] = await Promise.all([
      this.channelAccess.canRead(message.channel_id, chapterId, authorId),
      this.channelRepo.findById(message.channel_id, chapterId),
      this.prefRepo.findForUsers([authorId], chapterId),
    ]);
    if (!canRead || !channel) return false;
    const level = resolveLevel(
      channel,
      message.kind ?? 'text',
      prefs.get(authorId) ?? [],
    );
    return level !== 'off';
  }

  /**
   * The members who reacted since `since`, newest first, each once: not the
   * author, and nobody the author has blocked.
   */
  private async reactorsSince(
    messageId: string,
    chapterId: string,
    authorId: string,
    since: string,
  ): Promise<string[]> {
    const [actions, blocked] = await Promise.all([
      this.actionRepo.findEveryActionOnMessages([messageId]),
      this.chatBlocks.listBlockedUserIds(chapterId, authorId),
    ]);
    const sinceMs = Date.parse(since) - SAME_WINDOW_SLACK_MS;
    const seen = new Set<string>();
    return actions
      .filter(
        (action) =>
          isReactionActionType(action.action_type) &&
          action.user_id !== authorId &&
          !blocked.includes(action.user_id) &&
          Date.parse(action.created_at) >= sinceMs,
      )
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
      .map((action) => action.user_id)
      .filter((userId) => !seen.has(userId) && (seen.add(userId), true));
  }

  /** Display names for `userIds`, in order; "Someone" where none is set. */
  private async namesOf(userIds: string[]): Promise<string[]> {
    const identities = await this.userRepo.findDisplayIdentitiesByIds(userIds);
    const byId = new Map(
      identities.map((identity) => [
        identity.id,
        identity.display_name?.trim(),
      ]),
    );
    return userIds.map((id) => byId.get(id) || 'Someone');
  }
}
