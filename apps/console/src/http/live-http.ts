/**
 * `GET /live?areas=…`: the one stream every open page listens to (the call
 * log keeps its own). It sends `changed` when something in one of the
 * page's areas changes (changes.ts), and the page fetches itself again
 * (script.ts). Nothing is replayed after a drop: a page that comes back
 * refreshes once, which cannot miss anything.
 */

import type { IncomingMessage, ServerResponse } from "node:http";

import { CHANGES_TOPIC, parseAreas, type Change } from "../changes.js";
import { isAllowed, type ConsoleConfig } from "../config.js";
import type { Live } from "../live.js";
import type { Session } from "../sessions.js";

/** Where a page's stream is. */
export const LIVE_PATH = "/live";

interface LiveHost {
  config: ConsoleConfig;
  live: Live;
  contentSecurityPolicy: string;
  send(response: ServerResponse, status: number, body: string, headers?: Record<string, string | string[]>, type?: string): void;
}

export function createLiveRoute({ config, live, contentSecurityPolicy, send }: LiveHost) {
  return {
    /** True when the request was the stream and has been answered. */
    signedIn(request: IncomingMessage, response: ServerResponse, url: URL, session: Session): boolean {
      if (url.pathname !== LIVE_PATH || request.method !== "GET") return false;
      const areas = new Set(parseAreas(url.searchParams.get("areas")));
      const streaming = live.stream<Change>(request, response, {
        topic: CHANGES_TOPIC,
        headers: { "Content-Security-Policy": contentSecurityPolicy, "X-Content-Type-Options": "nosniff" },
        // The allowlist is read again for every event, as it is for every page.
        render: (change) =>
          isAllowed(config, session.githubId) && change.areas.some((area) => areas.has(area))
            ? [{ event: "changed", data: { areas: change.areas.filter((area) => areas.has(area)), ...(change.issue ? { issue: change.issue } : {}) } }]
            : [],
      });
      if (!streaming) send(response, 503, "", { "Retry-After": "30" }, "text/plain");
      return true;
    },
  };
}
