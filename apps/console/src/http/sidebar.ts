/**
 * What the sidebar shows that changes (pages.ts `Sidebar`): what waits on
 * the person alone (the Inbox), how many starts wait for a slot, how many
 * pull requests are ready to merge, whether an incident is open, and the
 * agents at work. The server reads
 * it once for each page it draws. Everything here is the console's own
 * database: no GitHub call holds a page for it.
 */

import { isReadyToMerge } from "../facts.js";
import { agentsAtWork, rowsOf } from "../agent-talk.js";
import type { Cards } from "../cards.js";
import { CARDS_MOST } from "./card-http.js";
import type { Db } from "../db.js";
import { inboxCount, waitingOn, type Person } from "../home.js";
import { readyToMergeSaved } from "../item-now.js";
import { afterMet } from "../plan-standing.js";
import { pullBoard } from "../work.js";
import { SIDEBAR_AGENTS, type Sidebar, type SidebarAgent } from "./pages.js";

export interface SidebarSource {
  db: Db;
  cards: Pick<Cards, "open">;
  /** True when the saved rows can be read (item-now.ts `settled`): the ready-to-merge count is then one count of them. */
  saved?: () => Promise<boolean>;
}

/** How many starts wait for a slot: the Queue's count. One count, not the whole line (queue.ts `line`), since every page asks. */
async function waitingStarts(db: Db): Promise<number> {
  // A row waiting after an issue still open waits on that, not on a slot (#7353), so it is not counted.
  const { rows } = await db.query<{ n: string | number }>(`select count(*) as n from console.agent_queue q where q.state = 'waiting' and ${afterMet("q")}`);
  return Number(rows[0]?.n ?? 0);
}

/** How many open pull requests are ready to merge: one count of the saved rows when they can be read, else from the board. */
async function readyToMerge(db: Db, now: Date, saved: SidebarSource["saved"]): Promise<number> {
  if (saved && (await saved())) return readyToMergeSaved(db);
  return (await pullBoard(db, now)).open.filter(isReadyToMerge).length;
}

/**
 * The sidebar for `person` at `now`. It lists the Agents page's first two
 * groups, "Waiting on you" then "Working" (facts.ts `SESSION_STATES`), one row per issue per
 * account, so its count is theirs and never every session seen. The dot
 * says something waits on a person, and shows only to whoever can act on it.
 */
export async function readSidebar({ db, cards, saved }: SidebarSource, person: Person, now: Date): Promise<Sidebar> {
  // Anyone but the owner is told what waits to be merged; it needs nothing else here, so it is read alongside.
  const [open, seen, ready, queue] = await Promise.all([
    cards.open(CARDS_MOST, person),
    agentsAtWork(db, now),
    person.owner ? 0 : readyToMerge(db, now, saved),
    waitingStarts(db),
  ]);
  // What waits leaves out an agent whose plan is already one of the cards, so a thing is counted once.
  const waiting = await waitingOn(db, person, now, undefined, new Set(open.map((card) => card.issue)));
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
    // Only what this person alone clears, one press each, and exactly the rows the Inbox draws (home.ts `INBOX_KINDS`, #7076).
    inbox: inboxCount(waiting, open.length),
    // Starts waiting for a slot: not a build still waiting for its yes, and not a held row.
    queue,
    // The owner's ready pull requests are in the Inbox, each its own row, so they are not counted a second time here.
    pulls: ready,
    incident: waiting.anyIncident,
    agents: running.slice(0, SIDEBAR_AGENTS),
    moreAgents: Math.max(0, running.length - SIDEBAR_AGENTS),
  };
}
