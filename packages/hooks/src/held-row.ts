import type { QueryClient, QueryKey } from "@tanstack/react-query";

/**
 * One row of a list this app already read, so the page it opens starts from
 * what was pressed (#7607). Given as a query's `placeholderData`: never
 * cached as the page's own answer, and gone the moment that lands or fails.
 */
export function heldRow<T>(
  queryClient: QueryClient,
  listKey: QueryKey,
  id: string,
): T | undefined {
  const rows = queryClient.getQueryData(listKey);
  if (!Array.isArray(rows)) return undefined;
  return (rows as { id?: unknown }[]).find((row) => row?.id === id) as
    T | undefined;
}
