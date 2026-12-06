/**
 * What the sidebar shows that changes (pages.ts `Sidebar`): how many
 * decision cards and access gaps wait on the person, what else waits on them (home.ts), how many
 * pull requests are ready to merge, and the agents at work. The server reads
 * it once for each page it draws. Everything here is the console's own
 * database: no GitHub call holds a page for it.
 */

import { LIVE_MINUTES } from "../agent-state.js";
import { agentsAtWork, rowsOf } from "../agent-talk.js";
import type { Cards } from "../cards.js";
import { CARDS_MOST } from "./card-http.js";
import type { Db } from "../db.js";
import { waitingOn, type Person } from "../home.js";
import { waitingAnswer } from "../hub.js";
import { pullBoard } from "../work.js";
import { SIDEBAR_AGENTS, type Sidebar, type SidebarAgent } from "./pages.js";

export interface SidebarSource {
  db: Db;
  cards: Pick<Cards, "open">;
}

/**
 * The sidebar for `person` at `now`. It lists the Agents page's first two
 * groups, "Needs you" then "Working" (agent-state.ts), one row per issue per
 * account, so its count is theirs and never every session seen. The dot
 * says something waits on a person, and shows only to whoever can act on it.
 */
export async function readSidebar({ db, cards }: SidebarSource, person: Person, now: Date): Promise<Sidebar> {
  // Anyone but the owner reads the board for what waits to be merged; it needs nothing else here, so it is read alongside.
  const live = LIVE_MINUTES * 60_000;
  const [open, seen, board, asked] = await Promise.all([
    cards.open(CARDS_MOST, person),
    agentsAtWork(db, now),
    person.owner ? null : pullBoard(db, now),
    waitingAnswer(db, person.githubId, new Date(now.getTime() - live)),
  ]);
  // What waits leaves out an agent whose plan is already one of the cards, so a thing is counted once.
  const waiting = await waitingOn(db, person, now, undefined, new Set(open.map((card) => card.issue)));
  // For the owner, what waits to be merged is every pull request ready to merge (home.ts).
  const pulls = board ? board.open.filter((pull) => pull.ready?.state === "ready").length : waiting.merge.total;
  const rows = rowsOf(seen);
  const running: SidebarAgent[] = [...rows.filter((row) => row.summary.group === "needs_you"), ...rows.filter((row) => row.summary.group === "working")].map((agent) => ({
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
    // "Needs you" holds the person's cards, what their accounts could not reach, their stalled claims, their accounts on an old prompt, and the incidents,
    // by-hand issues and unranked triage that wait on them (card-pages.ts).
    needsYou: open.length + waiting.gaps.total + waiting.stalled.total + waiting.prompt.total + waiting.incidents.total + waiting.by_hand.total + waiting.triage.total,
    hub: waiting.total + open.length,
    // Until the newest start stops counting as on its way, when the row's symbol stops turning by itself (script.ts `data-until`).
    hubAnswering: asked ? new Date(asked.getTime() + live) : null,
    pulls,
    agents: running.slice(0, SIDEBAR_AGENTS),
    moreAgents: Math.max(0, running.length - SIDEBAR_AGENTS),
  };
}
