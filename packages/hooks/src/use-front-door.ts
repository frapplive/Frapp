"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useFrappClient } from "./use-frapp-client";
import { useCurrentUser } from "./use-user";

/**
 * The front door opens once per person (#6560, Cutover 4.2): the beat when a
 * new member walks into the house after joining. The server keeps it on the
 * account (`front_door_seen_at` on `GET /v1/users/me`), so it holds across
 * devices and across chapters.
 */

/**
 * When the viewer first walked through the front door, or null: not yet, or
 * not known. Narrowed at runtime: `/v1/users/me` carries no response schema
 * (`useViewerUserId` says why).
 */
export function frontDoorSeenAtOf(user: unknown): string | null {
  if (!user || typeof user !== "object" || !("front_door_seen_at" in user)) {
    return null;
  }
  const raw = (user as { front_door_seen_at?: unknown }).front_door_seen_at;
  return typeof raw === "string" && raw.length > 0 ? raw : null;
}

/**
 * Whether the front door should open: `undefined` only while the account is
 * still loading (draw nothing yet), then `true` until the viewer has walked
 * through it once on any device. A failed read is `false`: the door is
 * skipped and the flow goes on, rather than waiting on a read that won't
 * come. It's a welcome beat, never a gate.
 */
export function useFrontDoorPending(options?: {
  enabled?: boolean;
}): boolean | undefined {
  const query = useCurrentUser(options);
  if (query.data !== undefined) return frontDoorSeenAtOf(query.data) === null;
  if (query.isError) return false;
  return undefined;
}

/**
 * Record the walk through the front door (`PATCH
 * /v1/members/me/onboarding/front-door`): set once, idempotent. It never
 * finishes onboarding; only leaving the last step does.
 */
export function useMarkFrontDoorSeen() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: ["user", "me", "front-door"],
    mutationFn: async () => {
      const { data, error } = await client.PATCH(
        "/v1/members/me/onboarding/front-door",
      );
      if (error) throw error;
      return data;
    },
    onSuccess: (data) => {
      // The account now says so, without a refetch.
      queryClient.setQueryData(["user", "me"], (user: unknown) =>
        user && typeof user === "object"
          ? { ...user, front_door_seen_at: data.front_door_seen_at }
          : user,
      );
    },
  });
}
