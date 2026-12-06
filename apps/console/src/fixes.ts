/**
 * "Fix conflicts" and "Fix CI" on a pull request (#7052): which mechanical
 * job an open pull request needs, whether someone is already on it, and the
 * start that does it. A press is the yes, so this kind of start (`chore`)
 * has no plan and no card. Its steps are START_STEPS.chore (starts.ts).
 *
 * One rule decides the button for the Pull requests page, an issue's pull
 * request strip, a pull request's own page and the `fix_conflicts` tool, so
 * they cannot disagree: `fixView` draws what `fixRefusal` would allow.
 */

import { isLive, LIVE_MINUTES, QUIET_HOURS } from "./agent-state.js";
import type { Db } from "./db.js";
import { NotStarted, type StartAsk, type Started } from "./starts.js";
import { conflictsOf, item, nameFor, type PullFacts, type PullState } from "./work.js";

export const FIX_JOBS = ["fix_conflicts", "fix_ci", "fix_both"] as const;
export type FixJob = (typeof FIX_JOBS)[number];

/** The button's words. */
export const FIX_LABEL: Record<FixJob, string> = { fix_conflicts: "Fix conflicts", fix_ci: "Fix CI", fix_both: "Fix conflicts and CI" };
/** What the row says while the started agent is at it. */
export const FIXING_WORD: Record<FixJob, string> = { fix_conflicts: "Fixing conflicts", fix_ci: "Fixing CI", fix_both: "Fixing conflicts and CI" };

export const isFixJob = (value: unknown): value is FixJob => typeof value === "string" && (FIX_JOBS as readonly string[]).includes(value);

/** A pull request as the rule reads it. */
export interface FixPull {
  number: number;
  state: PullState;
  facts: PullFacts | null;
}

/**
 * The job an open pull request needs, or null: a conflict with its base (with
 * failed checks too, both, conflicts first), or failed checks when they are
 * the only thing that stops it. A draft, one in the merge queue, and one
 * whose facts were never read need none.
 */
export function jobOf(pull: FixPull): FixJob | null {
  const facts = pull.facts;
  if (pull.state !== "open" || !facts || facts.inQueue) return null;
  const conflicts = conflictsOf(facts);
  const red = (facts.checks?.failed ?? 0) > 0;
  if (conflicts) return red ? "fix_both" : "fix_conflicts";
  // "Only blockers are failed checks": changes asked for is a person's call, not a mechanical fix.
  if (red && facts.review !== "changes_requested") return "fix_ci";
  return null;
}

/** Who is on a pull request now, read for many at once. */
export interface PullLive {
  /** A chore start on it, still on its way or answered by a session still at work on it. */
  fixing: { job: FixJob; account: string; start: number } | null;
  /** Another agent live on it (checked in on it, on an issue it closes, or on its branch): "Shawn's agent". */
  on: string | null;
}

/** What a row draws for a pull request: the button, the work under way, who is on it, or nothing. */
export type FixView = { kind: "fix"; job: FixJob } | { kind: "fixing"; job: FixJob; account: string } | { kind: "on"; job: FixJob; words: string } | null;

/** The one rule: the button only on a conflicting or red, open, non-draft pull request that closes no parked issue, with nobody live on it. */
export function fixView(pull: FixPull, parked: boolean, live: PullLive | undefined): FixView {
  const job = jobOf(pull);
  if (!job) return null;
  if (live?.fixing) return { kind: "fixing", job: live.fixing.job, account: live.fixing.account };
  if (live?.on) return { kind: "on", job, words: `${live.on} is on it` };
  if (parked) return null;
  return { kind: "fix", job };
}

/** One pull request's place among the facts `fixFacts` reads. */
export interface PullKey {
  number: number;
  closes: readonly number[];
  headRef: string | null;
}

/**
 * For each pull request: whether it closes a parked issue, and who is live on
 * it. Three reads however many pull requests there are. A session counts as
 * live the way the Now line counts it (agent-state.ts `isLive`): it says it
 * is starting or working and called within `LIVE_MINUTES`.
 */
export async function fixFacts(db: Db, pulls: readonly PullKey[], now: Date): Promise<{ parked: Set<number>; live: Map<number, PullLive> }> {
  const parked = new Set<number>();
  const live = new Map<number, PullLive>();
  if (!pulls.length) return { parked, live };
  const numbers = pulls.map((pull) => pull.number);
  const closes = [...new Set(pulls.flatMap((pull) => pull.closes))];
  const branches = [...new Set(pulls.flatMap((pull) => (pull.headRef ? [pull.headRef] : [])))];
  const [held, sessions, chores] = await Promise.all([
    closes.length
      ? db.query<{ number: number }>(`select number from console.github_items where number = any($1::int[]) and not is_pull and labels @> '[{"name":"parked"}]'::jsonb`, [closes])
      : { rows: [] },
    db.query<{ working_on: number | null; branch: string | null; started_at: Date | string; last_seen_at: Date | string; label: string }>(
      "select s.working_on, s.branch, s.started_at, s.last_seen_at, c.label from console.agent_sessions s join console.agent_connections c on c.id = s.connection_id " +
        "where s.last_seen_at >= $1 and s.state in ('starting', 'working') and (s.working_on = any($2::int[]) or s.branch = any($3::text[])) order by s.last_seen_at desc",
      [new Date(now.getTime() - LIVE_MINUTES * 60_000), [...new Set([...numbers, ...closes])], branches],
    ),
    db.query<{ id: string | number; issue: number; job: string | null; account_label: string; created_at: Date | string }>(
      "select id, issue, job, account_label, created_at from console.agent_starts where kind = 'chore' and issue = any($1::int[]) and outcome <> 'failed' and created_at >= $2 order by created_at desc, id desc",
      [numbers, new Date(now.getTime() - QUIET_HOURS * 3_600_000)],
    ),
  ]);
  const parkedIssues = new Set(held.rows.map((row) => row.number));
  for (const pull of pulls) {
    if (pull.closes.some((issue) => parkedIssues.has(issue))) parked.add(pull.number);
    const mine = sessions.rows.filter(
      (row) => isLive(new Date(row.last_seen_at), now) && (row.working_on === pull.number || (row.working_on !== null && pull.closes.includes(row.working_on)) || (pull.headRef !== null && row.branch === pull.headRef)),
    );
    const chore = chores.rows.find((row) => row.issue === pull.number);
    const choreAt = chore ? new Date(chore.created_at) : null;
    // A chore is under way while it is on its way (not yet ten minutes old), or once a session that began after it is live on the pull request itself.
    const underWay =
      chore && choreAt && isFixJob(chore.job) && (isLive(choreAt, now) || mine.some((row) => row.working_on === pull.number && new Date(row.started_at) >= choreAt))
        ? { job: chore.job, account: chore.account_label, start: Number(chore.id) }
        : null;
    const other = mine[0];
    if (underWay || other) live.set(pull.number, { fixing: underWay, on: other ? `${other.label}'s agent` : null });
  }
  return { parked, live };
}

/** Everything a fix start needs, read from the console's copy of GitHub. */
export interface FixTarget extends FixPull, PullKey {
  title: string;
  author: string;
  askedBy: string;
}

/** One pull request as the fix start reads it, or null when the copy does not hold it as a pull request. Read the way its page reads it, so the rule sees what the row showed. */
export async function fixTarget(db: Db, number: number): Promise<FixTarget | null> {
  const found = await item(db, number);
  if (!found?.isPull) return null;
  return {
    number,
    title: found.title,
    state: found.state as PullState,
    facts: found.facts,
    // For a pull request, `linked` is the issues it says it closes.
    closes: found.linked.map((linked) => linked.number),
    headRef: found.facts?.headRef ?? null,
    author: found.author,
    askedBy: found.askedBy,
  };
}

/**
 * Why no fix is started on this pull request, as a sentence, or the job it
 * needs. The same rule as the button (`fixView`), read fresh at the press.
 */
export async function fixRefusal(db: Db, target: FixTarget | null, number: number, now: Date): Promise<{ job: FixJob } | { refusal: string }> {
  if (!target) return { refusal: `#${number} is not a pull request the console holds.` };
  if (target.state === "merged" || target.state === "closed") return { refusal: `#${number} is ${target.state === "merged" ? "merged" : "closed"}.` };
  if (target.state === "draft") return { refusal: `#${number} is a draft.` };
  const job = jobOf(target);
  if (!job) return { refusal: `#${number} neither conflicts with its base nor has failed checks.` };
  const { parked, live } = await fixFacts(db, [target], now);
  const view = fixView(target, parked.has(number), live.get(number));
  if (view?.kind === "fixing") return { refusal: `${view.account}'s agent is already ${FIXING_WORD[view.job].replace(/^./, (first) => first.toLowerCase())} on #${number}.` };
  if (view?.kind === "on") return { refusal: `${view.words}: #${number} is left to it.` };
  if (!view) return { refusal: `#${number} closes a parked issue, which stays with its owner.` };
  return { job: view.job };
}

/** Whether the started agent may queue the pull request: only when the person who pressed opened it or asked for it (AGENTS.md: never queue anyone else's). */
export async function mayQueue(db: Db, target: Pick<FixTarget, "author" | "askedBy">, presser: string): Promise<boolean> {
  if (target.author.toLowerCase() === presser.toLowerCase()) return true;
  return target.askedBy === (await nameFor(db, presser));
}

/**
 * The account a fix goes to first: the one whose agent was last on this
 * pull request's branch, else the one that built an issue it closes. Null
 * leaves the choice to `choose` (starts.ts). A preference, never a refusal:
 * an account with no room is passed over there.
 */
export async function builderOf(db: Db, target: Pick<FixTarget, "headRef" | "closes">): Promise<{ githubId: number; label: string } | null> {
  if (target.headRef) {
    const { rows } = await db.query<{ github_id: string | number; label: string }>(
      "select c.github_id, c.label from console.agent_sessions s join console.agent_connections c on c.id = s.connection_id where s.branch = $1 order by s.last_seen_at desc limit 1",
      [target.headRef],
    );
    if (rows[0]) return { githubId: Number(rows[0].github_id), label: rows[0].label };
  }
  if (target.closes.length) {
    const { rows } = await db.query<{ account_github_id: string | number; account_label: string }>(
      "select account_github_id, account_label from console.agent_starts where kind = 'build' and issue = any($1::int[]) and outcome = 'started' order by created_at desc limit 1",
      [[...target.closes]],
    );
    if (rows[0]) return { githubId: Number(rows[0].account_github_id), label: rows[0].account_label };
  }
  return null;
}

/** Everything the press and the tool share: the checks, then the start. Answers the start, or throws NotStarted with the reason. */
export async function startFix(
  db: Db,
  starts: { start: (ask: StartAsk) => Promise<Started> },
  number: number,
  by: { githubId: number; login: string },
  now: Date,
  agent?: { connectionId: number; label: string; session: string | null },
) {
  const target = await fixTarget(db, number);
  const checked = await fixRefusal(db, target, number, now);
  if ("refusal" in checked || !target) throw new NotStarted("refusal" in checked ? checked.refusal : `#${number} is not a pull request.`);
  const [queue, prefer] = await Promise.all([mayQueue(db, target, by.login), builderOf(db, target)]);
  const started = await starts.start({ kind: "chore", issue: number, job: checked.job, mayQueue: queue, account: null, prefer, by, ...(agent ? { agent } : {}) });
  return { started, job: checked.job, mayQueue: queue };
}

/** What each of these pull requests' rows draws (`fixView`), in the three reads of `fixFacts`. Only the ones that draw something are in the map. */
export async function fixViews(db: Db, pulls: readonly (FixPull & PullKey)[], now: Date): Promise<Map<number, NonNullable<FixView>>> {
  const needing = pulls.filter((pull) => jobOf(pull) !== null);
  const views = new Map<number, NonNullable<FixView>>();
  if (!needing.length) return views;
  const { parked, live } = await fixFacts(db, needing, now);
  for (const pull of needing) {
    const view = fixView(pull, parked.has(pull.number), live.get(pull.number));
    if (view) views.set(pull.number, view);
  }
  return views;
}
