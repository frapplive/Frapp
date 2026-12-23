"use client";

import { useQuery } from "@tanstack/react-query";
import type { components } from "@repo/api-sdk";
import { isCardReadMiss } from "./card-read-miss";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";
import { rushKeys } from "./rush-keys";

/** A candidate as the rush routes return it. */
export type RushCandidateView = components["schemas"]["RushCandidateViewDto"];

/**
 * One candidate, for a chat rush card's live badge. The route needs
 * `members:view` and `rush:view`; a caller passes `undefined` when the viewer
 * lacks either (`canReadCardRushCandidate`), and the hook asks nothing.
 *
 * A 404, or a 403 a retry won't change, resolves to `null` rather than
 * throwing, as `useServiceEntry` does (`isCardReadMiss`): a candidate since
 * deleted, or a permission since lost, then clears the badge instead of
 * keeping the last read, and an expected miss is neither retried nor
 * reported. Any other failure still throws, including `ChapterGuard`'s
 * `chapter.context.mismatch`, which clears once the token catches up with a
 * chapter switch, so it keeps its retry.
 */
export function useRushCandidate(id: string | undefined) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    queryKey: rushKeys.detail(chapterId, id ?? ""),
    queryFn: async ({ signal }): Promise<RushCandidateView | null> => {
      const { data, error } = await client.GET("/v1/rush/candidates/{id}", {
        signal,
        params: { path: { id: id as string } },
      });
      if (error) {
        if (isCardReadMiss(error)) return null;
        throw error;
      }
      return data;
    },
    enabled: !!chapterId && !!id,
    staleTime: 15_000,
  });
}
