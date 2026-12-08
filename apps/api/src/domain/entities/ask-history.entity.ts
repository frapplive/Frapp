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
  created_at: string;
}
