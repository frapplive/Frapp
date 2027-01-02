"use client";

import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import type { components } from "@repo/api-sdk";
import {
  useActiveChapterId,
  useFrappClient,
  type FrappClient,
} from "./use-frapp-client";
import { KEPT_WHILE_OPEN } from "./warm-reads";

/**
 * The recruitment bounty board's read and writes (#9507), for web's
 * Recruitment page and the phone's Recruitment screen. Every write refreshes
 * the one board read, so the notices, the viewer's own quests, what waits for
 * a check and the standings all catch up together.
 */

export type RushBountyBoard = components["schemas"]["RushBountyBoardDto"];
export type RushBountyNotice = components["schemas"]["RushBountyViewDto"];
export type RushBountyClaimRow = components["schemas"]["RushBountyClaimViewDto"];
export type RushBountyStanding = components["schemas"]["RushBountyStandingDto"];
export type PostRushBountyInput = components["schemas"]["PostRushBountyDto"];
export type ChangeRushBountyInput = components["schemas"]["ChangeRushBountyDto"];
export type TurnInRushBountyInput = components["schemas"]["TurnInRushBountyDto"];

export const rushBountyKeys = {
  board: (chapterId: string | null) => ["rush", chapterId, "bounties"] as const,
};

export function rushBountyBoardQuery(
  client: FrappClient,
  chapterId: string | null,
) {
  return queryOptions({
    queryKey: rushBountyKeys.board(chapterId),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/rush/bounties", {
        signal,
      });
      if (error) throw error;
      return data;
    },
    gcTime: KEPT_WHILE_OPEN,
  });
}

/** This season's board: the notices, the viewer's quests and the standings. */
export function useRushBountyBoard(options?: { enabled?: boolean }) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    ...rushBountyBoardQuery(client, chapterId),
    enabled: (options?.enabled ?? true) && !!chapterId,
  });
}

function useBoardRefresh() {
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return () =>
    queryClient.invalidateQueries({
      queryKey: rushBountyKeys.board(chapterId),
    });
}

/** Post a bounty (`rush:bounties`). The chapter's first opens its season. */
export function usePostRushBounty() {
  const client = useFrappClient();
  const refresh = useBoardRefresh();
  return useMutation({
    mutationKey: ["rush-bounty", "post"],
    mutationFn: async (body: PostRushBountyInput) => {
      const { data, error } = await client.POST("/v1/rush/bounties", { body });
      if (error) throw error;
      return data;
    },
    onSettled: refresh,
  });
}

/** Change a bounty's words, points or last day (`rush:bounties`). */
export function useChangeRushBounty() {
  const client = useFrappClient();
  const refresh = useBoardRefresh();
  return useMutation({
    mutationKey: ["rush-bounty", "change"],
    mutationFn: async ({
      id,
      body,
    }: {
      id: string;
      body: ChangeRushBountyInput;
    }) => {
      const { data, error } = await client.PATCH("/v1/rush/bounties/{id}", {
        params: { path: { id } },
        body,
      });
      if (error) throw error;
      return data;
    },
    onSettled: refresh,
  });
}

/** Take a bounty down (`rush:bounties`). */
export function useEndRushBounty() {
  const client = useFrappClient();
  const refresh = useBoardRefresh();
  return useMutation({
    mutationKey: ["rush-bounty", "end"],
    mutationFn: async (id: string) => {
      const { data, error } = await client.POST("/v1/rush/bounties/{id}/end", {
        params: { path: { id } },
      });
      if (error) throw error;
      return data;
    },
    onSettled: refresh,
  });
}

/** Take a place on a bounty that has places (`rush:add`). */
export function useTakeRushBounty() {
  const client = useFrappClient();
  const refresh = useBoardRefresh();
  return useMutation({
    mutationKey: ["rush-bounty", "take"],
    mutationFn: async (id: string) => {
      const { data, error } = await client.POST(
        "/v1/rush/bounties/{id}/take",
        { params: { path: { id } } },
      );
      if (error) throw error;
      return data;
    },
    onSettled: refresh,
  });
}

/** Turn a bounty in with proof (`rush:add`). */
export function useTurnInRushBounty() {
  const client = useFrappClient();
  const refresh = useBoardRefresh();
  return useMutation({
    mutationKey: ["rush-bounty", "turn-in"],
    mutationFn: async ({
      id,
      body,
    }: {
      id: string;
      body: TurnInRushBountyInput;
    }) => {
      const { data, error } = await client.POST(
        "/v1/rush/bounties/{id}/turn-in",
        { params: { path: { id } }, body },
      );
      if (error) throw error;
      return data;
    },
    onSettled: refresh,
  });
}

/** Give back the viewer's own claim before it is paid (`rush:add`). */
export function useGiveBackRushBounty() {
  const client = useFrappClient();
  const refresh = useBoardRefresh();
  return useMutation({
    mutationKey: ["rush-bounty", "give-back"],
    mutationFn: async (claimId: string) => {
      const { data, error } = await client.POST(
        "/v1/rush/bounties/claims/{claimId}/give-back",
        { params: { path: { claimId } } },
      );
      if (error) throw error;
      return data;
    },
    onSettled: refresh,
  });
}

/** Confirm a claim and pay its rush points (`rush:bounties`). */
export function useConfirmRushBounty() {
  const client = useFrappClient();
  const refresh = useBoardRefresh();
  return useMutation({
    mutationKey: ["rush-bounty", "confirm"],
    mutationFn: async (claimId: string) => {
      const { data, error } = await client.POST(
        "/v1/rush/bounties/claims/{claimId}/confirm",
        { params: { path: { claimId } } },
      );
      if (error) throw error;
      return data;
    },
    onSettled: refresh,
  });
}

/** Send a claim back with a reason (`rush:bounties`). */
export function useSendBackRushBounty() {
  const client = useFrappClient();
  const refresh = useBoardRefresh();
  return useMutation({
    mutationKey: ["rush-bounty", "send-back"],
    mutationFn: async ({
      claimId,
      reason,
    }: {
      claimId: string;
      reason: string;
    }) => {
      const { data, error } = await client.POST(
        "/v1/rush/bounties/claims/{claimId}/send-back",
        { params: { path: { claimId } }, body: { reason } },
      );
      if (error) throw error;
      return data;
    },
    onSettled: refresh,
  });
}
