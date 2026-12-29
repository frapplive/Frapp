"use client";

import { useQuery } from "@tanstack/react-query";
import type { components } from "@repo/api-sdk";
import { useServesChapterFeatures } from "./tenant-kind";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";

/** The chapter's house, as `GET /v1/house` serves it (#6559). */
export type House = components["schemas"]["HouseDto"];

/**
 * The house of rooms' one read: the chapter's classes oldest first, its active
 * members (alumni have moved out), and how many personal invites still wait.
 * Needs `members:view`, like the Directory. A council has no house, so it never
 * asks.
 */
export function useHouse(options?: { enabled?: boolean }) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  const servesChapter = useServesChapterFeatures();
  return useQuery({
    queryKey: ["house", chapterId],
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/house", { signal });
      if (error) throw error;
      return data;
    },
    staleTime: 60_000,
    enabled: (options?.enabled ?? true) && !!chapterId && servesChapter,
  });
}
