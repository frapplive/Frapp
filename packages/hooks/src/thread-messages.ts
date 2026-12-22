import { useMemo } from "react";
import type { ChatMessage } from "@repo/chat-core/types";

/**
 * Everything a thread draws, for both apps' thread screens: its first message,
 * once known, then its replies. What must reach every author in a thread (the
 * roster catch-up, #8288; who reacted, #6627) reads this, because the channel's
 * cache holds no replies and may not hold the first message.
 */
export function useThreadMessages(
  root: ChatMessage | null | undefined,
  replies: readonly ChatMessage[],
): readonly ChatMessage[] {
  return useMemo(() => (root ? [root, ...replies] : replies), [root, replies]);
}
