"use client";

import { useQuery } from "@tanstack/react-query";
import type { components } from "@repo/api-sdk";
import { eventOnAt } from "@repo/validation";
import { activityKeys } from "./use-activity";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";

/** One row of `GET /v1/activity/now`: the shape of Activity's `coming_up`. */
export type EventNow = components["schemas"]["ActivityEventDto"];

/**
 * The key for `GET /v1/activity/now`, under Activity's chapter key so a
 * chapter switch or sign-out clears it with the rest. A check-in re-reads it
 * (`useCheckIn`); otherwise it is polled.
 */
export const eventsNowKey = (chapterId: string) =>
  [...activityKeys.chapter(chapterId), "now"] as const;

/**
 * A meeting doesn't wait for a reload: an event added or moved while a
 * screen is up shows within this. One already read comes and goes with the
 * clock ({@link eventsOnNow}).
 */
const EVENTS_NOW_POLL_MS = 60_000;

/**
 * The events on right now for the member (`spec/behavior/activity.md` § Now,
 * #5777), for Now over the channel list (`useNowOrNext`). Its own small
 * read, so a list open all day doesn't read the whole of Activity.
 */
export function useEventsNow(options: { enabled?: boolean } = {}) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    queryKey: eventsNowKey(chapterId!),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/activity/now", {
        signal,
      });
      if (error) throw error;
      return data.events;
    },
    refetchInterval: EVENTS_NOW_POLL_MS,
    // Every place that shows Now shares one copy: opening a second (the
    // channel popover in a narrow window) reads nothing more.
    staleTime: EVENTS_NOW_POLL_MS,
    enabled: !!chapterId && (options.enabled ?? true),
  });
}

/**
 * The rows under way at `now`: started, and not yet over. The server also
 * sends an event whose check-in has opened before its start; that one is
 * still Up next until it starts, since members don't check themselves in
 * (Paul, 2026-11-30 and 2026-12-21).
 */
export function eventsOnNow(
  rows: readonly EventNow[] | undefined,
  now: number,
): EventNow[] {
  return (rows ?? []).filter((row) =>
    eventOnAt(row.start_time, row.end_time, 0, now),
  );
}
