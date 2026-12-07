/**
 * What is true of an agent's work, as one sentence, made in one place
 * (#6875). Every page and tool that shows an agent's state asks here: the
 * Agents page and the sidebar, an issue's Agents section, the agent's own
 * page, the rows under what waits on a person, and `list_agents`.
 *
 * The agent's own check-in word ("waiting for review") says what it last
 * told the console, which is often no longer true: its pull request may have
 * merged since, or never been opened. So the sentence is drawn from what the
 * console's copy of GitHub holds about the pull request for its work, and
 * says who acts next. The check and conflict facts come only from
 * `readinessOf` and `conflictsOf` (work.ts), so they are never read a second
 * way. No HTML here: a page draws the symbol and the words.
 */

import type { Symbol } from "./http/pages.js";
import { standingWords, waitsForYes, type PlanStanding } from "./plan-standing.js";
import { DEFAULT_FLAG_HOURS } from "./settings.js";
import type { AnyKind } from "./starts.js";
import { conflictsOf, readinessOf, type PullAt, type PullState, type WorkState } from "./work.js";

/**
 * How long a session may go without a call before it is no longer counted
 * at work: it is "stuck" while a pull request of its issue is open and
 * nothing waits on a person, and finished when none is. It is the
 * stalled-claim rule's flag time (`stall_flag_hours`, settings.ts and
 * stalls.ts), so a session and its issue are called quiet by one number;
 * a caller that has read the setting passes it as `quietHours`.
 */
export const QUIET_HOURS = DEFAULT_FLAG_HOURS;

/**
 * How recently a session must have called the console to count as live
 * (#6950): the one test for the running symbol, an issue's Now line, the
 * confirm before a second start on a page, and `start_agent`'s `again`.
 * Agents call often while they work, but a long build step can go quiet, so
 * this is one number, easy to change.
 */
export const LIVE_MINUTES = 10;

/** True while the last call is under `LIVE_MINUTES` old. */
export const isLive = (lastSeenAt: Date, now: Date, minutes: number = LIVE_MINUTES) => now.getTime() - lastSeenAt.getTime() < minutes * 60_000;

/** Who acts next: the agent, the person it acts for or who answers its plan, the owner (a merge), or nobody. */
export type Who = "agent" | "person" | "owner" | null;

/** Where an agent's row belongs on the Agents page, in the page's order. */
export const GROUPS = ["needs_you", "working", "stuck", "finished"] as const;
export type Group = (typeof GROUPS)[number];

export interface StateSentence {
  words: string;
  symbol: Symbol;
  tone: "plain" | "good" | "warn" | "bad";
  who: Who;
  finished: boolean;
  group: Group;
  /**
   * True while the agent is at work right now: it says it is starting or working, its last call is under
   * `LIVE_MINUTES` old, and its work is not over. Whatever the sentence says (an open pull request's checks
   * included), this is what the start guard and an issue's Now line test (issue-now.ts).
   */
  live: boolean;
  /** When `live` lapses if it makes no other call, so an open page can draw itself again then (script.ts). Null when not live. */
  until: Date | null;
}

/** What the sentence is made from. */
export interface StateFacts {
  /** The agent's own check-in word, or null when it never checked in. */
  state: string | null;
  /** The one line it gave with its check-in. */
  note: string | null;
  lastSeenAt: Date;
  /** Where the issue it is on stands, as the copy holds it; null when the copy has no such issue. */
  issueState: WorkState | PullState | null;
  /** The pull request for its work (`pullOf`). */
  pull: PullAt | null;
  /** A plan on its issue that has not been built, and where it stands (plan-standing.ts); left out, it waits for a yes. */
  planWaiting: { id: number; standing?: PlanStanding } | null;
  /** The newest plan this session posted, whatever became of it. */
  ownPlan: { id: number; state: "waiting" | "built" | "replaced" } | null;
  /** What the console started it for, when it was started from the console. */
  kind: AnyKind | null;
  /** The flag time as set (settings.ts); `QUIET_HOURS` when left out. */
  quietHours?: number;
}

/**
 * The pull request an agent's state is read from. In order: one made from
 * the branch the session checked in with (which ties a session to its pull
 * request even when the body never names the issue), then one whose body
 * says it closes the issue. Of several, the open one, else the newest.
 *
 * Of the ones that only name the issue, a closed or merged one counts only
 * when it merged after the session started (`since`): an earlier attempt's
 * pull request, closed or merged before this session began, says nothing
 * about this session's work.
 */
export function pullOf(pulls: readonly PullAt[], on: { branch: string | null; issue: number | null; since?: Date | null }): PullAt | null {
  const best = (found: readonly PullAt[]) => found.find((pull) => pull.state === "open" || pull.state === "draft") ?? [...found].sort((a, b) => b.number - a.number)[0] ?? null;
  const byBranch = on.branch ? pulls.filter((pull) => pull.headRef === on.branch) : [];
  if (byBranch.length) return best(byBranch);
  const issue = on.issue;
  if (issue === null) return null;
  const since = on.since ?? null;
  return best(
    pulls.filter(
      (pull) => pull.closes.includes(issue) && (pull.state === "open" || pull.state === "draft" || (pull.state === "merged" && since !== null && pull.mergedAt !== null && pull.mergedAt >= since)),
    ),
  );
}

const isOpenPull = (pull: PullAt | null) => pull?.state === "open" || pull?.state === "draft";
const firstLine = (text: string) => text.split("\n")[0]?.trim() ?? "";

/** What one pull request's checks say, in a few words: "checks passing", "checks failed: lint, test". */
export function checksWords(pull: PullAt): string {
  const checks = pull.facts?.checks;
  if (!pull.facts) return "not read yet";
  if (!checks) return "checks not read";
  if (checks.failed > 0) return `checks failed: ${checks.failedNames.join(", ") || `${checks.failed} of ${checks.total}`}${checks.failed > checks.failedNames.length && checks.failedNames.length ? " and more" : ""}`;
  if (checks.running > 0) return "checks running";
  if (checks.total === 0) return "checks not started";
  return "checks passing";
}

/** One open pull request's state: what an issue's top row and an agent's sentence both say. */
export function openPullState(pull: PullAt): { words: string; symbol: Symbol; tone: StateSentence["tone"]; who: Who } {
  const facts = pull.facts;
  const ready = readinessOf(facts);
  const base = facts?.baseRef ?? "main";
  // Waiting in the queue is not work happening on it, so it does not spin (#6950).
  if (ready.state === "queued") return { words: `#${pull.number} in the merge queue`, symbol: "wt", tone: "plain", who: null };
  if (facts && conflictsOf(facts)) return { words: `#${pull.number} conflicts with ${base}`, symbol: "bad", tone: "bad", who: "agent" };
  if (facts?.checks && facts.checks.failed > 0) return { words: `#${pull.number} ${checksWords(pull)}`, symbol: "bad", tone: "bad", who: "agent" };
  if (facts?.review === "changes_requested") return { words: `#${pull.number}: changes asked for`, symbol: "bad", tone: "bad", who: "agent" };
  if (pull.state === "draft") return { words: `Draft pull request #${pull.number}, ${checksWords(pull)}`, symbol: "dr", tone: "plain", who: "agent" };
  if (ready.state === "ready") return { words: `Waiting on the owner's merge of #${pull.number}`, symbol: "wt", tone: "plain", who: "owner" };
  // Only checks that are running spin (#6950): facts not read yet, or no checks started, are said as what they are.
  if (!facts || !facts.checks) return { words: `Pull request #${pull.number} open, not read yet`, symbol: "idle", tone: "plain", who: null };
  if (facts.checks.running > 0) return { words: `Pull request #${pull.number} open, checks running`, symbol: "run", tone: "plain", who: null };
  if (facts.checks.total === 0) return { words: `Pull request #${pull.number} open, checks not started`, symbol: "wt", tone: "plain", who: null };
  return { words: `Pull request #${pull.number} open: ${(ready.reasons[0] ?? "not ready").replace(/^./, (letter) => letter.toLowerCase())}`, symbol: "wt", tone: "plain", who: null };
}

const sentence = (words: string, symbol: Symbol, tone: StateSentence["tone"], who: Who, finished: boolean, quiet: boolean): StateSentence => ({
  words,
  symbol,
  tone,
  who,
  finished,
  group: finished ? "finished" : who === "person" || who === "owner" ? "needs_you" : quiet ? "stuck" : "working",
  live: false,
  until: null,
});

/** "no call for 40 minutes", "no call for 3 hours": how long a session that says it is working has been silent. */
export function silentFor(lastSeenAt: Date, now: Date): string {
  const minutes = Math.max(0, Math.floor((now.getTime() - lastSeenAt.getTime()) / 60_000));
  if (minutes < 120) return `no call for ${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
  return `no call for ${Math.floor(minutes / 60)} hours`;
}

/** True when the session has made no call for the flag time: `hours`, or `QUIET_HOURS` when left out. */
export const isQuiet = (lastSeenAt: Date, now: Date, hours: number = QUIET_HOURS) => now.getTime() - lastSeenAt.getTime() >= hours * 3_600_000;

/**
 * Whether nothing more is expected of the agent: its pull request merged or
 * closed, its issue closed, it checked in as done, it was a plan session
 * whose plan was built or replaced, or it has been quiet for the flag time
 * with no open pull request, or its plan was answered with something that
 * builds nothing. A row that waits on a person (a plan waiting for a yes, a green pull request waiting on the merge, a blocked agent, one
 * that says it is done with no pull request found) never counts as
 * finished, however long it has been quiet.
 */
export function isFinished(facts: StateFacts, now: Date): boolean {
  return stateSentence(facts, now).finished;
}

/** The one sentence for an agent's state. */
export function stateSentence(facts: StateFacts, now: Date): StateSentence {
  const said = sentenceOf(facts, now);
  const live = !said.finished && (facts.state === "working" || facts.state === "starting") && isLive(facts.lastSeenAt, now);
  return { ...said, live, until: live ? new Date(facts.lastSeenAt.getTime() + LIVE_MINUTES * 60_000) : null };
}

function sentenceOf(facts: StateFacts, now: Date): StateSentence {
  const { pull } = facts;
  const quiet = isQuiet(facts.lastSeenAt, now, facts.quietHours);
  if (pull?.state === "merged") return sentence(`#${pull.number} merged`, "mg", "good", null, true, quiet);
  if (pull?.state === "closed") return sentence(`#${pull.number} closed without merging`, "off", "plain", null, true, quiet);
  if (facts.issueState === "done" || facts.issueState === "dropped") return sentence(facts.issueState === "done" ? "Issue closed as done" : "Issue closed, not planned", "off", "plain", null, true, quiet);
  if (facts.state === "blocked") {
    const note = facts.note ? firstLine(facts.note) : "";
    return sentence(note ? `Blocked: ${note}` : "Blocked", "wt", "warn", "person", false, quiet);
  }
  const answered = facts.planWaiting && !waitsForYes(facts.planWaiting.standing) ? facts.planWaiting : null;
  if (facts.planWaiting && !answered) return sentence(standingWords(facts.planWaiting.id, facts.planWaiting.standing).words, "wt", "plain", "person", false, quiet);
  if (pull && isOpenPull(pull)) {
    const open = openPullState(pull);
    return sentence(open.words, open.symbol, open.tone, open.who, false, quiet);
  }
  // Answered (#7187), and said only after an open pull request, which is what is happening now. A plan answered with no
  // build stays `waiting` for good and is tied to every session of its account on the issue, so a session at work there
  // keeps its own sentence below; any other is finished. A build in the start queue waits on a free slot, not on a person
  // and not on this session, so its row is under Working however long the session has been quiet.
  const atWork = facts.state === "working" || facts.state === "starting";
  if (answered && answered.standing?.kind !== "no_build") {
    const said = standingWords(answered.id, answered.standing);
    return sentence(said.words, said.symbol, "plain", null, false, false);
  }
  if (answered && !atWork && facts.state !== "done") {
    const said = standingWords(answered.id, answered.standing);
    return sentence(said.words, said.symbol, "plain", null, true, quiet);
  }
  if (facts.state === "done") return sentence("Done", "ok", "good", null, true, quiet);
  // A plan session is finished once its plan was built or replaced: the build is its own session.
  if (facts.ownPlan && facts.ownPlan.state !== "waiting") return sentence(`Plan ${facts.ownPlan.id} ${facts.ownPlan.state === "built" ? "built" : "replaced"}`, "ok", "good", null, true, quiet);
  // Its account ran out of room, with no plan waiting, no pull request open and no plan of its own built or replaced: nothing more comes of this session, and a person picks the work up in another account or after the reset.
  if (facts.state === "limit_hit") return sentence("Stopped at its account's usage limit", "wt", "warn", "person", false, quiet);
  // It says it is done and nothing shows it: a person has to look, however long it has been quiet.
  if (facts.state === "waiting_for_review") return sentence("Says it is done; no pull request found", "wt", "warn", "person", false, quiet);
  // From here no pull request of its work is open and nothing waits on a person, so a quiet session is finished.
  if (quiet) return sentence(facts.state ? "Stopped calling" : "Has not checked in", "idle", "plain", null, true, quiet);
  if (facts.state === "working" || facts.state === "starting") {
    const words = facts.state === "starting" ? "Starting" : facts.kind === "plan" ? "Writing the plan" : facts.kind === "build" ? "Building" : facts.kind === "answer" ? "Answering" : facts.kind === "investigate" ? "Investigating" : "Working";
    // It spins only while it is calling (#6950). Past that, and before the quiet hours, the words say how long it has been silent.
    if (isLive(facts.lastSeenAt, now)) return sentence(words, "run", "plain", "agent", false, quiet);
    return sentence(`${words}, ${silentFor(facts.lastSeenAt, now)}`, "wt", "plain", "agent", false, quiet);
  }
  return sentence("Has not checked in", "idle", "plain", null, false, quiet);
}

/** The Claude session id a link carries, as a pattern TypeScript and Postgres both read: `sessionKey` here, and `substring(… from '…')` in SQL. */
export const SESSION_ID = "session_[A-Za-z0-9]+";

/**
 * What ties a session's own link to the start that made it: the
 * `session_…` id both carry. A session reports its link at check-in and
 * Anthropic answers a start with one, and the two can differ around the id
 * (a host, a path). A link with no such id is compared whole.
 */
export const sessionKey = (link: string) => new RegExp(SESSION_ID).exec(link)?.[0] ?? link;

/**
 * Whether a start made this session: by the link Anthropic answered with,
 * else by its account and issue for a session that began after the start
 * was made.
 */
export const madeBy = (
  start: { sessionUrl: string | null; account: string; issue: number | null; at: Date },
  agent: { sessionLink: string | null; label: string; workingOn: number | null; startedAt: Date },
) =>
  start.sessionUrl && agent.sessionLink ? sessionKey(start.sessionUrl) === sessionKey(agent.sessionLink) : agent.label === start.account && agent.workingOn === start.issue && agent.startedAt >= start.at;
