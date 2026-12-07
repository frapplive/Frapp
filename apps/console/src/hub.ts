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
 *
 * The Hub is off for now (#7172): `HUB_ENABLED` in hub-switch.ts. What is
 * stored here, and everything that reads and writes it, is kept as it was.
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
  /** On a person's follow-up (part 2 of #7024): the message whose answer it follows, answered without `@Claude`; else null. */
  follows: number | null;
  /** For an agent's answer: up to three things to do next; null when it gave none. */
  next: NextStep[] | null;
}

/**
 * One thing to do next under an answer: an issue, with one line on why it is
 * next, or a question worth asking next. Only these numbers and words come
 * from the agent: the console draws every button and address (hub-pages.ts).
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
/**
 * How long after Claude answered a person their next message is a follow-up,
 * answered without `@Claude`: long enough to read an answer and type a reply,
 * short enough that a new topic an hour later is not answered by surprise.
 */
export const FOLLOW_MINUTES = 10;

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

/**
 * Whether a person's next message in a channel follows Claude's answer to
 * them, and so is answered without `@Claude` (part 2 of #7024, as Paul
 * picked: "@Claude, plus follow-ups"): their own newest top-level message
 * there has a reply from Claude written in the last FOLLOW_MINUTES, and no
 * one else has written a top-level message since that reply. Answers the
 * message it follows and when the window shuts, or null.
 */
export async function followsAnswer(db: Db, githubId: number, channel: string, now: Date): Promise<{ follows: number; until: Date } | null> {
  const { rows } = await db.query<{ id: string | number; answered: Date | string }>(
    "select m.id, r.created_at as answered from (select id from console.hub_messages where channel = $2 and reply_to is null and github_id = $1 order by id desc limit 1) m " +
      "join lateral (select created_at from console.hub_messages where reply_to = m.id and label is not null order by id desc limit 1) r on true " +
      "where r.created_at >= $3 and not exists (select 1 from console.hub_messages o where o.channel = $2 and o.reply_to is null and o.id > m.id and o.created_at >= r.created_at)",
    [githubId, channel, new Date(now.getTime() - FOLLOW_MINUTES * 60_000)],
  );
  const row = rows[0];
  return row ? { follows: Number(row.id), until: new Date(new Date(row.answered).getTime() + FOLLOW_MINUTES * 60_000) } : null;
}

/**
 * How far back a person's first count reaches when they have never opened a
 * channel (no `hub_reads` row yet): a day, so the badge starts at what is
 * new rather than every mention since the Hub began.
 */
export const UNMARKED_HOURS = 24;
/** The oldest message the Hub's number ever counts, read or not: it bounds the read to recent rows (`hub_messages_created_idx`). */
export const UNREAD_DAYS = 30;

/**
 * Records that `githubId` has opened `channel`: the mark moves to the
 * channel's newest message, a reply under an older thread included, so
 * nothing they could not be shown keeps the number up. The channel page
 * calls it as it is drawn, and on a live refetch while its tab is in view.
 * It only moves forward. True when the mark moved.
 */
export async function markRead(db: Db, githubId: number, channel: string, now = new Date()): Promise<boolean> {
  const { rows } = await db.query(
    "insert into console.hub_reads (github_id, channel, read_id, read_at) " +
      "select $1, $2, max(id), $3 from console.hub_messages where channel = $2 having max(id) is not null " +
      "on conflict (github_id, channel) do update set read_id = excluded.read_id, read_at = excluded.read_at where console.hub_reads.read_id < excluded.read_id returning read_id",
    [githubId, channel, now],
  );
  return rows.length > 0;
}

/** A login as a piece of a regular expression: GitHub logins are letters, digits and hyphens, and anything else is escaped all the same. */
const loginPattern = (login: string) => login.replace(/[^A-Za-z0-9]/g, (character) => `\\${character}`);

/**
 * The Hub's sidebar number for one person (#7076): the messages, in any
 * channel, written after their read mark there (`markRead`) and in the last
 * UNREAD_DAYS, that are meant for them. A message is meant for them when it
 * mentions `@login` as a word (in any case, not inside an e-mail address or a
 * longer name, as `ASKS_CLAUDE` reads `@Claude`), in its text or an answer's
 * For you and Details parts, or is a reply under one of their own top-level
 * messages. An agent's answer counts; their own messages never do. Any
 * other unread message gets no number.
 */
export async function unreadForYou(db: Db, person: { githubId: number; login: string }, now = new Date()): Promise<number> {
  const mention = `(^|[^[:alnum:]_@.])@${loginPattern(person.login)}($|[^[:alnum:]_-])`;
  const { rows } = await db.query<{ n: string | number }>(
    "select count(*) as n from console.hub_messages m " +
      "left join console.hub_reads r on r.github_id = $1 and r.channel = m.channel " +
      "where m.created_at >= $4 and ((r.read_id is null and m.created_at >= $3) or m.id > r.read_id) " +
      // Their own messages, as a person; an agent acting for them writes with no github_id, and its answer is for them.
      "and m.github_id is distinct from $1 " +
      "and (m.body ~* $2 or coalesce(array_to_string(m.needs_you, ' '), '') ~* $2 or coalesce(m.details, '') ~* $2 " +
      "or (m.reply_to is not null and exists (select 1 from console.hub_messages t where t.id = m.reply_to and t.github_id = $1)))",
    [person.githubId, mention, new Date(now.getTime() - UNMARKED_HOURS * 3_600_000), new Date(now.getTime() - UNREAD_DAYS * 86_400_000)],
  );
  return Number(rows[0]?.n ?? 0);
}
