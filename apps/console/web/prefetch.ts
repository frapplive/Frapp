import type { QueryClient } from "@tanstack/react-query";

import { queryOf } from "./query.js";
import { movedRoute } from "./routes.js";

/**
 * Loads a moved page's read ahead (#7665), so the open that follows draws at once: a link's hover, focus or press
 * (link.tsx), a row that opens by `navigate()`, and the sidebar's places once the first page is drawn. A read already
 * kept and fresh is not asked again. Does nothing for an address the server still draws, or off the console.
 */
export function prefetchRoute(client: QueryClient, to: string): void {
  const url = new URL(to, window.location.origin);
  if (url.origin !== window.location.origin) return;
  const route = movedRoute(url.pathname);
  if (route) void client.prefetchQuery(queryOf(route.read(url.searchParams, url.pathname)));
}
