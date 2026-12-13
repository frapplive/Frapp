import type { ChatMessage } from "@repo/chat-core/types";

/**
 * The copy of a form's row the card handed over as it pushed the form's
 * screen (#7590), for the one case the screen can't read it live: a reply
 * in a thread, which the channel's own cache may not hold. The screen reads
 * the channel's live row first (`useHeldChannelMessage`) and falls back to
 * this one, so a card in the channel still closes or leaves with its row.
 *
 * One entry per form, replaced on every open, for the app's life: a row is
 * small, and nothing else reads it.
 */
const handed = new Map<string, ChatMessage>();

/** The card's row, as it opens its form. */
export function rememberFormRow(message: ChatMessage): void {
  handed.set(message.id, message);
}

/** The row a card handed over for this form, if one did. */
export function rememberedFormRow(messageId: string): ChatMessage | null {
  return handed.get(messageId) ?? null;
}
