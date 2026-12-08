/**
 * The answers to `ask` cards (#6887, cards.ts), handed back to the session
 * that asked: in full on its next `check_in`, counted on any other call
 * (agent-talk.ts `inboxFor`), or read with `get_card`. Each is handed once.
 *
 * Its own module, reading the cards table itself, so agent-talk.ts does not
 * import cards.ts, which reaches agent-talk.ts back through the start queue.
 */

import type { Db } from "./db.js";
import { SESSION_ID } from "./session-key.js";

/**
 * Which answered `ask` cards are for console session `s`: asked from it, or
 * from the same Claude session under an earlier console session (its link
 * names the same `session_…` id, in the same person's account). A console
 * session id is new on every reconnect; the Claude session's is not.
 */
const FOR_SESSION =
  "c.plan_id is null and c.state = 'answered' and c.answer_handed_at is null and (c.by_session = s.id or (c.asked_from is not null " +
  `and c.asked_from = substring(s.session_link from '${SESSION_ID}') and c.by_github_id = (select k.github_id from console.agent_connections k where k.id = s.connection_id)))`;

/** One answer as the session that asked is handed it: what was picked (the option's label) or typed, by whom and when. */
export interface CardAnswer {
  card: number;
  issue: number;
  question: string;
  picked: string | null;
  text: string | null;
  by: string | null;
  at: string | null;
}

interface AnswerRecord {
  id: string | number;
  issue: number;
  question: string;
  options: { label: string }[] | string;
  answer_option: number | null;
  answer_text: string | null;
  answered_by_login: string | null;
  answered_at: Date | string | null;
}

// One driver hands jsonb back read, another as its text.
export const jsonOf = <T>(value: T | string | null): T | null => (typeof value === "string" ? (JSON.parse(value) as T) : value);

/** The label of the option picked, counted from 0; null when words were typed, or the yes was given elsewhere. */
export const pickedLabel = (options: readonly { label: string }[], picked: number | null) => (picked === null ? null : (options[picked]?.label ?? null));

const toAnswer = (row: AnswerRecord): CardAnswer => ({
  card: Number(row.id),
  issue: row.issue,
  question: row.question,
  picked: pickedLabel(jsonOf(row.options) ?? [], row.answer_option),
  text: row.answer_text,
  by: row.answered_by_login,
  at: row.answered_at ? new Date(row.answered_at).toISOString() : null,
});

/** How many answers wait to be handed to a session. Marks nothing. */
export async function answersWaiting(db: Db, sessionId: string): Promise<number> {
  const { rows } = await db.query<{ n: string | number }>(`select count(*) as n from console.agent_cards c join console.agent_sessions s on s.id = $1 where ${FOR_SESSION}`, [sessionId]);
  return Number(rows[0]?.n ?? 0);
}

/**
 * Hands a session the answers to its `ask` cards, oldest answer first, and
 * marks them handed in the same statement, so two calls at once never both
 * get one.
 */
export async function takeAnswers(db: Db, sessionId: string, now: Date): Promise<CardAnswer[]> {
  const { rows } = await db.query<AnswerRecord>(
    `update console.agent_cards c set answer_handed_at = $2 from console.agent_sessions s where s.id = $1 and ${FOR_SESSION} ` +
      "returning c.id, c.issue, c.question, c.options, c.answer_option, c.answer_text, c.answered_by_login, c.answered_at",
    [sessionId, now],
  );
  return rows.map(toAnswer).sort((a, b) => (a.at ?? "").localeCompare(b.at ?? "") || a.card - b.card);
}

/**
 * Withdraws the open `ask` cards of a session that checked in "done": its
 * work is over, so its questions no longer wait on anyone. The same Claude
 * session under an earlier console session is matched as `FOR_SESSION` does.
 */
export async function withdrawAsked(db: Db, sessionId: string): Promise<void> {
  await db.query(
    "update console.agent_cards c set state = 'withdrawn' from console.agent_sessions s where s.id = $1 and c.plan_id is null and c.state = 'open' and (c.by_session = s.id or (c.asked_from is not null " +
      `and c.asked_from = substring(s.session_link from '${SESSION_ID}') and c.by_github_id = (select k.github_id from console.agent_connections k where k.id = s.connection_id)))`,
    [sessionId],
  );
}

/** Marks one card's answer handed, when it is an answered `ask` card not yet handed: `get_card` from the session that asked. */
export async function markHanded(db: Db, id: number, now: Date): Promise<void> {
  await db.query("update console.agent_cards set answer_handed_at = $2 where id = $1 and plan_id is null and state = 'answered' and answer_handed_at is null", [id, now]);
}
