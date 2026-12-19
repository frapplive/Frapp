import type { FetchStatus, Query, QueryClient } from "@tanstack/react-query";

/**
 * Cancels every read on screen that has never loaded and is stuck in one of
 * `states`, and returns them, so the caller can send them again (web's
 * desktop app put away in the tray, #8252; the phone's pull to refresh,
 * #8305).
 *
 * A read on screen is one something observes (`isActive`): a prefetch nobody
 * watches is left alone. One with no data is the stuck kind, because
 * TanStack starts a read that has data over on the next refetch
 * (`cancelRefetch`), but joins one that has none, whatever it is told:
 * - `fetching`: its first try hangs on a dead socket until the API client's
 *   read timeout;
 * - `paused`: its retry is parked until the app is focused and online again
 *   (`canContinue` in `query-core/src/retryer.ts`), which a refetch never
 *   ends.
 *
 * The cancel reverts each to what it was before the fetch, so a refetch after
 * it sends a new first try.
 */
export async function cancelUnloadedReads(
  queryClient: QueryClient,
  states: readonly FetchStatus[],
): Promise<Query[]> {
  const stuck = queryClient.getQueryCache().findAll({
    predicate: (query) =>
      states.includes(query.state.fetchStatus) &&
      query.state.data === undefined &&
      query.isActive(),
  });
  await Promise.all(stuck.map((query) => query.cancel({ revert: true })));
  return stuck;
}
