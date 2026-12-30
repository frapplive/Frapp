import type { ChatMessageFlag } from '@repo/validation';
import {
  ActivityCardReads,
  ChatChannel,
  ChatChannelCategory,
  ChatChannelPushRouting,
  ChatMessage,
  ChatMessageAction,
  ChatMessageAttachment,
  ChannelReadReceipt,
  ChannelUnreadCount,
  ChannelLatestMessage,
  ListedChatChannel,
  SharedChannelRow,
} from '../entities/chat.entity';
import type { ImportantMessageRow } from '../entities/chat-important.entity';

export const CHAT_CHANNEL_REPOSITORY = 'CHAT_CHANNEL_REPOSITORY';
export const CHAT_CATEGORY_REPOSITORY = 'CHAT_CATEGORY_REPOSITORY';
export const CHAT_MESSAGE_REPOSITORY = 'CHAT_MESSAGE_REPOSITORY';
export const CHAT_MESSAGE_ACTION_REPOSITORY = 'CHAT_MESSAGE_ACTION_REPOSITORY';
export const CHAT_MESSAGE_ATTACHMENT_REPOSITORY =
  'CHAT_MESSAGE_ATTACHMENT_REPOSITORY';
export const CHANNEL_READ_RECEIPT_REPOSITORY =
  'CHANNEL_READ_RECEIPT_REPOSITORY';

/**
 * Thrown by `IChatMessageRepository.create` when the partial unique index
 * `idx_chat_messages_dedupe` rejects the insert. Callers should re-select
 * the existing row via `findByClientMessageId` and return it as
 * `deduplicated: true`.
 */
export class ChatMessageDuplicateError extends Error {
  constructor(
    public readonly channel_id: string,
    public readonly sender_id: string | null,
    public readonly client_message_id: string,
  ) {
    super('Duplicate chat_messages insert (client_message_id collision)');
    this.name = 'ChatMessageDuplicateError';
  }
}

/**
 * Thrown by `IChatMessageRepository.create` when the database refuses a message
 * between two chapters: nobody is there to read it, or the other person hasn't
 * written yet and this isn't plain text, or is one text too many. The database
 * counts them, because two sent at once would both pass a count made here.
 */
export class ChatFirstTextError extends Error {
  constructor(public readonly reason: 'closed' | 'text_only' | 'wait') {
    super(`Refused chat_messages insert between chapters (${reason})`);
    this.name = 'ChatFirstTextError';
  }
}

/**
 * Thrown by `IChatMessageRepository.findByChannel` when its `since` cursor
 * names no message in that channel: one hard-deleted since (the Discord
 * import purge), or another channel's message (#2807). Answering with the
 * channel's newest page instead read as "everything after your cursor" and
 * was merged as if it were.
 */
export class ChatMessageCursorNotFoundError extends Error {
  constructor(
    public readonly channel_id: string,
    public readonly since: string,
  ) {
    super('The since cursor names no message in this channel');
    this.name = 'ChatMessageCursorNotFoundError';
  }
}

/**
 * Thrown by `IChatMessageActionRepository.create` when the unique dedupe
 * index `idx_chat_message_actions_dedupe` rejects the insert. Callers
 * decide whether to UPSERT (vote-change) or surface the existing row
 * as a no-op dedup.
 */
export class ChatMessageActionDuplicateError extends Error {
  constructor(
    public readonly message_id: string,
    public readonly user_id: string,
    public readonly action_type: string,
  ) {
    super('Duplicate chat_message_actions insert');
    this.name = 'ChatMessageActionDuplicateError';
  }
}

/**
 * Why `claimSignupSlots` refused a claim (#3926): the card is gone or isn't a
 * sign-up card (`missing`), it lists no slot by that id (`unknown_slot`), the
 * slot is at its limit (`full`), or sign-ups are closed (`closed`, step 2).
 * `slotId` names the slot when there is one.
 */
export class SignupClaimRefusedError extends Error {
  constructor(
    public readonly reason: 'missing' | 'unknown_slot' | 'full' | 'closed',
    public readonly slotId: string | null,
  ) {
    super(`Sign-up claim refused: ${reason}`);
    this.name = 'SignupClaimRefusedError';
  }
}

/**
 * Every read here is of a chapter's own channels. A council's channels for its
 * chapters' officers answer as if they weren't there, to the council too,
 * because no role or list in either decides who is in one. They are read
 * through `ISharedConversationRepository`.
 */
export interface IChatChannelRepository {
  findById(id: string, chapterId: string): Promise<ChatChannel | null>;
  /**
   * One of the channels between chapters by its id alone, and null for any
   * other. It proves nothing about who is asking, so only what already holds
   * its own authority calls it: a report's check that its message is still
   * there, and Frapp's team removing the message a report names.
   */
  findSharedById(id: string): Promise<SharedChannelRow | null>;
  findByChapter(chapterId: string): Promise<ListedChatChannel[]>;
  /**
   * Load the given channel ids that belong to `chapterId`. `chapterId` is
   * required: callers treat membership in that chapter as `isChapterMember`
   * for these rows, so an unscoped lookup would admit foreign PUBLIC channels.
   * Does not filter `archived_at` — that distinction stays with the caller (#348).
   */
  findByIds(chapterId: string, ids: string[]): Promise<ChatChannel[]>;
  findDm(chapterId: string, memberIds: string[]): Promise<ChatChannel | null>;
  /**
   * The channels in a category that can follow it (#7906): its PUBLIC and
   * ROLE_GATED channels other than the audit log, in the order the channel
   * list draws them (its place in the section, unplaced last, then name).
   * Whether each one's lists equal the category's is the caller's check
   * (`set_chat_category_access` is the rule).
   */
  findInCategoryTakingLists(
    chapterId: string,
    categoryId: string,
  ): Promise<ChatChannel[]>;
  /**
   * What a chat notification is decided by, for one channel, or null when it
   * is gone. Keyed by id alone, because the Realtime `chat_messages` INSERT
   * that triggers a push carries no chapter; the worker scopes everything after
   * it by the returned `chapter_id`. Only for deciding who a message or a
   * reaction already saved is told to: a request path must read a channel with
   * `findById(id, chapterId)`, never this. The one read here that answers a
   * channel between chapters as well.
   */
  findPushRouting(channelId: string): Promise<ChatChannelPushRouting | null>;
  /**
   * Insert the 1:1 DM for a pair, or return the one a concurrent call inserted
   * first. The database holds one DM per chapter and pair (#2788), so two
   * racing calls for one pair resolve to the same channel.
   */
  createDm(chapterId: string, memberIds: string[]): Promise<ChatChannel>;
  /**
   * The chapter's channel with this exact name, or `null`. Nothing makes a
   * name unique within a chapter, so more than one match is a query error,
   * not a pick. Onboarding calls it where a duplicate cannot exist yet, for
   * the `general` channel it seeded moments earlier.
   */
  findByName(chapterId: string, name: string): Promise<ChatChannel | null>;
  /**
   * The chapter's audit-log channel (`is_audit_log`, #3909), or null when the
   * chapter has none. Keyed on the flag rather than the name, so neither a
   * rename nor a second channel called `chapter-audit` moves the audit feed;
   * a partial unique index holds it to one per chapter.
   */
  findAuditLog(chapterId: string): Promise<ChatChannel | null>;
  create(data: Partial<ChatChannel>): Promise<ChatChannel>;
  /** Insert several channels in one statement, all or none. */
  createMany(data: Partial<ChatChannel>[]): Promise<void>;
  update(
    id: string,
    chapterId: string,
    data: Partial<ChatChannel>,
  ): Promise<ChatChannel>;
  delete(id: string, chapterId: string): Promise<void>;
  /**
   * Make this channel the chapter's default, unsetting the old one in the
   * same transaction (`set_chat_channel_default`). `null` when the channel is
   * not in the chapter or is a DM.
   */
  setDefault(id: string, chapterId: string): Promise<ChatChannel | null>;
  /**
   * File these channels under one section (`categoryId` null is the default
   * Channels section) in this order, in one transaction
   * (`reorder_chat_channels`). The rest of that section keeps its relative
   * order after them. Returns the listed rows.
   */
  reorder(
    chapterId: string,
    categoryId: string | null,
    channelIds: string[],
  ): Promise<ChatChannel[]>;
  /** Atomic Group DM leave (#348) — see the Supabase implementation's doc comment. */
  leaveGroupDm(
    channelId: string,
    chapterId: string,
    userId: string,
  ): Promise<ChatChannel | null>;
  /**
   * Atomic PRIVATE-channel add (#1302). `null` when no PRIVATE channel with
   * that id sits in `chapterId`.
   */
  addPrivateChannelMember(
    channelId: string,
    chapterId: string,
    userId: string,
  ): Promise<ChatChannel | null>;
  /**
   * Atomic PRIVATE-channel removal (#1302). `null` when no PRIVATE channel
   * with that id sits in `chapterId`, or when the removal would leave no
   * current chapter member listed, which the RPC refuses.
   */
  removePrivateChannelMember(
    channelId: string,
    chapterId: string,
    userId: string,
  ): Promise<ChatChannel | null>;
  /**
   * Take a member leaving the chapter off every PRIVATE channel in it
   * (#1302). Returns the ids of the channels it changed.
   */
  removeUserFromPrivateChannels(
    chapterId: string,
    userId: string,
  ): Promise<string[]>;
  /**
   * Strip `user:<userId>` from every channel's who-can-see and who-can-post
   * lists in `chapterId` (#8451), falling back to the chapter's top tier when
   * a list would be emptied. Returns the ids of the channels it changed.
   */
  removeUserFromChannelAccessLists(
    chapterId: string,
    userId: string,
  ): Promise<string[]>;
}

export interface IChatCategoryRepository {
  findByChapter(chapterId: string): Promise<ChatChannelCategory[]>;
  findById(id: string, chapterId: string): Promise<ChatChannelCategory | null>;
  create(data: Partial<ChatChannelCategory>): Promise<ChatChannelCategory>;
  update(
    id: string,
    chapterId: string,
    data: Partial<ChatChannelCategory>,
  ): Promise<ChatChannelCategory>;
  delete(id: string, chapterId: string): Promise<void>;
  /**
   * The chapter's category order, in one transaction
   * (`reorder_chat_categories`). Returns every category in its new order.
   */
  reorder(
    chapterId: string,
    categoryIds: string[],
  ): Promise<ChatChannelCategory[]>;
  /**
   * Set a category's who-can-see and who-can-post lists (#3722), and the same
   * lists on every channel in it that matched the category's old lists, in
   * one transaction (`set_chat_category_access`). Returns the ids of the
   * channels that followed, for the channel cache.
   */
  setAccess(
    chapterId: string,
    categoryId: string,
    whoCanSee: string[] | null,
    whoCanPost: string[] | null,
  ): Promise<string[]>;
}

/** One page of a channel's timeline: `IChatMessageRepository.findByChannel`. */
export interface ChannelPageOptions {
  limit?: number;
  before?: string;
  since?: string;
  notBefore?: string;
}

export interface IChatMessageRepository {
  findById(id: string): Promise<ChatMessage | null>;
  /**
   * Of `ids`, the messages that are soft-deleted, with their channel, so the
   * caller can keep only those in channels the viewer reads (#5154). A row
   * that is gone altogether, or still live, is left out.
   */
  findDeletedAmong(
    ids: string[],
  ): Promise<{ id: string; channel_id: string }[]>;
  /**
   * When each of these messages began (`messageBegan`), by id. Only a reader
   * who can't see all of a channel needs it, to be refused what is older than
   * their place there. An id that names no message has no entry.
   */
  findBegan(ids: readonly string[]): Promise<Map<string, string>>;
  /**
   * The chapter's live `kind:"event"` cards for any of `eventIds` (#8279):
   * the snapshots an edit that leaves people out turns into record
   * mentions. Deleted rows are left out; their payload is gone already.
   */
  findLiveEventCards(
    chapterId: string,
    eventIds: readonly string[],
  ): Promise<ChatMessage[]>;
  /**
   * Each channel's latest message in a chapter, for one viewer, through the
   * `get_channel_latest_messages` RPC: deleted rows and members the viewer
   * blocked are skipped. Rows for every channel, readable or not, as with
   * the unread counts; the caller filters by access.
   */
  findLatestPerChannel(
    chapterId: string,
    userId: string,
  ): Promise<ChannelLatestMessage[]>;
  /**
   * Newest first, at most `limit` rows. `before` keeps rows created strictly
   * before an instant. `since` keeps rows created after that message, and the
   * page is still the **newest** `limit` of them, not the ones right after it:
   * a full page may not reach back to the cursor (#2807). Throws
   * `ChatMessageCursorNotFoundError` when `since` names no message in this
   * channel. `notBefore` is the instant a reader's view begins: nothing older
   * is answered, and a cursor older than it throws as a missing one does.
   */
  findByChannel(
    channelId: string,
    options?: ChannelPageOptions,
  ): Promise<ChatMessage[]>;
  findPinnedByChannel(channelId: string): Promise<ChatMessage[]>;
  countPinnedByChannel(channelId: string): Promise<number>;
  /**
   * One page of the live timeline messages in a channel flagged Important
   * since `flaggedSince`, most recently flagged first, ties by id (#4186).
   */
  findImportantInChannel(
    channelId: string,
    flaggedSince: string,
    page: { offset: number; limit: number },
  ): Promise<ImportantMessageRow[]>;
  /**
   * Activity's chat cards in one round trip (`activity_card_reads`, #6061
   * step 2): the chapter's `limit` newest poll cards, the caller's own
   * `limit` newest, the `limit` newest sign-up sheets and forms, the caller's
   * votes on those polls, every claim on those sign-ups, and which of those
   * forms the caller answered. Deleted rows are left out. Whether a card is
   * still open is not decided here: its deadline is an ISO string inside
   * `payload`, and comparing those as text is wrong across offsets, so the
   * caller parses it. Every channel's rows come back, readable or not; the
   * caller filters by access, as with {@link findPollsByChapter}. `polls`
   * and `cards` choose which half is read; the other comes back empty.
   * Claims are read only on sign-ups the caller didn't post.
   */
  readActivityCards(
    chapterId: string,
    userId: string,
    options: { limit: number; polls: boolean; cards: boolean },
  ): Promise<ActivityCardReads>;
  /**
   * Locate an already-persisted message by its idempotency triple. Used by
   * the hot-path send to reconcile a duplicate `(channel_id, sender_id,
   * client_message_id)` insert. Returns null when no such row exists.
   */
  findByClientMessageId(
    channelId: string,
    senderId: string | null,
    clientMessageId: string,
  ): Promise<ChatMessage | null>;
  /**
   * Distinct, non-null `author_avatar_path` values among the given message
   * ids — scoped to `channelId` in the same statement as the lookup, so a
   * message id from another channel contributes nothing rather than relying
   * on the caller having checked first (#1231).
   *
   * This is the ONLY legitimate source of an avatar path for
   * `ChatAttachmentService.resolveAuthorAvatars`: avatars and message attachments are
   * both written under the same undifferentiated `chat-archive` object
   * layout (`archiveMediaObjectPath` — no `authors/`-vs-`attachments/`
   * distinction exists in the path shape), so a caller-supplied raw path
   * cannot be trusted to actually be an avatar rather than some other
   * message's attachment. Deriving the path set from messages the caller
   * was already proven to have channel access to is what keeps this from
   * being a way to read arbitrary chat-archive objects.
   */
  findAuthorAvatarPaths(
    channelId: string,
    messageIds: string[],
  ): Promise<string[]>;
  /**
   * Insert a row. Throws {@link ChatMessageDuplicateError} on a
   * `(channel_id, sender_id, client_message_id)` unique violation so the
   * service can re-select and surface it as `deduplicated: true` instead
   * of a 5xx.
   */
  create(data: Partial<ChatMessage>): Promise<ChatMessage>;
  /**
   * Insert a row whose `client_message_id` makes it idempotent, without
   * reading it back. A unique violation on a row carrying the whole
   * `(channel_id, sender_id, client_message_id)` dedupe key is `'duplicate'`
   * (another writer got there first); any other error throws, including a
   * unique violation on a row without that key. The index is inferred from
   * the row, so a caller must not also supply `id` or `external_message_id`.
   */
  insertIdempotent(
    data: Partial<ChatMessage>,
  ): Promise<'inserted' | 'duplicate'>;
  update(id: string, data: Partial<ChatMessage>): Promise<ChatMessage>;
  /**
   * Write a message's flag fields only if its flag and flagger are still the
   * ones the caller read (`expected`; both null for "still unflagged"), and
   * return the updated row, or `null` when either changed underneath the
   * caller (#3921). Who may change a flag depends on both, so a write past a
   * concurrent change, even one back to the same flag by someone else, would
   * skip that check. `requireLive` also refuses a message deleted since the
   * read, so a flag can't land on a tombstone.
   */
  compareAndSetFlag(
    id: string,
    expected: {
      flag: ChatMessageFlag | null;
      flagged_by: string | null;
      requireLive: boolean;
    },
    data: Pick<ChatMessage, 'flag' | 'flagged_by' | 'flagged_at'>,
  ): Promise<ChatMessage | null>;

  /**
   * `update`, but only while the message is not deleted: `null` when it is
   * (or is gone). For a write built from a row read earlier, so a delete that
   * lands in between is not undone — a poll close would otherwise write a
   * removed card's question and options back onto its tombstone (#1575).
   */
  updateIfLive(
    id: string,
    data: Partial<ChatMessage>,
  ): Promise<ChatMessage | null>;

  /**
   * `updateIfLive`, and only while the card's payload links no event
   * (`payload.event_id` absent): `null` otherwise. Schedule on a Find a time
   * card (#6335) builds its write from a payload it read earlier, so it
   * guards on nobody having scheduled it in between.
   */
  updateIfLiveAndUnscheduled(
    id: string,
    data: Partial<ChatMessage>,
  ): Promise<ChatMessage | null>;

  /**
   * `updateIfLiveAndUnscheduled`, and only while the card hasn't ended either
   * (`payload.ended_at` absent, #9181). Close and the ending itself write a
   * Find a time card through it: of two at once, one wins and the other gets
   * `null`, so a card ends once and neither erases what the other wrote.
   */
  updateIfLiveAndUnended(
    id: string,
    data: Partial<ChatMessage>,
  ): Promise<ChatMessage | null>;
}

export interface IChatMessageActionRepository {
  /**
   * Insert a per-user reaction / vote / RSVP row. Throws
   * {@link ChatMessageActionDuplicateError} on the unique index violation
   * so the caller can decide between dedup-as-success (emoji reactions)
   * and UPSERT (vote-change) without a read-then-insert race.
   */
  create(data: {
    message_id: string;
    user_id: string;
    action_type: string;
    payload?: Record<string, unknown>;
  }): Promise<ChatMessageAction>;
  findOne(
    messageId: string,
    userId: string,
    actionType: string,
  ): Promise<ChatMessageAction | null>;
  /**
   * Vote-change UPSERT: overwrite `payload` + bump `created_at`
   * on the row keyed by (message_id, user_id, action_type). The row id
   * stays stable so a subscribed client matches the Realtime UPDATE.
   * `keepCreatedAt` leaves `created_at` alone, for a changed Find a time
   * answer (#6335), whose cards list members in the order they first answered.
   */
  updateForVote(
    messageId: string,
    userId: string,
    actionType: string,
    payload: Record<string, unknown>,
    keepCreatedAt?: boolean,
  ): Promise<ChatMessageAction | null>;
  /**
   * This member's `actionType` rows on `messageIds`: the batch form of
   * {@link findOne}, for "which of these polls have I voted on". Each row
   * carries its payload, because a vote row can outlive the vote: a member who
   * clears every pick on a multi-choice card keeps the row with an empty list
   * (#3793), so the caller decides what counts (`cardVoteSelection`). No
   * chapter argument, like the rest of this interface: the caller passes ids
   * it has already scoped and authorized.
   */
  findActionsOnMessages(
    messageIds: string[],
    userId: string,
    actionType: string,
  ): Promise<
    Pick<ChatMessageAction, 'message_id' | 'payload' | 'created_at'>[]
  >;
  /**
   * Every row on `messageIds`, of every type: what a member's session reads
   * of the table for messages it can read (`chat_message_actions_select`),
   * for the channel open read (#7465). The caller passes ids it has already
   * scoped and authorized, and hides the reactions of members the viewer
   * blocked, as that policy does.
   */
  findEveryActionOnMessages(messageIds: string[]): Promise<ChatMessageAction[]>;
  /**
   * Every member's `actionType` rows on `messageIds`, for Activity's
   * sign-up sheets (#3926): whether the caller holds a slot, and whether a
   * sheet is full. Only for action types the whole channel already reads
   * (a sign-up claim names its holder on the card); never for anything
   * private. The caller passes ids it has already scoped and authorized.
   */
  findAllActionsOnMessages(
    messageIds: string[],
    actionType: string,
  ): Promise<
    Pick<
      ChatMessageAction,
      'message_id' | 'user_id' | 'payload' | 'created_at'
    >[]
  >;
  /**
   * Set this member's slots on a sign-up card (#3926) in one atomic step:
   * the `claim_signup_slots` RPC locks the card's message row, refuses a slot
   * that is full of other members' claims, and writes the member's one
   * `signup` row (inserted, or updated in place as a vote change is).
   * `note` is a headcount answer's note (null for none). Throws
   * {@link SignupClaimRefusedError} on a refusal, including a closed card. No
   * chapter argument: the caller has already authorized the member against
   * the card's channel.
   */
  claimSignupSlots(
    messageId: string,
    userId: string,
    slotIds: string[],
    note: string | null,
  ): Promise<{ action: ChatMessageAction; updated: boolean }>;
}

export interface ChannelReadResult {
  receipt: ChannelReadReceipt;
  /** Null when not asked for, when its read failed, or with no such channel. */
  previous: ChannelUnreadCount | null;
  previousError: string | null;
  clearError: string | null;
}

export interface IChannelReadReceiptRepository {
  upsert(
    channelId: string,
    userId: string,
    lastReadAt: string,
  ): Promise<ChannelReadReceipt>;
  /**
   * Unread and mention tallies for every channel in a chapter, for one viewer.
   *
   * Returns a row per channel **including ones the viewer cannot access**, so
   * the caller must filter. Kept that way deliberately: the access predicate
   * lives in `ChannelAccessService` and a second copy inside the SQL would be
   * free to drift from it.
   */
  getUnreadCounts(
    chapterId: string,
    userId: string,
  ): Promise<ChannelUnreadCount[]>;
  /**
   * Mark a channel read at `readAt`: stamp the receipt and clear the chat
   * notifications the read covers (#3788). `withPrevious` also answers with
   * the tallies the stamp replaced (#6081). Only a failed receipt rejects; a
   * failure in either other part comes back as its message, to be logged.
   * Checks no access: the caller has already.
   */
  markRead(input: {
    channelId: string;
    chapterId: string;
    userId: string;
    readAt: string;
    withPrevious: boolean;
  }): Promise<ChannelReadResult>;
  /**
   * Hide a 1:1 DM from one member's own list (#2303) and mark it read, through
   * the `hide_direct_message` RPC. Returns `null` when nothing matched: the
   * channel is gone, in another chapter, or neither a `DM` nor a `SHARED_DM`
   * that this person speaks for this chapter in.
   */
  hideDirectMessage(
    channelId: string,
    chapterId: string,
    userId: string,
  ): Promise<ChannelReadReceipt | null>;
  /**
   * Clear a hide outright — the member opened the DM again themselves. A no-op
   * when there is no receipt, or nothing is hidden.
   */
  unhideChannel(channelId: string, userId: string): Promise<void>;
  /**
   * The chapter's channels this member has hidden and nothing has resurfaced
   * since — see `get_hidden_channel_ids` for what resurfaces one.
   */
  findHiddenChannelIds(chapterId: string, userId: string): Promise<Set<string>>;
}

/**
 * The fields an attachment is created with.
 *
 * Spelled out rather than `Partial<ChatMessageAttachment>` — matching
 * `IChatMessageActionRepository.create` — because every one of these is required
 * at insert time and a `Partial` would let a caller omit `channel_id`, which is
 * what carries the row's tenant scope.
 */
export interface NewChatMessageAttachment {
  message_id: string;
  channel_id: string;
  bucket: string;
  storage_path: string;
  filename: string;
  content_type: string | null;
  byte_size: number | null;
  width?: number | null;
  height?: number | null;
  thumbhash?: string | null;
  preview_storage_path?: string | null;
  duration_seconds?: number | null;
  external_url?: string | null;
}

/**
 * Attachment rows for chat messages.
 *
 * Deliberately narrow: attachments are written once with their message and read
 * back per message. There is no update method because there is nothing to
 * update — an attachment is an immutable fact about a message — and no delete
 * because `ON DELETE CASCADE` from `chat_messages` already removes them, which
 * is the only way one should ever disappear.
 */
export interface IChatMessageAttachmentRepository {
  /** Bulk-insert the attachments for one message. Returns the created rows. */
  createMany(
    rows: NewChatMessageAttachment[],
  ): Promise<ChatMessageAttachment[]>;

  /**
   * Attachments for one message, oldest first (the order they were attached).
   *
   * `owner` is the chapter that owns the channel, or null for two people at
   * different chapters. It is not redundant with `messageId`: the tenant
   * predicate belongs in the same statement as the lookup, so a message id from
   * another chapter returns nothing rather than relying on the caller having
   * checked first
   * (spec/behavior/multi-tenancy.md — scope the query, don't read-then-check).
   */
  findByMessage(
    messageId: string,
    owner: string | null,
  ): Promise<ChatMessageAttachment[]>;

  /**
   * Attachments for several messages of one channel in one read, each row
   * carrying its message's `sender_id` so the caller can apply the block mask
   * (`ChatAttachmentService.listAttachmentsForMessages`, #5667). Oldest first
   * within each message, as {@link findByMessage}.
   *
   * Rows of a deleted message, of a message in another channel, or of a
   * channel in another chapter are left out by the same statement, not by the
   * caller: a soft-deleted message keeps its attachment rows, so the filter on
   * the message is what keeps its files from being signed again.
   */
  findByMessages(
    channelId: string,
    messageIds: readonly string[],
    owner: string | null,
  ): Promise<(ChatMessageAttachment & { sender_id: string | null })[]>;

  /**
   * Which of `candidates` some message *other than* `excludingMessageId` still
   * references — or, with `null`, any message at all. `null` is the release of
   * a resolved report's evidence (#2481), where the reported message itself
   * may still be live and must count.
   *
   * Exists so deleting a message can purge its Storage objects without
   * destroying another message's. The unique constraint on this table is
   * `(message_id, bucket, storage_path)` — per message, not per object — and
   * a Discord import mapped every reference to a deduplicated export file onto
   * the *same* object, so two messages sharing one object is a supported state, not a corruption.
   *
   * A row points at an object through either column that names one: its
   * `storage_path` or its photo `preview_storage_path` (2026-11-07).
   *
   * Only **undeleted** messages count. Soft delete leaves these rows in place,
   * so counting them would let two deleted messages spare each other's shared
   * object forever — a leak dressed as a guard.
   *
   * Deliberately **not** chapter-scoped, unlike `findByMessage`: a scoped
   * answer could only ever be falsely negative, and that is the direction that
   * deletes a live file. It returns no tenant data — the caller supplied every
   * path it can get back.
   *
   * **Scope limit, stated because the name overreaches:** this answers
   * "does another chat *message attachment* still point at these bytes", not
   * "does anything anywhere". `chat_messages.author_avatar_path` and
   * `discord_import_files.storage_path` can resolve to the same imported
   * object, and neither is consulted — see #1623.
   */
  findSharedObjects(
    candidates: readonly { bucket: string; storage_path: string }[],
    excludingMessageId: string | null,
  ): Promise<{ bucket: string; storage_path: string }[]>;
}
