"use client";

import { queryOptions, useQuery } from "@tanstack/react-query";
import type { components } from "@repo/api-sdk";
import { fraternalOrderComparator } from "./fraternal-order";
import type { HouseInput, HouseViewer } from "@repo/validation/house-layout";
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
 * The read, as the house's layout takes it (`layoutHouse`). The viewer's room
 * is their own membership; `seenAt` is when they last looked at the house on
 * this device, so the members who joined since are ringed.
 */
export function houseInputFrom(
  house: House,
  options: { seenAt?: string | null; viewer?: HouseViewer } = {},
): HouseInput {
  return {
    classes: house.classes,
    // Each floor in the Directory's order: the classes oldest first, then
    // each member's place, then A to Z by last name.
    residents: [...house.members]
      .sort(fraternalOrderComparator(house.classes))
      .map((member) => ({
        id: member.id,
        userId: member.user_id,
        name: member.display_name,
        photo: member.avatar_url,
        classId: member.pledge_class_id,
        joinedAt: member.joined_at,
      })),
    invitedPending: house.invited_pending,
    viewer:
      options.viewer !== undefined
        ? options.viewer
        : house.viewer_member_id
          ? { memberId: house.viewer_member_id }
          : null,
    seenAt: options.seenAt ?? null,
  };
}
