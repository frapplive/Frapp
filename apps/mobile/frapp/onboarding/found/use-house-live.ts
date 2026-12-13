import { useEffect, useMemo } from "react";
import { AppState } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { houseKey } from "@repo/hooks";
import { FOUNDING_HOUSE_REREAD_MS } from "@repo/hooks/founding";
import { CHANGE_EVENT, changeTopic } from "@repo/chat-core/change-topics";
import { attachTopicChannel } from "@repo/chat-core/topic-attach";
import { getSupabaseClient } from "@/lib/supabase";

/**
 * Keeps the chapter's house fresh while the founder watches brothers move in
 * (`mf4`, Cutover 4.4, #6562). The database pings the private topic
 * `house:<chapter>` on every write to the chapter's members; the ping carries
 * nothing, so each one marks the house's read stale and `useHouse` reads it
 * again. A ping can be missed (the app in the background, a dropped socket),
 * so the house is also read again when the app comes back to the front, and
 * every {@link FOUNDING_HOUSE_REREAD_MS} while it is watched (web's
 * interval too). The flow watches it on the share sheet as well as on the
 * moving-in screen: a brother can tap the link while the sheet is still up.
 *
 * The topic goes through `attachTopicChannel`, which frees it before every
 * attach and waits out a refused private join (realtime-resilience § 1).
 */
export function useHouseLive(
  chapterId: string | null,
  { enabled = true }: { enabled?: boolean } = {},
): void {
  const queryClient = useQueryClient();
  const supabase = useMemo(() => getSupabaseClient(), []);

  useEffect(() => {
    // No chapter, no topic: never attach to a shared `house:null`.
    if (!enabled || !supabase || !chapterId) return undefined;
    return attachTopicChannel(
      supabase,
      changeTopic("members", chapterId),
      (channel) =>
        channel.on("broadcast", { event: CHANGE_EVENT }, () => {
          void queryClient.invalidateQueries({ queryKey: houseKey(chapterId) });
        }),
      // Private routes the join through `realtime.messages` RLS, which limits
      // the topic to the chapter's own members.
      { private: true },
    );
  }, [enabled, supabase, chapterId, queryClient]);

  useEffect(() => {
    if (!enabled || !chapterId) return undefined;
    const readAgain = () => {
      void queryClient.invalidateQueries({ queryKey: houseKey(chapterId) });
    };
    const timer = setInterval(readAgain, FOUNDING_HOUSE_REREAD_MS);
    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "active") readAgain();
    });
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, [enabled, chapterId, queryClient]);
}
