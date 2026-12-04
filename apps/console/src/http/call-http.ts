/**
 * The call log's HTTP: the one place a call is written (and told to the
 * pages that are listening), the gateway page, one call opened, and the
 * stream. agent-http.ts hands these over; what the log holds is call-log.ts
 * and how it is drawn is call-pages.ts.
 */

import type { IncomingMessage, ServerResponse } from "node:http";

import { connections } from "../agent-door.js";
import { callDetail, calls, callsAfter, countsAsRefused, doorSummary, matches, record, type Call, type CallFilter, type CallRecord } from "../call-log.js";
import { isAllowed, type ConsoleConfig } from "../config.js";
import { dayStart } from "../day.js";
import type { Db } from "../db.js";
import type { Live, LiveEvent } from "../live.js";
import type { Session } from "../sessions.js";
import { gatewayPage } from "./agent-pages.js";
import { callDetailPart, callPage, callRow, GATEWAY, parseCallFilter, parseId, STREAM_PATH } from "./call-pages.js";
import { messagePage } from "./pages.js";

interface CallLogHost {
  config: ConsoleConfig;
  db: Db;
  now(): Date;
  log(line: string): void;
  live: Live;
  contentSecurityPolicy: string;
  send(response: ServerResponse, status: number, body: string, headers?: Record<string, string | string[]>, type?: string): void;
}

/** The topic every call is published to. */
const TOPIC = "calls";
/** The most calls a page that was away is sent one by one; past it, the page is told to load itself again. */
const CAUGHT_UP_MOST = 200;

export function createCallLog(host: CallLogHost) {
  const { config, db, now, log, send, live } = host;

  /**
   * What a listening page is sent for one call: its numbers, for the counts
   * of today, and its row when it passes the page's own filter.
   */
  const eventFor = (call: Call, filter: CallFilter, at: Date): LiveEvent => ({
    event: "call",
    id: call.id,
    data: {
      id: call.id,
      tool: call.method === "tools/call" ? call.tool : null,
      refused: countsAsRefused(call),
      html: matches(call, filter) ? callRow(call, at) : null,
    },
  });

  return {
    /** One row of the log, and word of it to the pages that are open. A log that cannot be written never fails the call it is about. */
    async keep(call: CallRecord): Promise<void> {
      try {
        live.publish(TOPIC, await record(db, call, now()));
      } catch (error) {
        log(JSON.stringify({ event: "call_not_logged", reason: (error as Error).message }));
      }
    },

    /** The log's pages, for a signed-in person. True when the request was one of them and has been answered. */
    async signedIn(request: IncomingMessage, response: ServerResponse, url: URL, session: Session): Promise<boolean> {
      const path = url.pathname;
      if (path === GATEWAY) {
        const filter = parseCallFilter(url.searchParams);
        const before = parseId(url.searchParams.get("before"));
        const [open, summary, logged] = await Promise.all([connections(db), doorSummary(db, dayStart(now())), calls(db, filter, before === undefined ? {} : { before })]);
        send(response, 200, gatewayPage(session, { publicUrl: config.publicUrl, connections: open, summary, log: logged, filter, ...(before === undefined ? {} : { before }), now: now() }));
        return true;
      }
      if (path === STREAM_PATH) {
        const filter = parseCallFilter(url.searchParams);
        // A browser coming back says the last call it saw; a page starting says the newest it drew.
        const header = request.headers["last-event-id"];
        const after = parseId(typeof header === "string" ? header : undefined) ?? parseId(url.searchParams.get("after"));
        let first: LiveEvent[] = [];
        if (after !== undefined) {
          const missed = await callsAfter(db, after, CAUGHT_UP_MOST);
          first = missed.length > CAUGHT_UP_MOST ? [{ event: "reload", data: {} }] : missed.map((call) => eventFor(call, filter, now()));
        }
        const streaming = live.stream<Call>(request, response, {
          topic: TOPIC,
          headers: { "Content-Security-Policy": host.contentSecurityPolicy, "X-Content-Type-Options": "nosniff" },
          first,
          // The allowlist is read again for every call sent, as it is for every page.
          render: (call) => (isAllowed(config, session.githubId) ? [eventFor(call, filter, now())] : []),
        });
        if (!streaming) send(response, 503, "", { "Retry-After": "30" }, "text/plain");
        return true;
      }
      const one = /^\/settings\/gateway\/calls\/(\d{1,15})$/.exec(path);
      if (!one) return false;
      const found = await callDetail(db, Number(one[1]));
      const part = url.searchParams.get("part") === "1";
      if (!found) send(response, 404, part ? "" : messagePage("Not found", "The log has no such call."));
      else send(response, 200, part ? callDetailPart(found, now()) : callPage(session, found, now()));
      return true;
    },
  };
}
