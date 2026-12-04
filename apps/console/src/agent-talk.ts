/**
 * How agents talk through the console: notes left on an issue or an epic,
 * messages from one agent (or a person) to another, the inbox a session is
 * handed, and who is on what.
 *
 * Nothing can push a message into a running Claude session. So a message
 * waits in the console, and the session it is for hears it the next time it
 * calls any tool: the MCP layer (agent-mcp.ts) asks `inboxFor` after every
 * call and adds what is unread to the answer.
 *
 * These rows hold what was written, which the call log never does. They
 * never hold a token or a secret: `readText` refuses a text that looks like
 * one before it is stored.
 */

import { agentsSeen, type Caller, type SeenAgent } from "./agent-door.js";
import type { Db } from "./db.js";
import { NotValid } from "./github-act.js";
import { item as readItem, type Linked } from "./work.js";

export const NOTE_KINDS = ["progress", "question", "finding", "handoff"] as const;
export type NoteKind = (typeof NOTE_KINDS)[number];

/** The most one note or message holds. */
export const TEXT_MOST = 4_000;
/** Notes and messages older than this are removed, as the call log's rows are. */
const TALK_KEPT_DAYS = 180;
/** How long a session counts as at work after its last call. */
export const AGENTS_SEEN_HOURS = 24;
/** A message left for "the agent on an issue" is handed to a session that starts on it up to this long after. */
const ISSUE_MESSAGE_DAYS = 14;
/** A message to a connection is handed to its sessions at work then, and to one that starts within this long after. */
const CONNECTION_MESSAGE_DAYS = 1;
/** How many unread messages ride along on an ordinary answer, and how much of each. */
const PEEK_MOST = 3;
const PEEK_TEXT = 300;
/** The most messages handed over at once. The rest stay unread for the next call. */
const HANDED_MOST = 50;

/** Shapes a token or a key has. A text holding one is refused: these tables are read by every agent. */
const SECRET_SHAPES: readonly RegExp[] = [
  /\bgh[pousr]_[A-Za-z0-9]{30,}/,
  /\bgithub_pat_[A-Za-z0-9_]{30,}/,
  /\bsk-[A-Za-z0-9_-]{24,}/,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bsb_secret_[A-Za-z0-9_-]{10,}/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\beyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{10,}/,
  /\bBearer\s+[A-Za-z0-9._~+/-]{30,}/i,
];

/** What was typed, as it is stored: trimmed, bounded, and never something shaped like a secret. */
export function readText(text: string): string {
  const said = text.replace(/\r\n?/g, "\n").trim();
  if (!said) throw new NotValid("Nothing was written.");
  if (said.length > TEXT_MOST) throw new NotValid(`That is too long: the most is ${TEXT_MOST.toLocaleString("en-US")} characters.`);
  if (SECRET_SHAPES.some((shape) => shape.test(said))) throw new NotValid("That looks like it holds a token or a key. Nothing was saved. Say where the secret lives, never its value.");
  return said;
}

/** Who wrote a note or a message: a person, and the connection and session when an agent wrote it for them. */
export interface Writer {
  login: string;
  connectionId: number | null;
  label: string | null;
  sessionId: string | null;
}

export const writerOf = (caller: Caller, sessionId: string | null): Writer => ({ login: caller.login, connectionId: caller.connectionId, label: caller.label, sessionId });

type Stamp = Date | string;

// ── Notes ────────────────────────────────────────────────────────────────────

export interface Note {
  id: number;
  at: Date;
  issue: number;
  kind: NoteKind;
  text: string;
  login: string;
  /** The connection's name when an agent wrote it; null for a person's own note. */
  label: string | null;
  sessionId: string | null;
}

interface NoteRow {
  id: string | number;
  at: Stamp;
  issue: number;
  kind: NoteKind;
  body: string;
  github_login: string;
  label: string | null;
  session_id: string | null;
}

const toNote = (row: NoteRow): Note => ({
  id: Number(row.id),
  at: new Date(row.at),
  issue: row.issue,
  kind: row.kind,
  text: row.body,
  login: row.github_login,
  label: row.label,
  sessionId: row.session_id,
});

export async function postNote(db: Db, writer: Writer, said: { issue: number; kind: NoteKind; text: string }, now = new Date()): Promise<number> {
  const { rows } = await db.query<{ id: string | number }>(
    "insert into console.agent_notes (at, issue, kind, body, github_login, connection_id, label, session_id) values ($1, $2, $3, $4, $5, $6, $7, $8) returning id",
    [now, said.issue, said.kind, readText(said.text), writer.login, writer.connectionId, writer.label, writer.sessionId],
  );
  return Number(rows[0]?.id);
}

/** An issue and every issue under it, at any depth. */
export async function underEpic(db: Db, epic: number): Promise<number[]> {
  const { rows } = await db.query<{ number: number }>(
    "with recursive tree as (select $1::int as number union select i.number from console.github_items i join tree t on i.parent_number = t.number where not i.is_pull) select number from tree",
    [epic],
  );
  return rows.map((row) => row.number);
}

export interface NoteFilter {
  /** Notes on any of these issues. */
  issues?: readonly number[];
  session?: string;
  since?: Date;
  kind?: NoteKind;
}

/** The newest notes that pass a filter, newest first. */
export async function notes(db: Db, filter: NoteFilter = {}, limit = 30): Promise<Note[]> {
  const where: string[] = [];
  const values: unknown[] = [];
  const add = (sql: string, value: unknown) => {
    values.push(value);
    where.push(sql.replace("?", `$${values.length}`));
  };
  if (filter.issues) add("issue = any(?::int[])", [...filter.issues]);
  if (filter.session) add("session_id = ?", filter.session);
  if (filter.since) add("at >= ?", filter.since);
  if (filter.kind) add("kind = ?", filter.kind);
  const { rows } = await db.query<NoteRow>(
    `select id, at, issue, kind, body, github_login, label, session_id from console.agent_notes ${where.length ? `where ${where.join(" and ")}` : ""} order by id desc limit ${Math.max(1, Math.min(limit, 100))}`,
    values,
  );
  return rows.map(toNote);
}

// ── Messages ─────────────────────────────────────────────────────────────────

/** Who a message is for. Exactly one. */
export type Addressee = { session: string } | { issue: number } | { connection: { id: number; label: string } } | { login: string };

export interface Message {
  id: number;
  at: Date;
  text: string;
  about: number | null;
  fromLogin: string;
  /** The sending connection's name; null when a person wrote it from a page. */
  fromLabel: string | null;
  fromSessionId: string | null;
  toSessionId: string | null;
  toIssue: number | null;
  toLabel: string | null;
  toLogin: string | null;
  replyTo: number | null;
  /** When the session asked about was handed it; null while it has not been. Only set by a read for one session. */
  readAt: Date | null;
}

interface MessageRow {
  id: string | number;
  at: Stamp;
  body: string;
  about: number | null;
  from_login: string;
  from_label: string | null;
  from_session_id: string | null;
  to_session_id: string | null;
  to_issue: number | null;
  to_label: string | null;
  to_login: string | null;
  reply_to: string | number | null;
  read_at?: Stamp | null;
}

const MESSAGE_COLUMNS = "m.id, m.at, m.body, m.about, m.from_login, m.from_label, m.from_session_id, m.to_session_id, m.to_issue, m.to_label, m.to_login, m.reply_to";

const toMessage = (row: MessageRow): Message => ({
  id: Number(row.id),
  at: new Date(row.at),
  text: row.body,
  about: row.about,
  fromLogin: row.from_login,
  fromLabel: row.from_label,
  fromSessionId: row.from_session_id,
  toSessionId: row.to_session_id,
  toIssue: row.to_issue,
  toLabel: row.to_label,
  toLogin: row.to_login,
  replyTo: row.reply_to === null ? null : Number(row.reply_to),
  readAt: row.read_at ? new Date(row.read_at) : null,
});

/**
 * Whether message `m` is for session `s`: sent to it, to the issue it is
 * checked in on, or to its connection. Never its own. A message left for an
 * issue waits two weeks for whoever picks the issue up; one to a connection
 * is for the sessions at work around then, not for every later one.
 */
const FOR_SESSION =
  "m.from_session_id is distinct from s.id and (" +
  "m.to_session_id = s.id " +
  `or (m.to_issue = s.working_on and m.at >= s.started_at - interval '${ISSUE_MESSAGE_DAYS} days') ` +
  `or (m.to_connection_id = s.connection_id and m.at >= s.started_at - interval '${CONNECTION_MESSAGE_DAYS} days'))`;

const UNREAD = `${FOR_SESSION} and not exists (select 1 from console.agent_message_reads r where r.message_id = m.id and r.session_id = s.id)`;

/** How many sessions at work now a message to this addressee reaches. */
async function hearingNow(db: Db, to: Addressee, fromSession: string | null, now: Date): Promise<number> {
  if ("login" in to) return 0;
  const since = new Date(now.getTime() - AGENTS_SEEN_HOURS * 3_600_000);
  const [condition, value] = "session" in to ? ["s.id = $2", to.session] : "issue" in to ? ["s.working_on = $2", to.issue] : ["s.connection_id = $2", to.connection.id];
  const { rows } = await db.query<{ n: string | number }>(`select count(*) as n from console.agent_sessions s where s.last_seen_at >= $1 and ${condition} and s.id is distinct from $3::text`, [since, value, fromSession]);
  return Number(rows[0]?.n ?? 0);
}

export async function sendMessage(
  db: Db,
  writer: Writer,
  to: Addressee,
  said: { text: string; about?: number | null; replyTo?: number | null },
  now = new Date(),
): Promise<{ id: number; hearingNow: number }> {
  const { rows } = await db.query<{ id: string | number }>(
    "insert into console.agent_messages (at, body, about, from_login, from_connection_id, from_label, from_session_id, to_session_id, to_issue, to_connection_id, to_login, to_label, reply_to) " +
      // A message to one session keeps the name of that session's connection, so the row says who it was for.
      "values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, coalesce($12, (select c.label from console.agent_sessions s join console.agent_connections c on c.id = s.connection_id where s.id = $8)), $13) returning id",
    [
      now,
      readText(said.text),
      said.about ?? ("issue" in to ? to.issue : null),
      writer.login,
      writer.connectionId,
      writer.label,
      writer.sessionId,
      "session" in to ? to.session : null,
      "issue" in to ? to.issue : null,
      "connection" in to ? to.connection.id : null,
      "login" in to ? to.login : null,
      "connection" in to ? to.connection.label : null,
      said.replyTo ?? null,
    ],
  );
  return { id: Number(rows[0]?.id), hearingNow: await hearingNow(db, to, writer.sessionId, now) };
}

/** The connection a name stands for. Two people can each have an "Account A", so the person can be named too. */
export async function connectionNamed(db: Db, label: string, login?: string): Promise<{ id: number; label: string } | { problem: string }> {
  const { rows } = await db.query<{ id: string | number; label: string; github_login: string }>(
    "select id, label, github_login from console.agent_connections where revoked_at is null and lower(label) = lower($1) and ($2::text is null or lower(github_login) = lower($2)) order by id",
    [label.trim(), login?.trim() || null],
  );
  if (rows.length === 0) return { problem: `No connection is named "${label.trim().slice(0, 40)}". list_agents shows the names in use.` };
  if (rows.length > 1) return { problem: `More than one connection is named "${rows[0]?.label}": say whose with "acting_for" (${rows.map((row) => row.github_login).join(", ")}).` };
  return { id: Number(rows[0]?.id), label: rows[0]?.label ?? label };
}

/** Where an answer to a message goes: back to the session that sent it, or to the person who wrote it from a page. */
export async function answerTo(db: Db, id: number, sessionId: string): Promise<{ to: Addressee; about: number | null } | null> {
  // Only a message this session could have been handed can be answered by it.
  const { rows } = await db.query<{ from_session_id: string | null; from_login: string; about: number | null }>(
    `select m.from_session_id, m.from_login, m.about from console.agent_messages m join console.agent_sessions s on s.id = $2 where m.id = $1 and ${FOR_SESSION}`,
    [id, sessionId],
  );
  const row = rows[0];
  if (!row) return null;
  return { to: row.from_session_id ? { session: row.from_session_id } : { login: row.from_login }, about: row.about };
}

/** What a session has not been handed yet: how many, and the oldest of them first (or the newest, when asked). */
async function unread(db: Db, sessionId: string, limit = HANDED_MOST, newestFirst = false): Promise<{ total: number; messages: Message[] }> {
  const from = `console.agent_messages m join console.agent_sessions s on s.id = $1 where ${UNREAD}`;
  const [{ rows }, { rows: counted }] = await Promise.all([
    db.query<MessageRow>(`select ${MESSAGE_COLUMNS} from ${from} order by m.id ${newestFirst ? "desc" : ""} limit ${Math.max(1, Math.min(limit, HANDED_MOST))}`, [sessionId]),
    db.query<{ n: string | number }>(`select count(*) as n from ${from}`, [sessionId]),
  ]);
  return { total: Number(counted[0]?.n ?? 0), messages: rows.map(toMessage) };
}

/** Hands a session its unread messages, oldest first, and marks them handed. `left` is how many more are still waiting. */
export async function takeInbox(db: Db, sessionId: string, now = new Date()): Promise<{ messages: Message[]; left: number }> {
  const { total, messages } = await unread(db, sessionId);
  if (messages.length > 0) {
    await db.query("insert into console.agent_message_reads (message_id, session_id, read_at) select unnest($1::bigint[]), $2, $3 on conflict do nothing", [messages.map((message) => message.id), sessionId, now]);
  }
  return { messages, left: total - messages.length };
}

/** A message as an agent is handed it. */
export const handed = (message: Message, most = TEXT_MOST) => ({
  id: message.id,
  from: message.fromLabel ?? message.fromLogin,
  from_a_person: message.fromLabel === null,
  acting_for: message.fromLogin,
  to: message.toSessionId ? "you" : message.toIssue !== null ? `the agent on #${message.toIssue}` : (message.toLabel ?? "you"),
  about: message.about,
  at: message.at.toISOString(),
  text: message.text.length > most ? message.text.slice(0, most) : message.text,
  ...(message.text.length > most ? { cut_at: most } : {}),
  ...(message.replyTo !== null ? { answers: message.replyTo } : {}),
});

/**
 * What rides along on a tool's answer, for the session that called: nothing
 * when nothing is unread; a count and the newest few, cut short, on an
 * ordinary call; and all of it, marked handed, on `check_in`. `read_inbox`
 * answers for itself.
 */
export async function inboxFor(db: Db, sessionId: string, tool: string, now = new Date()): Promise<Record<string, unknown> | null> {
  if (tool === "read_inbox") return null;
  if (tool === "check_in") {
    const { messages, left } = await takeInbox(db, sessionId, now);
    if (messages.length === 0) return null;
    return {
      console_inbox: {
        handed_over: messages.length,
        ...(left > 0 ? { still_unread: left, read_with: "read_inbox" } : {}),
        answer_with: 'send_message with "reply_to" set to a message\'s id',
        messages: messages.map((message) => handed(message)),
      },
    };
  }
  const { total, messages } = await unread(db, sessionId, PEEK_MOST, true);
  if (total === 0) return null;
  return {
    console_inbox: {
      unread: total,
      read_with: "read_inbox",
      newest: messages.map((message) => handed(message, PEEK_TEXT)),
    },
  };
}

/** The messages to and from one session, newest first, each with when the session was handed it. */
export async function conversation(db: Db, sessionId: string, limit = 50): Promise<Message[]> {
  const { rows } = await db.query<MessageRow>(
    `select ${MESSAGE_COLUMNS}, r.read_at from console.agent_messages m join console.agent_sessions s on s.id = $1 ` +
      "left join console.agent_message_reads r on r.message_id = m.id and r.session_id = s.id " +
      `where m.from_session_id = s.id or (${FOR_SESSION}) order by m.id desc limit ${Math.max(1, Math.min(limit, 200))}`,
    [sessionId],
  );
  return rows.map(toMessage);
}

// ── Who is on what ───────────────────────────────────────────────────────────

/** An agent with what the console's copy of GitHub knows of its work. */
export interface WorkingAgent extends SeenAgent {
  startedAt: Date | null;
  /** What it checked in on, as the copy holds it. */
  work: Linked | null;
  /** The epic above that issue, or the issue itself when it is an epic. */
  epic: Linked | null;
  /** The pull request for the issue: the open one, or else the newest. */
  pull: Linked | null;
}

/** The most different issues whose details are read for one page of agents. */
const WORK_READ_MOST = 40;

async function withWork(db: Db, seen: readonly (SeenAgent & { startedAt?: Date | null })[]): Promise<WorkingAgent[]> {
  const numbers = [...new Set(seen.flatMap((agent) => (agent.workingOn === null ? [] : [agent.workingOn])))].slice(0, WORK_READ_MOST);
  // The same reader an issue's page uses, so an agent's issue, epic and pull request are told by one rule.
  const items = new Map((await Promise.all(numbers.map((number) => readItem(db, number)))).flatMap((found) => (found ? [[found.number, found] as const] : [])));
  return seen.map((agent) => {
    const found = agent.workingOn === null ? undefined : items.get(agent.workingOn);
    const self: Linked | null = found ? { number: found.number, title: found.title, isPull: found.isPull, state: found.state } : null;
    const pulls = found && !found.isPull ? found.linked : [];
    return {
      ...agent,
      startedAt: agent.startedAt ?? null,
      work: self,
      epic: found ? (found.epic ?? (found.children.length > 0 ? self : null)) : null,
      pull: found?.isPull ? self : (pulls.find((pull) => pull.state === "open" || pull.state === "draft") ?? pulls[0] ?? null),
    };
  });
}

/** Every agent seen lately, newest call first. */
export async function agentsAtWork(db: Db, now: Date, hours = AGENTS_SEEN_HOURS): Promise<WorkingAgent[]> {
  return withWork(db, await agentsSeen(db, new Date(now.getTime() - hours * 3_600_000)));
}

/** The agents at work on any of these issues. */
export async function agentsOn(db: Db, issues: readonly number[], now: Date): Promise<WorkingAgent[]> {
  const on = new Set(issues);
  const seen = await agentsSeen(db, new Date(now.getTime() - AGENTS_SEEN_HOURS * 3_600_000));
  return withWork(db, seen.filter((agent) => agent.workingOn !== null && on.has(agent.workingOn)));
}

/** One session by its id, however long ago it last called. */
export async function agentById(db: Db, id: string): Promise<WorkingAgent | null> {
  if (!/^[A-Za-z0-9_-]{43}$/.test(id)) return null;
  const { rows } = await db.query<{
    id: string;
    client_name: string | null;
    working_on: number | null;
    branch: string | null;
    session_link: string | null;
    state: string | null;
    started_at: Stamp;
    last_seen_at: Stamp;
    checked_in_at: Stamp | null;
    github_login: string;
    label: string;
  }>(
    "select s.id, s.client_name, s.working_on, s.branch, s.session_link, s.state, s.started_at, s.last_seen_at, s.checked_in_at, c.github_login, c.label " +
      "from console.agent_sessions s join console.agent_connections c on c.id = s.connection_id where s.id = $1",
    [id],
  );
  const row = rows[0];
  if (!row) return null;
  const [agent] = await withWork(db, [
    {
      id: row.id,
      clientName: row.client_name,
      workingOn: row.working_on,
      branch: row.branch,
      sessionLink: row.session_link,
      state: row.state,
      title: null,
      login: row.github_login,
      label: row.label,
      lastSeenAt: new Date(row.last_seen_at),
      checkedInAt: row.checked_in_at ? new Date(row.checked_in_at) : null,
      startedAt: new Date(row.started_at),
    },
  ]);
  return agent ?? null;
}

/** Removes notes and messages past their keep. */
export async function sweepTalk(db: Db, now = new Date()): Promise<void> {
  const old = new Date(now.getTime() - TALK_KEPT_DAYS * 86_400_000);
  await db.query("delete from console.agent_notes where at < $1", [old]);
  await db.query("delete from console.agent_messages where at < $1", [old]);
  await db.query("delete from console.agent_message_reads where read_at < $1", [old]);
}
