/**
 * The Hub's channels (#6866): the messages people wrote in a channel, and
 * the replies agents wrote under them. A message that asked `@Claude` had an
 * agent started in a Claude account to answer under it (starts.ts, kind
 * `answer`). Replies are one level deep.
 *
 * There is one channel, `dev`. These rows hold what was written, so
 * `readText` refuses a text shaped like a token or a key before it is
 * stored. Nothing here reads GitHub or the members' data.
 *
 * The Hub is off (#7172, `HUB_ENABLED` in hub-switch.ts) and its page is
 * gone (#7179), so no person writes here now. The tables stay, and so does
 * what the agents' tools (tools-hub.ts) and the start queue (queue.ts) read
 * and write.
 */

import { readText } from "./agent-talk.js";
import type { Db } from "./db.js";
import { NotValid } from "./github-act.js";

/** How many top-level messages a channel shows, newest last. */
const CHANNEL_MESSAGES = 50;

/** Who wrote a message: a person on a page, or an agent for its person. */
export type Author = { githubId: number; login: string } | { login: string; connectionId: number; label: string; sessionId: string | null };

export interface HubMessage {
  id: number;
  channel: string;
  text: string;
  replyTo: number | null;
  /** The person who wrote it, by GitHub id; null for an agent. */
  githubId: number | null;
  login: string;
  /** The connection's name when an agent wrote it, else null: a person. */
  label: string | null;
  at: Date;
  /** For a message that asked `@Claude`: the start made for it, or why none was. */
  answer: { startId: number | null; problem: string | null } | null;
  /** For an agent's answer (#7024): what the asker has to decide or do, at most three lines; null when it named none, and on a person's message. */
  needsYou: string[] | null;
  /** For an agent's answer: the rest of it; null when there is none. */
  details: string | null;
  /** For an agent's answer: the answer start it was written for; null on a person's message. */
  startId: number | null;
  /** On a person's follow-up (part 2 of #7024): the message whose answer it follows, answered without `@Claude`; else null. */
  follows: number | null;
  /** For an agent's answer: up to three things to do next; null when it gave none. */
  next: NextStep[] | null;
}

/**
 * One thing to do next under an answer: an issue, with one line on why it is
 * next, or a question worth asking next. Only these numbers and words come
 * from the agent, never a button or an address.
 */
export type NextStep = { issue: number; why: string } | { ask: string };

/** A top-level message with the replies under it, oldest first. */
export interface Thread extends HubMessage {
  replies: HubMessage[];
}

interface MessageRecord {
  id: string | number;
  channel: string;
  body: string;
  reply_to: string | number | null;
  github_id: string | number | null;
  github_login: string;
  label: string | null;
  answer_start_id: string | number | null;
  answer_problem: string | null;
  needs_you: string[] | null;
  details: string | null;
  start_id: string | number | null;
  follows: string | number | null;
  next: unknown;
  created_at: Date | string;
}

const COLUMNS = "id, channel, body, reply_to, github_id, github_login, label, answer_start_id, answer_problem, needs_you, details, start_id, follows, next, created_at";

const toMessage = (row: MessageRecord): HubMessage => ({
  id: Number(row.id),
  channel: row.channel,
  text: row.body,
  replyTo: row.reply_to === null ? null : Number(row.reply_to),
  githubId: row.github_id === null ? null : Number(row.github_id),
  login: row.github_login,
  label: row.label,
  at: new Date(row.created_at),
  answer: row.answer_start_id === null && row.answer_problem === null ? null : { startId: row.answer_start_id === null ? null : Number(row.answer_start_id), problem: row.answer_problem },
  needsYou: row.needs_you?.length ? row.needs_you : null,
  details: row.details,
  startId: row.start_id === null ? null : Number(row.start_id),
  follows: row.follows === null ? null : Number(row.follows),
  next: nextOf(row.next),
});

/** The stored next steps, read back: only the two shapes are kept, whatever the column holds. */
function nextOf(stored: unknown): NextStep[] | null {
  const list: unknown = typeof stored === "string" ? JSON.parse(stored) : stored;
  if (!Array.isArray(list)) return null;
  const steps = list.flatMap((one: { issue?: unknown; why?: unknown; ask?: unknown }): NextStep[] =>
    typeof one?.issue === "number" && typeof one.why === "string" ? [{ issue: one.issue, why: one.why }] : typeof one?.ask === "string" ? [{ ask: one.ask }] : [],
  );
  return steps.length ? steps : null;
}

/** The most lines an answer's "Needs you" holds, and how long each may be (#7024). */
export const NEEDS_YOU_MOST = 3;
export const NEEDS_YOU_LINE = 160;
/** The most an answer's folded details hold. */
export const DETAILS_MOST = 4_000;
/** The most things to do next under an answer, and how long each one's words may be (part 2 of #7024). */
export const NEXT_MOST = 3;
export const NEXT_WHY = 120;
export const NEXT_ASK = 160;

/** What an agent sent as next steps, as it is kept: each one an issue and why, or a question alone; anything else is refused with which. */
export function readNext(sent: readonly { issue?: number | undefined; why?: string | undefined; ask?: string | undefined }[]): NextStep[] {
  if (sent.length > NEXT_MOST) throw new NotValid(`"next" holds at most ${NEXT_MOST} options.`);
  return sent.map((one, index) => {
    const at = `"next ${index + 1}"`;
    const why = one.why?.trim() ? one.why.trim() : undefined;
    const ask = one.ask?.trim() ? one.ask.trim() : undefined;
    if (ask !== undefined && (one.issue !== undefined || why !== undefined)) throw new NotValid(`${at} is either an issue with why, or a question in ask alone: not both.`);
    if (ask !== undefined) {
      if (ask.length > NEXT_ASK) throw new NotValid(`${at} ask is at most ${NEXT_ASK} characters.`);
      return { ask: readText(ask) };
    }
    if (one.issue === undefined) throw new NotValid(`${at} has neither an issue nor a question: give issue and why, or ask.`);
    if (why === undefined) throw new NotValid(`${at} names #${one.issue} with no why: say in one line why it is next.`);
    if (why.length > NEXT_WHY) throw new NotValid(`${at} why is at most ${NEXT_WHY} characters.`);
    return { issue: one.issue, why: readText(why) };
  });
}

/** The Hub's channels: one. */
const CHANNELS: readonly string[] = ["dev"];

export const channelExists = (name: string) => CHANNELS.includes(name);

/** The general developer channel: a report on an issue with no epic, or an epic with no channel, goes here (owner, 2026-12-05, #6866). */
export const FALLBACK_CHANNEL = "dev";

/**
 * Which channel each epic's reports go to (#7617): the one place to add a row once the Hub has a channel per epic (#6866
 * step 1). Empty while it has only #dev. The agent never picks a channel: the console picks it from the issue's epic.
 */
const EPIC_CHANNELS: ReadonlyMap<number, string> = new Map();

/** The channel a report on an issue under `epic` goes to: its epic's, else the general developer channel. */
export const channelForEpic = (epic: number | null, map: ReadonlyMap<number, string> = EPIC_CHANNELS): string => {
  const mapped = epic === null ? undefined : map.get(epic);
  return mapped && channelExists(mapped) ? mapped : FALLBACK_CHANNEL;
};

export async function message(db: Db, id: number): Promise<HubMessage | null> {
  const { rows } = await db.query<MessageRecord>(`select ${COLUMNS} from console.hub_messages where id = $1`, [id]);
  return rows[0] ? toMessage(rows[0]) : null;
}

/**
 * Writes a message, or a reply when `replyTo` is set. A reply goes under a
 * top-level message of the same channel: never under a reply. `startId` is
 * set for an agent's answer, and the table keeps one reply per start.
 */
export async function postMessage(
  db: Db,
  author: Author,
  said: {
    channel: string;
    text: string;
    replyTo?: number | null;
    startId?: number | null;
    needsYou?: readonly string[] | null;
    details?: string | null;
    follows?: number | null;
    next?: readonly NextStep[] | null;
  },
  now = new Date(),
): Promise<HubMessage> {
  const text = readText(said.text);
  // An answer's other parts pass the same secret check as its text; an empty one is left out rather than stored.
  const needsYou = (said.needsYou ?? []).filter((one) => one.trim()).map(readText);
  if (needsYou.length > NEEDS_YOU_MOST) throw new NotValid(`"needs_you" holds at most ${NEEDS_YOU_MOST} lines.`);
  if (needsYou.some((one) => one.length > NEEDS_YOU_LINE)) throw new NotValid(`A "needs_you" line is at most ${NEEDS_YOU_LINE} characters: say what to do and name its one issue.`);
  const details = said.details?.trim() ? readText(said.details) : null;
  const next = said.next?.length ? readNext(said.next) : null;
  if (!channelExists(said.channel)) throw new NotValid(`There is no channel named "${said.channel.slice(0, 40)}".`);
  if (said.replyTo != null) {
    const under = await message(db, said.replyTo);
    if (!under || under.channel !== said.channel) throw new NotValid(`There is no message ${said.replyTo} in #${said.channel}.`);
    if (under.replyTo !== null) throw new NotValid("That is a reply. A reply goes under the message it answers, one level deep.");
  }
  const person = "githubId" in author;
  const { rows } = await db.query<MessageRecord>(
    "insert into console.hub_messages (channel, body, reply_to, github_id, github_login, connection_id, label, session_id, start_id, needs_you, details, follows, next, created_at) " +
      `values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::jsonb, $14) returning ${COLUMNS}`,
    [
      said.channel,
      text,
      said.replyTo ?? null,
      person ? author.githubId : null,
      author.login,
      person ? null : author.connectionId,
      person ? null : author.label,
      person ? null : author.sessionId,
      said.startId ?? null,
      needsYou.length ? needsYou : null,
      details,
      said.follows ?? null,
      next ? JSON.stringify(next) : null,
      now,
    ],
  );
  return toMessage(rows[0] as MessageRecord);
}

/** Records what came of a message's `@Claude`: the start made for it, or the line saying why none was. */
export async function markAnswer(db: Db, id: number, answer: { startId: number } | { problem: string }): Promise<void> {
  await db.query("update console.hub_messages set answer_start_id = $2, answer_problem = $3 where id = $1", [
    id,
    "startId" in answer ? answer.startId : null,
    "problem" in answer ? answer.problem.slice(0, 400) : null,
  ]);
}

/** A channel's newest top-level messages, oldest first, each with its replies. */
export async function readChannel(db: Db, channel: string, limit = CHANNEL_MESSAGES): Promise<Thread[]> {
  const { rows } = await db.query<MessageRecord>(
    `select * from (select ${COLUMNS} from console.hub_messages where channel = $1 and reply_to is null order by id desc limit $2) newest order by id`,
    [channel, limit],
  );
  const tops = rows.map(toMessage);
  if (!tops.length) return [];
  const { rows: under } = await db.query<MessageRecord>(`select ${COLUMNS} from console.hub_messages where reply_to = any($1::bigint[]) order by id`, [tops.map((top) => top.id)]);
  const replies = under.map(toMessage);
  return tops.map((top) => ({ ...top, replies: replies.filter((reply) => reply.replyTo === top.id) }));
}

/** One message and its replies. A reply is shown with its own message, so the whole thread reads. */
export async function readThread(db: Db, id: number): Promise<Thread | null> {
  const found = await message(db, id);
  if (!found) return null;
  const top = found.replyTo === null ? found : await message(db, found.replyTo);
  if (!top) return null;
  const { rows } = await db.query<MessageRecord>(`select ${COLUMNS} from console.hub_messages where reply_to = $1 order by id`, [top.id]);
  return { ...top, replies: rows.map(toMessage) };
}
