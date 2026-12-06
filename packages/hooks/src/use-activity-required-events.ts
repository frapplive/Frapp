"use client";

import { useQuery } from "@tanstack/react-query";
import { throwUnlessOk } from "@repo/api-sdk";
import type { components } from "@repo/api-sdk";
import { createChapterQueryKeys } from "./chapter-query-keys";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";

/**
 * The viewer's required events this semester
 * (`GET /v1/activity/required-events`, `spec/behavior/activity.md`
 * § Required events), oldest first, each with their own mark: what the
 * Calendar's Required filter shows in the new tree (3A3, #7002). The same
 * rule as the standing's `required_events` count, so the two agree. What
 * `status` means is the spec's, not a screen's guess: a Here, Late or Excused
 * reads as soon as it is written, before the event too (an excuse approved
 * days ahead), and `null` means not held against them yet, which a closed
 * event with a pending excuse (`excuse_pending`) still is.
 */

export type RequiredEvent = components["schemas"]["RequiredEventDto"];

/** Chapter-scoped keys; the read is `.chapter(chapterId)`. */
export const requiredEventsKeys = createChapterQueryKeys(
  "activity-required-events",
);

/** Never fresh: a check-in, a mark or an excuse elsewhere changes it. */
export function useRequiredEvents(options: { enabled?: boolean } = {}) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    queryKey: requiredEventsKeys.chapter(chapterId!),
    queryFn: async ({ signal }): Promise<RequiredEvent[]> => {
      const result = await client.GET("/v1/activity/required-events", {
        signal,
      });
      throwUnlessOk(result);
      return (result.data ?? []) as RequiredEvent[];
    },
    staleTime: 0,
    enabled: !!chapterId && (options.enabled ?? true),
  });
}
