"use client";

import {
  useQuery,
  useMutation,
  useQueryClient,
  queryOptions,
} from "@tanstack/react-query";
import type {
  BillingInterval,
  BillingPortalFlow,
  PlanCancelReason,
  PlanOffer,
} from "@repo/validation";
import { useFrappClient, type FrappClient } from "./use-frapp-client";
import { useActiveChapterId } from "./use-frapp-client";
import { currentChapterQueryKey } from "./use-chapters";
import { needsYouKeys } from "./needs-you";

/** The read useBillingStatus makes, for a screen that loads it ahead (#7605). */
export function billingStatusQuery(
  client: FrappClient,
  chapterId: string | null,
) {
  return queryOptions({
    queryKey: ["billing", "status", chapterId],
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/billing/status", {
        signal,
      });
      if (error) throw error;
      return data;
    },
    staleTime: 300_000,
  });
}

export function useBillingStatus() {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    ...billingStatusQuery(client, chapterId),
  });
}

export function useCreateCheckout() {
  const client = useFrappClient();
  return useMutation({
    mutationKey: ["billing", "create-checkout"],
    mutationFn: async (body: {
      customer_email: string;
      success_url: string;
      cancel_url: string;
      interval: BillingInterval;
    }) => {
      const { data, error } = await client.POST("/v1/billing/checkout", {
        body,
      });
      if (error) throw error;
      return data;
    },
  });
}

export function useCreatePortal() {
  const client = useFrappClient();
  return useMutation({
    mutationKey: ["billing", "create-portal"],
    mutationFn: async (body: {
      return_url: string;
      customer_email?: string;
      flow?: BillingPortalFlow;
    }) => {
      const { data, error } = await client.POST("/v1/billing/portal", {
        body,
      });
      if (error) throw error;
      return data;
    },
  });
}

/** Monthly or yearly, before the first charge; answers with the new status. */
export function useSetBillingInterval() {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: ["billing", "set-interval"],
    mutationFn: async (interval: BillingInterval) => {
      const { data, error } = await client.PATCH("/v1/billing/interval", {
        body: { interval },
      });
      if (error) throw error;
      return data;
    },
    onSuccess: (status) => {
      queryClient.setQueryData(
        billingStatusQuery(client, chapterId).queryKey,
        status,
      );
    },
  });
}

/** Canceling the plan, the offer made instead, and the summer off (#8877). */
export type PlanChange =
  | { change: "cancel"; reason?: PlanCancelReason; comment?: string }
  | { change: "keep" }
  | {
      change: "take_offer";
      offer: PlanOffer;
      while_canceling?: boolean;
      reason?: PlanCancelReason;
      comment?: string;
    }
  /** `pay_today` agrees to the charge coming back in the summer makes. */
  | { change: "end_summer_off"; pay_today?: boolean };

function sendPlanChange(client: FrappClient, plan: PlanChange) {
  switch (plan.change) {
    case "cancel":
      return client.POST("/v1/billing/cancel", {
        body: { reason: plan.reason, comment: plan.comment },
      });
    case "keep":
      return client.POST("/v1/billing/keep");
    case "take_offer":
      return client.POST("/v1/billing/offer", {
        body: {
          offer: plan.offer,
          while_canceling: plan.while_canceling,
          reason: plan.reason,
          comment: plan.comment,
        },
      });
    case "end_summer_off":
      return client.POST("/v1/billing/summer-off/end", {
        body: { pay_today: plan.pay_today },
      });
  }
}

/** Changes the plan; answers with the new status. */
export function useChangePlan() {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: ["billing", "change-plan"],
    mutationFn: async (plan: PlanChange) => {
      const { data, error } = await sendPlanChange(client, plan);
      if (error) throw error;
      return data;
    },
    onSuccess: async (status) => {
      // The chapter's own record says whether it is chat only, so it is read
      // first and the page never pairs a new plan with the old answer.
      await queryClient.invalidateQueries({
        queryKey: currentChapterQueryKey(chapterId),
      });
      // A plan about to end has a row there.
      if (chapterId) {
        void queryClient.invalidateQueries({
          queryKey: needsYouKeys.chapter(chapterId),
        });
      }
      queryClient.setQueryData(
        billingStatusQuery(client, chapterId).queryKey,
        status,
      );
    },
  });
}
