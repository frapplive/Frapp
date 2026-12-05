/**
 * The call log's HTTP: the one place a call is written (and told to the
 * pages that are listening), the gateway page, one call opened, and the
 * stream. agent-http.ts hands these over; what the log holds is call-log.ts
 * and how it is drawn is call-pages.ts.
 */

import type { IncomingMessage, ServerResponse } from "node:http";

import { connections } from "../agent-door.js";
import { announce, areasForTool } from "../changes.js";
import { callDetail, calls, callsAfter, countsAsRefused, doorSummary, matches, newestCallId, record, type Call, type CallFilter, type CallRecord } from "../call-log.js";
import { isAllowed, type ConsoleConfig } from "../config.js";
import { dayStart } from "../day.js";
import type { Db } from "../db.js";
import type { Live, LiveEvent } from "../live.js";
import type { Session } from "../sessions.js";
import { toolNamed } from "../tools.js";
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

  /** What a call changed, told to the pages that show it. Only a call that was answered: a refusal changed nothing. */
  const changedBy = (call: CallRecord) => {
    if (call.outcome !== "ok") return;
    // A new session is a new row on the Agents page.
    if (call.method === "initialize") return announce(live, ["agents"]);
    if (call.method !== "tools/call" || !call.tool || !toolNamed(call.tool)?.writes) return;
    announce(live, areasForTool(call.tool), call.target);
  };

  // Rows are written one after another, so the order they are told to the pages in is the order of their ids:
  // a page, and a browser coming back with the last id it saw, can then take "after this one" at its word.
  let written: Promise<void> = Promise.resolve();

  return {
    /** One row of the log, and word of it to the pages that are open. A log that cannot be written never fails the call it is about. */
    keep(call: CallRecord): Promise<void> {
      const at = now();
      written = written.then(async () => {
        try {
          live.publish(TOPIC, await record(db, call, at));
        } catch (error) {
          log(JSON.stringify({ event: "call_not_logged", reason: (error as Error).message }));
        }
        // Every call passes here, so this is where an agent's change reaches the open pages: after the call has
        // answered, so a page that fetches itself on hearing it reads the new state.
        changedBy(call);
      });
      return written;
    },

    /** The log's pages, for a signed-in person. True when the request was one of them and has been answered. */
    async signedIn(request: IncomingMessage, response: ServerResponse, url: URL, session: Session): Promise<boolean> {
      const path = url.pathname;
      if (path === GATEWAY) {
        const filter = parseCallFilter(url.searchParams);
        const before = parseId(url.searchParams.get("before"));
        // Read before the counts and the rows: the stream starts after it, so a call that lands meanwhile is sent, not lost.
        const newest = await newestCallId(db);
        const [open, summary, logged] = await Promise.all([connections(db), doorSummary(db, dayStart(now())), calls(db, filter, before === undefined ? {} : { before })]);
        send(response, 200, gatewayPage(session, { publicUrl: config.publicUrl, connections: open, summary, log: logged, newest, filter, ...(before === undefined ? {} : { before }), now: now() }));
        return true;
      }
      if (path === STREAM_PATH) {
        const filter = parseCallFilter(url.searchParams);
        // A browser coming back says the last call it saw; a page starting says the newest it drew.
        const header = request.headers["last-event-id"];
        const after = parseId(typeof header === "string" ? header : undefined) ?? parseId(url.searchParams.get("after"));
        const streaming = live.stream<Call>(request, response, {
          topic: TOPIC,
          headers: { "Content-Security-Policy": host.contentSecurityPolicy, "X-Content-Type-Options": "nosniff" },
          // Read once the page is already listening, so no call falls between the two; one that is in both is sent twice and drawn once.
          async first() {
            if (after === undefined) return [];
            const missed = await callsAfter(db, after, CAUGHT_UP_MOST);
            return missed.length > CAUGHT_UP_MOST ? [{ event: "reload", data: {} }] : missed.map((call) => eventFor(call, filter, now()));
          },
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
