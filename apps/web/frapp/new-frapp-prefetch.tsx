"use client";

import { useContext, useEffect } from "react";
import { usePathname } from "next/navigation";
import { QueryClientContext, useQueryClient } from "@tanstack/react-query";
import {
  accessibleChaptersQuery,
  channelsQuery,
  channelUnreadCountsQuery,
  chapterRosterQuery,
  currentChapterQuery,
  currentUserQuery,
  isUnderRoute,
  legalAcceptanceQuery,
  myPermissionsQuery,
  notificationsQuery,
  useFrappClient,
  useFrappClientIfAny,
  useNewFrappPreview,
  useViewerUserId,
  whatsNewSeenQuery,
} from "@repo/hooks";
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
  const client = useFrappClientIfAny();
  const queryClient = useContext(QueryClientContext);

  if (!pathname || !client || !queryClient) return null;

  return <NewFrappPrefetchActive pathname={pathname} />;
}

function NewFrappPrefetchActive({ pathname }: { pathname: string }) {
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
    void queryClient.prefetchQuery(accessibleChaptersQuery(client));
    void queryClient.prefetchQuery(legalAcceptanceQuery(client));

    // No chapter-scoped gate or shell prefetches without an active chapter.
    if (!activeChapterId) return;

    // Chapter-scoped AppGate reads.
    void queryClient.prefetchQuery(myPermissionsQuery(client, activeChapterId));
    void queryClient.prefetchQuery(
      currentChapterQuery(client, activeChapterId),
    );

    // FrappShell bootstrap sections (`user`, `whats_new`, `member_roster`,
    // `channels`, `channel_unread`, `notifications`), batched into the same
    // initial wave (shell layer + page layer in parallel).
    void queryClient.prefetchQuery(currentUserQuery(client));
    void queryClient.prefetchQuery(whatsNewSeenQuery(client));
    void queryClient.prefetchQuery(chapterRosterQuery(client, activeChapterId));
    void queryClient.prefetchQuery(channelsQuery(client));
    void queryClient.prefetchQuery(channelUnreadCountsQuery(client));
    void queryClient.prefetchQuery(
      notificationsQuery(client, activeChapterId, undefined),
    );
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
