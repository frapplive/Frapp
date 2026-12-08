import { keepPreviousData, QueryClient, queryOptions } from "@tanstack/react-query";

import { getJson } from "./api.js";
import type { Read } from "./routes.js";

/**
 * The cache every React page reads through. The last data stays on screen
 * while a refetch runs (`keepPreviousData`), so no page draws a spinner; the
 * thin bar at the top says something is loading (shell/top-bar.tsx).
 */
export const createClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: {
        placeholderData: keepPreviousData,
        // A link's hover loads ahead (link.tsx); the click a moment later reuses that answer.
        staleTime: 15_000,
        retry: false,
      },
    },
  });

/** A read as a query: its key, its fetch, and the facts whose change makes it stale (live.ts). */
export const queryOf = <T>(read: Read) =>
  queryOptions({
    queryKey: read.key,
    queryFn: ({ signal }) => getJson<T>(read.url, signal),
    meta: { facts: read.facts },
  });
