import type { QueryClient } from "@tanstack/react-query";

import { LIVE_AREAS } from "./routes.js";

/** What of `EventSource` the hook needs, so a spec can stand in for it. */
export interface LiveSource {
  /** 2 once the browser has given the stream up for good (`EventSource.CLOSED`). */
  readonly readyState: number;
  addEventListener(type: string, heard: (event: MessageEvent<string>) => void): void;
  close(): void;
}

const open = (url: string): LiveSource => new EventSource(url);

/** How long before a stream the browser gave up on is opened again: doubling from the first to the most. */
export const RETRY_MS = { first: 1_000, most: 30_000 };

/**
 * Listens to the console's stream of changes (src/http/live-http.ts) and
 * marks stale only the queries tagged with an area that changed, so only
 * those refetch. Today the stream names areas; step 12 of #7174 swaps them
 * for the names of facts, and only the tag changes here. Nothing is replayed
 * after a drop, so a stream that comes back refetches everything once.
 *
 * A browser reconnects a stream that drops, but gives it up for good when
 * the answer is not a stream (a 503 while the console holds as many as it
 * can, a 502 while it restarts in a deploy). Then a new one is opened here,
 * after a wait that doubles, as the server pages' script does. Returns the
 * way to stop.
 */
export function listen(client: QueryClient, source: (url: string) => LiveSource = open): () => void {
  let stream: LiveSource | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let wait = RETRY_MS.first;
  let dropped = false;
  let stopped = false;
  const connect = () => {
    const mine = source(`/live?areas=${LIVE_AREAS.join(",")}`);
    stream = mine;
    mine.addEventListener("changed", (event) => {
      let areas: unknown;
      try {
        areas = (JSON.parse(event.data) as { areas?: unknown }).areas;
      } catch {
        return;
      }
      if (!Array.isArray(areas)) return;
      void client.invalidateQueries({ predicate: (query) => ((query.meta?.areas as readonly string[] | undefined) ?? []).some((area) => areas.includes(area)) });
    });
    mine.addEventListener("error", () => {
      dropped = true;
      if (mine.readyState !== 2 || stopped || stream !== mine) return;
      timer = setTimeout(connect, wait);
      wait = Math.min(wait * 2, RETRY_MS.most);
    });
    mine.addEventListener("open", () => {
      if (dropped) void client.invalidateQueries();
      dropped = false;
      wait = RETRY_MS.first;
    });
  };
  connect();
  return () => {
    stopped = true;
    clearTimeout(timer);
    stream?.close();
  };
}
