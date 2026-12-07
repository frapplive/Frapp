/**
 * What the sidebar shows that changes (pages.ts `Sidebar`): what waits on
 * the person alone (the Inbox), the Hub messages meant for them (while the
 * console has a Hub, #7172), how many
 * pull requests are ready to merge, whether an incident is open, and the
 * agents at work. The server reads
 * it once for each page it draws. Everything here is the console's own
 * database: no GitHub call holds a page for it.
 */

import { LIVE_MINUTES } from "../agent-state.js";
import { agentsAtWork, rowsOf } from "../agent-talk.js";
import type { Cards } from "../cards.js";
import { CARDS_MOST } from "./card-http.js";
import type { Db } from "../db.js";
import { inboxCount, waitingOn, type Person } from "../home.js";
import { unreadForYou, waitingAnswer } from "../hub.js";
import { HUB_ENABLED } from "../hub-switch.js";
import { pullBoard } from "../work.js";
import { SIDEBAR_AGENTS, type Sidebar, type SidebarAgent } from "./pages.js";

export interface SidebarSource {
  db: Db;
  cards: Pick<Cards, "open">;
  /** Whether the console has a Hub (hub-switch.ts `HUB_ENABLED`, the default). Without one its two reads are not made and its row is not drawn. */
  hub?: boolean;
}

/**
 * The sidebar for `person` at `now`. It lists the Agents page's first two
 * groups, "Waiting on you" then "Working" (agent-state.ts), one row per issue per
 * account, so its count is theirs and never every session seen. The dot
 * says something waits on a person, and shows only to whoever can act on it.
 */
export async function readSidebar({ db, cards, hub = HUB_ENABLED }: SidebarSource, person: Person, now: Date): Promise<Sidebar> {
  // Anyone but the owner reads the board for what waits to be merged; it needs nothing else here, so it is read alongside.
  const live = LIVE_MINUTES * 60_000;
  const [open, seen, board, asked, forYou] = await Promise.all([
    cards.open(CARDS_MOST, person),
    agentsAtWork(db, now),
    person.owner ? null : pullBoard(db, now),
    hub ? waitingAnswer(db, person.githubId, new Date(now.getTime() - live)) : null,
    hub ? unreadForYou(db, person, now) : null,
  ]);
  // What waits leaves out an agent whose plan is already one of the cards, so a thing is counted once.
  const waiting = await waitingOn(db, person, now, undefined, new Set(open.map((card) => card.issue)));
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
    // Only what this person alone clears, one press each, and exactly the rows the Inbox draws (home.ts `INBOX_KINDS`, #7076).
    inbox: inboxCount(waiting, open.length),
    // Unread messages meant for them: an @mention, or a reply under their own message (hub.ts). Other unread gets no number.
    hub: forYou,
    // Until the newest start stops counting as on its way, when the row's symbol stops turning by itself (script.ts `data-until`).
    hubAnswering: asked ? new Date(asked.getTime() + live) : null,
    // The owner's ready pull requests are in the Inbox, each its own row, so they are not counted a second time here.
    pulls: board ? board.open.filter((pull) => pull.ready?.state === "ready").length : 0,
    incident: waiting.anyIncident,
    agents: running.slice(0, SIDEBAR_AGENTS),
    moreAgents: Math.max(0, running.length - SIDEBAR_AGENTS),
  };
}
