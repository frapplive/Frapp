import { afterEach, describe, expect, it, vi } from "vitest";

import type { WorkData, WorkRow, WorkSection } from "../web/routes.js";
import { announce } from "./changes.js";
import { storeItems } from "./github-copy.js";
import { createLive } from "./live.js";
import { runQueueOn } from "./queue.js";
import { newOnce } from "./once.js";
import { setAtATime, setStallHours } from "./settings.js";
import { PROMPT_VERSION, sealKey, type Fire } from "./starts.js";
import { issue } from "./testing/fake-github.js";
import { OWNER, start, STRANGER, testDatabase, WEB, type Running } from "./testing/harness.js";

/**
 * The Work page's side of the server for the start queue (#7179, #7420): the shell page at `/work`, its read of the
 * running starts and the line, the owner's move, Remove, Start now, Release, Build, and where "Start plan" lands.
 */

const rowsIn = (data: WorkData, key: WorkSection): readonly WorkRow[] => data.sections.find((one) => one.key === key)?.rows ?? [];
/** The rows that hold a slot now: Running's rows with a start. */
const runningOf = (data: WorkData) => rowsIn(data, "running").filter((row) => row.start !== null);
/** The line: Up next, in order. */
const lineOf = (data: WorkData) => rowsIn(data, "up_next");

const NOON = new Date("2026-12-07T17:00:00Z");
const URL_A = "https://api.anthropic.com/v1/claude_code/routines/trig_01ABCDEFGHJKLMNOPQRSTUVW/fire";
const TOKEN = "sk-ant-oat01-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const KEY = sealKey("a secret only the machine holds");

let running: Running | undefined;
afterEach(async () => {
  await running?.stop();
  running = undefined;
});

/** A console with issues 1 to 5, one account that can be started, and one slot, so the second start waits. */
async function desk({ runQueue = false, live }: { runQueue?: boolean; live?: ReturnType<typeof createLive> } = {}) {
  const db = await testDatabase();
  await storeItems(db, [1, 2, 3, 4, 5].map((number) => issue(number)), NOON);
  await db.query("update console.github_sync set last_read_at = $1", [NOON]);
  const { rows } = await db.query<{ id: string | number }>(
    "insert into console.agent_connections (github_id, github_login, label, client_id, client_name, last_used_at) values ($1, $2, 'Account A', 'frapp-console', 'Claude', $3) returning id",
    [OWNER.id, OWNER.login, NOON],
  );
  const connection = Number(rows[0]?.id);
  let made = 0;
  const fire: Fire = () => {
    made += 1;
    return Promise.resolve({ ok: true, sessionId: `session_0${made}`, sessionUrl: `https://claude.ai/code/session_0${made}` });
  };
  running = await start({ db, now: () => NOON, allowlist: [OWNER, STRANGER], fire, startKey: () => KEY, runQueue, ...(live ? { live } : {}) });
  await setAtATime(db, { githubId: OWNER.id, login: OWNER.login, owner: true }, 1, NOON);
  const signedIn = async (account: typeof OWNER) => {
    const browser = (running as Running).browser();
    await browser.signIn(account);
    const csrf = await browser.csrf();
    const origin = (running as Running).origin;
    return {
      get: (path: string) => browser.get(path),
      work: async () => (await (await browser.get("/work.json")).json()) as WorkData,
      /** A server page's form. */
      form: (path: string, fields: Record<string, string> = {}) => browser.post(path, { csrf, once: newOnce(), ...fields }),
      /** A React page's write (web/api.ts `postForm`). */
      write: async (path: string, fields: Record<string, string> = {}) => {
        const response = await browser.post(path, { csrf, once: newOnce(), ...fields }, { Origin: origin, Accept: "application/json" });
        return { status: response.status, body: (await response.json()) as unknown };
      },
    };
  };
  const owner = await signedIn(OWNER);
  // The account's address, stored through its own page, with its task proven to run the current prompt.
  await owner.form("/settings/accounts/address", { label: "Account A", url: URL_A, token: TOKEN });
  await db.query("update console.agent_start_addresses set prompt_seen_at = $2, prompt_version = $3 where label = $1", ["Account A", NOON, PROMPT_VERSION]);
  const plan = async (number: number) => {
    const response = await owner.form(`/issues/${number}/start`, { kind: "plan", account: "" });
    return { status: response.status, location: response.headers.get("location") };
  };
  return { db, owner, signedIn, plan, connection };
}

const rowIn = (location: string | null) => Number(/^\/work#row-(\d+)$/.exec(location ?? "")?.[1]);

describe("the Work page's address", () => {
  it("answers the shell page, and nothing to someone signed out", async () => {
    const { owner } = await desk();
    const page = await owner.get("/work");
    expect(page.status).toBe(200);
    expect(await page.text()).toContain(`<script type="module" src="${WEB.script.path}">`);
    const stranger = await fetch(`${(running as Running).origin}/work.json`, { redirect: "manual" });
    expect(stranger.status).toBe(401);
  });

  it("is where Queue's and Pull requests' old addresses land, on the row or the section; a pull request's own page stays", async () => {
    const { owner } = await desk();
    const landing = async (path: string) => {
      const response = await owner.get(path);
      return [response.status, response.headers.get("location")];
    };
    expect(await landing("/queue?row=4")).toEqual([301, "/work#row-4"]);
    expect(await landing("/queue")).toEqual([301, "/work"]);
    expect(await landing("/pulls")).toEqual([301, "/work#needs_you"]);
    expect(await landing("/pulls?tab=needs_fix")).toEqual([301, "/work#needs_you"]);
    expect(await landing("/pulls?tab=merge_queue")).toEqual([301, "/work#running"]);
    expect(await landing("/work/pulls")).toEqual([301, "/work"]);
    expect((await owner.get("/queue.json")).status).toBe(404);
    expect((await owner.get("/pulls.json")).status).toBe(404);
    expect((await owner.get("/pulls/123")).status).not.toBe(301);
  });
});

describe("a plan started from an issue's page or the Roadmap", () => {
  it("lands on its row of Work, running or waiting, and the Roadmap is told where it went without leaving", async () => {
    const { owner, plan } = await desk();
    const first = await plan(1);
    expect([first.status, first.location]).toEqual([303, expect.stringMatching(/^\/work#row-\d+$/)]);
    const second = await plan(2);
    expect(second.location).toMatch(/^\/work#row-\d+$/);
    const fromRoadmap = await owner.form("/issues/3/start", { kind: "plan", account: "", back: "/roadmap" });
    expect(fromRoadmap.headers.get("location")).toMatch(/^\/work#row-\d+$/);
    // The Roadmap asks for JSON, and is answered with where the start went, in words it says in place (#7420).
    expect(await owner.write("/issues/4/start", { kind: "plan", account: "" })).toEqual({ status: 200, body: { notice: "#4 added · 3rd up next", href: expect.stringMatching(/^\/work#row-\d+$/) } });

    const queue = await owner.work();
    expect(runningOf(queue).map((tile) => [tile.row, tile.number])).toEqual([[rowIn(first.location), 1]]);
    expect(lineOf(queue).map((row) => [row.row, row.number]).slice(0, 2)).toEqual([
      [rowIn(second.location), 2],
      [rowIn(fromRoadmap.headers.get("location")), 3],
    ]);

    // A second press on the same issue lands on the row already in line (#7182), from the issue's page and the Roadmap alike.
    const again = await owner.form("/issues/2/start", { kind: "plan", account: "" });
    expect(again.status).toBe(303);
    expect(rowIn(again.headers.get("location"))).toBe(rowIn(second.location));
    const onRoadmap = await owner.form("/issues/2/start", { kind: "plan", account: "", back: "/roadmap" });
    expect(rowIn(onRoadmap.headers.get("location"))).toBe(rowIn(second.location));
    expect(lineOf(await owner.work())).toHaveLength(3);
  });
});

describe("the Work read of the line", () => {
  it("answers the slots, the running starts and the line, with every word a row says", async () => {
    const { db, owner, plan, connection } = await desk();
    const first = await plan(1);
    const second = await plan(2);
    const data = await owner.work();
    expect({ atATime: data.atATime, running: data.running, owner: data.owner }).toEqual({ atATime: 1, running: 1, owner: true });
    expect(data.sections.map((one) => [one.key, one.title, one.folded])).toEqual([
      ["running", "Running", false],
      ["up_next", "Up next", false],
      ["done", "Done today", true],
    ]);
    expect(runningOf(data)).toEqual([
      {
        key: "issue-1",
        number: 1,
        title: "Issue 1",
        href: "/issues/1",
        symbol: "plan",
        mark: null,
        word: "Starting",
        detail: "Plan · Account A",
        track: [
          { name: "Plan", state: "now" },
          { name: "Yes", state: "ahead" },
          { name: "Build", state: "ahead" },
          { name: "PR", state: "ahead" },
          { name: "Checks", state: "ahead" },
          { name: "Merged", state: "ahead" },
        ],
        trackWords: "Plan now, Yes ahead, Build ahead, PR ahead, Checks ahead, Merged ahead",
        button: null,
        chip: null,
        place: null,
        row: rowIn(first.location),
        start: expect.any(Number),
        pull: null,
        // No session has reached the console yet, so there is no agent page to open.
        agentHref: null,
        menu: { move: false, startNow: false, confirm: null, remove: false, release: false, moveAccount: null },
        parent: null,
        chips: [],
        run: { mark: "starting", word: "Starting", step: null, where: "Account A · just now", continuesAt: null, checks: null },
        go: null,
      },
    ]);
    expect(lineOf(data)).toEqual([
      expect.objectContaining({
        key: "issue-2",
        number: 2,
        title: "Issue 2",
        symbol: "plan",
        word: "Waiting for a free slot, number 1 in line.",
        detail: `Plan · Console chooses · Waiting for a free slot, number 1 in line. · Asked by ${OWNER.login}`,
        place: 1,
        row: rowIn(second.location),
        menu: { move: true, startNow: true, confirm: null, remove: true, release: false, moveAccount: null },
      }),
    ]);

    // Its session reaches the console: the row says it is working from the start's own tie (#7353), and shows a clock.
    await db.query(
      "insert into console.agent_sessions (id, connection_id, client_name, started_at, last_seen_at, working_on, session_link, state, checked_in_at) values ('qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq', $1, 'claude', $2, $2, 1, 'https://claude.ai/code/session_01', 'working', $2)",
      [connection, NOON],
    );
    await db.query("insert into console.agent_calls (at, session_id, method, tool, outcome) values ($1, 'qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq', 'tools/call', 'check_in', 'ok')", [NOON]);
    const [tile] = runningOf(await owner.work());
    expect(tile).toMatchObject({ number: 1, symbol: "agent", agentHref: "/agents/qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq", menu: { release: false } });
    expect(tile?.word).toMatch(/^Working · last call /);
  });

  it("puts a plan waiting for the reader's yes in Needs you with Review, and gives anyone but the owner no move and only their own Remove", async () => {
    const { db, owner, signedIn, plan } = await desk();
    await plan(1);
    const mine = rowIn((await plan(2)).location);
    const { rows } = await db.query<{ id: string | number }>("insert into console.agent_plans (issue, body, by_github_id, by_login, by_label, by_session) values (3, 'The plan.', $1, $2, 'Account A', 'planner') returning id", [OWNER.id, OWNER.login]);
    const planId = Number(rows[0]?.id);
    await db.query("insert into console.agent_queue (kind, issue, plan_id, by_github_id, by_login, position, state, reason) values ('build', 3, $1, $2, $3, 50, 'needs_yes', 'Needs your yes.')", [planId, OWNER.id, OWNER.login]);
    await db.query("insert into console.agent_queue (kind, issue, by_github_id, by_login, by_connection_id, by_label, position, state, after_issue) values ('plan', 4, $1, $2, 1, 'Their Claude', 60, 'waiting', 5)", [STRANGER.id, STRANGER.login]);

    const line = lineOf(await owner.work());
    expect(line.map((row) => [row.number, row.word, row.track.find((stop) => stop.name === "Yes")?.state, row.chips.map((chip) => chip.number)])).toEqual([
      [2, "Waiting for a free slot, number 1 in line.", "ahead", []],
      // No card is open yet, so nobody's yes is asked for here.
      [3, "Needs your yes", "now", []],
      // It waits on #5, not on a slot, so it takes no number (#7353), and #5 is a chip: no "waits on" sentence.
      [4, "Waiting on #5 to close", "ahead", [5]],
    ]);
    expect(line.find((row) => row.number === 4)?.chips).toEqual([{ number: 5, title: "Issue 5", href: "/issues/5" }]);

    // Once the plan has an open card, its row is the owner's to review, in Needs you, with the card inside it.
    const { rows: carded } = await db.query<{ id: string | number }>(
      "insert into console.agent_cards (issue, by_github_id, by_login, by_label, plan_id, question, options, reason) values (3, $1, $2, 'Account A', $3, 'Build it?', $4::jsonb, '') returning id",
      [OWNER.id, OWNER.login, planId, JSON.stringify([{ label: "Build it", effect: "Starts the build.", recommended: true, builds: true }, { label: "Hold", effect: "Starts nothing.", recommended: false, builds: false }])],
    );
    const review = rowsIn(await owner.work(), "needs_you").find((row) => row.number === 3);
    expect(review?.button).toMatchObject({ kind: "review", card: { id: Number(carded[0]?.id), question: "Build it?" } });
    expect(review?.track.find((stop) => stop.name === "Yes")?.state).toBe("yours");
    // A row the runner is starting this second is neither moved nor removed, by anyone.
    await db.query("update console.agent_queue set state = 'starting', changed_at = $1 where id = $2", [NOON, mine]);
    expect(lineOf(await owner.work()).find((row) => row.row === mine)).toMatchObject({ word: "Starting now", menu: { move: false, remove: false } });
    await db.query("update console.agent_queue set state = 'waiting' where id = $1", [mine]);

    const other = await signedIn(STRANGER);
    const seen = await other.work();
    expect(seen.owner).toBe(false);
    // The stranger may not answer the owner's plan: it waits in line for them, with no button.
    expect(rowsIn(seen, "needs_you")).toEqual([]);
    expect(lineOf(seen).map((row) => [row.number, row.menu.move, row.menu.remove, row.menu.startNow, row.button])).toEqual([
      [2, false, false, false, null],
      [3, false, false, false, null],
      [4, false, true, false, null],
    ]);
    expect(await other.write(`/queue/${mine}/move`, { to: "end" })).toEqual({ status: 403, body: { problem: "Only the owner reorders the line." } });
    expect(await other.write(`/queue/${mine}/cancel`)).toEqual({ status: 409, body: { problem: "That start is no longer waiting in line." } });
    expect(lineOf(await owner.work()).map((row) => row.number)).toEqual([2, 4]);
  });
});

describe("the running starts and the line say what is true (#7353)", () => {
  /** A session of Account A, checked in on `issue` with the link of start `n`'s Claude session. */
  const sessionOf = (db: Awaited<ReturnType<typeof desk>>["db"], connection: number, n: number, issue: number, state: string) =>
    db.query(
      "insert into console.agent_sessions (id, connection_id, client_name, started_at, last_seen_at, working_on, session_link, state, checked_in_at) values ($1, $2, 'claude', $3, $3, $4, $5, $6, $3)",
      [String(n).repeat(43).slice(0, 43), connection, NOON, issue, `https://claude.ai/code/session_0${n}`, state],
    );

  it("reproduces the 21:00Z screenshot: a finished plan frees its tile, a working build reads Working, a row after an issue names it and its pull request, and only a stuck start offers Release", async () => {
    const { db, owner, signedIn, plan, connection } = await desk();
    await setAtATime(db, { githubId: OWNER.id, login: OWNER.login, owner: true }, 5, NOON);
    // The account is signed in to the console, so the only thing it can show is whether it picks its starts up.
    await db.query("insert into console.agent_tokens (token_hash, family, connection_id, kind, expires_at) values ('\\x01', '\\x01', $1, 'access', $2)", [connection, new Date(NOON.getTime() + 3_600_000)]);
    await plan(1);
    await plan(2);
    await plan(3);
    // Start 3 went to Anthropic 20 minutes ago and no session of it has reached the console.
    const { rows: made } = await db.query<{ id: string | number; issue: number }>("select id, issue from console.agent_starts order by id");
    const startOf = (issue: number) => Number(made.find((one) => one.issue === issue)?.id);
    await db.query("update console.agent_starts set created_at = $2 where id = $1", [startOf(3), new Date(NOON.getTime() - 20 * 60_000)]);

    // Before anything of the account checks in, the account says why: it has not picked up a start.
    const before = runningOf(await owner.work()).find((one) => one.number === 3);
    expect(before).toMatchObject({ word: "Not picked up", menu: { release: true } });
    expect(before?.detail).toMatch(/^Plan · Account A · Account A has not picked up a start since /);

    // The plan on #1 finished (its steps end at waiting for review); the build on #2 is working.
    await sessionOf(db, connection, 1, 1, "waiting_for_review");
    await sessionOf(db, connection, 2, 2, "working");
    // A row waits after #5, which an open pull request closes; another after #4, which nothing closes yet.
    await storeItems(db, [issue(6, { title: "Pull 6", pull_request: { merged_at: null }, body: "Fixes #5" } as never)], NOON);
    await db.query("insert into console.agent_queue (kind, issue, by_github_id, by_login, position, state, after_issue) values ('plan', 4, $1, $2, 60, 'waiting', 5), ('plan', 5, $1, $2, 70, 'waiting', 4)", [OWNER.id, OWNER.login]);

    const seen = await owner.work();
    expect(runningOf(seen).map((one) => [one.number, one.word.replace(/last call .+$/, "last call …"), one.symbol, one.menu.release])).toEqual([
      [2, "Working · last call …", "agent", false],
      [3, "Did not check in", "plan", true],
    ]);
    expect(runningOf(seen).find((one) => one.number === 3)?.detail).toMatch(/^Plan · Account A · Sent at .+\. No session of it has reached the console\.$/);
    expect(runningOf(seen).find((one) => one.number === 2)).toMatchObject({ detail: "Plan · Account A", symbol: "agent" });
    expect(lineOf(seen).map((one) => [one.number, one.word])).toEqual([
      [4, "Waiting on #5 to merge (PR #6)"],
      [5, "Waiting on #4 to close"],
    ]);
    expect(JSON.stringify(seen)).not.toMatch(/free slot/);

    // Someone who did not ask for it may not release it; a working start is not released; a stuck one is, and says what it kept.
    const other = await signedIn(STRANGER);
    expect(runningOf(await other.work()).every((one) => !one.menu.release)).toBe(true);
    expect(await other.write(`/queue/start/${startOf(3)}/release`)).toEqual({ status: 403, body: { problem: "Only the person who asked for a start, or the owner, releases it." } });
    expect(await owner.write(`/queue/start/${startOf(2)}/release`)).toEqual({ status: 409, body: { problem: "Only a stuck start is released: this one is not stuck." } });
    expect(await owner.write(`/queue/start/${startOf(3)}/release`)).toEqual({
      status: 200,
      body: { ok: true, notice: `Released start ${startOf(3)}. It had no branch or pull request yet. Its slot is free; if its session calls again, it carries on.` },
    });
    expect(runningOf(await owner.work()).map((one) => one.number)).toEqual([2]);
    expect(await owner.write(`/queue/start/${startOf(3)}/release`)).toEqual({ status: 409, body: { problem: "That start no longer holds a slot." } });
  });

  it("offers Move to another account on a paused build only, to its asker and the owner, and says each refusal (#7732)", async () => {
    const { db, owner, signedIn, plan, connection } = await desk();
    await setAtATime(db, { githubId: OWNER.id, login: OWNER.login, owner: true }, 5, NOON);
    await plan(1);
    await plan(2);
    const { rows: made } = await db.query<{ id: string | number; issue: number }>("select id, issue from console.agent_starts order by id");
    const startOf = (issue: number) => Number(made.find((one) => one.issue === issue)?.id);
    // Both run as builds with a session working; #1's account then reaches its limit.
    await db.query("update console.agent_starts set kind = 'build'");
    await sessionOf(db, connection, 1, 1, "working");
    await sessionOf(db, connection, 2, 2, "working");
    expect(runningOf(await owner.work()).map((one) => one.menu.moveAccount)).toEqual([null, null]);
    expect(await owner.write(`/queue/start/${startOf(1)}/move`)).toEqual({ status: 409, body: { problem: "Only a build paused at its account's usage limit is moved to another account." } });
    await db.query("insert into console.account_limits (github_id, label, hit_at, until, set_by_login) values ($1, 'Account A', $2, $3, 'octo')", [OWNER.id, NOON, new Date(NOON.getTime() + 6 * 3_600_000)]);
    expect(runningOf(await owner.work()).map((one) => [one.number, one.menu.moveAccount?.account ?? null])).toEqual([
      [1, "Account A"],
      [2, "Account A"],
    ]);
    const other = await signedIn(STRANGER);
    expect(runningOf(await other.work()).every((one) => !one.menu.moveAccount)).toBe(true);
    expect(await other.write(`/queue/start/${startOf(1)}/move`)).toEqual({ status: 403, body: { problem: "Only the person who asked for a start, or the owner, moves it to another account." } });
    expect(await owner.write(`/queue/start/${startOf(1)}/move`, { account: "Nobody" })).toEqual({ status: 409, body: { problem: "No connected Claude account is named Nobody." } });
    expect(await owner.write(`/queue/start/${startOf(1)}/move`, { account: "Account A" })).toEqual({ status: 409, body: { problem: "That is the account it is paused in. Pick another, or any with room." } });
    // These builds were made without a plan, so there is no yes to carry over.
    expect(await owner.write(`/queue/start/${startOf(1)}/move`)).toEqual({ status: 409, body: { problem: "Its plan is no longer the one built (a newer plan was posted, or it was given back), so there is nothing to carry over." } });
  });

  it("gives Release to the person who asked for a stuck start, and reads the Settings flag time and the account's usage limit", async () => {
    const { db, owner, signedIn, plan, connection } = await desk();
    await setAtATime(db, { githubId: OWNER.id, login: OWNER.login, owner: true }, 5, NOON);
    await db.query("insert into console.agent_tokens (token_hash, family, connection_id, kind, expires_at) values ('\\x01', '\\x01', $1, 'access', $2)", [connection, new Date(NOON.getTime() + 3_600_000)]);
    await plan(1);
    await plan(2);
    const { rows: made } = await db.query<{ id: string | number; issue: number }>("select id, issue from console.agent_starts order by id");
    const startOf = (issue: number) => Number(made.find((one) => one.issue === issue)?.id);
    // #1 was asked for by someone else, 20 minutes ago, and never checked in; #2's session last called 70 minutes ago.
    await db.query("update console.agent_starts set created_at = $2, by_github_id = $3, by_login = $4 where id = $1", [startOf(1), new Date(NOON.getTime() - 20 * 60_000), STRANGER.id, STRANGER.login]);
    await db.query(
      "insert into console.agent_sessions (id, connection_id, client_name, started_at, last_seen_at, working_on, session_link, state, checked_in_at) values ($1, $2, 'claude', $3, $4, 2, 'https://claude.ai/code/session_02', 'working', $4)",
      ["2".repeat(43), connection, NOON, new Date(NOON.getTime() - 70 * 60_000)],
    );
    // Under the default flag time it is still working; with the flag time at one hour it has had no activity.
    expect(runningOf(await owner.work()).find((one) => one.number === 2)?.word).toMatch(/^Working · last call /);
    await setStallHours(db, { githubId: OWNER.id, login: OWNER.login, owner: true }, { flagHours: 1, releaseHours: 24 }, NOON);
    expect(runningOf(await owner.work()).find((one) => one.number === 2)).toMatchObject({ word: "No activity for 70 minutes", menu: { release: true } });
    // Its account at its usage limit: paused, and nothing to release.
    await db.query("insert into console.account_limits (github_id, label, hit_at, until, set_by_login) values ($1, 'Account A', $2, $3, 'octo')", [OWNER.id, NOON, new Date(NOON.getTime() + 3_600_000)]);
    const paused = runningOf(await owner.work()).find((one) => one.number === 2);
    expect(paused).toMatchObject({ symbol: "agent", menu: { release: false } });
    expect(paused?.word).toMatch(/^Paused by usage limit, carries on at /);

    // The asker sees Release on their own stuck start only, and it frees the slot.
    const asker = await signedIn(STRANGER);
    expect(runningOf(await asker.work()).map((one) => [one.number, one.menu.release])).toEqual([
      [1, true],
      [2, false],
    ]);
    expect((await asker.write(`/queue/start/${startOf(1)}/release`)).status).toBe(200);
    expect(runningOf(await owner.work()).map((one) => one.number)).toEqual([2]);
  });
});

describe("the owner's move", () => {
  it("puts a row at the top, at the end, or right above another, and refuses a place that is none or a row that left", async () => {
    const { owner, plan } = await desk();
    const started = rowIn((await plan(1)).location);
    const rows = new Map<number, number>();
    for (const number of [2, 3, 4]) rows.set(number, rowIn((await plan(number)).location));
    const row = (number: number) => rows.get(number) ?? 0;
    const order = async () => lineOf(await owner.work()).map((one) => one.number);

    expect(await owner.write(`/queue/${row(4)}/move`, { to: "top" })).toEqual({ status: 200, body: { ok: true } });
    expect(await order()).toEqual([4, 2, 3]);
    expect((await owner.write(`/queue/${row(4)}/move`, { to: "before", before: String(row(3)) })).status).toBe(200);
    expect(await order()).toEqual([2, 4, 3]);
    expect((await owner.write(`/queue/${row(2)}/move`, { to: "end" })).status).toBe(200);
    expect(await order()).toEqual([4, 3, 2]);

    expect(await owner.write(`/queue/${row(2)}/move`, { to: "somewhere" })).toEqual({ status: 400, body: { problem: "That is not a place in the line." } });
    expect((await owner.write(`/queue/${row(2)}/move`, { to: "before" })).status).toBe(400);
    expect(await owner.write(`/queue/${started}/move`, { to: "end" })).toEqual({ status: 409, body: { problem: "That start is no longer waiting in line where it was." } });
    expect(await order()).toEqual([4, 3, 2]);
  });
});

describe("Remove", () => {
  it("answers the Work page as JSON, and an issue's page as a form that comes back to it", async () => {
    const { owner, plan } = await desk();
    await plan(1);
    const second = rowIn((await plan(2)).location);
    const third = rowIn((await plan(3)).location);
    const fourth = rowIn((await plan(4)).location);

    expect(await owner.write(`/queue/${second}/cancel`)).toEqual({ status: 200, body: { ok: true } });
    expect(await owner.write(`/queue/${second}/cancel`)).toEqual({ status: 409, body: { problem: "That start is no longer waiting in line." } });
    const fromIssue = await owner.form(`/queue/${third}/cancel`, { back: "/issues/3" });
    expect([fromIssue.status, fromIssue.headers.get("location")]).toEqual([303, "/issues/3?done=queue_cancelled"]);
    // With nowhere named, it comes back to Work.
    const bare = await owner.form(`/queue/${fourth}/cancel`);
    expect(bare.headers.get("location")).toBe("/work?done=queue_cancelled");
    expect(lineOf(await owner.work())).toEqual([]);
  });
});

describe("Start now (#7353)", () => {
  it("is the owner's, asks first on a row after an open issue, starts with a free slot, and else puts the row first and says so", async () => {
    const { db, owner, signedIn, plan } = await desk();
    const first = await plan(1);
    const second = rowIn((await plan(2)).location);
    // #3 waits after #5, which an open pull request closes.
    await storeItems(db, [issue(6, { title: "Pull 6", pull_request: { merged_at: null }, body: "Fixes #5" } as never)], NOON);
    const { rows } = await db.query<{ id: string | number }>("insert into console.agent_queue (kind, issue, by_github_id, by_login, position, state, after_issue) values ('plan', 3, $1, $2, 60, 'waiting', 5) returning id", [OWNER.id, OWNER.login]);
    const third = Number(rows[0]?.id);

    const line = lineOf(await owner.work());
    expect(line.map((row) => [row.row, row.menu.startNow, row.menu.confirm])).toEqual([
      [second, true, null],
      [third, true, "#3 waits for #5 (PR #6), which hasn't merged. Start anyway?"],
    ]);
    const other = await signedIn(STRANGER);
    expect(await other.write(`/queue/${second}/start-now`)).toEqual({ status: 403, body: { problem: "Only the owner starts a row now." } });
    // Without the owner's Start anyway, the server asks again: a stale page cannot skip the question.
    expect(await owner.write(`/queue/${third}/start-now`)).toEqual({ status: 409, body: { problem: "#3 waits for #5 (PR #6), which hasn't merged. Start anyway?", confirm: true } });
    // The one slot is taken: it goes first and says it starts when one frees.
    expect(await owner.write(`/queue/${third}/start-now`, { again: "1" })).toEqual({ status: 200, body: { ok: true, notice: "No free slot, so #3 is now first in line and starts when one frees." } });
    expect(lineOf(await owner.work()).map((row) => [row.number, row.word, row.menu.confirm])).toEqual([
      [3, "Waiting for a free slot, number 1 in line.", null],
      [2, "Waiting for a free slot, number 2 in line.", null],
    ]);

    // With a free slot it starts at once, and its tile is drawn.
    await setAtATime(db, { githubId: OWNER.id, login: OWNER.login, owner: true }, 2, NOON);
    expect(await owner.write(`/queue/${second}/start-now`)).toEqual({ status: 200, body: { ok: true, notice: "Started #2." } });
    const seen = await owner.work();
    expect(runningOf(seen).map((tile) => [tile.row, tile.number])).toEqual([
      [rowIn(first.location), 1],
      [second, 2],
    ]);
    expect(lineOf(seen).map((row) => row.number)).toEqual([3]);
    expect(await owner.write(`/queue/${second}/start-now`)).toEqual({ status: 409, body: { problem: "That start is no longer waiting in line." } });
  });
});

describe("Build (#7353, #7420)", () => {
  it("answers the plan's card as Review does, for whoever may answer it, and says what came of it", async () => {
    const { db, owner, signedIn, plan } = await desk();
    await plan(1);
    const { rows } = await db.query<{ id: string | number }>("insert into console.agent_plans (issue, body, by_github_id, by_login, by_label, by_session) values (3, 'The plan.', $1, $2, 'Account A', 'planner') returning id", [OWNER.id, OWNER.login]);
    const planId = Number(rows[0]?.id);
    const { rows: queued } = await db.query<{ id: string | number }>(
      "insert into console.agent_queue (kind, issue, plan_id, by_github_id, by_login, position, state, reason) values ('build', 3, $1, $2, $3, 50, 'needs_yes', 'Needs your yes.') returning id",
      [planId, OWNER.id, OWNER.login],
    );
    const row = Number(queued[0]?.id);
    // No open card yet: nothing to answer, so no button.
    expect(lineOf(await owner.work()).find((one) => one.row === row)).toMatchObject({ button: null, menu: { startNow: false } });
    expect((await owner.write(`/queue/${row}/build`)).status).toBe(409);

    const options = [
      { label: "Hold", effect: "Starts nothing.", recommended: false, builds: false },
      { label: "Build it", effect: "Starts the build.", recommended: true, builds: true },
    ];
    const { rows: carded } = await db.query<{ id: string | number }>(
      "insert into console.agent_cards (issue, by_github_id, by_login, by_label, plan_id, question, options, reason) values (3, $1, $2, 'Account A', $3, 'Build it?', $4::jsonb, '') returning id",
      [OWNER.id, OWNER.login, planId, JSON.stringify(options)],
    );
    const card = Number(carded[0]?.id);
    // The owner reviews it on its row, in Needs you: the card opens there, inside the row.
    expect(rowsIn(await owner.work(), "needs_you").find((one) => one.row === row)?.button).toMatchObject({ kind: "review", card: { id: card } });
    // Someone who may not answer the card sees it wait in line with no button, and is refused.
    const other = await signedIn(STRANGER);
    expect(lineOf(await other.work()).find((one) => one.row === row)?.button).toBeNull();
    expect((await other.write(`/queue/${row}/build`)).status).toBe(409);

    // The one slot is taken, so the yes queues the build: the card is answered with its building option, as the Inbox would.
    expect(await owner.write(`/queue/${row}/build`)).toEqual({ status: 200, body: { ok: true, notice: "#3 added · 1st up next" } });
    const { rows: answered } = await db.query<{ state: string; answer_option: number; answered_by_login: string }>("select state, answer_option, answered_by_login from console.agent_cards where id = $1", [card]);
    expect(answered[0]).toEqual({ state: "answered", answer_option: 1, answered_by_login: OWNER.login });
    expect(lineOf(await owner.work()).find((one) => one.number === 3)).toMatchObject({ word: "Waiting for a free slot, number 1 in line.", button: null });
    const { rows: audited } = await db.query("select 1 from console.audit_log where action = 'card_answered'");
    expect(audited).toHaveLength(1);
    // A second press finds no yes left to give.
    expect((await owner.write(`/queue/${row}/build`)).status).toBe(409);
  });
});

describe("a row starts by itself once its after is met (#7353)", () => {
  it("is started by the runner when the issue it waits on closes and a merge is announced, with no press", async () => {
    const live = createLive();
    const { db, owner, plan } = await desk({ runQueue: true, live });
    await setAtATime(db, { githubId: OWNER.id, login: OWNER.login, owner: true }, 2, NOON);
    await plan(1);
    // A free slot, and a row that waits only on #5.
    await db.query("insert into console.agent_queue (kind, issue, by_github_id, by_login, position, state, after_issue) values ('plan', 4, $1, $2, 60, 'waiting', 5)", [OWNER.id, OWNER.login]);
    expect(lineOf(await owner.work()).map((row) => [row.number, row.word])).toEqual([[4, "Waiting on #5 to close"]]);
    // Nothing starts it while #5 is open, however often the runner looks.
    announce(live, ["pulls"]);
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(runningOf(await owner.work()).map((tile) => tile.number)).toEqual([1]);

    // #5 closes (its pull request merged) and the console announces it, as the GitHub copy does on a merge.
    await db.query("update console.github_items set state = 'closed' where number = 5");
    announce(live, ["pulls"]);
    await expect.poll(async () => runningOf(await owner.work()).map((tile) => tile.number), { timeout: 5_000 }).toEqual([1, 4]);
    expect(lineOf(await owner.work())).toEqual([]);
  });
});

describe("the runner's wiring (#7353)", () => {
  it("runs a pass every minute, and on every agents or pulls change, and on nothing else", () => {
    vi.useFakeTimers();
    try {
      const live = createLive();
      let passes = 0;
      runQueueOn({ nudge: () => void (passes += 1) }, live);
      vi.advanceTimersByTime(59_000);
      expect(passes).toBe(0);
      vi.advanceTimersByTime(1_000);
      expect(passes).toBe(1);
      announce(live, ["pulls"]);
      announce(live, ["agents"]);
      announce(live, ["playbook"]);
      expect(passes).toBe(3);
      vi.advanceTimersByTime(120_000);
      expect(passes).toBe(5);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("Build with a free slot (#7353)", () => {
  it("starts the build at once and says so", async () => {
    const { db, owner, plan } = await desk();
    await setAtATime(db, { githubId: OWNER.id, login: OWNER.login, owner: true }, 2, NOON);
    await plan(1);
    const { rows } = await db.query<{ id: string | number }>("insert into console.agent_plans (issue, body, by_github_id, by_login, by_label, by_session) values (3, 'The plan.', $1, $2, 'Account A', 'planner') returning id", [OWNER.id, OWNER.login]);
    const planId = Number(rows[0]?.id);
    const { rows: queued } = await db.query<{ id: string | number }>(
      "insert into console.agent_queue (kind, issue, plan_id, by_github_id, by_login, position, state, reason) values ('build', 3, $1, $2, $3, 50, 'needs_yes', 'Needs your yes.') returning id",
      [planId, OWNER.id, OWNER.login],
    );
    await db.query("insert into console.agent_cards (issue, by_github_id, by_login, by_label, plan_id, question, options, reason) values (3, $1, $2, 'Account A', $3, 'Build it?', $4::jsonb, '')", [
      OWNER.id,
      OWNER.login,
      planId,
      JSON.stringify([
        { label: "Build it", effect: "Starts the build.", recommended: true, builds: true },
        { label: "Hold", effect: "Starts nothing.", recommended: false, builds: false },
      ]),
    ]);
    expect(await owner.write(`/queue/${Number(queued[0]?.id)}/build`)).toEqual({ status: 200, body: { ok: true, notice: "#3 started · running now" } });
    expect(runningOf(await owner.work()).map((tile) => [tile.detail.split(" · ")[0], tile.number])).toEqual([
      ["Plan", 1],
      ["Build", 3],
    ]);
  });
});
