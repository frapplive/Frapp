import { createHash, randomBytes } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { afterEach, describe, expect, it } from "vitest";

import { MCP_PATH } from "./agent-door.js";
import { agentsAtWork, pullOf } from "./agent-talk.js";
import { closeOnMerge, MERGE_GRACE_MINUTES, mergedToClose } from "./close-on-merge.js";
import { createActs } from "./github-act.js";
import type { Db } from "./db.js";
import {
  ACCOUNT_STATES,
  ACCOUNT_WORD,
  accountFlag,
  blockedBy,
  blockersNamed,
  blockersWords,
  type BlockFacts,
  accountState,
  canBeStarted,
  DEFAULT_FLAG_HOURS as QUIET_HOURS,
  FIX_LABEL,
  FIX_WORD,
  isFinished,
  isLive,
  LIVE_MINUTES,
  PLAN_STATES,
  PLAN_WORD,
  PRESS_ENDED_FIX_WORD,
  PRESS_STATES,
  PRESS_WORD,
  pressNow,
  requeues,
  type PressFacts,
  planStateOf,
  PULL_NOW,
  PULL_NOW_WORD,
  pullNow,
  pullStateOf,
  QUEUE_TILE_WORD,
  QUEUE_TILES,
  queueRowLine,
  queueRowWords,
  startNowConfirm,
  queueTileOf,
  START_STATES,
  START_WORD,
  startNow,
  STATE_WORD,
  stateOf,
  stateSentence,
  STUCK_FIXES,
  STUCK_TILES,
  stallVerdict,
  stuckOf,
  type AccountFacts,
  type AgentHold,
  type StateFacts,
} from "./facts.js";
import { storeItems } from "./github-copy.js";
import { WORK_NOT_OVER } from "./session-ties.js";
import { notStartable } from "./starts.js";
import { fakeGithub, issue, labelsOf, type Stored } from "./testing/fake-github.js";
import { OWNER, start, testDatabase, type Running } from "./testing/harness.js";
import type { PullAt, PullFacts } from "./work.js";
import type { AgentData, AgentsAtWorkData, CardReply, ItemData, ShellData, WorkData } from "../web/routes.js";

/**
 * What is true of an agent's work, as one sentence (#6875): every case of
 * the sentence, the pull request it is read from, when the work is
 * finished, the SQL that counts an account's work by the same rule, the
 * close on merge, and the pages and tools that show it.
 */

const NOON = new Date("2026-12-05T17:00:00Z");
const hoursAgo = (hours: number) => new Date(NOON.getTime() - hours * 3_600_000);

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

const pullAt = (number: number, over: Partial<PullAt> = {}): PullAt => ({
  number,
  title: `Pull ${number}`,
  state: "open",
  closes: [1],
  mergedAt: null,
  headRef: "claude/work",
  facts: facts(),
  ...over,
});

const at = (over: Partial<StateFacts> = {}): StateFacts => ({
  state: "working",
  note: null,
  lastSeenAt: hoursAgo(0.1),
  issueState: "in_progress",
  pull: null,
  planWaiting: null,
  ownPlan: null,
  kind: null,
  ...over,
});

const said = (over: Partial<StateFacts>) => stateSentence(at(over), NOON);

describe("the state sentence", () => {
  it("says what is true of the pull request, and who acts", () => {
    const cases: [Partial<StateFacts>, string, string, string | null][] = [
      [{ pull: pullAt(7, { facts: facts({ checks: { total: 30, passed: 20, failed: 0, running: 10, failedNames: [] } }) }) }, "Pull request #7 open, checks running", "working", null],
      [{ state: "waiting_for_review", pull: pullAt(7) }, "Waiting on the owner's merge of #7", "waiting_on_you", "owner"],
      [{ pull: pullAt(7, { facts: facts({ inQueue: true }) }) }, "#7 in the merge queue", "working", null],
      [{ pull: pullAt(7, { state: "merged", mergedAt: hoursAgo(1) }) }, "#7 merged", "finished", null],
      [{ pull: pullAt(7, { facts: facts({ checks: { total: 30, passed: 28, failed: 2, running: 0, failedNames: ["lint", "test"] }, mergeableState: "unstable" }) }) }, "#7 checks failed: lint, test", "working", "agent"],
      [{ pull: pullAt(7, { facts: facts({ mergeable: false, mergeableState: "dirty" }) }) }, "#7 conflicts with main", "working", "agent"],
      [{ state: "waiting_for_review" }, "Says it is done; no pull request found", "waiting_on_you", "person"],
      [{ state: "blocked", note: "Which migration number?" }, "Blocked: Which migration number?", "waiting_on_you", "person"],
      [{ state: "limit_hit" }, "Stopped at its account's usage limit", "waiting_on_you", "person"],
      // What is still to happen of its work comes first: the plan it posted waits for a yes all the same.
      [{ state: "limit_hit", planWaiting: { id: 37 } }, "Plan 37 waits for a yes", "waiting_on_you", "person"],
      [{ state: "blocked" }, "Blocked", "waiting_on_you", "person"],
      [{ state: "waiting_for_review", planWaiting: { id: 37 } }, "Plan 37 waits for a yes", "waiting_on_you", "person"],
      [{ state: "waiting_for_review", planWaiting: { id: 37, standing: { kind: "waits" } } }, "Plan 37 waits for a yes", "waiting_on_you", "person"],
      // Answered (#7187): a queued build waits on a slot and a plan closed with no build on nothing, so neither is on a person.
      [{ state: "waiting_for_review", planWaiting: { id: 37, standing: { kind: "queued", row: 9, place: 2 } } }, "Build queued, place 2", "working", null],
      [{ state: "waiting_for_review", planWaiting: { id: 37, standing: { kind: "held", row: 9 } } }, "Build held in the queue", "working", null],
      [{ state: "waiting_for_review", planWaiting: { id: 37, standing: { kind: "starting", row: 9 } } }, "Build starting", "working", null],
      [{ state: "waiting_for_review", planWaiting: { id: 37, standing: { kind: "no_build" } } }, "Closed, no build", "finished", null],
      // An open pull request is what is happening now, whatever became of an earlier plan on the issue: an answered plan stays
      // `waiting` and is tied to every session of its account there, and must not hide it.
      [{ state: "waiting_for_review", pull: pullAt(7), planWaiting: { id: 37, standing: { kind: "no_build" } } }, "Waiting on the owner's merge of #7", "waiting_on_you", "owner"],
      [{ pull: pullAt(7, { facts: facts({ mergeable: false, mergeableState: "dirty" }) }), planWaiting: { id: 37, standing: { kind: "queued", row: 9, place: 1 } } }, "#7 conflicts with main", "working", "agent"],
      // Nor a session at work on the issue after the plan was answered with no build: it is live, not finished.
      [{ state: "working", kind: "build", planWaiting: { id: 37, standing: { kind: "no_build" } } }, "Building", "working", "agent"],
      // A plan that still waits for a yes comes before the pull request, as it always did.
      [{ pull: pullAt(7), planWaiting: { id: 37 } }, "Plan 37 waits for a yes", "waiting_on_you", "person"],
      // A plan session is long quiet by the time a slot frees: its queued build is still under Working, never Stuck.
      [{ state: "waiting_for_review", lastSeenAt: hoursAgo(QUIET_HOURS + 5), planWaiting: { id: 37, standing: { kind: "queued", row: 9, place: 1 } } }, "Build queued, place 1", "working", null],
      [{ kind: "plan" }, "Writing the plan", "working", "agent"],
      [{ kind: "build" }, "Building", "working", "agent"],
      [{ state: "starting" }, "Starting", "working", "agent"],
      [{ state: "done" }, "Done", "finished", null],
      [{ issueState: "done" }, "Issue closed as done", "finished", null],
    ];
    for (const [over, words, group, who] of cases) {
      const sentence = said(over);
      expect({ words: sentence.words, group: sentence.now, who: sentence.who }).toEqual({ words, group, who });
    }
  });

  it("spins only while the agent is calling: live under LIVE_MINUTES, then still, with how long it has been silent (#6950)", () => {
    const minutesAgo = (minutes: number) => new Date(NOON.getTime() - minutes * 60_000);
    expect(isLive(minutesAgo(LIVE_MINUTES - 1), NOON)).toBe(true);
    expect(isLive(minutesAgo(LIVE_MINUTES), NOON)).toBe(false);
    const five = said({ kind: "plan", lastSeenAt: minutesAgo(5) });
    expect([five.words, five.symbol, five.live]).toEqual(["Writing the plan", "run", true]);
    const forty = said({ kind: "plan", lastSeenAt: minutesAgo(40) });
    expect([forty.words, forty.symbol, forty.live, forty.now]).toEqual(["Writing the plan, no call for 40 minutes", "wt", false, "working"]);
    expect(said({ state: "starting", lastSeenAt: minutesAgo(150) }).words).toBe("Starting, no call for 2 hours");
    // Nothing but a live agent and running checks spins: the queue is waiting, and so is everything that waits on a person.
    expect(said({ pull: pullAt(7, { facts: facts({ inQueue: true }) }) }).symbol).toBe("wt");
    expect(said({ pull: pullAt(7, { facts: facts({ checks: { total: 3, passed: 1, failed: 0, running: 2, failedNames: [] } }) }) }).symbol).toBe("run");
    for (const over of [{ state: "waiting_for_review" }, { state: "blocked" }, { state: "waiting_for_review", planWaiting: { id: 3 } }, { state: "done" }, { ownPlan: { id: 3, state: "built" as const }, state: "waiting_for_review" }]) {
      expect(said(over)).toMatchObject({ live: false });
      expect(said(over).symbol).not.toBe("run");
    }
  });

  it("never says the agent's own word for waiting", () => {
    for (const state of ["starting", "working", "blocked", "waiting_for_review", "done", null]) {
      for (const pull of [null, pullAt(7), pullAt(7, { state: "merged" })]) expect(said({ state, pull }).words).not.toMatch(/waiting for review/i);
    }
  });

  it("reads the pull request made from the session's branch before one that names the issue", () => {
    const pulls = [pullAt(9, { headRef: "other", closes: [1] }), pullAt(8, { headRef: "claude/mine", closes: [], state: "merged" })];
    expect(pullOf(pulls, { branch: "claude/mine", issue: 1 })?.number).toBe(8);
    expect(pullOf(pulls, { branch: null, issue: 1 })?.number).toBe(9);
    expect(pullOf(pulls, { branch: "claude/none", issue: 2 })).toBeNull();
    // Of two that close the issue, the open one.
    expect(pullOf([pullAt(12, { state: "closed" }), pullAt(11)], { branch: null, issue: 1 })?.number).toBe(11);
    // An earlier attempt's pull request says nothing about a session that began after it: closed, or merged before it started.
    const started = hoursAgo(1);
    expect(pullOf([pullAt(5, { state: "closed", headRef: "old" })], { branch: "claude/new", issue: 1, since: started })).toBeNull();
    expect(pullOf([pullAt(5, { state: "merged", mergedAt: hoursAgo(30), headRef: "old" })], { branch: null, issue: 1, since: started })).toBeNull();
    expect(pullOf([pullAt(5, { state: "merged", mergedAt: hoursAgo(0.5), headRef: "old" })], { branch: null, issue: 1, since: started })?.number).toBe(5);
    // So a new session beside an old closed pull request is at work, not finished.
    expect(said({ kind: "build", pull: pullOf([pullAt(5, { state: "closed", headRef: "old" })], { branch: "claude/new", issue: 1, since: started }) }).words).toBe("Building");
  });

  it("is finished when nothing more is expected, and never while it waits on a person", () => {
    const quiet = hoursAgo(QUIET_HOURS + 1);
    expect(isFinished(at({ pull: pullAt(7, { state: "merged" }) }), NOON)).toBe(true);
    expect(isFinished(at({ pull: pullAt(7, { state: "closed" }) }), NOON)).toBe(true);
    expect(isFinished(at({ issueState: "dropped" }), NOON)).toBe(true);
    expect(isFinished(at({ state: "done" }), NOON)).toBe(true);
    expect(isFinished(at({ state: "waiting_for_review", ownPlan: { id: 3, state: "built" } }), NOON)).toBe(true);
    expect(isFinished(at({ state: "waiting_for_review", ownPlan: { id: 3, state: "replaced" } }), NOON)).toBe(true);
    expect(isFinished(at({ lastSeenAt: quiet }), NOON)).toBe(true);
    // Quiet, but a person has something to do: a green pull request to merge, a plan to answer, a question.
    const green = stateSentence(at({ lastSeenAt: quiet, state: "waiting_for_review", pull: pullAt(7) }), NOON);
    expect([green.finished, green.words]).toEqual([false, "Waiting on the owner's merge of #7"]);
    expect(isFinished(at({ lastSeenAt: quiet, planWaiting: { id: 3 } }), NOON)).toBe(false);
    // Answered with no build, a session still at work on the issue stays live (#7187): the start guard reads this.
    expect(stateSentence(at({ state: "working", planWaiting: { id: 3, standing: { kind: "no_build" } } }), NOON).live).toBe(true);
    expect(isFinished(at({ lastSeenAt: quiet, state: "blocked" }), NOON)).toBe(false);
    // Says it is done and nothing shows it: a person has to look, however quiet it is.
    expect(stateSentence(at({ lastSeenAt: quiet, state: "waiting_for_review" }), NOON)).toMatchObject({ finished: false, now: "waiting_on_you", who: "person" });
    // Quiet with failed checks: stuck, not finished.
    expect(stateSentence(at({ lastSeenAt: quiet, pull: pullAt(7, { facts: facts({ checks: { total: 2, passed: 1, failed: 1, running: 0, failedNames: ["lint"] } }) }) }), NOON).now).toBe("stuck");
  });

  it("appears nowhere in the console's pages or tool answers in the old words", () => {
    // The raw state stays as the check-in tool's input; nothing a person or an agent reads says it.
    const here = dirname(fileURLToPath(import.meta.url));
    const files = [...readdirSync(here).map((name) => join(here, name)), ...readdirSync(join(here, "http")).map((name) => join(here, "http", name))].filter(
      (path) => path.endsWith(".ts") && !path.endsWith(".spec.ts"),
    );
    for (const path of files) expect(`${path}: ${readFileSync(path, "utf8")}`).not.toMatch(/Waiting for review/);
  });
});

// ── Against the database ─────────────────────────────────────────────────────

const open: Db[] = [];
const clients: Client[] = [];
let running: Running | undefined;
afterEach(async () => {
  await Promise.all(clients.splice(0).map((client) => client.close().catch(() => {})));
  await running?.stop();
  running = undefined;
  await Promise.all(open.splice(0).map((db) => db.close()));
});

const pull = (number: number, over: Parameters<typeof issue>[1] = {}) => issue(number, { title: `Pull ${number}`, pull_request: { merged_at: null }, ...over });
const merged = (number: number, body: string, when = hoursAgo(1)) =>
  pull(number, { body, state: "closed", closed_at: when.toISOString(), pull_request: { merged_at: when.toISOString() } });

async function copied(items: Stored[]) {
  const db = await testDatabase();
  open.push(db);
  await storeItems(db, items, NOON);
  await db.query("update console.github_sync set last_read_at = $1", [NOON]);
  return db;
}

/** What the copy holds about a pull request once its details are read. Green and clean unless told. */
const held = (db: Db, number: number, branch: string, { failed = 0, running: still = 0 } = {}) =>
  db.query(
    "insert into console.github_pulls (number, head_sha, head_ref, base_ref, additions, deletions, changed_files, mergeable, mergeable_state, auto_merge, " +
      "checks_total, checks_passed, checks_failed, checks_running, failed_checks, review, in_queue, item_updated_at, read_at) " +
      "values ($1, $2, $3, 'main', 1, 1, 1, true, $4, false, 30, $5, $6, $7, $8::jsonb, 'none', false, $9, $9)",
    [number, "a".repeat(40), branch, failed ? "unstable" : "clean", 30 - failed - still, failed, still, JSON.stringify(failed ? ["lint"] : []), NOON],
  );

const sessionId = (letter: string) => letter.repeat(43);

/** A session of a connection named `label` that has called a tool and last checked in as `state`. */
async function seat(db: Db, label: string, letter: string, state: string | null, hours: number, on: number | null, branch: string | null = null, link: string | null = null) {
  const { rows } = await db.query<{ id: number }>(
    "insert into console.agent_connections (github_id, github_login, label, client_id) values ($1, $2, $3, 'client') returning id",
    [OWNER.id, OWNER.login, label],
  );
  const when = hoursAgo(hours);
  await db.query(
    "insert into console.agent_sessions (id, connection_id, started_at, last_seen_at, working_on, state, checked_in_at, branch, session_link) values ($1, $2, $3, $3, $4, $5, $3, $6, $7)",
    [sessionId(letter), rows[0]?.id, when, on, state, branch, link],
  );
  await db.query("insert into console.agent_calls (at, session_id, method, tool, outcome) values ($1, $2, 'tools/call', 'check_in', 'ok')", [when, sessionId(letter)]);
  return sessionId(letter);
}

describe("the account's work, counted in SQL", () => {
  it("leaves out by the same rule what isFinished calls finished", async () => {
    const db = await copied([
      issue(1, { labelled: ["in-progress"] }),
      issue(2, { state: "closed", state_reason: "completed", closed_at: "2026-12-05T12:00:00Z" }),
      issue(3, { labelled: ["in-review"] }),
      issue(4, { labelled: ["in-review"] }),
      issue(5, { labelled: ["in-progress"] }),
      issue(6, { labelled: ["in-progress"] }),
      merged(30, "Fixes #3", new Date(NOON.getTime() - 60_000)),
      merged(40, "A change with no keyword"),
      pull(10, { body: "Fixes #1" }),
      // #5: an earlier attempt, closed without merging, and an older merge before the session began.
      pull(50, { body: "Fixes #5", state: "closed", closed_at: "2026-12-04T12:00:00Z" }),
      merged(51, "Fixes #5", hoursAgo(30)),
      // #6: the session's own branch has an open pull request; an older one that closed #6 merged after it began.
      pull(60, { body: "Fixes #6" }),
      merged(61, "Fixes #6", new Date(NOON.getTime() - 60_000)),
    ]);
    await held(db, 10, "claude/one");
    await held(db, 40, "claude/four");
    await held(db, 60, "claude/six");
    const cases = [
      await seat(db, "A", "a", "working", 0.1, 1, "claude/one"),
      await seat(db, "B", "b", "working", 0.1, 2),
      await seat(db, "C", "c", "working", 0.1, 3),
      // Tied to its merged pull request by its branch alone.
      await seat(db, "D", "d", "working", 0.1, 4, "claude/four"),
      await seat(db, "E", "e", "working", 0.1, 5, "claude/five"),
      await seat(db, "F", "f", "working", 0.1, 6, "claude/six"),
    ];
    const { rows } = await db.query<{ id: string }>(`select g.id from console.agent_sessions g where ${WORK_NOT_OVER} order by g.id`);
    const sql = new Set(rows.map((row) => row.id));
    const agents = await agentsAtWork(db, NOON);
    for (const id of cases) {
      const agent = agents.find((one) => one.id === id);
      expect({ id: id[0], over: !sql.has(id) }).toEqual({ id: id[0], over: agent?.summary.finished });
    }
    expect([...sql].map((id) => id[0])).toEqual(["a", "e", "f"]);
  });
});

describe("closing an issue on merge", () => {
  it("closes an issue in review whose one pull request merged, and none that is not plainly done", async () => {
    const db = await copied([
      issue(1, { labelled: ["in-review"] }),
      merged(11, "Fixed in this change, see #1. Closes #1"),
      // Part of it only.
      issue(2, { labelled: ["in-review"] }),
      merged(12, "Closes #2\n\nPart of #2"),
      // Two pull requests say they close it.
      issue(3, { labelled: ["in-review"] }),
      merged(13, "Fixes #3"),
      pull(14, { body: "Fixes #3" }),
      // Not in review.
      issue(4, { labelled: ["in-progress"] }),
      merged(15, "Fixes #4"),
      // Merged a minute ago: GitHub's own close has its turn first.
      issue(5, { labelled: ["in-review"] }),
      merged(16, "Fixes #5", new Date(NOON.getTime() - 60_000)),
      // Already closed.
      issue(6, { labelled: ["in-review"], state: "closed", closed_at: "2026-12-05T12:00:00Z" }),
      merged(17, "Fixes #6"),
      // An incident, and a parked issue, stay with their owner.
      issue(7, { labelled: ["in-review", "incident"] }),
      merged(18, "Fixes #7"),
      issue(8, { labelled: ["in-review", "parked"] }),
      merged(19, "Fixes #8"),
      // Merged into another branch, as a stacked pull request is: not on main yet.
      issue(9, { labelled: ["in-review"] }),
      merged(20, "Fixes #9"),
      // "part of #10" is not "Part of #1".
      issue(10, { labelled: ["in-review"] }),
      merged(21, "Fixes #10, part of #100"),
    ]);
    for (const number of [11, 12, 13, 15, 16, 17, 18, 19, 21]) await held(db, number, `claude/${number}`);
    await db.query("insert into console.github_pulls (number, head_sha, head_ref, base_ref, mergeable_state, item_updated_at, read_at) values (20, $1, 'claude/20', 'claude/below', 'clean', $2, $2)", [
      "b".repeat(40),
      NOON,
    ]);
    expect(await mergedToClose(db, NOON)).toEqual([
      { issue: 1, pull: 11 },
      { issue: 10, pull: 21 },
    ]);
    expect(MERGE_GRACE_MINUTES).toBeGreaterThan(1);
    const asked: [number, number][] = [];
    const closed = await closeOnMerge({
      db,
      now: NOON,
      acts: {
        closeForMerge: (number, pullNumber) => {
          asked.push([number, pullNumber]);
          return Promise.resolve(true);
        },
      },
    });
    expect([closed, asked]).toEqual([
      [1, 10],
      [
        [1, 11],
        [10, 21],
      ],
    ]);
    // A failure is the next pass's to try again, and stops nothing else.
    expect(await closeOnMerge({ db, now: NOON, acts: { closeForMerge: () => Promise.reject(new Error("GitHub said no")) } })).toEqual([]);
  });

  it("closes as done with one comment, after reading GitHub again, and leaves alone what GitHub says is no longer in review", async () => {
    const items = [issue(1, { labelled: ["in-review"] }), issue(2, { labelled: ["in-progress"] }), issue(3, { labelled: ["in-review", "parked"] })];
    const db = await copied(items);
    const github = fakeGithub(items);
    const acts = createActs({ db, app: github.app, now: () => NOON });
    expect(await acts.closeForMerge(1, 11)).toBe(true);
    expect([github.issues.get(1)?.state, github.issues.get(1)?.state_reason]).toEqual(["closed", "completed"]);
    expect(github.comments.get(1)?.map((comment) => comment.body)).toEqual(["Pull request #11 merged, so this issue is closed as done.\n\n_The Frapp console, by itself_"]);
    // Closed first, then said: a close GitHub refuses leaves no comment behind.
    expect(github.sent.map((write) => write.method)).toEqual(["PATCH", "POST"]);
    // A second pass finds it closed and does nothing.
    expect(await acts.closeForMerge(1, 11)).toBe(false);
    expect(github.comments.get(1)).toHaveLength(1);
    for (const number of [2, 3]) {
      expect(await acts.closeForMerge(number, 11)).toBe(false);
      expect(github.issues.get(number)?.state).toBe("open");
    }
    expect(labelsOf(github.issues.get(3))).toEqual(["in-review", "parked"]);
    github.state.refuse = 502;
    const refused = fakeGithub([issue(4, { labelled: ["in-review"] })]);
    refused.state.refuse = 502;
    await expect(createActs({ db, app: refused.app, now: () => NOON }).closeForMerge(4, 11)).rejects.toThrow();
    expect(refused.comments.get(4)).toBeUndefined();
  });
});

// ── Pages and tools ──────────────────────────────────────────────────────────

const signedIn = async () => {
  const browser = (running as Running).browser();
  await browser.signIn(OWNER);
  return browser;
};

async function consoleWith(items: Stored[]) {
  const db = await copied(items);
  running = await start({ db, now: () => NOON, allowlist: [OWNER] });
  return db;
}

/** A plan posted on `issue` by session `by`, and the card it waits on. Answers the card's number. */
async function planWaiting(db: Db, issueNumber: number, by: string, label: string) {
  const { rows } = await db.query<{ id: string | number }>(
    "insert into console.agent_plans (issue, body, by_github_id, by_login, by_label, by_session, posted_at) values ($1, 'The plan.', $2, $3, $4, $5, $6) returning id",
    [issueNumber, OWNER.id, OWNER.login, label, by, hoursAgo(0.5)],
  );
  const { rows: cards } = await db.query<{ id: string | number }>(
    "insert into console.agent_cards (issue, by_github_id, by_login, by_label, by_session, plan_id, question, options, reason, created_at) " +
      "values ($1, $2, $3, $4, $5, $6, 'Build it?', $7::jsonb, 'It is ready.', $8) returning id",
    [
      issueNumber,
      OWNER.id,
      OWNER.login,
      label,
      by,
      rows[0]?.id,
      JSON.stringify([
        { label: "Build it", effect: "Starts the build.", recommended: true, builds: true },
        { label: "Not now", effect: "Leaves it.", recommended: false, builds: false },
      ]),
      hoursAgo(0.5),
    ],
  );
  return Number(cards[0]?.id);
}

describe("the pages", () => {
  it("group the Agents page by what needs to happen, one row per issue in each account", async () => {
    const db = await consoleWith([
      issue(1, { title: "Waits on a merge", labelled: ["in-review"] }),
      issue(2, { title: "Waits on a yes", labelled: ["in-progress"] }),
      issue(3, { title: "Being built", labelled: ["in-progress"] }),
      issue(4, { title: "Already merged", labelled: ["in-review"] }),
      issue(5, { title: "Failed and quiet", labelled: ["in-progress"] }),
      pull(10, { body: "Fixes #1" }),
      merged(40, "Fixes #4"),
      pull(50, { body: "Fixes #5" }),
    ]);
    await held(db, 10, "claude/one");
    await held(db, 50, "claude/five", { failed: 1 });
    // A quiet session whose green pull request waits on the merge stays, and says who acts.
    await seat(db, "Account A", "a", "waiting_for_review", QUIET_HOURS + 2, 1, "claude/one");
    const planner = await seat(db, "Account B", "b", "waiting_for_review", 0.5, 2);
    const card = await planWaiting(db, 2, planner, "Account B");
    // A plan session and the build after it, in one account, on one issue: one row.
    await seat(db, "Account C", "c", "waiting_for_review", 2, 3, null, "https://claude.ai/code/session_plan");
    await seat(db, "Account C", "d", "working", 0.1, 3, "claude/three", "https://claude.ai/code/session_build");
    await db.query(
      "insert into console.agent_starts (account_github_id, account_label, account_login, kind, issue, by_github_id, by_login, outcome, session_url, created_at) values " +
        "($1, 'Account C', $2, 'plan', 3, $1, $2, 'started', 'https://claude.ai/code/session_plan', $3), ($1, 'Account C', $2, 'build', 3, $1, $2, 'started', 'https://claude.ai/code/session_build', $4)",
      [OWNER.id, OWNER.login, hoursAgo(2.5), hoursAgo(0.2)],
    );
    await seat(db, "Account E", "e", "waiting_for_review", 1, 4);
    await seat(db, "Account F", "f", "working", QUIET_HOURS + 1, 5, "claude/five");

    const browser = await signedIn();
    const data = (await (await browser.get("/agents.json")).json()) as AgentsAtWorkData;
    const json = JSON.stringify(data);
    expect(data.groups.map((group) => [group.title, group.rows.length])).toEqual([
      ["Waiting on you", 2],
      ["Working", 1],
      ["Stuck", 1],
      ["Finished today", 1],
    ]);
    expect(json).toContain("Waiting on the owner's merge of #10");
    expect(json).toContain(`Plan ${(await db.query<{ id: number }>("select id from console.agent_plans")).rows[0]?.id} waits for a yes`);
    const rows = data.groups.flatMap((group) => group.rows);
    // The row that waits on a plan opens its issue's row on Work, where the plan is reviewed (#7420), not a second list.
    expect(card).toBeGreaterThan(0);
    expect(rows.map((row) => row.href)).toContain("/work#issue-2");
    // A plan session and the build after it are one row.
    expect(rows.filter((row) => row.title === "Being built").map((row) => row.detail)).toEqual([expect.stringContaining("Building · plan, then build")]);
    expect(json).toContain("#50 checks failed: lint");
    // Merged work is folded under Finished.
    expect(data.groups.at(-1)).toMatchObject({ title: "Finished today", folded: true, rows: [expect.objectContaining({ words: expect.stringContaining("#40 merged") })] });
    // The sidebar counts what needs a person and what is working, not every session seen.
    const shell = (await (await browser.get("/shell.json")).json()) as ShellData;
    expect(shell.agents.length + shell.moreAgents).toBe(3);
    // The build's page links the plan session before it.
    const build = (await (await browser.get(`/agents/${sessionId("d")}.json`)).json()) as AgentData;
    expect(build.earlier).toEqual([expect.objectContaining({ words: expect.stringContaining("Plan session") })]);
  });

  it("show a waiting plan's card on its agent's page, and take an answered, queued or closed plan out of Waiting on you (#7187)", async () => {
    const db = await consoleWith([issue(2, { title: "Waits on a yes", labelled: ["in-progress"] }), issue(3, { title: "Queued", labelled: ["in-progress"] }), issue(4, { title: "Held back", labelled: ["in-progress"] })]);
    const planner = await seat(db, "Account B", "b", "waiting_for_review", 0.5, 2);
    const card = await planWaiting(db, 2, planner, "Account B");
    // 3: a build of its plan is in the start queue, and its card was answered by that.
    const queued = await planWaiting(db, 3, await seat(db, "Account C", "c", "waiting_for_review", 0.5, 3), "Account C");
    await db.query("update console.agent_cards set state = 'answered', answered_by_login = $2, answered_at = $3 where id = $1", [queued, OWNER.login, NOON]);
    await db.query("insert into console.agent_queue (kind, issue, plan_id, by_github_id, by_login, position, state) select 'build', 3, plan_id, $2, $3, 0, 'waiting' from console.agent_cards where id = $1", [queued, OWNER.id, OWNER.login]);
    // 4: answered with the option that builds nothing.
    const closed = await planWaiting(db, 4, await seat(db, "Account D", "d", "waiting_for_review", 0.5, 4), "Account D");
    await db.query("update console.agent_cards set state = 'answered', answer_option = 1, answered_by_login = $2, answered_at = $3 where id = $1", [closed, OWNER.login, NOON]);

    const browser = await signedIn();
    const data = (await (await browser.get("/agents.json")).json()) as AgentsAtWorkData;
    const text = JSON.stringify(data);
    expect(data.groups.map((group) => [group.title, group.rows.length])).toEqual([
      ["Waiting on you", 1],
      ["Working", 1],
      ["Finished today", 1],
    ]);
    expect(text).toContain("Build queued, place 1");
    expect(text).toContain("Closed, no build");
    expect(data.groups.flatMap((group) => group.rows).filter((row) => row.words.includes("waits for a yes"))).toHaveLength(1);
    // Nor is either on Work's Needs you (#7109, #7600): what waits there is the one plan's Review, on its issue's row, and no agent row.
    const work = (await (await browser.get("/work.json")).json()) as WorkData;
    expect(work.sections.find((section) => section.key === "needs_you")?.rows.map((row) => row.key)).toEqual(["issue-2"]);

    // The agent's own page carries the plan's card as Work draws it: its words and its choices, the recommended first.
    const page = (await (await browser.get(`/agents/${planner}.json`)).json()) as AgentData;
    expect(page.card).toMatchObject({ id: card, question: "Build it?", planHtml: expect.stringContaining("The plan.") });
    expect(page.card?.options.map((option) => option.value).sort()).toEqual([1, 2]);
    // A refused press is told in JSON, so the card says why in place (#7402).
    const refused = await browser.post(`/cards/${card}/answer`, { csrf: await browser.csrf(), option: "9" }, { Origin: (running as Running).origin, Accept: "application/json" });
    expect(refused.status).toBe(409);
    expect((await refused.json()) as CardReply).toEqual({ problem: "That is not one of the card's options." });
    const pressed = await browser.post(`/inbox/${card}/answer`, { csrf: await browser.csrf(), option: "2" }, { Origin: (running as Running).origin, Accept: "application/json" });
    expect([pressed.status, await pressed.json()]).toEqual([200, { notice: "Answer sent" }]);
    // Answered, the card is gone from the page, and so is the row from Waiting on you.
    expect(((await (await browser.get(`/agents/${planner}.json`)).json()) as AgentData).card).toBeNull();
    expect(JSON.stringify(await (await browser.get("/agents.json")).json())).toContain("Nothing waits on a person.");
  });

  it("show an issue's pull request on top, name each page's kind, and let a merged one close its issue", async () => {
    const db = await consoleWith([
      issue(1, { title: "In review, green", labelled: ["in-review"], body: "The description." }),
      pull(10, { body: "Fixes #1" }),
      issue(2, { title: "In review, nothing linked", labelled: ["in-review"] }),
      issue(3, { title: "In progress, nothing yet", labelled: ["in-progress"] }),
      issue(4, { title: "Merged and still open", labelled: ["in-review"] }),
      merged(40, "Fixes #4"),
      issue(5, { title: "An epic" }),
      issue(6, { title: "Under it", parent: 5 }),
    ]);
    await held(db, 10, "claude/one");
    const browser = await signedIn();
    // Each page's words are its read (#7400): the page draws them as they come.
    const item = async (path: string) => (await (await browser.get(`${path}.json`)).json()) as ItemData;
    const one = await item("/issues/1");
    // Its pull request is the first thing under the title, before the description, and opens on GitHub.
    expect(one.pulls).toMatchObject({ title: "Pull request", count: null });
    expect(one.pulls?.rows.map((row) => [row.title, row.href])).toEqual([["#10 · open · checks passing · ready to merge", "https://github.com/frapplive/Frapp/pull/10"]]);
    expect(one.description.html).toContain("The description.");
    expect([one.kind, one.number]).toEqual(["Issue", 1]);
    expect((await item("/issues/2")).pulls?.rows.map((row) => [row.mark?.word, row.title])).toEqual([["In review, no pull request linked", "In review, no pull request linked"]]);
    expect((await item("/issues/3")).pulls?.rows.map((row) => row.title)).toEqual(["No pull request yet"]);
    // A merged one that left its issue open says so, with a press that closes the issue where this reader can write.
    const four = await item("/issues/4");
    expect(four.pulls?.rows.map((row) => [row.title, row.presses])).toEqual([["#40 merged, issue still open", four.write.can ? [{ kind: "close", label: "Close issue" }] : []]]);
    expect([(await item("/issues/5")).kind, (await item("/pulls/10")).kind]).toEqual(["Epic", "Pull request"]);
  });
});

describe("the tools", () => {
  async function agent(db: Db, label: string) {
    const token = randomBytes(32).toString("base64url");
    const { rows } = await db.query<{ id: number }>(
      "insert into console.agent_connections (github_id, github_login, label, client_id, client_name, created_at) values ($1, $2, $3, 'frapp-console', 'Claude', $4) returning id",
      [OWNER.id, OWNER.login, label, NOON],
    );
    const hash = createHash("sha256").update(token).digest();
    await db.query("insert into console.agent_tokens (token_hash, family, connection_id, kind, created_at, expires_at) values ($1, $1, $2, 'access', $3, $4)", [
      hash,
      rows[0]?.id,
      NOON,
      new Date(NOON.getTime() + 30 * 86_400_000),
    ]);
    const client = new Client({ name: "claude-test", version: "1.0.0" });
    await client.connect(new StreamableHTTPClientTransport(new URL((running as Running).origin + MCP_PATH), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
    clients.push(client);
    return client;
  }
  const call = async (client: Client, name: string, args: Record<string, unknown> = {}) => {
    const answer = (await client.callTool({ name, arguments: args })) as { content: { text: string }[]; isError?: boolean };
    const isError = answer.isError === true;
    return { isError, value: isError ? null : (JSON.parse(answer.content[0]?.text ?? "null") as Record<string, unknown>) };
  };

  it("take a note with a check-in, and list each agent with its sentence and whether it is finished", async () => {
    const db = await consoleWith([issue(1, { labelled: ["in-progress"] }), issue(2, { labelled: ["in-review"] }), merged(20, "Fixes #2")]);
    const a = await agent(db, "Account A");
    const b = await agent(db, "Account B");
    expect((await call(a, "check_in", { issue: 1, state: "blocked", note: "Which migration number?\nThe next line is dropped into one." })).isError).toBe(false);
    // Its pull request is found by its branch, so its merge before this session began still counts.
    await held(db, 20, "claude/b");
    await call(b, "check_in", { issue: 2, state: "waiting_for_review", branch: "claude/b" });
    const listed = (await call(a, "list_agents")).value?.agents as Record<string, unknown>[];
    const byConnection = new Map(listed.map((one) => [one.connection, one]));
    expect(byConnection.get("Account A")).toMatchObject({ state: "blocked", now: "waiting_on_you", summary: "Blocked: Which migration number? The next line is dropped into one.", finished: false });
    expect(byConnection.get("Account B")).toMatchObject({ state: "waiting_for_review", now: "finished", summary: "#20 merged", finished: true });
    // Only a stuck session says a fix.
    expect(byConnection.get("Account A")).not.toHaveProperty("fix");
    // A note is one line of at most 200 characters, and anything shaped like a token is blanked before it is kept.
    expect((await call(a, "check_in", { issue: 1, state: "blocked", note: "x".repeat(201) })).isError).toBe(true);
    await call(a, "check_in", { issue: 1, state: "blocked", note: `The key is ghp_${"A1b2".repeat(9)} now` });
    const { rows } = await db.query<{ note: string }>("select s.note from console.agent_sessions s join console.agent_connections c on c.id = s.connection_id where c.label = 'Account A'");
    expect(rows[0]?.note).toBe("The key is [hidden] now");
    // A later check-in on the same issue that names no branch keeps the one it gave: it ties the session to its pull request.
    await call(b, "check_in", { issue: 2, state: "working", branch: "claude/two" });
    await call(b, "check_in", { issue: 2, state: "waiting_for_review" });
    const { rows: branch } = await db.query<{ branch: string | null }>("select s.branch from console.agent_sessions s join console.agent_connections c on c.id = s.connection_id where c.label = 'Account B'");
    expect(branch[0]?.branch).toBe("claude/two");
  });
});

/**
 * The glossary in code (#7175): one table per word. Each row is a state of
 * the glossary and the facts that make it, so a state nobody can reach, or a
 * word with two meanings, fails here.
 */
describe("the glossary's words, one meaning each (#7175)", () => {
  const label = (name: string) => ({ name, color: "" });

  it("an issue: triage, backlog, in progress, in review, parked, done, dropped", () => {
    const cases: [Parameters<typeof stateOf>[0], keyof typeof STATE_WORD][] = [
      [{ state: "open", state_reason: null, labels: [label("triage")] }, "triage"],
      [{ state: "open", state_reason: null, labels: [label("P2")] }, "backlog"],
      [{ state: "open", state_reason: null, labels: [label("in-progress")] }, "in_progress"],
      [{ state: "open", state_reason: null, labels: [label("in-review"), label("in-progress")] }, "in_review"],
      [{ state: "open", state_reason: null, labels: [label("parked"), label("triage")] }, "parked"],
      // Parked is a hold on top of a state: work under way keeps its state.
      [{ state: "open", state_reason: null, labels: [label("parked"), label("in-progress")] }, "in_progress"],
      [{ state: "closed", state_reason: "completed", labels: [] }, "done"],
      [{ state: "closed", state_reason: "not_planned", labels: [] }, "dropped"],
      [{ state: "closed", state_reason: "duplicate", labels: [] }, "dropped"],
    ];
    for (const [row, state] of cases) expect(stateOf(row)).toBe(state);
    expect(new Set(cases.map(([, state]) => state))).toEqual(new Set(Object.keys(STATE_WORD)));
  });

  it("a pull request: ready to merge, merge queue, needs a fix, open, draft, merged, closed", () => {
    const red = { total: 2, passed: 1, failed: 1, running: 0, failedNames: ["lint"] };
    const cases: [Parameters<typeof pullNow>[0], (typeof PULL_NOW)[number], string[]][] = [
      // Green, review-clean, not in the merge queue.
      [{ state: "open", facts: facts() }, "ready_to_merge", []],
      [{ state: "open", facts: facts({ inQueue: true }) }, "merge_queue", []],
      [{ state: "open", facts: facts({ mergeable: false, mergeableState: "dirty" }) }, "needs_fix", ["Conflicts with main"]],
      [{ state: "open", facts: facts({ checks: red }) }, "needs_fix", ["1 of 2 checks failed"]],
      [{ state: "open", facts: facts({ review: "changes_requested" }) }, "needs_fix", ["Changes asked for"]],
      // It only waits: nothing has to be done to it.
      [{ state: "open", facts: facts({ checks: { total: 2, passed: 1, failed: 0, running: 1, failedNames: [] } }) }, "open", ["Checks running, 1 of 2 passed"]],
      [{ state: "open", facts: facts({ baseRef: "claude/below" }) }, "open", ["Stacked on claude/below: waits until it targets main"]],
      [{ state: "open", facts: null }, "open", ["Not read from GitHub yet"]],
      [{ state: "draft", facts: facts() }, "draft", []],
      [{ state: "merged", facts: facts() }, "merged", []],
      [{ state: "closed", facts: null }, "closed", []],
    ];
    for (const [pull, state, reasons] of cases) expect(pullNow(pull)).toEqual({ state, reasons });
    expect(new Set(cases.map(([, state]) => state))).toEqual(new Set(PULL_NOW));
    expect(Object.keys(PULL_NOW_WORD).sort()).toEqual([...PULL_NOW].sort());
    expect(pullStateOf({ state: "open", draft: true, merged_at: null })).toBe("draft");
    expect(pullStateOf({ state: "closed", draft: false, merged_at: "2026-12-01T00:00:00Z" })).toBe("merged");
    expect(pullStateOf({ state: "closed", draft: false, merged_at: null })).toBe("closed");
  });

  it("a plan: waiting, built, replaced", () => {
    for (const state of PLAN_STATES) expect(planStateOf(state)).toBe(state);
    expect(planStateOf("something_new")).toBe("replaced");
    expect(Object.keys(PLAN_WORD)).toEqual([...PLAN_STATES]);
  });

  it("a start: in the queue, on its way, waiting on you, working, stuck, finished", () => {
    const session = (over: Partial<StateFacts>) => stateSentence(at(over), NOON);
    const red = facts({ checks: { total: 2, passed: 1, failed: 1, running: 0, failedNames: ["lint"] } });
    const cases: [Parameters<typeof startNow>[0], (typeof START_STATES)[number]][] = [
      [{ inQueue: true, sentAt: null, session: null }, "in_queue"],
      [{ inQueue: false, sentAt: hoursAgo(0.05), session: null }, "on_its_way"],
      // Sent and never answered: nothing more comes of it.
      [{ inQueue: false, sentAt: hoursAgo(1), session: null }, "finished"],
      [{ inQueue: false, sentAt: hoursAgo(1), session: session({ state: "blocked" }) }, "waiting_on_you"],
      [{ inQueue: false, sentAt: hoursAgo(1), session: session({ state: "working" }) }, "working"],
      [{ inQueue: false, sentAt: hoursAgo(9), session: session({ lastSeenAt: hoursAgo(QUIET_HOURS + 1), pull: pullAt(7, { facts: red }) }) }, "stuck"],
      [{ inQueue: false, sentAt: hoursAgo(9), session: session({ pull: pullAt(7, { state: "merged" }) }) }, "finished"],
    ];
    for (const [start, state] of cases) expect(startNow(start, NOON)).toBe(state);
    expect(new Set(cases.map(([, state]) => state))).toEqual(new Set(START_STATES));
    expect(Object.keys(START_WORD)).toEqual([...START_STATES]);
  });

  it("a finished build says how it ended: with a pull request, or without one and why", () => {
    expect(stateSentence(at({ kind: "build", pull: pullAt(7, { state: "merged" }) }), NOON).end).toEqual({ kind: "pull_request", number: 7 });
    expect(stateSentence(at({ kind: "build", state: "working", lastSeenAt: hoursAgo(QUIET_HOURS + 1) }), NOON).end).toEqual({ kind: "ended_without_pull", reason: "Stopped calling" });
    // Not a build, or not finished: nothing to say.
    expect(stateSentence(at({ kind: "plan", state: "done" }), NOON).end).toBeNull();
    expect(stateSentence(at({ kind: "build", state: "working" }), NOON).end).toBeNull();
  });

  it("stuck: an agent with no activity for the flag time, with restart or give back", () => {
    const hold = (over: Partial<AgentHold> = {}): AgentHold => ({ claimed: true, excluded: false, waitsOn: null, lastActivityAt: hoursAgo(4), ...over });
    const since = new Date(hoursAgo(4).getTime() + 3 * 3_600_000);
    expect(stuckOf({ agent: hold(), flagHours: 3, startable: true }, NOON)).toEqual({ since, fix: "restart" });
    expect(stuckOf({ agent: hold(), flagHours: 3, startable: false }, NOON)).toEqual({ since, fix: "give_back" });
    // Its own pull request needing a job is that fix, whether or not an agent could be started: fixed, not started over.
    const red = { number: 7, state: "open" as const, facts: facts({ checks: { total: 2, passed: 1, failed: 1, running: 0, failedNames: ["lint"] } }) };
    expect(stuckOf({ agent: hold(), flagHours: 3, startable: true, pull: red }, NOON)).toEqual({ since, fix: "fix_checks" });
    expect(stuckOf({ agent: hold(), flagHours: 3, startable: false, pull: { ...red, facts: facts({ mergeable: false, mergeableState: "dirty" }) } }, NOON)).toEqual({ since, fix: "fix_conflicts" });
    expect(stuckOf({ agent: hold(), flagHours: 3, startable: true, pull: { ...red, facts: facts() } }, NOON)).toEqual({ since, fix: "restart" });
    // Each exception: under the flag time, waiting on a person, its account out of usage, nobody's claim, a person's own work.
    const not: Partial<AgentHold>[] = [{ lastActivityAt: hoursAgo(2) }, { waitsOn: "the owner's merge of #7" }, { waitsOn: "Account A's usage, back 13:00" }, { claimed: false }, { excluded: true }];
    for (const over of not) expect(stuckOf({ agent: hold(over), flagHours: 3, startable: true }, NOON)).toBeNull();
    // The hourly pass flags at the flag time and releases at the release time, by the same rule.
    const times = { flagHours: 3, releaseHours: 12, ruleSince: new Date(0) };
    expect(stallVerdict(hold(), times, NOON)).toEqual({ kind: "flag", since });
    expect(stallVerdict(hold({ lastActivityAt: hoursAgo(13) }), times, NOON).kind).toBe("release");
    expect(stallVerdict(hold({ waitsOn: "a person" }), times, NOON)).toEqual({ kind: "none" });
  });

  it("stuck: an open pull request with a conflict or failed checks and nobody on it, with its fix", () => {
    const red = { total: 2, passed: 1, failed: 1, running: 0, failedNames: ["lint"] };
    const pull = (over: Parameters<typeof facts>[0], state: "open" | "draft" = "open") => ({ number: 7, state, facts: facts(over) });
    expect(stuckOf({ pull: pull({ mergeable: false, mergeableState: "dirty" }), nobody: true }, NOON)).toEqual({ since: null, fix: "fix_conflicts" });
    // A conflict with failed checks too is a conflict first.
    expect(stuckOf({ pull: pull({ mergeable: false, mergeableState: "dirty", checks: red }), nobody: true }, NOON)).toEqual({ since: null, fix: "fix_conflicts" });
    expect(stuckOf({ pull: pull({ checks: red }), nobody: true }, NOON)).toEqual({ since: null, fix: "fix_checks" });
    // Each exception: someone is on it, changes asked for (a person's call), a draft, in the merge queue, green.
    expect(stuckOf({ pull: pull({ checks: red }), nobody: false }, NOON)).toBeNull();
    expect(stuckOf({ pull: pull({ checks: red, review: "changes_requested" }), nobody: true }, NOON)).toBeNull();
    expect(stuckOf({ pull: pull({ checks: red }, "draft"), nobody: true }, NOON)).toBeNull();
    expect(stuckOf({ pull: pull({ checks: red, inQueue: true }), nobody: true }, NOON)).toBeNull();
    expect(stuckOf({ pull: pull({}), nobody: true }, NOON)).toBeNull();
    // A stuck session whose pull request needs a mechanical fix says that fix; any other is restarted, or given back when no agent can be started.
    const quiet = hoursAgo(QUIET_HOURS + 1);
    expect(stateSentence(at({ lastSeenAt: quiet, pull: pullAt(7, { facts: facts({ checks: red }) }) }), NOON)).toMatchObject({ now: "stuck", fix: "fix_checks" });
    expect(stateSentence(at({ lastSeenAt: quiet, pull: pullAt(7, { state: "draft" }) }), NOON)).toMatchObject({ now: "stuck", fix: "restart" });
    expect(stateSentence(at({ lastSeenAt: quiet, pull: pullAt(7, { state: "draft" }), startable: false }), NOON)).toMatchObject({ now: "stuck", fix: "give_back" });
    expect(stateSentence(at({ state: "working" }), NOON).fix).toBeNull();
    // The four fixes are the only ones, and the button's words are the glossary's.
    expect(Object.keys(FIX_WORD)).toEqual([...STUCK_FIXES]);
    expect(FIX_WORD).toEqual({ fix_conflicts: "Fix conflicts", fix_checks: "Fix checks", restart: "Restart", give_back: "Give back" });
    expect(FIX_LABEL.fix_ci).toBe(FIX_WORD.fix_checks);
  });

  it("an account: ready, out of usage (until), not picking up (since), needs setup (which step)", () => {
    const healthy: AccountFacts = { ready: true, signedIn: true, refusedFor: null, silentSince: null, promptVersion: 99, limitUntil: null };
    const later = new Date(NOON.getTime() + 3_600_000);
    const cases: [Partial<AccountFacts>, ReturnType<typeof accountState>, boolean][] = [
      [{}, { state: "ready" }, true],
      [{ limitUntil: later }, { state: "out_of_usage", until: later, meter: false }, false],
      // The account's own meter, near full, holds it back too (#7467); the later of the two times is said.
      [{ meterFullUntil: later }, { state: "out_of_usage", until: later, meter: true }, false],
      [{ limitUntil: later, meterFullUntil: hoursAgo(1) }, { state: "out_of_usage", until: later, meter: false }, false],
      [{ meterFullUntil: hoursAgo(1) }, { state: "ready" }, true],
      // The meter's hold can last the week, so a step its person can take now still shows.
      [{ meterFullUntil: later, refusedFor: "http_401" }, { state: "needs_setup", step: "start_refused" }, false],
      [{ meterFullUntil: later, silentSince: hoursAgo(1) }, { state: "not_picking_up", since: hoursAgo(1) }, false],
      // A limit that has lifted, or one with no reset time, holds nothing.
      [{ limitUntil: hoursAgo(1) }, { state: "ready" }, true],
      [{ silentSince: hoursAgo(1) }, { state: "not_picking_up", since: hoursAgo(1) }, false],
      // Out of usage leads: nothing is started in it whatever else is true.
      [{ limitUntil: later, silentSince: hoursAgo(1) }, { state: "out_of_usage", until: later, meter: false }, false],
      [{ ready: false }, { state: "needs_setup", step: "no_address" }, false],
      [{ signedIn: false }, { state: "needs_setup", step: "signed_out" }, true],
      [{ refusedFor: "http_401" }, { state: "needs_setup", step: "start_refused" }, true],
      [{ promptVersion: null }, { state: "needs_setup", step: "prompt" }, true],
    ];
    for (const [over, state, startable] of cases) {
      expect(accountState({ ...healthy, ...over }, NOON)).toEqual(state);
      expect(canBeStarted({ ...healthy, ...over }, NOON)).toBe(startable);
    }
    expect(new Set(cases.map(([, state]) => state.state))).toEqual(new Set(ACCOUNT_STATES));
    expect(Object.keys(ACCOUNT_WORD)).toEqual([...ACCOUNT_STATES]);
    // What an account needs of its person: the earliest step of setting it up wins.
    expect(accountFlag(healthy)).toBeNull();
    expect(accountFlag({ ...healthy, ready: false, signedIn: false, silentSince: NOON })).toBe("no_address");
    expect(accountFlag({ ...healthy, signedIn: false, refusedFor: "http_401" })).toBe("signed_out");
    expect(accountFlag({ ...healthy, refusedFor: "http_401", silentSince: NOON })).toBe("start_refused");
    expect(accountFlag({ ...healthy, silentSince: NOON, promptVersion: null })).toBe("silent");
    expect(accountFlag({ ...healthy, promptVersion: null })).toBe("prompt");
  });
});

/** Every source file of the console but the specs and the test kit, with its comments taken out: what a person or an agent can be shown. */
function sources(): { file: string; code: string }[] {
  const root = dirname(fileURLToPath(import.meta.url));
  const walk = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
      entry.isDirectory() ? (entry.name === "testing" || entry.name === "__snapshots__" ? [] : walk(join(dir, entry.name))) : entry.name.endsWith(".ts") && !entry.name.endsWith(".spec.ts") ? [join(dir, entry.name)] : [],
    );
  return walk(root).map((path) => ({
    file: path.slice(root.length + 1),
    // Block comments, then whole-line and trailing line comments (a `//` after a colon is an address, not a comment).
    code: readFileSync(path, "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1"),
  }));
}

describe("one module owns the state words (#7175)", () => {
  it("no string a person or an agent reads says Stalled or Quiet, and no tool field is stalled_*", () => {
    const hits = sources().flatMap(({ file, code }) => (code.match(/\bStalled\b|\bQuiet\b|stalled_since|stalled_last_by|Fix CI|Fixing CI/g) ?? []).map((word) => `${file}: ${word}`));
    expect(hits).toEqual([]);
  });

  it("no file but facts.ts exports a state rule", () => {
    const rules = ["blockedBy", "blockersNamed", "stateOf", "pullStateOf", "readinessOf", "conflictsOf", "pullNow", "stateSentence", "stallVerdict", "releaseAtOf", "stuckOf", "jobOf", "accountFlag", "accountState", "planStateOf", "queueTileOf", "queueRowWords", "pressNow"];
    const exported = new RegExp(`export\\s+(?:async\\s+)?(?:function|const)\\s+(${rules.join("|")})\\b|export\\s*\\{[^}]*\\b(${rules.join("|")})\\b[^}]*\\}`, "g");
    const elsewhere = sources().flatMap(({ file, code }) => (file === "facts.ts" ? [] : [...code.matchAll(exported)].map((match) => `${file}: ${match[1] ?? match[2]}`)));
    expect(elsewhere).toEqual([]);
    const own = sources().find(({ file }) => file === "facts.ts")?.code ?? "";
    for (const rule of rules) expect(own).toMatch(new RegExp(`export (?:function|const) ${rule}\\b`));
    // Pure: nothing it imports runs, so any file may import it.
    expect(own).not.toMatch(/^import (?!type )/m);
  });
});

describe("what blocks an issue (#7181)", () => {
  const facts = (over: Partial<BlockFacts> = {}): BlockFacts => ({ number: 6460, title: "Cutover 5.1: The flip", body: null, links: [], ...over });

  it("reads the dependency links, every number on a Blocked by line, and an After #N title, in that order", () => {
    const body = "Asked by: Paul\n\nBlocked by #6451, #6452 and #6453\n- **Blocked by:** #6454\n> blocked by #6455\nNot blocked by anything: #1\nThis is blocked by #2 mid-sentence.";
    expect(blockersNamed(facts({ links: [7000], body, title: "After #6459: the flip" }))).toEqual([7000, 6451, 6452, 6453, 6454, 6455, 6459]);
    // Its own number, and a number named twice, count once or not at all.
    expect(blockersNamed(facts({ links: [6451], body: "Blocked by #6451, #6460" }))).toEqual([6451]);
    expect(blockersNamed(facts({ title: "[Console] After #12 lands" }))).toEqual([12]);
    expect(blockersNamed(facts({ title: "Clean up after #12" }))).toEqual([]);
  });

  it("is blocked only by the ones still open", () => {
    const open = new Set([6452]);
    expect(blockedBy(facts({ body: "Blocked by #6451, #6452" }), (number) => open.has(number))).toEqual([6452]);
    expect(blockedBy(facts({ body: "Blocked by #6451" }), (number) => open.has(number))).toEqual([]);
  });

  it("says the blockers as a row does, and a start of a blocked issue is refused in those words", () => {
    expect(blockersWords([])).toBe("");
    expect(blockersWords([6451])).toBe("#6451");
    expect(blockersWords([6451, 6452])).toBe("#6451 and #6452");
    expect(blockersWords([6451, 6452, 6453, 6454, 6455, 6456, 6457, 6458, 6459])).toBe("#6451 and 8 more");
    expect(queueRowWords({ state: "waiting", place: 1, after: null, afterMet: true, afterPull: null, blockedBy: [6451, 6452, 6453] })).toBe("Waits for #6451 and 2 more");
    expect(queueRowWords({ state: "needs_yes", place: null, after: null, afterMet: true, afterPull: null, blockedBy: [6451] })).toBe("Needs your yes · then waits for #6451");
    const item = { number: 6460, isPull: false, state: "backlog", labels: [], byHand: false, blockedBy: [6451] };
    expect(notStartable(item, "plan")).toBe("#6460 is blocked by #6451, still open. It can start once it closes.");
    // A build is the yes to a plan already posted: it joins the line and waits there (queue.ts), so it is not refused.
    expect(notStartable(item, "build")).toBeNull();
    // Another repository's issue is not this one's.
    expect(blockersNamed(facts({ body: "Blocked by expo/expo#7050 and frapplive/infra#6990, and #6451" }))).toEqual([6451]);
    // A fix or an investigation is not held by what blocks the issue.
    expect(notStartable({ ...item, labels: ["incident"] }, "investigate")).toBeNull();
  });
});

describe("the running starts and the line on the Work page (#7353, #7420)", () => {
  const NOON = new Date("2026-12-07T21:00:00.000Z");
  const minutesAgo = (minutes: number) => new Date(NOON.getTime() - minutes * 60_000);
  const clock = (at: Date) => at.toISOString().slice(11, 16);
  const base = { sentAt: minutesAgo(60), session: null, limitUntil: null, accountWhy: null, flagHours: 3 };
  const tile = (over: Partial<Parameters<typeof queueTileOf>[0]>) => queueTileOf({ ...base, ...over }, NOON, clock);

  it("says one state per tile, from the start's tie to its session, with its words and reason", () => {
    const cases: [Partial<Parameters<typeof queueTileOf>[0]>, string, string, string | null][] = [
      // No session yet, sent under LIVE_MINUTES ago.
      [{ sentAt: minutesAgo(LIVE_MINUTES - 1) }, "starting", "Starting", null],
      // Tied and calling: Working, with when it last called (the 21:00Z screenshot's builds).
      [{ session: { lastSeenAt: minutesAgo(16), state: "working" } }, "working", "Working · last call 20:44", null],
      // Silent past LIVE_MINUTES but not the flag time: still working.
      [{ session: { lastSeenAt: minutesAgo(150), state: "working" } }, "working", "Working · last call 18:30", null],
      // A build waiting for review (it watches its checks).
      [{ session: { lastSeenAt: minutesAgo(5), state: "waiting_for_review" } }, "waiting_for_review", "Watching its pull request", null],
      // Its account is at its limit.
      [{ session: { lastSeenAt: minutesAgo(5), state: "working" }, limitUntil: new Date(NOON.getTime() + 3_600_000) }, "paused", "Paused by usage limit, carries on at 22:00", "Its account is at its usage limit. The session carries on by itself once the limit lifts."],
      // A limit already lifted is no pause.
      [{ session: { lastSeenAt: minutesAgo(5), state: "working" }, limitUntil: minutesAgo(1) }, "working", "Working · last call 20:55", null],
      // Silent for the flag time.
      [{ session: { lastSeenAt: minutesAgo(200), state: "working" } }, "no_activity", "No activity for 3 hours", "Its session last called at 17:40 and last checked in working."],
      [{ session: { lastSeenAt: minutesAgo(70), state: null }, flagHours: 1 }, "no_activity", "No activity for 70 minutes", "Its session last called at 19:50."],
      // No session past LIVE_MINUTES: the account's own reason, else Did not check in.
      [{ accountWhy: "Burner has not picked up a start since December 7 at 3:10 PM." }, "not_picked_up", "Not picked up", "Burner has not picked up a start since December 7 at 3:10 PM."],
      [{}, "did_not_check_in", "Did not check in", "Sent at 20:00. No session of it has reached the console."],
    ];
    for (const [over, state, words, reason] of cases) expect(tile(over)).toMatchObject({ tile: state, words, reason });
    expect(new Set(cases.map(([, state]) => state))).toEqual(new Set(QUEUE_TILES));
  });

  it("draws Did not check in only with no tied session and no reason from the account", () => {
    for (const session of [{ lastSeenAt: minutesAgo(5), state: "working" }, { lastSeenAt: minutesAgo(500), state: null }]) {
      expect(tile({ session }).words).not.toBe(QUEUE_TILE_WORD.did_not_check_in);
    }
    expect(tile({ accountWhy: "Burner is out of usage until Dec 7, 23:00." }).words).not.toBe(QUEUE_TILE_WORD.did_not_check_in);
    expect(tile({ sentAt: minutesAgo(1) }).words).not.toBe(QUEUE_TILE_WORD.did_not_check_in);
  });

  it("offers Release on a stuck tile only, never on one starting, working, waiting for review or paused", () => {
    for (const state of QUEUE_TILES) {
      const over: Record<string, Partial<Parameters<typeof queueTileOf>[0]>> = {
        starting: { sentAt: minutesAgo(1) },
        working: { session: { lastSeenAt: minutesAgo(1), state: "working" } },
        waiting_for_review: { session: { lastSeenAt: minutesAgo(1), state: "waiting_for_review" } },
        paused: { session: { lastSeenAt: minutesAgo(1), state: "working" }, limitUntil: new Date(NOON.getTime() + 60_000) },
        no_activity: { session: { lastSeenAt: minutesAgo(400), state: "working" } },
        not_picked_up: { accountWhy: "Burner: Saved prompt is out of date." },
        did_not_check_in: {},
      };
      const said = tile(over[state] ?? {});
      expect(said.tile).toBe(state);
      expect(said.actions).toEqual(STUCK_TILES.includes(state) ? ["release"] : []);
      // A stuck tile always says why.
      if (STUCK_TILES.includes(state)) expect(said.reason).toBeTruthy();
    }
    expect([...STUCK_TILES].sort()).toEqual(["did_not_check_in", "no_activity", "not_picked_up"]);
  });

  it("says what a row of the line waits on: an issue and its pull request, an issue to close, or a free slot", () => {
    const row = { state: "waiting" as const, place: null, after: null, afterMet: true, afterPull: null, reason: null };
    expect(queueRowWords({ ...row, after: 7175, afterMet: false, afterPull: 7256 })).toBe("Waiting on #7175 to merge (PR #7256)");
    expect(queueRowWords({ ...row, after: 7175, afterMet: false })).toBe("Waiting on #7175 to close");
    // An `after` that happened waits only for a slot, and says nothing of it.
    expect(queueRowWords({ ...row, after: 7175, place: 2 })).toBe("Waiting for a free slot, number 2 in line.");
    expect(queueRowWords({ ...row, place: 1 })).toBe("Waiting for a free slot, number 1 in line.");
    expect(queueRowWords(row)).toBe("Waiting for a free slot.");
    expect(queueRowWords({ ...row, state: "needs_yes" })).toBe("Needs your yes");
    // Once let go it still waits on its `after`, and says so now.
    expect(queueRowWords({ ...row, state: "needs_yes", after: 7175, afterMet: false, afterPull: 7256 })).toBe("Needs your yes · then waiting on #7175 to merge (PR #7256)");
    expect(queueRowWords({ ...row, state: "held", after: 8, afterMet: false })).toBe("Held · then waiting on #8 to close");
    expect(queueRowWords({ ...row, state: "held" })).toBe("Held");
    expect(queueRowWords({ ...row, state: "starting" })).toBe("Starting now");
    // The runner's reason follows a waiting row's words, never another's.
    expect(queueRowLine({ ...row, place: 3, reason: "Every account is full." })).toBe("Waiting for a free slot, number 3 in line. · Every account is full.");
    expect(queueRowLine({ ...row, state: "held", reason: "Every account is full." })).toBe("Held");
  });

  it("asks before Start now only when a row's `after` has not happened, naming the issue and the pull request that closes it", () => {
    const row = { issue: 7177, after: 7175, afterMet: false, afterPull: 7256 };
    expect(startNowConfirm(row)).toBe("#7177 waits for #7175 (PR #7256), which hasn't merged. Start anyway?");
    expect(startNowConfirm({ ...row, afterPull: null })).toBe("#7177 waits for #7175, which is still open. Start anyway?");
    expect(startNowConfirm({ ...row, issue: null, afterPull: null })).toBe("This row waits for #7175, which is still open. Start anyway?");
    expect(startNowConfirm({ ...row, afterMet: true })).toBeNull();
    expect(startNowConfirm({ ...row, after: null, afterPull: null })).toBeNull();
  });
});

describe("what came of a press (#7182)", () => {
  const AT = new Date("2026-12-08T12:00:00Z");
  const ago = (minutes: number) => new Date(AT.getTime() - minutes * 60_000);
  const hhmm = (at: Date) => at.toISOString().slice(11, 16);
  const start = (over: Partial<NonNullable<PressFacts["start"]>> = {}): NonNullable<PressFacts["start"]> => ({
    id: 7,
    kind: "chore",
    account: "Admin",
    sentAt: ago(30),
    released: false,
    holdsSlot: true,
    row: 3,
    accountWhy: null,
    goesBack: false,
    limitUntil: null,
    session: null,
    pull: false,
    ...over,
  });
  const row = (over: Partial<NonNullable<PressFacts["row"]>> = {}): NonNullable<PressFacts["row"]> => ({
    id: 3,
    state: "waiting",
    place: 2,
    after: null,
    afterMet: true,
    afterPull: null,
    reason: "Every account is out of usage.",
    requeuedFrom: null,
    ...over,
  });
  const press = (facts: Partial<PressFacts>) => pressNow({ row: null, start: null, headSeenAt: null, ...facts }, AT, hhmm);
  const session = (over: Partial<NonNullable<NonNullable<PressFacts["start"]>["session"]>> = {}) => ({ id: "mcp-1", startedAt: ago(20), lastSeenAt: ago(5), state: "working", note: null, ...over });

  it("has one word per state, kept here", () => {
    expect(Object.keys(PRESS_WORD)).toEqual([...PRESS_STATES]);
  });

  it("says each state, with where its chip goes and whether a second press is handed it", () => {
    // In line: its place and why it waits, as the Queue page says the row.
    expect(press({ row: row() })).toEqual({ state: "in_line", words: "In line: Waiting for a free slot, number 2 in line. · Every account is out of usage.", symbol: "wt", href: "/work#row-3", open: true });
    // Put back in line for a start its account did not pick up.
    expect(press({ row: row({ requeuedFrom: 7, place: 1, reason: null }), start: start({ released: true, holdsSlot: false }) })).toMatchObject({
      state: "in_line",
      words: "Not picked up in Admin, back in line, number 1.",
      open: true,
    });
    expect(press({ row: row({ state: "starting" }) })).toMatchObject({ state: "starting", words: "Starting now", open: true });
    // Starting in its account, under LIVE_MINUTES.
    expect(press({ start: start({ sentAt: ago(2) }) })).toEqual({ state: "starting", words: "Starting in Admin", symbol: "run", href: "/work#row-3", open: true });
    // Working, with when it checked in, linking to the agent.
    expect(press({ start: start({ session: session() }) })).toEqual({ state: "working", words: "Working, checked in 11:55", symbol: "run", href: "/agents/mcp-1", open: true });
    // Not picked up, with the account's reason: it goes back in line.
    expect(press({ start: start({ accountWhy: "Admin is out of usage until 18:00.", goesBack: true }) })).toMatchObject({ state: "not_picked_up", words: "Not picked up. Admin is out of usage until 18:00. It goes back in line.", open: true });
    // An account its person has to set up keeps its start where it is: it says why, and not that it goes back.
    expect(press({ start: start({ accountWhy: "Admin: Sign this account in again." }) })?.words).toBe("Not picked up. Admin: Sign this account in again.");
    // Not picked up with no known reason: it does not say it goes back.
    expect(press({ start: start() })?.words).toBe("Not picked up: sent to Admin at 11:30, and no session of it has reached the console.");
    // Pushed: a new head after the start.
    expect(press({ start: start({ session: session() }), headSeenAt: ago(1) })).toMatchObject({ state: "pushed", words: "Pushed at 11:59", symbol: "ok" });
    // Ended: a fix that pushed nothing, and a build with no pull request, with the reason from its last check-in.
    expect(press({ start: start({ holdsSlot: false, session: session({ state: "done", note: "Nothing to fix: main already merged in.\nmore" }) }) })).toEqual({
      state: "ended",
      words: `${PRESS_ENDED_FIX_WORD}: Nothing to fix: main already merged in.`,
      symbol: "off",
      href: "/agents/mcp-1",
      open: false,
    });
    expect(press({ start: start({ kind: "build", holdsSlot: false, session: session({ state: "blocked", note: null }) }) })?.words).toBe(`${PRESS_WORD.ended}: it checked in blocked`);
  });

  it("gets the edges right", () => {
    // A session tied but at its usage limit was not picked up, and a second press may start again.
    expect(press({ start: start({ holdsSlot: false, limitUntil: new Date(AT.getTime() + 3_600_000), session: session({ state: "limit_hit" }) }) })).toMatchObject({
      state: "not_picked_up",
      words: "Not picked up: Admin stopped at its usage limit, out of usage until 13:00.",
      open: false,
    });
    // A push before the start is not Pushed, nor one the copy read after the press but before the fix's session began.
    expect(press({ start: start({ session: session() }), headSeenAt: ago(45) })?.state).toBe("working");
    expect(press({ start: start({ session: session() }), headSeenAt: ago(25) })?.state).toBe("working");
    expect(press({ start: start(), headSeenAt: ago(1) })?.state).toBe("not_picked_up");
    // Its account at its usage limit while the session works: paused, as the Queue tile says.
    expect(press({ start: start({ limitUntil: new Date(AT.getTime() + 3_600_000), session: session() }) })?.words).toBe("Paused by usage limit, carries on at 13:00");
    // A start a person released, with nothing put back, shows nothing: the button is back.
    expect(press({ start: start({ released: true, holdsSlot: false }) })).toBeNull();
    // A plan that posted, and a build that opened its pull request, need no status.
    expect(press({ start: start({ kind: "plan", holdsSlot: false, session: session({ state: "waiting_for_review" }) }) })).toBeNull();
    expect(press({ start: start({ kind: "build", holdsSlot: false, pull: true, session: session({ state: "done" }) }) })).toBeNull();
    // A build waiting for review still watches its checks: working.
    expect(press({ start: start({ kind: "build", session: session({ state: "waiting_for_review" }) }) })?.state).toBe("working");
    // Long over, holding no slot: nothing.
    expect(press({ start: start({ holdsSlot: false, sentAt: ago(600), session: session({ state: "done", lastSeenAt: ago(400) }) }) })).toBeNull();
  });
});

describe("which untaken starts go back in line (#7182)", () => {
  const AT = new Date("2026-12-08T12:00:00Z");
  const account = (over: Partial<AccountFacts>): AccountFacts =>
    ({ ready: true, signedIn: true, refusedFor: null, silentSince: null, promptVersion: 1, limitUntil: null, ...over }) as AccountFacts;
  const sent = new Date(AT.getTime() - 15 * 60_000);
  it("is out of usage, or not picking up since before the start was sent, never its own silence or a setup step", () => {
    expect(requeues(account({ limitUntil: new Date(AT.getTime() + 3_600_000) }), AT, sent)).toBe(true);
    expect(requeues(account({ silentSince: new Date(sent.getTime() - 60_000) }), AT, sent)).toBe(true);
    // Silent only because of this very start: a session that is just slow is not put back.
    expect(requeues(account({ silentSince: sent }), AT, sent)).toBe(false);
    expect(requeues(account({ signedIn: false }), AT, sent)).toBe(false);
    expect(requeues(account({}), AT, sent)).toBe(false);
    // A meter near full is no reason: the account still runs what it took, and a slow start would run twice (#7467).
    expect(requeues(account({ meterFullUntil: new Date(AT.getTime() + 3_600_000) }), AT, sent)).toBe(false);
  });
});
