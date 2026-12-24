import { useEffect, useMemo } from "react";
import type { BlockedThread } from "@repo/chat-core/blocks";
import { decorateThread } from "@repo/chat-core/grouping";
import type { ChatMessage } from "@repo/chat-core/types";
import { useViewerUserId } from "./use-user";

/** What a conversation's rows read of its channel (`useChatChannel`). */
export type ConversationWindow = {
  messages: ChatMessage[];
  isLoading: boolean;
  /** The newest page is being read, and that read hasn't failed yet. */
  isReadingNewest: boolean;
  /** The rows may still be the screenful kept from the last visit. */
  isCatchingUp: boolean;
  loadError: Error | null;
  hasOlder: boolean;
  isLoadingOlder: boolean;
  olderError: boolean;
  loadOlder: () => Promise<unknown>;
  loadNewer: () => Promise<number | null>;
};

/**
 * The rows an open conversation draws, on web and the phone, from its loaded
 * window and that window after the viewer's block list (`thread`): each row
 * with its day, grouping and place, and what a jump to one of them reads.
 *
 * A window whose every message was deleted draws no rows, so no timeline is
 * there to find the list short and read older ones. They are read here, page
 * by page, until a message to draw arrives, a read fails, or the history
 * runs out (#7421).
 */
export function useConversationRows(
  chat: ConversationWindow,
  thread: BlockedThread,
) {
  const { messages, hasOlder, isLoadingOlder, loadOlder, loadNewer } = chat;
  const olderError = Boolean(chat.olderError);
  const rows = useMemo(() => decorateThread(thread.rows), [thread.rows]);
  const drawnIds = useMemo(
    () => new Set(thread.rows.map((row) => row.message.id)),
    [thread.rows],
  );

  const onlyDeletedLoaded =
    rows.length === 0 && thread.heldCount === 0 && messages.length > 0;
  const pagingForRow =
    onlyDeletedLoaded && hasOlder && !isLoadingOlder && !olderError;
  useEffect(() => {
    if (pagingForRow) void loadOlder();
  }, [pagingForRow, loadOlder]);

  // The live read of who is signed in, not the id kept from the last visit:
  // until it answers, the rows may be the kept screenful.
  const liveViewerId = useViewerUserId();
  return {
    rows,
    /** The row under which an answer asked for now is drawn. */
    newestKey: rows.at(-1)?.row.message.client_message_id ?? null,
    /** Messages are loaded, and every one of them was deleted. */
    onlyDeletedLoaded,
    /** Older messages are about to be read for want of one to draw. */
    pagingForRow,
    /** What `useMessageJump` reads of the window: everything but the ask. */
    jump: {
      ready: liveViewerId !== null && !chat.isCatchingUp,
      messages,
      drawnIds,
      isLoading: chat.isLoading,
      isReadingNewest: chat.isReadingNewest,
      // Only a conversation with nothing to show: rows are still gone to
      // when a later read of them failed.
      loadError: Boolean(chat.loadError) && messages.length === 0,
      hasOlder,
      isLoadingOlder,
      olderError,
      loadOlder,
      loadNewer,
    },
  };
}
