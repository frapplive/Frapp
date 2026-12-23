"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { components } from "@repo/api-sdk";
import {
  COUNCIL_NOTICE_WORDS as WORDS,
  councilNotice,
  type CouncilReviewDecision,
} from "@repo/validation";
import type { CouncilProfile } from "./use-councils";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";

/**
 * The Frapp team's check of a council (#8756; `school-layer.md` § 5.3 "Who
 * checks a council"): the notice the council's own pages carry, its answer
 * when the team asks for more, and the team's page (`/council-review`).
 */

/** What the Frapp team checks a council by. */
export type CouncilReview = components["schemas"]["CouncilReviewDto"];

export interface CouncilNoticeView {
  kind: "pending" | "asked" | "approved";
  title: string;
  line: string | null;
  /** Whether this member can send the team what it asked for. */
  answers: boolean;
}

/**
 * The notice over a council's pages, on web and the phone. Only an officer
 * (`council:chapters_manage`) is told the team asked for more, since only
 * they can answer; to anyone else the council is still pending.
 */
export function councilNoticeView(
  council: Pick<CouncilProfile, "review"> | null | undefined,
  canManage: boolean,
  now: number = Date.now(),
): CouncilNoticeView | null {
  const review = council?.review;
  const kind = councilNotice(review, now);
  if (!kind) return null;
  if (kind === "approved") {
    return { kind, title: WORDS.approved, line: null, answers: false };
  }
  if (kind === "asked" && canManage) {
    return { kind, title: WORDS.asked, line: WORDS.askedLine, answers: true };
  }
  const email = kind === "pending" ? review?.notify_email : null;
  return {
    kind: "pending",
    title: WORDS.pending,
    line: email ? WORDS.willEmail(email) : null,
    answers: false,
  };
}

/** The council sends its page or its advisor's email. */
export function useAnswerCouncilReview() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const councilId = useActiveChapterId();
  return useMutation({
    mutationKey: ["council", "review", "answer"],
    mutationFn: async (proof: string) => {
      const { error } = await client.POST("/v1/council/review", {
        body: { proof },
      });
      if (error) throw error;
    },
    // Someone else may have answered first, so a refusal re-reads it too.
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: ["council", councilId] }),
  });
}

const reviewKey = (token: string | null) => ["council-review", token] as const;

/**
 * The council a Review email's link opens. A 404 means a newer email
 * replaced the link, so it isn't retried. The token rides the body.
 */
export function useCouncilReview(
  token: string | null,
  options: { enabled: boolean },
) {
  const client = useFrappClient();
  return useQuery({
    queryKey: reviewKey(token),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.POST("/v1/council-reviews/open", {
        body: { token: token as string },
        signal,
      });
      if (error) throw error;
      return data as CouncilReview;
    },
    enabled: options.enabled && !!token,
    retry: false,
  });
}

/** Approve, or Ask for more. */
export function useDecideCouncilReview(token: string) {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: ["council-review", "decide"],
    mutationFn: async (decision: CouncilReviewDecision) => {
      const { data, error } = await client.POST("/v1/council-reviews/decide", {
        body: { token, decision },
      });
      if (error) throw error;
      return data as CouncilReview;
    },
    onSuccess: (review) => queryClient.setQueryData(reviewKey(token), review),
    // Someone answered first: show their answer.
    onError: () =>
      queryClient.invalidateQueries({ queryKey: reviewKey(token) }),
  });
}
