import { useMemo } from "react";
import { useMessageThread as useSharedMessageThread } from "@repo/hooks/use-message-thread";
import { getSupabaseClient } from "@/lib/supabase";

/** One open message thread (`@repo/hooks/use-message-thread`), read with the phone's client. */
export function useMessageThread(
  channelId: string,
  rootId: string,
  viewerId: string | null,
  seen: boolean,
) {
  const supabase = useMemo(() => getSupabaseClient(), []);
  return useSharedMessageThread(channelId, rootId, viewerId, supabase, seen);
}

/**
 * The channel cache's copy of a message: a thread's parent as the channel
 * under the thread keeps it, which the thread draws in preference to its own
 * read, as web's panel does (`heldRoot`).
 */
export { useHeldMessage as useHeldChannelMessage } from "@repo/hooks/held-message";
