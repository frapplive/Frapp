/**
 * What the sidebar shows that changes (pages.ts `Sidebar`): how many
 * decision cards wait on the person, the Hub's "For you" count, how many
 * pull requests are ready to merge, and the agents at work. The server reads
 * it once for each page it draws. Everything here is the console's own
 * database: no GitHub call holds a page for it.
 */

import { agentsSeen } from "../agent-door.js";
import { AGENTS_SEEN_HOURS } from "../agent-talk.js";
import type { Cards } from "../cards.js";
import { HOME_MOST } from "./card-http.js";
import type { Db } from "../db.js";
import { waitingOn, type Person } from "../home.js";
import type { Starts } from "../starts.js";
import { pullBoard } from "../work.js";
import { SIDEBAR_AGENTS, type Sidebar, type SidebarAgent } from "./pages.js";

export interface SidebarSource {
  db: Db;
  cards: Pick<Cards, "open">;
  starts: Pick<Starts, "plansWaiting">;
}

/**
 * The sidebar for `person` at `now`. An agent is running when it called in
 * the last `AGENTS_SEEN_HOURS` and its last check-in was not "done", the
 * same window the Agents page uses. It needs a person when it is blocked or
 * a plan it posted waits for a yes, and the dot shows only to whoever can act on it.
 */
export async function readSidebar({ db, cards, starts }: SidebarSource, person: Person, now: Date): Promise<Sidebar> {
  const [open, seen, plans] = await Promise.all([
    cards.open(HOME_MOST, person),
    agentsSeen(db, new Date(now.getTime() - AGENTS_SEEN_HOURS * 3_600_000)),
    starts.plansWaiting(),
  ]);
  // "For you" leaves out an agent whose plan is already one of the cards above it, so its count does too.
  const waiting = await waitingOn(db, person, now, undefined, new Set(open.map((card) => card.issue)));
  // For the owner, what waits to be merged is every pull request ready to merge; anyone else reads the board.
  const pulls = person.owner ? waiting.merge.total : (await pullBoard(db, now)).open.filter((pull) => pull.ready?.state === "ready").length;
  const planned = new Set(plans.flatMap((plan) => (plan.bySession ? [plan.bySession] : [])));
  const running: SidebarAgent[] = seen
    .filter((agent) => agent.state !== "done")
    .map((agent) => ({
      id: agent.id,
      label: agent.label,
      on: agent.workingOn === null ? "No issue named" : `#${agent.workingOn}${agent.title ? ` ${agent.title}` : ""}`,
      state: agent.state,
      // Only someone who can act on it is told: the owner answers anyone's, everyone else their own accounts' (cards.ts `mayAnswer`).
      needsPerson: (agent.state === "blocked" || planned.has(agent.id)) && (person.owner || agent.githubId === person.githubId),
    }));
  return {
    needsYou: open.length,
    hub: waiting.total + open.length,
    pulls,
    agents: running.slice(0, SIDEBAR_AGENTS),
    moreAgents: Math.max(0, running.length - SIDEBAR_AGENTS),
  };
}
