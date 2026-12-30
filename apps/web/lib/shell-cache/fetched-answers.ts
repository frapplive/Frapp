import type { QueryClient, QueryKey } from "@tanstack/react-query";

/** An answer as it was fetched. */
export type FetchedAnswer = { key: QueryKey; data: unknown };

/**
 * Tells of each fetched answer. Only a fetch's own answer counts (`manual`
 * writes and optimistic updates don't), and only while that query is still in
 * the cache: an identity change clears the cache first, so a fetch that lands
 * after it belongs to nobody here.
 */
export function onFetchedAnswer(
  queryClient: QueryClient,
  tell: (answer: FetchedAnswer) => void,
): () => void {
  const cache = queryClient.getQueryCache();
  return cache.subscribe((event) => {
    if (event.type !== "updated") return;
    const { action, query } = event;
    if (action.type !== "success" || action.manual) return;
    if (cache.get(query.queryHash) !== query) return;
    tell({ key: query.queryKey, data: query.state.data });
  });
}
