import type { ChatMessage } from "@repo/chat-core/types";

/**
 * The row a form's card handed over as it opened everyone's answers, which
 * open on a page of their own (`form-responses-record.tsx`): that page has the
 * form at once, and has it at all for a reply in a thread, which the
 * conversation's own cache doesn't hold. One entry per form, for the app's
 * life: a row is small, and nothing else reads it.
 */
const handed = new Map<string, ChatMessage>();

export function rememberFormRow(message: ChatMessage): void {
  handed.set(message.id, message);
}

export function rememberedFormRow(messageId: string): ChatMessage | null {
  return handed.get(messageId) ?? null;
}
