/**
 * What the sidebar shows that changes (pages.ts `Sidebar`): what waits on
 * the person on the Work page (#7420, #7600: the one "you are needed"
 * number since the Inbox folded into it), whether an incident is open, and
 * the agents at work. The server reads
 * it once for each page it draws. Everything here is the console's own
 * database: no GitHub call holds a page for it.
 */

import { isReadyToMerge, jobOf } from "../facts.js";
import { fixFacts, fixPullOf, fixView } from "../fixes.js";
import { agentsAtWork, rowsOf } from "../agent-talk.js";
import { isWorkPlan, type Cards } from "../cards.js";
import { CARDS_MOST } from "./card-http.js";
import type { Db } from "../db.js";
import { waitingLater, type Person } from "../home.js";
import { stalledNow } from "../stalls.js";
import { once } from "../timing.js";
import { pullBoard } from "../work.js";
import { STITCH_LOGIN } from "../stitch-lanes.js";
import { SIDEBAR_AGENTS, type Sidebar, type SidebarAgent } from "./pages.js";
import { stuckRowsOf, WAITS_READ, waitsCount, waitsOf } from "./work-data.js";

export interface SidebarSource {
  db: Db;
  cards: Pick<Cards, "open">;
  /** True when the saved rows can be read (item-now.ts `settled`): the ready-to-merge count is then one count of them. */
  saved?: () => Promise<boolean>;
}

/** The states of a row still in line (queue.ts). */
const LINE_STATES = "('needs_yes', 'waiting', 'held', 'starting')";

/**
 * The open pull requests that wait on a person on the Work page (#7420): ready to merge, or red with nobody on them (Fix).
 * One read of the saved rows when they can be trusted (item-now.ts, #7177; a stuck pull request is that one), else from the
 * board and who is on each (fixes.ts `fixView`). Each comes with the issues it closes, so a plan's row is counted once.
 */
async function pullsNeedingYou(db: Db, now: Date, saved: SidebarSource["saved"]): Promise<{ number: number; closes: readonly number[] }[]> {
  if (saved && (await saved())) {
    const { rows } = await db.query<{ number: number; is_pull: boolean; closes: number[] | null }>(
      // A Stitch pull request is no row of Needs you (#7758): its own section of Work shows it, so the badge leaves it out too.
      "select n.number, n.is_pull, i.closes from console.item_now n join console.github_items i on i.number = n.number " +
        `where not (n.is_pull and i.author_login is not distinct from '${STITCH_LOGIN}') and ((n.is_pull and n.state = 'ready_to_merge') or (n.stuck_fix in ('fix_conflicts', 'fix_checks') and not exists (` +
        // A fix already pressed and waiting in line draws its chip, not Fix: it needs nobody.
        `select 1 from console.agent_queue q where q.kind = 'chore' and q.issue = n.number and q.state in ${LINE_STATES})))`,
    );
    // A red pull request that closes a claimed issue is saved as that issue's fix (stalls.ts): it counts once, under the issue.
    return rows.map((row) => ({ number: row.number, closes: row.is_pull ? (row.closes ?? []) : [row.number] }));
  }
  const open = (await pullBoard(db, now)).open.filter((pull) => pull.author !== STITCH_LOGIN);
  const needing = open.filter((pull) => jobOf(pull) !== null).map(fixPullOf);
  const { held, live } = needing.length ? await fixFacts(db, needing, now) : { held: new Map(), live: new Map() };
  const inLine = needing.length
    ? new Set((await db.query<{ issue: number }>(`select issue from console.agent_queue where kind = 'chore' and issue = any($1::int[]) and state in ${LINE_STATES}`, [needing.map((pull) => pull.number)])).rows.map((row) => row.issue))
    : new Set<number>();
  const fixing = needing.filter((pull) => !inLine.has(pull.number) && fixView(pull, held.get(pull.number) ?? null, live.get(pull.number))?.kind === "fix");
  return [...open.filter(isReadyToMerge), ...fixing];
}

/**
 * The sidebar for `person` at `now`. It lists the Agents page's first two
 * groups, "Waiting on you" then "Working" (facts.ts `SESSION_STATES`), one row per issue per
 * account, so its count is theirs and never every session seen. The dot
 * says something waits on a person, and shows only to whoever can act on it.
 */
export async function readSidebar({ db, cards, saved }: SidebarSource, person: Person, now: Date): Promise<Sidebar> {
  // Everyone, the owner too, is told what waits to be merged (#7180); it needs nothing else here, so it is read alongside.
  // What waits is read beside the rest and cut once the cards are known (#7665): one round trip, not two in a row.
  // The owner's stuck claims (#7646, every one, read once a request) are read alongside too; anyone else's come with what waits.
  const [open, seen, pulls, waitingCut, allStuck] = await Promise.all([
    cards.open(CARDS_MOST, person),
    agentsAtWork(db, now),
    pullsNeedingYou(db, now, saved),
    waitingLater(db, person, now, WAITS_READ),
    person.owner ? once("stalledNow", () => stalledNow(db)) : null,
  ]);
  // A plan's card is its issue's row on Work (#7420), counted once per issue; any other card is a row of its own (#7600).
  const plans = new Set(open.filter(isWorkPlan).map((card) => card.issue));
  // What waits leaves out an agent whose plan is already one of the cards, so a thing is counted once; read at the length Work reads it.
  const waiting = waitingCut(new Set(open.map((card) => card.issue)));
  // The stuck claims Work shows this person (#7646): every one for the owner, anyone else's own (home.ts `stuck`).
  const claims = allStuck ?? waiting.stuck.rows;
  const counted = pulls.filter((pull) => !pull.closes.some((issue) => plans.has(issue)));
  const rows = rowsOf(seen);
  const running: SidebarAgent[] = [...rows.filter((row) => row.summary.now === "waiting_on_you"), ...rows.filter((row) => row.summary.now === "working")].map((agent) => ({
    id: agent.id,
    label: agent.label,
    on: agent.workingOn === null ? "No issue named" : `#${agent.workingOn}${agent.title ? ` ${agent.title}` : ""}`,
    words: agent.summary.words,
    symbol: agent.summary.symbol,
    until: agent.summary.until,
    // Only someone who can act on it is told: the owner answers anyone's and merges, everyone else their own accounts' (cards.ts `mayAnswer`).
    needsPerson: agent.summary.who === "owner" ? person.owner : agent.summary.who === "person" && (person.owner || agent.githubId === person.githubId),
  }));
  return {
    // Work's Needs you (#7420): a plan waiting for this person's yes (one row per issue), a pull request ready to merge, and
    // one that needs a fix nobody is on. Ready pull requests are told to everyone, as before (Paul, 12-07).
    // A pull request closing a plan's issue is that plan's row, so it is not counted again (work-data.ts).
    // Then what was the Inbox's (#7600), by the rule Needs you draws its rows with (work-data.ts `waitsOf`), and what is stuck
    // that is not one of those rows already (#7646, `stuckRowsOf`). No badge at zero.
    work: plans.size + counted.length + waitsCount(waitsOf(open, waiting, new Set(claims.map((claim) => claim.number)))) + stuckRowsOf(claims, { plans, pulls }),
    incident: waiting.anyIncident,
    agents: running.slice(0, SIDEBAR_AGENTS),
    moreAgents: Math.max(0, running.length - SIDEBAR_AGENTS),
  };
}
