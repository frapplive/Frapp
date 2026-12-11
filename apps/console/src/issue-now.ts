/**
 * What is happening on an issue now, as one line at the top of its page
 * (#6950), and whether an agent is live on it (the test the page's confirm
 * before a second start and `start_agent`'s `again` share). Everything here
 * is drawn from facts the console already holds: the issue's pull requests
 * as the copy of GitHub has them, the agents that called the console about
 * it, the starts made on it, a plan waiting for a yes, and the stuck
 * rule's flag. No HTML: the page draws the symbol, the words and the control.
 */

import { agentsOn, madeBy, type WorkingAgent } from "./agent-talk.js";
import { sessionKey } from "./session-key.js";
import { DEFAULT_FLAG_HOURS, isLive, LIVE_MINUTES, openPullState, START_WORD, type Symbol, type Who } from "./facts.js";
import type { Db } from "./db.js";
import { holdLine, type Hold } from "./hold-words.js";
import type { InvestigateView } from "./investigate-view.js";
import { standingWords, waitsForYes, type PlanStanding } from "./plan-standing.js";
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
  /** For a start not yet checked in, its kind: a second start of the same kind within ten minutes is refused anyway (starts.ts). */
  kind: "plan" | "build" | null;
  /** When it stops counting as live if nothing else happens. */
  until: Date;
}

const lowerFirst = (text: string) => text.replace(/^./, (letter) => letter.toLowerCase());

/** "just now", "7 minutes ago", "5 hours ago", "2 days ago": a last call is minutes old, but a session can have started days ago. */
export function minutesAgo(at: Date, now: Date): string {
  const minutes = Math.floor((now.getTime() - at.getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 120) return `${minutes} ${minutes === 1 ? "minute" : "minutes"} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours} hours ago`;
  return `${Math.floor(hours / 24)} days ago`;
}

/**
 * The agents live on this one issue, newest first: a session whose state
 * sentence is live (facts.ts `stateSentence`: it says it is starting or working, and
 * called within `LIVE_MINUTES`), and a start that Anthropic took or has not
 * answered yet, made within `LIVE_MINUTES`, whose session has not checked in.
 * A plan start is done once a plan was posted on the issue after it,
 * whether or not its session was matched (`planPostedAt`: the newest plan on the issue, whatever became
 * of it). A stuck claim is not live: it has had no activity for hours.
 */
export function liveWork(
  issue: number,
  agents: readonly WorkingAgent[],
  starts: readonly StartRow[],
  now: Date,
  planPostedAt: Date | null = null,
  /** Starts known to have reached a session that has since left this issue (`answeredStarts`). */
  answered: ReadonlyMap<number, unknown> = new Map(),
): LiveWork[] {
  const on = agents.filter((agent) => agent.workingOn === issue);
  const sessions = on
    .filter((agent) => agent.summary.live)
    .map((agent) => ({ words: `${agent.label}'s agent is ${lowerFirst(agent.summary.words)}`, account: agent.label, at: agent.lastSeenAt, startedAt: agent.startedAt,
      session: true,
      planStart: false,
      kind: null,
      until: agent.summary.until ?? new Date(agent.lastSeenAt.getTime() + LIVE_MINUTES * 60_000),
    }));
  const waiting = starts
    .filter(
      (start) =>
        start.issue === issue &&
        (start.kind === "plan" || start.kind === "build") &&
        (start.outcome === "asked" || start.outcome === "started") &&
        isLive(start.at, now) &&
        !(start.kind === "plan" && planPostedAt !== null && planPostedAt >= start.at) &&
        !answered.has(start.id) &&
        !on.some((agent) => madeBy(start, agent)),
    )
    .map((start) => ({
      words: `${start.account}'s agent was started to ${start.kind === "plan" ? "plan" : "build"} it and has not checked in yet`,
      account: start.account,
      at: start.at,
      startedAt: start.at,
      session: false,
      planStart: start.kind === "plan",
      kind: start.kind === "plan" ? ("plan" as const) : ("build" as const),
      until: new Date(start.at.getTime() + LIVE_MINUTES * 60_000),
    }));
  return [...sessions, ...waiting].sort((a, b) => b.at.getTime() - a.at.getTime());
}

/** Who is live on one issue, read from the console's own tables: what the page's start and `start_agent` both ask before a start. */
export async function liveOn(
  db: Db,
  desk: Pick<Starts, "forIssue" | "lastPlanAt">,
  issue: number,
  now: Date,
  /** The session asking, left out: a session that checked in on an issue and then starts a plan for it is not its own conflict. */
  except: string | null = null,
): Promise<LiveWork[]> {
  const [seen, made] = await Promise.all([agentsOn(db, [issue], now), desk.forIssue(issue)]);
  const on = seen.filter((agent) => agent.id !== except);
  const { answered, planAt } = await answeredStarts(db, desk, issue, on, made, now);
  return liveWork(issue, on, made, now, planAt, answered);
}

/**
 * Whether the start asked for would be refused anyway as a second press: a
 * start of the same kind on the issue, still on its way, under ten minutes
 * old (starts.ts `SAME_START_MINUTES`, the same as `LIVE_MINUTES`). Asking
 * "Start another?" then would only lead to that refusal, so the start goes
 * straight to it.
 */
export const sameKindOnItsWay = (live: readonly LiveWork[], kind: string) => live.some((one) => !one.session && one.kind === kind);

/**
 * The plan and build starts on an issue that no session on its page answers
 * for, but that did reach a session: a plan was posted after it (a plan
 * start), or a session reported the start's link and has since left the
 * issue (stopped with no issue named, or moved on). Such a start is neither
 * on its way nor one that "did not check in". Read only when there is a
 * start to ask about, so most pages make no extra read.
 */
export async function answeredStarts(
  db: Db,
  desk: Pick<Starts, "lastPlanAt">,
  issue: number,
  agents: readonly WorkingAgent[],
  starts: readonly StartRow[],
  now: Date,
): Promise<{ answered: Map<number, "plan" | "session">; planAt: Date | null }> {
  const loose = starts.filter(
    (start) =>
      start.issue === issue &&
      (start.kind === "plan" || start.kind === "build") &&
      start.outcome === "started" &&
      now.getTime() - start.at.getTime() < DEFAULT_FLAG_HOURS * 3_600_000 &&
      !agents.some((agent) => madeBy(start, agent)),
  );
  const answered = new Map<number, "plan" | "session">();
  if (!loose.length) return { answered, planAt: null };
  const keys = [...new Set(loose.flatMap((start) => (start.sessionUrl ? [sessionKey(start.sessionUrl)] : [])))];
  const [planAt, links] = await Promise.all([
    loose.some((start) => start.kind === "plan") ? desk.lastPlanAt(issue) : null,
    keys.length
      ? db
          .query<{ session_link: string }>("select session_link from console.agent_sessions where session_link like any($1::text[])", [keys.map((key) => `%${key}%`)])
          .then(({ rows }) => new Set(rows.map((row) => sessionKey(row.session_link))))
      : new Set<string>(),
  ]);
  for (const start of loose) {
    if (start.kind === "plan" && planAt !== null && planAt >= start.at) answered.set(start.id, "plan");
    else if (start.sessionUrl && links.has(sessionKey(start.sessionUrl))) answered.set(start.id, "session");
  }
  return { answered, planAt };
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

/** "25 hours", "3 days": how long a stuck claim has had no activity. */
export function quietFor(since: Date, now: Date): string {
  const hours = Math.max(0, Math.floor((now.getTime() - since.getTime()) / 3_600_000));
  if (hours < 48) return `${hours} ${hours === 1 ? "hour" : "hours"}`;
  return `${Math.floor(hours / 24)} days`;
}

/** The one control beside the line, where a person can act. */
export type NowAction =
  /** Answer the plan's card, at `href` (where its card is answered: its issue's row on Work). */
  | { kind: "card"; plan: number; card: number | null; href?: string }
  /** Release the stuck claim, or start another agent. */
  | { kind: "stall" }
  /** Start an agent (the Agents section's menu). */
  | { kind: "start" }
  /** Move it out of triage. */
  | { kind: "backlog" }
  /** Investigate the incident (#7059). */
  | { kind: "investigate" };

export interface NowLine {
  symbol: Symbol;
  words: string;
  who: Who;
  action: NowAction | null;
  /** For a live agent's line: when it lapses, so an open page draws itself again then. */
  until?: Date;
}

export interface NowFacts {
  number: number;
  state: WorkState | PullState;
  /** Its pull requests as the copy holds them (work.ts `Item.pulls`). */
  pulls: readonly PullAt[];
  /** `liveWork` for this issue. */
  live: readonly LiveWork[];
  /** A plan on it that has not been built, its open card, and where it stands (plan-standing.ts); left out, it waits for a yes. */
  plan: { id: number; card: number | null; standing?: PlanStanding } | null;
  /** What the stuck rule holds of it (stalls.ts). */
  stall: Stall | null;
  /** The account whose `claimed:` label it carries. */
  claimedBy: string | null;
  /** Whether an agent can be started on it from the page. */
  canStart: boolean;
  /** For an open incident: what "Investigate" draws (investigations.ts `investigateView`). */
  investigate?: InvestigateView;
  /** Who held it, for a parked issue (work.ts `Item.hold`, #7035). */
  hold?: Hold | null;
}

const line = (symbol: Symbol, words: string, who: Who, action: NowAction | null = null): NowLine => ({ symbol, words, who, action });
const newest = (pulls: readonly PullAt[]) => [...pulls].sort((a, b) => b.number - a.number);

/**
 * The line, first match wins (#6950): a pull request merged on a closed
 * issue; one in the merge queue; an open pull request; an agent live on it;
 * a merged pull request on an issue still open; a plan waiting for a yes, or
 * where its build stands once it was answered (plan-standing.ts); a
 * stuck claim; a pull request closed with nothing since; someone holding
 * it with nobody live; nobody on it.
 */
export function nowLine(facts: NowFacts, now: Date): NowLine {
  const open = !["done", "dropped", "merged", "closed"].includes(facts.state);
  const pulls = newest(facts.pulls);
  const start: NowAction | null = facts.canStart ? { kind: "start" } : null;

  const merged = pulls.find((pull) => pull.state === "merged");
  if (merged && !open) return line("mg", `#${merged.number} merged`, null);
  // The owner's hold (#7035) comes before anything an agent, a pull request or a plan says: it is what stops them all.
  if (open && facts.hold) return line("off", holdLine(facts.hold), null);
  const queued = pulls.find((pull) => (pull.state === "open" || pull.state === "draft") && pull.facts?.inQueue);
  const openPull = queued ?? pulls.find((pull) => pull.state === "open" || pull.state === "draft");
  if (openPull) {
    const state = openPullState(openPull);
    return line(state.symbol, state.words, state.who);
  }
  if (facts.state === "done") return line("ok", "Closed as done", null);
  if (facts.state === "dropped") return line("off", "Closed as not planned", null);

  // An incident (#7059): its investigation under way, then its finding, come before anything else an agent does on it.
  const look = facts.investigate ?? null;
  if (look?.kind === "investigating") return line("run", `${look.account}'s agent is investigating it`, "agent");
  if (look?.kind === "finding") return line("wt", `Finding ready: plan ${look.plan} waits for an answer`, "person", { kind: "card", plan: look.plan, card: look.card });

  const [live] = facts.live;
  if (live)
    return {
      ...line("run", `${live.words}, ${live.session ? "last call" : "started"} ${minutesAgo(live.at, now)}${facts.live.length > 1 ? ` (and ${facts.live.length - 1} more)` : ""}`, "agent"),
      until: live.until,
    };
  // A merged pull request on an issue that is still open (one reopened, or not closed by its merge) comes after open work and a live agent:
  // an old fix that did not hold is not what is happening now.
  // An incident stays open after a fix merges ("Refs #N"): it is the owner's to close, and another look is what can be done now.
  if (look?.kind === "investigate") return line("bad", "Open incident. Nobody is on it", "owner", { kind: "investigate" });
  if (merged) return line("wt", `#${merged.number} merged, and the issue is still open`, "person");

  if (facts.plan) {
    const said = standingWords(facts.plan.id, facts.plan.standing);
    if (waitsForYes(facts.plan.standing)) return line(said.symbol, said.words, "person", { kind: "card", plan: facts.plan.id, card: facts.plan.card });
    // Answered (#7187): its build is in the start queue, which waits on a free slot and on nobody; or it was closed with
    // no build, and the plan can still be built from the Agents section's menu.
    return line(said.symbol, facts.plan.standing?.kind === "no_build" ? `Plan ${facts.plan.id}: ${said.words.toLowerCase()}` : said.words, null, facts.plan.standing?.kind === "no_build" ? start : null);
  }

  const stall = facts.stall && !facts.stall.releasedAt ? facts.stall : null;
  if (stall) {
    const holder = facts.claimedBy ?? stall.lastBy;
    return line("wt", `${START_WORD.stuck}${holder ? `: ${holder},` : ":"} no activity for ${quietFor(stall.lastActivityAt, now)}. ${releaseWords(stall, now)}`, "person", { kind: "stall" });
  }

  if (facts.state === "parked") return line("off", holdLine(null), null);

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
