/**
 * Takes the pushes of messages deleted while the app was closed out of the
 * tray, at launch and on each return from the background (#5154,
 * `spec/behavior/chat/README.md` § Edit and delete). Mounted once from
 * `components/app-runtime.tsx`.
 *
 * The live inbox (`use-chat-runtime.ts`) and a loaded conversation
 * (`use-chat-channel.ts`) only see deletes made while the app is running or in
 * a conversation the member opens. Here the phone sends the `messageId`s of
 * the single-message chat pushes still in its tray to
 * `POST /v1/channels/messages/deleted`, and dismisses the ones the server says
 * were deleted, matched by `messageId` only, as the other two paths are.
 *
 * Push tokens are per user, so the tray can hold pushes from any of the
 * member's chapters. Each push names its chapter (`pushChapterIdFrom`), and
 * the server answers for one chapter at a time, so the ids are asked about
 * per chapter, in `x-chapter-id`, as `lib/events/event-other-chapter.ts`
 * reads an event in another chapter. A push with no chapter is asked about in
 * the active one.
 *
 * Inferring a delete from the in-app row being missing was tried in #4470 and
 * dropped: a cache write, a pending clear, or a blocked sender also leaves a
 * row missing, and would take a live message's push out. The server's answer
 * is the only source here.
 */
import { useEffect } from "react";
import { statusOf } from "@repo/api-sdk";
import { useFrappClient } from "@repo/hooks";
import { MAX_DELETED_MESSAGE_IDS_PER_REQUEST } from "@repo/validation";
import { useAuthSession } from "@/lib/auth-session";
import { onReturnFromBackground } from "@/lib/return-from-background";
import {
  dismissDeletedMessagePushes,
  presentedChatPushes,
  type PresentedChatPush,
} from "./push";

/** The route refuses a list holding anything but UUIDs (`@IsUUID`). */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Asks which of `messageIds` were deleted, in `chapterId` (`null`: the active
 * chapter). Throws on a failed request.
 */
export type AskDeleted = (
  messageIds: string[],
  chapterId: string | null,
) => Promise<string[]>;

/** The tray's message ids, by the chapter to ask in, each a UUID. */
function idsByChapter(
  pushes: readonly PresentedChatPush[],
): Map<string | null, string[]> {
  const groups = new Map<string | null, string[]>();
  for (const { messageId, chapterId } of pushes) {
    if (!UUID.test(messageId)) continue;
    const group = groups.get(chapterId) ?? [];
    group.push(messageId);
    groups.set(chapterId, group);
  }
  return groups;
}

/**
 * One pass: read the tray, ask per chapter in chunks the route accepts,
 * dismiss what came back deleted. Best-effort throughout: a failed ask leaves
 * those pushes where they are, and the next foreground asks again. Messages
 * this account was refused (403: a chapter the member left, or a push from the
 * account signed in before) go in `refused` and aren't asked about again; a
 * newer push of that chapter still is (#9215).
 */
export async function sweepDeletedPushes(
  askDeleted: AskDeleted,
  isCancelled: () => boolean = () => false,
  refused: Set<string> = new Set(),
): Promise<void> {
  const deleted = new Set<string>();
  const asking = (await presentedChatPushes()).filter(
    (push) => !refused.has(push.messageId),
  );
  for (const [chapterId, ids] of idsByChapter(asking)) {
    for (
      let start = 0;
      start < ids.length;
      start += MAX_DELETED_MESSAGE_IDS_PER_REQUEST
    ) {
      if (isCancelled()) return;
      const chunk = ids.slice(
        start,
        start + MAX_DELETED_MESSAGE_IDS_PER_REQUEST,
      );
      try {
        for (const id of await askDeleted(chunk, chapterId)) deleted.add(id);
      } catch (error) {
        // Left in the tray; the next foreground asks again.
        if (statusOf(error) !== 403) continue;
        for (const id of ids) refused.add(id);
        break;
      }
    }
  }
  if (isCancelled()) return;
  // One tray pass for the whole sweep.
  await dismissDeletedMessagePushes(deleted);
}

export function useDeletedPushSweepRuntime(): void {
  const client = useFrappClient();
  const { status, userId, chapterId, isChapterResolving } = useAuthSession();
  // A push with no chapter is asked about in the active one, so wait for it.
  const ready =
    status === "authenticated" &&
    !!userId &&
    !!chapterId &&
    !isChapterResolving;

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    const isCancelled = () => cancelled;
    const askDeleted: AskDeleted = async (messageIds, pushChapterId) => {
      const { data, error } = await client.POST(
        "/v1/channels/messages/deleted",
        {
          body: { message_ids: messageIds },
          ...(pushChapterId
            ? { headers: { "x-chapter-id": pushChapterId } }
            : {}),
        },
      );
      if (error) throw error;
      if (!data) throw new Error("deleted-message check failed");
      return data.deleted_ids;
    };
    // Forgotten when the account or the open chapter changes.
    const refused = new Set<string>();
    const sweep = () =>
      void sweepDeletedPushes(askDeleted, isCancelled, refused);
    sweep();
    const stop = onReturnFromBackground(sweep);
    return () => {
      cancelled = true;
      stop();
    };
  }, [ready, client, userId, chapterId]);
}
