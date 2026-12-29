"use client";

import { useMemo } from "react";
import { useMessageThread as useSharedMessageThread } from "@repo/hooks/use-message-thread";
import { getRealtimeClient } from "@/lib/realtime/supabase-realtime";

/** One open message thread (`@repo/hooks/use-message-thread`), read with web's client. */
export function useMessageThread(
  channelId: string,
  rootId: string,
  viewerId: string | null,
  seen: boolean,
) {
  const supabase = useMemo(() => getRealtimeClient(), []);
  return useSharedMessageThread(channelId, rootId, viewerId, supabase, seen);
}
