/**
 * "Fix conflicts" and "Fix checks" on a pull request (#7052): whether someone
 * is already on a pull request that needs a mechanical job (facts.ts
 * `jobOf`), and the start that does it. A press is the yes, so this kind of start (`chore`)
 * has no plan and no card. Its steps are START_STEPS.chore (starts.ts).
 *
 * One rule decides the button for the Work page's rows, an issue's pull
 * request strip, a pull request's own page and the `fix_conflicts` tool, so
 * they cannot disagree: `fixView` draws what `fixRefusal` would allow, from
 * one shape of pull request (`fixPullOf`).
 */

import type { Db } from "./db.js";
import { DEFAULT_FLAG_HOURS, FIXING_WORD, fixingPhrase, isFixJob, isLive, jobOf, LIVE_MINUTES, type FixJob, type FixPull, type PressNow, type Symbol } from "./facts.js";
import { NotStarted, type Placed, type QueueAsk } from "./starts.js";
import { item, type PullFacts, type PullState } from "./work.js";

/** Who is on a pull request now, read for many at once. */
export interface PullLive {
  /** A chore start on it, still on its way or answered by a session still at work on it. */
  fixing: { job: FixJob; account: string; start: number } | null;
  /** Another agent live on it (checked in on it, on an issue it closes, or on its branch): "Shawn's agent". */
  on: string | null;
}

/**
 * What a row draws for a pull request: the button, the work under way, who is on it, or nothing. `pressed` is a page's
 * status after a Fix press (#7182, presses.ts): while it is `open` it takes the button's place, and once the fix has
 * ended the button is back beside it (`again`).
 */
export type FixView =
  | { kind: "fix"; job: FixJob }
  | { kind: "fixing"; job: FixJob; account: string }
  | { kind: "on"; job: FixJob; words: string }
  /** `job` is the one it needs now: null once a fix's push has cleared it, when the chip says Pushed and no button comes back. */
  | { kind: "pressed"; job: FixJob | null; press: PressNow; again: boolean }
  | null;

/** What a fix view says in place of the conflict or the failed checks: the work under way, or who is on it. A press says itself, on its chip. */
export const fixWords = (fix: NonNullable<FixView> | null): string | null => (fix?.kind === "fixing" ? FIXING_WORD[fix.job] : fix?.kind === "on" ? fix.words : null);

/**
 * The symbol a fix view draws in place of the pull request's own: the work under way, or a press's status while it is
 * open. A press that has ended is history: the mark is the pull request's state now (#7420). Null for the rest.
 */
export const fixSymbol = (fix: NonNullable<FixView> | null): Symbol | null => (fix?.kind === "fixing" ? "run" : fix?.kind === "pressed" && fix.press.open ? fix.press.symbol : null);

/**
 * Whether a fix's "Pushed" is out of date (#7420, Paul 12-08): the pull request was read after the push and needs a fix
 * again (main moved and it conflicts, or its checks failed). The press is then history, and the row draws what the pull
 * request needs now, never a green "Pushed".
 */
export const pushOutdated = (press: Pick<PressNow, "pushedAt">, pull: FixPull): boolean =>
  press.pushedAt !== undefined && pull.facts !== null && pull.facts.readAt.getTime() > press.pushedAt.getTime() && jobOf(pull) !== null;

/**
 * Why a pull request gets no button however it stands: it closes a parked
 * issue, or it was opened by someone who is not one of the console's people
 * (no Claude connection here). An outsider's pull request, a fork's above
 * all, is never checked out and run by an agent holding this team's
 * credentials from one press.
 */
export type FixHold = "parked" | "outside" | null;

/** The one rule: the button only on a conflicting or red, open, non-draft pull request of the team's that closes no parked issue, with nobody live on it. */
export function fixView(pull: FixPull, hold: FixHold, live: PullLive | undefined): FixView {
  const job = jobOf(pull);
  if (!job || hold === "outside") return null;
  // The job it needs now, not the one the fix was started for: a merge that settled a conflict can turn the checks red.
  if (live?.fixing) return { kind: "fixing", job, account: live.fixing.account };
  if (live?.on) return { kind: "on", job, words: `${live.on} is on it` };
  if (hold === "parked") return null;
  return { kind: "fix", job };
}


/** One pull request's place among the facts `fixFacts` reads. `closes` is the numbers its body names, as the copy keeps them. */
export interface PullKey {
  number: number;
  closes: readonly number[];
  headRef: string | null;
  author: string;
}

/** What counts as a fix asked for: one Anthropic started, has not answered yet, or never answered (it may have started). The same rule as starts.ts `COUNTED`, so the row and a second press agree. */
const ASKED_FIX = "(outcome <> 'failed' or reason = 'no_answer')";

/**
 * For each pull request: why it is held (`FixHold`), and who is live on it.
 * Four reads however many pull requests there are. A session counts as live
 * the way the Now line counts it (facts.ts `isLive`): it says it is
 * starting or working and called within `LIVE_MINUTES`. `except` leaves the
 * asking session out, as `start_agent` does: an agent is not its own conflict.
 */
export async function fixFacts(db: Db, pulls: readonly PullKey[], now: Date, except: string | null = null): Promise<{ held: Map<number, NonNullable<FixHold>>; live: Map<number, PullLive> }> {
  const held = new Map<number, NonNullable<FixHold>>();
  const live = new Map<number, PullLive>();
  if (!pulls.length) return { held, live };
  const numbers = pulls.map((pull) => pull.number);
  const closes = [...new Set(pulls.flatMap((pull) => pull.closes))];
  const branches = [...new Set(pulls.flatMap((pull) => (pull.headRef ? [pull.headRef] : [])))];
  const authors = [...new Set(pulls.map((pull) => pull.author.toLowerCase()))];
  const [parkedRows, team, sessions, chores] = await Promise.all([
    closes.length
      ? db.query<{ number: number }>(`select number from console.github_items where number = any($1::int[]) and not is_pull and labels @> '[{"name":"parked"}]'::jsonb`, [closes])
      : { rows: [] },
    db.query<{ login: string }>("select distinct lower(github_login) as login from console.agent_connections where lower(github_login) = any($1::text[])", [authors]),
    db.query<{ id: string; working_on: number | null; branch: string | null; started_at: Date | string; last_seen_at: Date | string; label: string }>(
      "select s.id, s.working_on, s.branch, s.started_at, s.last_seen_at, c.label from console.agent_sessions s join console.agent_connections c on c.id = s.connection_id " +
        "where s.last_seen_at >= $1 and s.state in ('starting', 'working') and (s.working_on = any($2::int[]) or s.branch = any($3::text[])) order by s.last_seen_at desc",
      [new Date(now.getTime() - LIVE_MINUTES * 60_000), [...new Set([...numbers, ...closes])], branches],
    ),
    db.query<{ id: string | number; issue: number; job: string | null; account_label: string; created_at: Date | string }>(
      `select id, issue, job, account_label, created_at from console.agent_starts where kind = 'chore' and issue = any($1::int[]) and ${ASKED_FIX} and created_at >= $2 order by created_at desc, id desc`,
      [numbers, new Date(now.getTime() - DEFAULT_FLAG_HOURS * 3_600_000)],
    ),
  ]);
  const parkedIssues = new Set(parkedRows.rows.map((row) => row.number));
  const people = new Set(team.rows.map((row) => row.login));
  for (const pull of pulls) {
    if (!people.has(pull.author.toLowerCase())) held.set(pull.number, "outside");
    else if (pull.closes.some((issue) => parkedIssues.has(issue))) held.set(pull.number, "parked");
    const mine = sessions.rows.filter(
      (row) =>
        row.id !== except &&
        isLive(new Date(row.last_seen_at), now) &&
        (row.working_on === pull.number || (row.working_on !== null && pull.closes.includes(row.working_on)) || (pull.headRef !== null && row.branch === pull.headRef)),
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
  return { held, live };
}

/** A pull request as the rule reads it, from a Work row, an issue's pull request, or the copy itself: one shape, so the three cannot disagree. */
export const fixPullOf = (pull: { number: number; state: PullState; facts: PullFacts | null; closes: readonly number[]; author: string }): FixPull & PullKey => ({
  number: pull.number,
  state: pull.state,
  facts: pull.facts,
  closes: pull.closes,
  headRef: pull.facts?.headRef ?? null,
  author: pull.author,
});

/** One pull request as the fix start and its own page read it, or null when the copy does not hold it as a pull request. */
export async function fixTarget(db: Db, number: number): Promise<(FixPull & PullKey) | null> {
  const found = await item(db, number);
  if (!found?.isPull) return null;
  // `closes` as the copy keeps it, as the Work row has it: `linked` leaves out what the copy does not hold.
  const { rows } = await db.query<{ closes: number[] | null; author_login: string | null }>("select closes, author_login from console.github_items where number = $1", [number]);
  return fixPullOf({ number, state: found.state as PullState, facts: found.facts, closes: rows[0]?.closes ?? [], author: rows[0]?.author_login ?? "" });
}

/**
 * Why no fix is started on this pull request, as a sentence, or the job it
 * needs. The same rule as the button (`fixView`), read fresh at the press.
 */
export async function fixRefusal(db: Db, target: (FixPull & PullKey) | null, number: number, now: Date, except: string | null = null): Promise<{ job: FixJob } | { refusal: string; fixing?: FixJob }> {
  if (!target) return { refusal: `#${number} is not a pull request the console holds.` };
  if (target.state === "merged" || target.state === "closed") return { refusal: `#${number} is ${target.state === "merged" ? "merged" : "closed"}.` };
  if (target.state === "draft") return { refusal: `#${number} is a draft.` };
  const job = jobOf(target);
  if (!job) return { refusal: `#${number} neither conflicts with its base nor has failed checks (with no changes asked for).` };
  const { held, live } = await fixFacts(db, [target], now, except);
  const hold = held.get(number) ?? null;
  if (hold === "outside") return { refusal: `#${number} was opened by ${target.author || "someone"}, who has no Claude connection here. An agent does not run an outside pull request's code.` };
  const view = fixView(target, hold, live.get(number));
  if (view?.kind === "fixing") return { refusal: `${view.account}'s agent is already ${fixingPhrase(view.job)} on #${number}.`, fixing: view.job };
  if (view?.kind === "on") return { refusal: `${view.words}: #${number} is left to it.` };
  if (view?.kind !== "fix") return { refusal: `#${number} closes a parked issue, which stays with its owner.` };
  return { job: view.job };
}

/**
 * Whether the started agent may queue the pull request: only when the person
 * who pressed opened it. Not from "Asked by", which the pull request's own
 * body writes (AGENTS.md: a session never queues anyone else's).
 */
export const mayQueue = (target: Pick<PullKey, "author">, presser: string): boolean => target.author.toLowerCase() === presser.toLowerCase();

/**
 * The account a fix goes to first: the one whose agent was last on this
 * pull request's branch, else the one that built an issue it closes. Null
 * leaves the choice to `choose` (starts.ts). A preference, never a refusal:
 * an account with no room, or whose task runs an older prompt, is passed over there.
 */
export async function builderOf(db: Db, target: Pick<PullKey, "headRef" | "closes">): Promise<{ githubId: number; label: string } | null> {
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

/** Everything the press and the tool share: the checks, then the start queue (queue.ts). Answers what came of it, or throws NotStarted with the reason. */
export async function startFix(
  db: Db,
  queue: { add: (ask: QueueAsk) => Promise<Placed> },
  number: number,
  by: { githubId: number; login: string },
  now: Date,
  agent?: { connectionId: number; label: string; session: string | null },
) {
  const target = await fixTarget(db, number);
  const checked = await fixRefusal(db, target, number, now, agent?.session ?? null);
  // A fix already under way is not refused (#7182): the queue hands the press that fix's row or start, `already`, so a
  // second press shows the same status and starts no second agent. With neither open in the line (a fix whose pull request
  // is in the merge queue, one Anthropic never answered), it is refused with the same reason, as before.
  const job = "refusal" in checked ? checked.fixing : checked.job;
  if (!job || !target) throw new NotStarted("refusal" in checked ? checked.refusal : `#${number} is not a pull request.`);
  const may = mayQueue(target, by.login);
  const prefer = await builderOf(db, target);
  const onlyIfOpen = "refusal" in checked ? checked.refusal : undefined;
  const placed = await queue.add({ kind: "chore", issue: number, job, mayQueue: may, account: null, prefer, by, ...(onlyIfOpen ? { onlyIfOpen } : {}), ...(agent ? { agent } : {}) });
  return { placed, job, mayQueue: may };
}

/**
 * What each of these pull requests' rows draws (`fixView`), in the reads of `fixFacts`. Only the ones that draw something
 * are in the map. With `presses` (presses.ts `pressesOn`, read by a page), a pull request whose Fix was pressed shows what
 * came of it in the button's place (#7182).
 */
export async function fixViews(db: Db, pulls: readonly (FixPull & PullKey)[], now: Date, presses?: ReadonlyMap<number, PressNow>): Promise<Map<number, NonNullable<FixView>>> {
  const needing = pulls.filter((pull) => jobOf(pull) !== null);
  const views = new Map<number, NonNullable<FixView>>();
  const { held, live } = needing.length ? await fixFacts(db, needing, now) : { held: new Map<number, NonNullable<FixHold>>(), live: new Map<number, PullLive>() };
  for (const pull of pulls) {
    const job = jobOf(pull);
    const view = job ? fixView(pull, held.get(pull.number) ?? null, live.get(pull.number)) : null;
    const said = presses?.get(pull.number);
    const press = said && !pushOutdated(said, pull) ? said : undefined;
    // A press still open takes the button's place whatever else is true, even once its push has cleared what needed a
    // fix (it then says Pushed until its start ends); one that has ended is said beside the button, which is back.
    if (press && held.get(pull.number) !== "outside" && (press.open || view?.kind === "fix")) views.set(pull.number, { kind: "pressed", job, press, again: !press.open && view?.kind === "fix" });
    else if (view) views.set(pull.number, view);
  }
  return views;
}
