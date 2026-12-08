/**
 * `GET /live?facts=…` or `?areas=…`: the one stream every open page listens
 * to (the call log keeps its own). Nothing is replayed after a drop: a page
 * that comes back refreshes once, which cannot miss anything.
 *
 * - `?facts=` (the React pages, web/live.ts): `changed` with `{facts}` when a
 *   list the page asked for changed, or any one item did (`issue:N`), and
 *   the page refetches only the reads that name one of them (#7186).
 * - `?areas=` (the server pages, until they go in #7186): `changed` with
 *   `{areas}` when one of the page's areas changed, and the page fetches
 *   itself again (script.ts).
 */

import type { IncomingMessage, ServerResponse } from "node:http";

import { CHANGES_TOPIC, itemOf, parseAreas, parseFacts, type Change, type Fact } from "../changes.js";
import { isAllowed, type ConsoleConfig } from "../config.js";
import type { Live, LiveEvent } from "../live.js";
import type { Session } from "../sessions.js";

/** Where a page's stream is. */
export const LIVE_PATH = "/live";

interface LiveHost {
  config: ConsoleConfig;
  live: Live;
  contentSecurityPolicy: string;
  send(response: ServerResponse, status: number, body: string, headers?: Record<string, string | string[]>, type?: string): void;
}

/**
 * Answers a signed-in person's request with a stream of a topic (live.ts),
 * for every stream the console serves: its headers, the allowlist read
 * again for every event, as it is for every page, and a 503 when the
 * console holds as many streams as it can.
 */
export function streamTo<T>(
  { config, live, contentSecurityPolicy, send }: LiveHost,
  request: IncomingMessage,
  response: ServerResponse,
  session: Session,
  { topic, render, first }: { topic: string; render: (published: T) => readonly LiveEvent[]; first?: () => Promise<readonly LiveEvent[]> },
): void {
  const streaming = live.stream<T>(request, response, {
    topic,
    headers: { "Content-Security-Policy": contentSecurityPolicy, "X-Content-Type-Options": "nosniff" },
    render: (published) => (isAllowed(config, session.githubId) ? render(published) : []),
    ...(first ? { first } : {}),
  });
  if (!streaming) send(response, 503, "", { "Retry-After": "30" }, "text/plain");
}

export function createLiveRoute(host: LiveHost) {
  return {
    /** True when the request was the stream and has been answered. */
    signedIn(request: IncomingMessage, response: ServerResponse, url: URL, session: Session): boolean {
      if (url.pathname !== LIVE_PATH || request.method !== "GET") return false;
      if (url.searchParams.has("facts")) {
        const asked = new Set<Fact>(parseFacts(url.searchParams.get("facts")));
        streamTo<Change>(host, request, response, session, {
          topic: CHANGES_TOPIC,
          render: (change) => {
            // Every item's change is sent: a page can hold one item's read without having asked for it by name.
            const facts = change.facts.filter((fact) => asked.has(fact) || itemOf(fact) !== null);
            return facts.length ? [{ event: "changed", data: { facts } }] : [];
          },
        });
        return true;
      }
      const areas = new Set(parseAreas(url.searchParams.get("areas")));
      streamTo<Change>(host, request, response, session, {
        topic: CHANGES_TOPIC,
        render: (change) =>
          change.areas.some((area) => areas.has(area))
            ? [{ event: "changed", data: { areas: change.areas.filter((area) => areas.has(area)), ...(change.issue ? { issue: change.issue } : {}) } }]
            : [],
      });
      return true;
    },
  };
}
