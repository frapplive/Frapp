import { focusManager, type Query, type QueryClient } from "@tanstack/react-query";

/**
 * A read on screen that has never loaded and is waiting to try again:
 * TanStack Query holds a failed read's retries while the page is hidden
 * (`canContinue` in `query-core/src/retryer.ts` asks `focusManager.isFocused()`,
 * which is `document.visibilityState !== "hidden"`). One with data is started
 * over by the next refetch; one with none just keeps waiting, through every
 * refetch after it, until the page shows again. Only a read something is
 * showing (`isActive`): a prefetch or a `fetchQuery` nobody observes is left
 * to resume as it would have.
 */
function isParked(query: Query): boolean {
  return (
    query.state.fetchStatus === "paused" &&
    query.state.data === undefined &&
    query.isActive()
  );
}

/**
 * Starts over every read on screen that is parked with nothing loaded, for a
 * page that has to keep working while nobody looks at it: the desktop app put
 * away in the tray or the Dock (#4842, #8252). Launched hidden at sign-in, its
 * first read of the notifications can fail before the network is up, and the
 * icon then showed nothing until the window was opened (Paul, 2026-12-18).
 *
 * Resolves once they are started, not once they answer: a read that fails
 * again parks again, and its answer would never come while the page is hidden.
 * A page that shows does nothing here, since its retries already go on.
 */
export async function restartParkedReads(queryClient: QueryClient): Promise<void> {
  if (focusManager.isFocused()) return;
  const parked = queryClient.getQueryCache().findAll({ predicate: isParked });
  if (parked.length === 0) return;
  await Promise.all(parked.map((query) => query.cancel({ revert: true })));
  void queryClient.refetchQueries({ predicate: (query) => parked.includes(query) });
}
