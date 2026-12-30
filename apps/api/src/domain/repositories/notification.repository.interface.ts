import type {
  Notification,
  PushReceiptTicket,
  PushToken,
  NotificationPreference,
  UserSettings,
} from '../entities/notification.entity';

export const NOTIFICATION_REPOSITORY = 'NOTIFICATION_REPOSITORY';
export const PUSH_TOKEN_REPOSITORY = 'PUSH_TOKEN_REPOSITORY';
export const PUSH_RECEIPT_TICKET_REPOSITORY = 'PUSH_RECEIPT_TICKET_REPOSITORY';
export const NOTIFICATION_PREFERENCE_REPOSITORY =
  'NOTIFICATION_PREFERENCE_REPOSITORY';
export const USER_SETTINGS_REPOSITORY = 'USER_SETTINGS_REPOSITORY';

/** Which rows about conversations between chapters a list may hold. */
export interface BetweenNoticeFilter {
  places: readonly { channelId: string; since: string | null }[];
  /** The requests that wait for the member, by id. */
  requests: readonly string[];
  withholdFrom: readonly string[];
}

export interface INotificationRepository {
  /**
   * Null when the database drops the row: a chat row whose message was
   * deleted (or removed) before it landed (#4418,
   * `notifications_skip_deleted_message`).
   */
  create(data: Partial<Notification>): Promise<Notification | null>;
  createMany(data: Partial<Notification>[]): Promise<Notification[]>;
  /**
   * The member's newest in-app rows in this chapter: up to `limit` chat rows
   * (`data.target.screen` is `chat`) and, apart, up to `limit` rows of every
   * other kind, merged newest first (#7080), so a busy chat never pushes a
   * task or a reminder off the page. The answer can hold `2 × limit` rows.
   *
   * `withholdChatFrom`, when non-empty, leaves out every chat row (`data.target
   * .screen` is `chat`) whose `data.senderId` is one of those users, and every
   * chat row that records no sender at all (written before #2715), in the query
   * itself so `limit` still counts rows the member is served. Rows of any other
   * kind are untouched.
   *
   * `between`, when given, leaves out every chat row about a conversation
   * between chapters (`data.between`) but those from one of `places` since that
   * place began and those that open one of `requests`, and any from someone in
   * `withholdFrom`. It fills a page that
   * the caller's own filter left short, and doesn't stand in for that filter.
   *
   * `limit` is required: a member's history only grows, and an unbounded read
   * would be cut silently at PostgREST's 1,000-row cap (#4410). The
   * repository clamps it to `clampListLimit`'s bounds.
   */
  findByUser(
    userId: string,
    chapterId: string,
    options: {
      limit: number;
      withholdChatFrom?: readonly string[];
      between?: BetweenNoticeFilter;
    },
  ): Promise<Notification[]>;
  findById(id: string, chapterId: string): Promise<Notification | null>;
  /**
   * Change a member's own row in place: its title, its data, whether it is
   * read, and where it sorts (#7559, a reaction folding into the row its first one wrote).
   */
  update(
    id: string,
    userId: string,
    chapterId: string,
    patch: Pick<
      Partial<Notification>,
      'title' | 'data' | 'read_at' | 'created_at'
    >,
  ): Promise<void>;
  markRead(
    id: string,
    userId: string,
    chapterId: string,
  ): Promise<Notification>;
  /**
   * Mark read every unread chat row (`data.target.screen` is `chat`) this
   * member has for `channelId`, created at or before `readThrough` (#3788).
   * A row created after that instant is about a message the member has not
   * seen, so it stays unread.
   *
   * `threadRootId` scopes it to one message thread's rows (#3785); without it
   * only timeline rows clear, because reading the channel is not reading its
   * threads.
   */
  markChatChannelRead(
    userId: string,
    chapterId: string,
    channelId: string,
    readThrough: string,
    threadRootId?: string,
  ): Promise<void>;
  /** Mark read what told this member of the request between chapters. */
  markRequestRead(
    userId: string,
    chapterId: string,
    requestId: string,
  ): Promise<void>;
  /**
   * Mark read every unread row this member has in the chapter, created at or
   * before `readThrough` (#3929), and return how many changed. `screens`
   * narrows it to rows whose `data.target.screen` is one of them; omitted, it
   * is every row, chat rows the in-app list withholds included.
   */
  markAllRead(
    userId: string,
    chapterId: string,
    readThrough: string,
    screens?: readonly string[],
    ids?: readonly string[],
  ): Promise<number>;
  /**
   * Delete the named rows that belong to `userId` in `chapterId` (#3948),
   * answering how many went. An id that isn't theirs matches nothing.
   */
  deleteMany(
    userId: string,
    chapterId: string,
    ids: readonly string[],
  ): Promise<number>;
  /**
   * Delete every row that told members task `taskId` was marked done: the
   * officer's review row (`data.target.view` is `review`) and a follower's
   * "finished" row (`data.about` is `task-completed`), from this completion
   * and any before it. Whatever reopens a completion (a take-back, a
   * send-back, a reassign) calls it, so Activity never says a task was
   * finished once it is open again. Answers how many went.
   */
  deleteTaskCompletionRows(chapterId: string, taskId: string): Promise<number>;
  /**
   * Delete every chat row `userId` has in `chapterId` for one conversation
   * (#3948): channel `channelId`'s own rows, or with `threadRootId` that
   * thread's, created at or before `through`, leaving rows that mention them.
   * Answers how many went.
   */
  deleteConversation(
    userId: string,
    chapterId: string,
    conversation: { channelId: string; threadRootId?: string },
    through: string,
  ): Promise<number>;
  /**
   * Replace the body of the rows in the chapter that quote chat message
   * `messageId` (an edit, #4418), for the members in `userIds` only. Deletes need no call: a trigger on
   * `chat_messages` removes those rows with the message.
   */
  rewriteChatMessageBody(
    chapterId: string,
    messageId: string,
    body: string,
    userIds: readonly string[],
  ): Promise<void>;
}

/**
 * What one register writes. What a build can draw and open is always there: a
 * phone that doesn't say so can't, and a wrong yes mustn't outlive its build.
 */
export type PushTokenRegistration = Pick<
  PushToken,
  | 'last_registered_at'
  | 'draws_chat_pushes'
  | 'opens_shared_chats'
  | 'opens_shared_direct'
  | 'opens'
> &
  Partial<Pick<PushToken, 'device_name' | 'notifications_enabled'>>;

export interface IPushTokenRepository {
  create(data: Partial<PushToken>): Promise<PushToken>;
  findByUser(userId: string): Promise<PushToken[]>;
  findByUserIds(userIds: string[]): Promise<PushToken[]>;
  findById(id: string): Promise<PushToken | null>;
  findByToken(token: string): Promise<PushToken | null>;
  /**
   * A re-register by the token's own member. Writes what `phone` holds and
   * leaves the rest as stored, so a field it leaves out is one an older build
   * doesn't know. Null when no row with that id belongs to the user any more.
   */
  markRegistered(
    id: string,
    userId: string,
    phone: PushTokenRegistration,
  ): Promise<PushToken | null>;
  delete(id: string, userId: string): Promise<void>;
  deleteByToken(token: string): Promise<void>;
  /**
   * Delete the row only when it was last registered before `before`: a late
   * receipt saying the token was dead must not delete a row the phone has
   * registered again since (a reinstall can bring back the same token).
   */
  deleteIfRegisteredBefore(id: string, before: string): Promise<void>;
}

/**
 * Accepted pushes waiting for their Expo receipt (#1517). The receipt sweep
 * reads them by age, and deletes each one it has read; rows past Expo's
 * one-day receipt life are deleted unread.
 */
export interface IPushReceiptTicketRepository {
  insertMany(
    tickets: readonly Pick<
      PushReceiptTicket,
      'ticket_id' | 'push_token_id' | 'category'
    >[],
  ): Promise<void>;
  /**
   * One page of tickets sent before `to`, oldest first by
   * `(sent_at, ticket_id)`, starting after `after` (the last row of the page
   * before) or, with none, at `from`.
   */
  findPageSentBefore(
    from: string,
    to: string,
    after: Pick<PushReceiptTicket, 'sent_at' | 'ticket_id'> | null,
    limit: number,
  ): Promise<PushReceiptTicket[]>;
  deleteByTicketIds(ticketIds: readonly string[]): Promise<void>;
  /** Deletes the tickets sent before `cutoff`, and answers how many. */
  deleteSentBefore(cutoff: string): Promise<number>;
}

export interface INotificationPreferenceRepository {
  findByUserAndChapter(
    userId: string,
    chapterId: string,
  ): Promise<NotificationPreference[]>;
  upsert(
    data: Partial<NotificationPreference>,
  ): Promise<NotificationPreference>;
  findByUserChapterCategory(
    userId: string,
    chapterId: string,
    category: string,
  ): Promise<NotificationPreference | null>;
  findByUsersChapterCategory(
    userIds: string[],
    chapterId: string,
    category: string,
  ): Promise<NotificationPreference[]>;
}

export interface IUserSettingsRepository {
  findByUser(userId: string): Promise<UserSettings | null>;
  findByUserIds(userIds: string[]): Promise<UserSettings[]>;
  upsert(data: Partial<UserSettings>): Promise<UserSettings>;
  /**
   * Record the zone the member's device reports, creating their row if they
   * have none, and leaving every other column as it is.
   */
  setTimeZone(userId: string, timeZone: string): Promise<void>;
}
