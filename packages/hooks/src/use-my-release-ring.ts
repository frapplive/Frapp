"use client";

import { queryOptions, useQuery } from "@tanstack/react-query";
import type { components } from "@repo/api-sdk";
import { useFrappClient, type FrappClient } from "./use-frapp-client";

export type ReleaseRing = components["schemas"]["ReleaseRingDto"]["ring"];

/**
 * Which build of the apps the signed-in person gets
 * (`spec/behavior/release-rings.md`). Under the `["user", "me"]` key, so it
 * goes with the account when another one signs in.
 */
export function myReleaseRingQuery(client: FrappClient) {
  return queryOptions({
    queryKey: ["user", "me", "release-ring"] as const,
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/users/me/release-ring", {
        signal,
      });
      if (error) throw error;
      return data.ring;
    },
    staleTime: 300_000,
  });
}

export function useMyReleaseRing(options?: { enabled?: boolean }) {
  return useQuery({
    ...myReleaseRingQuery(useFrappClient()),
    enabled: options?.enabled ?? true,
  });
}
