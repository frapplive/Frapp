"use client";

import { useContext, useEffect } from "react";
import { QueryClientContext, useQueryClient } from "@tanstack/react-query";
import {
  accessibleChaptersQuery,
  channelsQuery,
  channelUnreadCountsQuery,
  chapterRosterQuery,
  currentChapterQuery,
  currentUserQuery,
  legalAcceptanceQuery,
  myPermissionsQuery,
  myReleaseRingQuery,
  notificationsQuery,
  useFrappClient,
  useFrappClientIfAny,
  whatsNewSeenQuery,
} from "@repo/hooks";
import { useChapterStore } from "@/lib/stores/chapter-store";

/**
 * Co-fires `AppGate`'s and `FrappShell`'s bootstrap reads in the shell's
 * first render frame, so all of them enter the first 12 ms
 * `FIRST_SCREEN_BATCH_WINDOW_MS` wave instead of serializing across
 * sequential round trips.
 *
 * Renders `null` (zero DOM). Until `resolveAppGate` returns `"open"`,
 * `AppGate` draws only the empty frame, or what this browser kept for a member
 * it let in last time (#8691).
 *
 * Conversation `/open` prefetching deliberately runs after both gates resolve
 * (inside `useNamedConversation` in `chat-pages.tsx`), so we never spend an
 * `/open` behind `TermsPage` or narrow `/messages`, never run with a null
 * `viewerId`, and never let `CHANNEL_OPEN_HOLD_MS` expire during slow gates.
 */
export function NewFrappPrefetch() {
  const client = useFrappClientIfAny();
  const queryClient = useContext(QueryClientContext);

  if (!client || !queryClient) return null;

  return <NewFrappPrefetchActive />;
}

function NewFrappPrefetchActive() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const activeChapterId = useChapterStore((s) => s.activeChapterId);

  useEffect(() => {
    // User-scoped AppGate reads.
    void queryClient.prefetchQuery(accessibleChaptersQuery(client));
    void queryClient.prefetchQuery(legalAcceptanceQuery(client));
    // The gate's real-name question (#8209), and the shell's `user` section.
    void queryClient.prefetchQuery(currentUserQuery(client));

    // Before the shell opens, so a move to the other build reloads nothing
    // the member has started (`lib/follow-release-ring.ts`).
    void queryClient.prefetchQuery(myReleaseRingQuery(client));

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
    void queryClient.prefetchQuery(whatsNewSeenQuery(client));
    void queryClient.prefetchQuery(chapterRosterQuery(client, activeChapterId));
    void queryClient.prefetchQuery(channelsQuery(client));
    void queryClient.prefetchQuery(channelUnreadCountsQuery(client));
    void queryClient.prefetchQuery(
      notificationsQuery(client, activeChapterId, undefined),
    );
  }, [activeChapterId, client, queryClient]);

  return null;
}
