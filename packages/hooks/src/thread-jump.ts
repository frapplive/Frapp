import { useCallback, useMemo, useState } from "react";
import type { BlockedThread } from "@repo/chat-core/blocks";
import type { ChatMessage } from "@repo/chat-core/types";
import { useMessageJump } from "./message-jump";

/** A thread reads its newest replies as it opens: nothing newer to look for. */
const nothingNewer = async () => 0;

/**
 * A jump to one reply in an open thread, on web (#7194) and the phone
 * (#8577), by the conversation's own rules (`useMessageJump`): one older
 * than the loaded replies is paged back for, a page at a time within the
 * bound, and a failed page ends it; one the block list hasn't answered for
 * waits; one out of reach says why. The scroll to a landing is the app's.
 */
export function useThreadJump({
  named,
  hasRoot,
  thread,
  rows,
  failed,
  onSettled,
}: {
  /** The reply the address or route names, if any. */
  named: string | null;
  /** The thread's first message is here. */
  hasRoot: boolean;
  thread: {
    messages: readonly ChatMessage[];
    isLoading: boolean;
    isReadingReplies: boolean;
    hasOlder: boolean;
    isLoadingOlder: boolean;
    metaError: unknown;
    loadOlder: () => Promise<{ error: string | null }>;
  };
  /** The replies drawn, after the viewer's block list. */
  rows: BlockedThread["rows"];
  /** The replies didn't load, and there are none to show. */
  failed: boolean;
  /** The reply was reached, or can't be: its link or route is spent. */
  onSettled?: (messageId: string) => void;
}): {
  jumping: ReturnType<typeof useMessageJump>;
  /** The replies there is a row for. */
  drawnIds: ReadonlySet<string>;
  /** The last read of older replies failed. */
  olderFailed: boolean;
  /** Reads a page of older replies, for a jump or a press. */
  readOlder: () => Promise<{ error: string | null }>;
} {
  const [olderFailed, setOlderFailed] = useState(false);
  const { loadOlder } = thread;
  const readOlder = useCallback(async () => {
    const result = await loadOlder();
    setOlderFailed(Boolean(result.error));
    return result;
  }, [loadOlder]);
  const drawnIds = useMemo(
    () => new Set(rows.map((row) => row.message.id)),
    [rows],
  );
  const consumeNamed = useCallback(
    (messageId: string) => onSettled?.(messageId),
    [onSettled],
  );
  const rootFailed = !hasRoot && Boolean(thread.metaError);
  const jumping = useMessageJump({
    named,
    ready: hasRoot || rootFailed,
    messages: thread.messages,
    drawnIds,
    isLoading: !rootFailed && (thread.isLoading || thread.isReadingReplies),
    // Its reads of the newest replies are `isReadingReplies`, waited for above.
    isReadingNewest: false,
    loadError: rootFailed || failed,
    hasOlder: thread.hasOlder,
    isLoadingOlder: thread.isLoadingOlder,
    olderError: olderFailed,
    loadOlder: readOlder,
    loadNewer: nothingNewer,
    consumeNamed,
  });
  return { jumping, drawnIds, olderFailed, readOlder };
}
