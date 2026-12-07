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
 * Inferring a delete from the in-app row being missing was tried in #4470 and
 * dropped: a cache write, a pending clear, or a blocked sender also leaves a
 * row missing, and would take a live message's push out. The server's answer
 * is the only source here.
 */
import { useEffect } from "react";
import { AppState, type AppStateStatus } from "react-native";
import { useFrappClient } from "@repo/hooks";
import { useAuthSession } from "@/lib/auth-session";
import {
  dismissDeletedMessagePushes,
  presentedChatPushMessageIds,
} from "./push";

/** The route's own cap on one request (`FindDeletedMessagesDto`). */
export const DELETED_PUSH_CHUNK_SIZE = 100;

/**
 * One pass: read the tray, ask in chunks, dismiss what came back deleted.
 * Best-effort throughout: a failed ask leaves those pushes where they are, and
 * the next foreground asks again.
 */
export async function sweepDeletedPushes(
  askDeleted: (messageIds: string[]) => Promise<string[]>,
  isCancelled: () => boolean = () => false,
): Promise<void> {
  const ids = await presentedChatPushMessageIds();
  for (let start = 0; start < ids.length; start += DELETED_PUSH_CHUNK_SIZE) {
    if (isCancelled()) return;
    const chunk = ids.slice(start, start + DELETED_PUSH_CHUNK_SIZE);
    let deleted: string[];
    try {
      deleted = await askDeleted(chunk);
    } catch {
      continue;
    }
    if (isCancelled()) return;
    await dismissDeletedMessagePushes(new Set(deleted));
  }
}

export function useDeletedPushSweepRuntime(): void {
  const client = useFrappClient();
  const { status, userId, chapterId, isChapterResolving } = useAuthSession();
  // The server answers for the active chapter's channels, so wait for it.
  const ready =
    status === "authenticated" &&
    !!userId &&
    !!chapterId &&
    !isChapterResolving;

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    const isCancelled = () => cancelled;
    const askDeleted = async (messageIds: string[]): Promise<string[]> => {
      const { data, error } = await client.POST(
        "/v1/channels/messages/deleted",
        { body: { message_ids: messageIds } },
      );
      if (error || !data) throw new Error("deleted-message check failed");
      return data.deleted_ids;
    };
    const sweep = () => void sweepDeletedPushes(askDeleted, isCancelled);
    sweep();
    // `background`, not `inactive`, as the tray read for unread first paint
    // draws it (`use-unread-first-paint-runtime.ts`).
    let previous: AppStateStatus | null = AppState.currentState;
    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "active" && previous === "background") sweep();
      previous = next;
    });
    return () => {
      cancelled = true;
      subscription.remove();
    };
  }, [ready, client, chapterId]);
}
