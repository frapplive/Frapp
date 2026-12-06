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
export const ASKS_CLAUDE = /(?:^|[^\w@.])@claude(?![\w-])/i;
export const asksClaude = (text: string) => ASKS_CLAUDE.test(text);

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
  /** For an agent's answer: the rest of it, drawn folded under the answer; null when there is none. */
  details: string | null;
  /** For an agent's answer: the answer start it was written for; null on a person's message. */
  startId: number | null;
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
  needs_you: string[] | null;
  details: string | null;
  start_id: string | number | null;
  created_at: Date | string;
}

const COLUMNS = "id, channel, body, reply_to, github_id, github_login, label, answer_start_id, answer_problem, needs_you, details, start_id, created_at";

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
});

/** The most lines an answer's "Needs you" holds, and how long each may be (#7024). */
export const NEEDS_YOU_MOST = 3;
export const NEEDS_YOU_LINE = 160;
/** The most an answer's folded details hold. */
export const DETAILS_MOST = 4_000;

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
  said: { channel: string; text: string; replyTo?: number | null; startId?: number | null; needsYou?: readonly string[] | null; details?: string | null },
  now = new Date(),
): Promise<HubMessage> {
  const text = readText(said.text);
  // An answer's other parts pass the same secret check as its text; an empty one is left out rather than stored.
  const needsYou = (said.needsYou ?? []).filter((one) => one.trim()).map(readText);
  if (needsYou.length > NEEDS_YOU_MOST) throw new NotValid(`"needs_you" holds at most ${NEEDS_YOU_MOST} lines.`);
  if (needsYou.some((one) => one.length > NEEDS_YOU_LINE)) throw new NotValid(`A "needs_you" line is at most ${NEEDS_YOU_LINE} characters: say what to do and name its one issue.`);
  const details = said.details?.trim() ? readText(said.details) : null;
  if (!channelExists(said.channel)) throw new NotValid(`There is no channel named "${said.channel.slice(0, 40)}".`);
  if (said.replyTo != null) {
    const under = await message(db, said.replyTo);
    if (!under || under.channel !== said.channel) throw new NotValid(`There is no message ${said.replyTo} in #${said.channel}.`);
    if (under.replyTo !== null) throw new NotValid("That is a reply. A reply goes under the message it answers, one level deep.");
  }
  const person = "githubId" in author;
  const { rows } = await db.query<MessageRecord>(
    "insert into console.hub_messages (channel, body, reply_to, github_id, github_login, connection_id, label, session_id, start_id, needs_you, details, created_at) " +
      `values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) returning ${COLUMNS}`,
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

/**
 * When the newest answer start for one of this person's own `@Claude`
 * messages was made, while it can still be on its way: started or being
 * asked, made since `since` (the caller passes LIVE_MINUTES ago, as the
 * channel's own Answering line does), with no agent's reply under it yet. The sidebar's Hub row turns while there is one. Null
 * when nothing of theirs waits on an answer.
 */
export async function waitingAnswer(db: Db, githubId: number, since: Date): Promise<Date | null> {
  const { rows } = await db.query<{ at: Date | string | null }>(
    // Read from the starts, by agent_starts_message_idx: only the few answer starts of the last minutes, each joined to its message by its key.
    "select max(s.created_at) as at from console.agent_starts s join console.hub_messages m on m.id = s.message and m.answer_start_id = s.id " +
      "where s.kind = 'answer' and s.message is not null and s.created_at >= $2 and s.outcome in ('asked', 'started') and m.github_id = $1 and m.reply_to is null " +
      "and not exists (select 1 from console.hub_messages r where r.reply_to = m.id and r.label is not null)",
    [githubId, since],
  );
  return rows[0]?.at ? new Date(rows[0].at) : null;
}
