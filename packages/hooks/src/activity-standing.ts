"use client";

import { queryOptions, useQuery } from "@tanstack/react-query";
import type { components } from "@repo/api-sdk";
import { localWeekStart } from "@repo/validation";
import { createChapterQueryKeys } from "./chapter-query-keys";
import { tieSpoken, tieWords } from "./standings";
import { useServesChapterFeatures } from "./tenant-kind";
import {
  useActiveChapterId,
  useFrappClient,
  type FrappClient,
} from "./use-frapp-client";
import { KEPT_WHILE_OPEN } from "./warm-reads";

export type ActivityStanding = components["schemas"]["ActivityStandingDto"];

/** Chapter-scoped keys; the read is `activityStandingKeys.chapter(chapterId)`. */
export const activityStandingKeys = createChapterQueryKeys("activity-standing");

// The week rule lives in @repo/validation so the Meetings lists share it.
export { localWeekStart };

/**
 * How the member is doing this semester (`GET /v1/activity/standing`,
 * `spec/behavior/activity.md` § Standing), for This semester on You and
 * web's profile (on Activity until #5779).
 *
 * Never fresh, as `useActivity` in front isn't: points, attendance and hours change on
 * other screens, none of which knows about this read, so it is read again
 * whenever the page mounts or the window regains focus. A council has none, so
 * it never asks.
 */
export function useActivityStanding(options: { enabled?: boolean } = {}) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  const servesChapter = useServesChapterFeatures();
  return useQuery({
    ...activityStandingQuery(client, chapterId),
    enabled: !!chapterId && servesChapter && (options.enabled ?? true),
  });
}

/** The read useActivityStanding makes, for a screen that loads it ahead. */
export function activityStandingQuery(
  client: FrappClient,
  chapterId: string | null,
) {
  return queryOptions({
    queryKey: activityStandingKeys.chapter(chapterId ?? ""),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/activity/standing", {
        signal,
      });
      if (error) throw error;
      return data;
    },
    staleTime: 0,
    gcTime: KEPT_WHILE_OPEN,
  });
}

/**
 * The member's place on the semester board, in the words every surface uses
 * (#5579): You's and the profile's points gauge, web's Points panel and the
 * phone's Points screen. One rule, so the same data never reads as two places.
 *
 * Equal totals share a place (1, 1, 3), as the API ranks, and a tie is said
 * once beside the place: "#3 of 23 · 11 tied", never eleven "#3"s. `null`
 * when there is nothing to place: off the board, or at 0 or below, where
 * "#24 of 24" says nothing a member can act on (Directory leaves those rows
 * unnumbered for the same reason).
 */
export type StandingPlace = {
  /** "#3". */
  place: string;
  /** "of 23". */
  of: string;
  /** "11 tied", or `null` when the member holds the place alone. */
  tied: string | null;
  /** The whole line: "#3 of 23", "#3 of 23 · 11 tied". */
  text: string;
  /** For a screen reader: "ranked 3 of 23, tied with 10 others". */
  spoken: string;
};

export function standingPlace(points: {
  total: number;
  rank: number | null;
  ranked: number;
  /** Absent from an API older than #5579: read as holding the place alone. */
  tied?: number;
}): StandingPlace | null {
  const { total, rank, ranked } = points;
  if (rank === null || total <= 0) return null;
  const sharing = points.tied ?? 1;
  const tied = tieWords(sharing);
  const tie = tieSpoken(sharing);
  const place = `#${rank}`;
  const of = `of ${ranked}`;
  return {
    place,
    of,
    tied,
    text: tied ? `${place} ${of} · ${tied}` : `${place} ${of}`,
    spoken: `ranked ${rank} of ${ranked}${tie ? `, ${tie}` : ""}`,
  };
}
