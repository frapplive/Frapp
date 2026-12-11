import { afterEach, describe, expect, it } from "vitest";

import type { Db } from "./db.js";
import { GithubRefused, type GithubApp } from "./github-app.js";
import { createGithubCopy, storeItems, type GithubIssue } from "./github-copy.js";
import { markdown } from "./http/markdown.js";
import { SCRIPT } from "./http/script.js";
import { OWNER, READ_ONLY, type Running, start, testDatabase, textOf, WEB } from "./testing/harness.js";
import { ACTIVE_DAYS, roadmap, SPARK_DAYS } from "./roadmap.js";
import { stateOf } from "./facts.js";
import { find, issueBoard, item, parseFilter, pullBoard, pullGroups } from "./work.js";
import type { CommentsData, HealthData, IssuesData, ItemData, RoadmapData, WorkData } from "../web/routes.js";

const NOON = new Date("2026-12-04T17:00:00Z");

const open: Db[] = [];
let running: Running | undefined;
afterEach(async () => {
  await running?.stop();
  running = undefined;
  await Promise.all(open.splice(0).map((db) => db.close()));
});

/** An issue as GitHub lists it: open, in the backlog, asked for by nobody in particular. */
function issue(number: number, over: Partial<GithubIssue> & { labelled?: string[]; parent?: number } = {}): GithubIssue {
  const { labelled = [], parent, ...rest } = over;
  return {
    number,
    title: `Issue ${number}`,
    state: "open",
    user: { login: "octo-author" },
    assignees: [],
    labels: labelled.map((name) => ({ name, color: "ededed" })),
    comments: 0,
    body: "",
    created_at: "2026-11-01T12:00:00Z",
    updated_at: "2026-12-04T16:00:00Z",
    ...(parent ? { parent_issue_url: `https://api.github.com/repos/frapplive/Frapp/issues/${parent}` } : {}),
    ...rest,
  };
}

const pull = (number: number, over: Parameters<typeof issue>[1] = {}) => issue(number, { title: `Pull ${number}`, pull_request: {}, ...over });
const closed = (reason: "completed" | "not_planned", at = "2026-12-01T12:00:00Z") => ({ state: "closed", state_reason: reason, closed_at: at });

async function copied(items: GithubIssue[], readAt: Date | null = NOON) {
  const db = await testDatabase();
  open.push(db);
  await storeItems(db, items, NOON);
  if (readAt) await db.query("update console.github_sync set last_read_at = $1", [readAt]);
  return db;
}

/** A signed-in browser on a console whose copy holds these items. `comments` answers the one read a page makes of GitHub. */
async function signedIn(items: GithubIssue[], comments?: (path: string) => unknown) {
  const db = await copied(items);
  const asked: string[] = [];
  const app: GithubApp = {
    ...READ_ONLY,
    get<T>(path: string) {
      asked.push(path);
      try {
        return Promise.resolve({ status: 200, body: comments?.(path) as T, remaining: 4000, resetAt: null });
      } catch (error) {
        return Promise.reject(error as Error);
      }
    },
  };
  const copy = createGithubCopy({ db, app, now: () => NOON, log: () => {} });
  running = await start({ db, now: () => NOON, ...(comments ? { copy: () => ({ webhookSecret: "secret", copy, app }) } : {}) });
  const browser = running.browser();
  await browser.signIn(OWNER);
  const page = async (path: string) => {
    const response = await browser.get(path);
    const html = await response.text();
    return { status: response.status, html, text: textOf(html), location: response.headers.get("location") };
  };
  return { db, browser, page, asked, logs: running.logs, origin: running.origin };
}

const numbers = (rows: readonly { number: number }[]) => rows.map((row) => row.number);

/** What the copy holds about a pull request once its details are read: green and clean unless told. */
const details = (db: Db, number: number, { failed = 0, state = "clean" }: { failed?: number; state?: string }) =>
  db.query(
    "insert into console.github_pulls (number, head_sha, head_ref, base_ref, mergeable, mergeable_state, checks_total, checks_passed, checks_failed, checks_running, review, in_queue, item_updated_at, read_at) " +
      "values ($1, $2, $3, 'main', $4, $5, 10, $6, $7, 0, 'none', false, $8, $8)",
    [number, "a".repeat(40), `claude/${number}`, state !== "dirty", failed ? "unstable" : state, 10 - failed, failed, NOON],
  );

/** A session of a connection named `label`, at work on `on`, last seen at `seen`. */
async function checkIn(db: Db, label: string, letter: string, on: number, seen: number, state = "working") {
  const { rows } = await db.query<{ id: string | number }>("insert into console.agent_connections (github_id, github_login, label, client_id) values ($1, $2, $3, 'client') returning id", [
    OWNER.id,
    OWNER.login,
    label,
  ]);
  await db.query("insert into console.agent_sessions (id, connection_id, started_at, last_seen_at, working_on, state, checked_in_at) values ($1, $2, $3, $3, $4, $5, $3)", [
    letter.repeat(43),
    Number(rows[0]?.id),
    new Date(seen),
    on,
    state,
  ]);
}

/** A plan waiting on `issue`, with its open card; the card's number. */
async function planWaiting(db: Db, issue: number): Promise<number> {
  const { rows: plan } = await db.query<{ id: string | number }>(
    "insert into console.agent_plans (issue, body, by_github_id, by_login, by_label) values ($1, 'The plan.', $2, $3, 'Account A') returning id",
    [issue, OWNER.id, OWNER.login],
  );
  const { rows } = await db.query<{ id: string | number }>(
    "insert into console.agent_cards (issue, by_github_id, by_login, by_label, plan_id, question, options, reason) values ($1, $2, $3, 'Account A', $4, 'Build it?', $5::jsonb, 'Because.') returning id",
    [issue, OWNER.id, OWNER.login, Number(plan[0]?.id), JSON.stringify([{ label: "Build", effect: "Builds.", recommended: true, builds: true }, { label: "Hold", effect: "Holds.", recommended: false, builds: false }])],
  );
  return Number(rows[0]?.id);
}

describe("where an issue stands", () => {
  const labels = (...names: string[]) => names.map((name) => ({ name, color: "" }));
  const open = (...names: string[]) => stateOf({ state: "open", state_reason: null, labels: labels(...names) });

  it("is read from the board's labels, and work under way is never hidden by a hold", () => {
    expect(open()).toBe("backlog");
    expect(open("P1", "area:chat")).toBe("backlog");
    expect(open("triage")).toBe("triage");
    expect(open("in-progress")).toBe("in_progress");
    expect(open("in-review", "in-progress")).toBe("in_review");
    // Parked takes an issue out of the backlog and out of triage, and nothing else.
    expect(open("parked")).toBe("parked");
    expect(open("parked", "triage")).toBe("parked");
    expect(open("parked", "in-progress")).toBe("in_progress");
  });

  it("is done or not planned once it is closed, whatever labels it kept", () => {
    expect(stateOf({ state: "closed", state_reason: "completed", labels: labels("in-progress") })).toBe("done");
    expect(stateOf({ state: "closed", state_reason: null, labels: [] })).toBe("done");
    expect(stateOf({ state: "closed", state_reason: "not_planned", labels: [] })).toBe("dropped");
    expect(stateOf({ state: "closed", state_reason: "duplicate", labels: [] })).toBe("dropped");
  });
});

describe("the issues board", () => {
  it("sorts every open issue into its section and leaves out pull requests, closed issues and the routines' own", async () => {
    const db = await copied([
      issue(1, { labelled: ["in-review"] }),
      issue(2, { labelled: ["in-progress"] }),
      issue(3),
      issue(4, { labelled: ["triage"] }),
      issue(5, { labelled: ["parked"] }),
      issue(6, { labelled: ["in-progress", "routine-state"] }),
      issue(7, closed("completed")),
      pull(8, { labelled: ["in-review"] }),
    ]);
    const board = await issueBoard(db);
    expect(board.copied).toBe(true);
    expect(board.readAt).toEqual(NOON);
    expect(board.sections.map((section) => [section.state, section.total, numbers(section.rows)])).toEqual([
      ["in_review", 1, [1]],
      ["in_progress", 1, [2]],
      ["backlog", 1, [3]],
      ["triage", 1, [4]],
      // Parked is counted among the others and listed only when asked for.
      ["parked", 1, []],
    ]);
    expect((await issueBoard(db, { show: "parked" })).sections.map((section) => [section.state, numbers(section.rows)])).toEqual([["parked", [5]]]);
  });

  it("says nothing is copied before the first issue arrives", async () => {
    const board = await issueBoard(await copied([], null));
    expect(board.copied).toBe(false);
    expect(board.readAt).toBeNull();
    expect(board.sections.every((section) => section.total === 0)).toBe(true);
  });

  it("reads each row's facts from the issue: priority, area, epic, who is on it, who asked, and the open pull request that closes it", async () => {
    const db = await copied([
      issue(10, { title: "[Epic] The console" }),
      issue(11, {
        title: "[human] Create the GitHub App",
        parent: 10,
        labelled: ["P2", "area:console", "area:infra", "incident", "claimed:account-b"],
        body: "Asked by: Paul, 2026-12-04",
        updated_at: "2026-12-04T16:35:00Z",
      }),
      issue(12, { parent: 10, assignees: [{ login: "octo-builder" }], labelled: ["human"] }),
      pull(40, { body: "Fixes #11" }),
      // A merged pull request no longer stands for the issue it closed.
      pull(41, { body: "Fixes #12", ...closed("completed"), pull_request: { merged_at: "2026-12-01T12:00:00Z" } }),
    ]);
    const rows = new Map((await issueBoard(db)).sections.flatMap((section) => section.rows).map((row) => [row.number, row]));
    expect(rows.get(10)).toMatchObject({ title: "The console", isEpic: true, epic: null, askedBy: "octo-author" });
    expect(rows.get(11)).toMatchObject({
      title: "Create the GitHub App",
      byHand: true,
      isEpic: false,
      priority: "P2",
      incident: true,
      areas: ["console", "infra"],
      epic: { number: 10, title: "The console" },
      assignees: [],
      claimedBy: "Account B",
      pull: 40,
      askedBy: "Paul",
      changedAt: new Date("2026-12-04T16:35:00Z"),
    });
    expect(rows.get(12)).toMatchObject({ byHand: true, assignees: ["octo-builder"], claimedBy: null, pull: null, priority: null });
  });

  it("puts an incident first in the backlog, then the most urgent, then the most recently changed", async () => {
    const db = await copied([
      issue(1, { labelled: ["P3"], updated_at: "2026-12-04T10:00:00Z" }),
      issue(2, { labelled: ["P1"], updated_at: "2026-12-01T10:00:00Z" }),
      issue(3, { updated_at: "2026-12-04T12:00:00Z" }),
      issue(4, { labelled: ["P1"], updated_at: "2026-12-03T10:00:00Z" }),
      issue(5, { labelled: ["P4", "incident"], updated_at: "2026-11-20T10:00:00Z" }),
    ]);
    expect(numbers((await issueBoard(db)).sections[2]?.rows ?? [])).toEqual([5, 4, 2, 1, 3]);
  });

  it("cuts a long section to a readable length, and says how many there are in all", async () => {
    const many = Array.from({ length: 30 }, (_, index) => issue(100 + index));
    const waiting = Array.from({ length: 12 }, (_, index) => issue(200 + index, { labelled: ["triage"] }));
    const db = await copied([...many, ...waiting, ...Array.from({ length: 205 }, (_, index) => issue(1000 + index, { labelled: ["parked"] }))]);
    const board = await issueBoard(db);
    expect(board.sections.map((section) => [section.state, section.total, section.rows.length])).toEqual([
      ["in_review", 0, 0],
      ["in_progress", 0, 0],
      ["backlog", 30, 25],
      ["triage", 12, 10],
      ["parked", 205, 0],
    ]);
    // Alone, a section runs to two hundred.
    expect((await issueBoard(db, { show: "backlog" })).sections[0]?.rows).toHaveLength(30);
    const parked = (await issueBoard(db, { show: "parked" })).sections[0];
    expect([parked?.total, parked?.rows.length]).toEqual([205, 200]);
  });

  it("narrows by priority, area, epic at any depth, who asked and who is on it", async () => {
    const db = await copied([
      issue(10, { title: "Epic: outer" }),
      issue(20, { title: "Inner", parent: 10 }),
      issue(21, { parent: 20, labelled: ["P1", "area:chat"], body: "Asked by: Paul" }),
      issue(22, { parent: 20, labelled: ["P2", "area:chat", "triage"], assignees: [{ login: "octo-builder" }] }),
      issue(30, { labelled: ["P1", "area:web", "parked"], body: "Asked by: Paul" }),
    ]);
    const kept = async (filter: Parameters<typeof issueBoard>[1]) =>
      numbers((await issueBoard(db, filter)).sections.flatMap((section) => section.rows)).sort((a, b) => a - b);
    expect(await kept({ priority: "P1" })).toEqual([21, 30]);
    expect(await kept({ area: "chat" })).toEqual([21, 22]);
    expect(await kept({ epic: 10 })).toEqual([20, 21, 22]);
    expect(await kept({ epic: 20, priority: "P2" })).toEqual([22]);
    expect(await kept({ askedBy: "Paul" })).toEqual([21, 30]);
    expect(await kept({ onIt: "octo-builder" })).toEqual([22]);
    expect(await kept({ onIt: "none", area: "chat" })).toEqual([21]);
    expect(await kept({ epic: 999 })).toEqual([]);
    // A narrowed board holds nothing back: parked issues that match are listed.
    expect((await issueBoard(db, { epic: 10 })).epicTitle).toBe("outer");
  });

  it("counts an agent account's claim as someone being on it, in the column, the filter and its choices", async () => {
    const db = await copied([
      issue(50, { labelled: ["claimed:account-b"] }),
      issue(51, { labelled: ["claimed:account-b"], assignees: [{ login: "octo-builder" }] }),
      issue(52),
    ]);
    const kept = async (onIt: string) => numbers((await issueBoard(db, { onIt })).sections.flatMap((section) => section.rows)).sort((a, b) => a - b);
    expect(await kept("none")).toEqual([52]);
    expect(await kept("Account B")).toEqual([50]);
    expect(await kept("octo-builder")).toEqual([51]);
    expect((await issueBoard(db)).choices.onIt).toEqual(["Account B", "octo-builder"]);
    expect(await item(db, 50)).toMatchObject({ claimedBy: "Account B", assignees: [] });
  });

  it("works the names out again once the copy has read GitHub again", async () => {
    const paul = (number: number) => issue(number, { user: { login: "octo-owner" }, body: "Asked by: Paul" });
    const db = await copied([...Array.from({ length: 9 }, (_, index) => paul(100 + index)), issue(121, { user: { login: "octo-owner" } })]);
    const askedBy = async () => (await item(db, 121))?.askedBy;
    // Nine are too few to tell.
    expect(await askedBy()).toBe("octo-owner");
    await storeItems(db, [paul(109)], NOON);
    await db.query("update console.github_sync set last_read_at = $1", [new Date(NOON.getTime() + 300_000)]);
    expect(await askedBy()).toBe("Paul");
  });

  it("calls an account by the name most of its issues give, so one person is not listed twice", async () => {
    // Twelve issues one account opened: ten name Paul, one names Shawn, one names nobody.
    const mine = Array.from({ length: 10 }, (_, index) => issue(100 + index, { user: { login: "octo-owner" }, body: "Asked by: Paul" }));
    const db = await copied([
      ...mine,
      issue(120, { user: { login: "octo-owner" }, body: "Asked by: Shawn" }),
      issue(121, { user: { login: "octo-owner" } }),
      // An account with too few to tell keeps its login.
      issue(130, { user: { login: "octo-guest" } }),
      issue(131, { user: { login: "octo-guest" }, body: "Asked by: Winston" }),
      pull(140, { user: { login: "octo-owner" } }),
    ]);
    const board = await issueBoard(db);
    const asked = new Map(board.sections.flatMap((section) => section.rows).map((row) => [row.number, row.askedBy]));
    expect(asked.get(121)).toBe("Paul");
    expect(asked.get(120)).toBe("Shawn");
    expect(asked.get(130)).toBe("octo-guest");
    expect(board.choices.askedBy).toEqual(["Paul", "octo-guest", "Shawn", "Winston"]);
    expect((await pullBoard(db, NOON)).open[0]).toMatchObject({ number: 140, author: "octo-owner", askedBy: "Paul" });
    // Its own page does not say the owner opened it "for" the owner.
    expect(await item(db, 121)).toMatchObject({ author: "octo-owner", askedBy: "Paul", askedByAuthor: true });
    expect(await item(db, 120)).toMatchObject({ askedBy: "Shawn", askedByAuthor: false });
  });

  it("offers the areas, epics and people the open issues use most", async () => {
    const db = await copied([
      issue(10, { title: "[Epic] Chat" }),
      issue(11, { parent: 10, labelled: ["area:chat"], body: "Asked by: Paul", assignees: [{ login: "octo-builder" }] }),
      issue(12, { parent: 10, labelled: ["area:chat", "area:web"], body: "Asked by: Paul" }),
      issue(13, { labelled: ["area:web"], ...closed("completed") }),
    ]);
    expect((await issueBoard(db)).choices).toEqual({
      areas: ["chat", "web"],
      epics: [{ number: 10, title: "Chat" }],
      askedBy: ["Paul", "octo-author"],
      onIt: ["octo-builder"],
    });
  });

  it("reads only a filter it knows from an address", () => {
    const read = (query: string) => parseFilter(new URLSearchParams(query));
    expect(read("priority=P1&area=chat&epic=6608&asked=Paul&on=none&show=triage")).toEqual({
      priority: "P1",
      area: "chat",
      epic: 6608,
      askedBy: "Paul",
      onIt: "none",
      show: "triage",
    });
    expect(read("priority=P9&epic=abc&show=everything&other=1")).toEqual({});
    expect(read(`area=${"x".repeat(200)}`).area).toHaveLength(60);
  });
});

describe("the roadmap", () => {
  const SINCE = NOON.getTime() - ACTIVE_DAYS * 86_400_000;
  const at = (ms: number) => new Date(ms).toISOString();
  /** An epic whose one issue closed `ago` minutes before NOON, so whether it is active turns on that one close. */
  const closedUnder = (epic: number, ago: number) => [issue(epic, { title: `[Epic] Epic ${epic}` }), issue(epic + 1, { parent: epic, ...closed("completed", at(NOON.getTime() - ago * 60_000)) })];

  it("is active when an issue under it closed in the last seven days, quiet a minute past that, and leaves out what is parked", async () => {
    const db = await copied([
      ...closedUnder(10, 60),
      // Seven days and one minute ago: quiet, idle since that close.
      issue(20, { title: "Epic 20" }),
      issue(21, { parent: 20, ...closed("completed", at(SINCE - 60_000)) }),
      issue(22, { parent: 20 }),
      // Seven days less a minute ago: still active.
      ...closedUnder(30, ACTIVE_DAYS * 24 * 60 - 1),
      // Parked by its owner: on neither list, however much moved.
      issue(40, { title: "Parked", labelled: ["parked"] }),
      issue(41, { parent: 40, ...closed("completed", at(NOON.getTime() - 60_000)) }),
      // A finished epic, listed under Finished.
      issue(50, { title: "[Epic] Done", ...closed("completed", "2026-11-02T12:00:00Z") }),
      issue(51, { parent: 50, ...closed("completed", "2026-11-01T12:00:00Z") }),
      // A loop in the copy catches nothing.
      issue(60, { parent: 61 }),
      issue(61, { parent: 60 }),
    ]);
    const map = await roadmap(db, NOON);
    expect(numbers(map.active)).toEqual([10, 30]);
    expect(numbers(map.quiet)).toEqual([20]);
    expect(map.quiet[0]?.lastMovedAt).toEqual(new Date(SINCE - 60_000));
    expect(map.finished.map((epic) => [epic.number, epic.title])).toEqual([[50, "Done"]]);
    expect([map.activeTotal, map.quietTotal, map.finishedTotal]).toEqual([2, 1, 1]);
    expect(map.active[0]).toMatchObject({ title: "Epic 10", moved: 1, counts: { done: 1, total: 1 }, thisWeek: 1 });
  });

  it("counts a pull request opened, pushed or merged, and an agent's check-in, as moving", async () => {
    const db = await copied([
      issue(10, { title: "Pull opened" }),
      issue(11, { parent: 10 }),
      pull(12, { body: "Fixes #11", created_at: at(NOON.getTime() - 3_600_000), updated_at: at(NOON.getTime() - 3_600_000) }),
      issue(20, { title: "Checked in on" }),
      issue(21, { parent: 20 }),
      issue(30, { title: "Pull older than the week" }),
      issue(31, { parent: 30 }),
      pull(32, { body: "Fixes #31", created_at: at(SINCE - 3_600_000), updated_at: at(SINCE - 60_000) }),
    ]);
    await checkIn(db, "Account A", "a", 21, NOON.getTime() - 3_600_000);
    const map = await roadmap(db, NOON);
    expect(numbers(map.active).sort()).toEqual([10, 20]);
    expect(numbers(map.quiet)).toEqual([30]);
    const checked = map.active.find((epic) => epic.number === 20);
    expect(checked?.agents).toEqual(["Account A"]);
    expect(map.tiles.agents).toEqual(["Account A"]);
    expect(map.active.find((epic) => epic.number === 10)?.pulls).toBe(1);
  });

  it("picks the next step: a pull request ready to land, then a plan waiting, then one to fix, then the first issue ready to start", async () => {
    const recent = at(NOON.getTime() - 3_600_000);
    const db = await copied([
      // A ready pull request beats a plan waiting.
      issue(100, { title: "Queue" }),
      issue(101, { parent: 100 }),
      pull(102, { body: "Fixes #101", updated_at: recent }),
      issue(103, { parent: 100, labelled: ["P1"] }),
      // A plan waiting beats a pull request to fix.
      issue(110, { title: "Review" }),
      issue(111, { parent: 110, labelled: ["P2"] }),
      issue(112, { parent: 110 }),
      pull(113, { body: "Fixes #112", updated_at: recent }),
      // A failed check, and an issue that could be started.
      issue(120, { title: "Fix" }),
      issue(121, { parent: 120 }),
      pull(122, { body: "Fixes #121", updated_at: recent }),
      issue(123, { parent: 120, labelled: ["P1"] }),
      // Only #138 can be started: the rest are held, taken or waiting, and #131 is only P2.
      issue(130, { title: "Start" }),
      issue(131, { parent: 130, labelled: ["P2"] }),
      issue(132, { parent: 130, labelled: ["P1", "claimed:account-a"] }),
      issue(133, { parent: 130, labelled: ["P1"], assignees: [{ login: "octo-owner" }] }),
      issue(134, { parent: 130, labelled: ["P1", "parked"] }),
      issue(135, { parent: 130, labelled: ["P1"] }),
      issue(136, { parent: 130, labelled: ["P1"], title: "[human] Do it by hand" }),
      issue(137, { parent: 130, labelled: ["P1", "incident"] }),
      issue(139, { parent: 130, labelled: ["P1", "triage"] }),
      issue(138, { parent: 130, labelled: ["P1"] }),
      // Its pull request is open, though neither ready nor stopped: the work is under way.
      issue(124, { parent: 130, labelled: ["P1"] }),
      pull(142, { body: "Fixes #124", draft: true }),
      // An agent started on it a minute ago and has not checked in yet.
      issue(125, { parent: 130, labelled: ["P1"] }),
      // Its agent said it is done: nobody is on it now, and as the lowest free P1 it is the one to start.
      issue(126, { parent: 130, labelled: ["P1"], title: "The one to start" }),
      issue(145, { parent: 130, labelled: ["P1"] }),
      issue(141, { parent: 130, ...closed("completed", recent) }),
      // Nothing left to start.
      issue(150, { title: "Nothing" }),
      issue(151, { parent: 150, labelled: ["in-progress"] }),
      issue(152, { parent: 150, ...closed("completed", recent) }),
    ]);
    await details(db, 102, {});
    await details(db, 113, { state: "dirty" });
    await details(db, 122, { failed: 2 });
    const card = await planWaiting(db, 111);
    await planWaiting(db, 103);
    await checkIn(db, "Account B", "b", 135, NOON.getTime() - 60_000);
    await checkIn(db, "Account C", "c", 126, NOON.getTime() - 120_000, "done");
    await db.query(
      "insert into console.agent_starts (account_github_id, account_login, account_label, kind, issue, by_github_id, by_login, outcome, created_at) values ($1, $2, 'Account A', 'plan', 125, $1, $2, 'started', $3)",
      [OWNER.id, OWNER.login, new Date(NOON.getTime() - 60_000)],
    );
    const map = await roadmap(db, NOON);
    const next = Object.fromEntries(map.active.map((epic) => [epic.number, epic.next]));
    expect(next[100]).toEqual({ kind: "queue", pulls: [102] });
    expect(next[110]).toMatchObject({ kind: "review", issue: 111, card });
    expect(next[120]).toEqual({ kind: "fix", pull: 122, why: "#122: 2 of 10 checks failed" });
    expect(next[130]).toEqual({ kind: "start", issue: 126, title: "The one to start", why: "first free step in the epic's order" });
    // An agent that said it is done is not on the epic.
    expect(map.active.find((epic) => epic.number === 130)?.agents).toEqual(["Account B"]);
    expect(next[150]).toEqual({ kind: "none" });
    // A pull request to fix is its card's Next, not Stuck: Stuck is stalled claims alone (#7173, stalls.spec.ts).
    expect(map.active.find((epic) => epic.number === 110)?.stuck).toBe(0);
    expect(map.tiles).toMatchObject({ ready: [102], stuck: 0 });
    expect(map.tiles).not.toHaveProperty("firstStuckPull");

    // Once that plan's build is in the start queue (#7187), nothing on the epic waits for a person's review, and the
    // issue is still not offered as free to start.
    await db.query("update console.agent_cards set state = 'answered', answered_by_login = $2, answered_at = $3 where id = $1", [card, OWNER.login, NOON]);
    await db.query("insert into console.agent_queue (kind, issue, plan_id, by_github_id, by_login, position, state) select 'build', 111, plan_id, $2, $3, 0, 'waiting' from console.agent_cards where id = $1", [card, OWNER.id, OWNER.login]);
    const after = (await roadmap(db, NOON)).active.find((epic) => epic.number === 110)?.next;
    expect(after?.kind).not.toBe("review");
    expect(after).not.toMatchObject({ kind: "start", issue: 111 });
  });

  it("offers the first free step of the earliest stage, in sub-issue order, never one still blocked (#7181)", async () => {
    const recent = at(NOON.getTime() - 3_600_000);
    const db = await copied([
      // #6440's shape: Stage 1 is done, Stage 2's steps were filed later than Stage 5's flip, and the flip waits for them.
      issue(200, { title: "[Epic] Cutover" }),
      issue(201, { title: "Stage 1", parent: 200 }),
      issue(209, { parent: 201, ...closed("completed", recent) }),
      issue(202, { title: "Stage 2", parent: 200 }),
      issue(220, { parent: 202, labelled: ["P1", "claimed:account-a"] }),
      issue(221, { parent: 202, title: "First free step of Stage 2" }),
      issue(222, { parent: 202, labelled: ["P1"] }),
      issue(203, { title: "Stage 5", parent: 200 }),
      issue(204, { parent: 203, labelled: ["P1"], title: "The flip", body: "Asked by: Paul\n\n**Blocked by** #220, #221 and #222." }),
    ]);
    // GitHub's sub-issue order (github-copy.ts `readOrder`): the stages as #6440 lists them, and Stage 2's steps.
    const place = (pairs: [number, number][]) => Promise.all(pairs.map(([number, at]) => db.query("update console.github_items set sub_position = $2 where number = $1", [number, at])));
    // Stage 2's steps listed out of number order: #222 first, then #221; #220 (claimed) is placed last.
    await place([[201, 1], [202, 2], [203, 3], [222, 1], [221, 2], [220, 3]]);
    const next = async (epic: number) => {
      const map = await roadmap(db, NOON, { all: true });
      return [...map.active, ...map.quiet].find((one) => one.number === epic)?.next;
    };
    // Sub-issue order beats priority and number: #222 is listed first, ahead of the flip's lower number and its stage.
    expect(await next(200)).toMatchObject({ kind: "start", issue: 222, why: "first free step under Stage 2 (#202)" });
    await db.query("update console.github_items set labels = '[{\"name\":\"in-progress\",\"color\":\"\"}]'::jsonb where number = 222");
    // A step whose place is not read yet comes after every placed one, whatever its priority or number.
    await db.query("update console.github_items set sub_position = null, labels = '[{\"name\":\"P0\",\"color\":\"\"}]'::jsonb where number = 220");
    expect(await next(200)).toEqual({ kind: "start", issue: 221, title: "First free step of Stage 2", why: "first free step under Stage 2 (#202)" });
    await db.query("update console.github_items set labels = '[{\"name\":\"claimed:account-a\",\"color\":\"\"}]'::jsonb where number = 220");
    await db.query("update console.github_items set labels = '[{\"name\":\"in-progress\",\"color\":\"\"}]'::jsonb where number = 221");
    // Every free step is blocked: the first is said, with what blocks it, in place of a start.
    expect(await next(200)).toEqual({ kind: "blocked", issue: 204, title: "The flip", blockedBy: [220, 221, 222] });
    // A closed blocker unblocks; one still open keeps it blocked.
    await db.query("update console.github_items set state = 'closed', state_reason = 'completed', closed_at = $1 where number in (220, 221)", [NOON]);
    expect(await next(200)).toMatchObject({ kind: "blocked", issue: 204, blockedBy: [222] });
    await db.query("update console.github_items set state = 'closed', state_reason = 'completed', closed_at = $1 where number = 222", [NOON]);
    expect(await next(200)).toEqual({ kind: "start", issue: 204, title: "The flip", why: "first free step under Stage 5 (#203)" });
  });

  it("is blocked by a dependency link and by an After #N title as by a Blocked by line (#7181)", async () => {
    const db = await copied([
      issue(300, { title: "[Epic] Links" }),
      issue(301, { parent: 300, labelled: ["P1"] }),
      issue(302, { parent: 300, labelled: ["P2"] }),
      issue(310, { title: "[Epic] After" }),
      issue(311, { parent: 310, labelled: ["P1"], title: "After #312: the second half" }),
      issue(312, { parent: 310, labelled: ["P2"] }),
      // Blocked from outside the epic, by an issue the copy holds open.
      issue(320, { title: "[Epic] Outside" }),
      issue(321, { parent: 320, body: "Blocked by #399" }),
      issue(399, {}),
      // A number the copy does not hold blocks nothing.
      issue(330, { title: "[Epic] Unknown" }),
      issue(331, { parent: 330, body: "Blocked by #98765" }),
      // A stage that is blocked holds every step under it, though the steps name no blocker of their own.
      issue(340, { title: "[Epic] Stages" }),
      issue(341, { parent: 340, title: "Stage A" }),
      issue(342, { parent: 341, labelled: ["in-progress"] }),
      issue(343, { parent: 340, title: "After #341: Stage B" }),
      issue(345, { parent: 343, labelled: ["P1"] }),
      issue(344, { parent: 340 }),
    ]);
    await db.query("update console.github_items set blocked_by = '[302]'::jsonb where number = 301");
    const map = await roadmap(db, NOON, { all: true });
    const next = Object.fromEntries([...map.active, ...map.quiet].map((epic) => [epic.number, epic.next]));
    expect(next[300]).toMatchObject({ kind: "start", issue: 302 });
    expect(next[310]).toMatchObject({ kind: "start", issue: 312 });
    expect(next[320]).toEqual({ kind: "blocked", issue: 321, title: "Issue 321", blockedBy: [399] });
    expect(next[330]).toMatchObject({ kind: "start", issue: 331 });
    expect(next[340]).toMatchObject({ kind: "start", issue: 344 });
    expect((await item(db, 301))?.blockedBy).toEqual([302]);
    expect((await item(db, 311))?.blockedBy).toEqual([312]);
    await db.query("update console.github_items set state = 'closed', state_reason = 'completed', closed_at = $1 where number in (302, 312)", [NOON]);
    const after = await roadmap(db, NOON, { all: true });
    const then = Object.fromEntries([...after.active, ...after.quiet].map((epic) => [epic.number, epic.next]));
    expect(then[300]).toMatchObject({ kind: "start", issue: 301 });
    expect(then[310]).toMatchObject({ kind: "start", issue: 311 });
    expect((await item(db, 301))?.blockedBy).toEqual([]);
  });

  it("draws at most 12 cards and 20 quiet rows unless all are asked for, and holds 500 issues under one epic", async () => {
    const items = [];
    for (let n = 0; n < 15; n++) items.push(...closedUnder(1000 + n * 10, 60 + n));
    for (let n = 0; n < 25; n++) items.push(issue(2000 + n * 10, { title: `Quiet ${n}` }), issue(2001 + n * 10, { parent: 2000 + n * 10 }));
    items.push(issue(5000, { title: "Big" }));
    for (let n = 1; n <= 500; n++) items.push(issue(5000 + n, { parent: 5000, ...(n <= 200 ? closed("completed", at(NOON.getTime() - (n % 14) * 86_400_000 - 60_000)) : {}) }));
    const db = await copied(items);
    const cut = await roadmap(db, NOON);
    expect([cut.active.length, cut.activeTotal, cut.quiet.length, cut.quietTotal]).toEqual([12, 16, 20, 25]);
    const whole = await roadmap(db, NOON, { all: true });
    expect([whole.active.length, whole.quiet.length]).toEqual([16, 25]);
    const big = whole.active.find((epic) => epic.number === 5000);
    expect(big?.counts).toEqual({ done: 200, review: 0, building: 0, ready: 300, total: 500 });
    expect(big?.finished).toHaveLength(SPARK_DAYS);
    expect(big?.finished.reduce((sum, day) => sum + day.value, 0)).toBe(200);
    // Most moved first.
    expect(whole.active[0]?.number).toBe(5000);
  });
});

describe("the pull requests board", () => {
  it("is what is open and what is a draft, and counts what merged in the last seven days", async () => {
    const merged = (at: string) => ({ ...closed("completed", at), pull_request: { merged_at: at } });
    const db = await copied([
      issue(5, { body: "Asked by: Shawn" }),
      pull(40, { body: "Fixes #5", updated_at: "2026-12-04T16:00:00Z" }),
      pull(41, { body: "_Requested by **Paul** · [project thread](https://example.test)_\n\nFixes #5", updated_at: "2026-12-04T15:00:00Z" }),
      pull(42, { draft: true }),
      pull(43, merged("2026-12-03T12:00:00Z")),
      pull(44, merged("2026-11-20T12:00:00Z")),
      pull(45, { ...closed("completed") }),
    ]);
    const board = await pullBoard(db, NOON);
    expect(numbers(board.open)).toEqual([40, 41]);
    expect(numbers(board.drafts)).toEqual([42]);
    expect(board.mergedTotal).toBe(1);
    // Who wanted it: the name its own body gives, else whoever asked for the issue it closes, else its author.
    expect(board.open.map((row) => [row.closes, row.askedBy])).toEqual([
      [[5], "Shawn"],
      [[5], "Paul"],
    ]);
    expect(board.drafts[0]).toMatchObject({ askedBy: "octo-author", closes: [] });
  });

  it("counts every merge of a busy week", async () => {
    const db = await copied(
      Array.from({ length: 34 }, (_, index) => {
        const at = new Date(NOON.getTime() - (index + 1) * 3_600_000).toISOString();
        return pull(100 + index, { ...closed("completed", at), pull_request: { merged_at: at } });
      }),
    );
    const board = await pullBoard(db, NOON);
    expect(board.mergedTotal).toBe(34);
  });

  it("groups the open ones into the Pull requests page's four tabs, a draft last in Open (#7182)", async () => {
    const db = await copied([pull(50), pull(51), pull(52), pull(53), pull(54, { draft: true }), pull(55)]);
    await details(db, 50, {});
    await details(db, 51, { failed: 2 });
    await details(db, 52, { state: "dirty" });
    await details(db, 53, { state: "behind" });
    const groups = pullGroups(await pullBoard(db, NOON));
    expect(Object.keys(groups)).toEqual(["ready_to_merge", "merge_queue", "needs_fix", "open"]);
    expect(numbers(groups.ready_to_merge)).toEqual([50]);
    expect(numbers(groups.merge_queue)).toEqual([]);
    expect(numbers(groups.needs_fix).sort()).toEqual([51, 52]);
    // Behind main only waits, as does one not read yet; the draft comes after them.
    expect(numbers(groups.open.slice(0, 2)).sort()).toEqual([53, 55]);
    expect(groups.open[2]).toMatchObject({ number: 54, state: "draft" });
  });
});

describe("one issue or pull request", () => {
  it("is an issue with its epic, the issues under it and the pull requests that close it", async () => {
    const db = await copied([
      issue(10, { title: "[Epic] The console", labelled: ["P2", "area:console", "in-progress"], body: "Asked by: Paul", comments: 2 }),
      issue(11, { parent: 10, ...closed("completed") }),
      issue(12, { parent: 10, labelled: ["in-review"] }),
      issue(13, { parent: 10 }),
      pull(40, { body: "Fixes #12" }),
      pull(41, { body: "Fixes #12", ...closed("completed"), pull_request: { merged_at: "2026-12-01T12:00:00Z" } }),
    ]);
    expect(await item(db, 10)).toMatchObject({
      isPull: false,
      title: "The console",
      state: "in_progress",
      askedBy: "Paul",
      author: "octo-author",
      priority: "P2",
      labels: ["area:console", "in-progress"],
      comments: 2,
      epic: null,
      children: [
        { number: 12, state: "in_review" },
        { number: 13, state: "backlog" },
        { number: 11, state: "done" },
      ],
      linked: [],
    });
    expect(await item(db, 12)).toMatchObject({
      epic: { number: 10, title: "The console", isPull: false },
      linked: [
        { number: 41, isPull: true, state: "merged" },
        { number: 40, isPull: true, state: "open" },
      ],
    });
    expect(await item(db, 999)).toBeNull();
  });

  it("is a pull request with the issues it closes, asked for by whoever asked for those", async () => {
    const db = await copied([issue(5, { body: "Asked by: Shawn" }), pull(40, { body: "Fixes #5 and fixes #6", draft: true })]);
    expect(await item(db, 40)).toMatchObject({ isPull: true, state: "draft", askedBy: "Shawn", linked: [{ number: 5, isPull: false, state: "backlog" }], children: [] });
  });

  it("names the same person on a pull request's page as in the list: whoever asked for the first issue its body names", async () => {
    const db = await copied([issue(10, { body: "Asked by: Paul" }), issue(20, { body: "Asked by: Shawn" }), pull(41, { body: "Fixes #20, fixes #10" })]);
    expect((await pullBoard(db, NOON)).open[0]).toMatchObject({ number: 41, askedBy: "Shawn" });
    expect(await item(db, 41)).toMatchObject({ askedBy: "Shawn", askedByAuthor: false });
  });
});

describe("find", () => {
  const items = [
    issue(12, { title: "Sign-in page for the console" }),
    issue(13, { title: "Console health page", ...closed("completed") }),
    pull(14, { title: "The console's sign-in page" }),
    issue(15, { title: "100% of members_seen" }),
    issue(16, { title: "Page 12 of the guide", updated_at: "2026-12-04T16:30:00Z" }),
  ];

  it("matches every word in a title, in any order and any case, open ones first", async () => {
    const db = await copied(items);
    expect(numbers(await find(db, "console page"))).toEqual([12, 14, 13]);
    expect(numbers(await find(db, "PAGE sign-in"))).toEqual([12, 14]);
    expect(numbers(await find(db, "console page", "pulls"))).toEqual([14]);
    expect(numbers(await find(db, "console page", "issues"))).toEqual([12, 13]);
    expect(numbers(await find(db, "console page", "all", 1))).toEqual([12]);
    expect(await find(db, "   ")).toEqual([]);
    expect(await find(db, "no such words")).toEqual([]);
  });

  it("finds an item by its number, ahead of a title that only mentions it", async () => {
    const db = await copied(items);
    expect(numbers(await find(db, "12"))).toEqual([12, 16]);
    expect(numbers(await find(db, "#14"))).toEqual([14]);
  });

  it("reads a percent sign and an underscore as themselves", async () => {
    const db = await copied(items);
    expect(numbers(await find(db, "100%"))).toEqual([15]);
    expect(numbers(await find(db, "members_seen"))).toEqual([15]);
    expect(numbers(await find(db, "%"))).toEqual([15]);
    expect(numbers(await find(db, "_"))).toEqual([15]);
  });
});

describe("the Work pages", () => {
  const board = [
    issue(10, { title: "[Epic] The console" }),
    issue(11, {
      title: "Sign-in page",
      parent: 10,
      labelled: ["in-review", "P2"],
      body: "Asked by: Paul, 2026-12-04\n\nMore.",
      assignees: [{ login: "octo-builder" }],
      updated_at: "2026-12-04T16:35:00Z",
    }),
    issue(12, { title: "Health page", labelled: ["in-progress", "claimed:account-b"], updated_at: "2026-12-03T15:00:00Z" }),
    issue(13, { title: "Push is failing", labelled: ["triage", "incident"] }),
    issue(14, { title: '<script>alert("x")</script>', labelled: ["P1"], body: "Asked by: <b>someone</b>" }),
    pull(40, { title: "Sign-in", body: "Sign-in.\n\nFixes #11" }),
  ];

  /** All issues' read (#7181): the Roadmap's fourth tab, which was Issues' own page. */
  const allIssues = async (page: (path: string) => Promise<{ html: string }>, query = "") => JSON.parse((await page(`/roadmap/issues.json${query}`)).html) as IssuesData;
  const rowsOf = (data: IssuesData, key: string) => data.sections.find((section) => section.key === key);

  it("list the tracker by state, and every row opens in the console", async () => {
    const { page } = await signedIn(board);
    const data = await allIssues(page);
    expect(data.sections.map((section) => [section.word, section.total])).toEqual([
      ["In review", "1"],
      ["In progress", "1"],
      ["Backlog", "2"],
      ["Triage", "1"],
      ["Parked", "0"],
    ]);
    expect(rowsOf(data, "in_review")?.rows[0]).toEqual({
      number: 11,
      title: "Sign-in page",
      href: "/issues/11",
      symbol: expect.any(String),
      word: "In review",
      chips: [{ words: "High", bad: false }],
      epic: { words: "The console", none: false },
      on: { words: "octo-builder", none: false },
      pull: { words: "#40", none: false },
      askedBy: "Paul",
      changed: "25m ago",
    });
    // Nobody is assigned, so the agent account that claimed it stands in.
    expect(rowsOf(data, "in_progress")?.rows[0]).toMatchObject({ number: 12, on: { words: "Account B", none: false }, pull: { words: "None", none: true }, changed: "Yesterday" });
    expect(rowsOf(data, "backlog")?.rows.find((row) => row.number === 10)).toMatchObject({ chips: [{ words: "Epic", bad: false }], epic: { words: "None", none: true }, on: { words: "No one yet", none: true } });
    expect(rowsOf(data, "triage")?.rows[0]?.chips).toEqual([{ words: "Incident", bad: true }]);
    expect(data.copiedAt).toBe("Copied from GitHub just now");
    // Every row opens inside the console.
    expect(data.sections.flatMap((section) => section.rows.map((row) => row.href)).every((href) => /^\/issues\/\d+$/.test(href))).toBe(true);
  });

  it("write nothing a title or a name carries into a page, and hand it over as text", async () => {
    const { page } = await signedIn(board);
    // An issue's and a pull request's pages are React pages (#7400): the address answers the shell, which carries nothing of the item.
    for (const path of ["/issues/14", "/pulls/40"]) {
      const { status, html } = await page(path);
      expect([path, status]).toEqual([path, 200]);
      expect(html).not.toContain("<script>alert");
      expect(html).not.toContain("<b>someone</b>");
      // The content security policy would drop both; a page that needs one is broken.
      expect(html).not.toMatch(/\sstyle=/);
      expect(html).not.toMatch(/\son[a-z]+=/);
      expect([...html.matchAll(/<script[^>]*>/g)].map((match) => match[0])).toEqual([`<script type="module" src="${WEB.script.path}">`]);
    }
    // Their reads are the server's JSON, which React draws as text.
    const read = JSON.parse((await page("/issues/14.json")).html) as ItemData;
    expect(read.title).toBe('<script>alert("x")</script>');
    expect(read.details.find((detail) => detail.label === "Asked by")).toMatchObject({ kind: "people", people: [{ name: "<b>someone</b>", agent: false }] });
    // All issues is drawn by React, which draws a title as text.
    expect(rowsOf(await allIssues(page), "backlog")?.rows.find((row) => row.number === 14)).toMatchObject({ title: '<script>alert("x")</script>', askedBy: "<b>someone</b>" });
  });

  it("narrow from the filter menu, and each filter in force takes itself off", async () => {
    const { page } = await signedIn(board);
    const data = await allIssues(page, "?priority=P2&epic=10");
    expect(rowsOf(data, "in_review")?.total).toBe("1");
    expect([rowsOf(data, "backlog")?.total, rowsOf(data, "backlog")?.empty]).toEqual(["0", "Nothing is waiting in the backlog."]);
    expect(data.chips).toEqual([
      { label: "High", href: "/roadmap?tab=issues&epic=10" },
      { label: "The console", href: "/roadmap?tab=issues&priority=P2" },
    ]);
    expect(data.clear).toBe("/roadmap?tab=issues");
    // In the menu, the chosen priority is marked and choosing it again takes it off; another one replaces it.
    const priority = data.menu.find((group) => group.title === "Priority")?.choices;
    expect(priority?.find((choice) => choice.label === "High")).toEqual({ label: "High", on: true, href: "/roadmap?tab=issues&epic=10" });
    expect(priority?.find((choice) => choice.label === "Urgent")).toEqual({ label: "Urgent", on: false, href: "/roadmap?tab=issues&priority=P1&epic=10" });
  });

  it("hold Parked back to its count, a heading with nothing under it, until it is opened alone", async () => {
    const { page } = await signedIn([issue(100, { labelled: ["parked"] }), issue(101, { labelled: ["parked"] })]);
    expect(rowsOf(await allIssues(page), "parked")).toMatchObject({ total: "2", rows: [], headOnly: true, more: { words: "Show all 2", href: "/roadmap?tab=issues&show=parked" } });
    expect(rowsOf(await allIssues(page, "?show=parked"), "parked")).toMatchObject({ total: "2", headOnly: false, more: null });
  });

  it("draw an issue's page under the Roadmap, whose All issues tab its Back goes to (#7181)", async () => {
    const { page } = await signedIn(board);
    // The read says where Back goes when nothing of the app is before it: All issues for an issue, Work for a pull request (#7420).
    expect((JSON.parse((await page("/issues/11.json")).html) as ItemData).home).toBe("/roadmap?tab=issues");
    expect((JSON.parse((await page("/pulls/40.json")).html) as ItemData).home).toBe("/work");
  });

  it("offer the whole of a section that was cut", async () => {
    const { page } = await signedIn(Array.from({ length: 30 }, (_, index) => issue(100 + index)));
    const cut = rowsOf(await allIssues(page), "backlog");
    expect([cut?.total, cut?.more]).toEqual(["30", { words: "Show all 30", href: "/roadmap?tab=issues&show=backlog" }]);
    const whole = await allIssues(page, "?show=backlog");
    // No Triage section: only its view link, with its number (#7076).
    expect(whole.sections.map((section) => section.key)).toEqual(["backlog"]);
    expect(whole.allSections).toBe("/roadmap?tab=issues");
    expect(whole.sections[0]?.rows).toHaveLength(30);
  });

  it("say so when nothing has been copied yet, on every tab", async () => {
    const { db, page } = await signedIn([]);
    await db.query("update console.github_sync set last_read_at = null");
    // Work is a React page (#7420): its read says the same, and the page draws it.
    expect(JSON.parse((await page("/work.json")).html)).toMatchObject({ synced: "Not copied from GitHub yet" });
    const all = await allIssues(page);
    expect([all.copied, all.notCopied, all.copiedAt]).toEqual([false, "Nothing has been copied from GitHub yet. Health says why.", "Not copied from GitHub yet"]);
    // The Roadmap is a React page (#7181): its read says so, and the page draws it in place of the epics.
    const roadmap = JSON.parse((await page("/roadmap.json")).html) as RoadmapData;
    expect([roadmap.copied, roadmap.notCopied]).toEqual([false, "Nothing has been copied from GitHub yet. Health says why."]);
  });

  it("draw the roadmap as tabs, four tiles and a card per active epic with its Next button", async () => {
    const recent = "2026-12-03T17:00:00Z";
    const { db, page } = await signedIn([
      issue(10, { title: "[Epic] The console" }),
      issue(11, { title: "Sign-in page", parent: 10, labelled: ["P1"] }),
      issue(12, { parent: 10, ...closed("completed", recent) }),
      issue(13, { parent: 10, ...closed("not_planned") }),
      issue(20, { title: "Landing" }),
      issue(21, { parent: 20 }),
      pull(22, { body: "Fixes #21", updated_at: recent }),
      issue(30, { title: "Plans" }),
      issue(31, { parent: 30, ...closed("completed", recent) }),
      issue(32, { parent: 30 }),
      issue(40, { title: "Broken" }),
      issue(41, { parent: 40 }),
      pull(42, { body: "Fixes #41", updated_at: recent }),
      issue(50, { title: "Asleep" }),
      issue(51, { parent: 50, labelled: ["P2"] }),
      issue(70, { title: "Two ready" }),
      issue(71, { parent: 70 }),
      issue(72, { parent: 70 }),
      pull(73, { body: "Fixes #71", updated_at: recent }),
      pull(74, { body: "Fixes #72", updated_at: recent }),
      issue(60, { title: "Long finished", ...closed("completed", "2026-09-02T12:00:00Z") }),
      issue(61, { parent: 60, ...closed("completed", "2026-09-02T12:00:00Z") }),
    ]);
    await details(db, 22, {});
    await details(db, 42, { state: "dirty" });
    await details(db, 73, {});
    await details(db, 74, {});
    const card = await planWaiting(db, 32);
    const read = async (query = "") => JSON.parse((await page(`/roadmap.json${query}`)).html) as RoadmapData;
    const data = await read();
    expect(data.tabs).toEqual([
      { tab: "active", word: "Active", count: 5 },
      { tab: "quiet", word: "Idle", count: 1 },
      { tab: "finished", word: "Finished", count: 1 },
      { tab: "issues", word: "All issues", count: null },
    ]);
    // Every tile is drawn, a 0 as well as the rest. Ready to merge leads to Work; Stuck has nothing to open.
    expect([data.tiles.moving.value, data.tiles.moving.word, data.tiles.agents.value, data.tiles.agents.word]).toEqual([5, "Epics moving", 0, "Agents on them"]);
    expect(data.tiles.ready).toEqual({ value: 3, word: "Ready to merge", href: "/work", button: "Open Work" });
    expect([data.tiles.stuck.value, data.tiles.stuck.word]).toEqual([0, "Stuck"]);
    expect(data.tiles.moving.trend).toHaveLength(7);
    const epic = (number: number) => data.active.find((one) => one.number === number);
    expect([epic(10)?.title, epic(10)?.done, epic(10)?.bar.words]).toEqual(["The console", "1/2", "1 of 2 done, 1 ready"]);
    expect(epic(10)?.finished).toHaveLength(14);
    expect(epic(10)?.finished[0]).toEqual({ label: expect.stringMatching(/^[A-Z][a-z]+ \d{1,2}$/), value: expect.any(Number) });
    // Each Next says what it does: start a plan, open Pull requests for what is ready to merge, review the plan, fix the pull request.
    expect(epic(10)?.next).toEqual({ kind: "start", issue: 11, title: "Sign-in page", why: expect.any(String), href: "/issues/11" });
    expect(epic(20)?.next).toEqual({ kind: "ready", words: "#22 is ready to merge", pull: 22, href: "/work", button: "Open Work" });
    expect(epic(30)?.next).toEqual({ kind: "review", issue: 32, href: "/issues/32", cardHref: "/work#issue-32" });
    expect(card).toBeGreaterThan(0);
    expect(epic(40)?.next).toEqual({ kind: "fix", why: "#42: Conflicts with main", href: "/pulls/42" });
    expect(epic(70)?.next).toEqual({ kind: "ready", words: "2 pull requests are ready to merge", pull: null, href: "/work", button: "Open Work" });
    // Stuck is drawn only where something is stuck: the pull request that cannot land is its card's Fix, with no chip (#7173).
    expect(data.active.map((one) => one.stuck)).toEqual([null, null, null, null, null]);
    expect(data.legend.map((one) => one.word)).toEqual(["done", "in review", "building", "ready"]);

    expect(data.quiet.map((one) => [one.title, one.number])).toEqual([["Asleep", 50]]);
    expect(data.quiet[0]?.idle).toMatch(/^Idle \d+ days$/);
    expect(data.quiet[0]?.next).toMatchObject({ kind: "start", issue: 51 });
    // The owner parks.
    expect(data.owner).toBe(true);

    expect(data.finished).toEqual([{ number: 60, title: "Long finished", href: "/issues/60", closed: expect.any(String) }]);
    // The React page answers the address, with its own tab and the Stuck list in the query.
    expect((await page("/roadmap?tab=quiet&show=stuck")).html).toContain('<div id="app"></div>');
  });

  it("tell a start pressed on the Roadmap where it landed, or why it was refused, in JSON", async () => {
    const { browser, origin } = await signedIn([issue(10, { title: "Epic" }), issue(11, { parent: 10, ...closed("completed") }), issue(12, { parent: 10 })]);
    const csrf = await browser.csrf();
    const asJson = { Origin: origin, Accept: "application/json" };
    const refused = await browser.post("/issues/11/start", { csrf, kind: "plan", account: "" }, asJson);
    expect([refused.status, await refused.json()]).toEqual([409, { problem: "#11 is closed." }]);
    const landed = await browser.post("/issues/12/start", { csrf, kind: "plan", account: "" }, asJson);
    // Said on the Roadmap, which stays where it is (#7420): where the start went, and its row on Work.
    expect([landed.status, await landed.json()]).toEqual([201, { notice: "#12 added · 1st up next", href: expect.stringMatching(/^\/work#row-\d+$/) }]);
    expect(landed.headers.get("location")).toMatch(/^\/work#row-\d+$/);
    // A form sent without a script is told the refusal on a page of its own.
    const elsewhere = await browser.post("/issues/11/start", { csrf, kind: "plan", account: "" });
    expect(elsewhere.status).toBe(409);
    expect(textOf(await elsewhere.text())).toContain("#11 is closed.");
  });

  it("say Blocked by in place of Start on the Roadmap and the issue's page, and refuse a start of a blocked issue (#7181)", async () => {
    const recent = "2026-12-04T16:00:00Z";
    const { browser, page } = await signedIn([
      issue(10, { title: "[Epic] Cutover" }),
      issue(11, { parent: 10, title: "The flip", body: "Blocked by #12, #13, #14" }),
      issue(12, {}),
      issue(13, {}),
      issue(14, {}),
      issue(15, { parent: 10, ...closed("completed", recent) }),
      issue(20, { title: "[Epic] Free" }),
      issue(21, { parent: 20, title: "Free step" }),
      issue(22, { parent: 20, ...closed("completed", recent) }),
    ]);
    const roadmap = JSON.parse((await page("/roadmap.json")).html) as RoadmapData;
    const next = (number: number) => [...roadmap.active, ...roadmap.quiet].find((epic) => epic.number === number)?.next;
    expect(next(10)).toEqual({
      kind: "blocked",
      issue: 11,
      title: "The flip",
      href: "/issues/11",
      chip: { lead: "Blocked by", first: { number: 12, href: "/issues/12" }, rest: " and 2 more", all: "Blocked by #12, #13, #14" },
    });
    expect(next(20)).toEqual({ kind: "start", issue: 21, title: "Free step", why: "first free step in the epic's order", href: "/issues/21" });
    // The issue's read says the same in its Agents section, in place of Start.
    expect((JSON.parse((await page("/issues/11.json")).html) as ItemData).agents?.control).toEqual({
      kind: "blocked",
      lead: "Blocked by",
      first: { number: 12, href: "/issues/12" },
      rest: " and 2 more",
      all: "Blocked by #12, #13, #14",
    });
    const refused = await browser.post("/issues/11/start", { csrf: await browser.csrf(), kind: "plan", account: "" });
    expect(refused.status).toBe(409);
    expect(textOf(await refused.text())).toContain("#11 is blocked by #12 and 2 more, still open. It can start once they close.");
  });

  it("list open pull requests as rows of Work, a draft among them, and no longer the week's merges (#7182, #7420)", async () => {
    const at = "2026-12-03T17:00:00Z";
    const { page } = await signedIn([
      ...board,
      pull(41, { title: "A draft", draft: true }),
      pull(42, { title: "Merged yesterday", ...closed("completed", at), pull_request: { merged_at: at }, updated_at: "2026-12-04T16:59:00Z" }),
    ]);
    const data = JSON.parse((await page("/work.json")).html) as WorkData;
    // Its checks and review have not been read (github-pulls.spec.ts covers a copy that has them), and the row says so.
    const rows = data.sections.flatMap((section) => section.rows.map((row) => [section.key, row] as const));
    expect(rows.map(([key, row]) => [key, row.pull?.number]).sort()).toEqual([
      ["running", 40],
      ["running", 41],
    ]);
    const row = (number: number) => rows.find(([, one]) => one.pull?.number === number)?.[1];
    // #40 closes #11, which has no work of its own here, so the pull request is its own row.
    expect(row(40)).toMatchObject({ number: 40, title: "Sign-in", word: "Open: Not read from GitHub yet", href: "/pulls/40", pull: { githubHref: "https://github.com/frapplive/Frapp/pull/40" } });
    expect(row(40)?.detail).toContain("Asked by Paul");
    expect(row(41)).toMatchObject({ number: 41, symbol: "pr_draft", word: "Draft" });
    expect(row(42)).toBeUndefined();
    expect(data.synced).toBe("Copied from GitHub just now");
  });
});

describe("an open incident on Health", () => {
  it("opens in the console when the copy holds it, and on GitHub when it does not yet", async () => {
    const { page } = await signedIn([issue(13, { title: "Push is failing", labelled: ["incident"] })]);
    if (!running) throw new Error("not running");
    running.providers.repository.issues = [
      { number: 13, title: "Push is failing", labels: ["incident"] },
      { number: 14, title: "Sign-in is failing", labels: ["incident"] },
    ];
    const data = JSON.parse((await page("/health.json")).html) as HealthData;
    // The copied one opens in the console with "Investigate" (#7059), which the page draws beside its title.
    expect(data.incidents?.find((one) => one.number === 13)).toMatchObject({ href: "/issues/13", outside: false, symbol: "bad", investigate: { kind: "press" } });
    // One the copy does not hold yet opens on GitHub, with no press: an investigation reads the copy.
    expect(data.incidents?.find((one) => one.number === 14)).toMatchObject({ href: "https://github.com/frapplive/Frapp/issues/14", outside: true, investigate: null });
  });
});

describe("an issue's page", () => {
  const BODY = [
    "Asked by: Paul, 2026-12-04",
    "",
    "## What",
    "",
    "A **proper** page, see #10 and [the guide](https://example.test/guide).",
    "",
    "- [x] Drawn",
    "- [ ] Built",
    "",
    '<img src=x onerror="alert(1)"> <script>alert(2)</script>',
    "[run](javascript:alert(3))",
  ].join("\n");
  const items = [
    issue(10, { title: "[Epic] The console" }),
    issue(11, { title: "Sign-in page", parent: 10, labelled: ["in-review", "P2", "area:console"], body: BODY, assignees: [{ login: "octo-builder" }], comments: 2 }),
    issue(12, { parent: 10, ...closed("completed") }),
    pull(40, { title: "Sign-in", body: "Fixes #11" }),
  ];

  it("shows the issue inside the console: its state, its facts, its body and what it is linked to", async () => {
    const { page } = await signedIn(items);
    // The address answers the React page (#7400); every word it shows is in the item's read.
    expect((await page("/issues/11")).html).toContain('<div id="app"></div>');
    const response = await page("/issues/11.json");
    expect(response.status).toBe(200);
    const data = JSON.parse(response.html) as ItemData;
    expect([data.number, data.title, data.kind, data.pull]).toEqual([11, "Sign-in page", "Issue", false]);
    expect(data.byline).toEqual({ author: "octo-author", words: "opened this for Paul, November 1" });
    expect(data.state[0]).toMatchObject({ mark: { word: "In review" }, title: "On the board: In review, changed 1h ago" });
    // The Now line, drawn from its pull request as the copy holds it (#6950): first under the title, before the byline.
    expect(data.now?.words).toContain("Pull request #40 open, not read yet");
    expect(data.now?.mark.symbol).not.toBe("run");
    expect(data.linked).toMatchObject({ title: "Pull requests", count: 1, rows: [{ title: "Sign-in", number: 40, href: "/pulls/40" }] });
    expect(data.details).toEqual([
      { label: "Epic", kind: "link", value: "The console", href: "/issues/10" },
      { label: "Priority", kind: "text", value: "High", faint: false },
      { label: "Asked by", kind: "people", people: [{ name: "Paul", agent: false }], none: "" },
      { label: "On it", kind: "people", people: [{ name: "octo-builder", agent: false }], none: "No one yet" },
      { label: "Opened", kind: "text", value: expect.stringMatching(/^November 1, 2026/), faint: false },
      // The state and the priority are said once, as words; the labels left are the ones that say something else.
      { label: "Labels", kind: "chips", values: ["area:console"] },
    ]);
    expect(data.githubHref).toBe("https://github.com/frapplive/Frapp/issues/11");
    // The body is rendered: a heading under the page's own, emphasis, a task list, and links that stay in the console where they can.
    const html = data.description.html ?? "";
    expect(data.description.title).toBe("Description");
    expect(html).toContain("<h4>What</h4>");
    expect(html).toContain("<strong>proper</strong>");
    expect(html).toContain('<a class="mono" href="/issues/10">#10</a>');
    expect(html).toContain('<a href="https://example.test/guide" rel="noreferrer">the guide</a>');
    expect(html).toContain('<li class="task"><span class="cb on" role="img" aria-label="Done"></span><span>Drawn</span></li>');
    // What the body carries as HTML is shown as the text it is, and a link that is not a web address is not a link.
    expect(html).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt; &lt;script&gt;alert(2)&lt;/script&gt;");
    expect(html).not.toContain("javascript:");
  });

  it("puts an epic's issues first, the unfinished ones in view", async () => {
    const { page } = await signedIn(items);
    const data = JSON.parse((await page("/issues/10.json")).html) as ItemData;
    expect(data.kind).toBe("Epic");
    expect(data.children).toMatchObject({
      title: "Issues under it",
      count: "1 of 2 done",
      open: [{ title: "Sign-in page", number: 11, href: "/issues/11" }],
      // The finished ones are folded under their count.
      finished: { words: "1 done", rows: [{ title: "Issue 12", number: 12, href: "/issues/12" }] },
    });
    expect(data.description).toEqual({ title: "Description", html: null, empty: "Nothing was written." });
  });

  it("answers at the address its kind has, and says so when the copy has no such number", async () => {
    const { page } = await signedIn(items);
    // "#40" in a body links to an issue's address; a pull request answers at its own.
    expect(await page("/issues/40")).toMatchObject({ status: 303, location: "/pulls/40" });
    expect(await page("/pulls/11")).toMatchObject({ status: 303, location: "/issues/11" });
    const missing = await page("/issues/999.json");
    expect(missing.status).toBe(404);
    expect(JSON.parse(missing.html)).toEqual({ problem: "The console's copy of GitHub has no such issue or pull request." });
    for (const path of ["/issues/abc", "/issues/11/edit", "/work/nothing", "/issues/1234567890"]) expect([path, (await page(path)).status]).toEqual([path, 404]);
  });

  it("reads its comments from GitHub on their own, and keeps them a minute", async () => {
    const { page, asked } = await signedIn(items, () => [
      { user: { login: "octo-reviewer" }, body: "Looks **right**. <script>alert(1)</script>", created_at: "2026-12-04T16:00:00Z" },
      { user: null, body: null, created_at: "2026-12-04T16:30:00Z" },
    ]);
    // The item's read says how many there are, and asks GitHub nothing: the page draws before GitHub answers.
    expect((JSON.parse((await page("/issues/11.json")).html) as ItemData).comments).toBe(2);
    expect(asked).toEqual([]);
    const comments = async (number: number) => JSON.parse((await page(`/issues/${number}/comments.json`)).html) as CommentsData;
    const read = await comments(11);
    expect(read.rows).toEqual([
      { key: "0", author: "octo-reviewer", when: "1h ago", at: expect.any(String), html: "<p>Looks <strong>right</strong>. &lt;script&gt;alert(1)&lt;/script&gt;</p>" },
      { key: "1", author: "Unknown", when: "30m ago", at: expect.any(String), html: "" },
    ]);
    expect([read.more, read.problem]).toEqual([null, null]);
    await comments(11);
    expect(asked).toEqual(["/issues/11/comments?per_page=100"]);
    // An issue with no comments asks GitHub nothing.
    expect((await comments(10)).rows).toEqual([]);
    expect(asked).toHaveLength(1);
  });

  it("says later comments are left out only when the issue has more than the page shows", async () => {
    const hundred = Array.from({ length: 100 }, (_, index) => ({ user: { login: "octo-reviewer" }, body: `Comment ${index}`, created_at: "2026-12-04T16:00:00Z" }));
    const more = async (page: (path: string) => Promise<{ html: string }>) => (JSON.parse((await page("/issues/11/comments.json")).html) as CommentsData).more;
    const exactly = await signedIn([issue(11, { comments: 100 })], () => hundred);
    expect(await more(exactly.page)).toBeNull();
    await running?.stop();
    const over = await signedIn([issue(11, { comments: 140 })], () => hundred);
    expect(await more(over.page)).toBe("Later comments are not shown here.");
  });

  it("still shows the issue when its comments cannot be read, or the console is not connected", async () => {
    const refused = await signedIn(items, (path) => {
      throw new GithubRefused(502, path);
    });
    const item = await refused.page("/issues/11.json");
    expect(item.status).toBe(200);
    expect((JSON.parse(item.html) as ItemData).title).toBe("Sign-in page");
    const failed = await refused.page("/issues/11/comments.json");
    expect(failed.status).toBe(200);
    expect(JSON.parse(failed.html)).toEqual({ rows: [], more: null, problem: "Comments could not be read just now: GitHub did not answer." });
    expect(refused.logs.some((line) => line.includes('"event":"comments_failed"') && line.includes('"number":11'))).toBe(true);
    await running?.stop();

    const alone = await signedIn(items);
    expect((JSON.parse((await alone.page("/issues/11/comments.json")).html) as CommentsData).problem).toBe("The console is not connected to GitHub, so comments are not shown.");
    expect(alone.asked).toEqual([]);
  });
});

describe("Find", () => {
  const items = [issue(12, { title: "Sign-in page", labelled: ["in-review"] }), pull(14, { title: "The sign-in page", draft: true }), issue(15, { title: 'A "quoted" <title>' })];

  it("answers the page's script with what it found, as data", async () => {
    const { browser } = await signedIn(items);
    const response = await browser.get("/find.json?q=sign-in+page");
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/json");
    expect(await response.json()).toEqual({
      results: [
        { number: 12, title: "Sign-in page", pull: false, word: "In review", symbol: "wt", href: "/issues/12" },
        { number: 14, title: "The sign-in page", pull: true, word: "Draft", symbol: "dr", href: "/pulls/14" },
      ],
    });
    expect(await (await browser.get("/find.json?q=sign-in&kind=pulls")).json()).toMatchObject({ results: [{ number: 14 }] });
    expect(await (await browser.get("/find.json?q=sign-in&kind=everything")).json()).toMatchObject({ results: [{ number: 12 }, { number: 14 }] });
    // A title goes out as JSON's own text; the script puts it on the page as text, never as markup.
    expect(await (await browser.get("/find.json?q=quoted")).json()).toMatchObject({ results: [{ title: 'A "quoted" <title>' }] });
    expect(await (await browser.get("/find.json")).json()).toEqual({ results: [] });
  });

  it("tells a signed-out script it is signed out, and a signed-out person nothing", async () => {
    running = await start();
    const json = await fetch(`${running.origin}/find.json?q=x`, { redirect: "manual" });
    expect(json.status).toBe(401);
    expect(await json.json()).toEqual({ results: [] });
    for (const path of ["/find?q=x", "/roadmap", "/issues/1"]) {
      const response = await fetch(running.origin + path, { redirect: "manual" });
      expect([path, response.status, response.headers.get("location")]).toEqual([path, 303, "/"]);
    }
  });
});

describe("the page's one script", () => {
  it("is served from the console's own address, which is the only place a page may load one from", async () => {
    running = await start();
    const response = await fetch(`${running.origin}/assets/console.js`);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/javascript; charset=utf-8");
    const policy = response.headers.get("content-security-policy") ?? "";
    expect(policy).toContain("script-src 'self'");
    expect(policy).toContain("connect-src 'self'");
    expect(policy).not.toContain("unsafe");
    expect(await response.text()).toBe(SCRIPT);
    // A browser that has it is told so without being sent it again.
    const etag = response.headers.get("etag") ?? "";
    expect(etag).toMatch(/^"[\w-]{16}"$/);
    expect((await fetch(`${running.origin}/assets/console.js`, { headers: { "If-None-Match": etag } })).status).toBe(304);
  });

  it("is a script a browser can read, and writes what it is given as text", () => {
    expect(() => new Function(SCRIPT)).not.toThrow();
    expect(SCRIPT).not.toContain("innerHTML");
    expect(SCRIPT).not.toContain("eval(");
  });
});

describe("an issue's Markdown", () => {
  it("becomes headings, lists, code, quotes, tables and rules", () => {
    expect(markdown("# Title\n\nOne line\nand the next.\n\n---\n")).toBe("<h3>Title</h3><p>One line<br>and the next.</p><hr>");
    expect(markdown("###### Deep")).toBe("<h6>Deep</h6>");
    expect(markdown("- one\n- two\n  - under two\n    carried on\n\n1. first\n2. second")).toBe("<ul><li>one</li><li>two<ul><li>under two carried on</li></ul></li></ul><ol><li>first</li><li>second</li></ol>");
    expect(markdown("```ts\nconst a = `<b>`;\n**not bold**\n```\nafter")).toBe('<pre class="code">const a = `&lt;b&gt;`;\n**not bold**</pre><p>after</p>');
    expect(markdown("> quoted **text**\n> - item")).toBe("<blockquote><p>quoted <strong>text</strong></p><ul><li>item</li></ul></blockquote>");
    expect(markdown("| A | B |\n|---|:--|\n| 1 | `x\\|y` |\n| 2 |")).toBe(
      '<div class="tw"><table><thead><tr><th>A</th><th>B</th></tr></thead><tbody><tr><td>1</td><td><code>x|y</code></td></tr><tr><td>2</td><td></td></tr></tbody></table></div>',
    );
  });

  it("reads emphasis, code and links in a line, and leaves snake_case and 2*3*4 alone", () => {
    expect(markdown("**bold**, *slanted*, _also_, ~~gone~~ and `a *code* span`")).toBe("<p><strong>bold</strong>, <em>slanted</em>, <em>also</em>, <del>gone</del> and <code>a *code* span</code></p>");
    expect(markdown("a snake_case_name and 2*3*4")).toBe("<p>a snake_case_name and 2*3*4</p>");
    expect(markdown("See https://example.test/a?b=1&c=2. Or <https://example.test/b>.")).toBe(
      '<p>See <a href="https://example.test/a?b=1&amp;c=2" rel="noreferrer">https://example.test/a?b=1&amp;c=2</a>. Or <a href="https://example.test/b" rel="noreferrer">https://example.test/b</a>.</p>',
    );
    // A label is read like any line, and what it holds comes back whole.
    expect(markdown("[the `code` **guide**](https://example.test/g)")).toBe('<p><a href="https://example.test/g" rel="noreferrer">the <code>code</code> <strong>guide</strong></a></p>');
    expect(markdown("Fixes #12 (and #13), not abc#14 or #12345678")).toBe(
      '<p>Fixes <a class="mono" href="/issues/12">#12</a> (and <a class="mono" href="/issues/13">#13</a>), not abc#14 or #12345678</p>',
    );
    // An image is not loaded from anywhere: it is a link to itself.
    expect(markdown("![A screen](https://example.test/s.png)")).toBe('<p><a href="https://example.test/s.png" rel="noreferrer">A screen</a></p>');
  });

  it("passes through no tag, attribute or address a stranger wrote", () => {
    const hostile = [
      '<script>alert(1)</script><img src=x onerror=alert(2)><a href="javascript:alert(3)">x</a>',
      "[x](javascript:alert(4)) [y](data:text/html,<script>alert(5)</script>) [z](//example.test) [w](vbscript:x)",
      '[q](https://example.test/"onmouseover="alert(6))',
      "![i](javascript:alert(7))",
      "`<script>alert(8)</script>`",
      "```\n</pre><script>alert(9)</script>\n```",
      "| <b>h</b> |\n|---|\n| <i>c</i> |",
      "# <u>heading</u>",
      "- [x] <s>task</s>",
      "0 99",
    ].join("\n\n");
    const html = markdown(hostile);
    // Every tag in the result is one the renderer itself writes.
    const tags = new Set([...html.matchAll(/<\/?([a-z0-9]+)/g)].map((match) => match[1]));
    expect([...tags].sort()).toEqual(["a", "code", "div", "h3", "li", "p", "pre", "span", "table", "tbody", "td", "th", "thead", "tr", "ul"]);
    // And every attribute: a class, a role, a label, a rel, and an address that is a web address.
    const attributes = [...html.matchAll(/<[a-z0-9]+((?:\s+[a-z-]+="[^"]*")*)\s*>/g)].flatMap((match) => [...(match[1] ?? "").matchAll(/([a-z-]+)="([^"]*)"/g)].map((found) => [found[1], found[2]]));
    for (const [name, value] of attributes) {
      expect(["class", "role", "aria-label", "rel", "href"]).toContain(name);
      if (name === "href") expect(value).toMatch(/^https:\/\/example\.test\//);
    }
    expect(html).not.toMatch(/[]/);
  });

  it("never writes one link inside another's address, whatever order a stranger nests them in", () => {
    const nested = [
      "https://example.test/a[label](https://example.test/onmouseover=alert(1)//)",
      "[a](https://example.test/x![b](https://example.test/y))",
      "<https://example.test/a[l](https://example.test/b)>",
      "[https://example.test/in](https://example.test/out) [![badge](https://example.test/i.svg)](https://example.test/out) [see #7](https://example.test/out)",
    ];
    for (const source of nested) {
      const html = markdown(source);
      // Every address is closed before the next tag opens, and no link sits inside a link.
      for (const [, href] of html.matchAll(/href="([^"]*)"/g)) expect(href).toMatch(/^https:\/\/example\.test\/[^<>\s]*$/);
      expect(html).not.toMatch(/<a\b[^>]*>(?:(?!<\/a>).)*<a\b/);
      expect(html.replace(/<a href="[^"]*" rel="noreferrer">|<\/a>|<\/?p>/g, "")).not.toMatch(/[<>"]/);
    }
    expect(markdown(nested[3] as string)).toBe(
      '<p><a href="https://example.test/out" rel="noreferrer">https://example.test/in</a> <a href="https://example.test/out" rel="noreferrer">badge</a> <a href="https://example.test/out" rel="noreferrer">see #7</a></p>',
    );
  });

  it("draws a quote inside a quote to a fixed depth, so a line of thousands of marks is still a page", () => {
    expect(markdown("> a\n> > b")).toBe("<blockquote><p>a</p><blockquote><p>b</p></blockquote></blockquote>");
    const deep = markdown(`${">".repeat(20_000)} deep`);
    expect(deep.match(/<blockquote>/g)).toHaveLength(6);
    expect(deep).toContain("<p>deep</p>");
  });

  it("drops notes to tools, opens what was folded, and stops at a length no issue reaches", () => {
    expect(markdown("Before<!-- a note\nover lines -->after\n<!-- never closed")).toBe("<p>Beforeafter</p>");
    expect(markdown("<details><summary>More</summary>\n\nInside<br>it</details>")).toBe("<p>More</p><p>Inside<br>it</p>");
    const long = markdown(`${"word ".repeat(13_000)}`);
    expect(long.endsWith('<p class="fa">The rest is not shown here.</p>')).toBe(true);
    expect(markdown("")).toBe("");
  });

  it("is quick on a line built to be slow", () => {
    const started = performance.now();
    markdown(`${"**a ".repeat(15_000)}\n${"[".repeat(20_000)}\n${"`".repeat(19_000)}\n${"_a ".repeat(1_300)}`);
    markdown(Array.from({ length: 2_000 }, () => "**a ".repeat(7)).join("\n"));
    expect(performance.now() - started).toBeLessThan(500);
  });
});
