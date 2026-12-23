"use client";

import {
  useQuery,
  useMutation,
  useQueryClient,
  queryOptions,
} from "@tanstack/react-query";
import type { BillingInterval } from "@repo/validation";
import { useFrappClient, type FrappClient } from "./use-frapp-client";
import { useActiveChapterId } from "./use-frapp-client";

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
      flow?: "update_card" | "go_yearly" | "cancel";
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
