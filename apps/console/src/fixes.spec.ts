import { afterEach, describe, expect, it } from "vitest";

import type { Db } from "./db.js";
import { fixFacts, fixView, fixViews, jobOf, startFix, type FixPull } from "./fixes.js";
import { storeItems } from "./github-copy.js";
import { createStarts, NotStarted, sealKey, START_STEPS, type Fire } from "./starts.js";
import { issue, type Stored } from "./testing/fake-github.js";
import { OWNER, start, STRANGER, testDatabase, textOf, type Running } from "./testing/harness.js";
import type { PullFacts } from "./work.js";

/**
 * "Fix conflicts" and "Fix CI" on a pull request (#7052): which pull
 * requests show the button, the one start a press makes (no plan, no card),
 * a second press that starts nothing, and the steps the started agent reads.
 * Anthropic is never called: `fire` records what it was handed.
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
const CONFLICT = { mergeable: false, mergeableState: "dirty" } as const;
const RED: Partial<PullFacts> = { checks: { total: 9, passed: 8, failed: 1, running: 0, failedNames: ["lint"] } };
const pullOf = (over: Partial<FixPull> = {}, with_: Partial<PullFacts> = {}): FixPull => ({ number: 40, state: "open", facts: facts(with_), ...over });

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

  it("shows the button only with nobody live and no parked issue, and otherwise says what is happening", () => {
    const conflicted = pullOf({}, CONFLICT);
    expect(fixView(conflicted, false, undefined)).toEqual({ kind: "fix", job: "fix_conflicts" });
    expect(fixView(conflicted, true, undefined)).toBeNull();
    expect(fixView(conflicted, false, { fixing: null, on: "Shawn's agent" })).toEqual({ kind: "on", job: "fix_conflicts", words: "Shawn's agent is on it" });
    expect(fixView(conflicted, false, { fixing: { job: "fix_conflicts", account: "Frapp Devs Admin", start: 3 }, on: null })).toEqual({ kind: "fixing", job: "fix_conflicts", account: "Frapp Devs Admin" });
    expect(fixView(pullOf(), false, undefined)).toBeNull();
    expect(fixView(pullOf({ state: "draft" }, CONFLICT), false, undefined)).toBeNull();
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

/** A pull request's details in the copy: conflicting and red unless told. */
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

async function session(db: Db, connectionId: number, id: string, workingOn: number | null, { at = NOON, branch = null as string | null, state = "working" } = {}) {
  await db.query(
    "insert into console.agent_sessions (id, connection_id, client_name, started_at, last_seen_at, working_on, state, checked_in_at, branch) values ($1, $2, 'claude', $3, $3, $4, $5, $3, $6)",
    [id, connectionId, at, workingOn, state, branch],
  );
}

function fakeFire() {
  const fired: { url: string; token: string; text: string }[] = [];
  const fire: Fire = (url, token, text) => {
    fired.push({ url, token, text });
    return Promise.resolve({ ok: true, sessionId: "session_01", sessionUrl: "https://claude.ai/code/session_01" });
  };
  return { fire, fired };
}

/** An account that can be started, whose task has shown it reads get_start. */
async function ready(db: Db, starts: ReturnType<typeof createStarts>, label: string, who = OWNER) {
  await starts.setAddress({ githubId: who.id, login: who.login }, label, URL_A, TOKEN_A);
  await db.query("update console.agent_start_addresses set prompt_seen_at = $1, prompt_version = 1 where label = $2", [NOON, label]);
}

describe("who is on a pull request", () => {
  it("reads parked issues, live sessions on the pull request, an issue it closes or its branch, and a fix under way", async () => {
    const db = await copied([
      issue(1, { labelled: ["parked"] }),
      issue(2),
      pullItem(40, "Fixes #1"),
      pullItem(41, "Fixes #2"),
      pullItem(42, "Part of #2"),
      pullItem(43, ""),
      pullItem(44, ""),
    ]);
    for (const number of [40, 41, 42, 43, 44]) await held(db, number, `claude/${number}`);
    const a = await connection(db, OWNER, "Account A");
    // On the issue #41 closes; on #43's branch; a quiet one on #44 is not live.
    await session(db, a, "a".repeat(43), 2);
    await session(db, a, "b".repeat(43), 7, { branch: "claude/43" });
    await session(db, a, "c".repeat(43), 44, { at: minutesAgo(11) });
    // A fix on #42 still on its way.
    await db.query(
      "insert into console.agent_starts (account_github_id, account_login, account_label, kind, issue, job, may_queue, by_github_id, by_login, outcome, created_at) values ($1, $2, 'Account A', 'chore', 42, 'fix_conflicts', true, $1, $2, 'started', $3)",
      [OWNER.id, OWNER.login, minutesAgo(2)],
    );
    const keys = [40, 41, 42, 43, 44].map((number) => ({ number, closes: number === 40 ? [1] : number === 41 || number === 42 ? [2] : [], headRef: `claude/${number}` }));
    const { parked, live } = await fixFacts(db, keys, NOON);
    expect([...parked]).toEqual([40]);
    expect(live.get(41)).toEqual({ fixing: null, on: "Account A's agent" });
    // #42 closes #2 too, where an agent is live, but the fix under way is what its row says.
    expect(live.get(42)?.fixing).toMatchObject({ job: "fix_conflicts", account: "Account A" });
    expect(live.get(43)).toEqual({ fixing: null, on: "Account A's agent" });
    expect(live.has(44)).toBe(false);
    expect(live.has(40)).toBe(false);

    const views = await fixViews(
      db,
      keys.map((key) => ({ ...key, state: "open" as const, facts: facts(CONFLICT) })),
      NOON,
    );
    expect(Object.fromEntries(views)).toEqual({
      41: { kind: "on", job: "fix_conflicts", words: "Account A's agent is on it" },
      42: { kind: "fixing", job: "fix_conflicts", account: "Account A" },
      43: { kind: "on", job: "fix_conflicts", words: "Account A's agent is on it" },
      44: { kind: "fix", job: "fix_conflicts" },
    });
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

    const { started, job, mayQueue } = await startFix(db, starts, 40, { githubId: OWNER.id, login: OWNER.login }, NOON);
    expect(job).toBe("fix_both");
    expect(mayQueue).toBe(true);
    expect(started).toMatchObject({ kind: "chore", issue: 40, account: "Account B" });
    expect(JSON.parse(fired[0]?.text ?? "{}")).toMatchObject({ kind: "chore", issue: 40, plan: null, start: started.id });
    const { rows } = await db.query<{ kind: string; job: string; may_queue: boolean }>("select kind, job, may_queue from console.agent_starts");
    expect(rows).toEqual([{ kind: "chore", job: "fix_both", may_queue: true }]);
    // No plan and no card was made or touched.
    expect((await db.query("select 1 from console.agent_plans")).rows).toHaveLength(0);
    expect((await db.query("select 1 from console.agent_cards")).rows).toHaveLength(0);

    // A second press, from the page or the tool, starts nothing.
    const again = await startFix(db, starts, 40, { githubId: OWNER.id, login: OWNER.login }, NOON).then(
      () => null,
      (error: unknown) => error,
    );
    expect(again).toBeInstanceOf(NotStarted);
    expect((again as NotStarted).message).toBe("Account B's agent is already fixing conflicts and CI on #40.");
    expect(fired).toHaveLength(1);

    // The agent reads its steps, its pull request, its job and whether it may queue from get_start.
    const steps = await starts.steps(started.id, { githubId: OWNER.id, label: "Account B" }, "session_01");
    expect(steps).toMatchObject({ kind: "chore", issue: 40, pull: 40, job: "fix_both", may_queue: true, steps: START_STEPS.chore });
  });

  it("is refused for a draft, a clean pull request, one closing a parked issue, one an agent is live on, and an issue", async () => {
    const db = await copied([issue(1, { labelled: ["parked"] }), issue(2), pullItem(40, "", { draft: true }), pullItem(41, ""), pullItem(42, "Fixes #1"), pullItem(43, "Fixes #2")]);
    await held(db, 40, "claude/40", { draft: true });
    await held(db, 41, "claude/41", { conflicts: false });
    await held(db, 42, "claude/42");
    await held(db, 43, "claude/43");
    const starts = createStarts({ db, fire: fakeFire().fire, key: () => KEY, now: () => NOON });
    const a = await connection(db, OWNER, "Account A");
    await ready(db, starts, "Account A");
    await session(db, a, "a".repeat(43), 2);
    const said = (number: number) =>
      startFix(db, starts, number, { githubId: OWNER.id, login: OWNER.login }, NOON).then(
        () => "started",
        (error: unknown) => (error instanceof NotStarted ? error.message : String(error)),
      );
    expect(await said(40)).toBe("#40 is a draft.");
    expect(await said(41)).toBe("#41 neither conflicts with its base nor has failed checks.");
    expect(await said(42)).toBe("#42 closes a parked issue, which stays with its owner.");
    expect(await said(43)).toBe("Account A's agent is on it: #43 is left to it.");
    expect(await said(2)).toBe("#2 is not a pull request the console holds.");
    expect((await db.query("select 1 from console.agent_starts")).rows).toHaveLength(0);
  });

  it("may queue only a pull request the presser opened or asked for", async () => {
    const db = await copied([pullItem(40, "", { user: { login: "someone-else" } })]);
    await held(db, 40, "claude/40");
    const starts = createStarts({ db, fire: fakeFire().fire, key: () => KEY, now: () => NOON });
    await connection(db, OWNER, "Account A");
    await ready(db, starts, "Account A");
    const { mayQueue } = await startFix(db, starts, 40, { githubId: OWNER.id, login: OWNER.login }, NOON);
    expect(mayQueue).toBe(false);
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
    return { db, browser, csrf, read, ...fake };
  }

  it("shows on a conflicting or red pull request's row, its page and its issue's strip, starts one fix per press, and then reads Fixing", async () => {
    const { db, browser, csrf, read, fired } = await app([issue(2), pullItem(40, "Fixes #2"), pullItem(41, ""), pullItem(42, "", { draft: true })]);
    await held(db, 40, "claude/40");
    await held(db, 41, "claude/41", { conflicts: false, failed: 1 });
    await held(db, 42, "claude/42", { draft: true });
    const starts = createStarts({ db, fire: fakeFire().fire, key: () => KEY, now: () => NOON });
    await connection(db, OWNER, "Account A");
    await ready(db, starts, "Account A");

    const pulls = await read("/pulls");
    expect(pulls.html).toContain('action="/pulls/40/fix"');
    expect(pulls.html).toContain('action="/pulls/41/fix"');
    expect(pulls.html).not.toContain('action="/pulls/42/fix"');
    expect(pulls.text).toContain("Fix conflicts");
    expect(pulls.text).toContain("Fix CI");
    // The form sits beside the row's link, never inside it.
    expect(pulls.html).toMatch(/<div class="tbx"><a class="tb" href="\/pulls\/40">[^]*?<\/a><div class="ra"><form method="post" action="\/pulls\/40\/fix"/);
    expect((await read("/pulls/40")).html).toContain('action="/pulls/40/fix"');
    expect((await read("/issues/2")).html).toContain('action="/pulls/40/fix"');

    const answer = await browser.post("/pulls/40/fix", { csrf, back: "/pulls" });
    expect(answer.status).toBe(303);
    const location = answer.headers.get("location") ?? "/";
    expect(location).toMatch(/^\/pulls\?done=fix_started&start=\d+$/);
    expect(fired).toHaveLength(1);
    const landed = await read(location);
    expect(landed.text).toContain("Fixing conflicts on #40 in Account A");
    // Until the agent pushes, the row says Fixing with the running symbol, and the button is gone.
    expect(landed.html).not.toContain('action="/pulls/40/fix"');
    expect(landed.text).toContain("Fixing conflicts");
    expect(landed.html).toMatch(/<a class="tb" href="\/pulls\/40"><span class="s run/);

    // A second press starts nothing and says why.
    const second = await browser.post("/pulls/40/fix", { csrf, back: "/pulls" });
    expect(second.status).toBe(409);
    expect(textOf(await second.text())).toContain("Account A's agent is already fixing conflicts on #40.");
    expect(fired).toHaveLength(1);
  });
});
