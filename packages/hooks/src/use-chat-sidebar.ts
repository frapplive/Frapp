"use client";

import { useMemo } from "react";
import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import type { components } from "@repo/api-sdk";
import type { SidebarSectionKey } from "@repo/validation";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";
import { createChapterQueryKeys } from "./chapter-query-keys";
import type { SidebarFilters } from "./channel-sidebar";
import { useKeptShell, useWhileOut } from "./kept-shell";

/**
 * The member's own sidebar arrangement (#2877), from `/v1/chat-sidebar`. The
 * rule is `spec/behavior/chat/README.md` § Sidebar arrangement.
 *
 * Chapter-scoped, because an arrangement is per member per chapter: an
 * unscoped key would show the outgoing chapter's pins across a switch.
 */
export const chatSidebarKeys = createChapterQueryKeys("chat-sidebar");

export type ChatSidebar = components["schemas"]["ChatSidebarDto"];

export function useChatSidebar() {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    // `chapterId!` is safe under `enabled`: the query never runs without one.
    queryKey: chatSidebarKeys.chapter(chapterId!),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/chat-sidebar", { signal });
      if (error) throw error;
      return data;
    },
    // It changes only when the member changes it, and every write replaces the
    // cached copy with the server's answer.
    staleTime: 5 * 60_000,
    enabled: !!chapterId,
  });
}

/**
 * The arrangement's read as a pull-to-refresh needs it: its `refetch`, and
 * whether it may run. The query itself stays private, so a surface still
 * reads the arrangement only through {@link useSidebarPreferences}.
 */
export function useSidebarPreferencesRefetch() {
  const { refetch, isEnabled } = useChatSidebar();
  return useMemo(() => ({ refetch, isEnabled }), [refetch, isEnabled]);
}

/** The arrangement in the shape `arrangeChannelSidebar` reads. */
export interface SidebarPreferences {
  pinnedIds: ReadonlySet<string>;
  collapsed: ReadonlySet<string>;
  filters: SidebarFilters;
}

const NO_PREFERENCES: SidebarPreferences = {
  pinnedIds: new Set(),
  collapsed: new Set(),
  filters: { unreadOnly: false, hideMuted: false },
};

/**
 * The member's arrangement: while it loads, the one this device kept from the
 * last visit (#8691), else the defaults, as when it failed.
 *
 * The defaults are the sidebar as it was before #2877: nothing pinned, nothing
 * folded, no filter. So a failed read costs the member their arrangement for
 * now and never hides a channel.
 */
export function useSidebarPreferences(): SidebarPreferences {
  const query = useChatSidebar();
  const kept = useWhileOut(query, useKeptShell()?.arrangement);
  const data = query.data ?? kept;
  return useMemo(
    () =>
      data
        ? {
            pinnedIds: new Set(data.pinned_channel_ids),
            collapsed: new Set(data.collapsed_sections),
            filters: {
              unreadOnly: data.unread_only,
              hideMuted: data.hide_muted,
            },
            // `data.sort` is ignored: channels are always in the chapter's
            // order (Paul, 2026-11-24, #5947). The API keeps the field for
            // shipped phone builds until #5981 retires it.
          }
        : NO_PREFERENCES,
    [data],
  );
}

/**
 * Whether the member's pins are known: the arrangement's read has landed.
 * Until then, and after a failed read, {@link useSidebarPreferences} gives
 * nothing pinned, which a Pin or Unpin control must not trust (#6535).
 */
export function useSidebarPinsKnown(): boolean {
  return useChatSidebar().data !== undefined;
}

/**
 * Sidebar writes in flight, per query client and chapter, so a write can tell
 * whether another one overlapped it. Kept outside TanStack's mutation cache on
 * purpose: a chapter switch clears that cache while the old chapter's writes
 * are still running.
 */
const writesInFlight = new WeakMap<
  QueryClient,
  Map<string, { pending: number; overlapped: boolean }>
>();

function writeTracker(queryClient: QueryClient, chapterId: string) {
  let byChapter = writesInFlight.get(queryClient);
  if (!byChapter) {
    byChapter = new Map();
    writesInFlight.set(queryClient, byChapter);
  }
  let tracker = byChapter.get(chapterId);
  if (!tracker) {
    tracker = { pending: 0, overlapped: false };
    byChapter.set(chapterId, tracker);
  }
  return tracker;
}

/** Options every sidebar write hook takes. */
export interface SidebarWriteOptions {
  /**
   * Called on every failed write. A hook option rather than `mutate`'s
   * per-call `onError`, which TanStack fires only for the latest call on the
   * hook: a pin that failed while a second pin was in flight would otherwise
   * be dropped silently.
   */
  onError?: (error: unknown) => void;
}

/**
 * Shared by every sidebar write: apply the change to the cache at once, then
 * end on the server's state.
 *
 * - The optimistic edit makes a tap on a header or a pin feel instant.
 * - The chapter is captured when the write starts. TanStack pushes each
 *   render's options onto a write still in flight, so reading the chapter at
 *   settle time would file a write sent for one chapter under the next.
 * - A write that overlapped no other write for its chapter takes its own
 *   response as the cache: the response is the whole arrangement, so no
 *   refetch is needed.
 * - When writes overlap, no response is trusted. Their answers can arrive in
 *   a different order from the one the server applied them in, so any one of
 *   them may predate another's change. The last to settle re-reads the server
 *   instead, once.
 * - A failure re-reads the server too, rather than restoring a snapshot, which
 *   would undo a second write taken after it.
 */
function useSidebarWrite<TVars>(
  request: (vars: TVars) => Promise<ChatSidebar>,
  optimistic: (current: ChatSidebar, vars: TVars) => ChatSidebar,
  options: SidebarWriteOptions = {},
) {
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  // Until the read lands, a change is made to the arrangement on screen: the
  // kept one (#8691). The write's own answer, or a re-read, replaces it.
  const kept = useKeptShell()?.arrangement;
  const isCurrentEntry = (context: {
    chapterId: string;
    entry: unknown;
  }): boolean =>
    context.entry !== undefined &&
    queryClient.getQueryCache().find({
      queryKey: chatSidebarKeys.chapter(context.chapterId),
      exact: true,
    }) === context.entry;
  return useMutation({
    mutationKey: ["chat-sidebar", "sidebar-preferences"],
    mutationFn: request,
    onMutate: async (vars) => {
      if (!chapterId) return undefined;
      const tracker = writeTracker(queryClient, chapterId);
      tracker.pending += 1;
      if (tracker.pending > 1) tracker.overlapped = true;
      const key = chatSidebarKeys.chapter(chapterId);
      await queryClient.cancelQueries({ queryKey: key });
      const out = queryClient.getQueryState(key)?.status !== "error";
      queryClient.setQueryData<ChatSidebar>(key, (current) => {
        const drawn =
          current ??
          (out && kept ? { sort: "chapter" as const, ...kept } : null);
        return drawn ? optimistic(drawn, vars) : current;
      });
      return {
        chapterId,
        entry: queryClient.getQueryCache().find({ queryKey: key, exact: true }),
      };
    },
    onError: (error, _vars, context) => {
      // Not when the cache entry this write started against is gone: the
      // member signed out, switched account or left the chapter, and whoever
      // is on screen now made no such write.
      if (context?.entry && !isCurrentEntry(context)) return;
      options.onError?.(error);
    },
    onSettled: (data, error, _vars, context) => {
      if (!context) return;
      const tracker = writeTracker(queryClient, context.chapterId);
      tracker.pending -= 1;
      if (tracker.pending > 0) return;
      const key = chatSidebarKeys.chapter(context.chapterId);
      const overlapped = tracker.overlapped;
      tracker.overlapped = false;
      // A write's own answer goes only into the cache entry it started
      // against. The key names the chapter, not the member, and signing out,
      // switching account or switching chapter clears the cache: an answer
      // written into the new entry could show the next member of this chapter
      // the last one's arrangement. Anything else re-reads the current entry
      // instead, which goes out under whoever is signed in now, so it leaks
      // nothing, and it is how a newer write that overlapped this one gets the
      // re-read it is owed.
      if (!error && !overlapped && data && isCurrentEntry(context)) {
        queryClient.setQueryData(key, data);
      } else {
        void queryClient.invalidateQueries({ queryKey: key });
      }
    },
  });
}

/** What a filter write sends: one filter, or both. */
export type SidebarFilterChange =
  | { unread_only: boolean; hide_muted?: boolean }
  | { unread_only?: boolean; hide_muted: boolean };

/** Change a filter. A setting left out keeps its stored value. */
export function useSetSidebarFilter(options?: SidebarWriteOptions) {
  const client = useFrappClient();
  return useSidebarWrite(
    async (change: SidebarFilterChange) => {
      const { data, error } = await client.PATCH("/v1/chat-sidebar", {
        body: change,
      });
      if (error) throw error;
      return data;
    },
    (current, change) => ({ ...current, ...change }),
    options,
  );
}

/** Fold or unfold one section. */
export function useSetSidebarSectionCollapsed(options?: SidebarWriteOptions) {
  const client = useFrappClient();
  return useSidebarWrite(
    async ({
      sectionKey,
      collapsed,
    }: {
      sectionKey: SidebarSectionKey;
      collapsed: boolean;
    }) => {
      const params = { params: { path: { sectionKey } } };
      const { data, error } = collapsed
        ? await client.PUT("/v1/chat-sidebar/collapsed/{sectionKey}", params)
        : await client.DELETE(
            "/v1/chat-sidebar/collapsed/{sectionKey}",
            params,
          );
      if (error) throw error;
      return data;
    },
    (current, { sectionKey, collapsed }) => ({
      ...current,
      collapsed_sections: collapsed
        ? current.collapsed_sections.includes(sectionKey)
          ? current.collapsed_sections
          : [...current.collapsed_sections, sectionKey]
        : current.collapsed_sections.filter((key) => key !== sectionKey),
    }),
    options,
  );
}

/** Pin or unpin one channel. */
export function useSetChannelPinned(options?: SidebarWriteOptions) {
  const client = useFrappClient();
  return useSidebarWrite(
    async ({ channelId, pinned }: { channelId: string; pinned: boolean }) => {
      const params = { params: { path: { channelId } } };
      const { data, error } = pinned
        ? await client.PUT("/v1/chat-sidebar/pins/{channelId}", params)
        : await client.DELETE("/v1/chat-sidebar/pins/{channelId}", params);
      if (error) throw error;
      return data;
    },
    (current, { channelId, pinned }) => ({
      ...current,
      pinned_channel_ids: pinned
        ? current.pinned_channel_ids.includes(channelId)
          ? current.pinned_channel_ids
          : [...current.pinned_channel_ids, channelId]
        : current.pinned_channel_ids.filter((id) => id !== channelId),
    }),
    options,
  );
}
