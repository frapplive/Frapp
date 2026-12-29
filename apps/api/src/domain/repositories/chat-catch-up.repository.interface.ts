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

/** A message someone posted a file with (#9330). */
export interface CatchUpFileMessageRow extends CatchUpMessageRow {
  channel_id: string;
  /** Its files' names, in the order they were attached. Never a photo's. */
  files: string[];
}

/** What a lookup of files by name found (#9330). */
export interface CatchUpFilesFound {
  /** Newest first, those with every word of the name before the rest. */
  messages: CatchUpFileMessageRow[];
  /** More files matched than were read, so an older one can be missing. */
  cut: boolean;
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
 * The messages a model may be given from chat (#3946): a stretch of a
 * channel, or one thread.
 *
 * Every read is scoped to the chapter and to a chapter channel in the query
 * itself: a direct message, a group DM and the audit-log channel return
 * nothing whatever the caller passes, as the chat index's window read refuses
 * them (`20261112170000_ai_corpus_chat.sql`). Only messages a member wrote
 * are returned: text, announcements and imported history, not deleted and
 * not empty. Cards (events, polls, tasks) and system rows are not
 * conversation. A message that is only a file has no words, so it is found by
 * its file's name (`findFileMessages`), and a stretch leaves it out unless it
 * is the message asked about (`including`) or the first of a thread.
 *
 * Nothing here authorizes or filters by consent. The caller has checked that
 * the member can read the channel, and decides whose messages are read.
 */
export interface IChatCatchUpRepository {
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
    /** The message asked about, read even when it is only a file. */
    including?: string;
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
    /** The message asked about, read even when it is only a file. */
    including?: string;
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
   * by a member, or only a file they posted, not deleted, in a chapter
   * channel of this chapter, and not under a recruitment candidate's card. Null otherwise, so a message id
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
   * The messages of these channels that carry a file (#9330): with `words`,
   * only files whose name holds at least one of them. `limit` holds the files
   * with every word and the files with any to that many each. Photos, videos
   * and voice messages are not files here: their names are the phone's, and
   * say nothing. Rows under a recruitment candidate's card are the caller's
   * to drop (`ChatCatchUpService.readableAmong`).
   */
  findFileMessages(input: {
    chapterId: string;
    channelIds: readonly string[];
    /** Empty for the newest files. */
    words: readonly string[];
    limit: number;
  }): Promise<CatchUpFilesFound>;

  /** The names of the files each of these messages carries, by message id. */
  fileNames(input: {
    chapterId: string;
    messageIds: readonly string[];
  }): Promise<Map<string, string[]>>;

  /**
   * Which of these thread roots are a recruitment candidate's card. The
   * replies under one are talk about a prospect, and no rush
   * data reaches a model (`spec/behavior/ai.md`), so every read leaves them
   * out: a stretch here, and messages a caller already holds
   * (`ChatCatchUpService.readableAmong`).
   */
  findRushRootIds(rootIds: readonly string[]): Promise<ReadonlySet<string>>;
}
