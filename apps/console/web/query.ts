import { keepPreviousData, QueryClient, queryOptions } from "@tanstack/react-query";

import { getJson } from "./api.js";
import type { Read } from "./routes.js";

/** How long a read is kept as fresh: live.ts drops it sooner when a fact it shows changes. */
export const KEPT_MS = 5 * 60_000;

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
        // A read is kept between pages for five minutes (#7665): going back to a page draws it at once. It is never
        // stale for longer than a change takes to arrive, since live.ts marks a read stale the moment a fact it shows is
        // announced; coming back to the tab reads again too. A link's hover or press loads ahead (link.tsx).
        staleTime: KEPT_MS,
        // Coming back to the tab reads the page again whatever its age: the backstop for a change the stream missed.
        // A read nothing changed is answered 304 from the server's kept answer (server.ts `keptJson`).
        refetchOnWindowFocus: "always",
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
