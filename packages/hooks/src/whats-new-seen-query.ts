import { queryOptions } from "@tanstack/react-query";
import type { components } from "@repo/api-sdk";
import type { FrappClient } from "./use-frapp-client";

/**
 * The newest What's new entry any of the viewer's devices has shown (#4043),
 * for both apps' What's new hosts. A device that would open What's new by
 * itself asks this first (`accountHasSeenNewest` in `@repo/validation`): when
 * the account has seen the newest entry, it marks its own What's new entry
 * instead of opening the notes a second time.
 */
export type WhatsNewSeen = components["schemas"]["WhatsNewSeenDto"];

/** Under the viewer's `["user", "me"]`, which profile edits match exactly. */
export const whatsNewSeenQueryKey = () => ["user", "me", "whats-new"] as const;

/**
 * The read useAccountWhatsNewSeen makes, for prefetching (#7605).
 * Apart from the hooks, which compare versions with the notes' own rules: a
 * page that only warms this read doesn't load the notes with it (#8692).
 */
export function whatsNewSeenQuery(client: FrappClient) {
  return queryOptions({
    queryKey: whatsNewSeenQueryKey(),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/users/me/whats-new", {
        signal,
      });
      if (error) throw error;
      return data;
    },
    staleTime: 60_000,
    retry: 1,
  });
}
