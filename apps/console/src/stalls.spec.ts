import { afterEach, describe, expect, it } from "vitest";

import { GRACE_DAYS, pastFlagTime as isQuiet, releaseAtOf, stallVerdict, stateSentence } from "./facts.js";
import type { Db } from "./db.js";
import { createActs } from "./github-act.js";
import { createGithubCopy, storeItems } from "./github-copy.js";
import { personFor, waitingOn } from "./home.js";
import { noteRuleArrived, setStallHours, stallSettings, type StallSettings } from "./settings.js";
import { withWork } from "./agent-talk.js";
import { agentsSeen } from "./agent-door.js";
import { roadmap } from "./roadmap.js";
import { outOfUsageNow, releaseOne, stallCandidates, stalledNow, stallOf, stuckNow, stuckRows, sweepStalls } from "./stalls.js";
import { fakeGithub, issue, labelsOf, type Stored } from "./testing/fake-github.js";
import { csrfOf, OWNER, start, STRANGER, testDatabase, textOf, type Running } from "./testing/harness.js";
import { TOOLS } from "./tools.js";
import type { IssuesData, RoadmapAnswer, RoadmapData, SettingsData, ShellData, WorkData } from "../web/routes.js";

/**
 * A claim nobody works on any more (#6884): flagged at the flag time,
 * released at the release time, and never either while it waits on a
 * person. The rule as a pure function at both boundaries, then the hourly
 * pass against the database and GitHub in memory.
 */

const HOUR = 3_600_000;
/** The moment every issue below last had activity. */
const QUIET = new Date("2026-12-01T00:00:00Z");
const after = (hours: number, minutes = 0) => new Date(QUIET.getTime() + hours * HOUR + minutes * 60_000);
const RULE: StallSettings = { flagHours: 3, releaseHours: 12, ruleSince: new Date("2026-11-01T00:00:00Z") };
const claimed = { claimed: true, excluded: false, waitsOn: null, lastActivityAt: QUIET };

describe("the rule", () => {
  it("flags at the flag time and releases at the release time, not a minute before", () => {
    expect(stallVerdict(claimed, RULE, after(2, 59)).kind).toBe("none");
    expect(stallVerdict(claimed, RULE, after(3, 1))).toEqual({ kind: "flag", since: after(3) });
    expect(stallVerdict(claimed, RULE, after(11, 59)).kind).toBe("flag");
    expect(stallVerdict(claimed, RULE, after(12, 1)).kind).toBe("release");
  });

  it("never stalls what nobody claimed, what belongs to a person, or what waits on one", () => {
    const late = after(13);
    expect(stallVerdict({ ...claimed, claimed: false }, RULE, late).kind).toBe("none");
    expect(stallVerdict({ ...claimed, excluded: true }, RULE, late).kind).toBe("none");
    expect(stallVerdict({ ...claimed, waitsOn: "the owner's merge of #20" }, RULE, late).kind).toBe("none");
  });

  it("only flags an issue that was already stalled when the rule arrived, for the rule's first week", () => {
    // Quiet for 5 hours when the rule arrived: past the flag time already.
    const since = after(5);
    const rule = { ...RULE, ruleSince: since };
    expect(stallVerdict(claimed, rule, after(13)).kind).toBe("flag");
    expect(stallVerdict(claimed, rule, new Date(since.getTime() + GRACE_DAYS * 24 * HOUR - 60_000)).kind).toBe("flag");
    expect(stallVerdict(claimed, rule, new Date(since.getTime() + GRACE_DAYS * 24 * HOUR)).kind).toBe("release");
  });

  it("gives no grace to an issue that was still active when the rule arrived", () => {
    // Quiet for an hour when the rule arrived, under the flag time: released at 12 hours like any other.
    const rule = { ...RULE, ruleSince: after(1) };
    expect(stallVerdict(claimed, rule, after(12, 1)).kind).toBe("release");
  });

  it("moves its boundaries with the settings", () => {
    const tight = { ...RULE, flagHours: 1, releaseHours: 2 };
    expect(stallVerdict(claimed, tight, after(1, 1)).kind).toBe("flag");
    expect(stallVerdict(claimed, tight, after(2, 1)).kind).toBe("release");
  });

  it("says when it releases at the very moment the rule turns to release, with and without the grace week (#6945)", () => {
    const turns = (rule: StallSettings) => {
      const at = releaseAtOf(QUIET, rule);
      expect(stallVerdict(claimed, rule, new Date(at.getTime() - 60_000)).kind).toBe("flag");
      expect(stallVerdict(claimed, rule, at).kind).toBe("release");
      return at;
    };
    expect(turns(RULE)).toEqual(after(12));
    // Already stalled when the rule arrived: the end of the grace week, not the release time.
    expect(turns({ ...RULE, ruleSince: after(5) })).toEqual(new Date(after(5).getTime() + GRACE_DAYS * 24 * HOUR));
    expect(turns({ ...RULE, flagHours: 1, releaseHours: 2 })).toEqual(after(2));
  });

  it("calls a session stuck after the same flag time", () => {
    expect(isQuiet(QUIET, after(2, 59), RULE.flagHours)).toBe(false);
    expect(isQuiet(QUIET, after(3, 1), RULE.flagHours)).toBe(true);
    expect(isQuiet(QUIET, after(1, 1), 1)).toBe(true);
  });
});

// ── Against the database ─────────────────────────────────────────────────────

const open: Db[] = [];
let running: Running | undefined;
afterEach(async () => {
  await running?.stop();
  running = undefined;
  await Promise.all(open.splice(0).map((db) => db.close()));
});

const quietIssue = (number: number, labels: string[], over: Parameters<typeof issue>[1] = {}) =>
  issue(number, { labelled: labels, updated_at: QUIET.toISOString(), ...over });
const pull = (number: number, body: string) => issue(number, { title: `Pull ${number}`, body, pull_request: { merged_at: null }, updated_at: QUIET.toISOString() });

async function copied(items: Stored[], ruleSince = RULE.ruleSince) {
  const db = await testDatabase();
  open.push(db);
  await storeItems(db, items, QUIET);
  await noteRuleArrived(db, ruleSince);
  return db;
}

let connections = 0;
/** A session of an account, on an issue, last seen at `at`. */
async function session(db: Db, label: string, on: number, at: Date, state = "working", branch: string | null = null) {
  connections += 1;
  const { rows } = await db.query<{ id: number }>("insert into console.agent_connections (github_id, github_login, label, client_id) values ($1, $2, $3, 'client') returning id", [
    OWNER.id,
    OWNER.login,
    label,
  ]);
  await db.query("insert into console.agent_sessions (id, connection_id, started_at, last_seen_at, working_on, state, checked_in_at, branch) values ($1, $2, $3, $3, $4, $5, $3, $6)", [
    `s${connections}`.padEnd(43, "x"),
    rows[0]?.id,
    at,
    on,
    state,
    branch,
  ]);
}

/** What the copy holds of a pull request: green, clean, and so waiting on the owner's merge unless told. */
const held = (db: Db, number: number, branch: string, { failed = 0, autoMerge = false } = {}) =>
  db.query(
    "insert into console.github_pulls (number, head_sha, head_ref, base_ref, additions, deletions, changed_files, mergeable, mergeable_state, auto_merge, " +
      "checks_total, checks_passed, checks_failed, checks_running, failed_checks, review, in_queue, item_updated_at, read_at) " +
      "values ($1, $2, $3, 'main', 1, 1, 1, true, $4, $5, 30, $6, $7, 0, $8::jsonb, 'none', false, $9, $9)",
    [number, "a".repeat(40), branch, failed ? "unstable" : "clean", autoMerge, 30 - failed, failed, JSON.stringify(failed ? ["lint"] : []), QUIET],
  );

describe("the hourly pass", () => {
  it("flags at 3 hours, releases at 12 with one comment naming the branch and pull request, and does nothing twice", async () => {
    const items = [quietIssue(1, ["in-progress", "P2", "claimed:account-a"]), pull(20, "Fixes #1")];
    const db = await copied(items);
    await session(db, "Account A", 1, QUIET, "working", "claude/one");
    await held(db, 20, "claude/one", { failed: 1 });
    const fake = fakeGithub(items);
    const acts = createActs({ db, app: fake.app, now: () => after(12, 1) });

    expect(await sweepStalls({ db, acts, now: after(2, 59) })).toEqual({ flagged: [], released: [] });
    expect(await sweepStalls({ db, acts, now: after(3, 1) })).toEqual({ flagged: [1], released: [] });
    const [flagged] = await stalledNow(db);
    expect(flagged).toMatchObject({ number: 1, lastBy: "Account A", branch: "claude/one", pull: 20, stalledSince: after(3) });
    expect(await sweepStalls({ db, acts, now: after(11, 59) })).toEqual({ flagged: [], released: [] });
    expect(fake.sent).toHaveLength(0);

    expect(await sweepStalls({ db, acts, now: after(12, 1) })).toEqual({ flagged: [], released: [1] });
    expect(labelsOf(fake.issues.get(1))).toEqual(["P2"]);
    const said = fake.comments.get(1) ?? [];
    expect(said).toHaveLength(1);
    expect(said[0]?.body).toContain("Branch: `claude/one`.");
    expect(said[0]?.body).toContain("Pull request: #20 (left open).");
    expect(said[0]?.body).toContain("by Account A");
    expect(said[0]?.body).toContain("Pick up from that branch or PR rather than starting over.");
    // The pull request is left as it is: nothing was sent to it, and no branch was touched.
    expect(fake.sent.some((write) => write.path.includes("/20") || write.path.includes("/pulls") || write.path.includes("/git/"))).toBe(false);
    expect((await stallOf(db, 1))?.releasedAt).toEqual(after(12, 1));

    // A second pass over the same facts: no second comment.
    expect(await sweepStalls({ db, acts, now: after(13) })).toEqual({ flagged: [], released: [] });
    expect(fake.comments.get(1)).toHaveLength(1);
  });

  it("sends a released issue with no priority to triage", async () => {
    const items = [quietIssue(2, ["in-review"])];
    const db = await copied(items);
    await session(db, "Account A", 2, QUIET);
    const fake = fakeGithub(items);
    const acts = createActs({ db, app: fake.app, now: () => after(13) });
    expect((await sweepStalls({ db, acts, now: after(13) })).released).toEqual([2]);
    expect(labelsOf(fake.issues.get(2))).toEqual(["triage"]);
    expect(fake.comments.get(2)?.[0]?.body).toContain("No branch or pull request was found.");
  });

  it("never flags or releases what waits on a person, at 13 hours", async () => {
    const items = [
      quietIssue(1, ["in-review", "P2"]),
      quietIssue(2, ["in-review", "P2"]),
      quietIssue(3, ["in-progress", "P2"]),
      quietIssue(4, ["in-progress", "P2"]),
      quietIssue(5, ["in-progress", "P2"]),
      quietIssue(6, ["in-review", "P2"]),
      pull(21, "Fixes #1"),
      pull(22, "Fixes #2"),
      pull(26, "Fixes #6"),
    ];
    const db = await copied(items);
    // 1: its pull request is green and waits on the owner's merge.
    await session(db, "Account A", 1, QUIET, "working", "claude/one");
    await held(db, 21, "claude/one");
    // 2: its pull request has a failed check, but is set to merge by itself.
    await session(db, "Account A", 2, QUIET);
    await held(db, 22, "claude/two", { failed: 1, autoMerge: true });
    // 3: a plan waits for a yes.
    await session(db, "Account A", 3, QUIET);
    await db.query("insert into console.agent_plans (issue, body, by_github_id, by_login, by_label, posted_at) values (3, 'A plan', $1, $2, 'Account A', $3)", [OWNER.id, OWNER.login, QUIET]);
    // 4: a decision card waits for an answer.
    await session(db, "Account A", 4, QUIET);
    await db.query(
      "insert into console.agent_cards (issue, by_github_id, by_login, by_label, question, options, reason, created_at) values (4, $1, $2, 'Account A', 'Which?', $3::jsonb, 'Because', $4)",
      [OWNER.id, OWNER.login, JSON.stringify([{ label: "One" }, { label: "Two" }]), QUIET],
    );
    // 5: its agent is blocked.
    await session(db, "Account A", 5, QUIET, "blocked");
    // 6: its agent waits for review with a pull request open.
    await session(db, "Account A", 6, QUIET, "waiting_for_review");
    await held(db, 26, "claude/six", { failed: 1 });

    const fake = fakeGithub(items);
    const acts = createActs({ db, app: fake.app, now: () => after(13) });
    expect(await sweepStalls({ db, acts, now: after(13) })).toEqual({ flagged: [], released: [] });
    expect(fake.sent).toHaveLength(0);
    const waits = Object.fromEntries((await stallCandidates(db)).map((one) => [one.number, one.waitsOn]));
    expect(waits).toEqual({
      1: "the owner's merge of #21",
      2: "the owner's merge of #22",
      3: expect.stringMatching(/^plan \d+, which waits for a yes$/) as unknown,
      4: "a decision card that waits for an answer",
      5: "a person: its agent is blocked",
      6: "review of #26",
    });
  });

  it("does not let an ask card whose agent carries on hide that agent going quiet (#6887)", async () => {
    const db = await copied([quietIssue(1, ["in-progress", "P2"]), quietIssue(2, ["in-progress", "P2"])]);
    await session(db, "Account A", 1, QUIET);
    await session(db, "Account A", 2, QUIET);
    const options = JSON.stringify([{ label: "One", effect: "a", recommended: true, builds: false }, { label: "Two", effect: "b", recommended: false, builds: false }]);
    // 1: the agent stopped to wait for its answer. 2: it said it carries on meanwhile.
    for (const [issue, carryOn] of [[1, false], [2, true]] as const) {
      await db.query("insert into console.agent_cards (issue, by_github_id, by_login, by_label, question, options, reason, carry_on, created_at) values ($1, $2, $3, 'Account A', 'Which?', $4::jsonb, 'Because', $5, $6)", [issue, OWNER.id, OWNER.login, options, carryOn, QUIET]);
    }
    const waits = Object.fromEntries((await stallCandidates(db)).map((one) => [one.number, one.waitsOn]));
    expect(waits).toEqual({ 1: "a decision card that waits for an answer", 2: null });
  });

  it("never stalls an incident, a parked issue, one done by hand, or one nobody claimed", async () => {
    const items = [
      quietIssue(1, ["in-progress", "P1", "incident"]),
      quietIssue(2, ["in-progress", "P2", "parked"]),
      quietIssue(3, ["in-progress", "P2", "human"]),
      quietIssue(4, ["in-progress", "P2"], { title: "[human] Turn on the setting" }),
      quietIssue(5, ["in-progress", "P2"]),
    ];
    const db = await copied(items);
    for (const number of [1, 2, 3, 4]) await session(db, "Account A", number, QUIET);
    const fake = fakeGithub(items);
    const acts = createActs({ db, app: fake.app, now: () => after(13) });
    expect(await sweepStalls({ db, acts, now: after(13) })).toEqual({ flagged: [], released: [] });
    expect(fake.sent).toHaveLength(0);
  });

  it("only flags an issue that was quiet before the rule arrived, until its first week is over", async () => {
    const items = [quietIssue(1, ["in-progress", "P2", "claimed:account-a"])];
    const since = after(24);
    const db = await copied(items, since);
    const fake = fakeGithub(items);
    const acts = createActs({ db, app: fake.app, now: () => after(30) });
    expect(await sweepStalls({ db, acts, now: after(30) })).toEqual({ flagged: [1], released: [] });
    expect((await sweepStalls({ db, acts, now: new Date(since.getTime() + (GRACE_DAYS * 24 - 1) * HOUR) })).released).toEqual([]);
    expect((await sweepStalls({ db, acts, now: new Date(since.getTime() + GRACE_DAYS * 24 * HOUR) })).released).toEqual([1]);
  });

  it("counts a push to a branch with no pull request as activity, read only past the flag time", async () => {
    const items = [quietIssue(1, ["in-progress", "P2"])];
    const db = await copied(items);
    await session(db, "Account A", 1, QUIET, "working", "claude/one");
    const read: string[] = [];
    const pushedAt = (branch: string) => {
      read.push(branch);
      return Promise.resolve(after(2));
    };
    await sweepStalls({ db, acts: null, now: after(2, 30), pushedAt });
    expect(read).toEqual([]);
    expect((await sweepStalls({ db, acts: null, now: after(4), pushedAt })).flagged).toEqual([]);
    expect(read).toEqual(["claude/one"]);
    expect((await sweepStalls({ db, acts: null, now: after(5, 1), pushedAt })).flagged).toEqual([1]);
  });

  it("takes a flag back once a session on the issue calls again", async () => {
    const items = [quietIssue(1, ["in-progress", "P2"])];
    const db = await copied(items);
    await session(db, "Account A", 1, QUIET);
    await sweepStalls({ db, acts: null, now: after(4) });
    expect(await stalledNow(db)).toHaveLength(1);
    await db.query("update console.agent_sessions set last_seen_at = $1", [after(4, 30)]);
    // Gone from the pages at once, before the next pass.
    expect(await stalledNow(db)).toHaveLength(0);
    await sweepStalls({ db, acts: null, now: after(5) });
    expect((await db.query("select 1 from console.stalls")).rows).toHaveLength(0);
  });

  it("follows the settings the owner saves, and refuses them from anyone else", async () => {
    const items = [quietIssue(1, ["in-progress", "P2"])];
    const db = await copied(items);
    await session(db, "Account A", 1, QUIET);
    await expect(setStallHours(db, { githubId: 9, login: "octo-other", owner: false }, { flagHours: 1, releaseHours: 2 }, after(0))).rejects.toThrow("Only the owner");
    await expect(setStallHours(db, { githubId: OWNER.id, login: OWNER.login, owner: true }, { flagHours: 5, releaseHours: 4 }, after(0))).rejects.toThrow("longer than the flag time");
    expect(await sweepStalls({ db, acts: null, now: after(1, 30) })).toEqual({ flagged: [], released: [] });
    await setStallHours(db, { githubId: OWNER.id, login: OWNER.login, owner: true }, { flagHours: 1, releaseHours: 2 }, after(0));
    expect(await stallSettings(db)).toMatchObject({ flagHours: 1, releaseHours: 2 });
    expect((await sweepStalls({ db, acts: null, now: after(1, 30) })).flagged).toEqual([1]);
  });
});

describe("what counts as activity, and as waiting", () => {
  it("counts a change to the pull request, and an agent started for it", async () => {
    const items = [quietIssue(1, ["in-progress", "P2"]), quietIssue(2, ["in-progress", "P2"]), pull(20, "Fixes #1")];
    const db = await copied(items);
    await session(db, "Account A", 1, QUIET, "working", "claude/one");
    await held(db, 20, "claude/one", { failed: 1 });
    await db.query("update console.github_items set updated_at = $1 where number = 20", [after(2)]);
    await db.query(
      "insert into console.agent_starts (account_github_id, account_label, account_login, kind, issue, by_github_id, by_login, outcome, created_at) values ($1, 'Account B', $2, 'build', 2, $1, $2, 'started', $3)",
      [OWNER.id, OWNER.login, after(2)],
    );
    expect((await sweepStalls({ db, acts: null, now: after(4) })).flagged).toEqual([]);
    expect((await sweepStalls({ db, acts: null, now: after(5, 1) })).flagged).toEqual([1, 2]);
    expect((await stalledNow(db)).find((stall) => stall.number === 2)?.lastBy).toBe("Account B");
  });

  it("does not take a session waiting for review as waiting on a person when it opened no pull request", async () => {
    const items = [quietIssue(1, ["in-review", "P2"])];
    const db = await copied(items);
    await session(db, "Account A", 1, QUIET, "waiting_for_review");
    expect((await sweepStalls({ db, acts: null, now: after(4) })).flagged).toEqual([1]);
  });

  it("comments once even when the copy still shows the issue held after its release", async () => {
    const items = [quietIssue(1, ["in-progress", "P2"])];
    const db = await copied(items);
    await session(db, "Account A", 1, QUIET);
    const fake = fakeGithub(items);
    const acts = createActs({ db, app: fake.app, now: () => after(13) });
    expect((await sweepStalls({ db, acts, now: after(13) })).released).toEqual([1]);
    // A late delivery puts the old labels back in the copy.
    await storeItems(db, [quietIssue(1, ["in-progress", "P2"])], after(13));
    expect(await sweepStalls({ db, acts, now: after(14) })).toEqual({ flagged: [], released: [] });
    expect(fake.comments.get(1)).toHaveLength(1);
    expect((await db.query<{ released_at: Date }>("select released_at from console.stalls")).rows[0]?.released_at).toEqual(after(13));
  });

  it("releases nothing on a press once the flag no longer holds", async () => {
    const items = [quietIssue(1, ["in-progress", "P2"]), pull(20, "Fixes #1")];
    const db = await copied(items);
    await session(db, "Account A", 1, QUIET, "working", "claude/one");
    await held(db, 20, "claude/one", { failed: 1 });
    await sweepStalls({ db, acts: null, now: after(4) });
    // Its pull request moved after the flag: no session called, so the row is still there until the next pass.
    await db.query("update console.github_items set updated_at = $1 where number = 20", [after(4, 10)]);
    const fake = fakeGithub(items);
    const acts = createActs({ db, app: fake.app, now: () => after(4, 20) });
    expect(await releaseOne(db, acts, { githubId: OWNER.id, login: OWNER.login, name: "Owner" }, 1, after(4, 20))).toBe(false);
    expect(fake.sent).toHaveLength(0);
    expect(await stalledNow(db)).toHaveLength(0);
  });
});

describe("what a stall shows", () => {
  it("waits on the person whose account last held it, and the Agents page calls its session stuck by the same number", async () => {
    const items = [quietIssue(1, ["in-progress", "P2"], { title: "Quiet work" }), pull(20, "Fixes #1")];
    const db = await copied(items);
    await session(db, "Account A", 1, QUIET, "working", "claude/one");
    await held(db, 20, "claude/one", { failed: 1 });
    await sweepStalls({ db, acts: null, now: after(4) });

    const owner = personFor({ allowlist: [OWNER] }, { githubId: OWNER.id, login: OWNER.login });
    const waiting = await waitingOn(db, owner, after(4));
    expect(waiting.stuck.rows.map((stall) => [stall.number, stall.title, stall.lastBy])).toEqual([[1, "Quiet work", "Account A"]]);
    const someone = await waitingOn(db, { githubId: 9, login: "octo-other", owner: false }, after(4));
    expect(someone.stuck.total).toBe(0);

    // The same seeded issue: stalled on the board, and its session "Stuck" on the Agents page.
    const settings = await stallSettings(db);
    const sentence = stateSentence(
      {
        state: "working",
        note: null,
        lastSeenAt: QUIET,
        issueState: "in_progress",
        pull: { number: 20, title: "Pull 20", state: "open", closes: [1], mergedAt: null, headRef: "claude/one", facts: null },
        planWaiting: null,
        ownPlan: null,
        kind: "build",
        flagHours: settings.flagHours,
      },
      after(4),
    );
    expect(sentence.now).toBe("stuck");
  });

  it("is said by get_issue and list_board", async () => {
    const items = [quietIssue(1, ["in-progress", "P2"]), quietIssue(2, ["in-progress", "P2"])];
    const db = await copied(items);
    await session(db, "Account A", 1, QUIET);
    await db.query("update console.github_items set updated_at = $1 where number = 2", [after(3, 30)]);
    await sweepStalls({ db, acts: null, now: after(4) });
    const context = { db, now: after(4), publicUrl: "https://console.test", comments: () => Promise.resolve(null) } as never;
    const getIssue = TOOLS.find((one) => one.name === "get_issue");
    const listBoard = TOOLS.find((one) => one.name === "list_board");
    const one = ((await getIssue?.run(context, { number: 1, comments: false })) as { result: Record<string, unknown> }).result;
    expect(one.stuck_since).toBe(after(3).toISOString());
    expect(one.stuck_last_by).toBe("Account A");
    const board = ((await listBoard?.run(context, {})) as { result: { sections: { issues: Record<string, unknown>[] }[] } }).result;
    const rows = board.sections.flatMap((section) => section.issues);
    expect(rows.find((row) => row.number === 1)?.stuck_since).toBe(after(3).toISOString());
    expect(rows.find((row) => row.number === 2)).not.toHaveProperty("stuck_since");

    // Released: both tools say when, until the issue is taken up again.
    const fake = fakeGithub(items);
    await sweepStalls({ db, acts: createActs({ db, app: fake.app, now: () => after(13) }), now: after(13) });
    const released = ((await getIssue?.run(context, { number: 1, comments: false })) as { result: Record<string, unknown> }).result;
    expect(released.released_at).toBe(after(13).toISOString());
    expect(released).not.toHaveProperty("stuck_since");
    const later = ((await listBoard?.run(context, {})) as { result: { sections: { issues: Record<string, unknown>[] }[] } }).result;
    expect(later.sections.flatMap((section) => section.issues).find((row) => row.number === 1)?.released_at).toBe(after(13).toISOString());
    // Taken up again: the copy holds it in progress, newer than the release.
    await storeItems(db, [quietIssue(1, ["in-progress", "P2"], { updated_at: "2026-12-06T00:00:00Z" })], after(14));
    expect(((await getIssue?.run(context, { number: 1, comments: false })) as { result: Record<string, unknown> }).result).not.toHaveProperty("released_at");
  });

  it("puts the Agents page's Stuck on the flag time the owner set", async () => {
    const items = [quietIssue(1, ["in-progress", "P2"]), pull(20, "Fixes #1")];
    const db = await copied(items);
    await session(db, "Account A", 1, after(0), "working", "claude/one");
    await db.query("insert into console.agent_calls (at, session_id, method, tool, outcome) select $1, id, 'tools/call', 'check_in', 'ok' from console.agent_sessions", [after(0)]);
    await held(db, 20, "claude/one", { failed: 1 });
    const group = async () => (await withWork(db, await agentsSeen(db, new Date(0)), after(4)))[0]?.summary.now;
    expect(await group()).toBe("stuck");
    await setStallHours(db, { githubId: OWNER.id, login: OWNER.login, owner: true }, { flagHours: 6, releaseHours: 12 }, after(0));
    expect(await group()).not.toBe("stuck");
  });
});

describe("when the rule arrived", () => {
  it("is recorded by the first pass and kept by every later one", async () => {
    const db = await testDatabase();
    open.push(db);
    expect((await stallSettings(db)).ruleSince).toEqual(new Date(0));
    await sweepStalls({ db, acts: null, now: after(1) });
    await sweepStalls({ db, acts: null, now: after(5) });
    expect((await stallSettings(db)).ruleSince).toEqual(after(1));
  });
});

describe("the pages", () => {
  async function signedIn(items: Stored[], account = OWNER) {
    const db = await copied(items);
    await session(db, "Account A", 1, QUIET, "working", "claude/one");
    await sweepStalls({ db, acts: null, now: after(4) });
    const github = fakeGithub(items);
    const copy = createGithubCopy({ db, app: github.app, now: () => after(4), log: () => {} });
    running = await start({ db, now: () => after(4), allowlist: [OWNER, STRANGER], copy: () => ({ webhookSecret: "secret", copy, app: github.app }) });
    const browser = running.browser();
    await browser.signIn(account);
    return { db, github, browser };
  }

  it("shows a stalled claim on its own page, not on Work, and anyone signed in releases it there with one press (#7076)", async () => {
    const { db, github, browser } = await signedIn([quietIssue(1, ["in-progress", "P2"], { title: "Quiet work" })], STRANGER);
    // Work's Needs you holds only what waits on its reader alone; a stall is a chip on All issues and a press on its own page.
    expect(await (await browser.get("/work.json")).text()).not.toContain("stall-1");
    const all = (await (await browser.get("/roadmap/issues.json")).json()) as IssuesData;
    expect(all.sections.flatMap((section) => section.rows).find((row) => row.number === 1)?.chips).toEqual([{ words: "Stuck", bad: false }, { words: "High", bad: false }]);
    const html = await (await browser.get("/issues/1")).text();
    const text = textOf(html);
    // When it goes, not how the rule works.
    expect(text).toContain("Releases itself in 8 hours");
    expect(text).not.toContain("at the release time");
    // Its press is the Now line's action, which drops under the words on a phone, beside starting another agent.
    expect(html).toMatch(/<div class="grp now"><div class="r ac" role="status">[\s\S]*?<div class="ra"><form method="post" action="\/stalls\/1\/release"/);
    expect(html).toContain('<a class="btn gh sm" href="#agents">Start another agent</a>');

    const pressed = await browser.post("/inbox/stalls/1/release", { csrf: csrfOf(html) });
    expect([pressed.status, pressed.headers.get("location")]).toEqual([303, "/issues/1?done=released&n=1"]);
    expect(labelsOf(github.issues.get(1))).toEqual(["P2"]);
    expect(github.comments.get(1)?.[0]?.body).toContain(`${STRANGER.login}, from the Frapp console`);
    expect((await stallOf(db, 1))?.releasedAt).toEqual(after(4));
    expect(await (await browser.get("/issues/1")).text()).not.toContain('action="/stalls/1/release"');
  });

  it("offers Release it under the state when the Now line leads with the open pull request, and says a refused release on the issue's page (#7076)", async () => {
    const items = [quietIssue(1, ["in-progress", "P2"], { title: "Quiet work" }), pull(20, "Fixes #1")];
    const db = await copied(items);
    await session(db, "Account A", 1, QUIET, "working", "claude/one");
    await held(db, 20, "claude/one", { failed: 1 });
    await sweepStalls({ db, acts: null, now: after(4) });
    // Not connected to GitHub, so the press is refused.
    running = await start({ db, now: () => after(4), allowlist: [OWNER, STRANGER] });
    const browser = running.browser();
    await browser.signIn(STRANGER);
    const html = await (await browser.get("/issues/1")).text();
    // One press on the page, in the State block, since the Now line speaks of the pull request.
    expect(html.match(/action="\/stalls\/1\/release"/g)).toHaveLength(1);
    expect(html).toMatch(/<div class="r ac"><span class="s wt"[^>]*><\/span><div class="bx"><div class="tt">Stuck since[\s\S]*?<div class="ra"><form method="post" action="\/stalls\/1\/release"/);
    const refused = await browser.post("/stalls/1/release", { csrf: csrfOf(html) });
    expect(refused.status).toBe(403);
    const page = await refused.text();
    expect(page).toContain("<title>#1 Quiet work");
    expect(textOf(page)).toContain("The console is not connected to GitHub, so nothing can be released from here.");
  });

  it("lets the owner set the two times on Settings, and shows them to anyone else without a form", async () => {
    const { db, browser } = await signedIn([quietIssue(1, ["in-progress", "P2"])]);
    const read = async (as: typeof browser) => (await (await as.get("/settings.json")).json()) as SettingsData;
    const mine = await read(browser);
    const stuck = mine.forms.find((form) => form.id === "stalls");
    expect([mine.owner, stuck?.title, stuck?.path, stuck?.fields.map((field) => field.name)]).toEqual([true, "Stuck", "/settings/stalls", ["flag_hours", "release_hours"]]);
    const csrf = await browser.csrf();
    const asJson = { Origin: (running as Running).origin, Accept: "application/json" };
    // Asked in JSON, as the React page asks: why it was not saved, in place.
    const refused = await browser.post("/settings/stalls", { csrf, flag_hours: "6", release_hours: "4" }, asJson);
    expect(refused.status).toBe(422);
    expect(((await refused.json()) as { problem: string }).problem).toContain("longer than the flag time");
    // Without it, a page of its own says why.
    const page = await browser.post("/settings/stalls", { csrf, flag_hours: "6", release_hours: "4" });
    expect(page.status).toBe(422);
    expect(textOf(await page.text())).toContain("longer than the flag time");
    const saved = await browser.post("/settings/stalls", { csrf, flag_hours: "2", release_hours: "24" }, asJson);
    expect([saved.status, await saved.json(), saved.headers.get("location")]).toEqual([202, { notice: "Settings saved" }, "/settings#stalls"]);
    expect(await stallSettings(db)).toMatchObject({ flagHours: 2, releaseHours: 24 });
    expect((await read(browser)).forms.find((form) => form.id === "stalls")?.fields.map((field) => field.value)).toEqual([2, 24]);
    // A form without the app lands on Settings with its line.
    const form = await browser.post("/settings/stalls", { csrf, flag_hours: "2", release_hours: "24" });
    expect([form.status, form.headers.get("location")]).toEqual([303, "/settings?done=settings_saved#stalls"]);

    const teammate = running?.browser();
    if (!teammate) throw new Error("no console");
    await teammate.signIn(STRANGER);
    const theirs = await read(teammate);
    expect([theirs.owner, theirs.forms.find((one) => one.id === "stalls")?.readOnly]).toEqual([false, "Only the owner changes these."]);
    const notOwner = await teammate.post("/settings/stalls", { csrf: await teammate.csrf(), flag_hours: "1", release_hours: "2" }, asJson);
    expect(notOwner.status).toBe(403);
    expect((await teammate.post("/settings/stalls", { csrf: await teammate.csrf(), flag_hours: "1", release_hours: "2" })).status).toBe(403);
    expect(await stallSettings(db)).toMatchObject({ flagHours: 2, releaseHours: 24 });
  });
});

/**
 * Stuck is one thing (#7173): the claims `stalledNow` holds. The Roadmap's
 * tile and chips count them and lead to Work's Needs you, which draws each
 * as a row with its fix (#7646); an account out of usage is not stuck.
 */
describe("what is stuck, counted on the Roadmap and drawn on Work (#7181, #7646)", () => {
  /** An account's limit: reported by its agent at the claim's last call unless told otherwise. */
  const limit = (db: Db, label: string, until: Date | null, { hitAt = QUIET, byAgent = true } = {}) =>
    db.query("insert into console.account_limits (github_id, label, hit_at, until, set_by_login, by_agent) values ($1, $2, $3, $4, 'octo-owner', $5)", [OWNER.id, label, hitAt, until, byAgent]);

  /** Stalled claims under an active epic, a quiet epic and no epic, and a pull request that cannot land. */
  async function seeded() {
    const items = [
      issue(100, { title: "Active epic" }),
      quietIssue(101, ["in-progress", "P2"], { title: "Under the active epic", parent: 100 }),
      issue(102, { parent: 100, labelled: ["P2"] }),
      pull(400, "Fixes #102"),
      issue(200, { title: "Quiet epic", created_at: "2026-10-01T00:00:00Z", updated_at: "2026-10-01T00:00:00Z" }),
      quietIssue(201, ["in-progress", "P2", "claimed:account-c"], { title: "Under the quiet epic", parent: 200 }),
      quietIssue(300, ["in-progress", "P2"], { title: "Under no epic" }),
      // An epic inside the active epic, with a stalled claim two levels down.
      issue(110, { title: "Inner epic", parent: 100 }),
      quietIssue(111, ["in-progress", "P2", "claimed:account-d"], { title: "Two levels down", parent: 110 }),
    ];
    const db = await copied(items);
    await session(db, "Account A", 101, QUIET, "working", "claude/one");
    await db.query("update console.agent_sessions set note = 'Fixing the last failing spec' where working_on = 101");
    await session(db, "Account B", 300, QUIET);
    await held(db, 400, "claude/other", { failed: 1 });
    await sweepStalls({ db, acts: null, now: after(4) });
    return { db, items };
  }

  async function browserOn(db: Db, items: Stored[] | null, account = STRANGER) {
    const github = items ? fakeGithub(items) : null;
    const copy = github ? createGithubCopy({ db, app: github.app, now: () => after(4), log: () => {} }) : null;
    running = await start({ db, now: () => after(4), allowlist: [OWNER, STRANGER], ...(github && copy ? { copy: () => ({ webhookSecret: "secret", copy, app: github.app }) } : {}) });
    const browser = running.browser();
    await browser.signIn(account);
    return { browser, github };
  }

  /** Another person signed in to the console `browserOn` started. */
  const signedIn = async (account: typeof OWNER) => {
    const browser = (running as Running).browser();
    await browser.signIn(account);
    return browser;
  };
  /** Work's read, as the React page reads it: everything stuck is in its Needs you (#7646). */
  const workJson = async (browser: { get(path: string): Promise<Response> }) => (await (await browser.get("/work.json")).json()) as WorkData;
  const stuckRowsOn = (data: WorkData) => (data.sections.find((section) => section.key === "needs_you")?.rows ?? []).filter((row) => row.mark?.word === "Stuck");
  const numbersOf = (data: WorkData) => stuckRowsOn(data).map((row) => row.number);
  /** A press as the Roadmap sends it: the session's token, asking for JSON. */
  const pressJson = async (browser: { post(path: string, form: Record<string, string>, headers?: Record<string, string>): Promise<Response>; csrf(): Promise<string> }, path: string) => {
    const response = await browser.post(path, { csrf: await browser.csrf() }, { Origin: running?.origin ?? "", Accept: "application/json" });
    return { status: response.status, body: (await response.json()) as RoadmapAnswer };
  };

  it("lists exactly the claims the Roadmap's tile counts, and a chip's number is its epic's rows", async () => {
    const { db, items } = await seeded();
    const map = await roadmap(db, after(4), { all: true });
    // Every stalled claim, whichever epic or none; the pull request that cannot land is its card's Fix, not Stuck.
    expect(map.tiles.stuck).toBe(4);
    expect((await stalledNow(db)).map((stall) => stall.number).sort()).toEqual([101, 111, 201, 300]);
    expect(await stuckRows(db)).toHaveLength(map.tiles.stuck);
    const active = map.active.find((epic) => epic.number === 100);
    // At any depth: the claim under the inner epic counts for the epic above it.
    expect(active?.stuck).toBe(2);
    expect(active?.next).toMatchObject({ kind: "fix", pull: 400 });
    expect(map.quiet.find((epic) => epic.number === 200)?.stuck).toBe(1);


    const { browser } = await browserOn(db, items, OWNER);
    // The tile counts from the saved rows, and it and each epic's chip lead to Work's Needs you (#7646). The Roadmap lists none.
    const all = (await (await browser.get("/roadmap.json?all=1")).json()) as RoadmapData;
    expect(all.tiles.stuck).toEqual({ value: 4, word: "Stuck", button: "See what is stuck", href: "/work#needs_you" });
    expect(all).not.toHaveProperty("stuck");
    expect(all.active.find((epic) => epic.number === 100)?.stuck).toEqual({ count: 2, words: "2 stuck", href: "/work#needs_you" });
    expect(all.quiet.find((epic) => epic.number === 200)?.stuck).toEqual({ count: 1, words: "1 stuck", href: "/work#needs_you" });

    // Work's Needs you has a row for each, the owner seeing every one: what its agent last said, and when it gives itself back.
    const work = await workJson(browser);
    expect(numbersOf(work).sort()).toEqual([101, 111, 201, 300]);
    expect(stuckRowsOn(work).find((row) => row.number === 101)?.detail).toBe("#101 · Account A · No activity for 4 hours · Branch claude/one · “Fixing the last failing spec” · Releases itself in 8 hours");
    // Someone else sees the ones that wait on them: these were all the owner's accounts'.
    const theirs = await signedIn(STRANGER);
    expect(numbersOf(await workJson(theirs))).toEqual([]);
    // The sidebar's badge is the rows Needs you draws, stuck ones included (#7646).
    const badge = async (one: typeof browser) => ((await (await one.get("/shell.json")).json()) as ShellData).work;
    const needsYou = (data: WorkData) => data.sections.find((section) => section.key === "needs_you")?.rows.length ?? 0;
    expect(await badge(browser)).toBe(needsYou(await workJson(browser)));
    expect(await badge(browser)).toBeGreaterThanOrEqual(4);
    // A claim last held by their own account waits on them: it is on their Work, and in their badge.
    await db.query("update console.stalls set last_github_id = $1 where number = 300", [STRANGER.id]);
    const later = await signedIn(STRANGER);
    expect(numbersOf(await workJson(later))).toEqual([300]);
    expect(await badge(later)).toBe(needsYou(await workJson(later)));

    // The old Stuck page's addresses, an old "Show all" for stalled claims, and the Roadmap's list, land on Work's Needs you.
    const old = async (path: string) => (await browser.get(path)).headers.get("location");
    expect(await old("/inbox/stalls")).toBe("/work#needs_you");
    expect(await old("/stalls")).toBe("/work#needs_you");
    expect(await old("/needs-you/stalls")).toBe("/work#needs_you");
    expect(await old("/inbox/stalls?epic=100")).toBe("/work?epic=100#needs_you");
    expect(await old("/?show=stalled")).toBe("/work#needs_you");
    expect(await old("/roadmap?show=stuck&epic=100")).toBe("/work#needs_you");
  });

  it("counts a pull request with a conflict or failed checks and nobody on it: the tile, its epic's chip and the list's rows are one list (#7175)", async () => {
    const { db, items } = await seeded();
    // The team's own pull requests (their author has a connection here): one closing an issue under the active epic, one closing nothing,
    // one an agent is live on, and one with changes asked for, which is a person's call.
    const teamPull = (number: number, body: string) => issue(number, { title: `Team pull ${number}`, body, pull_request: { merged_at: null }, user: { login: OWNER.login }, updated_at: QUIET.toISOString() });
    // And one that closes a stuck claim's own issue: the same piece of work, so it is the claim's fix and not a row of its own.
    const more = [teamPull(401, "Fixes #102"), teamPull(402, "No issue"), teamPull(403, "Fixes #102"), teamPull(404, "Fixes #102"), teamPull(405, "Fixes #300")];
    await storeItems(db, more, QUIET);
    await held(db, 401, "claude/red", { failed: 1 });
    await held(db, 402, "claude/loose", { failed: 1 });
    await held(db, 403, "claude/being-fixed", { failed: 1 });
    await held(db, 404, "claude/asked", { failed: 1 });
    await held(db, 405, "claude/own", { failed: 1 });
    await db.query("update console.github_pulls set review = 'changes_requested' where number = 404");
    await session(db, "Account E", 403, after(4), "working", "claude/being-fixed");

    const stuck = await stuckNow(db, after(4));
    expect(stuck.map((item) => [item.kind, item.number, item.fix])).toEqual([
      ["claim", 101, "restart"],
      ["claim", 201, "restart"],
      ["claim", 300, "fix_checks"],
      ["claim", 111, "restart"],
      ["pull", 401, "fix_checks"],
      ["pull", 402, "fix_checks"],
    ]);
    const map = await roadmap(db, after(4), { all: true });
    expect(map.tiles.stuck).toBe(stuck.length);
    // The epic's chip: its two claims and the one stuck pull request closing an issue under it.
    expect(map.active.find((epic) => epic.number === 100)?.stuck).toBe(3);

    const { browser } = await browserOn(db, [...items, ...more], OWNER);
    const data = await workJson(browser);
    // One row for each stuck thing, on Work's Needs you (#7646): the claim with its own failing pull request is that pull request's row.
    expect(numbersOf(data).sort()).toEqual([101, 111, 201, 401, 402, 405]);
    // A pull request's row: the Stuck mark, its title opening it, why, and its one fix as a press on that pull request.
    const all = data.sections.flatMap((section) => section.rows);
    const row = all.find((one) => one.key === "pull-401");
    expect(row).toMatchObject({ mark: { symbol: "bad", word: "Stuck" }, title: "Team pull 401", href: "/pulls/401", button: { kind: "fix", pull: 401, press: { job: "fix_ci" } } });
    expect(row?.word).toBe("Stuck · 1 of 30 checks failed");
    // A claim with no row: its one fix. A restart gives it back and starts a fresh plan.
    expect(all.find((one) => one.key === "stall-101")?.button).toEqual({ kind: "restart", issue: 101 });
    // A claim whose own pull request fails its checks is fixed there, on that pull request's row, and is never listed twice.
    expect(all.find((one) => one.key === "pull-405")).toMatchObject({ mark: { word: "Stuck" }, button: { kind: "fix", pull: 405 } });
    expect(all.find((one) => one.key === "stall-300")).toBeUndefined();
    // The pull requests someone is on, or that wait on a person's call, are not stuck.
    expect(numbersOf(data)).not.toContain(403);
    expect(numbersOf(data)).not.toContain(404);
    // The tools say the same fix for the same thing, whichever is asked.
    const tool = (name: string) => TOOLS.find((one) => one.name === name);
    const context = { db, now: after(4), publicUrl: "https://console.example", comments: () => Promise.resolve(null) } as unknown as Parameters<NonNullable<ReturnType<typeof tool>>["run"]>[0];
    expect(((await tool("get_issue")?.run(context, { number: 300, comments: false }))?.result as { fix?: string }).fix).toBe("fix_checks");
    expect(((await tool("get_issue")?.run(context, { number: 401, comments: false }))?.result as { merging: { state: string; fix?: string } }).merging).toMatchObject({ state: "needs_fix", fix: "fix_checks" });
    expect(((await tool("get_issue")?.run(context, { number: 404, comments: false }))?.result as { merging: { fix?: string } }).merging).not.toHaveProperty("fix");
    const board = (await tool("list_board")?.run(context, { state: "in_progress" }))?.result as { sections: { issues: { number: number; fix?: string; stuck_since?: string }[] }[] };
    expect(board.sections.flatMap((section) => section.issues).find((row) => row.number === 300)).toMatchObject({ fix: "fix_checks", stuck_since: after(3).toISOString() });
    // A claim no agent can be started on any more (parked since it was flagged) is given back, not restarted.
    await db.query(`update console.github_items set labels = labels || '[{"name": "parked", "color": ""}]'::jsonb where number = 111`);
    expect((await stuckNow(db, after(4))).find((item) => item.number === 111)?.fix).toBe("give_back");
    const rowOf = async (key: string) => (await workJson(browser)).sections.flatMap((section) => section.rows).find((one) => one.key === key);
    expect((await rowOf("stall-111"))?.button).toEqual({ kind: "give_back", issue: 111 });
    // A claim whose own pull request is open and ready is not restarted beside it: Merge stays its row's button, and it is marked Stuck there.
    await db.query("update console.github_pulls set checks_failed = 0, checks_passed = 30, failed_checks = '[]'::jsonb, mergeable_state = 'clean' where number = 405");
    expect(await rowOf("pull-405")).toMatchObject({ mark: { word: "Stuck" } });
    expect((await rowOf("pull-405"))?.button?.kind).not.toBe("restart");
  });

  it("says so when nothing is stuck", async () => {
    const { db, items } = await seeded();
    await db.query("delete from console.stalls");
    const { browser } = await browserOn(db, items, OWNER);
    const empty = (await (await browser.get("/roadmap.json")).json()) as RoadmapData;
    expect(empty.tiles.stuck.value).toBe(0);
    expect(numbersOf(await workJson(browser))).toEqual([]);
  });

  it("gives a claim back on Give back, says so in JSON, and keeps the issue page's form landing on the issue", async () => {
    const { db, items } = await seeded();
    const { browser, github } = await browserOn(db, items);
    const pressed = await pressJson(browser, "/stalls/101/release");
    expect(pressed).toEqual({ status: 200, body: { notice: "Released #101" } });
    expect(labelsOf(github?.issues.get(101))).toEqual(["P2"]);
    expect(numbersOf(await workJson(await signedIn(OWNER))).sort()).toEqual([111, 201, 300]);
    // Pressed on the issue's own page: it lands back there, whatever the form names as its way back.
    for (const back of ["https://evil.test/", "/inbox/stalls?epic=100"]) {
      await db.query("update console.stalls set released_at = null, released_by_login = null where number = 300");
      await db.query("update console.github_items set labels = $1::jsonb where number = 300", [JSON.stringify([{ name: "in-progress" }, { name: "P2" }])]);
      const other = await browser.post("/stalls/300/release", { csrf: await browser.csrf(), back });
      expect([back, other.status, other.headers.get("location")?.replace("&again=1", "")]).toEqual([back, 303, "/issues/300?done=released&n=300"]);
    }
  });

  it("says a refused Give back or Restart in JSON, and gives nothing back", async () => {
    const { db } = await seeded();
    // Not connected to GitHub, so the press is refused.
    const { browser } = await browserOn(db, null);
    expect(await pressJson(browser, "/stalls/101/release")).toEqual({ status: 403, body: { problem: "The console is not connected to GitHub, so nothing can be released from here." } });
    expect(await pressJson(browser, "/stalls/101/restart")).toEqual({ status: 403, body: { problem: "The console is not connected to GitHub, so nothing can be restarted from here." } });
    expect(numbersOf(await workJson(await signedIn(OWNER)))).toHaveLength(4);
  });

  it("restarts a stuck claim: gives it back and lines a fresh plan up on Work, refused first while the issue is blocked (#7181)", async () => {
    const { db, items } = await seeded();
    // #101 is blocked by #102, still open: a restart would be a new plan, which is refused before anything is given back.
    await db.query("update console.github_items set body = 'Blocked by #102', text_blockers = null where number = 101");
    const { browser, github } = await browserOn(db, items);
    const blocked = await pressJson(browser, "/stalls/101/restart");
    expect(blocked).toEqual({ status: 409, body: { problem: "#101 is blocked by #102, still open. It can start once it closes." } });
    expect(labelsOf(github?.issues.get(101))).toContain("in-progress");
    // Not blocked: given back, and a fresh plan joins the line in the same press.
    const restarted = await pressJson(browser, "/stalls/111/restart");
    expect(restarted.status).toBe(200);
    // Said on the Roadmap, where it was pressed (#7420), with its row on Work.
    expect(restarted.body).toEqual({ notice: "#111 added · 1st up next", href: expect.stringMatching(/^\/work#row-\d+$/) });
    expect(labelsOf(github?.issues.get(111))).not.toContain("in-progress");
    const row = Number(/#row-(\d+)$/.exec("href" in restarted.body ? restarted.body.href : "")?.[1]);
    expect((await db.query<{ kind: string; issue: number }>("select kind, issue from console.agent_queue where id = $1", [row])).rows).toEqual([{ kind: "plan", issue: 111 }]);
    // No longer stuck: a second press restarts nothing.
    expect((await pressJson(browser, "/stalls/111/restart")).status).toBe(409);
    // A press with no token is refused.
    const forged = await fetch(`${running?.origin}/stalls/201/restart`, { method: "POST", redirect: "manual", headers: { Accept: "application/json" }, body: new URLSearchParams({}) });
    expect(forged.status).toBeGreaterThanOrEqual(400);
    expect(labelsOf(github?.issues.get(201))).toContain("in-progress");
  });

  it("does not call a claim stuck while its account is out of usage, and starts the flag time when the usage comes back", async () => {
    const items = [quietIssue(1, ["in-progress", "P2"], { title: "Held by a limit" }), quietIssue(2, ["in-progress", "P2"], { title: "Quiet work" })];
    const db = await copied(items);
    await session(db, "Account A", 1, QUIET, "limit_hit", "claude/one");
    await session(db, "Account B", 2, QUIET);
    // Account A is out until 20 hours on; Tuesday 3:00 PM on the owner's clock.
    await limit(db, "Account A", after(20));
    const waits = async (now: Date) => (await stallCandidates(db, now)).find((one) => one.number === 1)?.waitsOn;
    expect(await waits(after(4))).toBe("Account A's usage, back Dec 1, 15:00");

    const fake = fakeGithub(items);
    const acts = (now: Date) => createActs({ db, app: fake.app, now: () => now });
    expect(await sweepStalls({ db, acts: acts(after(4)), now: after(4) })).toEqual({ flagged: [2], released: [] });
    expect((await stalledNow(db)).map((stall) => stall.number)).toEqual([2]);
    expect((await roadmap(db, after(4))).tiles.stuck).toBe(1);
    expect(await outOfUsageNow(db, after(4))).toEqual([{ number: 1, title: "Held by a limit", account: "Account A", until: after(20), pull: null }]);
    // Past the release time, and still held: only the other claim goes back.
    expect(await sweepStalls({ db, acts: acts(after(13)), now: after(13) })).toEqual({ flagged: [], released: [2] });
    expect(labelsOf(fake.issues.get(1))).toContain("in-progress");

    running = await start({ db, now: () => after(13), allowlist: [OWNER, STRANGER] });
    const browser = running.browser();
    await browser.signIn(OWNER);
    const data = await workJson(browser);
    expect(numbersOf(data)).toEqual([]);
    // Nothing to press: it waits under Running, and goes on when the usage is back (#7646).
    const paused = data.sections.find((section) => section.key === "running")?.rows.find((row) => row.key === "paused-1");
    expect(paused).toMatchObject({ title: "Held by a limit", href: "/issues/1", button: null, run: { mark: "paused", word: "Paused at Account A's limit", continuesAt: after(20).toISOString() } });

    // The usage is back at 20 hours: that is the claim's newest activity, so it is flagged a flag time later and released a release time later.
    expect(await waits(after(20))).toBeNull();
    expect(await outOfUsageNow(db, after(20))).toEqual([]);
    expect(await sweepStalls({ db, acts: acts(after(22, 59)), now: after(22, 59) })).toEqual({ flagged: [], released: [] });
    expect(await sweepStalls({ db, acts: acts(after(23, 1)), now: after(23, 1) })).toEqual({ flagged: [1], released: [] });
    expect((await stalledNow(db)).map((stall) => [stall.number, stall.lastActivityAt])).toEqual([[1, after(20)]]);
    expect(await sweepStalls({ db, acts: acts(after(32, 1)), now: after(32, 1) })).toEqual({ flagged: [], released: [1] });
  });

  it("drops a flag at once when its account reaches a limit, keeps it for a limit with no reset time, and keeps waiting on a person first", async () => {
    const items = [quietIssue(1, ["in-progress", "P2"]), quietIssue(2, ["in-progress", "P2"]), quietIssue(3, ["in-progress", "P2"])];
    const db = await copied(items);
    await session(db, "Account A", 1, QUIET);
    await session(db, "Account B", 2, QUIET);
    await session(db, "Account C", 3, QUIET, "blocked");
    await sweepStalls({ db, acts: null, now: after(4) });
    expect((await stalledNow(db)).map((stall) => stall.number)).toEqual([1, 2]);
    // Before the next hourly pass, their person marks Account A at its limit, with a reset time; Account B's has none.
    const marked = { hitAt: after(4, 30), byAgent: false };
    await limit(db, "Account A", after(20), marked);
    await limit(db, "Account B", null, marked);
    await limit(db, "Account C", after(20), marked);
    expect((await stalledNow(db)).map((stall) => stall.number)).toEqual([2]);
    const candidates = await stallCandidates(db, after(5));
    expect(candidates.map((one) => [one.number, one.usageUntil])).toEqual([[1, after(20)], [2, null], [3, null]]);
    // Blocked waits on a person, which is said before the usage.
    expect(candidates[2]?.waitsOn).toBe("a person: its agent is blocked");
    // A press from a page drawn before the limit releases nothing, and the page says why instead of "already released".
    const fake = fakeGithub(items);
    const copy = createGithubCopy({ db, app: fake.app, now: () => after(5), log: () => {} });
    running = await start({ db, now: () => after(5), allowlist: [OWNER, STRANGER], copy: () => ({ webhookSecret: "secret", copy, app: fake.app }) });
    const browser = running.browser();
    await browser.signIn(STRANGER);
    const pressed = await browser.post("/inbox/stalls/1/release", { csrf: await browser.csrf(), back: "/inbox/stalls" });
    expect(pressed.status).toBe(409);
    expect(textOf(await pressed.text())).toContain("#1 was not released: Account A is out of usage until Dec 1, 15:00, and its claim goes on from there.");
    expect(fake.sent).toHaveLength(0);
    expect(labelsOf(fake.issues.get(1))).toContain("in-progress");
  });

  it("holds a claim cut off mid-run whose account its own fresh meter calls out, with no limit said, while its agent was at work within the flag time (#7769)", async () => {
    const items = [quietIssue(1, ["in-progress", "P2"], { title: "Cut off" }), quietIssue(2, ["in-progress", "P2"], { title: "Abandoned" })];
    const db = await copied(items);
    // #1's agent said working and went quiet: cut off, it never checked in limit_hit. #2's was abandoned a day before.
    await session(db, "Account A", 1, QUIET);
    await session(db, "Account A", 2, after(-24));
    const reset = after(90);
    const read = (at: Date, percent = 100) =>
      db.query(
        "insert into console.account_meters (github_id, label, read_at, full_until, limits) values ($1, 'Account A', $2, $3, $4::jsonb) on conflict (github_id, label) do update set read_at = excluded.read_at, limits = excluded.limits",
        [OWNER.id, at, reset, JSON.stringify([{ kind: "weekly_all", percent, resetsAt: reset.toISOString(), model: null }])],
      );
    await read(after(2));
    expect(await outOfUsageNow(db, after(2))).toEqual([{ number: 1, title: "Cut off", account: "Account A", until: reset, pull: null }]);
    // Past the flag time, it holds only by its usage history: out since just after #1's agent's last call.
    await db.query("insert into console.account_meter_readings (github_id, label, read_at, session_percent, weekly_percent) values ($1, 'Account A', $2, 40, 90), ($1, 'Account A', $3, 40, 100)", [OWNER.id, after(-1), after(0, 5)]);
    await read(after(30));
    expect((await outOfUsageNow(db, after(30))).map((one) => one.number)).toEqual([1]);
    expect(await sweepStalls({ db, acts: null, now: after(30) })).toEqual({ flagged: [2], released: [] });
    await read(after(2));
    expect((await stallCandidates(db, after(2))).find((one) => one.number === 1)?.waitsOn).toMatch(/^Account A's usage, back /);
    // Past its stop line but not out, what runs there still works: nothing is held.
    await read(after(2), 97);
    expect(await outOfUsageNow(db, after(2))).toEqual([]);
  });

  it("holds a claim only for the limit that stopped it: not one its account reached later on other work, nor a stale mark that is cleared", async () => {
    const items = [quietIssue(1, ["in-progress", "P2"]), quietIssue(2, ["in-progress", "P2"]), quietIssue(3, ["in-progress", "P2"]), quietIssue(4, ["in-progress", "P2"])];
    const db = await copied(items);
    // #1 was abandoned at QUIET; the same account reports a limit on other work 10 hours later.
    await session(db, "Account A", 1, QUIET);
    await limit(db, "Account A", after(30), { hitAt: after(10) });
    // #2's account was marked at its limit with no reset time a day before; its agent worked on, and the mark is cleared at 11 hours.
    await session(db, "Account B", 2, QUIET);
    await limit(db, "Account B", after(11), { hitAt: after(-24), byAgent: false });
    // #3's agent stopped an hour before another session of its account reported the limit: inside the flag time, so the limit is taken as what stopped it.
    await session(db, "Account C", 3, QUIET);
    await limit(db, "Account C", after(30), { hitAt: after(1) });
    // #4's own agent said so, whenever the account's row was written.
    await session(db, "Account D", 4, QUIET, "limit_hit");
    await limit(db, "Account D", after(30), { hitAt: after(-0.1) });

    const fake = fakeGithub(items);
    const acts = createActs({ db, app: fake.app, now: () => after(12, 1) });
    expect((await stallCandidates(db, after(12, 1))).map((one) => [one.number, one.usageUntil, one.lastActivityAt])).toEqual([
      [1, null, QUIET],
      [2, null, QUIET],
      [3, after(30), QUIET],
      [4, after(30), QUIET],
    ]);
    await sweepStalls({ db, acts: null, now: after(4) });
    // Flagged, and still listed: neither limit ends the flag between passes.
    expect((await stalledNow(db)).map((stall) => stall.number)).toEqual([1, 2]);
    expect(await sweepStalls({ db, acts, now: after(12, 1) })).toEqual({ flagged: [], released: [1, 2] });
    expect((await outOfUsageNow(db, after(12, 1))).map((one) => one.number)).toEqual([3, 4]);
    // Cut to an epic's issues, as the page does for `?epic=N`.
  });
});
