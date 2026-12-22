"use client";

import { useQuery } from "@tanstack/react-query";
import type { components } from "@repo/api-sdk";
import { useFrappClient } from "./use-frapp-client";

export type ReleaseRing = components["schemas"]["ReleaseRingDto"]["ring"];

/**
 * Which build of the apps the signed-in person gets
 * (`spec/behavior/release-rings.md`). Under the `["user", "me"]` key, so it
 * goes with the account when another one signs in.
 */
export function useMyReleaseRing(options?: { enabled?: boolean }) {
  const client = useFrappClient();
  return useQuery({
    queryKey: ["user", "me", "release-ring"] as const,
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/users/me/release-ring", {
        signal,
      });
      if (error) throw error;
      return data.ring;
    },
    staleTime: 300_000,
    enabled: options?.enabled ?? true,
  });
}
