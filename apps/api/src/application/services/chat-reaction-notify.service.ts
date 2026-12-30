import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  REACTION_NOTIFICATION_CATEGORY,
  SYSTEM_SENDER_ID,
  isBetweenChapters,
} from '@repo/validation';
import type {
  ChatChannelPushRouting,
  ChatMessage,
} from '#domain/entities/chat.entity';
import type { ChatChannelReader } from '#domain/entities/shared-conversation.entity';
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
  SHARED_CONVERSATION_REPOSITORY,
  type ISharedConversationRepository,
} from '#domain/repositories/shared-conversation.repository.interface';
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
import {
  MEMBER_REPOSITORY,
  type IMemberRepository,
} from '#domain/repositories/member.repository.interface';
import { readShownNicknames } from './shown-nicknames';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import {
  betweenNotice,
  nameInSentence,
  readTenantNames,
  sharedMessageReaders,
} from './between-chapters-notice';
import { ChannelAccessService } from './channel-access.service';
import { ChatBlockService } from './chat-block.service';
import { ChatEventNamesService } from './chat-event-names.service';
import { chatPushPreview, chatPushThreadId } from './chat-push-preview';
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

/** The author, who may hear about this reaction, and where they read it. */
interface AuthorPlace {
  /**
   * The chapter they read the channel for, whose list their row goes in. It is
   * the reactor's too in a chapter's own channel, and may not be between
   * chapters.
   */
  chapterId: string;
  /** Whose words they don't see there. */
  blocks: string[];
  channel: ChatChannelPushRouting;
  /** Who reads the message, between chapters; null in a chapter's own channel. */
  readers: ChatChannelReader[] | null;
}

/** Message kinds no reaction notice goes out for (see `allowed`). */
const SILENT_KINDS: ReadonlySet<string> = new Set([
  'imported',
  'ask_answer',
  'system_audit',
]);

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
    /** Reactors' nicknames in the chapter (#8231), which the push names them by. */
    @Inject(MEMBER_REPOSITORY)
    private readonly memberRepo: IMemberRepository,
    private readonly channelAccess: ChannelAccessService,
    private readonly chatBlocks: ChatBlockService,
    private readonly eventNames: ChatEventNamesService,
    private readonly notifications: NotificationService,
    /** Between chapters: who reads it for which chapter, and those chapters' names. */
    @Inject(SHARED_CONVERSATION_REPOSITORY)
    private readonly shared: ISharedConversationRepository,
    @Inject(CHAT_MESSAGE_REPOSITORY)
    private readonly messageRepo: IChatMessageRepository,
    @Inject(CHAPTER_REPOSITORY)
    private readonly chapterRepo: IChapterRepository,
  ) {}

  /** `chapterId` is the one the reactor's request names. */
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
    const author = await this.allowed(message, chapterId, authorId, reactorId);
    if (!author) return;

    const emoji = actionType.slice(REACTION_ACTION_PREFIX.length) || null;
    const claim = await this.claims.claim(message.id, REACTION_FOLD_WINDOW_MS);
    if (claim.outcome === 'gone') return;

    if (claim.outcome === 'push') {
      try {
        await this.push(message, author, authorId, reactorId, emoji);
      } catch (error) {
        // A first ping that never went out must not hold the window, or every
        // reaction in the next ten minutes would fold into no row at all.
        await this.claims.release(message.id).catch(() => undefined);
        throw error;
      }
      return;
    }

    // A fold: rename the row after everyone who reacted since it was written.
    if (!claim.notificationId) return;
    const reactors = await this.reactorsSince(
      message.id,
      author,
      authorId,
      claim.since,
    );
    // The reaction that woke this may already be gone again; keep the row.
    if (!reactors.includes(reactorId)) return;
    const names = await this.namesOf(author, reactors.slice(0, 2));
    const [newest] = names;
    const lone = reactors.length === 1;
    await this.notifications.foldIntoRow(
      claim.notificationId,
      authorId,
      author.chapterId,
      {
        title: reactionTitle(
          names.map((reactor) => nameInSentence(reactor.name, reactor.chapter)),
          reactors.length,
          lone ? emoji : null,
        ),
        data: {
          senderId: reactors[0],
          ...(author.readers
            ? betweenNotice(author.channel, newest?.name)
            : {}),
        },
      },
    );
  }

  /** The first reaction's ping, and the row later ones fold into. */
  private async push(
    message: ChatMessage,
    author: AuthorPlace,
    authorId: string,
    reactorId: string,
    emoji: string | null,
  ): Promise<void> {
    const [[reactor], events] = await Promise.all([
      this.namesOf(author, [reactorId]),
      // An event is one chapter's, so none is named between them.
      author.readers
        ? undefined
        : this.eventNames.forMember([message], author.chapterId, authorId),
    ]);
    const target = message.thread_root_id
      ? {
          screen: 'chat',
          channelId: message.channel_id,
          threadRootId: message.thread_root_id,
        }
      : { screen: 'chat', channelId: message.channel_id };
    // A forward of someone the author has since blocked reads only that it
    // was forwarded, as the chat push reads it for them.
    const originalAuthor = message.forwarded_from?.sender_id ?? null;
    const notificationId = await this.notifications.notifyUser(
      authorId,
      author.chapterId,
      {
        title: reactionTitle(
          [nameInSentence(reactor.name, reactor.chapter)],
          1,
          emoji,
        ),
        body: chatPushPreview(message, {
          withholdForwarded:
            !!originalAuthor && author.blocks.includes(originalAuthor),
          events,
        }),
        category: REACTION_NOTIFICATION_CATEGORY,
        priority: 'NORMAL',
        // The conversation's iOS stack, so reading it clears this too.
        threadId: chatPushThreadId(message.channel_id),
        data: {
          target,
          senderId: reactorId,
          reaction: true,
          ...(author.readers
            ? betweenNotice(author.channel, reactor.name)
            : {}),
        },
        chatMessageId: message.id,
      },
    );
    if (notificationId) {
      await this.claims.recordNotification(message.id, notificationId);
    }
  }

  /**
   * Where this author would hear about this reactor, or null when they may
   * not at all.
   */
  private async allowed(
    message: ChatMessage,
    reactorChapterId: string,
    authorId: string,
    reactorId: string,
  ): Promise<AuthorPlace | null> {
    // Never for an imported archive row (a linked member's Discord history
    // still carries their id) or a Frapp Intelligence answer, as no chat push
    // goes out for one (`decidePush`), whatever the author's level.
    if (SILENT_KINDS.has(message.kind ?? 'text')) return null;
    const channel = await this.channelRepo.findPushRouting(message.channel_id);
    if (!channel) return null;

    const readers = isBetweenChapters(channel)
      ? await sharedMessageReaders(this.shared, this.messageRepo, message)
      : null;
    const chapterId = readers
      ? readers.find(({ user_id }) => user_id === authorId)?.chapter_id
      : reactorChapterId;
    if (!chapterId) return null;

    const [blocks, reactorBlocks, canRead, prefs] = await Promise.all([
      this.chatBlocks.blockedIn(channel, chapterId, authorId),
      this.chatBlocks.blockedIn(channel, reactorChapterId, reactorId),
      // Between chapters, being one of its readers was the whole question.
      readers
        ? true
        : this.channelAccess.canRead(channel.id, chapterId, authorId),
      this.prefRepo.findForUsers([authorId], chapterId),
    ]);
    if (blocks.includes(reactorId) || reactorBlocks.includes(authorId)) {
      return null;
    }
    if (!canRead) return null;
    const level = resolveLevel(
      channel,
      message.kind ?? 'text',
      prefs.get(authorId) ?? [],
    );
    return level === 'off' ? null : { chapterId, blocks, channel, readers };
  }

  /**
   * The members who reacted since `since`, newest first, each once: not the
   * author, and nobody blocked either way.
   */
  private async reactorsSince(
    messageId: string,
    { channel, blocks }: AuthorPlace,
    authorId: string,
    since: string,
  ): Promise<string[]> {
    const actions = await this.actionRepo.findEveryActionOnMessages([
      messageId,
    ]);
    const sinceMs = Date.parse(since) - SAME_WINDOW_SLACK_MS;
    const seen = new Set<string>();
    const reactors = actions
      .filter(
        (action) =>
          isReactionActionType(action.action_type) &&
          action.user_id !== authorId &&
          !blocks.includes(action.user_id) &&
          Date.parse(action.created_at) >= sinceMs,
      )
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
      .map((action) => action.user_id)
      .filter((userId) => !seen.has(userId) && (seen.add(userId), true));
    // Nor anyone who has blocked the author: they are not named to them.
    return this.chatBlocks.filterOutBlockersIn(channel, authorId, reactors);
  }

  /**
   * Who `userIds` are, in order: their nickname in this chapter when it
   * shows one (#8231), else their display name; "Someone" where neither is set.
   * Between chapters it is their display name and their chapter's, because a
   * nickname is only for people in their own.
   */
  private async namesOf(
    { chapterId, readers }: AuthorPlace,
    userIds: string[],
  ): Promise<{ name: string; chapter?: string }[]> {
    const chapterOf = new Map(
      readers?.map(({ user_id, chapter_id }) => [user_id, chapter_id]),
    );
    const [identities, nicknames, chapters] = await Promise.all([
      this.userRepo.findDisplayIdentitiesByIds(userIds),
      readers
        ? new Map<string, string>()
        : readShownNicknames(this.memberRepo, this.logger, chapterId, userIds),
      readers
        ? readTenantNames(
            this.chapterRepo,
            this.logger,
            userIds.map((id) => chapterOf.get(id)),
          )
        : new Map<string, string>(),
    ]);
    const byId = new Map(
      identities.map((identity) => [
        identity.id,
        identity.display_name?.trim(),
      ]),
    );
    return userIds.map((id) => ({
      name: nicknames.get(id) || byId.get(id) || 'Someone',
      chapter: chapters.get(chapterOf.get(id) ?? ''),
    }));
  }
}
