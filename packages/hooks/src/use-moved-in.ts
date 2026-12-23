import { useMemo } from "react";
import { movedInArrivals, type MovedIn } from "./join-steps";
import { useHouse } from "./use-house";

/**
 * Who moved in lately, as room tiles in the chapter's default channel
 * (Cutover 4.2, #6560): drawn from the house's `joined_at`, never stored.
 * `undefined` in every other conversation, and until the house has loaded.
 */
export function useMovedIn(isDefaultChannel: boolean): MovedIn[] | undefined {
  const members = useHouse({ enabled: isDefaultChannel }).data?.members;
  return useMemo(
    () => (isDefaultChannel && members ? movedInArrivals(members) : undefined),
    [isDefaultChannel, members],
  );
}
