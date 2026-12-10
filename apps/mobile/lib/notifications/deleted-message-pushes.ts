import { isRecord, str } from "../more/narrow";
import { chatChannelIdFrom, pushChapterIdFrom } from "./targets";
import type { PresentedNotification } from "./push-types";

/**
 * Which chat pushes in the tray quote a message the app knows was deleted
 * (#4470, `spec/behavior/chat/README.md` § Edit and delete). Since #4418 a
 * delete removes every recipient's in-app row for the message; this lets the
 * phone take the matching push out of the tray too, matched by the push's
 * `messageId` only, never by its channel.
 *
 * On Android a conversation's pushes stack into one tray entry (#7079) that
 * carries its newest push's `data`; `stacks` names every message each entry
 * quotes, so deleting any of them takes the whole entry out.
 *
 * Pure, so the tray call in `push.ts` stays thin.
 */

/**
 * The message a single-message chat push quotes and is tied to
 * (`data.messageId`, beside `notificationId`; § Deep Linking), or `null`.
 * A bundle quotes no one message. A reminder names its message too, but its
 * row is not always tied to it (a reminder about a blocked author's message
 * quotes nothing and outlives a delete), so it leaves only as its row does.
 */
export function chatPushMessageId(data: unknown): string | null {
  if (chatChannelIdFrom(data) === null || !isRecord(data)) return null;
  if (data.bundled === true || data.reminder === true) return null;
  return str(data, "messageId");
}

/**
 * The tray entries whose push quotes one of `messageIds`: by the push's own
 * `messageId`, or, for an entry Android stacked (#7079), by any message
 * `stacks` lists under its identifier.
 */
export function pushesQuotingMessages(
  presented: readonly PresentedNotification[],
  messageIds: ReadonlySet<string>,
  stacks: ReadonlyMap<string, readonly string[]> = new Map(),
): string[] {
  if (messageIds.size === 0) return [];
  return presented
    .filter((n) => {
      const id = chatPushMessageId(n.request.content.data);
      if (id !== null && messageIds.has(id)) return true;
      const stacked = stacks.get(n.request.identifier);
      return stacked?.some((m) => messageIds.has(m)) === true;
    })
    .map((n) => n.request.identifier);
}

/** A chat message a tray entry shows: its id, and its chapter. */
export interface PresentedChatPush {
  messageId: string;
  /** `null` from a server that doesn't send it (`pushChapterIdFrom`). */
  chapterId: string | null;
}

/**
 * Every message the tray's chat entries show, for the foreground check that
 * asks the server which were deleted while the app was closed (#5154): each
 * single-message push's own `messageId`, and for an entry Android stacked
 * (#7079) every earlier message `stacks` lists under its identifier, under
 * the newest push's chapter, since one conversation is one chapter's.
 */
export function chatPushesIn(
  presented: readonly PresentedNotification[],
  stacks: ReadonlyMap<string, readonly string[]> = new Map(),
): PresentedChatPush[] {
  const pushes = new Map<string, PresentedChatPush>();
  for (const n of presented) {
    const data = n.request.content.data;
    const own = chatPushMessageId(data);
    if (own === null) continue;
    const chapterId = pushChapterIdFrom(data);
    const stacked = stacks.get(n.request.identifier) ?? [];
    for (const messageId of [...stacked, own]) {
      if (!pushes.has(messageId))
        pushes.set(messageId, { messageId, chapterId });
    }
  }
  return [...pushes.values()];
}
