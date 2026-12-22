"use client";

import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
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

const memberRingKey = (memberId: string) =>
  ["members", "release-ring", memberId] as const;

/**
 * One member's ring, for an officer whose profile read says
 * `viewer_can_edit_profile`: the API refuses anyone else.
 */
export function useMemberReleaseRing(
  memberId: string,
  options: { enabled: boolean },
) {
  const client = useFrappClient();
  return useQuery({
    queryKey: memberRingKey(memberId),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET(
        "/v1/members/{id}/release-ring",
        { params: { path: { id: memberId } }, signal },
      );
      if (error) throw error;
      return data.ring;
    },
    enabled: options.enabled,
  });
}

/** Put a member on beta or stable. Their apps move the next time they open. */
export function useSetMemberReleaseRing() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: ["members", "set-release-ring"],
    mutationFn: async ({ id, ring }: { id: string; ring: ReleaseRing }) => {
      const { data, error } = await client.PUT(
        "/v1/members/{id}/release-ring",
        { params: { path: { id } }, body: { ring } },
      );
      if (error) throw error;
      return data.ring;
    },
    onSuccess: (ring, { id }) =>
      queryClient.setQueryData(memberRingKey(id), ring),
  });
}

export function useMyReleaseRing(options?: { enabled?: boolean }) {
  return useQuery({
    ...myReleaseRingQuery(useFrappClient()),
    enabled: options?.enabled ?? true,
  });
}
