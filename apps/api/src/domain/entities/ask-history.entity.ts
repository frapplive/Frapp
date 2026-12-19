/**
 * Ask History (#7363, #7364; `spec/behavior/ai.md` § One conversation and §
 * Stored AI text): a member's chats with Frapp, kept sealed for 90 days
 * after each was last opened (`20261208180921_ask_conversations.sql`).
 */

/** A row of `ai_ask_conversations`. */
export interface AskConversationRow {
  id: string;
  chapter_id: string;
  /** The owner's membership row. Deleting it deletes the chat. */
  member_id: string;
  user_id: string;
  /** The chat's name, as an `ai-text-cipher` envelope. */
  sealed_title: string;
  created_at: string;
  updated_at: string;
  last_opened_at: string;
}

/** A row of `ai_ask_conversation_turns`: one question and its answer, sealed. */
export interface AskConversationTurnRow {
  id: string;
  conversation_id: string;
  chapter_id: string;
  user_id: string;
  position: number;
  /** The `ai-text-cipher` envelope of an `AskHistoryTurnRecord`. */
  sealed: string;
  /** Whose channel messages the model was given for this answer. */
  chat_author_ids: string[];
  /**
   * The cards this turn ended in or came with, by suggestion id
   * (`20261211161622_ask_turn_suggestion_ids.sql`, #7369): ids only, so the
   * list can say what a chat made without opening it. Empty on turns saved
   * before it.
   */
  suggestion_ids: string[];
  created_at: string;
}

/**
 * A row of `ai_ask_photos` (`20261219151213_ask_photos.sql`, #8327): a photo
 * attached to a saved turn, kept until its chat goes.
 */
export interface AskPhotoRow {
  /** The object's path in the `ask-photos` bucket. */
  storage_path: string;
  conversation_id: string;
  chapter_id: string;
  user_id: string;
  created_at: string;
}
