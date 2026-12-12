/**
 * The console's MCP server: the Model Context Protocol, spoken over one
 * address that takes a POST and answers with JSON ("Streamable HTTP" without
 * the stream). It serves the tools in tools.ts to a Claude session that
 * holds a token from the agent door (agent-door.ts).
 *
 * The protocol is written out here, not taken from a library, because the
 * console runs on one dependency (`pg`) and uses a small part of it: the
 * handshake, the tool list, and a tool call. The official client
 * (`@modelcontextprotocol/sdk`, a development dependency) is what the tests
 * connect with, so what is here is held to what a real client expects.
 *
 * What this never does is decide who is calling: the caller arrives already
 * known, from the token the HTTP layer checked.
 */

import { openSession, sessionFor, type AgentSession, type Caller } from "./agent-door.js";
import { inboxFor } from "./agent-talk.js";
import type { Outcome } from "./call-log.js";
import type { Db } from "./db.js";
import { NotAllowed, NotValid, refusalWords } from "./github-act.js";
import { GithubRefused } from "./github-app.js";
import { MARK_PNG_SIZE } from "./mark-raster.js";
import { NOT_RECORDED } from "./secret-shapes.js";
import { NotStarted } from "./starts.js";
import { KeyBusy, KeyUnknown } from "./tool-keys.js";
import { NotReady, ReadOnly, ReadRefused, type ToolContext } from "./tool-kit.js";
import { switchedOff } from "./tool-switches.js";
import { INSTRUCTIONS, TOOLS, toolNamed } from "./tools.js";

/** The protocol versions answered, newest first. A client asking for another is offered the newest. */
const PROTOCOL_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26"] as const;

/** JSON-RPC's own error numbers, and the one MCP servers use for a session that is gone. */
const PARSE_ERROR = -32700;
const INVALID_REQUEST = -32600;
const METHOD_NOT_FOUND = -32601;
const INVALID_PARAMS = -32602;
const INTERNAL_ERROR = -32603;
const SESSION_NOT_FOUND = -32001;

/** What the call log says of one request. */
interface McpLogged {
  method: string;
  tool: string | null;
  target: number | null;
  outcome: Outcome;
  /** A short code for why, where it did not end well. */
  reason: string | null;
  /** The id the client gave the request. */
  rpcId?: string | number | null;
  /** What the request carried: a tool's arguments, or the method's parameters. */
  sent?: unknown;
  /** What it was answered: a tool's text, a result, or the protocol's error. The tool list is not kept: it differs only by the owner's read switches (tool-switches.ts). */
  answered?: unknown;
  /** The error as the console had it. */
  error?: string | null;
  /** Milliseconds spent inside the tool. */
  toolMs?: number;
}

export interface McpAnswer {
  status: number;
  /** The JSON to send, or null for an answer with no body. */
  body: unknown;
  /** Set on the answer to `initialize`: the session the client names from then on. */
  sessionId?: string;
  session: AgentSession | null;
  logged: McpLogged;
}

export interface McpHost {
  db: Db;
  release: string;
  /** The console's own address, which its icons are served from. */
  publicUrl: string;
  /** What a tool runs with, for this caller and session. */
  context(caller: Caller, session: AgentSession | null, now: Date): Promise<ToolContext>;
  log(line: string): void;
}

type Id = string | number;
const isId = (value: unknown): value is Id => typeof value === "string" || (typeof value === "number" && Number.isFinite(value));

const result = (id: Id, value: unknown) => ({ jsonrpc: "2.0", id, result: value });
const failure = (id: Id | null, code: number, message: string) => ({ jsonrpc: "2.0", id, error: { code, message } });

/** A tool's answer as the protocol carries it: one block of text, which is JSON for anything but a refusal. */
const said = (text: string, isError = false, inbox: string | null = null) => ({ content: [{ type: "text", text }, ...(inbox ? [{ type: "text", text: inbox }] : [])], isError });

/**
 * What is unread for the session that called, as a second block of text on
 * the answer to any tool. This is the one way an agent hears another:
 * nothing can be pushed into a running session, so its messages ride on
 * whatever it asks next. Never a reason for the call itself to fail.
 */
async function inboxBlock(host: McpHost, session: AgentSession | null, tool: string, now: Date): Promise<string | null> {
  if (!session) return null;
  try {
    const inbox = await inboxFor(host.db, session.id, tool, now);
    return inbox ? JSON.stringify(inbox) : null;
  } catch (error) {
    host.log(JSON.stringify({ event: "inbox_failed", reason: (error as Error).message }));
    return null;
  }
}

/** The keys a private tool carries what was written under: a message's text, and an answer's other parts (#7024), its next steps among them. */
const WRITTEN = new Set(["text", "needs_you", "details", "next"]);

/** A written value blanked: a text, or each text of a list of them or of the objects in one (a next step's why and ask); its numbers stay. */
const blanked = (one: unknown, depth = 0): unknown =>
  typeof one === "string" || depth > 4
    ? NOT_RECORDED
    : Array.isArray(one)
      ? one.map((each) => blanked(each, depth + 1))
      : typeof one === "object" && one !== null
        ? Object.fromEntries(Object.entries(one).map(([key, each]) => [key, blanked(each, depth + 1)]))
        : one;

/**
 * What the log keeps of a private tool's arguments or answer (tool-kit.ts
 * `private`): its shape and ids, with every text a person or an agent wrote
 * blanked, at any depth.
 */
export function withoutTexts(value: unknown, depth = 0): unknown {
  if (depth > 8) return NOT_RECORDED;
  if (Array.isArray(value)) return value.map((one) => withoutTexts(one, depth + 1));
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(Object.entries(value).map(([key, one]) => [key, WRITTEN.has(key) ? blanked(one) : withoutTexts(one, depth + 1)]));
}

/** True when a tools/call names a private tool. */
const privateCall = (params: unknown) => {
  const name = typeof params === "object" && params !== null ? (params as { name?: unknown }).name : null;
  return typeof name === "string" && toolNamed(name)?.private === true;
};

const listed = TOOLS.map((tool) => ({
  name: tool.name,
  title: tool.title,
  description: tool.description,
  inputSchema: tool.inputSchema,
  annotations: { title: tool.title, readOnlyHint: !tool.writes, destructiveHint: false },
}));

export const unreadable = (): McpAnswer => ({
  status: 400,
  body: failure(null, PARSE_ERROR, "That is not JSON."),
  session: null,
  logged: { method: "unreadable", tool: null, target: null, outcome: "invalid", reason: "not_json" },
});

/** The console itself failed (its database, say) before the message could be answered. Still JSON-RPC, and still a row in the log. */
export const broken = (message: unknown): McpAnswer => {
  const sent = typeof message === "object" && message !== null && !Array.isArray(message) ? (message as { id?: unknown; method?: unknown }) : {};
  return {
    status: 500,
    body: failure(isId(sent.id) ? sent.id : null, INTERNAL_ERROR, "The console could not answer just now. If this was a change, it may not have been made."),
    session: null,
    logged: { method: typeof sent.method === "string" ? sent.method.slice(0, 60) : "request", tool: null, target: null, outcome: "failed", reason: "error", rpcId: isId(sent.id) ? sent.id : null },
  };
};

/** The body could not be read: too large, or the connection broke while it was being sent. */
export const unread = (tooLarge: boolean): McpAnswer => ({
  ...unreadable(),
  status: tooLarge ? 413 : 400,
  body: failure(null, PARSE_ERROR, tooLarge ? "That message is too large." : "That message did not arrive whole."),
  logged: { method: "unreadable", tool: null, target: null, outcome: "invalid", reason: tooLarge ? "too_large" : "not_read" },
});

/** Answers one message from a caller the door has already let in. */
export async function answerMcp(host: McpHost, caller: Caller, sessionHeader: string | undefined, message: unknown, now: Date): Promise<McpAnswer> {
  const refuse = (status: number, id: Id | null, code: number, words: string, logged: McpLogged, session: AgentSession | null = null): McpAnswer => ({
    status,
    body: failure(id, code, words),
    session,
    logged: { ...logged, answered: { error: { code, message: words } } },
  });
  if (typeof message !== "object" || message === null || Array.isArray(message)) {
    // A batch is an array; the protocol dropped batches in 2025-06-18, and one message at a time is all a client needs.
    return refuse(400, null, INVALID_REQUEST, "Send one JSON-RPC message, not a list.", { method: "unreadable", tool: null, target: null, outcome: "invalid", reason: "not_a_message" });
  }
  const { jsonrpc, id: sentId, method, params } = message as { jsonrpc?: unknown; id?: unknown; method?: unknown; params?: unknown };
  if (jsonrpc !== "2.0" || (method !== undefined && typeof method !== "string") || (sentId !== undefined && !isId(sentId))) {
    return refuse(400, null, INVALID_REQUEST, "That is not a JSON-RPC 2.0 message.", { method: "unreadable", tool: null, target: null, outcome: "invalid", reason: "not_a_message" });
  }
  const id = sentId as Id | undefined;
  const named = typeof method === "string" ? method.slice(0, 60) : "response";
  const plain = (outcome: Outcome = "ok", reason: string | null = null): McpLogged => ({
    method: named,
    tool: null,
    target: null,
    outcome,
    reason,
    rpcId: id ?? null,
    // A private tool's call refused before it ran (its session over) still keeps none of its texts.
    ...(params === undefined ? {} : { sent: method === "tools/call" && privateCall(params) ? withoutTexts(params) : params }),
  });

  // A session that is gone, or another connection's, is said to be gone: the client starts a new one.
  let session: AgentSession | null = null;
  if (method !== "initialize" && sessionHeader !== undefined) {
    session = await sessionFor(host.db, caller, sessionHeader, now);
    if (!session) return refuse(404, id ?? null, SESSION_NOT_FOUND, "That session is over. Start a new one.", plain("refused", "session_over"));
  }

  // A notification, or a client's answer to something: taken, and nothing is sent back.
  if (method === undefined || id === undefined) return { status: 202, body: null, session, logged: plain() };
  const params_ = typeof params === "object" && params !== null && !Array.isArray(params) ? (params as Record<string, unknown>) : {};

  if (method === "initialize") {
    const asked = params_.protocolVersion;
    const version = (PROTOCOL_VERSIONS as readonly unknown[]).includes(asked) ? (asked as string) : PROTOCOL_VERSIONS[0];
    const client = typeof params_.clientInfo === "object" && params_.clientInfo !== null ? (params_.clientInfo as { name?: unknown; version?: unknown }) : {};
    const text = (value: unknown) => (typeof value === "string" && value ? value.slice(0, 80) : null);
    const sessionId = await openSession(host.db, caller, { name: text(client.name), version: text(client.version), protocol: version }, now);
    const serverInfo = {
      name: "frapp-console",
      title: "Frapp Console",
      version: host.release,
      websiteUrl: host.publicUrl,
      // What a client may show beside the server's name. PNG first: every client that shows icons draws one.
      icons: [
        { src: `${host.publicUrl}/assets/mark.png`, mimeType: "image/png", sizes: [`${MARK_PNG_SIZE}x${MARK_PNG_SIZE}`] },
        { src: `${host.publicUrl}/assets/mark.svg`, mimeType: "image/svg+xml", sizes: ["any"] },
      ],
    };
    return {
      status: 200,
      body: result(id, {
        protocolVersion: version,
        capabilities: { tools: { listChanged: false } },
        serverInfo,
        instructions: INSTRUCTIONS,
      }),
      sessionId,
      session: { id: sessionId, clientName: text(client.name), clientVersion: text(client.version), protocol: version, workingOn: null, branch: null, sessionLink: null, state: null },
      // The instructions are the same for every client, so the log keeps what differs.
      logged: { ...plain(), answered: { protocolVersion: version, serverInfo: { name: serverInfo.name, title: serverInfo.title, version: serverInfo.version } } },
    };
  }
  if (method === "ping") return { status: 200, body: result(id, {}), session, logged: { ...plain(), answered: {} } };
  if (method === "tools/list") {
    // A read family the owner switched off for this person is left out of their list (tool-switches.ts).
    const off = await switchedOff(host.db, caller.githubId);
    const tools = off.size ? listed.filter((one) => { const family = toolNamed(one.name)?.family; return !family || !off.has(family); }) : listed;
    return { status: 200, body: result(id, { tools }), session, logged: plain() };
  }
  if (method !== "tools/call") return refuse(200, id, METHOD_NOT_FOUND, "The console does not answer that method.", plain("invalid", "unknown_method"), session);

  const name = typeof params_.name === "string" ? params_.name : "";
  const tool = toolNamed(name);
  if (!tool) return refuse(200, id, INVALID_PARAMS, "The console has no tool by that name.", { ...plain("invalid", "unknown_tool"), tool: name.slice(0, 64) || null }, session);
  const kept = (value: unknown) => (tool.private ? withoutTexts(value) : value);
  const about = { method: named, tool: tool.name, target: tool.targetOf(params_.arguments), rpcId: id, sent: kept(params_.arguments ?? {}) };
  const began = performance.now();
  try {
    const answer = await tool.run(await host.context(caller, session, now), params_.arguments);
    // The log is handed the answer itself, not this text: secrets are blanked value by value, before a line break becomes "\n" and hides where one starts.
    const text = JSON.stringify(answer.result);
    return {
      status: 200,
      body: result(id, said(text, false, await inboxBlock(host, session, tool.name, now))),
      session,
      logged: { ...about, target: answer.target ?? about.target, outcome: "ok", reason: null, answered: kept(answer.result), toolMs: performance.now() - began },
    };
  } catch (error) {
    // Each of these is the tool's answer, which the agent reads and can act on: not a fault of the protocol.
    const toolMs = performance.now() - began;
    const reasonOf = (error as Error).message;
    // A refused call still carries the inbox: an agent whose calls are failing may be the one being told why.
    const inbox = await inboxBlock(host, session, tool.name === "check_in" ? "" : tool.name, now);
    const answer = (words: string, outcome: Outcome, reason: string): McpAnswer => ({
      status: 200,
      body: result(id, said(words, true, inbox)),
      session,
      // A refusal's words are the answer itself; a failure's cause is kept beside what the agent was told.
      logged: { ...about, outcome, reason, answered: words, error: outcome === "failed" ? reasonOf : null, toolMs },
    });
    if (error instanceof NotValid) return answer(error.message, "invalid", "not_valid");
    if (error instanceof NotAllowed) return answer(error.message, "refused", "not_allowed");
    if (error instanceof ReadOnly) return answer(error.message, "refused", "read_only");
    if (error instanceof NotReady) return answer(error.message, "refused", "not_ready");
    if (error instanceof KeyBusy) return answer(error.message, "refused", "key_busy");
    if (error instanceof KeyUnknown) return answer(error.message, "refused", "key_unknown");
    if (error instanceof NotStarted) return answer(error.message, error.failed ? "failed" : "refused", error.code);
    if (error instanceof ReadRefused) return answer(error.message, "refused", error.code);
    host.log(JSON.stringify({ event: "tool_failed", tool: tool.name, number: about.target, reason: reasonOf }));
    if (error instanceof GithubRefused) return answer(refusalWords(error), "failed", `github_${error.status}`);
    return answer("The console could not do that just now. It may not have made the change.", "failed", "error");
  }
}
