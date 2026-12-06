/**
 * What is happening on an issue now, as one line at the top of its page
 * (#6950), and whether an agent is live on it (the test the page's confirm
 * before a second start and `start_agent`'s `again` share). Everything here
 * is drawn from facts the console already holds: the issue's pull requests
 * as the copy of GitHub has them, the agents that called the console about
 * it, the starts made on it, a plan waiting for a yes, and the stalled-claim
 * rule's flag. No HTML: the page draws the symbol, the words and the control.
 */

import { isLive, madeBy, openPullState, type Who } from "./agent-state.js";
import { agentsOn, type WorkingAgent } from "./agent-talk.js";
import type { Db } from "./db.js";
import type { Symbol } from "./http/pages.js";
import type { StartRow, Starts } from "./starts.js";
import type { Stall } from "./stalls.js";
import type { PullAt, PullState, WorkState } from "./work.js";

/** One agent at work on the issue right now. */
export interface LiveWork {
  /** "Shawn's agent is writing the plan": who and what, without the time. */
  words: string;
  /** The account it runs in. */
  account: string;
  /** Its last call to the console, or when the start was made for one that has not checked in. */
  at: Date;
  /** When it was started: the session's start, or the start's. */
  startedAt: Date;
  /** True for a session that has called the console; false for a start that has not checked in yet. */
  session: boolean;
  /** True for a plan start that has not checked in: a plan posted since would mean it did its work. */
  planStart: boolean;
}

const lowerFirst = (text: string) => text.replace(/^./, (letter) => letter.toLowerCase());

/** "just now", "1 minute ago", "7 minutes ago": a live agent's last call is at most a few minutes old. */
export function minutesAgo(at: Date, now: Date): string {
  const minutes = Math.floor((now.getTime() - at.getTime()) / 60_000);
  if (minutes < 1) return "just now";
  return `${minutes} ${minutes === 1 ? "minute" : "minutes"} ago`;
}

/**
 * The agents live on this one issue, newest first: a session whose state
 * sentence is live (agent-state.ts: it says it is starting or working, and
 * called within `LIVE_MINUTES`), and a start that Anthropic took or has not
 * answered yet, made within `LIVE_MINUTES`, whose session has not checked in.
 * A plan start is done once a plan was posted on the issue after it,
 * whether or not its session was matched (`planPostedAt`: the newest plan on the issue, whatever became
 * of it). A stalled claim is not live: it has had no activity for hours.
 */
export function liveWork(issue: number, agents: readonly WorkingAgent[], starts: readonly StartRow[], now: Date, planPostedAt: Date | null = null): LiveWork[] {
  const on = agents.filter((agent) => agent.workingOn === issue);
  const sessions = on
    .filter((agent) => agent.summary.live)
    .map((agent) => ({ words: `${agent.label}'s agent is ${lowerFirst(agent.summary.words)}`, account: agent.label, at: agent.lastSeenAt, startedAt: agent.startedAt, session: true, planStart: false }));
  const waiting = starts
    .filter(
      (start) =>
        start.issue === issue &&
        (start.kind === "plan" || start.kind === "build") &&
        (start.outcome === "asked" || start.outcome === "started") &&
        isLive(start.at, now) &&
        !(start.kind === "plan" && planPostedAt !== null && planPostedAt >= start.at) &&
        !on.some((agent) => madeBy(start, agent)),
    )
    .map((start) => ({
      words: `${start.account}'s agent was started to ${start.kind === "plan" ? "plan" : "build"} it and has not checked in yet`,
      account: start.account,
      at: start.at,
      startedAt: start.at,
      session: false,
      planStart: start.kind === "plan",
    }));
  return [...sessions, ...waiting].sort((a, b) => b.at.getTime() - a.at.getTime());
}

/** Who is live on one issue, read from the console's own tables: what the page's start and `start_agent` both ask before a start. */
export async function liveOn(db: Db, desk: Pick<Starts, "forIssue" | "lastPlanAt">, issue: number, now: Date): Promise<LiveWork[]> {
  const [on, made] = await Promise.all([agentsOn(db, [issue], now), desk.forIssue(issue)]);
  return liveWorkRead(issue, on, made, now, desk);
}

/**
 * `liveWork`, reading when the newest plan was posted only when it can
 * matter: a fresh plan start that no session answered. Most pages have
 * none, so they make no extra read (the request budgets of #6947).
 */
export async function liveWorkRead(issue: number, agents: readonly WorkingAgent[], starts: readonly StartRow[], now: Date, desk: Pick<Starts, "lastPlanAt">): Promise<LiveWork[]> {
  const live = liveWork(issue, agents, starts, now);
  if (!live.some((one) => one.planStart)) return live;
  return liveWork(issue, agents, starts, now, await desk.lastPlanAt(issue));
}

/** What a start refused for a live agent says, on the page and from `start_agent`. */
export function liveWords(live: readonly LiveWork[], now: Date): string {
  const [first] = live;
  if (!first) return "";
  const more = live.length > 1 ? ` (and ${live.length - 1} more)` : "";
  return `${first.words}, started ${minutesAgo(first.startedAt, now)}${more}`;
}

/** "Releases itself in 23 hours": when the hourly pass gives a flagged claim back, if nothing happens on it first. */
export function releaseWords(stall: Pick<Stall, "releaseAt">, now: Date): string {
  const left = stall.releaseAt.getTime() - now.getTime();
  // Past its time and still here: the pass gives back at most ten an hour, and only once GitHub is connected and takes it, so no time is promised.
  if (left <= 0) return "Due for release";
  const hours = Math.floor(left / 3_600_000);
  if (hours < 1) return "Releases itself within the hour";
  if (hours < 48) return `Releases itself in ${hours} ${hours === 1 ? "hour" : "hours"}`;
  return `Releases itself in ${Math.floor(hours / 24)} days`;
}

/** "25 hours", "3 days": how long a stalled claim has had no activity. */
function quietFor(since: Date, now: Date): string {
  const hours = Math.max(0, Math.floor((now.getTime() - since.getTime()) / 3_600_000));
  if (hours < 48) return `${hours} ${hours === 1 ? "hour" : "hours"}`;
  return `${Math.floor(hours / 24)} days`;
}

/** The one control beside the line, where a person can act. */
export type NowAction =
  /** Answer the plan's card. */
  | { kind: "card"; plan: number; card: number | null }
  /** Release the stalled claim, or start another agent (Needs you). */
  | { kind: "stall" }
  /** Start an agent (the Agents section's menu). */
  | { kind: "start" }
  /** Move it out of triage. */
  | { kind: "backlog" };

export interface NowLine {
  symbol: Symbol;
  words: string;
  who: Who;
  action: NowAction | null;
}

export interface NowFacts {
  number: number;
  state: WorkState | PullState;
  /** Its pull requests as the copy holds them (work.ts `Item.pulls`). */
  pulls: readonly PullAt[];
  /** `liveWork` for this issue. */
  live: readonly LiveWork[];
  /** A plan on it that waits for a yes, and its open card. */
  plan: { id: number; card: number | null } | null;
  /** What the stalled-claim rule holds of it. */
  stall: Stall | null;
  /** The account whose `claimed:` label it carries. */
  claimedBy: string | null;
  /** Whether an agent can be started on it from the page. */
  canStart: boolean;
}

const line = (symbol: Symbol, words: string, who: Who, action: NowAction | null = null): NowLine => ({ symbol, words, who, action });
const newest = (pulls: readonly PullAt[]) => [...pulls].sort((a, b) => b.number - a.number);

/**
 * The line, first match wins (#6950): a pull request merged or in the merge
 * queue; an open pull request; an agent live on it; a plan waiting for a
 * yes; a stalled claim; a pull request closed with nothing since; someone
 * holding it with nobody live; nobody on it.
 */
export function nowLine(facts: NowFacts, now: Date): NowLine {
  const open = !["done", "dropped", "merged", "closed"].includes(facts.state);
  const pulls = newest(facts.pulls);
  const start: NowAction | null = facts.canStart ? { kind: "start" } : null;

  const merged = pulls.find((pull) => pull.state === "merged");
  if (merged) return open ? line("wt", `#${merged.number} merged, and the issue is still open`, "person") : line("mg", `#${merged.number} merged`, null);
  const queued = pulls.find((pull) => (pull.state === "open" || pull.state === "draft") && pull.facts?.inQueue);
  const openPull = queued ?? pulls.find((pull) => pull.state === "open" || pull.state === "draft");
  if (openPull) {
    const state = openPullState(openPull);
    return line(state.symbol, state.words, state.who);
  }
  if (facts.state === "done") return line("ok", "Closed as done", null);
  if (facts.state === "dropped") return line("off", "Closed as not planned", null);

  const [live] = facts.live;
  if (live) return line("run", `${live.words}, ${live.session ? "last call" : "started"} ${minutesAgo(live.at, now)}${facts.live.length > 1 ? ` (and ${facts.live.length - 1} more)` : ""}`, "agent");

  if (facts.plan) return line("wt", `Plan ${facts.plan.id} waits for a yes`, "person", { kind: "card", plan: facts.plan.id, card: facts.plan.card });

  const stall = facts.stall && !facts.stall.releasedAt ? facts.stall : null;
  if (stall) {
    const holder = facts.claimedBy ?? stall.lastBy;
    return line("wt", `Stalled${holder ? `: ${holder},` : ":"} no activity for ${quietFor(stall.lastActivityAt, now)}. ${releaseWords(stall, now)}`, "person", { kind: "stall" });
  }

  if (facts.state === "parked") return line("off", "Parked by its owner", null);

  const [last] = pulls;
  if (last?.state === "closed")
    return line(
      "off",
      `Its pull request #${last.number} was closed without merging. ${facts.claimedBy ? `${facts.claimedBy} still holds it, with no agent live` : "Nobody is on it"}`,
      "person",
      start,
    );
  if (facts.state === "in_review") return line("wt", "In review, but no pull request is linked", "person", start);
  if (facts.claimedBy) return line("hand", `${facts.claimedBy} holds it, with no agent live on it`, null, start);
  if (facts.state === "triage") return line("dr", "Waiting in triage. Nobody is on it", "person", { kind: "backlog" });
  return line("idle", "Nobody is on it", "person", start);
}
