import type {
  AskConversationRow,
  AskConversationTurnRow,
} from '../entities/ask-history.entity';

export const ASK_HISTORY_REPOSITORY = 'ASK_HISTORY_REPOSITORY';

/** Who a chat belongs to: every read and write of one names all three. */
export interface AskConversationOwner {
  userId: string;
  chapterId: string;
}

/** A turn as the consent sweep reads it: no text. */
export type AskTurnAuthors = Pick<
  AskConversationTurnRow,
  'id' | 'conversation_id' | 'chapter_id' | 'user_id' | 'chat_author_ids'
>;

/** What the list says of one chat beyond its name (#7369). */
export interface AskConversationTally {
  /** How many turns it holds. */
  questions: number;
  /** Every card id its turns ended in or came with. */
  suggestionIds: string[];
}

/** A suggestion's kind and whether it became a real record. */
export interface AskSuggestionOutcome {
  id: string;
  kind: string;
  status: string;
}

/**
 * Storage for Ask History (#7363, #7364). Rows are sealed; this interface
 * never sees the words. Every read is scoped to the owner, and to chats
 * opened after `openedAfter` (the 90-day cutoff), so a chat the sweep has
 * not reached yet is already gone to its owner.
 */
export interface IAskHistoryRepository {
  /**
   * Starts a chat. Returns null when the membership is gone (the member left
   * the chapter since they were read), and nothing is kept.
   */
  createConversation(input: {
    owner: AskConversationOwner;
    memberId: string;
    sealedTitle: string;
    now: Date;
  }): Promise<AskConversationRow | null>;

  /** One of the owner's chats, or null: none, someone else's, or too old. */
  findConversation(
    id: string,
    owner: AskConversationOwner,
    openedAfter: Date,
  ): Promise<AskConversationRow | null>;

  /** All of the owner's chats in the chapter, newest opened first. */
  listConversations(
    owner: AskConversationOwner,
    openedAfter: Date,
  ): Promise<AskConversationRow[]>;

  /**
   * Adds a turn at the end of a chat and moves its `updated_at`. Returns
   * false when the chat is gone (deleted or swept since it was read).
   */
  appendTurn(input: {
    conversation: Pick<AskConversationRow, 'id' | 'chapter_id' | 'user_id'>;
    sealed: string;
    chatAuthorIds: readonly string[];
    /** The cards the turn ended in or came with (#7369). */
    suggestionIds: readonly string[];
    now: Date;
  }): Promise<boolean>;

  /**
   * Each chat's turn count and card ids, by chat id. Reads no sealed text.
   * A chat with no turns is absent.
   */
  tallyConversations(
    conversationIds: readonly string[],
  ): Promise<Map<string, AskConversationTally>>;

  /** The kind and status of each of these suggestions in the chapter. */
  findSuggestionOutcomes(
    chapterId: string,
    suggestionIds: readonly string[],
  ): Promise<AskSuggestionOutcome[]>;

  /** A chat's turns, in order. */
  listTurns(conversationId: string): Promise<AskConversationTurnRow[]>;

  /** Moves `last_opened_at`, which restarts the chat's 90 days. */
  markOpened(conversationId: string, now: Date): Promise<void>;

  /**
   * Renames one of the owner's chats, leaving `updated_at` as it was. Returns
   * whether there was one.
   */
  rename(
    id: string,
    owner: AskConversationOwner,
    sealedTitle: string,
  ): Promise<boolean>;

  /** Deletes one of the owner's chats. Returns whether there was one. */
  deleteConversation(id: string, owner: AskConversationOwner): Promise<boolean>;

  /** Deletes all of the owner's chats in the chapter. Returns how many. */
  deleteConversations(owner: AskConversationOwner): Promise<number>;

  /** Deletes every chat a person has, in every chapter. Returns how many. */
  deleteConversationsByUser(userId: string): Promise<number>;

  /** Deletes every chat last opened before `cutoff`. Returns how many. */
  deleteConversationsOpenedBefore(cutoff: Date): Promise<number>;

  /**
   * Up to `limit` turns, in any chapter, whose answer read this author's
   * messages. Taking one out clears its authors, so a caller pages by
   * asking again.
   */
  findTurnsReadingAuthor(
    authorId: string,
    limit: number,
  ): Promise<AskConversationTurnRow[]>;

  /**
   * One page of turns that read anyone's messages, by id after `afterId`,
   * for the hourly consent sweep. Carries no text.
   */
  listTurnsReadingChat(
    afterId: string | null,
    limit: number,
  ): Promise<AskTurnAuthors[]>;

  /** A turn by id, with its sealed text. */
  findTurn(id: string): Promise<AskConversationTurnRow | null>;

  /** Deletes one turn: one whose text can no longer be opened to edit. */
  deleteTurn(id: string): Promise<void>;

  /** Replaces a turn's sealed text and its authors (an answer taken out). */
  replaceTurn(
    id: string,
    sealed: string,
    chatAuthorIds: readonly string[],
  ): Promise<void>;

  /**
   * Writes which chat keeps each photo of a saved turn (#8327). A path
   * already kept stays with the chat that kept it first: a question asked
   * again with the same photo is the same photo.
   */
  keepPhotos(
    rows: readonly {
      storagePath: string;
      conversationId: string;
      owner: AskConversationOwner;
    }[],
  ): Promise<void>;

  /**
   * The photo paths kept by one of the owner's chats, all of the owner's
   * chats in the chapter, or all of a person's chats, read before they are
   * deleted so their objects go at once.
   */
  photoPathsOf(
    filter:
      | { conversationId: string; owner: AskConversationOwner }
      | { owner: AskConversationOwner }
      | { userId: string },
  ): Promise<string[]>;

  /** Which of these photo paths a saved chat still keeps. */
  photoPathsStillKept(paths: readonly string[]): Promise<string[]>;
}
