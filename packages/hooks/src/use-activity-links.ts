"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Activity, ActivityLink, ChannelLink } from "./activity-rows";
import { createChapterQueryKeys } from "./chapter-query-keys";
import { activityKeys } from "./use-activity";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";

/** Chapter-scoped keys; one channel's list is `channelLinkKeys.list(chapterId, channelId)`. */
export const channelLinkKeys = createChapterQueryKeys("channel-links");

/**
 * One channel's own Links list (`GET /v1/activity/links`, #5809): every
 * sign-up link still showing in the channel, newest first, with the member's
 * Done or Hide on each. Its own small read, apart from Activity's, which
 * lists only the links still open to the member and at most 25 across the
 * chapter. `enabled` holds it until the list is opened.
 */
export function useChannelLinks(
  channelId: string | null,
  options: { enabled?: boolean } = {},
) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    // `enabled` holds the query until there is a chapter and a channel, so
    // the key is never built without them.
    queryKey: channelLinkKeys.list(chapterId!, channelId),
    queryFn: async ({ signal }): Promise<ChannelLink[]> => {
      const { data, error } = await client.GET("/v1/activity/links", {
        signal,
        params: { query: { channel_id: channelId! } },
      });
      if (error) throw error;
      return data ?? [];
    },
    // Fresh only while it is open: a link posted, removed or marked from
    // another device shows on the next open, as the read it replaced did.
    staleTime: 0,
    enabled: !!chapterId && !!channelId && (options.enabled ?? true),
  });
}

/**
 * Take one link off the cached read so its row leaves the page the moment
 * the member acts, before the server answers. Returns the link and where it
 * sat, so a failure can put back exactly that row (not a whole snapshot,
 * which would undo a second action the member took meanwhile).
 */
function dropLink(
  activity: Activity | undefined,
  id: string,
): { next: Activity; link: ActivityLink; index: number } | null {
  if (!activity) return null;
  const index = activity.links.findIndex((link) => link.id === id);
  if (index === -1) return null;
  return {
    next: {
      ...activity,
      links: activity.links.filter((link) => link.id !== id),
    },
    link: activity.links[index]!,
    index,
  };
}

function restoreLink(
  activity: Activity | undefined,
  link: ActivityLink,
  index: number,
): Activity | undefined {
  if (!activity || activity.links.some((row) => row.id === link.id)) {
    return activity;
  }
  const links = [...activity.links];
  links.splice(Math.min(index, links.length), 0, link);
  return { ...activity, links };
}

/**
 * The shared shape of the four link writes (`spec/behavior/activity.md`
 * § Links). The two that take a link off the list (a state, a removal) drop
 * its row optimistically and put it back on failure; the two that undo one
 * (clear, restore) wait for the re-read, since only the server has the row's
 * current fields. Activity is re-read when the last pending link write
 * settles: a read that started while another write was still on its way
 * would bring that write's dropped row back until its own re-read.
 *
 * Callers react to each write through `mutateAsync`'s promise, never through
 * per-call `mutate(id, { onSuccess })` options, which TanStack Query drops for
 * an earlier call when the same hook writes again (two quick Dones).
 */
function useLinkWrite(
  name: string,
  write: (id: string) => Promise<void>,
  drops: boolean,
  /**
   * What the write does to a row of a channel's own Links list (#5809),
   * which keeps marked rows: null takes it off (a remove), a state marks it.
   * Absent, the list waits for its re-read (a restore).
   */
  inChannel?: { state: ChannelLink["state"] } | null,
) {
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return useMutation({
    // A literal root, as every mutation key has (`mutation-keys.spec.ts`);
    // `onSettled` counts pending link writes by it.
    mutationKey: ["activity-link-write", name],
    mutationFn: write,
    onMutate: async (id: string) => {
      if (!chapterId) return null;
      if (inChannel !== undefined) {
        const channelKey = channelLinkKeys.chapter(chapterId);
        await queryClient.cancelQueries({ queryKey: channelKey });
        queryClient.setQueriesData<ChannelLink[]>(
          { queryKey: channelKey },
          (links) =>
            links &&
            (inChannel === null
              ? links.filter((link) => link.id !== id)
              : links.map((link) =>
                  link.id === id ? { ...link, state: inChannel.state } : link,
                )),
        );
      }
      if (!drops) return null;
      const queryKey = activityKeys.chapter(chapterId);
      // A read already in flight has not seen this write; landing after the
      // drop it would bring the row back.
      await queryClient.cancelQueries({ queryKey, exact: true });
      const dropped = dropLink(
        queryClient.getQueryData<Activity>(queryKey),
        id,
      );
      if (!dropped) return null;
      queryClient.setQueryData(queryKey, dropped.next);
      return { queryKey, link: dropped.link, index: dropped.index };
    },
    onError: (_error, _id, context) => {
      if (!context) return;
      queryClient.setQueryData<Activity>(context.queryKey, (current) =>
        restoreLink(current, context.link, context.index),
      );
    },
    onSettled: () => {
      if (!chapterId) return;
      // This write still counts as pending here; any more are still on
      // their way, and the last of them re-reads.
      if (queryClient.isMutating({ mutationKey: ["activity-link-write"] }) > 1)
        return;
      void queryClient.invalidateQueries({
        queryKey: activityKeys.chapter(chapterId),
        exact: true,
      });
      // A channel's Links list keeps the row and marks its new state (#5809).
      void queryClient.invalidateQueries({
        queryKey: channelLinkKeys.chapter(chapterId),
      });
    },
  });
}

/** Done (`done`: they filled it in) or Hide (`hidden`: not for them). Per member. */
export function useSetActivityLinkState(state: "done" | "hidden") {
  const client = useFrappClient();
  return useLinkWrite(
    `link-${state}`,
    async (id) => {
      const { error } = await client.PUT("/v1/activity/links/{id}/state", {
        params: { path: { id } },
        body: { state },
      });
      if (error) throw error;
    },
    true,
    { state },
  );
}

/** Undo Done or Hide: the link is back on the member's own list. */
export function useClearActivityLinkState() {
  const client = useFrappClient();
  return useLinkWrite(
    "link-clear",
    async (id) => {
      const { error } = await client.DELETE("/v1/activity/links/{id}/state", {
        params: { path: { id } },
      });
      if (error) throw error;
    },
    false,
    { state: null },
  );
}

/** Officer remove (`channels:manage`): off everyone's Activity; chat keeps the message. */
export function useRemoveActivityLink() {
  const client = useFrappClient();
  return useLinkWrite(
    "link-remove",
    async (id) => {
      const { error } = await client.PUT("/v1/activity/links/{id}/removed", {
        params: { path: { id } },
      });
      if (error) throw error;
    },
    true,
    null,
  );
}

/** Undo an officer remove. */
export function useRestoreActivityLink() {
  const client = useFrappClient();
  return useLinkWrite(
    "link-restore",
    async (id) => {
      const { error } = await client.DELETE("/v1/activity/links/{id}/removed", {
        params: { path: { id } },
      });
      if (error) throw error;
    },
    false,
  );
}
