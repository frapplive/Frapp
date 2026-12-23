import { cancelUnloadedReads } from "@repo/hooks";
import {
  focusManager,
  type QueryClient,
  type QueryKey,
} from "@tanstack/react-query";

/**
 * Starts over every read on screen that is parked with nothing loaded
 * (`cancelUnloadedReads`, which the phone's pull to refresh shares), for a
 * page that has to keep working while nobody looks at it: the desktop app put
 * away in the tray or the Dock (#4842, #8252). Launched hidden at sign-in, its
 * first read of the notifications can fail before the network is up, and the
 * icon then showed nothing until the window was opened.
 *
 * Resolves once they are started, not once they answer: a read that fails
 * again parks again, and its answer would never come while the page is hidden.
 * A page that shows does nothing here, since its retries already go on.
 */
export async function restartParkedReads(
  queryClient: QueryClient,
): Promise<void> {
  if (focusManager.isFocused()) return;
  // TanStack holds a failed read's retries while the page is hidden
  // (`focusManager.isFocused()` is `document.visibilityState !== "hidden"`).
  const parked = await cancelUnloadedReads(queryClient, ["paused"]);
  if (parked.length === 0) return;
  void queryClient.refetchQueries({
    predicate: (query) => parked.includes(query),
  });
}

/**
 * Whether every read on screen that `include` names has answered and nothing
 * has asked for it again since: not failed, not parked, not on its way.
 */
export function readsLanded(
  queryClient: QueryClient,
  include: (queryKey: QueryKey) => boolean,
): boolean {
  return queryClient
    .getQueryCache()
    .findAll({ type: "active", predicate: (query) => include(query.queryKey) })
    .every(
      ({ state }) =>
        state.status === "success" &&
        state.fetchStatus === "idle" &&
        !state.isInvalidated,
    );
}
