"use client";

import { useEffect } from "react";
import {
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { activityCountChip } from "./activity-count-chip";
import { localWeekStart } from "./activity-standing";
import { createChapterQueryKeys } from "./chapter-query-keys";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";

/** Chapter-scoped keys; the read is `activityKeys.chapter(chapterId)`. */
export const activityKeys = createChapterQueryKeys("activity");

/**
 * How long a surface that isn't the Activity page keeps its copy of
 * `GET /v1/activity` before a window focus or a change of tab reads it again
 * (#6061 step 2). The read is the whole page, and the badges on web's sidebar
 * and the phone's tab bar held it never fresh, so every focus and every change
 * of tab paid for it: about 15% of staging's database calls on 2026-11-24,
 * for a number.
 *
 * The member's own writes don't wait for it: {@link useActivityCountChip}
 * marks the copy stale on each one, so the next focus or change of tab reads
 * it. What waits is a change someone else made (a task assigned to them, a
 * poll posted), and only a push names it sooner, which most channels don't
 * send by default. Two minutes is the price of not reading the whole page on
 * every focus until a change signal exists (#6061 step 5).
 */
export const ACTIVITY_KEPT_MS = 2 * 60_000;

/**
 * Whether the kept copy of Activity is due a read: none yet, marked stale by
 * a write, or older than {@link ACTIVITY_KEPT_MS}. For a re-read the client
 * starts itself (the phone's change of tab), which TanStack's own staleness
 * check doesn't gate.
 */
export function isActivityCopyDue(
  queryClient: QueryClient,
  chapterId: string,
): boolean {
  // TanStack's own rule, so this gate and a focus's refetch agree.
  const query = queryClient
    .getQueryCache()
    .find({ queryKey: activityKeys.chapter(chapterId), exact: true });
  return query ? query.isStaleByTime(ACTIVITY_KEPT_MS) : true;
}

/**
 * A write that leaves `needs_you_count` alone and is sent on every channel
 * opened, thread left or row seen: a read receipt (`/read`, `/reads`,
 * `/unread`). Marking the copy on each would read the whole page again on
 * nearly every focus, the cost the kept copy exists to save.
 */
const READ_RECEIPT_PATH = /\/(read|reads|unread)$/;

/**
 * Marks the kept copy stale after a write. Marked, not read, so a write is no
 * reason to read the whole page now, only at the next focus or change of tab.
 * A read already under way started before the write and would land as a
 * fresh copy, clearing the mark, so that one is started again instead.
 */
function markActivityStale(queryClient: QueryClient, chapterId: string) {
  const queryKey = activityKeys.chapter(chapterId);
  const fetching =
    queryClient.getQueryState(queryKey)?.fetchStatus === "fetching";
  void queryClient.invalidateQueries(
    { queryKey, exact: true, refetchType: fetching ? "active" : "none" },
    { cancelRefetch: true },
  );
}

/**
 * The Activity page's read (`GET /v1/activity`, `spec/behavior/activity.md`):
 * what waits on the member and what they made.
 *
 * A poll row carries no tallies; draw chat's own card from the message it
 * points at. Invalidate `activityKeys.chapter(chapterId)` after acting on a row (a vote, a
 * task transition, an approval) so the row leaves the list.
 *
 * `inFront` (default true) is for a surface the member is looking at. One
 * that only keeps a copy (a badge, or the phone's Activity screen while
 * something else is in front) passes false, and a focus reads only a copy
 * older than {@link ACTIVITY_KEPT_MS} or one a write has marked stale.
 */
export function useActivity(
  options: { enabled?: boolean; inFront?: boolean } = {},
) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    // `enabled` holds the query until there is a chapter, so the key is never
    // built without one.
    queryKey: activityKeys.chapter(chapterId!),
    queryFn: async ({ signal }) => {
      // The member's week on this device, for the read's `week`: the same
      // Sunday the standing read counts study from.
      const { data, error } = await client.GET("/v1/activity", {
        signal,
        // `minutes`: this build draws the Minutes run (#5949), and
        // `extensions` the requests for more time (#6096), so their rows come
        // back and count toward the badge.
        params: {
          query: {
            week_start: localWeekStart().toISOString(),
            minutes: "true",
            extensions: "true",
          },
        },
      });
      if (error) throw error;
      return data;
    },
    // Never fresh in front: the page gathers records other surfaces change
    // (a vote in chat, a task finished on the board, hours approved on the
    // Service page), and none of those writers knows about this read. So the
    // page re-reads it whenever it mounts or the window regains focus,
    // instead of every writer being taught to invalidate it. Behind, the copy
    // is kept a while (`ACTIVITY_KEPT_MS`).
    staleTime: (options.inFront ?? true) ? 0 : ACTIVITY_KEPT_MS,
    enabled: !!chapterId && (options.enabled ?? true),
  });
}

/**
 * Activity's count for a badge (web's sidebar row, #5946; the phone's
 * Activity tab, #4610), from a kept copy of the page's read rather than a
 * read of its own: `needs_you_count` sums every section, so a count-only read
 * would cost the server nearly what the page does (#6061).
 *
 * A window focus (or, on the phone, a change of tab) reads the copy again
 * once it is older than {@link ACTIVITY_KEPT_MS}, or sooner when the member
 * has written anything since: every write the API accepts from this client
 * marks it stale without reading it, so the badge still drops at the next
 * focus after a task finished on the board or a vote in chat. That is watched
 * on the API client, not the query client's mutations, because chat's card
 * actions and slash commands (`@repo/chat-core`) post directly. Read receipts
 * don't count ({@link READ_RECEIPT_PATH}).
 */
export function useActivityCountChip(options: { enabled?: boolean } = {}) {
  const queryClient = useQueryClient();
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  useEffect(() => {
    if (!chapterId) return undefined;
    const marker: Parameters<typeof client.use>[0] = {
      onResponse({ request, response, schemaPath }) {
        if (request.method === "GET" || request.method === "HEAD") return;
        if (!response.ok || READ_RECEIPT_PATH.test(schemaPath)) return;
        markActivityStale(queryClient, chapterId);
      },
    };
    client.use(marker);
    return () => client.eject(marker);
  }, [chapterId, client, queryClient]);
  return activityCountChip(
    useActivity({ enabled: options.enabled, inFront: false }).data,
  );
}
