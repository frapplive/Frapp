import type { ChatMessage } from "./types";

/**
 * Whether a message pings the viewer, so its row wears the mention highlight
 * (`spec/ui/design-system/components.md` § A row that mentions you). The list is the server's
 * (`chat_messages.mentions`): it already expands roles, `@here` and
 * `@everyone` into user ids, the same set the notifier used, so no client
 * needs role data. A viewer's own message counts too when it reaches them
 * (their own `@here`, a role they hold), as on Discord (Paul, 2026-11-13).
 * A deleted message no longer counts as a mention anywhere else (the unread
 * badge skips it, the push is gone), so its tombstone stays plain.
 *
 * The one rule every row (web and phone, today's app and the new look) reads,
 * so the four can't drift (#7581).
 */
export function mentionsViewer(
  message: Pick<ChatMessage, "is_deleted"> & {
    mentions?: readonly string[] | null;
  },
  viewerId: string | null | undefined,
): boolean {
  // A row without the list (a copy kept from an older build) pings no one,
  // rather than costing the member the conversation.
  return (
    !!viewerId &&
    !message.is_deleted &&
    (message.mentions ?? []).includes(viewerId)
  );
}
