/**
 * What the sidebar shows that changes (pages.ts `Sidebar`): what waits on
 * the person alone in the Inbox, what waits on them on the Work page (#7420),
 * whether an incident is open, and the agents at work. The server reads
 * it once for each page it draws. Everything here is the console's own
 * database: no GitHub call holds a page for it.
 */

import { isReadyToMerge, jobOf } from "../facts.js";
import { fixFacts, fixPullOf, fixView } from "../fixes.js";
import { agentsAtWork, rowsOf } from "../agent-talk.js";
import type { Cards } from "../cards.js";
import { CARDS_MOST } from "./card-http.js";
import type { Db } from "../db.js";
import { inboxCount, waitingOn, type Person } from "../home.js";
import { readyToMergeSaved } from "../item-now.js";
import { pullBoard } from "../work.js";
import { SIDEBAR_AGENTS, type Sidebar, type SidebarAgent } from "./pages.js";

export interface SidebarSource {
  db: Db;
  cards: Pick<Cards, "open">;
  /** True when the saved rows can be read (item-now.ts `settled`): the ready-to-merge count is then one count of them. */
  saved?: () => Promise<boolean>;
}

/** How many open pull requests are ready to merge: one count of the saved rows when they can be read, else from the board. */
async function readyToMerge(db: Db, now: Date, saved: SidebarSource["saved"]): Promise<number> {
  if (saved && (await saved())) return readyToMergeSaved(db);
  return (await pullBoard(db, now)).open.filter(isReadyToMerge).length;
}

/** How many open pull requests draw Fix on the Work page: they conflict or fail, and nobody is on them (fixes.ts `fixView`). */
async function needingFix(db: Db, now: Date): Promise<number> {
  const needing = (await pullBoard(db, now)).open.filter((pull) => jobOf(pull) !== null).map(fixPullOf);
  if (!needing.length) return 0;
  const { held, live } = await fixFacts(db, needing, now);
  return needing.filter((pull) => fixView(pull, held.get(pull.number) ?? null, live.get(pull.number))?.kind === "fix").length;
}

/**
 * The sidebar for `person` at `now`. It lists the Agents page's first two
 * groups, "Waiting on you" then "Working" (facts.ts `SESSION_STATES`), one row per issue per
 * account, so its count is theirs and never every session seen. The dot
 * says something waits on a person, and shows only to whoever can act on it.
 */
export async function readSidebar({ db, cards, saved }: SidebarSource, person: Person, now: Date): Promise<Sidebar> {
  // Everyone, the owner too, is told what waits to be merged (#7180); it needs nothing else here, so it is read alongside.
  const [open, seen, ready, fixes] = await Promise.all([cards.open(CARDS_MOST, person), agentsAtWork(db, now), readyToMerge(db, now, saved), needingFix(db, now)]);
  // A plan's card is the Work page's (#7420): its Review is counted there, and every other card in the Inbox.
  const plans = new Set(open.filter((card) => card.planId !== null).map((card) => card.issue));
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
    // Only what waits on this person, and exactly what the Inbox draws (home.ts `INBOX_KINDS`, #7180). No badge at zero.
    inbox: inboxCount(waiting, open.length - open.filter((card) => card.planId !== null).length),
    // Work's Needs you (#7420): a plan waiting for this person's yes (one row per issue), a pull request ready to merge, and
    // one that needs a fix nobody is on. Ready pull requests are told to everyone, as before (Paul, 12-07).
    work: plans.size + ready + fixes,
    incident: waiting.anyIncident,
    agents: running.slice(0, SIDEBAR_AGENTS),
    moreAgents: Math.max(0, running.length - SIDEBAR_AGENTS),
  };
}
