"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { components } from "@repo/api-sdk";
import { useFrappClient } from "./use-frapp-client";

/**
 * The viewer's new Frapp preview switch (cutover Stage 0, #6443;
 * `spec/ui/cutover.md`), for both apps. `allowed` is false for every account
 * not on the staging allowlist, and then no switch is drawn anywhere.
 */
export type NewFrappPreview = components["schemas"]["NewFrappPreviewDto"];

/**
 * What each app says when the switch's write fails, the same words on web and
 * the phone: turning it on, and going back.
 */
export const NEW_FRAPP_OPEN_FAILED =
  "Couldn't open the new Frapp. Check your connection and try again.";
export const NEW_FRAPP_LEAVE_FAILED =
  "Couldn't switch back. Check your connection and try again.";

/** Under the viewer's `["user", "me"]`, which profile edits match exactly. */
export const newFrappPreviewQueryKey = () =>
  ["user", "me", "new-frapp"] as const;

/**
 * The switch, read once a session: it changes only when the viewer flips it,
 * and that write updates the cache.
 */
export function useNewFrappPreview(options?: { enabled?: boolean }) {
  const client = useFrappClient();
  return useQuery({
    queryKey: newFrappPreviewQueryKey(),
    queryFn: async ({ signal }): Promise<NewFrappPreview> => {
      const { data, error } = await client.GET("/v1/users/me/new-frapp", {
        signal,
      });
      if (error) throw error;
      return data;
    },
    staleTime: Infinity,
    enabled: options?.enabled ?? true,
  });
}

/**
 * Turns the viewer's new Frapp preview on or off. Only an allowlisted account
 * can turn it on.
 *
 * A write that fails reads the switch again: the cached answer may be what was
 * wrong (an account taken off the allowlist mid-session still holds
 * `{ allowed: true, on: true }`), and each app's gate acts on the read.
 */
export function useSetNewFrappPreview() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: ["user", "set-new-frapp"],
    mutationFn: async (on: boolean): Promise<NewFrappPreview> => {
      const { data, error } = await client.PUT("/v1/users/me/new-frapp", {
        body: { on },
      });
      if (error !== undefined || data === undefined) throw error;
      return data;
    },
    onSuccess: (data) => {
      queryClient.setQueryData(newFrappPreviewQueryKey(), data);
    },
    onError: () => {
      void queryClient.invalidateQueries({
        queryKey: newFrappPreviewQueryKey(),
      });
    },
  });
}
