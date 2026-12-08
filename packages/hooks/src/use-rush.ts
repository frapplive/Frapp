"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { components } from "@repo/api-sdk";
import { isCardReadMiss } from "./card-read-miss";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";
import { rushPipelineKeys } from "./use-rush-pipeline";
import { rushKeys } from "./rush-keys";

export { rushKeys };

/** A candidate as the rush routes return it. Voter names are never on it. */
export type RushCandidateView = components["schemas"]["RushCandidateViewDto"];

/**
 * One candidate, for a chat rush card's live tally and bid. The route needs
 * `members:view` and `rush:view`; a caller passes `undefined` when the viewer
 * lacks either (`canReadCardRushCandidate`), and the hook asks nothing. Its
 * `vote_count` is absent for a viewer without `rush:view_results` (#4084).
 *
 * A 404, or a 403 a retry won't change, resolves to `null` rather than
 * throwing, as `useServiceEntry` does (`isCardReadMiss`): a candidate since
 * deleted, or a permission since lost, then clears the tally instead of
 * keeping the last read, and an expected miss is neither retried nor
 * reported. Any other failure still throws, including `ChapterGuard`'s
 * `chapter.context.mismatch`, which clears once the token catches up with a
 * chapter switch and keeps its error line.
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

/**
 * Vote for a candidate (`rush:vote`). Idempotent on the server (a repeat
 * answers 201 with the same view), and there is no unvote. The returned view replaces the
 * card's live read.
 */
export function useVoteRushCandidate() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return useMutation({
    mutationKey: ["rush", "vote-rush-candidate"],
    mutationFn: async (id: string) => {
      const { data, error } = await client.POST(
        "/v1/rush/candidates/{id}/vote",
        { params: { path: { id } } },
      );
      if (error) throw error;
      return data;
    },
    onSuccess: (view) => {
      queryClient.setQueryData(rushKeys.detail(chapterId, view.id), view);
      // The pipeline shows the same vote (#5924).
      void queryClient.invalidateQueries({
        queryKey: rushPipelineKeys.pipeline(chapterId),
      });
    },
  });
}

/**
 * Extend a bid to a candidate (`rush:bid`). Taken only with no bid out or an
 * expired one; any other state is a 409 that says why (#5973). The returned
 * view replaces the card's live read.
 */
export function useBidRushCandidate() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return useMutation({
    mutationKey: ["rush", "bid-rush-candidate"],
    mutationFn: async (id: string) => {
      const { data, error } = await client.POST(
        "/v1/rush/candidates/{id}/bid",
        {
          params: { path: { id } },
        },
      );
      if (error) throw error;
      return data;
    },
    onSuccess: (view) => {
      queryClient.setQueryData(rushKeys.detail(chapterId, view.id), view);
    },
    // Refreshed after a refusal too: a 409 means someone else moved the bid,
    // so the card and the pipeline (#5924) both read stale.
    onSettled: (_view, error, id) => {
      if (error) {
        void queryClient.invalidateQueries({
          queryKey: rushKeys.detail(chapterId, id),
        });
      }
      void queryClient.invalidateQueries({
        queryKey: rushPipelineKeys.pipeline(chapterId),
      });
    },
  });
}
