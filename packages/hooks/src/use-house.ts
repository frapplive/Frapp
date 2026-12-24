"use client";

import { queryOptions, useQuery } from "@tanstack/react-query";
import type { components } from "@repo/api-sdk";
import type { HouseCounts } from "@repo/validation/house";
import {
  useActiveChapterId,
  useFrappClient,
  type FrappClient,
} from "./use-frapp-client";

/** The chapter's house, as `GET /v1/house` serves it (#6559). */
export type House = components["schemas"]["HouseDto"];

/**
 * The house's cache key. The house's change ping (`house:<chapter>`, #6562)
 * invalidates it, so a screen that listens re-reads the house when a member
 * moves in.
 */
export const houseKey = (chapterId: string | null | undefined) =>
  ["house", chapterId] as const;

/** How many members joined after `since`, the viewer aside. */
function newFacesSince(
  members: readonly { id: string; joined_at?: string | null }[],
  since: string | null,
  viewerMemberId: string | null | undefined,
): number {
  const from = Date.parse(since ?? "");
  if (!Number.isFinite(from)) return 0;
  return members.filter((member) => {
    if (member.id === viewerMemberId) return false;
    const joined = Date.parse(member.joined_at ?? "");
    return Number.isFinite(joined) && joined > from;
  }).length;
}

/** The read useHouse makes, for a screen that loads it ahead. */
export function houseQuery(client: FrappClient, chapterId: string | null) {
  return queryOptions({
    queryKey: houseKey(chapterId),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/house", { signal });
      if (error) throw error;
      return data;
    },
    staleTime: 60_000,
  });
}

/**
 * The house of rooms' one read: the chapter's classes oldest first, its active
 * members (alumni have moved out), and how many personal invites still wait.
 * Needs `members:view`, like the Directory.
 */
export function useHouse(options?: { enabled?: boolean }) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    ...houseQuery(client, chapterId),
    enabled: (options?.enabled ?? true) && !!chapterId,
  });
}

/**
 * The read, as the house is lit from it (`drawHouse`): the members home, the
 * invites still out, and your own window. `seenAt` is when you last looked at
 * the house, so the members who joined since are ringed.
 */
export function houseCountsFrom(
  house: House,
  { seenAt = null }: { seenAt?: string | null } = {},
): HouseCounts {
  return {
    home: house.members.length,
    total: house.members.length + house.invited_pending,
    yours: house.viewer_member_id ? "home" : null,
    arrived: newFacesSince(house.members, seenAt, house.viewer_member_id),
  };
}
