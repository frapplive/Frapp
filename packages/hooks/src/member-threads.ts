/**
 * The threads a member follows (#4960): every thread the viewer started,
 * replied in or was mentioned in, across the channels they may read, newest
 * activity first. The server decides membership (a follow or a mute; an
 * unfollow drops out) and counts what's new, so nothing here re-derives
 * either.
 *
 * One query backs both apps' thread rows under each channel and group chat
 * (#5277, #5300, #8210), so they never disagree. It re-reads once a minute
 * (how a thread read on another device clears here), right after a thread
 * is read in this app (`use-message-thread.ts` invalidates
 * `memberThreadKeys.all`), and on the phone's pull to refresh.
 */
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import type { components } from "@repo/api-sdk";
import { sidebarThreadsByChannel } from "@repo/chat-core/threads";
import { createChapterQueryKeys } from "./chapter-query-keys";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";

export type MemberThread = components["schemas"]["MemberThreadDto"];

export const memberThreadKeys = createChapterQueryKeys("member-threads");

/** How often the list re-reads while nothing else does. */
const MEMBER_THREADS_SETTLE_MS = 60_000;

export function useMemberThreads() {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    queryKey: memberThreadKeys.list(chapterId!),
    queryFn: async ({ signal }): Promise<MemberThread[]> => {
      const { data, error } = await client.GET("/v1/threads", { signal });
      if (error) throw error;
      return data ?? [];
    },
    enabled: !!chapterId,
    refetchInterval: MEMBER_THREADS_SETTLE_MS,
  });
}

/**
 * The member's active threads by conversation, for the rows both apps draw
 * under each channel and group chat (`sidebarThreadsByChannel`, #5277). The
 * quiet window is measured from when the list was read, which its
 * minute-by-minute re-read keeps current.
 */
export function useSidebarThreads(): ReadonlyMap<string, MemberThread[]> {
  const query = useMemberThreads();
  return useMemo(
    () => sidebarThreadsByChannel(query.data, query.dataUpdatedAt),
    [query.data, query.dataUpdatedAt],
  );
}

/**
 * How many listed threads have replies new to the viewer. Legacy web only;
 * goes with it in the sweep (#6461).
 */
export function unreadThreadCount(
  threads: readonly Pick<MemberThread, "unread_count">[] | undefined,
): number {
  return (threads ?? []).filter((thread) => thread.unread_count > 0).length;
}

/** The copy legacy web's All threads popover shows; goes in the sweep (#6461). */
export const ALL_THREADS_TITLE = "Threads";
export const ALL_THREADS_EMPTY =
  "No threads yet. Threads you start, reply in or are mentioned in show up here.";
export const ALL_THREADS_ERROR = "Couldn't load your threads.";
