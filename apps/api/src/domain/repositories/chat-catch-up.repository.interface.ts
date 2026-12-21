export const CHAT_CATCH_UP_REPOSITORY = 'CHAT_CATCH_UP_REPOSITORY';

/** One message of a stretch, as stored. Whose it may be read is the service's call. */
export interface CatchUpMessageRow {
  id: string;
  /** Null for an imported Discord message nobody linked to a member. */
  sender_id: string | null;
  content: string;
  created_at: string;
  thread_root_id: string | null;
  mentions: string[] | null;
  /** `text`, `announcement` or `imported` (#4915). Missing reads as `text`. */
  kind?: string;
}

/** Where one written message sits (#4900): what a read around it needs. */
export interface CatchUpMessagePlace {
  channel_id: string;
  created_at: string;
  /** Set when the message is a thread reply. */
  thread_root_id: string | null;
}

export interface CatchUpStretch {
  /** The newest messages of the stretch under the limit, oldest first. */
  messages: CatchUpMessageRow[];
  /** How many messages the stretch holds, read or not. */
  total: number;
}

/**
 * The messages Catch me up reads (#3946): a channel's messages from a moment
 * on, or one thread.
 *
 * Every read is scoped to the chapter and to a chapter channel in the query
 * itself: a direct message, a group DM and the audit-log channel return
 * nothing whatever the caller passes, as the chat index's window read refuses
 * them (`20261112170000_ai_corpus_chat.sql`). Only messages a member wrote
 * are returned: text, announcements and imported history, not deleted and
 * not empty. Cards (events, polls, tasks) and system rows are not
 * conversation.
 *
 * Nothing here authorizes or filters by consent. The caller has checked that
 * the member can read the channel, and decides whose messages are read.
 */
export interface IChatCatchUpRepository {
  /**
   * When the member's unread stretch began: the send time of the `count`th
   * newest message that counted as unread at `asOf` (a timeline message from
   * someone else the member has not blocked, not deleted, not imported: the
   * unread badge's rule, `get_channel_unread_counts`). Null when the channel
   * holds fewer.
   */
  unreadStart(input: {
    chapterId: string;
    channelId: string;
    userId: string;
    count: number;
    asOf: string;
    /** Members the reader blocked, whose messages the badge does not count. */
    blockedUserIds: readonly string[];
  }): Promise<string | null>;

  /**
   * The channel's messages sent at or after `since`: timeline messages and
   * thread replies alike, since a reply is part of what was said.
   */
  readChannelSince(input: {
    chapterId: string;
    channelId: string;
    since: string;
    limit: number;
  }): Promise<CatchUpStretch>;

  /**
   * One thread: its first message and its replies. Null when `rootId` is not
   * a timeline message of this channel. A thread can hang off a card or a
   * deleted message; its replies are still read, without the first message.
   */
  readThread(input: {
    chapterId: string;
    channelId: string;
    rootId: string;
    limit: number;
  }): Promise<CatchUpStretch | null>;

  /**
   * A stretch of the channel bounded on either side (#4900): messages sent at
   * or after `from` and before `before`, either bound optional, timeline
   * messages and thread replies alike. Of a stretch longer than `limit`,
   * `keep` says which end is read: its `newest` messages or its `oldest`.
   * Oldest first either way, and `total` is the whole stretch.
   */
  readChannelWindow(input: {
    chapterId: string;
    channelId: string;
    from?: string;
    before?: string;
    limit: number;
    keep: 'newest' | 'oldest';
  }): Promise<CatchUpStretch>;

  /**
   * A conversation read in the order it was indexed (#8400): oldest timeline
   * root first, each thread's replies right after their root, starting from
   * `anchorId` (or its thread root when the anchor is a reply, dropping rows
   * ordered before the anchor) and falling back to `anchorAt` when the anchor
   * is gone. `messages` are in conversation order, not sorted by send time.
   */
  readConversationFrom(input: {
    chapterId: string;
    channelId: string;
    anchorId?: string | null;
    anchorAt?: string | null;
    before?: string;
    limit: number;
  }): Promise<CatchUpStretch>;

  /**
   * Where a message is, when it is one this repository would read: written
   * by a member, not deleted, in a chapter channel of this chapter, and not
   * under a recruitment candidate's card. Null otherwise, so a message id
   * from a direct message or another chapter finds nothing.
   */
  locateMessage(input: {
    chapterId: string;
    messageId: string;
  }): Promise<CatchUpMessagePlace | null>;

  /**
   * {@link locateMessage} for many: each of `messageIds` that is still one
   * this repository would read, by id. An id that finds nothing is left out.
   * Ask History asks it on each open, to tell whether a message a kept
   * answer read is still there (#7425).
   */
  locateMessages(input: {
    chapterId: string;
    messageIds: readonly string[];
  }): Promise<Map<string, CatchUpMessagePlace>>;

  /**
   * Which of these thread roots are a recruitment candidate's card. The
   * replies under one are talk about a prospect, and no rush
   * data reaches a model (`spec/behavior/ai.md`), so every read leaves them
   * out: a stretch here, and messages a caller already holds
   * (`ChatCatchUpService.readableAmong`).
   */
  findRushRootIds(rootIds: readonly string[]): Promise<ReadonlySet<string>>;
}
