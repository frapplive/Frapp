/**
 * The Hub's channels (#6866): people write in a channel, and an `@Claude`
 * in a message starts an agent in a Claude account that answers under it
 * (starts.ts, kind `answer`). Replies are one level deep; in step 1 only an
 * answering agent writes one, and a person's reply box comes with step 2.
 *
 * Step 1 is one channel, `dev`. These
 * rows hold what was written, so `readText` refuses a text shaped like a
 * token or a key before it is stored. Nothing here reads GitHub or the
 * members' data.
 */

import { readText } from "./agent-talk.js";
import type { Db } from "./db.js";
import { NotValid } from "./github-act.js";

/** How many top-level messages a channel shows, newest last. */
export const CHANNEL_MESSAGES = 50;
/** A channel's name, as the address and the table hold it. */
export const CHANNEL_NAME = /^[a-z0-9][a-z0-9-]{0,39}$/;

/**
 * True when a message asks Claude: `@Claude` as a word, in any case. Not
 * inside an e-mail address or a longer name (`@Claudette`).
 */
export const asksClaude = (text: string) => /(?:^|[^\w@.])@claude(?![\w-])/i.test(text);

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
}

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
  created_at: Date | string;
}

const COLUMNS = "id, channel, body, reply_to, github_id, github_login, label, answer_start_id, answer_problem, created_at";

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
});

/** The Hub's channels. Step 1 has one; the channel list, and a channel per epic, come later. */
export const CHANNELS: readonly string[] = ["dev"];

export const channelExists = (name: string) => CHANNELS.includes(name);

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
  said: { channel: string; text: string; replyTo?: number | null; startId?: number | null },
  now = new Date(),
): Promise<HubMessage> {
  const text = readText(said.text);
  if (!channelExists(said.channel)) throw new NotValid(`There is no channel named "${said.channel.slice(0, 40)}".`);
  if (said.replyTo != null) {
    const under = await message(db, said.replyTo);
    if (!under || under.channel !== said.channel) throw new NotValid(`There is no message ${said.replyTo} in #${said.channel}.`);
    if (under.replyTo !== null) throw new NotValid("That is a reply. A reply goes under the message it answers, one level deep.");
  }
  const person = "githubId" in author;
  const { rows } = await db.query<MessageRecord>(
    "insert into console.hub_messages (channel, body, reply_to, github_id, github_login, connection_id, label, session_id, start_id, created_at) " +
      `values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) returning ${COLUMNS}`,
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
