/**
 * The call log: a row for every request that reached the agent door, with
 * what a console log is read for. Who called, from which session and client,
 * which tool, about which issue, how it ended and why, how long each part
 * took, and what was sent and what came back.
 *
 * What a tracker tool carries is already public on GitHub, which is why it
 * is recorded (owner, 2026-12-04: "record all of that"). What is never
 * recorded: a token, an Authorization header, a code, a cookie. The token
 * endpoint's form and its answer are not kept at all, only the kind of
 * grant; anything else is passed through `withoutSecrets` on its way in.
 *
 * Two tables (migrations/0005_call_log.sql): the row, which the list reads,
 * and the detail (arguments, result, error text), which is read only when
 * one call is opened and is kept a shorter time. The numbers this was sized
 * for are at the top of that migration.
 */

import type { Db } from "./db.js";
import { NOT_RECORDED, withoutSecretShapes } from "./secret-shapes.js";

/** A row is kept this long. */
export const CALLS_KEPT_DAYS = 180;
/** What a call sent and was answered is kept this long, and for no more than the newest `DETAILS_KEPT_MOST` calls. */
export const DETAILS_KEPT_DAYS = 30;
export const DETAILS_KEPT_MOST = 30_000;
/** The most of an argument list or a result that is kept, in characters. Its size in full is kept beside it. */
export const TEXT_KEPT = 16_000;
const ERROR_KEPT = 2_000;
/** The most rows one sweep removes in one statement, and how many statements it runs: a delete is never a long one. */
const SWEEP_ROWS = 5_000;
const SWEEP_TURNS = 4;

export type Outcome = "ok" | "refused" | "invalid" | "failed";
export const OUTCOMES: readonly Outcome[] = ["ok", "refused", "invalid", "failed"];
/** Each outcome in words, and the symbol it is drawn with: the gateway's (src/http/gateway-data.ts) and an agent's calls (src/http/agents-data.ts). */
export const OUTCOME_WORD: Record<Outcome, string> = { ok: "Done", refused: "Refused", invalid: "Not valid", failed: "Failed" };
export const OUTCOME_SYMBOL: Record<Outcome, "ok" | "bad" | "wt"> = { ok: "ok", refused: "bad", invalid: "wt", failed: "bad" };

/** The reasons a client's handshake gives by design: its first request has no token, it asks for a stream, it probes for a method. */
const EXPECTED_REASONS: ReadonlySet<string> = new Set(["no_token", "not_post", "unknown_method"]);

/**
 * True for a request that is a client finding its way in and went as it
 * should: the handshake, the tool list, a token traded, a ping. These are
 * kept and are out of the log's first view, which is what agents did and
 * what went wrong. A tool call is never quiet.
 */
export const isQuiet = (call: { method: string; outcome: Outcome; reason?: string | null }): boolean =>
  call.method !== "tools/call" && (call.outcome === "ok" || EXPECTED_REASONS.has(call.reason ?? ""));

const SECRET_KEY = /authorization|cookie|token(?!_type)|secret|password|verifier|^code$/i;
/**
 * What only a log needs to know: a header or a value in an address whose
 * name says it is a secret, whatever the value looks like. The name is kept
 * and the value is not.
 */
const NAMED_SECRETS: readonly [RegExp, string][] = [
  [/\b(set-cookie|cookie|authorization)(["']?\s*[:=]\s*)[^\r\n"\\]+/gi, `$1$2${NOT_RECORDED}`],
  [/\b(code|access_token|refresh_token|id_token|token|client_secret|code_verifier)=[^&\s"'#<>]+/gi, `$1=${NOT_RECORDED}`],
];

/**
 * Text with anything shaped like a secret taken out: those named above, then
 * every shape the playbook and the notes refuse (secret-shapes.ts), so what
 * one of them turned away is never kept here instead.
 */
export const withoutSecretText = (text: string): string =>
  withoutSecretShapes(
    NAMED_SECRETS.reduce((left, [shape, put]) => left.replace(shape, put), text),
    NOT_RECORDED,
  );

/**
 * A copy of what was sent or answered with anything that could let someone
 * in taken out, whatever a client chose to send: a value under a key that
 * names a secret, and anything shaped like one inside a text.
 */
export function withoutSecrets(value: unknown, depth = 0): unknown {
  if (typeof value === "string") return withoutSecretText(value);
  if (typeof value !== "object" || value === null) return value;
  if (depth > 8) return NOT_RECORDED;
  if (Array.isArray(value)) return value.map((one) => withoutSecrets(one, depth + 1));
  return Object.fromEntries(Object.entries(value).map(([key, one]) => [key, SECRET_KEY.test(key) ? NOT_RECORDED : withoutSecrets(one, depth + 1)]));
}

/** True when a kept text is the start of a longer one: `kept` cut it at `TEXT_KEPT`. */
const wasCut = (text: string, bytes: number | null): boolean => text.length >= TEXT_KEPT && (bytes ?? 0) > Buffer.byteLength(text);

/**
 * A kept text as the JSON it is, when all of it was kept and it is JSON;
 * else the text as far as it goes (a refusal's words, or a cut payload).
 */
export function keptValue(text: string, bytes: number | null): { value: unknown; cut: boolean } {
  const cut = wasCut(text, bytes);
  if (!cut) {
    try {
      return { value: JSON.parse(text) as unknown, cut };
    } catch {
      // Not JSON.
    }
  }
  return { value: text, cut };
}

/** Text as it is kept: cut to the bound, with the size of the whole. */
function kept(value: unknown): { text: string | null; bytes: number | null } {
  if (value === undefined || value === null) return { text: null, bytes: null };
  let text: string;
  try {
    text = typeof value === "string" ? value : (JSON.stringify(value) ?? "");
  } catch {
    return { text: null, bytes: null };
  }
  return { text: text.slice(0, TEXT_KEPT), bytes: Buffer.byteLength(text) };
}

/** How long each part of a call took, in milliseconds. */
interface Parts {
  /** Finding who the token belongs to. */
  caller?: number;
  /** Reading the body. */
  read?: number;
  /** The tool itself. */
  tool?: number;
}

export interface CallRecord {
  /** Who called, as far as the log names them (a `Caller` is one). */
  caller: { connectionId: number; login: string; label: string } | null;
  /** The MCP session the call was in (an `AgentSession` is one). */
  session: { id: string; clientName: string | null; clientVersion: string | null; protocol: string | null; workingOn: number | null } | null;
  method: string;
  tool?: string | null;
  target?: number | null;
  outcome: Outcome;
  reason?: string | null;
  ms: number;
  source: string | null;
  rpcId?: string | number | null;
  status?: number | null;
  requestBytes?: number | null;
  responseBytes?: number | null;
  /** What the request carried, kept after `withoutSecrets`. Never a token form. */
  sent?: unknown;
  /** What it was answered. Never a token. */
  answered?: unknown;
  error?: string | null;
  userAgent?: string | null;
  parts?: Parts;
}

export interface Call {
  id: number;
  at: Date;
  connectionId: number | null;
  login: string | null;
  label: string | null;
  sessionId: string | null;
  clientName: string | null;
  clientVersion: string | null;
  protocol: string | null;
  workingOn: number | null;
  method: string;
  tool: string | null;
  target: number | null;
  outcome: Outcome;
  reason: string | null;
  ms: number;
  source: string | null;
  quiet: boolean;
  rpcId: string | null;
  status: number | null;
  requestBytes: number | null;
  responseBytes: number | null;
}

const whole = (value: number | null | undefined) => (typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.round(value)) : null);

/** Writes one call, and returns it as the log holds it. */
export async function record(db: Db, call: CallRecord, now = new Date()): Promise<Call> {
  const row: Omit<Call, "id"> = {
    at: now,
    connectionId: call.caller?.connectionId ?? null,
    login: call.caller?.login ?? null,
    label: call.caller?.label ?? null,
    sessionId: call.session?.id ?? null,
    clientName: call.session?.clientName ?? null,
    clientVersion: call.session?.clientVersion ?? null,
    protocol: call.session?.protocol ?? null,
    workingOn: call.session?.workingOn ?? null,
    method: call.method.slice(0, 60),
    tool: call.tool?.slice(0, 64) ?? null,
    target: call.target ?? null,
    outcome: call.outcome,
    reason: call.reason?.slice(0, 60) ?? null,
    ms: whole(call.ms) ?? 0,
    source: call.source?.slice(0, 60) ?? null,
    quiet: isQuiet(call),
    rpcId: call.rpcId === undefined || call.rpcId === null ? null : String(call.rpcId).slice(0, 80),
    status: whole(call.status),
    requestBytes: whole(call.requestBytes),
    responseBytes: whole(call.responseBytes),
  };
  const sent = kept(call.sent === undefined ? undefined : withoutSecrets(call.sent));
  const answered = kept(call.answered === undefined ? undefined : withoutSecrets(call.answered));
  const error = call.error ? withoutSecretText(call.error).slice(0, ERROR_KEPT) : null;
  const userAgent = call.userAgent?.slice(0, 300) ?? null;
  const parts = call.parts ? Object.fromEntries(Object.entries(call.parts).flatMap(([name, ms]) => (whole(ms as number) === null ? [] : [[name, whole(ms as number)]]))) : {};
  const hasDetail = sent.text !== null || answered.text !== null || error !== null || userAgent !== null || Object.keys(parts).length > 0;
  const { rows } = await db.query<{ id: string | number }>(
    "with made as (insert into console.agent_calls (at, connection_id, github_login, label, session_id, client_name, client_version, protocol_version, working_on, method, tool, target, outcome, reason, ms, source, quiet, rpc_id, http_status, request_bytes, response_bytes) " +
      "values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21) returning id), " +
      "detail as (insert into console.agent_call_details (call_id, at, arguments, arguments_bytes, result, result_bytes, error, user_agent, parts) " +
      "select id, $1, $23, $24, $25, $26, $27, $28, $29::jsonb from made where $22::boolean) " +
      "select id from made",
    [
      row.at,
      row.connectionId,
      row.login,
      row.label,
      row.sessionId,
      row.clientName,
      row.clientVersion,
      row.protocol,
      row.workingOn,
      row.method,
      row.tool,
      row.target,
      row.outcome,
      row.reason,
      row.ms,
      row.source,
      row.quiet,
      row.rpcId,
      row.status,
      row.requestBytes,
      row.responseBytes,
      hasDetail,
      sent.text,
      sent.bytes,
      answered.text,
      answered.bytes,
      error,
      userAgent,
      JSON.stringify(parts),
    ],
  );
  return { id: Number(rows[0]?.id), ...row };
}

export interface CallFilter {
  person?: string;
  connection?: number;
  /** A connection's name: every connection that has carried it. */
  label?: string;
  session?: string;
  /** The issue or pull request: one the call was about, or one the agent was working on. */
  issue?: number;
  tool?: string;
  outcome?: Outcome;
  /** Calls made at or after this moment. */
  since?: Date;
  /** With this, every request is shown; without, what agents did and what went wrong. */
  everything?: boolean;
}

interface CallRow {
  id: string | number;
  at: Date | string;
  connection_id: string | number | null;
  github_login: string | null;
  label: string | null;
  session_id: string | null;
  client_name: string | null;
  client_version: string | null;
  protocol_version: string | null;
  working_on: number | null;
  method: string;
  tool: string | null;
  target: number | null;
  outcome: Outcome;
  reason: string | null;
  ms: number;
  source: string | null;
  quiet: boolean;
  rpc_id: string | null;
  http_status: number | null;
  request_bytes: number | null;
  response_bytes: number | null;
}

/** The columns of a row, named, so the list never reads more than it shows. */
const COLUMNS =
  "id, at, connection_id, github_login, label, session_id, client_name, client_version, protocol_version, working_on, method, tool, target, outcome, reason, ms, source, quiet, rpc_id, http_status, request_bytes, response_bytes";

const toCall = (row: CallRow): Call => ({
  id: Number(row.id),
  at: new Date(row.at),
  connectionId: row.connection_id === null ? null : Number(row.connection_id),
  login: row.github_login,
  label: row.label,
  sessionId: row.session_id,
  clientName: row.client_name,
  clientVersion: row.client_version,
  protocol: row.protocol_version,
  workingOn: row.working_on,
  method: row.method,
  tool: row.tool,
  target: row.target,
  outcome: row.outcome,
  reason: row.reason,
  ms: Number(row.ms),
  source: row.source,
  quiet: row.quiet,
  rpcId: row.rpc_id,
  status: row.http_status === null ? null : Number(row.http_status),
  requestBytes: row.request_bytes === null ? null : Number(row.request_bytes),
  responseBytes: row.response_bytes === null ? null : Number(row.response_bytes),
});

/** True when a call passes a filter: the same rule `calls` asks of the database, for a call that has just been made. */
export function matches(call: Call, filter: CallFilter): boolean {
  if (!filter.everything && call.quiet) return false;
  if (filter.person && call.login !== filter.person) return false;
  if (filter.connection !== undefined && call.connectionId !== filter.connection) return false;
  if (filter.label && call.label !== filter.label) return false;
  if (filter.session && call.sessionId !== filter.session) return false;
  if (filter.issue !== undefined && call.target !== filter.issue && call.workingOn !== filter.issue) return false;
  if (filter.tool && call.tool !== filter.tool) return false;
  if (filter.outcome && call.outcome !== filter.outcome) return false;
  if (filter.since && call.at < filter.since) return false;
  return true;
}

function conditionOf(filter: CallFilter): { where: string[]; values: unknown[] } {
  const where: string[] = [];
  const values: unknown[] = [];
  const add = (sql: string, value: unknown) => {
    values.push(value);
    where.push(sql.replaceAll("?", `$${values.length}`));
  };
  if (!filter.everything) where.push("not quiet");
  if (filter.person) add("github_login = ?", filter.person);
  if (filter.connection !== undefined) add("connection_id = ?", filter.connection);
  // The name is written on the row, but only the connection's id is indexed; the connections are a short table.
  if (filter.label) add("connection_id in (select id from console.agent_connections where label = ?)", filter.label);
  if (filter.session) add("session_id = ?", filter.session);
  if (filter.issue !== undefined) add("(target = ? or working_on = ?)", filter.issue);
  if (filter.tool) add("tool = ?", filter.tool);
  if (filter.outcome) add("outcome = ?", filter.outcome);
  // A moment is turned into the id of the first call at or after it, which the index on `at` finds,
  // so the list still walks one index by id and stops where the moment does.
  if (filter.since) add("id >= coalesce((select id from console.agent_calls where at >= ? order by at, id limit 1), 9223372036854775807)", filter.since);
  return { where, values };
}

const CALL_ROWS = 100;
const CALL_ROWS_MOST = 500;
/** The most calls a filter's total is counted to. A total above it means "this many or more". */
export const CALLS_COUNTED = 10_000;

export interface CallPage {
  rows: Call[];
  /** How many pass the filter in all, counted to `CALLS_COUNTED`. */
  total: number;
  /** The cursor for the next page of older calls, or null at the log's end. */
  older: number | null;
}

/** One page of the calls that pass a filter, newest first. `before` is the cursor a page before this one gave. */
export async function calls(db: Db, filter: CallFilter = {}, { before, limit = CALL_ROWS, counted = true }: { before?: number; limit?: number; counted?: boolean } = {}): Promise<CallPage> {
  const { where, values } = conditionOf(filter);
  const all = where.length ? `where ${where.join(" and ")}` : "";
  const paged = [...where, ...(before === undefined ? [] : [`id < $${values.length + 1}`])];
  const size = Math.max(1, Math.min(limit, CALL_ROWS_MOST));
  const [{ rows }, total] = await Promise.all([
    // One more than the page, to know whether there is an older one.
    db.query<CallRow>(
      `select ${COLUMNS} from console.agent_calls ${paged.length ? `where ${paged.join(" and ")}` : ""} order by id desc limit ${size + 1}`,
      before === undefined ? values : [...values, before],
    ),
    // Counted up to a ceiling: past it the page says "or more", and the log is never read to its end for a number.
    counted
      ? db.query<{ n: string | number }>(`select count(*) as n from (select 1 from console.agent_calls ${all} limit ${CALLS_COUNTED + 1}) counted`, values).then((answer) => Number(answer.rows[0]?.n ?? 0))
      : Promise.resolve(0),
  ]);
  const page = rows.slice(0, size).map(toCall);
  return { rows: page, total, older: rows.length > size ? (page.at(-1)?.id ?? null) : null };
}

/** The calls after a given one, oldest first: what a page that was away catches up on. */
/** The newest call's id, 0 for an empty log: where a page drawn now starts listening from, whatever its filter shows. */
export async function newestCallId(db: Db): Promise<number> {
  const { rows } = await db.query<{ id: string | number | null }>("select max(id) as id from console.agent_calls");
  return Number(rows[0]?.id ?? 0);
}

export async function callsAfter(db: Db, after: number, limit: number): Promise<Call[]> {
  const { rows } = await db.query<CallRow>(`select ${COLUMNS} from console.agent_calls where id > $1 order by id limit ${Math.max(1, Math.min(limit, CALL_ROWS_MOST)) + 1}`, [after]);
  return rows.map(toCall);
}

/** One call with everything recorded about it. */
export interface CallDetail extends Call {
  /** What was sent, cut to `TEXT_KEPT` characters, and its size in full. Null when nothing was kept, or its keep has passed. */
  sent: string | null;
  sentBytes: number | null;
  answered: string | null;
  answeredBytes: number | null;
  error: string | null;
  userAgent: string | null;
  parts: Parts;
  /** False when the detail was removed at the end of its keep (or the call had none). */
  hasDetail: boolean;
  /** When its session began, where the session is still known. */
  sessionStartedAt: Date | null;
  /** The calls just before and just after it in the same session, oldest first. */
  before: Call[];
  after: Call[];
}

const NEIGHBOURS = 3;

export async function callDetail(db: Db, id: number): Promise<CallDetail | null> {
  const { rows } = await db.query<
    CallRow & { arguments: string | null; arguments_bytes: number | null; result: string | null; result_bytes: number | null; error: string | null; user_agent: string | null; parts: Parts | null; detail_of: string | number | null }
  >(
    `select ${COLUMNS.split(", ")
      .map((column) => `c.${column}`)
      .join(", ")}, d.call_id as detail_of, d.arguments, d.arguments_bytes, d.result, d.result_bytes, d.error, d.user_agent, d.parts ` +
      "from console.agent_calls c left join console.agent_call_details d on d.call_id = c.id where c.id = $1",
    [id],
  );
  const row = rows[0];
  if (!row) return null;
  const call = toCall(row);
  const none = Promise.resolve({ rows: [] as CallRow[] });
  const [before, after, session] = await Promise.all([
    call.sessionId ? db.query<CallRow>(`select ${COLUMNS} from console.agent_calls where session_id = $1 and id < $2 order by id desc limit ${NEIGHBOURS}`, [call.sessionId, id]) : none,
    call.sessionId ? db.query<CallRow>(`select ${COLUMNS} from console.agent_calls where session_id = $1 and id > $2 order by id limit ${NEIGHBOURS}`, [call.sessionId, id]) : none,
    call.sessionId ? db.query<{ started_at: Date | string }>("select started_at from console.agent_sessions where id = $1", [call.sessionId]) : Promise.resolve({ rows: [] as { started_at: Date | string }[] }),
  ]);
  return {
    ...call,
    sent: row.arguments,
    sentBytes: row.arguments_bytes,
    answered: row.result,
    answeredBytes: row.result_bytes,
    error: row.error,
    userAgent: row.user_agent,
    parts: row.parts ?? {},
    hasDetail: row.detail_of !== null,
    sessionStartedAt: session.rows[0] ? new Date(session.rows[0].started_at) : null,
    before: before.rows.map(toCall).reverse(),
    after: after.rows.map(toCall),
  };
}

export interface DoorSummary {
  /** Since midnight in the owner's time zone. */
  callsToday: number;
  refusedToday: number;
  connectionsToday: number;
  /** How many times each tool was called today. */
  byTool: Map<string, number>;
  /** What the filter offers: the people who have connected, and their connections, ended ones included. */
  people: string[];
  labels: { id: number; label: string }[];
}

/** True for a call the "Refused or failed" count takes: one that did not end well and was not a client's handshake. */
export const countsAsRefused = (call: Pick<Call, "outcome" | "quiet">) => call.outcome !== "ok" && !call.quiet;

export async function doorSummary(db: Db, since: Date): Promise<DoorSummary> {
  const [{ rows: today }, { rows: tools }, { rows: who }] = await Promise.all([
    // Today's rows only, which the index on `at` finds: the days behind them are not read to draw the page.
    db.query<{ calls: string | number; refused: string | number; connections: string | number }>(
      "select count(*) filter (where method = 'tools/call') as calls, " +
        // A handshake's own refusals (no token yet, a stream asked for, a method probed) are quiet, and are not counted.
        "count(*) filter (where outcome <> 'ok' and not quiet) as refused, " +
        "count(distinct connection_id) filter (where connection_id is not null) as connections from console.agent_calls where at >= $1",
      [since],
    ),
    db.query<{ tool: string; today: string | number }>("select tool, count(*) as today from console.agent_calls where at >= $1 and method = 'tools/call' and tool is not null group by tool", [since]),
    // Who the log can hold is who has connected: a short table, read whole.
    db.query<{ id: string | number; github_login: string; label: string }>("select id, github_login, label from console.agent_connections order by label, id"),
  ]);
  return {
    callsToday: Number(today[0]?.calls ?? 0),
    refusedToday: Number(today[0]?.refused ?? 0),
    connectionsToday: Number(today[0]?.connections ?? 0),
    byTool: new Map(tools.map((row) => [row.tool, Number(row.today)])),
    people: [...new Set(who.map((row) => row.github_login))].sort(),
    labels: who.map((row) => ({ id: Number(row.id), label: row.label })),
  };
}

/**
 * Removes what is past its keep: details after `DETAILS_KEPT_DAYS` or beyond
 * the newest `DETAILS_KEPT_MOST`, rows after `CALLS_KEPT_DAYS`. Each delete
 * takes a bounded number of rows by an index, so none is a long one; what a
 * sweep leaves, the next hour's takes.
 */
export async function sweepCalls(db: Db, now = new Date()): Promise<void> {
  const some = async (sql: string, values: unknown[]) => {
    for (let turn = 0; turn < SWEEP_TURNS; turn += 1) {
      const { rows } = await db.query<{ n: string | number }>(`with gone as (${sql} returning 1) select count(*) as n from gone`, values);
      if (Number(rows[0]?.n ?? 0) < SWEEP_ROWS) return;
    }
  };
  await some(`delete from console.agent_call_details where call_id in (select call_id from console.agent_call_details where at < $1 order by at limit ${SWEEP_ROWS})`, [
    new Date(now.getTime() - DETAILS_KEPT_DAYS * 86_400_000),
  ]);
  await some(
    "delete from console.agent_call_details where call_id in (select call_id from console.agent_call_details " +
      `where call_id <= (select call_id from console.agent_call_details order by call_id desc offset ${DETAILS_KEPT_MOST} limit 1) order by call_id limit ${SWEEP_ROWS})`,
    [],
  );
  await some(`delete from console.agent_calls where id in (select id from console.agent_calls where at < $1 order by at limit ${SWEEP_ROWS})`, [new Date(now.getTime() - CALLS_KEPT_DAYS * 86_400_000)]);
}
