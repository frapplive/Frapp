/**
 * The tools that read the call log (call-log.ts): what every agent did
 * through the console, for an agent to read. The same rows the gateway page
 * shows, with the same filters.
 *
 * They are made by the `tool` function of tools.ts, handed in so this file
 * and that one do not import each other.
 */

import { SWITCHED_OFF, switchedOff } from "./tool-switches.js";
import { READ_FAMILY_OF } from "./tools-reads.js";
import { callDetail, calls, keptValue, OUTCOMES, type Call, type CallFilter } from "./call-log.js";
import { NotValid } from "./github-act.js";
import type { Tool, ToolMaker } from "./tool-kit.js";

/** Where one call is shown in the console. */
export const callHref = (id: number) => `/settings/gateway/calls/${id}`;

const LIST_MOST = 100;
const LIST_USUAL = 30;

const rowOf = (publicUrl: string, call: Call) => ({
  id: call.id,
  at: call.at.toISOString(),
  person: call.login,
  connection: call.label,
  session: call.sessionId,
  client: call.clientName ? [call.clientName, call.clientVersion].filter(Boolean).join(" ") : null,
  method: call.method,
  tool: call.tool,
  issue: call.target,
  working_on: call.workingOn,
  outcome: call.outcome,
  reason: call.reason,
  ms: call.ms,
  console_url: `${publicUrl}${callHref(call.id)}`,
});

/** What was kept of a payload: the JSON itself when all of it was kept, else the text as far as it goes. */
function payload(text: string | null, bytes: number | null) {
  return text === null ? { value: null, bytes, cut: false } : { ...keptValue(text, bytes), bytes };
}

export function callTools(tool: ToolMaker): Tool[] {
  return [
    tool({
      name: "list_calls",
      title: "Read the call log",
      description:
        "The calls agents made through the console, newest first: who, which session, which tool, which issue, how it ended and how long it took. " +
        "Narrow it by person, connection, session, issue, tool, outcome or time. A client's handshake is left out unless everything is true. " +
        "Pass next_before back as before for the page of older calls. get_call gives one call's arguments and result.",
      writes: false,
      input: {
        person: { type: "string", description: "A GitHub login: the calls made for that person.", max: 60, optional: true },
        connection: { type: "string", description: "A connection's name, as whoami gives it.", max: 40, optional: true },
        session: { type: "string", description: "An MCP session's id, as a call's session field gives it.", max: 43, optional: true },
        issue: { type: "integer", description: "An issue or pull request: calls about it, and calls made while working on it.", min: 1, optional: true },
        tool: { type: "string", description: "A tool's name.", max: 64, optional: true },
        outcome: { type: "string", description: "How the call ended.", enum: OUTCOMES, optional: true },
        since: { type: "string", description: "Only calls at or after this moment, as an ISO 8601 date and time.", max: 40, optional: true },
        everything: { type: "boolean", description: "True to include the handshake: initialize, the tool list, tokens traded.", optional: true },
        before: { type: "integer", description: "A next_before from an earlier answer: the page of calls older than it.", min: 1, max: Number.MAX_SAFE_INTEGER, optional: true },
        limit: { type: "integer", description: `How many to return at most. ${LIST_USUAL} when left out.`, min: 1, max: LIST_MOST, optional: true },
      },
      async run(context, args) {
        const since = args.since === undefined ? undefined : new Date(args.since);
        if (since && Number.isNaN(since.getTime())) throw new NotValid('"since" is not a date and time.');
        const filter: CallFilter = {
          ...(args.person ? { person: args.person } : {}),
          ...(args.connection ? { label: args.connection } : {}),
          ...(args.session ? { session: args.session } : {}),
          ...(args.issue !== undefined ? { issue: args.issue } : {}),
          ...(args.tool ? { tool: args.tool } : {}),
          ...(args.outcome ? { outcome: args.outcome } : {}),
          ...(since ? { since } : {}),
          ...(args.everything ? { everything: true } : {}),
        };
        const page = await calls(context.db, filter, { ...(args.before === undefined ? {} : { before: args.before }), limit: args.limit ?? LIST_USUAL, counted: false });
        return { calls: page.rows.map((call) => rowOf(context.publicUrl, call)), next_before: page.older };
      },
    }),
    tool({
      name: "get_call",
      title: "Read one call",
      description:
        "Everything recorded about one call: what it sent and what it was answered, the error if it failed, how long each part took, the client and session, " +
        "and the calls before and after it in the same session. Arguments and results are kept 30 days; a token is never recorded.",
      writes: false,
      input: { id: { type: "integer", description: "The call's id, from list_calls.", min: 1, max: Number.MAX_SAFE_INTEGER } },
      async run(context, args) {
        const found = await callDetail(context.db, args.id);
        if (!found) throw new NotValid(`The log has no call ${args.id}.`);
        // A read the owner switched off for this person is not read back through the log (tool-switches.ts, #7762).
        const family = found.tool ? READ_FAMILY_OF.get(found.tool) : undefined;
        const withheld = family !== undefined && (await switchedOff(context.db, context.caller.githubId)).has(family);
        const near = (call: Call) => ({ id: call.id, at: call.at.toISOString(), method: call.method, tool: call.tool, outcome: call.outcome });
        return {
          ...rowOf(context.publicUrl, found),
          request_id: found.rpcId,
          http_status: found.status,
          protocol: found.protocol,
          request_bytes: found.requestBytes,
          response_bytes: found.responseBytes,
          source: found.source,
          user_agent: found.userAgent,
          ms_by_part: found.parts,
          error: found.error,
          detail_kept: found.hasDetail,
          arguments: payload(found.sent, found.sentBytes),
          result: withheld ? SWITCHED_OFF(family) : payload(found.answered, found.answeredBytes),
          session_started: found.sessionStartedAt?.toISOString() ?? null,
          before: found.before.map(near),
          after: found.after.map(near),
        };
      },
    }),
  ];
}
