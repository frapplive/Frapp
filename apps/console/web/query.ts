import { keepPreviousData, QueryClient, queryOptions } from "@tanstack/react-query";

import { getJson } from "./api.js";
import type { Read } from "./routes.js";

/**
 * How long a read is kept in the browser once no page shows it (#7665): going back to a page within that draws what it
 * last showed at once, and reads it again behind it. TanStack's own default is five minutes.
 */
export const KEPT_MS = 30 * 60_000;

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
        // Fresh for 15 seconds: a link's hover or press loads ahead (link.tsx) and the click a moment later reuses that
        // answer. Older, a kept read is still drawn at once and read again behind it; the server answers 304 when
        // nothing changed. Words that move with the clock alone ("no call for 14 minutes") are never more than this old
        // on an open, and live.ts marks a read stale the moment a fact it shows is announced.
        staleTime: 15_000,
        gcTime: KEPT_MS,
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
    // One item's read draws nothing of another item's while it comes: the shell's skeleton stands in (#7665).
    ...(read.item ? { placeholderData: undefined } : {}),
  });
