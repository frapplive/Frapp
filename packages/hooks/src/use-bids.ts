"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { components } from "@repo/api-sdk";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";
import { markLegalAcceptanceRecorded } from "./legal-acceptance";
import type { HouseCounts } from "@repo/validation/house";
import { houseCountsFrom, useHouse } from "./use-house";

/**
 * A yes to a bid, in the house (Cutover 4.3, #6561;
 * `spec/behavior/ifc-recruitment.md` § Bids): the prospect's bid page, their
 * answers, the open bids waiting for their verified address, the paper
 * bid's "That wasn't me", and the chair's bid night. Web's `/bid` and the
 * phone's bid screen read these; the words are `BID_WORDS` in
 * `@repo/validation`.
 *
 * Tokens ride in POST bodies, never a URL: the bid link carries the token in
 * its fragment (`/bid#<token>`), which no server sees.
 */

/** `POST /v1/bids/preview`: the bid page before sign-in. */
export type BidPreview = components["schemas"]["BidPreviewDto"];
/** One of `GET /v1/bids/mine`: an open bid with its id. */
export type MyBid = components["schemas"]["MyBidDto"];
/** `POST /v1/bids/accept`: `joined`, `wrong_account` or `closed`. */
export type BidAcceptResult = components["schemas"]["BidAcceptResultDto"];
/** `POST /v1/bids/decline`: `declined`, `wrong_account` or `closed`. */
export type BidDeclineResult = components["schemas"]["BidDeclineResultDto"];
/** `GET /v1/rush/bid-night`: counts only, never names. */
export type BidNight = components["schemas"]["BidNightDto"];
/** "That wasn't me" answered. */
export type RushBidDisownResult =
  components["schemas"]["RushBidDisownResultDto"];

export const bidKeys = {
  preview: (token: string | null) => ["bids", "preview", token] as const,
  mine: () => ["bids", "mine"] as const,
  night: (chapterId: string | null) =>
    ["rush", chapterId, "bid-night"] as const,
};

/** How often bid night re-reads its counts while it is on the screen. */
export const BID_NIGHT_REFRESH_MS = 10_000;

/**
 * The bid page's read, with no account. A 404 means the link opens no bid
 * (one answer for any token); it isn't retried.
 */
export function useBidPreview(token: string | null) {
  const client = useFrappClient();
  return useQuery({
    queryKey: bidKeys.preview(token),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.POST("/v1/bids/preview", {
        body: { token: token as string },
        signal,
      });
      if (error) throw error;
      return data;
    },
    enabled: !!token,
    retry: false,
    staleTime: 30_000,
  });
}

/**
 * The open bids for the caller's verified address (the link with no
 * token). `userId` is the signed-in account, null while signed out, when
 * nothing is asked.
 */
export function useMyBids(userId?: string | null) {
  const client = useFrappClient();
  return useQuery({
    queryKey: bidKeys.mine(),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/bids/mine", { signal });
      if (error) throw error;
      return data;
    },
    enabled: userId !== null,
    retry: false,
  });
}

/**
 * The house an already-accepted bid's page draws (#6561). The bid's own read
 * sends no house once it is accepted (a link anyone may hold says nothing of
 * who is inside), so a member signed into that chapter reads their own
 * (`GET /v1/house`); anyone else gets null, and the page draws
 * the house dark.
 */
export function useAcceptedBidHouse(
  bid: { status: string; chapter: { id: string } } | null,
  signedIn: boolean,
): HouseCounts | null {
  const chapterId = useActiveChapterId();
  const here =
    !!bid &&
    signedIn &&
    bid.status === "accepted" &&
    chapterId === bid.chapter.id;
  const house = useHouse({ enabled: here });
  return here && house.data ? houseCountsFrom(house.data) : null;
}

export type AcceptBidInput =
  | { token: string; accept_terms?: boolean }
  | { bid_id: string; accept_terms?: boolean };

/**
 * The yes (signed in). Answers `joined` (a retry or a second tap too),
 * `wrong_account` (signed in as another address: nothing changed) or
 * `closed`. A 403 `legal.acceptance_required` means send it again with
 * `accept_terms: true`.
 */
export function useAcceptBid() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: ["bids", "accept"],
    mutationFn: async (body: AcceptBidInput) => {
      const { data, error } = await client.POST("/v1/bids/accept", { body });
      if (error) throw error;
      return data;
    },
    onSuccess: (result, body) => {
      if (result?.status !== "joined") return;
      if (body.accept_terms) markLegalAcceptanceRecorded(queryClient);
      void queryClient.invalidateQueries({ queryKey: ["chapters"] });
      void queryClient.invalidateQueries({ queryKey: ["pending-invites"] });
    },
    onSettled: (_result, _error, body) =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: bidKeys.mine() }),
        "token" in body
          ? queryClient.invalidateQueries({
              queryKey: bidKeys.preview(body.token),
            })
          : Promise.resolve(),
      ]),
  });
}

export type DeclineBidInput =
  | { token: string; note?: string | null }
  | { bid_id: string; note?: string | null };

/**
 * The no, with an optional note only the chair reads (up to
 * `RUSH_BID_DECLINE_NOTE_MAX`). With the link's token no account is needed;
 * with a `bid_id` from `useMyBids` the caller must be signed in.
 */
export function useDeclineBid() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: ["bids", "decline"],
    mutationFn: async (input: DeclineBidInput) => {
      const { data, error } =
        "token" in input
          ? await client.POST("/v1/bids/decline", {
              body: { token: input.token, note: input.note ?? null },
            })
          : await client.POST("/v1/bids/mine/decline", {
              body: { bid_id: input.bid_id, note: input.note ?? null },
            });
      if (error) throw error;
      return data;
    },
    onSettled: (_result, _error, input) =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: bidKeys.mine() }),
        "token" in input
          ? queryClient.invalidateQueries({
              queryKey: bidKeys.preview(input.token),
            })
          : Promise.resolve(),
      ]),
  });
}

/**
 * "That wasn't me" from a paper bid's confirm link: the recorded acceptance
 * is cleared, the bid stays open, and the chair sees the flag.
 */
export function useDisownBidConfirmation() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: ["rush", "bid-confirmation", "disown"],
    mutationFn: async (token: string) => {
      const { data, error } = await client.POST(
        "/v1/rush/bid-confirmations/disown",
        { body: { token } },
      );
      if (error) throw error;
      return data;
    },
    onSuccess: (_result, token) => {
      queryClient.removeQueries({
        queryKey: ["rush", "bid-confirmation", token],
      });
    },
  });
}

/**
 * Bid night for the chair (`rush:manage`): the class's yeses, bids out and
 * expired, and the link to project, re-read every few seconds while shown.
 * A 403 means the chapter has the screen off.
 */
export function useBidNight(enabled = true) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    queryKey: bidKeys.night(chapterId),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/rush/bid-night", {
        signal,
      });
      if (error) throw error;
      return data;
    },
    enabled: enabled && !!chapterId,
    refetchInterval: BID_NIGHT_REFRESH_MS,
    retry: false,
  });
}
