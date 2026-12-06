import { describe, expect, it } from "vitest";

import { stateSentence } from "./agent-state.js";
import type { WorkingAgent } from "./agent-talk.js";
import { liveWork, liveWords, nowLine, type NowFacts } from "./issue-now.js";
import { startState } from "./http/start-pages.js";
import { STYLES } from "./http/styles.js";
import { symbolOf } from "./http/work-pages.js";
import type { StartRow } from "./starts.js";
import type { Stall } from "./stalls.js";
import type { PullAt, PullFacts } from "./work.js";

/**
 * What is happening on an issue now (#6950): the line at the top of its
 * page, one case per step of its order, the #6720 shape it was asked for
 * (a stalled claim with a closed pull request, then the same with a plan
 * just started), and who counts as live for the start guard.
 */

const NOON = new Date("2026-12-05T23:00:00Z");
const minutesAgo = (minutes: number) => new Date(NOON.getTime() - minutes * 60_000);
const hoursAgo = (hours: number) => minutesAgo(hours * 60);

const facts = (over: Partial<PullFacts> = {}): PullFacts => ({
  headRef: "claude/work",
  baseRef: "main",
  additions: 1,
  deletions: 1,
  files: 1,
  mergeable: true,
  mergeableState: "clean",
  autoMerge: false,
  checks: { total: 30, passed: 30, failed: 0, running: 0, failedNames: [] },
  review: "none",
  inQueue: false,
  readAt: NOON,
  ...over,
});
const pull = (number: number, over: Partial<PullAt> = {}): PullAt => ({ number, title: `Pull ${number}`, state: "open", closes: [6720], mergedAt: null, headRef: "claude/work", facts: facts(), ...over });

const stall = (over: Partial<Stall> = {}): Stall => ({
  number: 6720,
  title: "New look",
  flaggedAt: hoursAgo(1),
  stalledSince: hoursAgo(1),
  releaseAt: new Date(NOON.getTime() + 23 * 3_600_000 + 60_000),
  releasedAt: null,
  lastActivityAt: hoursAgo(25),
  lastBy: "Account B",
  lastGithubId: 1,
  branch: null,
  pull: 6762,
  ...over,
});

/** An agent on the issue, with its sentence made the way agent-talk.ts makes it. */
const agent = (over: { label?: string; state?: string; kind?: "plan" | "build" | null; lastSeenAt?: Date; startedAt?: Date; sessionLink?: string | null; workingOn?: number } = {}): WorkingAgent => {
  const lastSeenAt = over.lastSeenAt ?? minutesAgo(1);
  const summary = stateSentence(
    { state: over.state ?? "working", note: null, lastSeenAt, issueState: "in_progress", pull: null, planWaiting: null, ownPlan: null, kind: over.kind ?? "plan" },
    NOON,
  );
  return {
    label: over.label ?? "Shawn",
    workingOn: over.workingOn ?? 6720,
    lastSeenAt,
    startedAt: over.startedAt ?? minutesAgo(2),
    sessionLink: over.sessionLink ?? null,
    summary,
  } as unknown as WorkingAgent;
};

const start = (over: Partial<StartRow> = {}): StartRow => ({
  id: 110,
  account: "Shawn",
  accountLogin: "shawn",
  kind: "plan",
  issue: 6720,
  message: null,
  title: "New look",
  by: "pdcarlson",
  byAgent: null,
  outcome: "started",
  reason: null,
  sessionUrl: "https://claude.ai/code/session_abc",
  at: minutesAgo(1),
  ...over,
});

const base = (over: Partial<NowFacts> = {}): NowFacts => ({ number: 6720, state: "in_progress", pulls: [], live: [], plan: null, stall: null, claimedBy: null, canStart: true, ...over });
const said = (over: Partial<NowFacts>) => nowLine(base(over), NOON);

describe("the Now line", () => {
  it("takes the first that holds, in order", () => {
    const live = liveWork(6720, [agent()], [], NOON);
    const cases: [Partial<NowFacts>, string, string, string | null][] = [
      [{ pulls: [pull(9, { state: "merged", mergedAt: hoursAgo(1) })], state: "done" }, "#9 merged", "mg", null],
      [{ pulls: [pull(9, { state: "merged", mergedAt: hoursAgo(1) })] }, "#9 merged, and the issue is still open", "wt", null],
      [{ pulls: [pull(9, { facts: facts({ inQueue: true }) })], live }, "#9 in the merge queue", "wt", null],
      [{ pulls: [pull(9)], live }, "Waiting on the owner's merge of #9", "wt", null],
      [{ pulls: [pull(9, { facts: facts({ checks: { total: 3, passed: 1, failed: 2, running: 0, failedNames: ["lint", "test"] } }) })] }, "#9 checks failed: lint, test", "bad", null],
      [{ state: "done" }, "Closed as done", "ok", null],
      [{ live, plan: { id: 58, card: 4 }, stall: stall() }, "Shawn's agent is writing the plan, last call 1 minute ago", "run", null],
      [{ plan: { id: 58, card: 4 }, stall: stall() }, "Plan 58 waits for a yes", "wt", "card"],
      [{ stall: stall(), claimedBy: "Account B" }, "Stalled: Account B, no activity for 25 hours. Releases itself in 23 hours", "wt", "stall"],
      [{ pulls: [pull(6762, { state: "closed" })] }, "Its pull request #6762 was closed without merging. Nobody is on it", "off", "start"],
      [{ state: "in_review" }, "In review, but no pull request is linked", "wt", "start"],
      [{ claimedBy: "Account B" }, "Account B holds it, with no agent live on it", "hand", "start"],
      [{ state: "triage" }, "Waiting in triage. Nobody is on it", "dr", "backlog"],
      [{ state: "backlog" }, "Nobody is on it", "idle", "start"],
    ];
    for (const [over, words, symbol, action] of cases) {
      const line = said(over);
      expect({ words: line.words, symbol: line.symbol, action: line.action?.kind ?? null }).toEqual({ words, symbol, action });
    }
    // With nothing to press, there is no control.
    expect(said({ state: "backlog", canStart: false }).action).toBeNull();
  });

  it("says the #6720 shape: stalled with a closed pull request, then a plan just started", () => {
    const frozen = base({ pulls: [pull(6762, { state: "closed" })], stall: stall(), claimedBy: "Account B" });
    expect(nowLine(frozen, NOON)).toMatchObject({ symbol: "wt", words: "Stalled: Account B, no activity for 25 hours. Releases itself in 23 hours", action: { kind: "stall" } });
    // Paul starts a plan in Shawn's account: the start has not checked in, so it is what is happening now.
    const started = liveWork(6720, [], [start()], NOON);
    expect(nowLine({ ...frozen, live: started }, NOON)).toMatchObject({ symbol: "run", words: "Shawn's agent was started to plan it and has not checked in yet, started 1 minute ago", action: null });
    // Once its session checks in, the session is the one live row, not the start too.
    const checkedIn = liveWork(6720, [agent({ state: "starting", sessionLink: "https://claude.ai/code/session_abc" })], [start()], NOON);
    expect(checkedIn.map((one) => one.words)).toEqual(["Shawn's agent is starting"]);
  });
});

describe("who is live on an issue", () => {
  it("counts a calling session and a fresh start, and nothing else", () => {
    // A session quiet past LIVE_MINUTES, or one waiting on a person, is not live.
    expect(liveWork(6720, [agent({ lastSeenAt: minutesAgo(30) })], [], NOON)).toEqual([]);
    expect(liveWork(6720, [agent({ state: "waiting_for_review" })], [], NOON)).toEqual([]);
    // One on another issue is not live on this one.
    expect(liveWork(6720, [agent({ workingOn: 1 })], [], NOON)).toEqual([]);
    // A start past LIVE_MINUTES, a failed one, a test, and a plan start whose plan has since been posted are not live.
    expect(liveWork(6720, [], [start({ at: minutesAgo(20) })], NOON)).toEqual([]);
    expect(liveWork(6720, [], [start({ outcome: "failed" })], NOON)).toEqual([]);
    expect(liveWork(6720, [], [start({ kind: "test" })], NOON)).toEqual([]);
    expect(liveWork(6720, [], [start({ at: minutesAgo(5) })], NOON, minutesAgo(1))).toEqual([]);
    // A build start is live until it checks in, a plan posted before it or not.
    expect(liveWork(6720, [], [start({ kind: "build", at: minutesAgo(1) })], NOON, minutesAgo(5))).toHaveLength(1);
    // A stalled claim is not an agent: with no session and no start, nobody is live.
    expect(liveWork(6720, [], [], NOON)).toEqual([]);
  });

  it("names who is live, for the confirm and for start_agent", () => {
    const live = liveWork(6720, [agent({ startedAt: minutesAgo(1) })], [], NOON);
    expect(liveWords(live, NOON)).toBe("Shawn's agent is writing the plan, started 1 minute ago");
    const two = liveWork(6720, [agent({ startedAt: minutesAgo(1) }), agent({ label: "Account B", lastSeenAt: minutesAgo(3) })], [], NOON);
    expect(liveWords(two, NOON)).toBe("Shawn's agent is writing the plan, started 1 minute ago (and 1 more)");
  });
});

describe("the running symbol", () => {
  it("turns, holds still for reduced motion, and the board's In progress has a still mark of its own", () => {
    expect(STYLES).toMatch(/\.s\.run\{[^}]*animation:s-run 1\.2s linear infinite/);
    expect(STYLES).toContain("@keyframes s-run{");
    expect(STYLES).toContain("@media (prefers-reduced-motion:reduce){.s.run{animation:none}}");
    expect(STYLES).toMatch(/\.s\.hand\{[^}]*\}/);
    expect(symbolOf({ isPull: false, state: "in_progress" })).toBe("hand");
  });

  it("spins on a start only while it can still be on its way, and says when it did not check in", () => {
    const plan = start({ at: minutesAgo(2) });
    expect(startState(plan, NOON, true)).toEqual({ symbol: "run", word: "Starting", said: false });
    expect(startState({ ...plan, at: minutesAgo(20) }, NOON, true)).toEqual({ symbol: "bad", word: "Did not check in", said: true });
    // Where the page does not hold the sessions (Starting agents), it is not claimed.
    expect(startState({ ...plan, at: minutesAgo(20) }, NOON)).toEqual({ symbol: "idle", word: "Started", said: false });
    // Long past, what became of it is not known here.
    expect(startState({ ...plan, at: hoursAgo(30) }, NOON, true)).toEqual({ symbol: "idle", word: "Started", said: false });
    expect(startState({ ...plan, outcome: "asked", at: minutesAgo(20) }, NOON)).toEqual({ symbol: "bad", word: "No answer from Anthropic", said: true });
    expect(startState({ ...plan, kind: "test", at: minutesAgo(1) }, NOON).symbol).toBe("ok");
  });
});
