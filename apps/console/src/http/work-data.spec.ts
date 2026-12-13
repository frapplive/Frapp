import { describe, expect, it } from "vitest";

import type { Card } from "../cards.js";
import type { PressNow } from "../facts.js";
import type { FixView } from "../fixes.js";
import type { QueueRow, RunningStart } from "../queue.js";
import type { PullFacts, PullRow } from "../work.js";
import type { WorkData, WorkRow, WorkSection } from "../../web/routes.js";
import { ordinal } from "./text.js";
import type { WorkingAgent } from "../agent-talk.js";
import type { Gap } from "../gaps.js";
import type { Waiting } from "../home.js";
import { stoppedKeys } from "../gaps.js";
import type { StuckItem } from "../stalls.js";
import { accessData } from "./access-data.js";
import { needsYouCount, placedWords, stuckClaimsOf, stuckRowsOf, trackOf, waitsCount, waitsOf, workData, type MergedPull, type WorkInput, type WorkStart } from "./work-data.js";

/**
 * The Work page's read, worked out from state handed in (#7420): one row per piece of work, its section, its track, its
 * one button, and what it waits on as a parent or a chip. The server's own reads are covered by work-http.spec.ts.
 */

const NOW = new Date("2026-12-09T17:00:00Z");
const OWNER = 1;
const READER = 2;
const ago = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000);

const row = (id: number, over: Partial<QueueRow> = {}): QueueRow => ({
  id,
  kind: "plan",
  issue: id,
  title: `Issue ${id}`,
  roomConfirm: null,
  message: null,
  plan: null,
  account: null,
  accountGithubId: null,
  by: "octo-owner",
  byGithubId: OWNER,
  byAgent: null,
  after: null,
  afterMet: true,
  afterPull: null,
  state: "waiting",
  reason: null,
  startId: null,
  place: id,
  card: null,
  requeuedFrom: null,
  blockedBy: [],
  createdAt: ago(60),
  ...over,
});

const start = (id: number, issue: number | null, over: Partial<RunningStart> = {}, said: Partial<WorkStart["said"]> = {}): WorkStart => ({
  start: {
    start: id,
    kind: "build",
    issue,
    title: issue === null ? null : `Issue ${issue}`,
    account: "Account A",
    accountGithubId: OWNER,
    byGithubId: OWNER,
    startedAt: ago(30),
    row: null,
    session: { id: `s${id}`, lastSeenAt: ago(1), state: "working", tiedBy: "get_start", step: null },
    limitUntil: null,
    until: ago(-60),
    why: "",
    ...over,
  },
  said: { words: "Working · last call 1m ago", symbol: "run", reason: null, actions: [], ...said },
});

const facts = (over: Partial<PullFacts> = {}): PullFacts => ({
  headRef: "claude/work",
  baseRef: "main",
  additions: 10,
  deletions: 2,
  files: 1,
  mergeable: true,
  mergeableState: "clean",
  autoMerge: false,
  checks: { total: 9, passed: 9, failed: 0, running: 0, failedNames: [] },
  review: "approved",
  inQueue: false,
  readAt: ago(1),
  ...over,
});

const pull = (number: number, closes: number[], over: Partial<PullFacts> | null = {}, state: PullRow["state"] = "open"): PullRow => ({
  number,
  title: `Pull ${number}`,
  state,
  author: "octo-owner",
  closes,
  askedBy: "Paul",
  changedAt: ago(5),
  mergedAt: null,
  facts: over === null ? null : facts(over),
  ready: null,
});

const card = (id: number, issue: number, over: Partial<Card> = {}): Card =>
  ({
    id,
    issue,
    title: `Issue ${issue}`,
    byGithubId: OWNER,
    byLogin: "octo-owner",
    byLabel: "Account A",
    bySession: "planner",
    planId: id,
    planBody: "The plan.",
    question: `Build the plan for #${issue}?`,
    options: [{ label: "Build it as written", effect: "Starts the build.", recommended: true, builds: true }],
    reason: "Small.",
    state: "open",
    answerOption: null,
    answerText: null,
    answeredBy: null,
    answeredAt: null,
    said: null,
    relayedBy: null,
    askedAt: ago(10),
    facts: { outcome: null, changes: [], youWillSee: [], size: null },
    claims: [],
    claimsMissing: false,
    pull: null,
    returned: null,
    carryOn: false,
    go: null,
    givesGo: false,
    askedFrom: null,
    answerHandedAt: null,
    answeredByGithubId: null,
    resumed: null,
    resumeWaiting: false,
    ...over,
  }) as Card;

/** What else waits on the reader (home.ts `waitingOn`), each kind's rows given. */
function waiting(rows: { agents?: WorkingAgent[]; gaps?: Gap[]; others?: Gap[] } = {}): Pick<Waiting, "agents" | "gaps" | "stoppedGaps"> {
  const group = <T,>(all: T[] = []) => ({ total: all.length, rows: all });
  // What stopped an agent is read over every account's gaps: the reader's own and `others`, which wait on someone else.
  return { agents: group(rows.agents), gaps: group(rows.gaps), stoppedGaps: stoppedKeys([...(rows.gaps ?? []), ...(rows.others ?? [])]) };
}

const gap = (id: number, label: string, over: Partial<Gap> = {}): Gap => ({
  id,
  githubId: OWNER,
  login: "octo-owner",
  label,
  kind: "permission",
  what: "Comment on pull requests",
  neededFor: "Posting the review.",
  issue: 11,
  couldGoOn: false,
  reports: 1,
  firstAt: ago(30),
  lastAt: ago(30 - id),
  clearedAt: null,
  clearedBy: null,
  ...over,
});

const agent = (id: string, workingOn: number | null): WorkingAgent =>
  ({ id, workingOn, label: "Account A", title: `Issue ${workingOn}`, work: null, lastSeenAt: ago(3), summary: { symbol: "hand", words: "Blocked: needs a decision" } }) as unknown as WorkingAgent;

/** A stuck claim (stalls.ts `stuckNow`): quiet for five hours, last held by Account A. */
const claim = (number: number, over: Partial<Extract<StuckItem, { kind: "claim" }>> = {}): StuckItem => ({
  kind: "claim",
  number,
  title: `Issue ${number}`,
  flaggedAt: ago(60),
  stalledSince: ago(60),
  releaseAt: ago(-19 * 60),
  releasedAt: null,
  lastActivityAt: ago(5 * 60),
  lastBy: "Account A",
  lastGithubId: OWNER,
  branch: null,
  pull: null,
  said: "Writing the migration",
  state: "working",
  fix: "restart",
  fixPull: null,
  ...over,
});

/** A stuck pull request: red, and nobody on it. */
const stuckPull = (number: number, closes: number[] = []): StuckItem => ({ kind: "pull", number, title: `Pull ${number}`, closes, why: "Conflicts with main", changedAt: ago(90), fix: "fix_conflicts" });

const input = (over: Partial<WorkInput> = {}): WorkInput => ({
  now: NOW,
  owner: true,
  reader: OWNER,
  atATime: 3,
  running: [],
  line: [],
  cards: [],
  waiting: waiting(),
  stuck: [],
  answered: [],
  pulls: [],
  fixes: new Map(),
  merged: [],
  titles: new Map(),
  readAt: ago(2),
  ...over,
});

const sectionOf = (data: WorkData, key: WorkSection) => data.sections.find((one) => one.key === key)?.rows ?? [];
const keys = (data: WorkData, key: WorkSection) => sectionOf(data, key).map((one) => one.key);
const find = (data: WorkData, key: string): WorkRow | undefined => data.sections.flatMap((one) => one.rows).find((one) => one.key === key);
const stops = (one: WorkRow | undefined) => Object.fromEntries((one?.track ?? []).map((stop) => [stop.name, stop.state]));

describe("the Work read (#7420)", () => {
  it("makes one row of an issue's plan, its row in line, its start and the pull request that closes it", () => {
    const data = workData(
      input({
        running: [start(1, 10, { row: 10 })],
        pulls: [pull(40, [10], { checks: { total: 9, passed: 5, failed: 0, running: 4, failedNames: [] } })],
      }),
    );
    const rows = data.sections.flatMap((one) => one.rows);
    expect(rows.map((one) => one.key)).toEqual(["issue-10"]);
    expect(find(data, "issue-10")).toMatchObject({ number: 10, title: "Issue 10", href: "/issues/10", symbol: "agent", word: "Working · last call 1m ago", row: 10, start: 1, pull: { number: 40, href: "/pulls/40" } });
    // An agent is on it: Running, not Up next, and a clock.
    expect(keys(data, "running")).toEqual(["issue-10"]);
    expect(stops(find(data, "issue-10"))).toEqual({ Plan: "done", Yes: "done", Build: "done", PR: "done", Checks: "now", Merged: "ahead" });
    expect(find(data, "issue-10")?.trackWords).toBe("Plan done, Yes done, Build done, PR done, Checks now, Merged ahead");
  });

  it("sorts rows into Needs you, Running, Up next (numbered in queue order) and Done today, folded (#7646, #7778)", () => {
    const data = workData(
      input({
        cards: [card(7, 1)],
        line: [row(1, { kind: "build", state: "needs_yes", place: null }), row(3, { place: 2 }), row(2, { place: 1 })],
        running: [start(9, 4)],
        pulls: [pull(41, [], { inQueue: true, autoMerge: true }), pull(42, [])],
        merged: [{ number: 43, title: "Merged one", closes: [], mergedAt: ago(30), askedBy: "Paul" } satisfies MergedPull],
      }),
    );
    // A merge before a yes to give again (#7646).
    expect(keys(data, "needs_you")).toEqual(["pull-42", "issue-1"]);
    expect(keys(data, "running")).toEqual(["issue-4", "pull-41"]);
    expect(keys(data, "up_next")).toEqual(["issue-2", "issue-3"]);
    expect(sectionOf(data, "up_next").map((one) => one.place)).toEqual([1, 2]);
    expect(keys(data, "done")).toEqual(["pull-43"]);
    expect(data.sections.map((one) => [one.key, one.title, one.folded])).toEqual([
      ["needs_you", "Needs you", false],
      ["running", "Running", false],
      ["up_next", "Up next", false],
      ["done", "Done today", true],
    ]);
    expect(find(data, "pull-43")).toMatchObject({ symbol: "pr_merged", word: "Merged", button: null });
    expect(stops(find(data, "pull-43"))).toEqual({ Plan: "done", Yes: "done", Build: "done", PR: "done", Checks: "done", Merged: "done" });
    expect(needsYouCount(data)).toBe(2);
    expect([data.atATime, data.running, data.synced]).toEqual([3, 1, "Copied from GitHub 2m ago"]);
  });

  it("gives a row one button only when it needs the reader: Review a plan they may answer, Build again a returned one, Fix nobody is on, Merge a ready one", () => {
    const fix: NonNullable<FixView> = { kind: "fix", job: "fix_conflicts" };
    const data = workData(
      input({
        cards: [card(7, 1), card(8, 2, { returned: { start: 12, account: "Account A" } })],
        line: [row(1, { kind: "build", state: "needs_yes", place: null }), row(2, { kind: "build", state: "needs_yes", place: null })],
        pulls: [pull(40, [], { mergeable: false, mergeableState: "dirty" }), pull(41, []), pull(44, [], { mergeable: false, mergeableState: "dirty" })],
        fixes: new Map<number, NonNullable<FixView>>([
          [40, fix],
          [44, { kind: "on", job: "fix_conflicts", words: "Account B's agent is on it" }],
        ]),
      }),
    );
    expect(find(data, "issue-1")?.button).toMatchObject({ kind: "review", card: { id: 7, headline: "Build the plan for #1?", options: [{ label: "Build it as written", builds: true }] } });
    expect(stops(find(data, "issue-1"))).toMatchObject({ Plan: "done", Yes: "yours", Build: "ahead" });
    expect(find(data, "issue-2")?.button).toEqual({ kind: "build", row: 2 });
    expect(find(data, "pull-40")?.button).toEqual({ kind: "fix", pull: 40, press: { label: "Fix conflicts", job: "fix_conflicts" } });
    expect(stops(find(data, "pull-40"))).toMatchObject({ Checks: "broken", Merged: "ahead" });
    expect(find(data, "pull-41")?.button).toEqual({ kind: "merge", href: "https://github.com/frapplive/Frapp/pull/41" });
    expect(stops(find(data, "pull-41"))).toMatchObject({ Checks: "done", Merged: "yours" });
    // Someone else's agent is on #44: no button, and the row says who.
    expect(find(data, "pull-44")).toMatchObject({ button: null, word: "Account B's agent is on it", symbol: "pr_bad" });
    // Fix first, then Merge, then the plans (#7646).
    expect(keys(data, "needs_you")).toEqual(["pull-40", "pull-41", "issue-1", "issue-2"]);

    // Read by someone who may not answer the plans: they wait in line, with no button and a Yes that is someone else's.
    const theirs = workData(input({ owner: false, reader: READER, line: [row(1, { kind: "build", state: "needs_yes", place: null, reason: "Needs your yes." })] }));
    expect(keys(theirs, "needs_you")).toEqual([]);
    expect(find(theirs, "issue-1")).toMatchObject({ button: null, menu: { move: false, startNow: false, remove: false } });
    expect(stops(find(theirs, "issue-1"))).toMatchObject({ Plan: "done", Yes: "now" });
  });

  it("draws a fix press's chip in the button's place while it is open, and beside the button once it ended; the mark stays the pull request's", () => {
    const press: PressNow = { state: "starting", words: "Starting in Account A", symbol: "run", href: "/work#row-3", open: true };
    const open = workData(input({ pulls: [pull(40, [], { mergeable: false, mergeableState: "dirty" })], fixes: new Map([[40, { kind: "pressed", job: "fix_conflicts", press, again: false }]]) }));
    expect(find(open, "pull-40")).toMatchObject({ chip: { words: "Starting in Account A", open: true }, button: null, symbol: "pr_bad" });
    expect(stops(find(open, "pull-40")).Checks).toBe("now");
    const ended: PressNow = { state: "ended", words: "Did not check in", symbol: "bad", href: null, open: false };
    const again = workData(input({ pulls: [pull(40, [], { mergeable: false, mergeableState: "dirty" })], fixes: new Map([[40, { kind: "pressed", job: "fix_conflicts", press: ended, again: true }]]) }));
    expect(find(again, "pull-40")).toMatchObject({ chip: { words: "Did not check in", open: false }, button: { kind: "fix", pull: 40 }, symbol: "pr_bad" });
    expect(stops(find(again, "pull-40")).Checks).toBe("broken");
  });

  it("hangs a row under what it waits on in the same section, and draws every other wait as a chip, never a sentence", () => {
    const data = workData(
      input({
        line: [row(1, { place: 1 }), row(2, { place: 2, after: 1, afterMet: false }), row(3, { place: 3, after: 1, afterMet: false, blockedBy: [9] })],
        titles: new Map([[9, "Blocker nine"]]),
      }),
    );
    expect(keys(data, "up_next")).toEqual(["issue-1", "issue-2", "issue-3"]);
    expect(find(data, "issue-2")).toMatchObject({ parent: "issue-1", chips: [] });
    expect(find(data, "issue-3")).toMatchObject({ parent: "issue-1", chips: [{ number: 9, title: "Blocker nine", href: "/issues/9" }] });
    expect(JSON.stringify(data)).not.toMatch(/waits on #/i);
    // Up next keeps queue order, which is what a move names: a row whose parent is not right above it gets a chip instead.
    const apartInLine = workData(input({ line: [row(1, { place: 1 }), row(2, { place: 2 }), row(3, { place: null, after: 1, afterMet: false })] }));
    expect(keys(apartInLine, "up_next")).toEqual(["issue-1", "issue-2", "issue-3"]);
    expect(find(apartInLine, "issue-3")).toMatchObject({ parent: null, chips: [{ number: 1, title: "Issue 1", href: "/issues/1" }] });
    // A row whose wait is in another section gets a chip instead of a parent.
    const apart = workData(input({ running: [start(1, 1)], line: [row(2, { after: 1, afterMet: false })] }));
    expect(find(apart, "issue-2")).toMatchObject({ parent: null, chips: [{ number: 1, title: "Issue 1", href: "/issues/1" }] });
  });

  it("hangs a stacked pull request under the one it is stacked on", () => {
    const data = workData(input({ pulls: [pull(40, [], { headRef: "claude/a", checks: null }), pull(41, [], { headRef: "claude/b", baseRef: "claude/a", checks: null })] }));
    expect(find(data, "pull-41")).toMatchObject({ parent: "pull-40", chips: [] });
    expect(keys(data, "running").indexOf("pull-41")).toBe(keys(data, "running").indexOf("pull-40") + 1);
  });

  it("hangs no tie for a wait already met", () => {
    const data = workData(input({ line: [row(3, { after: 50, afterMet: true })], merged: [{ number: 60, title: "Merged base", closes: [50], mergedAt: ago(30), askedBy: "Paul" }] }));
    expect(find(data, "issue-3")).toMatchObject({ parent: null, chips: [] });
  });

  it("puts a start that names no issue on a row of its own, and a pull request's second one beside the issue's", () => {
    const data = workData(input({ running: [start(3, null, { kind: "test" })], line: [row(5, { kind: "build" })], pulls: [pull(40, [5]), pull(41, [5])] }));
    expect(find(data, "start-3")).toMatchObject({ number: null, href: null });
    expect(find(data, "issue-5")?.pull?.number).toBe(40);
    expect(find(data, "pull-41")).toBeDefined();
  });
});

describe("the Stitch section (#7758)", () => {
  it("holds every Stitch pull request with its review in line or running, and nowhere else; the slots still count the review", () => {
    const stitched = { ...pull(70, []), author: "google-labs-stitch[bot]", title: "Batch cache merges" };
    const data = workData(
      input({
        pulls: [stitched, pull(42, [])],
        running: [start(5, 70, { kind: "review" })],
        stitch: {
          held: new Map([[70, { number: 70, headSha: "a".repeat(40), paths: ["packages/x.ts"], lane: "core" as const, deciding: ["packages/x.ts"], groups: ["packages"] }]]),
          reviews: new Map(),
        },
      }),
    );
    expect(data.sections.map((one) => one.key)).toEqual(["needs_you", "running", "up_next", "stitch", "done"]);
    expect(keys(data, "stitch")).toEqual(["stitch-70"]);
    expect(data.sections.flatMap((one) => one.rows).filter((one) => one.number === 70).map((one) => one.key)).toEqual(["stitch-70"]);
    expect(find(data, "stitch-70")).toMatchObject({ word: "Reviewing", button: null, lane: { word: "Core" } });
    expect(data.running).toBe(1);
  });

  it("is not drawn while Stitch has nothing open", () => {
    expect(workData(input({ pulls: [pull(42, [])] })).sections.map((one) => one.key)).not.toContain("stitch");
  });
});

describe("what a press on a row sends", () => {
  it("releases the stuck start the reader may release, not the first start on the row", () => {
    // A fix on #10's pull request runs fine; #10's own build is stuck. Release must free the build.
    const data = workData(
      input({
        running: [start(21, 40, { kind: "chore" }), start(22, 10, {}, { words: "Did not check in", actions: ["release"] })],
        pulls: [pull(40, [10])],
      }),
    );
    expect(find(data, "issue-10")).toMatchObject({ start: 22, menu: { release: true } });
  });

  it("keeps a row still in line on its own in Up next, numbered and movable, when its issue also has work running", () => {
    // #10's build runs; a fix on its pull request was pressed with no slot free and waits in line.
    const data = workData(input({ running: [start(1, 10)], line: [row(30, { kind: "chore", issue: 40, place: 1, title: null })], pulls: [pull(40, [10], { checks: { total: 9, passed: 5, failed: 0, running: 4, failedNames: [] } })] }));
    expect(keys(data, "running")).toEqual(["issue-10"]);
    expect(sectionOf(data, "up_next")).toEqual([expect.objectContaining({ key: "row-30", number: 40, title: "Pull 40", href: "/pulls/40", place: 1, row: 30, menu: expect.objectContaining({ move: true }) })]);
  });

  it("draws no Needs you when nothing needs the reader", () => {
    const data = workData(input({ running: [start(1, 4)] }));
    expect(data.sections.map((one) => one.key)).toEqual(["running", "up_next", "done"]);
    expect(needsYouCount(data)).toBe(0);
  });

  it("gives an incident's finding a row of its own with Answer, never its issue's row with Review (#7600)", () => {
    const data = workData(input({ cards: [card(7, 1, { finding: true })] }));
    expect(data.sections.flatMap((one) => one.rows).map((one) => [one.key, one.button?.kind])).toEqual([["card-7", "answer"]]);
  });
});

describe("the track", () => {
  it("is on Plan while a plan runs, on Build while a build waits in line, and on PR for a draft", () => {
    const base = { key: "k", number: 1, isPull: false, title: null, card: null, pull: null, merged: null, stuck: null };
    expect(trackOf({ ...base, rows: [], starts: [start(1, 1, { kind: "plan" })] }, null, false)).toMatchObject({ Plan: "now", Yes: "ahead" });
    expect(trackOf({ ...base, rows: [row(1, { kind: "build" })], starts: [] }, null, false)).toMatchObject({ Plan: "done", Yes: "done", Build: "now" });
    expect(trackOf({ ...base, rows: [], starts: [], pull: pull(40, [1], {}, "draft") }, null, false)).toMatchObject({ Build: "done", PR: "now", Checks: "ahead" });
  });
});

describe("where a start went, said in place", () => {
  it("names the place in line as an ordinal, or that it is running, or already was", () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 101, 111].map(ordinal)).toEqual(["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "101st", "111th"]);
    expect(placedWords(7, { state: "waiting", place: 3, reason: null })).toBe("#7 added · 3rd up next");
    expect(placedWords(7, { state: "waiting", place: null, reason: "Waits for #5 to close" })).toBe("#7 added · Waits for #5 to close");
    expect(placedWords(7, { state: "waiting", place: 1, reason: null, already: true })).toBe("#7 was already in line, so nothing was added.");
  });
});

describe("a running row (#7467; the top bar and running rows page, picked as drawn 2026-12-10)", () => {
  const runOn = (data: WorkData, key: string) => find(data, key)?.run;

  it("says Building with its plan step, where it runs and for how long", () => {
    const data = workData(input({ running: [start(1, 4, { session: { id: "s1", lastSeenAt: ago(1), state: "working", tiedBy: "get_start", step: { at: 3, of: 6, name: "Write the tests" } } })] }));
    expect(runOn(data, "issue-4")).toEqual({ mark: "build", word: "Building", step: { at: 3, of: 6, name: "Write the tests" }, where: "Account A · 30 min", continuesAt: null, checks: null });
  });

  it("watches its pull request's checks once it waits for review, with their count", () => {
    const data = workData(
      input({
        running: [start(1, 4, { startedAt: ago(70), session: { id: "s1", lastSeenAt: ago(1), state: "waiting_for_review", tiedBy: "get_start", step: null } })],
        pulls: [pull(40, [4], { checks: { total: 27, passed: 26, failed: 0, running: 1, failedNames: [] } })],
      }),
    );
    expect(runOn(data, "issue-4")).toMatchObject({ mark: "checks", word: "Checks running", where: "Account A · 1 h 10 min", checks: { passed: 26, total: 27, running: 1, failed: 0 } });
    expect(find(data, "issue-4")?.pull?.githubHref).toBe("https://github.com/frapplive/Frapp/pull/40");
  });

  it("says when a start its account's limit paused carries on, as a time the reader's page says in its own zone", () => {
    const data = workData(input({ running: [start(1, 4, { limitUntil: new Date("2026-12-09T21:20:00Z") })] }));
    expect(runOn(data, "issue-4")).toMatchObject({ mark: "paused", word: "Paused at Account A's limit", continuesAt: "2026-12-09T21:20:00.000Z" });
  });

  it("keeps watching its pull request when its account reaches its limit after the pull request is up", () => {
    const watching = { id: "s1", lastSeenAt: ago(1), state: "waiting_for_review" as const, tiedBy: "get_start" as const, step: null };
    const data = workData(input({ running: [start(1, 4, { limitUntil: new Date(NOW.getTime() + 3_600_000), session: watching })] }));
    expect(runOn(data, "issue-4")).toMatchObject({ mark: "checks", word: "Watching its pull request", continuesAt: null });
  });

  it("says a stuck start's own words and why, never Building or Starting", () => {
    const data = workData(
      input({
        running: [
          start(1, 4, {}, { words: "No activity for 3 h", symbol: "bad", reason: "Its session went quiet", actions: ["release"] }),
          start(2, 5, { session: null }, { words: "Not picked up", symbol: "bad", reason: "Account A is out of usage", actions: ["release"] }),
        ],
      }),
    );
    expect(runOn(data, "issue-4")).toMatchObject({ mark: "stuck", word: "No activity for 3 h", where: "Its session went quiet · Account A · 30 min" });
    expect(runOn(data, "issue-5")).toMatchObject({ mark: "stuck", word: "Not picked up" });
  });

  it("says Starting before its session calls, Planning for a plan, and draws a pull request no agent is on", () => {
    const data = workData(input({ running: [start(1, 4, { session: null }), start(2, 5, { kind: "plan" })], pulls: [pull(41, [], { checks: { total: 9, passed: 5, failed: 0, running: 4, failedNames: [] } })] }));
    expect(runOn(data, "issue-4")).toMatchObject({ mark: "starting", word: "Starting", step: null });
    expect(runOn(data, "issue-5")).toMatchObject({ mark: "plan", word: "Planning" });
    expect(runOn(data, "pull-41")).toEqual({ mark: "checks", word: "Checks running", step: null, where: null, continuesAt: null, checks: { passed: 5, total: 9, running: 4, failed: 0 } });
  });

  it("is drawn on Running only", () => {
    const data = workData(input({ line: [row(2)] }));
    expect(find(data, "issue-2")?.run).toBeNull();
  });
});

describe("what was the Inbox's, on Work (#7600)", () => {
  const ask = (id: number, issue: number, over: Partial<Card> = {}) => card(id, issue, { planId: null, planBody: null, question: `Question ${id}?`, ...over });

  it("puts each kind in Needs you with exactly one button, in the order Fix, Merge, Restart and Give back, Grant, Answer, Review, Build, agents (#7646)", () => {
    const data = workData(
      input({
        cards: [card(1, 10), ask(2, 20), ask(3, 21, { finding: true, planId: 9 }), card(4, 11, { returned: { start: 12, account: "Account A" } })],
        line: [row(11, { kind: "build", state: "needs_yes", place: null })],
        pulls: [pull(40, [], { checks: { total: 3, passed: 3, failed: 0, running: 0, failedNames: [] } }), pull(41, [], { mergeable: false, mergeableState: "dirty" })],
        fixes: new Map<number, NonNullable<FixView>>([[41, { kind: "fix", job: "fix_conflicts" }]]),
        waiting: waiting({
          gaps: [gap(1, "Account A"), gap(2, "Account B"), gap(3, "Account C", { kind: "host", what: "api.example.com", couldGoOn: true })],
          agents: [agent("s1", 30), agent("s2", 31)],
        }),
        stuck: [claim(30), claim(32, { fix: "give_back" })],
      }),
    );
    const needs = sectionOf(data, "needs_you");
    expect(needs.map((one) => [one.key, one.button?.kind ?? null])).toEqual([
      ["pull-41", "fix"],
      ["pull-40", "merge"],
      ["stall-30", "restart"],
      ["stall-32", "give_back"],
      ["gaps-permission-console-comments-on-pull-requests", "grant"],
      ["card-2", "answer"],
      ["card-3", "answer"],
      ["issue-10", "review"],
      ["issue-11", "build"],
      ["agent-s2", "open"],
    ]);
    // A question names its issue and who asked; a finding says it is one; neither has a track.
    expect(find(data, "card-2")).toMatchObject({ number: 20, title: "Question 2?", href: "/issues/20", track: [], mark: { symbol: "wt", word: "Question waits for an answer" }, button: { kind: "answer", card: { id: 2 } } });
    expect(find(data, "card-3")?.mark?.word).toBe("Finding waits for an answer");
    // Two accounts hit the same permission: one row, one press marks both. The host they went on without is Health › Access's.
    const grant = find(data, "gaps-permission-console-comments-on-pull-requests");
    expect(grant).toMatchObject({ title: "Cannot reach Console comments on pull requests", mark: { symbol: "bad", word: "Stopped an agent" }, button: { kind: "grant", gaps: [2, 1] } });
    expect(grant?.detail).toContain("2 accounts hit it");
    expect(find(data, "gaps-host-api-example-com")).toBeUndefined();
    // An agent on a stuck claim is not a row of its own: the claim's row is its one home, with Restart. Any other opens its page.
    expect(find(data, "agent-s1")).toBeUndefined();
    expect(find(data, "agent-s2")).toMatchObject({ href: "/agents/s2", button: { kind: "open", label: "Open agent", href: "/agents/s2" } });
    // None of them has anything in its menu: no dead ⋮.
    for (const key of ["card-2", "stall-30", "agent-s2"]) expect(Object.values(find(data, key)?.menu ?? {}).filter((one) => one === true)).toEqual([]);
  });

  it("draws a missing thing any account was stopped by on Work for each person with a report of it, and nowhere twice", () => {
    // Shawn's agent was stopped by Sentry; the reader's own went on without it. Both reports wait on their own person.
    const theirs = gap(1, "Shawn's account", { githubId: OWNER, kind: "connector", what: "Sentry", couldGoOn: false });
    const mine = gap(2, "Account B", { githubId: READER, kind: "connector", what: "Sentry", couldGoOn: true });
    const data = workData(input({ owner: false, reader: READER, waiting: waiting({ gaps: [mine], others: [theirs] }) }));
    expect(find(data, "gaps-connector-sentry")?.button).toEqual({ kind: "grant", gaps: [2] });
    // Health › Access, which reads every account's gaps, leaves it to Work: it is on one page, never neither.
    expect(accessData([theirs, mine], { githubId: READER, owner: false }, NOW).rows).toEqual([]);
    expect(accessData([{ ...theirs, couldGoOn: true }, mine], { githubId: READER, owner: false }, NOW).rows).toMatchObject([{ key: "gaps-connector-sentry", grant: [2] }]);
  });

  it("keeps two missing things apart when their names fold to one slug", () => {
    const plus = gap(1, "Account A", { kind: "tool", what: "g++" });
    const bare = gap(2, "Account A", { kind: "tool", what: "g" });
    const data = workData(input({ waiting: waiting({ gaps: [plus, bare] }) }));
    const keys = sectionOf(data, "needs_you").map((one) => one.key);
    expect(keys).toHaveLength(2);
    expect(new Set(keys).size).toBe(2);
    expect(keys).toContain("gaps-tool-g");
  });

  it("offers Granted only on the gaps the reader may grant", () => {
    const theirs = gap(1, "Account B", { githubId: READER, kind: "connector", what: "Sentry" });
    const data = workData(input({ owner: false, reader: READER, waiting: waiting({ gaps: [theirs] }) }));
    expect(find(data, "gaps-connector-sentry")?.button).toEqual({ kind: "grant", gaps: [1] });
    // A permission only the owner grants offers nothing to anyone else: the row says where it is put right, with no dead button.
    const owners = workData(input({ owner: false, reader: READER, waiting: waiting({ gaps: [gap(2, "Account B", { githubId: READER })] }) }));
    expect(find(owners, "gaps-permission-console-comments-on-pull-requests")?.button).toBeNull();
  });

  it("lists the cards answered today in Done today, newest first among the merges, each leading to its issue", () => {
    const answered = ask(5, 60, { state: "answered", answerOption: 0, answeredBy: "octo-owner", answeredAt: ago(1) });
    const data = workData(input({ answered: [answered], merged: [{ number: 70, title: "Merged", closes: [], mergedAt: ago(10), askedBy: "Paul" }] }));
    expect(keys(data, "done")).toEqual(["answered-5", "pull-70"]);
    expect(find(data, "answered-5")).toMatchObject({ title: "Question 5?", href: "/issues/60", mark: { symbol: "ok", word: "Answered" }, button: null, track: [] });
    expect(find(data, "answered-5")?.detail).toContain("octo-owner");
  });

  it("says a go passed on from a chat was picked in chat, by which connection, with the person's link or words (#7019)", () => {
    const relayed = { connectionId: 4, label: "Paul Personal" };
    const linked = ask(6, 61, { state: "answered", answerOption: 0, answeredBy: "octo-owner", answeredAt: ago(1), relayedBy: relayed, said: "https://claude.ai/chat/abc" });
    const worded = ask(7, 62, { state: "answered", answerOption: 0, answeredBy: "octo-owner", answeredAt: ago(2), relayedBy: relayed, said: `Go. ${"x".repeat(200)}` });
    const typed = ask(8, 63, { state: "answered", answerText: "Not this week", answeredBy: "octo-owner", answeredAt: ago(3), relayedBy: relayed });
    const notLink = ask(9, 64, { state: "answered", answerOption: 0, answeredBy: "octo-owner", answeredAt: ago(4), relayedBy: relayed, said: "http://example.com/go" });
    const pressed = ask(10, 65, { state: "answered", answerOption: 0, answeredBy: "octo-owner", answeredAt: ago(5) });
    const data = workData(input({ answered: [linked, worded, typed, notLink, pressed] }));
    expect(find(data, "answered-6")?.detail).toMatch(/^Picked in chat: Build it as written, relayed by Paul Personal · octo-owner/);
    expect(find(data, "answered-6")?.said).toEqual({ href: "https://claude.ai/chat/abc" });
    expect(find(data, "answered-7")?.said).toEqual({ words: `Go. ${"x".repeat(156)}…` });
    expect(find(data, "answered-8")?.detail).toMatch(/^Answered in chat: Not this week, relayed by Paul Personal/);
    expect(find(data, "answered-8")?.said).toBeUndefined();
    // Only an https address is drawn as a link.
    expect(find(data, "answered-9")?.said).toEqual({ words: "http://example.com/go" });
    // A press on Work reads as before.
    expect(find(data, "answered-10")?.detail).toMatch(/^Build it as written · octo-owner/);
    expect(find(data, "answered-10")?.said).toBeUndefined();
  });

  it("counts for the sidebar exactly the rows Needs you draws", () => {
    const state = input({
      cards: [card(1, 10), ask(2, 20)],
      waiting: waiting({ gaps: [gap(1, "Account A"), gap(2, "Account B")], agents: [agent("s1", 30)] }),
    });
    // Plans are counted once per issue by the sidebar (sidebar.ts), the rest by `waitsOf`.
    expect(needsYouCount(workData(state))).toBe(1 + waitsCount(waitsOf(state.cards, state.waiting)));
    expect(waitsCount(waitsOf(state.cards, state.waiting))).toBe(3);
  });
});

describe("everything stuck, in Needs you (#7646)", () => {
  const conflicted = { mergeable: false, mergeableState: "dirty" } as const;

  it("gives a stuck claim with no row a row of its own: its issue, who held it, how quiet, what its agent said, and one fix", () => {
    const data = workData(input({ stuck: [claim(30), claim(31, { fix: "give_back", said: null })] }));
    expect(keys(data, "needs_you")).toEqual(["stall-30", "stall-31"]);
    expect(find(data, "stall-30")).toMatchObject({
      number: 30,
      title: "Issue 30",
      href: "/issues/30",
      mark: { symbol: "bad", word: "Stuck" },
      button: { kind: "restart", issue: 30 },
      track: [],
    });
    expect(find(data, "stall-30")?.detail).toBe("#30 · Account A · No activity for 5 hours · “Writing the migration” · Releases itself in 19 hours");
    // The stuck rule found nothing an agent can be started on: the claim is given back, never restarted.
    expect(find(data, "stall-31")?.button).toEqual({ kind: "give_back", issue: 31 });
  });

  it("marks a stuck claim on the row it already has, moves that row to Needs you, and lists it nowhere else", () => {
    const data = workData(input({ running: [start(1, 10)], stuck: [claim(10)], waiting: waiting({ agents: [agent("s1", 10)] }) }));
    expect(keys(data, "running")).toEqual([]);
    expect(keys(data, "needs_you")).toEqual(["issue-10"]);
    const one = find(data, "issue-10");
    expect(one).toMatchObject({ mark: { symbol: "bad", word: "Stuck" }, word: "Stuck · No activity for 5 hours", button: { kind: "restart", issue: 10 }, run: null });
    // Its track stays: it is a piece of work, only broken.
    expect(one?.track).toHaveLength(6);
    expect(one?.detail).toContain("“Writing the migration”");
    // The agent waiting on it is that row, not a second one.
    expect(find(data, "agent-s1")).toBeUndefined();
    expect(needsYouCount(data)).toBe(1);
  });

  it("puts a stuck claim with an open pull request on that pull request's row, with its Fix, and never offers Restart beside open work", () => {
    const data = workData(
      input({
        pulls: [pull(40, [10], conflicted), pull(41, [11], { checks: { total: 3, passed: 1, failed: 0, running: 2, failedNames: [] } })],
        fixes: new Map<number, NonNullable<FixView>>([[40, { kind: "fix", job: "fix_conflicts" }]]),
        stuck: [claim(10, { fix: "fix_conflicts", fixPull: 40, pull: 40 }), claim(11, { fix: "give_back", fixPull: 41 })],
      }),
    );
    expect(keys(data, "needs_you")).toEqual(["pull-40", "pull-41"]);
    expect(find(data, "pull-40")).toMatchObject({ mark: { symbol: "bad", word: "Stuck" }, button: { kind: "fix", pull: 40 } });
    // Checks still running and nobody on it: the claim is given back on its pull request's row.
    expect(find(data, "pull-41")).toMatchObject({ mark: { symbol: "bad", word: "Stuck" }, button: { kind: "give_back", issue: 11 } });
    expect(find(data, "stall-10")).toBeUndefined();
    expect(find(data, "stall-11")).toBeUndefined();
  });

  it("gives each of two stuck claims on one pull request a home: the pull request's row holds one, the other is a row of its own", () => {
    const running = { checks: { total: 3, passed: 1, failed: 0, running: 2, failedNames: [] } };
    const data = workData(input({ pulls: [pull(42, [11, 13], running)], stuck: [claim(11, { fixPull: 42, fix: "give_back" }), claim(13, { fixPull: 42, fix: "give_back" })] }));
    expect(keys(data, "needs_you").sort()).toEqual(["pull-42", "stall-13"]);
    expect(find(data, "pull-42")?.button).toEqual({ kind: "give_back", issue: 11 });
    expect(find(data, "stall-13")?.button).toEqual({ kind: "give_back", issue: 13 });
    // The sidebar counts the same two rows.
    expect(needsYouCount(data)).toBe(stuckRowsOf([{ number: 11, pull: 42 }, { number: 13, pull: 42 }], { plans: new Set(), pulls: [] }));
  });

  it("says where a stuck claim's work was left, and the word its agent last checked in with when it left no note", () => {
    const data = workData(input({ stuck: [claim(30, { said: null, state: "blocked", branch: "claude/foo" })] }));
    expect(find(data, "stall-30")?.detail).toBe("#30 · Account A · No activity for 5 hours · Branch claude/foo · Last said it was blocked · Releases itself in 19 hours");
  });

  it("marks a stuck pull request nobody is on on its own row, keeping its Fix", () => {
    const data = workData(input({ pulls: [pull(40, [], conflicted)], fixes: new Map<number, NonNullable<FixView>>([[40, { kind: "fix", job: "fix_conflicts" }]]), stuck: [stuckPull(40)] }));
    expect(keys(data, "needs_you")).toEqual(["pull-40"]);
    expect(find(data, "pull-40")).toMatchObject({ mark: { symbol: "bad", word: "Stuck" }, word: "Stuck · Conflicts with main", button: { kind: "fix", pull: 40 } });
    expect(data.sections.flatMap((one) => one.rows)).toHaveLength(1);
  });

  it("keeps a row's own button and its rank when it is stuck", () => {
    const data = workData(input({ cards: [card(7, 10)], stuck: [claim(10)], pulls: [pull(40, [])] }));
    expect(keys(data, "needs_you")).toEqual(["pull-40", "issue-10"]);
    expect(find(data, "issue-10")).toMatchObject({ mark: { symbol: "bad", word: "Stuck" }, button: { kind: "review" } });
  });

  it("draws a claim paused on its account's usage as a quiet row of Running, with when it carries on and nothing to press", () => {
    const until = ago(-90);
    const data = workData(
      input({
        running: [start(1, 11)],
        paused: [
          { number: 10, title: "Paused one", account: "Account B", until, pull: 40 },
          // Already a row: its running start says it is paused there.
          { number: 11, title: "Issue 11", account: "Account A", until, pull: null },
          // Its open pull request is a row of its own: that row is its one home.
          { number: 12, title: "Issue 12", account: "Account A", until, pull: 41 },
        ],
        pulls: [pull(41, [12], { checks: { total: 3, passed: 1, failed: 0, running: 2, failedNames: [] } })],
      }),
    );
    expect(keys(data, "running")).toEqual(["issue-11", "pull-41", "paused-10"]);
    expect(find(data, "paused-10")).toMatchObject({
      button: null,
      run: { mark: "paused", word: "Paused at Account B's limit", continuesAt: until.toISOString(), where: "Account B", step: null, checks: null },
    });
    expect(find(data, "paused-10")?.detail).toBe("#10 · Account B · Pull request #40");
    expect(needsYouCount(data)).toBe(0);
  });

  it("leaves issues done by hand and in triage off Work: they are the Roadmap's To triage", () => {
    const data = workData(input());
    expect(data.sections.flatMap((one) => one.rows).filter((one) => one.key.startsWith("hand-"))).toEqual([]);
  });

  it("counts for the sidebar exactly the rows Needs you draws, across stuck, fix, merge, grant, answer and review rows", () => {
    const claims = [claim(10), claim(11, { fix: "fix_conflicts", fixPull: 41 }), claim(12), claim(13, { fix: "give_back", fixPull: 42 }), claim(14)];
    const state = input({
      cards: [card(1, 14), card(2, 20, { planId: null, planBody: null, question: "Question 2?" })],
      running: [start(1, 12)],
      pulls: [pull(40, []), pull(41, [11], conflicted), pull(42, [13], { checks: { total: 3, passed: 1, failed: 0, running: 2, failedNames: [] } }), pull(43, [], conflicted)],
      fixes: new Map<number, NonNullable<FixView>>([
        [41, { kind: "fix", job: "fix_conflicts" }],
        [43, { kind: "fix", job: "fix_conflicts" }],
      ]),
      waiting: waiting({ gaps: [gap(1, "Account A")], agents: [agent("s1", 10), agent("s2", 30)] }),
      stuck: [...claims, stuckPull(43)],
    });
    const data = workData(state);
    // What the sidebar counts without drawing Work (sidebar.ts): the plans, the pull requests ready or needing a Fix, the waits, and the stuck claims not among them.
    const plans = new Set([14]);
    const pulls = [
      { number: 40, closes: [] },
      { number: 41, closes: [11] },
      { number: 43, closes: [] },
    ];
    const stalls = claims.map((one) => ({ number: one.number, pull: one.kind === "claim" ? one.pull : null }));
    const badge = plans.size + pulls.length + waitsCount(waitsOf(state.cards, state.waiting, stuckClaimsOf(state.stuck))) + stuckRowsOf(stalls, { plans, pulls });
    expect(needsYouCount(data)).toBe(badge);
    expect(keys(data, "needs_you").sort()).toEqual(["agent-s2", "card-2", "gaps-permission-console-comments-on-pull-requests", "issue-12", "issue-14", "pull-40", "pull-41", "pull-42", "pull-43", "stall-10"].sort());
  });
});
