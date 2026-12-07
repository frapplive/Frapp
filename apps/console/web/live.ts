import type { QueryClient } from "@tanstack/react-query";

import { LIVE_AREAS } from "./routes.js";

/** What of `EventSource` the hook needs, so a spec can stand in for it. */
export interface LiveSource {
  addEventListener(type: string, heard: (event: MessageEvent<string>) => void): void;
  close(): void;
}

const open = (url: string): LiveSource => new EventSource(url);

/**
 * Listens to the console's stream of changes (src/http/live-http.ts) and
 * marks stale only the queries tagged with an area that changed, so only
 * those refetch. Today the stream names areas; step 12 of #7174 swaps them
 * for the names of facts, and only the tag changes here. Nothing is replayed
 * after a drop, so a stream that comes back refetches everything once.
 * Returns the way to stop.
 */
export function listen(client: QueryClient, source: (url: string) => LiveSource = open): () => void {
  const stream = source(`/live?areas=${LIVE_AREAS.join(",")}`);
  let dropped = false;
  stream.addEventListener("changed", (event) => {
    let areas: unknown;
    try {
      areas = (JSON.parse(event.data) as { areas?: unknown }).areas;
    } catch {
      return;
    }
    if (!Array.isArray(areas)) return;
    void client.invalidateQueries({ predicate: (query) => ((query.meta?.areas as readonly string[] | undefined) ?? []).some((area) => areas.includes(area)) });
  });
  stream.addEventListener("error", () => {
    dropped = true;
  });
  stream.addEventListener("open", () => {
    if (dropped) void client.invalidateQueries();
    dropped = false;
  });
  return () => stream.close();
}
