"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import {
  CHANNEL_LIST_KEY,
  CHANNEL_UNREAD_COUNTS_KEY,
  chapterRosterQuery,
  currentChapterQueryKey,
  isUnderRoute,
  legalAcceptanceQueryKey,
  myPermissionsQueryKey,
  notificationKeys,
  useFrappClient,
  useNewFrappPreview,
  useViewerUserId,
  whatsNewSeenQueryKey,
  type ChapterMembershipSummary,
  type ChannelUnreadCount,
} from "@repo/hooks";
import { INBOX_FIRST_PAGE_SIZE } from "@repo/validation";
import { useChapterStore } from "@/lib/stores/chapter-store";
import {
  candidateChannelIdForRoute,
  prefetchConversationMessages,
} from "./chat/prefetch-conversation";
import { PUBLIC_ROUTES, realPathFor } from "./preview.js";

/**
 * Co-fires `AppGate` and `FrappShell` bootstrap reads in the same initial
 * render frame as `PreviewGate`'s `useNewFrappPreview`, so all of them enter
 * the first 12 ms `FIRST_SCREEN_BATCH_WINDOW_MS` wave instead of serializing
 * across sequential round trips.
 *
 * Renders `null` (zero DOM): `PreviewGate` and `AppGate` remain fail-closed
 * and draw nothing of the shell or page until `known?.on === true` and
 * `resolveAppGate` returns `"open"`.
 */
export function NewFrappPrefetch() {
  const pathname = usePathname();
  const realPath = realPathFor(pathname);
  const isPublic = PUBLIC_ROUTES.some((route) => isUnderRoute(realPath, route));

  const client = useFrappClient();
  const queryClient = useQueryClient();
  const activeChapterId = useChapterStore((s) => s.activeChapterId);
  // Read-only observers: never trigger duplicate fetches on their own, while
  // letting us skip prefetches when preview is already known off and start
  // last-channel conversation prefetch as soon as `user` resolves.
  const preview = useNewFrappPreview({ enabled: false });
  const previewRefused = preview.data ? !preview.data.on : preview.isError;
  const viewerId = useViewerUserId({ enabled: false });

  useEffect(() => {
    if (isPublic || previewRefused) return;

    // User-scoped AppGate reads: always co-fire with `useNewFrappPreview`.
    void queryClient.prefetchQuery({
      queryKey: ["chapters", "accessible"],
      queryFn: async ({ signal }) => {
        const { data, error } = await client.GET("/v1/chapters", { signal });
        if (error) throw error;
        return (data ?? []) as ChapterMembershipSummary[];
      },
      staleTime: 60_000,
    });
    void queryClient.prefetchQuery({
      queryKey: legalAcceptanceQueryKey(),
      queryFn: async ({ signal }) => {
        const { data, error } = await client.GET(
          "/v1/users/me/legal-acceptance",
          { signal },
        );
        if (error) throw error;
        return data;
      },
      staleTime: 300_000,
    });

    // No chapter-scoped gate or shell prefetches without an active chapter.
    if (!activeChapterId) return;

    // Chapter-scoped AppGate reads.
    void queryClient.prefetchQuery({
      queryKey: myPermissionsQueryKey(activeChapterId),
      queryFn: async ({ signal }) => {
        const { data, error } = await client.GET("/v1/users/me/permissions", {
          signal,
        });
        if (error) throw error;
        return data;
      },
      staleTime: 60_000,
      gcTime: 10 * 60_000,
    });
    void queryClient.prefetchQuery({
      queryKey: currentChapterQueryKey(activeChapterId),
      queryFn: async ({ signal }) => {
        const { data, error } = await client.GET("/v1/chapters/current", {
          signal,
        });
        if (error) throw error;
        return data;
      },
      staleTime: 300_000,
    });

    // FrappShell bootstrap sections (`user`, `whats_new`, `member_roster`,
    // `channels`, `channel_unread`, `notifications`), batched into the same
    // initial wave (shell layer + page layer in parallel).
    void queryClient.prefetchQuery({
      queryKey: ["user", "me"],
      queryFn: async ({ signal }) => {
        const { data, error } = await client.GET("/v1/users/me", { signal });
        if (error) throw error;
        return data;
      },
      staleTime: 300_000,
    });
    void queryClient.prefetchQuery({
      queryKey: whatsNewSeenQueryKey(),
      queryFn: async ({ signal }) => {
        const { data, error } = await client.GET("/v1/users/me/whats-new", {
          signal,
        });
        if (error) throw error;
        return data;
      },
      staleTime: 60_000,
    });
    void queryClient.prefetchQuery(chapterRosterQuery(client, activeChapterId));
    void queryClient.prefetchQuery({
      queryKey: CHANNEL_LIST_KEY,
      queryFn: async ({ signal }) => {
        const { data, error } = await client.GET("/v1/channels", { signal });
        if (error) throw error;
        return data;
      },
      staleTime: 60_000,
    });
    void queryClient.prefetchQuery({
      queryKey: CHANNEL_UNREAD_COUNTS_KEY,
      queryFn: async ({ signal }) => {
        const { data, error } = await client.GET("/v1/channels/unread", {
          signal,
        });
        if (error) throw error;
        return (data ?? []) as ChannelUnreadCount[];
      },
      staleTime: 15_000,
    });
    void queryClient.prefetchQuery({
      queryKey: notificationKeys.list(activeChapterId, undefined),
      queryFn: async ({ signal }) => {
        const { data, error } = await client.GET("/v1/notifications", {
          signal,
          params: { query: { limit: INBOX_FIRST_PAGE_SIZE } },
        });
        if (error) throw error;
        return data;
      },
      staleTime: 10_000,
    });
  }, [isPublic, previewRefused, activeChapterId, client, queryClient]);

  useEffect(() => {
    if (isPublic || previewRefused || !activeChapterId) return;
    const candidateId = candidateChannelIdForRoute({
      pathname,
      search: window.location.search,
      viewerId,
      chapterId: activeChapterId,
    });
    if (!candidateId) return;
    prefetchConversationMessages(queryClient, client, candidateId, viewerId);
  }, [isPublic, previewRefused, activeChapterId, pathname, viewerId, client, queryClient]);

  return null;
}
