import { afterEach, describe, expect, it } from "vitest";
import { MODEL_ASK } from "./tools-hub.js";

import { createCards } from "./cards.js";
import { createQueue, type Placed } from "./queue.js";
import type { Db } from "./db.js";
import { jobOf, type FixPull } from "./facts.js";
import { fixFacts, fixSymbol, fixView, fixViews, startFix } from "./fixes.js";
import { createActs } from "./github-act.js";
import { storeItems } from "./github-copy.js";
import { createStarts, NotStarted, sealKey, START_STEPS, type Fire, type Started } from "./starts.js";
import { fakeGithub, issue, type Stored } from "./testing/fake-github.js";
import { OWNER, start, STRANGER, testDatabase, textOf, type Running } from "./testing/harness.js";
import type { ToolContext } from "./tool-kit.js";
import { toolNamed } from "./tools.js";
import type { PullFacts } from "./work.js";
import type { FixAnswer, ItemData, WorkData, WorkRow } from "../web/routes.js";

/** A pull request's row on the Work page (#7420), from its read. */
const workRowOf = (body: string, number: number): WorkRow | undefined => (JSON.parse(body) as WorkData).sections.flatMap((section) => section.rows).find((row) => row.pull?.number === number);

/**
 * "Fix conflicts" and "Fix checks" on a pull request (#7052): which pull
 * requests show the button, the one start a press makes (no plan, no card),
 * a second press that starts nothing, the steps the started agent reads, and
 * the tool that makes the same start. Anthropic is never called: `fire`
 * records what it was handed.
 */

const NOON = new Date("2026-12-06T17:00:00Z");
const URL_A = "https://api.anthropic.com/v1/claude_code/routines/trig_01ABCDEFGHJKLMNOPQRSTUVW/fire";
const TOKEN_A = "sk-ant-oat01-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const KEY = sealKey("a secret only the machine holds");
const minutesAgo = (minutes: number) => new Date(NOON.getTime() - minutes * 60_000);

const open: Db[] = [];
let running: Running | undefined;
afterEach(async () => {
  await running?.stop();
  running = undefined;
  await Promise.all(open.splice(0).map((db) => db.close()));
});

const facts = (over: Partial<PullFacts> = {}): PullFacts => ({
  headRef: "claude/work",
  baseRef: "main",
  additions: 1,
  deletions: 1,
  files: 1,
  mergeable: true,
  mergeableState: "clean",
  autoMerge: false,
  checks: { total: 9, passed: 9, failed: 0, running: 0, failedNames: [] },
  review: "none",
  inQueue: false,
  readAt: NOON,
  ...over,
});
const CONFLICT: Partial<PullFacts> = { mergeable: false, mergeableState: "dirty" };
const RED: Partial<PullFacts> = { checks: { total: 9, passed: 8, failed: 1, running: 0, failedNames: ["lint"] } };
const pullOf = (over: Partial<FixPull> = {}, with_: Partial<PullFacts> = {}): FixPull => ({ number: 40, state: "open", facts: facts(with_), ...over });

/** The start a queue made at once; a start left waiting fails the test. */
function made(placed: Placed): Started {
  if (placed.state !== "started") throw new Error(`Waiting in line: ${placed.reason ?? ""}`);
  return placed.started;
}

describe("which pull requests need a fix", () => {
  it("is a conflict, failed checks, or both, conflicts first", () => {
    expect(jobOf(pullOf({}, CONFLICT))).toBe("fix_conflicts");
    expect(jobOf(pullOf({}, RED))).toBe("fix_ci");
    expect(jobOf(pullOf({}, { ...CONFLICT, ...RED }))).toBe("fix_both");
    // GitHub's word alone says it conflicts before its answer is worked out again.
    expect(jobOf(pullOf({}, { mergeable: null, mergeableState: "dirty" }))).toBe("fix_conflicts");
  });

  it("is none for a clean one, a draft, a closed or merged one, one in the queue, one never read, or red with changes asked for", () => {
    expect(jobOf(pullOf())).toBeNull();
    expect(jobOf(pullOf({}, { checks: { total: 9, passed: 3, failed: 0, running: 6, failedNames: [] } }))).toBeNull();
    expect(jobOf(pullOf({ state: "draft" }, CONFLICT))).toBeNull();
    expect(jobOf(pullOf({ state: "merged" }, CONFLICT))).toBeNull();
    expect(jobOf(pullOf({ state: "closed" }, RED))).toBeNull();
    expect(jobOf(pullOf({}, { ...CONFLICT, inQueue: true }))).toBeNull();
    expect(jobOf({ number: 40, state: "open", facts: null })).toBeNull();
    // "Only blockers are failed checks": changes asked for is a person's call.
    expect(jobOf(pullOf({}, { ...RED, review: "changes_requested" }))).toBeNull();
    expect(jobOf(pullOf({}, { ...CONFLICT, review: "changes_requested" }))).toBe("fix_conflicts");
  });

  it("shows the button only with nobody live, no parked issue and a team author, and otherwise says what is happening", () => {
    const conflicted = pullOf({}, CONFLICT);
    expect(fixView(conflicted, null, undefined)).toEqual({ kind: "fix", job: "fix_conflicts" });
    expect(fixView(conflicted, "parked", undefined)).toBeNull();
    expect(fixView(conflicted, "outside", undefined)).toBeNull();
    expect(fixView(conflicted, "outside", { fixing: null, on: "Shawn's agent" })).toBeNull();
    expect(fixView(conflicted, null, { fixing: null, on: "Shawn's agent" })).toEqual({ kind: "on", job: "fix_conflicts", words: "Shawn's agent is on it" });
    expect(fixView(conflicted, null, { fixing: { job: "fix_conflicts", account: "Frapp Devs Admin", start: 3 }, on: null })).toEqual({ kind: "fixing", job: "fix_conflicts", account: "Frapp Devs Admin" });
    // A fix that settled the conflict but turned the checks red says what the pull request needs now.
    expect(fixView(pullOf({}, RED), null, { fixing: { job: "fix_conflicts", account: "A", start: 3 }, on: null })).toEqual({ kind: "fixing", job: "fix_ci", account: "A" });
    expect(fixView(pullOf(), null, undefined)).toBeNull();
    expect(fixView(pullOf({ state: "draft" }, CONFLICT), null, undefined)).toBeNull();
  });
});

// ── With the copy ────────────────────────────────────────────────────────────

const pullItem = (number: number, body: string, over: Parameters<typeof issue>[1] = {}) =>
  issue(number, { title: `Pull ${number}`, body, pull_request: { merged_at: null }, user: { login: OWNER.login }, ...over });

async function copied(items: Stored[]) {
  const db = await testDatabase();
  open.push(db);
  await storeItems(db, items, NOON);
  await db.query("update console.github_sync set last_read_at = $1", [NOON]);
  return db;
}

/** A pull request's details in the copy: conflicting unless told. */
const held = (db: Db, number: number, branch: string, { conflicts = true, failed = 0, draft = false } = {}) =>
  db.query(
    "insert into console.github_pulls (number, head_sha, head_ref, base_ref, additions, deletions, changed_files, mergeable, mergeable_state, auto_merge, " +
      "checks_total, checks_passed, checks_failed, checks_running, failed_checks, review, in_queue, item_updated_at, read_at) " +
      "values ($1, $2, $3, 'main', 1, 1, 1, $4, $5, false, 9, $6, $7, 0, $8::jsonb, 'none', false, $9, $9)",
    [number, "a".repeat(40), branch, !conflicts, draft ? "draft" : conflicts ? "dirty" : failed ? "unstable" : "clean", 9 - failed, failed, JSON.stringify(failed ? ["lint"] : []), NOON],
  );

async function connection(db: Db, account: { id: number; login: string }, label: string): Promise<number> {
  const { rows } = await db.query<{ id: string | number }>(
    "insert into console.agent_connections (github_id, github_login, label, client_id, client_name, last_used_at) values ($1, $2, $3, 'frapp-console', 'Claude', $4) returning id",
    [account.id, account.login, label, NOON],
  );
  return Number(rows[0]?.id);
}

async function session(db: Db, connectionId: number, id: string, workingOn: number | null, { at = NOON, seen = undefined as Date | undefined, branch = null as string | null, state = "working" } = {}) {
  await db.query(
    "insert into console.agent_sessions (id, connection_id, client_name, started_at, last_seen_at, working_on, state, checked_in_at, branch) values ($1, $2, 'claude', $3, $4, $5, $6, $4, $7)",
    [id, connectionId, at, seen ?? at, workingOn, state, branch],
  );
}

/** A fix start already in the log. */
const chore = (db: Db, issue: number, at: Date, { outcome = "started", reason = null as string | null, account = "Account A" } = {}) =>
  db.query(
    "insert into console.agent_starts (account_github_id, account_login, account_label, kind, issue, job, may_queue, by_github_id, by_login, outcome, reason, created_at) values ($1, $2, $3, 'chore', $4, 'fix_conflicts', true, $1, $2, $5, $6, $7)",
    [OWNER.id, OWNER.login, account, issue, outcome, reason, at],
  );

function fakeFire() {
  const fired: { url: string; token: string; text: string }[] = [];
  const fire: Fire = (url, token, text) => {
    fired.push({ url, token, text });
    return Promise.resolve({ ok: true, sessionId: "session_01", sessionUrl: "https://claude.ai/code/session_01" });
  };
  return { fire, fired };
}

/** An account that can be started, whose task runs the current prompt (or an older one with `version` null). */
async function ready(db: Db, starts: ReturnType<typeof createStarts>, label: string, version: number | null = 1) {
  await starts.setAddress({ githubId: OWNER.id, login: OWNER.login }, label, URL_A, TOKEN_A);
  await db.query("update console.agent_start_addresses set prompt_seen_at = $1, prompt_version = $2 where label = $3", [NOON, version, label]);
}

const key = (number: number, closes: number[] = [], author: string = OWNER.login) => ({ number, closes, headRef: `claude/${number}`, author });

describe("who is on a pull request", () => {
  it("reads parked issues, outside authors, live sessions on the pull request, an issue it closes or its branch, and a fix under way", async () => {
    const db = await copied([issue(1, { labelled: ["parked"] }), issue(2), pullItem(40, "Fixes #1"), pullItem(41, "Fixes #2"), pullItem(42, "Part of #2"), pullItem(43, ""), pullItem(44, ""), pullItem(45, "")]);
    for (const number of [40, 41, 42, 43, 44, 45]) await held(db, number, `claude/${number}`);
    const a = await connection(db, OWNER, "Account A");
    // On the issue #41 closes; on #43's branch; a quiet one on #44 is not live.
    await session(db, a, "a".repeat(43), 2);
    await session(db, a, "b".repeat(43), 7, { branch: "claude/43" });
    await session(db, a, "c".repeat(43), 44, { at: minutesAgo(11) });
    // A fix on #42 still on its way.
    await chore(db, 42, minutesAgo(2));
    const keys = [key(40, [1]), key(41, [2]), key(42, [2]), key(43), key(44), key(45, [], "outsider")];
    const { held: holds, live } = await fixFacts(db, keys, NOON);
    expect(Object.fromEntries(holds)).toEqual({ 40: "parked", 45: "outside" });
    expect(live.get(41)).toEqual({ fixing: null, on: "Account A's agent" });
    // #42 closes #2 too, where an agent is live, but the fix under way is what its row says.
    expect(live.get(42)?.fixing).toMatchObject({ job: "fix_conflicts", account: "Account A" });
    expect(live.get(43)).toEqual({ fixing: null, on: "Account A's agent" });
    expect(live.has(44)).toBe(false);
    expect(live.has(40)).toBe(false);
    // The asking session is not its own conflict.
    expect((await fixFacts(db, [key(43)], NOON, "b".repeat(43))).live.has(43)).toBe(false);

    const views = await fixViews(db, keys.map((one) => ({ ...one, state: "open" as const, facts: facts(CONFLICT) })), NOON);
    expect(Object.fromEntries(views)).toEqual({
      41: { kind: "on", job: "fix_conflicts", words: "Account A's agent is on it" },
      42: { kind: "fixing", job: "fix_conflicts", account: "Account A" },
      43: { kind: "on", job: "fix_conflicts", words: "Account A's agent is on it" },
      44: { kind: "fix", job: "fix_conflicts" },
    });

    // A fix whose push cleared the conflict keeps its chip while its start is open, saying Pushed, with no button to come back (#7182).
    const pushed = { state: "pushed" as const, words: "Pushed at 12:58", symbol: "ok" as const, href: "/agents/x", open: true };
    const clean = await fixViews(db, [{ ...key(44), state: "open" as const, facts: facts({}) }], NOON, new Map([[44, pushed]]));
    expect(clean.get(44)).toEqual({ kind: "pressed", job: null, press: pushed, again: false });
    // Once it has ended, a pull request that needs nothing draws nothing.
    expect((await fixViews(db, [{ ...key(44), state: "open" as const, facts: facts({}) }], NOON, new Map([[44, { ...pushed, open: false }]]))).has(44)).toBe(false);
  });

  it("draws Fix, never a green Pushed, once the pull request is read conflicting after the push (#7420, Paul 12-08)", async () => {
    const db = await copied([pullItem(44, "")]);
    await held(db, 44, "claude/44");
    await connection(db, OWNER, "Account A");
    // The fix pushed at T; main moved, and the copy read the pull request conflicting again after T.
    const pushedAt = minutesAgo(30);
    const pushed = { state: "pushed" as const, words: "Pushed at 16:33", symbol: "ok" as const, href: "/agents/x", open: false, pushedAt };
    const conflicting = { ...key(44), state: "open" as const, facts: { ...facts(CONFLICT), readAt: minutesAgo(5) } };
    const views = await fixViews(db, [conflicting], NOON, new Map([[44, pushed]]));
    expect(views.get(44)).toEqual({ kind: "fix", job: "fix_conflicts" });
    expect(fixSymbol(views.get(44) ?? null)).toBeNull();
    // Even while its start still holds a slot, a push the pull request has moved past is history.
    expect((await fixViews(db, [conflicting], NOON, new Map([[44, { ...pushed, open: true }]]))).get(44)).toEqual({ kind: "fix", job: "fix_conflicts" });
    // Read before the push, the conflict is the one the push was for: the chip still says Pushed, with the button back beside it.
    const before = { ...conflicting, facts: { ...facts(CONFLICT), readAt: minutesAgo(40) } };
    expect((await fixViews(db, [before], NOON, new Map([[44, pushed]]))).get(44)).toEqual({ kind: "pressed", job: "fix_conflicts", press: pushed, again: true });
    // A press that has ended never draws its own mark: the row's mark is the pull request's state now.
    expect(fixSymbol({ kind: "pressed", job: "fix_conflicts", press: pushed, again: true })).toBeNull();
    expect(fixSymbol({ kind: "pressed", job: null, press: { ...pushed, open: true }, again: false })).toBe("ok");
  });

  it("keeps a fix under way past ten minutes while its own session is live on the pull request, and counts one Anthropic never answered but not one it refused", async () => {
    const db = await copied([pullItem(40, ""), pullItem(41, ""), pullItem(42, "")]);
    const a = await connection(db, OWNER, "Account A");
    await chore(db, 40, minutesAgo(30));
    await session(db, a, "a".repeat(43), 40, { at: minutesAgo(29), seen: minutesAgo(1) });
    await chore(db, 41, minutesAgo(3), { outcome: "failed", reason: "http_401" });
    await chore(db, 42, minutesAgo(3), { outcome: "failed", reason: "no_answer" });
    const { live } = await fixFacts(db, [key(40), key(41), key(42)], NOON);
    expect(live.get(40)?.fixing).toMatchObject({ job: "fix_conflicts" });
    expect(live.has(41)).toBe(false);
    expect(live.get(42)?.fixing).toMatchObject({ job: "fix_conflicts" });
  });
});

describe("a press", () => {
  it("records one start of the chore kind, with no plan and no card, in the account that built it, and a second press starts nothing", async () => {
    const db = await copied([issue(2), pullItem(40, "Fixes #2")]);
    await held(db, 40, "claude/40", { failed: 1 });
    const { fire, fired } = fakeFire();
    const starts = createStarts({ db, fire, key: () => KEY, now: () => NOON });
    await connection(db, OWNER, "Account A");
    const b = await connection(db, OWNER, "Account B");
    await ready(db, starts, "Account A");
    await ready(db, starts, "Account B");
    // Account B's agent worked on its branch an hour ago (no longer live), so the fix goes back there.
    await session(db, b, "b".repeat(43), 2, { at: minutesAgo(60), branch: "claude/40", state: "waiting_for_review" });

    const { placed, job, mayQueue } = await startFix(db, createQueue({ db, starts, now: () => NOON }), 40, { githubId: OWNER.id, login: OWNER.login }, NOON);
    const started = made(placed);
    expect(job).toBe("fix_both");
    expect(mayQueue).toBe(true);
    expect(started).toMatchObject({ kind: "chore", issue: 40, account: "Account B" });
    expect(JSON.parse(fired[0]?.text ?? "{}")).toMatchObject({ kind: "chore", issue: 40, plan: null, start: started.id });
    const { rows } = await db.query<{ kind: string; job: string; may_queue: boolean }>("select kind, job, may_queue from console.agent_starts");
    expect(rows).toEqual([{ kind: "chore", job: "fix_both", may_queue: true }]);
    // No plan and no card was made or touched.
    expect((await db.query("select 1 from console.agent_plans")).rows).toHaveLength(0);
    expect((await db.query("select 1 from console.agent_cards")).rows).toHaveLength(0);

    // A second press, from the page or the tool, starts nothing: it is handed the fix under way (#7182).
    const again = await startFix(db, createQueue({ db, starts, now: () => NOON }), 40, { githubId: OWNER.id, login: OWNER.login }, NOON);
    expect(again.placed).toMatchObject({ state: "started", already: true, started: { id: started.id } });
    expect(fired).toHaveLength(1);
  });

  it("goes to the account that built an issue it closes, and passes over a preferred account whose task runs an older prompt", async () => {
    const db = await copied([issue(2), issue(3), pullItem(40, "Fixes #2"), pullItem(41, "Fixes #3")]);
    await held(db, 40, "claude/40");
    await held(db, 41, "claude/41");
    const starts = createStarts({ db, fire: fakeFire().fire, key: () => KEY, now: () => NOON });
    await connection(db, OWNER, "Account A");
    await connection(db, OWNER, "Account B");
    await ready(db, starts, "Account A");
    await ready(db, starts, "Account B");
    const built = (issueNumber: number) =>
      db.query(
        // Taken by its session, as a build that ran is (#7087): an untaken one would make B an account not picking up starts.
        "insert into console.agent_starts (account_github_id, account_login, account_label, kind, issue, by_github_id, by_login, outcome, created_at, taken_at) values ($1, $2, 'Account B', 'build', $3, $1, $2, 'started', $4, $4)",
        [OWNER.id, OWNER.login, issueNumber, minutesAgo(120)],
      );
    // B built #2's work, with no session on the branch: the fix goes to B.
    await built(2);
    expect((await startFix(db, createQueue({ db, starts, now: () => NOON }), 40, { githubId: OWNER.id, login: OWNER.login }, NOON)).placed).toMatchObject({ state: "started", started: { account: "Account B" } });
    // B built #3's work too, but its task now runs an older prompt: passed over, not refused.
    await built(3);
    await db.query("update console.agent_start_addresses set prompt_version = null where label = 'Account B'");
    expect((await startFix(db, createQueue({ db, starts, now: () => NOON }), 41, { githubId: OWNER.id, login: OWNER.login }, NOON)).placed).toMatchObject({ state: "started", started: { account: "Account A" } });
  });

  it("is refused for a draft, a clean pull request, an outsider's, one closing a parked issue, one an agent is live on, and an issue", async () => {
    const db = await copied([
      issue(1, { labelled: ["parked"] }),
      issue(2),
      pullItem(40, "", { draft: true }),
      pullItem(41, ""),
      pullItem(42, "Fixes #1"),
      pullItem(43, "Fixes #2"),
      pullItem(44, "Asked by: octo-owner", { user: { login: "outsider" } }),
    ]);
    await held(db, 40, "claude/40", { draft: true });
    await held(db, 41, "claude/41", { conflicts: false });
    await held(db, 42, "claude/42");
    await held(db, 43, "claude/43");
    await held(db, 44, "main", { conflicts: false, failed: 1 });
    const starts = createStarts({ db, fire: fakeFire().fire, key: () => KEY, now: () => NOON });
    const a = await connection(db, OWNER, "Account A");
    await ready(db, starts, "Account A");
    await session(db, a, "a".repeat(43), 2);
    const said = (number: number) =>
      startFix(db, createQueue({ db, starts, now: () => NOON }), number, { githubId: OWNER.id, login: OWNER.login }, NOON).then(
        () => "started",
        (error: unknown) => (error instanceof NotStarted ? error.message : String(error)),
      );
    expect(await said(40)).toBe("#40 is a draft.");
    expect(await said(41)).toBe("#41 neither conflicts with its base nor has failed checks (with no changes asked for).");
    expect(await said(42)).toBe("#42 closes a parked issue, which stays with its owner.");
    expect(await said(43)).toBe("Account A's agent is on it: #43 is left to it.");
    expect(await said(44)).toBe("#44 was opened by outsider, who has no Claude connection here. An agent does not run an outside pull request's code.");
    expect(await said(2)).toBe("#2 is not a pull request the console holds.");
    expect((await db.query("select 1 from console.agent_starts")).rows).toHaveLength(0);
  });

  it("may queue only a pull request the presser opened, whatever its body says it was asked for", async () => {
    const db = await copied([issue(2), pullItem(40, "Asked by: octo-owner\n\nFixes #2", { user: { login: "teammate" } }), pullItem(41, "")]);
    await held(db, 40, "claude/40");
    await held(db, 41, "claude/41");
    const starts = createStarts({ db, fire: fakeFire().fire, key: () => KEY, now: () => NOON });
    await connection(db, OWNER, "Account A");
    await connection(db, { id: 77, login: "teammate" }, "Teammate");
    await ready(db, starts, "Account A");
    expect((await startFix(db, createQueue({ db, starts, now: () => NOON }), 40, { githubId: OWNER.id, login: OWNER.login }, NOON)).mayQueue).toBe(false);
    expect((await startFix(db, createQueue({ db, starts, now: () => NOON }), 41, { githubId: OWNER.id, login: OWNER.login }, NOON)).mayQueue).toBe(true);
  });
});

describe("the tools", () => {
  async function desk() {
    const items = [issue(2), pullItem(40, "Fixes #2")];
    const db = await copied(items);
    await held(db, 40, "claude/40");
    const { fire, fired } = fakeFire();
    const starts = createStarts({ db, fire, key: () => KEY, now: () => NOON });
    const connectionId = await connection(db, OWNER, "Account A");
    await ready(db, starts, "Account A");
    const acts = createActs({ db, app: fakeGithub(items).app, now: () => NOON });
    const queue = createQueue({ db, starts, now: () => NOON });
    const context = (sessionId: string, workingOn: number | null = null): ToolContext => ({
      db,
      caller: { githubId: OWNER.id, login: OWNER.login, connectionId, label: "Account A" },
      asker: { githubId: OWNER.id, login: OWNER.login, name: "Paul", agent: "Account A" },
      session: { id: sessionId, clientName: "claude", clientVersion: null, protocol: null, workingOn, branch: null, sessionLink: null, state: null },
      people: [],
      now: NOON,
      publicUrl: "https://console.example",
      acts,
      writing: () => Promise.resolve({ can: true, why: "" }),
      comments: () => Promise.resolve(null),
      commented: () => {},
      starts,
      queue,
      cards: createCards({ db, queue, now: () => NOON }),
    });
    const run = async (name: string, sessionId: string, args: Record<string, unknown>, workingOn: number | null = null) =>
      (await toolNamed(name)?.run(context(sessionId, workingOn), args))?.result as Record<string, unknown>;
    return { db, fired, run, connectionId };
  }

  it("fix_conflicts makes the same start as a press, not refused for the caller's own session, and get_start hands its agent the pull request, job and may_queue", async () => {
    const { db, fired, run, connectionId } = await desk();
    // The calling agent is checked in on the issue the pull request closes: it is not its own conflict.
    await session(db, connectionId, "h".repeat(43), 2);
    const answer = await run("fix_conflicts", "h".repeat(43), { pull: 40 }, 2);
    expect(answer).toMatchObject({ pull: 40, job: "fix_conflicts", doing: "Fix conflicts", may_queue: true, account: "Account A" });
    expect(fired).toHaveLength(1);
    const { rows } = await db.query<{ kind: string; issue: number; by_connection_id: string | number; by_session: string }>("select kind, issue, by_connection_id, by_session from console.agent_starts");
    expect(rows.map((row) => ({ ...row, by_connection_id: Number(row.by_connection_id) }))).toEqual([{ kind: "chore", issue: 40, by_connection_id: connectionId, by_session: "h".repeat(43) }]);

    const steps = await run("get_start", "session_01", { start: answer.start, prompt_version: 1 });
    expect(steps).toEqual({ start: answer.start, kind: "chore", steps: START_STEPS.chore, issue: 40, channel: null, message: null, model: MODEL_ASK, pull: 40, job: "fix_conflicts", may_queue: true });
    // get_start records the session that took the fix: it is what frees the fix's slot in the start queue when it stops (#7196).
    expect((await db.query<{ bound_session: string | null }>("select bound_session from console.agent_starts where id = $1", [answer.start])).rows).toEqual([{ bound_session: "session_01" }]);
  });
});

describe("the steps a fix agent reads", () => {
  it("say merge main, settle, test, triage CI before patching, push, queue only if allowed, stop; and stop and ask on a design conflict", () => {
    const steps = START_STEPS.chore;
    expect(steps).toContain("that press is the yes. There is no plan");
    expect(steps).toContain("`npm run merge:main`");
    expect(steps).toContain("next free number on main");
    expect(steps).toContain("run the type check, lint and tests");
    expect(steps).toContain("rerun-failed-jobs");
    expect(steps).toContain("patch nothing");
    expect(steps).toContain("product or design decision, push nothing: comment the question on the pull request");
    expect(steps).toContain('if "may_queue" is true, add it to the merge queue');
    expect(steps).toContain("never queue a pull request when may_queue is false");
    expect(steps.indexOf("merge:main")).toBeLessThan(steps.indexOf("Push to the head branch"));
  });
});

describe("the button on the pages", () => {
  async function app(items: Stored[]) {
    const db = await copied(items);
    const fake = fakeFire();
    running = await start({ db, now: () => NOON, allowlist: [OWNER, STRANGER], fire: fake.fire, startKey: () => KEY });
    const browser = running.browser();
    await browser.signIn(OWNER);
    const csrf = await browser.csrf();
    const read = async (path: string) => {
      const response = await browser.get(path);
      const html = await response.text();
      return { status: response.status, html, text: textOf(html) };
    };
    const item = async (path: string) => (await (await browser.get(`${path}.json`)).json()) as ItemData;
    return { db, browser, csrf, read, item, origin: running.origin, ...fake };
  }

  it("shows on a conflicting or red pull request's row, its page and its issue's strip, starts one fix per press, and then shows the press's chip on all three", async () => {
    const { db, browser, csrf, read, item, origin, fired } = await app([issue(2), pullItem(40, "Fixes #2"), pullItem(41, ""), pullItem(42, "", { draft: true }), pullItem(43, "", { user: { login: "outsider" } })]);
    await held(db, 40, "claude/40");
    await held(db, 41, "claude/41", { conflicts: false, failed: 1 });
    await held(db, 42, "claude/42", { draft: true });
    await held(db, 43, "claude/43");
    const starts = createStarts({ db, fire: fakeFire().fire, key: () => KEY, now: () => NOON });
    await connection(db, OWNER, "Account A");
    await ready(db, starts, "Account A");

    // The Work page is React's (#7182, #7420): its read says which rows end with which button.
    const fixOf = async (number: number) => workRowOf((await read("/work.json")).html, number)?.button ?? null;
    expect(await fixOf(40)).toEqual({ kind: "fix", pull: 40, press: { label: "Fix conflicts", job: "fix_conflicts" } });
    expect(await fixOf(41)).toEqual({ kind: "fix", pull: 41, press: { label: "Fix checks", job: "fix_ci" } });
    expect(await fixOf(42)).toBeNull();
    expect(await fixOf(43)).toBeNull();
    // A refused press from the React page is told why, in JSON, not handed the issue page.
    const refused = await browser.post("/pulls/42/fix", { csrf }, { Origin: origin, Accept: "application/json" });
    expect([refused.status, await refused.json()]).toEqual([409, { problem: "#42 is a draft." }]);
    // A pull request's page and its issue's strip are React's too (#7400): their reads put the button on the conflict's row and the pull request's row.
    const FIX_40 = { kind: "fix", fix: { pull: 40, label: "Fix conflicts", job: "fix_conflicts" } };
    const baseOf = async () => (await item("/pulls/40")).merge?.rows.find((row) => row.key === "base");
    const stripOf = async () => (await item("/issues/2")).pulls?.rows.find((row) => row.key === "pull-40");
    expect((await baseOf())?.presses).toEqual([FIX_40]);
    expect((await stripOf())?.presses).toEqual([FIX_40]);

    // A press from the React page asks for JSON and is answered with the chip that takes the button's place.
    const answer = await browser.post("/pulls/40/fix", { csrf, back: "/pulls" }, { Origin: origin, Accept: "application/json" });
    expect(answer.status).toBe(201);
    expect(answer.headers.get("location")).toMatch(/^\/work#row-\d+$/);
    const said = (await answer.json()) as FixAnswer;
    expect(said).toMatchObject({ already: false, press: { words: "Starting in Account A", symbol: "run", open: true } });
    expect("press" in said && said.press?.href).toMatch(/^\/work#row-\d+$/);
    expect(fired).toHaveLength(1);
    // The next read says the same: the row ends with the chip, not the button, and its mark is still the pull request's own (#7420).
    const row = workRowOf((await read("/work.json")).html, 40);
    expect(row).toMatchObject({ symbol: "pr_bad", chip: { words: "Starting in Account A", open: true }, button: null });
    expect(row?.track.find((stop) => stop.name === "Checks")?.state).toBe("now");
    // The same on its own page and on its issue's strip.
    const CHIP = { kind: "chip", chip: expect.objectContaining({ words: "Starting in Account A", symbol: "run", open: true }), again: null };
    expect(await baseOf()).toMatchObject({ mark: { symbol: "run", word: "Starting in Account A" }, title: "Into main", detail: "Conflicts with main", presses: [CHIP] });
    const strip = await stripOf();
    expect(strip).toMatchObject({ mark: { symbol: "run" }, title: expect.stringMatching(/^#40 · open · /), href: "https://github.com/frapplive/Frapp/pull/40", presses: [CHIP] });

    // A second press starts nothing: it is handed the same chip, `already`.
    const second = await browser.post("/pulls/40/fix", { csrf, back: "/pulls" }, { Origin: origin, Accept: "application/json" });
    expect(second.status).toBe(201);
    expect(await second.json()).toMatchObject({ already: true, press: { words: "Starting in Account A" } });
    // A server page's form still redirects, to the page it was pressed on, which says the fix was already started.
    const form = await browser.post("/pulls/40/fix", { csrf, back: "/pulls/40" });
    expect(form.status).toBe(303);
    expect(form.headers.get("location")).toMatch(/^\/pulls\/40\?done=fix_started&start=\d+&again=1$/);
    // The page draws its notice from the redirect's codes, which the console words (notice.json).
    const notice = (await (await browser.get(`/notice.json${new URL(form.headers.get("location") ?? "/", origin).search}`)).json()) as { notice: { words: string } | null };
    expect(notice.notice?.words).toContain("Already fixing conflicts on #40 in Account A");
    expect(fired).toHaveLength(1);
  });

  it("reads In line while no account is free, the same chip on a second press, then Starting, Not picked up, and back in line once the queue puts it back", async () => {
    let at = NOON;
    const db = await copied([pullItem(40, "")]);
    await held(db, 40, "claude/40");
    const fake = fakeFire();
    running = await start({ db, now: () => at, allowlist: [OWNER, STRANGER], fire: fake.fire, startKey: () => KEY });
    const origin = running.origin;
    const browser = running.browser();
    await browser.signIn(OWNER);
    const csrf = await browser.csrf();
    const starts = createStarts({ db, fire: fake.fire, key: () => KEY, now: () => at });
    await connection(db, OWNER, "Account A");
    await ready(db, starts, "Account A");
    // The pass the console runs every minute, on the same database.
    const queue = createQueue({ db, starts, now: () => at });
    const limit = (until: Date) =>
      db.query("insert into console.account_limits (github_id, label, hit_at, until, set_by_login) values ($1, 'Account A', $2, $3, 'octo') on conflict (github_id, label) do update set until = excluded.until", [OWNER.id, at, until]);
    const press = async () => (await (await browser.post("/pulls/40/fix", { csrf }, { Origin: origin, Accept: "application/json" })).json()) as FixAnswer;
    const chip = async () => workRowOf(await (await browser.get("/work.json")).text(), 40)?.chip ?? null;

    // Every account is out of usage: the press waits in line, and says why.
    await limit(new Date(NOON.getTime() + 6 * 3_600_000));
    const first = await press();
    expect(first).toMatchObject({ already: false, press: { symbol: "wt", open: true } });
    expect("press" in first && first.press?.words).toMatch(/^In line: Waiting for an account with room\. · Every Claude account that can be started is at its usage limit/);
    expect((await chip())?.words).toBe("press" in first ? first.press?.words : "");
    // A second press is handed the same row: no second row, and no agent.
    expect(await press()).toMatchObject({ already: true, press: { words: "press" in first ? first.press?.words : "" } });
    expect((await db.query("select 1 from console.agent_queue where issue = 40")).rows).toHaveLength(1);
    expect(fake.fired).toHaveLength(0);

    // The limit lifts and the pass starts it.
    await db.query("delete from console.account_limits");
    await queue.runOnce();
    expect(fake.fired).toHaveLength(1);
    expect(await chip()).toMatchObject({ words: "Starting in Account A", symbol: "run" });

    // The account runs out of usage before any session of it reaches the console: Not picked up, and it says what comes next.
    await limit(new Date(NOON.getTime() + 6 * 3_600_000));
    at = new Date(NOON.getTime() + 11 * 60_000);
    expect(await chip()).toMatchObject({ symbol: "bad", words: expect.stringMatching(/^Not picked up\. .*It goes back in line\.$/) });
    // The pass puts it back by itself, at the top: nobody presses again.
    await queue.runOnce();
    expect(await chip()).toMatchObject({ symbol: "wt", words: expect.stringMatching(/^Not picked up in Account A, back in line, number 1\./) });
    expect(fake.fired).toHaveLength(1);
  });

  it("answers the Roadmap's Stuck list in JSON: where the fix landed, or why not (#7181)", async () => {
    const { db, browser, csrf, fired } = await app([issue(2), pullItem(41, "Fixes #2"), pullItem(43, "", { user: { login: "outsider" } })]);
    await held(db, 41, "claude/41", { conflicts: false, failed: 1 });
    await held(db, 43, "claude/43");
    const starts = createStarts({ db, fire: fakeFire().fire, key: () => KEY, now: () => NOON });
    await connection(db, OWNER, "Account A");
    await ready(db, starts, "Account A");
    const asJson = async (path: string) => {
      const response = await browser.post(path, { csrf, once: `once-${path}-${fired.length}` }, { Origin: running?.origin ?? "", Accept: "application/json" });
      return { status: response.status, body: (await response.json()) as { href?: string; already?: boolean; problem?: string } };
    };
    const started = await asJson("/pulls/41/fix");
    expect(started).toMatchObject({ status: 201, body: { href: expect.stringMatching(/^\/work#row-\d+$/), already: false } });
    expect(fired).toHaveLength(1);
    // A second press is handed the fix already under way (#7182): the same row, and nothing else started.
    const again = await asJson("/pulls/41/fix");
    expect(again).toMatchObject({ status: 201, body: { href: started.body.href, already: true } });
    const outside = await asJson("/pulls/43/fix");
    expect([outside.status, outside.body.problem]).toEqual([409, expect.stringContaining("outsider")]);
    expect(fired).toHaveLength(1);
  });
});
