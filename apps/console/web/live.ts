import type { QueryClient } from "@tanstack/react-query";

import { LIVE_FACTS } from "./routes.js";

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
 * marks stale only the queries that name a fact that changed (web/routes.ts
 * `Read.facts`): a list ("issues") or one item (`issue:7`), so a comment on
 * #7 refetches #7's own reads and no list (#7186). Never a whole page.
 * Nothing is replayed after a drop, so a stream that comes back refetches
 * everything once.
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
    const mine = source(`/live?facts=${LIVE_FACTS.join(",")}`);
    stream = mine;
    mine.addEventListener("changed", (event) => {
      let facts: unknown;
      try {
        facts = (JSON.parse(event.data) as { facts?: unknown }).facts;
      } catch {
        return;
      }
      if (!Array.isArray(facts)) return;
      void client.invalidateQueries({ predicate: (query) => ((query.meta?.facts as readonly string[] | undefined) ?? []).some((fact) => facts.includes(fact)) });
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
