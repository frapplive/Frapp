"use client";

import { useQuery } from "@tanstack/react-query";
import { localWeekStart } from "./activity-standing";
import { createChapterQueryKeys } from "./chapter-query-keys";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";

/** Chapter-scoped keys; the read is `activityKeys.chapter(chapterId)`. */
export const activityKeys = createChapterQueryKeys("activity");

/**
 * How long a background reader keeps its copy of `GET /v1/activity` before a
 * window focus reads it again (#6061 step 2). Two minutes avoids re-reading
 * the whole payload on every focus when the surface is not in front.
 */
const ACTIVITY_KEPT_MS = 2 * 60_000;

/**
 * The `GET /v1/activity` read (`spec/behavior/activity.md`): what waits on
 * the member and what they made.
 *
 * Invalidate `activityKeys.chapter(chapterId)` after acting on a row (a vote,
 * a task transition, an approval) so the row leaves the list.
 *
 * `inFront` (default true) is for a surface the member is looking at. A
 * background caller passes false so a window focus reads only a copy older
 * than {@link ACTIVITY_KEPT_MS}.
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
