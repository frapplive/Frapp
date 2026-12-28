import type { ConversationSearchHit } from "@repo/hooks/use-conversation-search";

export type FoundMessageProps = {
  hit: Omit<ConversationSearchHit, "id" | "channelId">;
  /** What was searched for, lit where it appears in the message. */
  words: readonly string[];
};

/** Its recorded name: what it says is a member's words. */
export const FOUND_MESSAGE_TRACK = "Found message";
