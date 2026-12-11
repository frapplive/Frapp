/**
 * The MCP gateway's reads (#7403): what web/pages/gateway.tsx draws, worked out here so every word is the server's.
 * The gateway is the address a Claude account is given, who is connected, the tools, and the log of every call
 * (call-log.ts). One call opened, in place under its row or on its own page, is `callData`.
 *
 * How other consoles do it, read before this was drawn: Vercel's runtime logs and Supabase's logs explorer open a
 * selected line into a panel of its fields and its raw JSON; Cloudflare's and Stripe's event logs open a line in place,
 * under itself. In place is what is here: it needs no second column, so it reads the same at a phone's width.
 */

import { MCP_PATH, type Connection } from "../agent-door.js";
import { isSessionId } from "../agent-talk.js";
import {
  CALLS_COUNTED,
  CALLS_KEPT_DAYS,
  DETAILS_KEPT_DAYS,
  keptValue,
  OUTCOME_SYMBOL,
  OUTCOME_WORD,
  OUTCOMES,
  TEXT_KEPT,
  type Call,
  type CallDetail,
  type CallFilter,
  type CallPage,
  type DoorSummary,
  type Outcome,
} from "../call-log.js";
import { dayIn, ZONE } from "../day.js";
import { TOOLS } from "../tools.js";
import { hrefOf } from "../work.js";
import { callPageHref, gatewayHref, type CallData, type CallFilterKey, type CallLine, type CallQuery, type CallRow, type GatewayData } from "../../web/routes.js";
import { agoInline } from "./pages.js";
import { count } from "./text.js";

/** The log's short codes, in words. One the list does not know is shown as it is. */
const REASON_WORD: Record<string, string> = {
  read_only: "the console can't write to GitHub",
  not_ready: "the console was still starting",
  key_busy: "the first call with that key was still running",
  key_unknown: "the first call with that key stopped partway",
  not_valid: "",
  not_allowed: "not an agent's to do",
  not_started: "no agent was started",
  // A start Anthropic did not make (src/starts.ts).
  no_answer: "Anthropic did not answer",
  token_unreadable: "the stored token can't be read",
  bad_address: "the stored address is not a start address",
  not_post: "not a POST",
  not_read: "did not arrive whole",
  reused: "a spent refresh token came back, so its tokens were ended",
  no_token: "no token",
  bad_token: "token not accepted",
  not_on_allowlist: "its person is off the allowlist",
  session_over: "its session had ended",
  unknown_tool: "no such tool",
  unknown_method: "no such method",
  not_json: "not JSON",
  not_a_message: "not a message",
  too_large: "too large",
  verifier: "the code's proof did not match",
  client: "the code was for another client",
  code: "code spent or expired",
  refresh_token: "refresh token spent or expired",
  ended: "connection ended",
  grant_type: "not a kind of token the console gives",
  unreadable: "unreadable",
  error: "the console failed",
};
const reasonWord = (reason: string | null) => (reason === null ? "" : (REASON_WORD[reason] ?? reason.replace(/^github_(\d+)$/, "GitHub answered $1").replace(/^http_(\d+)$/, "Anthropic answered $1")));
/** "Done", or "Refused: no such tool". */
export const outcomeWords = (call: Pick<Call, "outcome" | "reason">) => {
  const reason = reasonWord(call.reason);
  return OUTCOME_WORD[call.outcome] + (reason ? `: ${reason}` : "");
};

/** The filter the address asks for. Anything it does not recognise is dropped. */
export function parseCallFilter(query: URLSearchParams): CallFilter {
  const text = (key: CallFilterKey) => (query.get(key) ?? "").trim().slice(0, 80);
  const number = (key: CallFilterKey) => (/^\d{1,9}$/.test(text(key)) ? Number(text(key)) : undefined);
  const connection = number("connection");
  const issue = number("issue");
  const outcome = text("outcome");
  return {
    ...(text("person") ? { person: text("person") } : {}),
    ...(connection !== undefined ? { connection } : {}),
    ...(isSessionId(text("session")) ? { session: text("session") } : {}),
    ...(issue !== undefined ? { issue } : {}),
    ...(/^[a-z_]{1,64}$/.test(text("tool")) ? { tool: text("tool") } : {}),
    ...((OUTCOMES as readonly string[]).includes(outcome) ? { outcome: outcome as Outcome } : {}),
    ...(text("all") === "1" ? { everything: true } : {}),
  };
}

/** A cursor from an address: a whole number, or nothing. */
export const parseId = (text: string | null | undefined) => (text && /^\d{1,15}$/.test(text) ? Number(text) : undefined);

/** The filter as an address names it: only what was understood, so a chip never carries a word the server dropped. */
function queryOf(filter: CallFilter): CallQuery {
  return {
    ...(filter.person ? { person: filter.person } : {}),
    ...(filter.connection !== undefined ? { connection: String(filter.connection) } : {}),
    ...(filter.session ? { session: filter.session } : {}),
    ...(filter.issue !== undefined ? { issue: String(filter.issue) } : {}),
    ...(filter.tool ? { tool: filter.tool } : {}),
    ...(filter.outcome ? { outcome: filter.outcome } : {}),
    ...(filter.everything ? { all: "1" } : {}),
  };
}

const TIME = new Intl.DateTimeFormat("en-US", { timeZone: ZONE, hour: "numeric", minute: "2-digit", second: "2-digit" });
const DAY = new Intl.DateTimeFormat("en-US", { timeZone: ZONE, month: "long", day: "numeric" });
const FULL = new Intl.DateTimeFormat("en-US", { timeZone: ZONE, month: "long", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit" });

/** "2:14:07 PM" for today, "December 3, 2:14:07 PM" before it, in the owner's time zone. A log is read to the second. */
function clock(date: Date, now: Date): string {
  const time = TIME.format(date);
  return dayIn(date) === dayIn(now) ? time : `${DAY.format(date)}, ${time}`;
}

const lineOf = (call: Call, now: Date): CallLine => ({
  id: call.id,
  href: callPageHref(call.id),
  when: clock(call.at, now),
  what: call.tool ?? call.method,
  tool: call.tool !== null,
  symbol: OUTCOME_SYMBOL[call.outcome],
  word: outcomeWords(call),
  ok: call.outcome === "ok",
  ms: `${count(call.ms)} ms`,
});

export function callRow(call: Call, now: Date): CallRow {
  const number = call.target ?? call.workingOn;
  return {
    ...lineOf(call, now),
    who: call.label ? { label: call.label, title: `${call.label}, for ${call.login ?? "no one"}` } : null,
    about: number === null ? null : { number, working: call.target === null },
  };
}

export interface GatewayInput {
  publicUrl: string;
  connections: readonly Connection[];
  summary: DoorSummary;
  log: CallPage;
  filter: CallFilter;
  /** The cursor of the page shown, when it is not the newest. */
  before?: number;
  /** Who is reading: only the person a connection acts for may end it. */
  githubId: number;
  now: Date;
}

/** `GET /settings/gateway.json`. */
export function gatewayData({ publicUrl, connections, summary, log, filter, before, githubId, now }: GatewayInput): GatewayData {
  const query = queryOf(filter);
  const shown = log.rows.length;
  // The total is counted up to a ceiling; past it, it is that many or more.
  const total = log.total > CALLS_COUNTED ? `${count(CALLS_COUNTED)}+` : count(log.total);
  const newest = before === undefined;
  const choice = (key: CallFilterKey, value: string, label: string, current: string | undefined) => ({ label, href: gatewayHref(query, { [key]: current === value ? null : value }), on: current === value });
  const connection = filter.connection === undefined ? undefined : String(filter.connection);
  const labelOf = (id: number) => summary.labels.find((one) => one.id === id)?.label ?? `Connection ${id}`;
  const chip = (key: CallFilterKey, label: string) => ({ label, href: gatewayHref(query, { [key]: null }) });
  const chips = [
    ...(filter.person ? [chip("person", filter.person)] : []),
    ...(filter.connection !== undefined ? [chip("connection", labelOf(filter.connection))] : []),
    ...(filter.session ? [chip("session", "One session")] : []),
    ...(filter.issue !== undefined ? [chip("issue", `#${filter.issue}`)] : []),
    ...(filter.tool ? [chip("tool", filter.tool)] : []),
    ...(filter.outcome ? [chip("outcome", OUTCOME_WORD[filter.outcome])] : []),
    ...(filter.everything ? [chip("all", "Handshakes too")] : []),
  ];
  return {
    address: `${publicUrl}${MCP_PATH}`,
    tiles: [
      { label: "Calls today", value: count(summary.callsToday) },
      { label: "Refused or failed today", value: count(summary.refusedToday) },
      { label: "Connections used today", value: count(summary.connectionsToday) },
    ],
    tools: TOOLS.map((tool) => ({ name: tool.name, title: tool.title, kind: tool.writes ? "Writes" : "Reads", today: count(summary.byTool.get(tool.name) ?? 0), href: gatewayHref({}, { tool: tool.name }) })),
    connections: connections.map((one) => ({
      id: one.id,
      label: one.label,
      detail: `${one.login} · ${one.clientName} · ${one.lastUsedAt ? `Used ${agoInline(one.lastUsedAt, now)}` : "Not used yet"}`,
      callsHref: gatewayHref({}, { connection: String(one.id) }),
      // Ended by the person it acts for, and by nobody else.
      mayEnd: one.githubId === githubId,
    })),
    calls: {
      title: filter.everything ? "Requests" : "Calls",
      total,
      tail: log.total > shown ? `${newest ? `The newest ${count(shown)}` : count(shown)} of ${total}` : null,
      rows: log.rows.map((call) => callRow(call, now)),
      empty: Object.keys(query).length ? "No call matches." : "No calls yet.",
      olderHref: log.older === null ? null : gatewayHref(query, { before: String(log.older) }),
      newestHref: newest ? null : gatewayHref(query),
    },
    filters: [
      { title: "Person", mono: false, choices: summary.people.map((login) => choice("person", login, login, filter.person)) },
      { title: "Connection", mono: false, choices: summary.labels.map((one) => choice("connection", String(one.id), one.label, connection)) },
      { title: "Tool", mono: true, choices: TOOLS.map((tool) => choice("tool", tool.name, tool.name, filter.tool)) },
      { title: "Outcome", mono: false, choices: OUTCOMES.map((outcome) => choice("outcome", outcome, OUTCOME_WORD[outcome], filter.outcome)) },
      { title: "Show", mono: false, choices: [choice("all", "1", "Handshakes too", filter.everything ? "1" : undefined)] },
    ],
    chips,
    clearHref: chips.length ? gatewayHref({}) : null,
    issue: filter.issue === undefined ? "" : String(filter.issue),
    note: `A row is kept ${CALLS_KEPT_DAYS} days, and what a call sent and was answered ${DETAILS_KEPT_DAYS}. A token, a code or a cookie is never recorded.`,
  };
}

const bytes = (value: number) => `${count(value)} ${value === 1 ? "byte" : "bytes"}`;

function payload(title: string, text: string | null, size: number | null): CallData["payloads"][number][] {
  if (text === null) return [];
  const { value, cut } = keptValue(text, size);
  return [{ title, size: size === null ? null : bytes(size), cut: cut ? `The first ${count(TEXT_KEPT)} characters are kept` : null, text: typeof value === "string" ? value : JSON.stringify(value, null, 2) }];
}

const PART_WORD: Record<"caller" | "read" | "tool", string> = { caller: "finding the caller", read: "reading the request", tool: "the tool" };

/** `GET /settings/gateway/calls/<id>.json`: its facts, what it sent and was answered, and the calls around it in its session. */
export function callData(call: CallDetail, now: Date): CallData {
  // A handshake's own links keep handshakes shown, or they would land on a log without it.
  const shown: CallQuery = call.quiet ? { all: "1" } : {};
  const client = [call.clientName, call.clientVersion].filter(Boolean).join(" ");
  const payloads = [...payload("Sent", call.sent, call.sentBytes), ...payload("Answered", call.answered, call.answeredBytes)];
  return {
    ...lineOf(call, now),
    title: call.tool ?? call.method,
    number: count(call.id),
    at: `${FULL.format(call.at)} Eastern`,
    connection: call.label ? { label: call.label, login: call.login ?? "no one", callsHref: call.connectionId === null ? null : gatewayHref(shown, { connection: String(call.connectionId) }) } : null,
    session: call.sessionId
      ? {
          client: client || "A client that gave no name",
          protocol: call.protocol ? `MCP ${call.protocol}` : null,
          began: call.sessionStartedAt ? `began ${clock(call.sessionStartedAt, now)}` : null,
          callsHref: gatewayHref(shown, { session: call.sessionId }),
        }
      : null,
    request: { method: call.method, tool: call.tool ? { name: call.tool, href: gatewayHref({}, { tool: call.tool }) } : null, rpcId: call.rpcId === null ? null : `request id ${call.rpcId}` },
    about: call.target === null ? null : { number: call.target, href: hrefOf({ isPull: false, number: call.target }) },
    workingOn: call.workingOn === null || call.workingOn === call.target ? null : { number: call.workingOn, href: hrefOf({ isPull: false, number: call.workingOn }) },
    status: call.status === null ? null : `HTTP ${call.status}`,
    error: call.error,
    // In the order they happen, whatever order the database hands them back in.
    parts: (["caller", "read", "tool"] as const).flatMap((name) => (call.parts[name] === undefined ? [] : [`${PART_WORD[name]} ${count(Number(call.parts[name]))} ms`])),
    sizes: [...(call.requestBytes === null ? [] : [`${bytes(call.requestBytes)} sent`]), ...(call.responseBytes === null ? [] : [`${bytes(call.responseBytes)} answered`])],
    source: call.source,
    userAgent: call.userAgent,
    payloads,
    // What a tool call sent and got is gone after its keep; the row stays.
    gone: !payloads.length && call.method === "tools/call" ? `What a call sent and was answered is kept ${DETAILS_KEPT_DAYS} days.` : null,
    before: call.before.map((one) => lineOf(one, now)),
    after: call.after.map((one) => lineOf(one, now)),
  };
}
