/**
 * The call log's HTTP: the one place a call is written (and told to the pages that are listening), and the MCP
 * gateway's two reads, the gateway and one call (#7403). agent-http.ts hands these over; what the log holds is
 * call-log.ts, and what a page shows of it is gateway-data.ts.
 */

import type { IncomingMessage, ServerResponse } from "node:http";

import { connections } from "../agent-door.js";
import { announce, areasForTool, listsForTool } from "../changes.js";
import { callDetail, calls, doorSummary, record, type CallRecord } from "../call-log.js";
import type { ConsoleConfig } from "../config.js";
import { dayStart } from "../day.js";
import type { Db } from "../db.js";
import type { Live } from "../live.js";
import type { Session } from "../sessions.js";
import { toolNamed } from "../tools.js";
import { callPageHref, callRead, GATEWAY_PATH, gatewayRead, type Read } from "../../web/routes.js";
import { callData, gatewayData, parseCallFilter, parseId } from "./gateway-data.js";

interface CallLogHost {
  config: ConsoleConfig;
  db: Db;
  now(): Date;
  log(line: string): void;
  live: Live;
  send(response: ServerResponse, status: number, body: string, headers?: Record<string, string | string[]>, type?: string): void;
  keptJson(request: IncomingMessage, response: ServerResponse, read: Read, person: string, body: () => Promise<unknown>): Promise<void>;
}

/**
 * The most often "calls" is announced: a busy log records several calls a second, and each open gateway refetches on
 * hearing it. A call recorded inside the second is told at its end, with the rest of that second's (trailing edge), so
 * none is missed and no page refetches more than once a second.
 */
export const CALLS_ANNOUNCED_MS = 1_000;

export function createCallLog(host: CallLogHost) {
  const { config, db, now, log, send, live } = host;

  /** What a call changed, told to the pages that show it. Only a call that was answered: a refusal changed nothing. */
  const changedBy = (call: CallRecord) => {
    if (call.outcome !== "ok") return;
    // A new session is a new row on the Agents page.
    if (call.method === "initialize") return announce(live, ["agents"]);
    if (call.method !== "tools/call" || !call.tool || !toolNamed(call.tool)?.writes) return;
    announce(live, areasForTool(call.tool), call.target, listsForTool(call.tool));
  };

  let owed: NodeJS.Timeout | null = null;
  /** "calls", once the second is out: the gateway's reads list it. */
  const recorded = () => {
    if (owed) return;
    owed = setTimeout(() => {
      owed = null;
      announce(live, ["calls"]);
    }, CALLS_ANNOUNCED_MS);
    owed.unref();
  };

  // Rows are written one after another, so a call is recorded before the next one is.
  let written: Promise<void> = Promise.resolve();

  return {
    /** One row of the log, and word of it to the pages that are open. A log that cannot be written never fails the call it is about. */
    keep(call: CallRecord): Promise<void> {
      const at = now();
      written = written.then(async () => {
        try {
          await record(db, call, at);
          recorded();
        } catch (error) {
          log(JSON.stringify({ event: "call_not_logged", reason: (error as Error).message }));
        }
        // Every call passes here, so this is where an agent's change reaches the open pages: after the call has
        // answered, so a page that fetches itself on hearing it reads the new state.
        changedBy(call);
      });
      return written;
    },

    /** The gateway's reads, for a signed-in person. True when the request was one of them and has been answered. */
    async signedIn(request: IncomingMessage, response: ServerResponse, url: URL, session: Session): Promise<boolean> {
      const path = url.pathname;
      if (path === `${GATEWAY_PATH}.json`) {
        const filter = parseCallFilter(url.searchParams);
        const before = parseId(url.searchParams.get("before"));
        // Only the person a connection acts for is offered its End, so the answer is kept per person.
        await host.keptJson(request, response, gatewayRead(url.searchParams), String(session.githubId), async () => {
          const [open, summary, logged] = await Promise.all([connections(db), doorSummary(db, dayStart(now())), calls(db, filter, before === undefined ? {} : { before })]);
          return gatewayData({ publicUrl: config.publicUrl, connections: open, summary, log: logged, filter, ...(before === undefined ? {} : { before }), githubId: session.githubId, now: now() });
        });
        return true;
      }
      const one = /^\/settings\/gateway\/calls\/(\d{1,15})\.json$/.exec(path);
      if (!one) return false;
      // Read first, so a call that is not there is a 404 and not a kept answer.
      const found = await callDetail(db, Number(one[1]));
      if (!found) send(response, 404, JSON.stringify({ problem: "The log has no such call." }), {}, "application/json");
      else await host.keptJson(request, response, callRead(callPageHref(found.id)), "anyone", async () => callData(found, now()));
      return true;
    },
  };
}
