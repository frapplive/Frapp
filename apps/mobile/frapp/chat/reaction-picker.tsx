import { type ReactNode, useCallback, useState } from "react";
import { reactionPick } from "@repo/chat-core/reaction-spelling";
import type { ChatMessage } from "@repo/chat-core/types";
import { recordEmojiUse } from "@/lib/chat/emoji-choices";
import { EmojiPicker } from "./emoji-picker";

/**
 * The tall emoji picker for reacting to a message (#6967), and the one copy
 * of the pick rule: a pick goes in the spelling the message's chips already
 * use (`reactionPick`), and only an add counts toward the member's frequent
 * emoji. The press-and-hold sheet's quick row and its "Add a reaction", and
 * the + at the end of the chips, all react through it.
 */
export function useReactionPicker({
  messages,
  viewerId,
  toggleReaction,
}: {
  /** The loaded messages, which the open picker reads its message from live. */
  messages: readonly ChatMessage[];
  viewerId: string | null;
  toggleReaction: (message: ChatMessage, emoji: string) => void;
}): {
  /** Opens the picker for a message. */
  open: (messageId: string) => void;
  /** Reacts to a message with an emoji, by the pick rule. */
  reactWith: (message: ChatMessage, emoji: string) => void;
  node: ReactNode;
} {
  const [pickingId, setPickingId] = useState<string | null>(null);
  // A message deleted while the sheet is open closes it, as the
  // who-reacted sheet does: nothing reacts to a tombstone.
  const found = pickingId
    ? messages.find((message) => message.id === pickingId)
    : undefined;
  const picking = found && !found.is_deleted ? found : null;

  const reactWith = useCallback(
    (message: ChatMessage, emoji: string) => {
      const pick = reactionPick(message, emoji, viewerId);
      if (pick.adds) recordEmojiUse(pick.emoji);
      toggleReaction(message, pick.emoji);
    },
    [viewerId, toggleReaction],
  );

  const node = (
    <EmojiPicker
      open={picking !== null}
      onClose={() => setPickingId(null)}
      onPick={(emoji) => {
        if (picking) reactWith(picking, emoji);
      }}
    />
  );

  return {
    open: useCallback((messageId: string) => setPickingId(messageId), []),
    reactWith,
    node,
  };
}
