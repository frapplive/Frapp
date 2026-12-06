"use client";

import { useQuery } from "@tanstack/react-query";
import { throwUnlessOk } from "@repo/api-sdk";
import type { components } from "@repo/api-sdk";
import { localWeekStart } from "@repo/validation";
import { createChapterQueryKeys } from "./chapter-query-keys";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";

/**
 * The tasks the viewer gave out (`GET /v1/activity/given`,
 * `spec/behavior/activity.md` § Given by you), for the Calendar's "Given by
 * you" chip in the new tree (3A3, #7002, and its Tasks view, 3A5): what waits
 * on their sign-off, what is still open, their postings nobody has claimed,
 * and how many were marked done this week. Empty for a viewer without
 * `tasks:manage`, so a screen can read it for anyone.
 */

export type ActivityGiven = components["schemas"]["ActivityGivenDto"];

/** Chapter-scoped keys; the read is `.detail(chapterId, weekStartIso)`. */
export const activityGivenKeys = createChapterQueryKeys("activity-given");

/**
 * `weekStart` is where the viewer's week begins in their own zone (Sunday
 * at midnight, `localWeekStart`), which "done this week" counts from; left
 * out, this week. Never fresh: a sign-off or a claim elsewhere changes it.
 */
export function useActivityGiven(
  options: { weekStart?: Date; enabled?: boolean } = {},
) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  const weekStart = (options.weekStart ?? localWeekStart()).toISOString();
  return useQuery({
    queryKey: activityGivenKeys.detail(chapterId!, weekStart),
    queryFn: async ({ signal }): Promise<ActivityGiven> => {
      const result = await client.GET("/v1/activity/given", {
        signal,
        params: { query: { week_start: weekStart } },
      });
      throwUnlessOk(result);
      return result.data as ActivityGiven;
    },
    staleTime: 0,
    enabled: !!chapterId && (options.enabled ?? true),
  });
}
