import type { ChatMessage } from "./types";

/** The cards a member can send with a note of their own (#8187). */
const NOTED_CARD_KINDS = new Set(["poll", "task", "event", "minutes"]);

/**
 * The note the sender typed above a poll, task, event or minutes card
 * (#8187), drawn above the card, or `null` when there is none to draw.
 *
 * A card sent with a note says `content_is_label: false` and its `content`
 * is the note. With no note it says `content_is_label: true`, and `content`
 * is only the card's own line for builds that can't draw it. A card built
 * before notes says neither: minutes always said, but an older poll's
 * `content` is its question (`buildPollMessage`) and an older task or event
 * card's is the server's line ("Assigned …", "… scheduled …"), so for those
 * three only an explicit `false` is a note. Any other kind has no note.
 */
export function cardNote(
  message: Pick<ChatMessage, "content" | "kind" | "payload">,
): string | null {
  if (!NOTED_CARD_KINDS.has(message.kind)) return null;
  const payload = message.payload as
    { content_is_label?: unknown } | null | undefined;
  const isLabel = payload?.content_is_label;
  if (isLabel === true) return null;
  if (message.kind !== "minutes" && isLabel !== false) return null;
  return message.content.trim() ? message.content : null;
}
