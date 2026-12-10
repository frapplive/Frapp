/**
 * An epic's go (#7017, Paul 2026-12-06: "Both: one press and epic go"). A yes to a plan whose work is its issue's steps
 * (sub-issues) is also a yes to the plans those steps are later posted with: a step's plan that raises no new decision
 * (post_plan `new_decision: false`) has its card answered with its recommended building option, as the go's giver, and
 * its build starts or waits in line exactly as a press would (cards.ts `answer`, so `parked`, blockers, pacing and the
 * meter all hold). A plan that raises one keeps its card.
 *
 * Who: a go is given by whoever answered the card, and taken back (Revoke) by that person or the owner. Hold on a step
 * started on a go stops it while it has no pull request: a row still in line goes back to waiting for a yes, and a
 * build already started is released and told to stop on its next console call (nothing kills a running session).
 */

import { audit } from "./audit.js";
import { sendMessage } from "./agent-talk.js";
import type { Db } from "./db.js";
import type { Queue } from "./queue.js";
import { reopenCard } from "./queue-rows.js";
import { SESSION_OF } from "./session-ties.js";

/** How far up a step's parents a go is looked for: an epic's step's step is still under the epic's go. */
export const GO_DEPTH = 5;

/** One go, as the console keeps it. */
export interface Go {
  id: number;
  issue: number;
  card: number;
  plan: number;
  byGithubId: number;
  byLogin: string;
  givenAt: Date;
}

type Stamp = Date | string;
interface GoRecord {
  id: string | number;
  issue: number;
  card_id: string | number;
  plan_id: string | number;
  by_github_id: string | number;
  by_login: string;
  given_at: Stamp;
}

const toGo = (row: GoRecord): Go => ({
  id: Number(row.id),
  issue: Number(row.issue),
  card: Number(row.card_id),
  plan: Number(row.plan_id),
  byGithubId: Number(row.by_github_id),
  byLogin: row.by_login,
  givenAt: new Date(row.given_at),
});

const GO_COLUMNS = "g.id, g.issue, g.card_id, g.plan_id, g.by_github_id, g.by_login, g.given_at";

export { NEW_DECISION_RULE } from "./go-rule.js";

/** Records a go on `issue` from the card answered. An issue that already has one keeps the first: one go per issue at a time. */
export async function recordGo(db: Db, given: { issue: number; card: number; plan: number; by: { githubId: number; login: string } }, at: Date): Promise<number | null> {
  const { rows } = await db.query<{ id: string | number }>(
    "insert into console.epic_goes (issue, card_id, plan_id, by_github_id, by_login, given_at) values ($1, $2, $3, $4, $5, $6) on conflict (issue) where revoked_at is null do nothing returning id",
    [given.issue, given.card, given.plan, given.by.githubId, given.by.login, at],
  );
  const id = rows[0] ? Number(rows[0].id) : null;
  if (id !== null) await audit(db, "go_given", given.by, { go: id, issue: given.issue, card: given.card, plan: given.plan });
  return id;
}

/**
 * The go a step of `issue` would build on: the nearest parent (up to GO_DEPTH) with one that is not revoked, on an issue
 * still open and not parked. Never the issue's own. A closed or parked epic's go starts nothing: the owner's hold on the
 * epic holds its steps too, and the go is back once the hold comes off.
 */
export async function goAbove(db: Db, issue: number): Promise<Go | null> {
  const { rows } = await db.query<GoRecord & { depth: number }>(
    "with recursive up (number, depth) as (select parent_number, 1 from console.github_items where number = $1 and parent_number is not null " +
      "union all select i.parent_number, up.depth + 1 from up join console.github_items i on i.number = up.number where i.parent_number is not null and up.depth < $2) " +
      `select ${GO_COLUMNS}, up.depth from up join console.epic_goes g on g.issue = up.number and g.revoked_at is null ` +
      "join console.github_items e on e.number = g.issue and e.state = 'open' and not e.labels @> '[\"parked\"]'::jsonb order by up.depth limit 1",
    [issue, GO_DEPTH],
  );
  return rows[0] ? toGo(rows[0]) : null;
}

/** The goes not revoked on these issues, by issue: the Roadmap's epics. */
export async function goesOn(db: Db, issues: readonly number[]): Promise<Map<number, Go>> {
  if (!issues.length) return new Map();
  const { rows } = await db.query<GoRecord>(`select ${GO_COLUMNS} from console.epic_goes g where g.revoked_at is null and g.issue = any($1::int[])`, [[...new Set(issues)]]);
  return new Map(rows.map((row) => [Number(row.issue), toGo(row)]));
}

/** Whether this person gave a go still standing: only then does a Roadmap answer offer them Revoke. */
export async function gaveAGo(db: Db, githubId: number): Promise<boolean> {
  const { rows } = await db.query("select 1 from console.epic_goes where by_github_id = $1 and revoked_at is null limit 1", [githubId]);
  return rows.length > 0;
}

/** Who may take a go back, or hold a step started on it: its giver, or the owner. */
export const mayStopGo = (go: Pick<Go, "byGithubId">, who: { githubId: number; owner: boolean }) => who.owner || who.githubId === go.byGithubId;

/** Revoke: later step plans get cards again. Nothing already started or in line is stopped. */
export async function revokeGo(db: Db, issue: number, who: { githubId: number; login: string; owner: boolean }, at: Date): Promise<"revoked" | "none" | "not_allowed"> {
  const [go] = [...(await goesOn(db, [issue])).values()];
  if (!go) return "none";
  if (!mayStopGo(go, who)) return "not_allowed";
  const { rows } = await db.query("update console.epic_goes set revoked_at = $2, revoked_by_login = $3 where id = $1 and revoked_at is null returning id", [go.id, at, who.login]);
  if (!rows.length) return "none";
  await audit(db, "go_revoked", who, { go: go.id, issue });
  return "revoked";
}

/** A step whose build started on a go, or waits in line on one: the Work page's quiet row. */
export interface GoStart {
  card: number;
  issue: number;
  plan: number;
  /** The issue the go was given on. */
  epic: number;
  byGithubId: number;
  byLogin: string;
  /** Its row in line while it waits there; null once it started. */
  row: number | null;
  /** Its start once it started; null while it waits. */
  start: number | null;
  /** Its pull request is open (`HAS_PULL`): it is reviewed as usual, and Hold is not offered. */
  hasPull: boolean;
}

/**
 * Whether step `c.issue`'s build, start `s`, has opened a pull request: an open one that closes the issue, or one from a
 * branch a session of that start checked in on. The one rule Work's Hold and `holdGo` both read.
 */
const HAS_PULL =
  "(exists (select 1 from console.github_items op where op.is_pull and op.state = 'open' and op.closes @> to_jsonb(array[c.issue])) " +
  `or (s.id is not null and exists (select 1 from console.agent_sessions g join console.github_pulls d on d.head_ref = g.branch join console.github_items op on op.number = d.number and op.is_pull and op.state = 'open' where g.branch is not null and ${SESSION_OF})))`;

/** Every step started on a go whose card is still answered by it, with its build in line or holding a slot. */
export async function goStarts(db: Db): Promise<GoStart[]> {
  const { rows } = await db.query<{
    card: string | number;
    issue: number;
    plan_id: string | number;
    epic: number;
    by_github_id: string | number;
    by_login: string;
    row: string | number | null;
    start: string | number | null;
    has_pull: boolean;
  }>(
    `select c.id as card, c.issue, c.plan_id, g.issue as epic, g.by_github_id, g.by_login, q.id as row, s.id as start, ${HAS_PULL} as has_pull ` +
      "from console.agent_cards c join console.epic_goes g on g.id = c.go_id join console.agent_plans p on p.id = c.plan_id " +
      "left join lateral (select id from console.agent_queue where plan_id = c.plan_id and kind = 'build' and state in ('waiting', 'held', 'starting') order by id desc limit 1) q on true " +
      "left join console.agent_starts s on s.id = p.build_start_id and p.state = 'built' and s.outcome = 'started' and s.released_at is null " +
      "where c.state = 'answered' and (q.id is not null or s.id is not null) order by c.id",
  );
  return rows.map((row) => ({
    card: Number(row.card),
    issue: Number(row.issue),
    plan: Number(row.plan_id),
    epic: Number(row.epic),
    byGithubId: Number(row.by_github_id),
    byLogin: row.by_login,
    row: row.row === null ? null : Number(row.row),
    start: row.start === null ? null : Number(row.start),
    hasPull: row.has_pull === true,
  }));
}

/** What a Hold says when it stopped nothing, by why. */
export const HOLD_REFUSED = {
  gone: "That build is no longer started on a go: its row on Work says where it stands.",
  not_allowed: "Only whoever gave the go, or the owner, holds a build started on it.",
  has_pull: "That build has opened its pull request, so it is reviewed as usual instead of held.",
} as const;
export type HoldRefused = keyof typeof HOLD_REFUSED;

/** What the session a Hold stopped is told on its next console call. */
export const heldMessage = (login: string) => `Held by ${login}: stop, push nothing, and check in as blocked. The plan waits for a person's yes again.`;

/**
 * Hold on a step started on a go (#7017). In line: its row is cancelled through the queue (queue.ts `cancel`), which
 * takes the yes back and opens the card again. Started: while it has no pull request, its start is released (its slot
 * frees), its plan and its row wait for a yes again, its card opens again, and its session is sent a message to stop.
 * Either way the card no longer says it was answered on the go.
 */
export async function holdGo(
  db: Db,
  queue: Pick<Queue, "cancel">,
  card: number,
  who: { githubId: number; login: string; owner: boolean },
  at: Date,
): Promise<{ held: "line"; issue: number } | { held: "started"; issue: number; told: boolean } | { refused: HoldRefused }> {
  const found = (await goStarts(db)).find((one) => one.card === card);
  if (!found) return { refused: "gone" };
  if (!mayStopGo(found, who)) return { refused: "not_allowed" };
  if (found.start === null && found.row !== null) {
    // The row's asker is the go's giver, and the owner may cancel any row: either may hold it.
    const cancelled = await queue.cancel(found.row, { githubId: who.owner ? who.githubId : found.byGithubId, login: who.login, owner: who.owner });
    if (!cancelled) return { refused: "gone" };
    await audit(db, "go_held", who, { card, issue: found.issue, plan: found.plan, row: found.row }).catch(() => {});
    return { held: "line", issue: found.issue };
  }
  const start = found.start;
  if (start === null) return { refused: "gone" };
  if (found.hasPull) return { refused: "has_pull" };
  const held = await db.transaction(async (tx) => {
    const { rows } = await tx.query("update console.agent_starts set released_at = $2, released_by_login = $3 where id = $1 and released_at is null returning id", [start, at, who.login]);
    if (!rows.length) return false;
    // Its plan waits for a yes again, unless a newer plan was posted since: then that one is the plan to answer, and this
    // one's row leaves the line instead of waiting for a yes nobody can give (as `giveBack` does, starts.ts).
    const { rows: waits } = await tx.query(
      "update console.agent_plans p set state = 'waiting', build_start_id = null, decided_by_login = null, decided_at = null " +
        "where p.build_start_id = $1 and p.state = 'built' and not exists (select 1 from console.agent_plans n where n.issue = p.issue and n.posted_at > p.posted_at and n.id <> p.id) returning p.id",
      [start],
    );
    if (waits.length) {
      await tx.query("update console.agent_queue set state = 'needs_yes', start_id = null, reason = $2, changed_at = $3 where start_id = $1", [start, `Held by ${who.login}. It needs a yes again.`, at]);
      await reopenCard(tx, found.plan);
    } else {
      await tx.query("update console.agent_queue set state = 'removed', reason = $2, changed_at = $3 where start_id = $1 and state = 'started'", [start, `Held by ${who.login}. A newer plan was posted.`, at]);
    }
    await tx.query("update console.agent_cards set go_id = null where id = $1", [card]);
    return true;
  });
  if (!held) return { refused: "gone" };
  // The hold is made: a failure to tell its session, or to audit it, is said, never a refusal of the hold itself.
  const told = await sendMessage(db, { login: who.login, connectionId: null, label: null, sessionId: null }, { issue: found.issue }, { text: heldMessage(who.login), about: found.issue }, at).then(
    () => true,
    () => false,
  );
  await audit(db, "go_held", who, { card, issue: found.issue, plan: found.plan, start, told }).catch(() => {});
  return { held: "started", issue: found.issue, told };
}
