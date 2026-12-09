/**
 * The answers to `ask` cards (#6887, cards.ts), handed back to the session
 * that asked: in full on its next `check_in`, counted on any other call
 * (agent-talk.ts `inboxFor`), or read with `get_card`. Each is handed once.
 *
 * Its own module, reading the cards table itself, so agent-talk.ts does not
 * import cards.ts, which reaches agent-talk.ts back through the start queue.
 */

import type { Db } from "./db.js";
import { isLive, LIVE_MINUTES } from "./facts.js";
import { SESSION_ID } from "./session-key.js";
import { SESSION_OF } from "./session-ties.js";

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

// ── Resuming a session that stopped (#6887 step 2b) ──────────────────────────

/** The sessions that asked card `c`, as `g`: the console session it was asked from, or the same Claude session after a reconnect. */
const ASKER_SESSIONS =
  "select g.* from console.agent_sessions g join console.agent_cards c on c.id = $1 where g.id = c.by_session or (c.asked_from is not null " +
  `and substring(g.session_link from '${SESSION_ID}') = c.asked_from and c.by_github_id = (select k.github_id from console.agent_connections k where k.id = g.connection_id))`;

/** The console start an `ask` card's session was made by, and whether that session has stopped. */
export interface ResumeTarget {
  start: number;
  kind: string;
  resumes: string | null;
  account: { githubId: number; label: string };
  /** It checked in done, at its limit or blocked; waiting for review when it is not building; or it has not called within LIVE_MINUTES. */
  stopped: boolean;
  /** Another session is live on the card's issue: it picks the answer up, so no resume starts. */
  otherLive: boolean;
}

const QUIET_STATES = new Set(["done", "limit_hit", "blocked"]);

/**
 * The console start the session that asked card `card` belongs to (session-ties.ts `SESSION_OF`), the newest when
 * several are; null when none is tied (a person's own chat), when the asker never reached the console, or for a
 * Hub answer or a test, which have no work on the issue to pick up.
 */
export async function resumeTarget(db: Db, card: number, now: Date): Promise<ResumeTarget | null> {
  const { rows } = await db.query<{ id: string | number; kind: string; resumes: string | null; account_github_id: string | number; account_label: string; state: string | null; last_seen_at: Date | string | null; issue: number }>(
    `with asker as (${ASKER_SESSIONS}) ` +
      "select s.id, s.kind, s.resumes, s.account_github_id, s.account_label, " +
      "(select a.state from asker a order by a.last_seen_at desc limit 1) as state, (select max(a.last_seen_at) from asker a) as last_seen_at, " +
      "(select c.issue from console.agent_cards c where c.id = $1) as issue " +
      "from console.agent_starts s where s.kind not in ('test', 'answer') and s.outcome = 'started' " +
      `and exists (select 1 from asker g where ${SESSION_OF}) order by s.id desc limit 1`,
    [card],
  );
  const row = rows[0];
  if (!row) return null;
  const building = row.kind === "build" || (row.kind === "resume" && row.resumes === "build");
  const quiet = row.last_seen_at === null || !isLive(new Date(row.last_seen_at), now);
  const stopped = quiet || QUIET_STATES.has(row.state ?? "") || (!building && row.state === "waiting_for_review");
  const { rows: others } = await db.query(
    `with asker as (${ASKER_SESSIONS}) select 1 from console.agent_sessions g where g.working_on = $2 and g.last_seen_at >= $3 ` +
      "and coalesce(g.state, '') not in ('done', 'limit_hit', 'blocked') and not exists (select 1 from asker a where a.id = g.id) limit 1",
    [card, row.issue, new Date(now.getTime() - LIVE_MINUTES * 60_000)],
  );
  return { start: Number(row.id), kind: row.kind, resumes: row.resumes, account: { githubId: Number(row.account_github_id), label: row.account_label }, stopped, otherLive: others.length > 0 };
}

/** How long a refused resume waits before the sweep tries its card again. */
const RETRY_MINUTES = 60;
/** How old an answer the sweep still resumes: older ones were given up on, and a deploy should not start agents for them. */
export const RESUME_HOURS = 24;

/**
 * The answered `ask` cards nobody was handed, answered more than LIVE_MINUTES ago, with no resume made or in line for
 * them (and none refused within the last hour), answered within RESUME_HOURS: what the sweep (cards.ts `sweep`) tries
 * to resume, oldest first.
 */
export async function quietAnswers(db: Db, now: Date, limit = 20): Promise<number[]> {
  const { rows } = await db.query<{ id: string | number }>(
    "select c.id from console.agent_cards c where c.plan_id is null and c.state = 'answered' and c.answer_handed_at is null and c.resume_start is null and c.answered_at < $1 and c.answered_at >= $4 " +
      "and not exists (select 1 from console.agent_queue q where q.resume_card = c.id and (q.state in ('needs_yes', 'waiting', 'held', 'starting') or (q.state = 'refused' and q.changed_at >= $2))) " +
      "order by c.answered_at, c.id limit $3",
    [new Date(now.getTime() - LIVE_MINUTES * 60_000), new Date(now.getTime() - RETRY_MINUTES * 60_000), limit, new Date(now.getTime() - RESUME_HOURS * 3_600_000)],
  );
  return rows.map((row) => Number(row.id));
}
