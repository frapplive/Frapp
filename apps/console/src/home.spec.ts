import { afterEach, describe, expect, it } from "vitest";

import type { Db } from "./db.js";
import { storeItems } from "./github-copy.js";
import { personFor, WAITING_ALONE, WAITING_FIRST, waitingOn } from "./home.js";
import { parseShow } from "./http/home-pages.js";
import { issue, type Stored } from "./testing/fake-github.js";
import { OWNER, type Running, start, testDatabase, textOf } from "./testing/harness.js";

const NOON = new Date("2026-12-04T17:00:00Z");
const OTHER = { id: 4243, login: "octo-other" };
const PEOPLE = { allowlist: [OWNER, OTHER] };
const OWNER_IS = { githubId: OWNER.id, login: OWNER.login };
const OTHER_IS = { githubId: OTHER.id, login: OTHER.login };

const open: Db[] = [];
let running: Running | undefined;
afterEach(async () => {
  await running?.stop();
  running = undefined;
  await Promise.all(open.splice(0).map((db) => db.close()));
});

const pull = (number: number, over: Parameters<typeof issue>[1] = {}) => issue(number, { title: `Pull ${number}`, pull_request: {}, ...over });
const assigned = (login: string) => ({ assignees: [{ login }] });

async function copied(items: Stored[]) {
  const db = await testDatabase();
  open.push(db);
  if (items.length > 0) await storeItems(db, items, NOON);
  await db.query("update console.github_sync set last_read_at = $1", [NOON]);
  // The tracker below: #10 can merge, #13 has failed checks, and #14's details have not been read.
  if (items.some((one) => one.number === 10)) await held(db, 10);
  if (items.some((one) => one.number === 13)) await held(db, 13, "blocked", 2);
  return db;
}

/** An agent session of `login`'s that has called a tool and last checked in as `state`. */
async function agent(db: Db, who: { id: number; login: string }, id: string, state: string | null, minutesAgo: number, on: number | null = null) {
  const { rows } = await db.query<{ id: number }>(
    "insert into console.agent_connections (github_id, github_login, label, client_id) values ($1, $2, $3, 'client') returning id",
    [who.id, who.login, `Account ${id.toUpperCase()}`],
  );
  const at = new Date(NOON.getTime() - minutesAgo * 60_000);
  await db.query("insert into console.agent_sessions (id, connection_id, started_at, last_seen_at, working_on, state, checked_in_at) values ($1, $2, $3, $3, $4, $5, $3)", [
    id,
    rows[0]?.id,
    at,
    on,
    state,
  ]);
  await db.query("insert into console.agent_calls (at, session_id, method, tool, outcome) values ($1, $2, 'tools/call', 'check_in', 'ok')", [at, id]);
}


/** What the copy holds about a pull request once its details are read: `clean` with every check passed is ready to merge. */
const held = (db: Db, number: number, state = "clean", failed = 0) =>
  db.query(
    "insert into console.github_pulls (number, head_sha, head_ref, base_ref, additions, deletions, changed_files, mergeable, mergeable_state, auto_merge, " +
      "checks_total, checks_passed, checks_failed, checks_running, failed_checks, review, in_queue, item_updated_at, read_at) " +
      "values ($1, $2, 'branch', 'main', 1, 1, 1, true, $3, false, 30, $4, $5, 0, '[]'::jsonb, 'none', false, $6, $6)",
    [number, "a".repeat(40), state, 30 - failed, failed, NOON],
  );

const numbers = (rows: readonly { number: number }[]) => rows.map((row) => row.number);

/** One of each thing that can wait, and beside each the things that look like it and do not. */
const TRACKER = [
  pull(10, { updated_at: "2026-12-04T16:30:00Z", body: "Fixes #30\n\nAsked by: Paul" }),
  pull(11, { draft: true }),
  pull(13, { title: "Pull 13, checks failed" }),
  pull(14, { title: "Pull 14, not read yet" }),
  pull(12, { state: "closed", closed_at: "2026-12-01T12:00:00Z" }),
  issue(20, { title: "Staging is drifting", labelled: ["incident", "P1"], ...assigned(OWNER.login) }),
  issue(21, { title: "[human] Rotate the key", labelled: ["P2", "triage"] }),
  issue(22, { title: "[human] Check on a phone", labelled: ["P1"] }),
  issue(23, { title: "[human] Held for now", labelled: ["parked"] }),
  issue(24, { title: "Add a label", labelled: ["human"], ...assigned(OTHER.login) }),
  issue(30, { title: "Something odd", labelled: ["triage"], updated_at: "2026-12-04T15:00:00Z" }),
  issue(31, { title: "Already ranked", labelled: ["triage", "P3"] }),
  issue(32, { title: "Odd, and theirs", labelled: ["triage"], ...assigned(OTHER.login) }),
  issue(33, { title: "In the backlog", labelled: ["P2"] }),
  issue(34, { title: "The routines' own notes", labelled: ["routine-state", "triage"] }),
];

describe("what waits on a person", () => {
  it("is, for the owner, every pull request that is ready to merge, and whatever nobody is assigned to", async () => {
    const db = await copied(TRACKER);
    const waiting = await waitingOn(db, personFor(PEOPLE, OWNER_IS), NOON);
    expect(numbers(waiting.merge.rows)).toEqual([10]);
    expect(waiting.merge.rows[0]?.askedBy).toBe("Paul");
    expect(numbers(waiting.incidents.rows)).toEqual([20]);
    // The most urgent first; a parked one is held on purpose, and one assigned to someone else is theirs.
    expect(numbers(waiting.by_hand.rows)).toEqual([22, 21]);
    // An issue done by hand is listed once, under By hand, though it is also in triage.
    expect(numbers(waiting.triage.rows)).toEqual([30]);
    expect(waiting.total).toBe(5);
    expect(waiting.copied).toBe(true);
  });

  it("is, for anyone else, only what they are assigned to: nobody else merges", async () => {
    const db = await copied(TRACKER);
    const waiting = await waitingOn(db, personFor(PEOPLE, OTHER_IS), NOON);
    expect(waiting.merge.total).toBe(0);
    expect(numbers(waiting.by_hand.rows)).toEqual([24]);
    expect(numbers(waiting.triage.rows)).toEqual([32]);
    expect(waiting.total).toBe(2);
  });

  it("knows the owner as the first account on the allowlist by its id, whatever its login is now", () => {
    expect(personFor(PEOPLE, { githubId: OWNER.id, login: "renamed-owner" })).toEqual({ githubId: OWNER.id, login: "renamed-owner", owner: true });
    // Someone who took the owner's old login is not the owner.
    expect(personFor(PEOPLE, { githubId: OTHER.id, login: OWNER.login }).owner).toBe(false);
    expect(personFor({ allowlist: [] }, OWNER_IS).owner).toBe(false);
  });

  it("leaves an issue an agent account has claimed with that agent", async () => {
    const db = await copied([issue(50, { labelled: ["triage", "claimed:account-b"] }), issue(51, { title: "[human] Claimed", labelled: ["claimed:account-b"] }), issue(52, { labelled: ["triage"] })]);
    const waiting = await waitingOn(db, personFor(PEOPLE, OWNER_IS), NOON);
    expect([numbers(waiting.triage.rows), waiting.by_hand.total]).toEqual([[52], 0]);
  });

  it("finds a waiting agent however many other sessions have called since", async () => {
    const db = await copied([issue(40)]);
    await agent(db, OWNER, "old", "blocked", 3 * 24 * 60, 40);
    for (let index = 0; index < 105; index++) await agent(db, OTHER, `n${index}`, "working", index);
    expect((await waitingOn(db, personFor(PEOPLE, OWNER_IS), NOON)).agents.rows.map((row) => row.id)).toEqual(["old"]);
  });

  it("holds an agent of theirs that is blocked or waiting for review, and no other", async () => {
    const db = await copied([issue(40, { title: "Build the thing" })]);
    await agent(db, OWNER, "a", "blocked", 5, 40);
    await agent(db, OWNER, "b", "waiting_for_review", 60);
    await agent(db, OWNER, "c", "working", 1);
    await agent(db, OWNER, "d", null, 1);
    await agent(db, OTHER, "e", "blocked", 2);
    // Silent for more than a week: its check-in no longer counts.
    await agent(db, OWNER, "f", "blocked", 8 * 24 * 60);
    const waiting = await waitingOn(db, personFor(PEOPLE, OWNER_IS), NOON);
    expect(waiting.agents.rows.map((row) => [row.id, row.state, row.title])).toEqual([
      ["a", "blocked", "Build the thing"],
      ["b", "waiting_for_review", null],
    ]);
    expect((await waitingOn(db, personFor(PEOPLE, OTHER_IS), NOON)).agents.rows.map((row) => row.id)).toEqual(["e"]);
  });

  it("shows a kind's first rows among the others and all of it alone, and counts every one either way", async () => {
    const many = Array.from({ length: WAITING_FIRST + 3 }, (_, index) => issue(100 + index, { labelled: ["triage"], updated_at: `2026-12-04T10:${String(index).padStart(2, "0")}:00Z` }));
    const db = await copied(many);
    const owner = personFor(PEOPLE, OWNER_IS);
    const among = await waitingOn(db, owner, NOON);
    expect([among.triage.total, among.triage.rows.length]).toEqual([WAITING_FIRST + 3, WAITING_FIRST]);
    // Newest change first.
    expect(among.triage.rows[0]?.number).toBe(100 + WAITING_FIRST + 2);
    const alone = await waitingOn(db, owner, NOON, "triage");
    expect(alone.triage.rows.length).toBe(WAITING_FIRST + 3);
    expect(WAITING_ALONE).toBeGreaterThan(WAITING_FIRST);
  });
});

describe("Home", () => {
  async function signedIn(items: Stored[], account = OWNER) {
    const db = await copied(items);
    running = await start({ db, now: () => NOON, allowlist: [OWNER, OTHER] });
    const browser = running.browser();
    const first = await browser.signIn(account);
    const page = async (path: string) => {
      const response = await browser.get(path);
      const html = await response.text();
      return { status: response.status, html, text: textOf(html) };
    };
    return { db, page, first };
  }

  it("is where signing in lands, first in the sidebar, with each waiting thing a row that opens it", async () => {
    const { db, page, first } = await signedIn(TRACKER);
    expect(first.headers.get("location")).toBe("/");
    await agent(db, OWNER, "a", "blocked", 5, 33);
    const home = await page("/hub");
    expect(home.status).toBe(200);
    expect(home.html).toMatch(/<a class="rw on" href="\/hub" aria-current="page">/);
    expect(home.html.indexOf('href="/hub"')).toBeLessThan(home.html.indexOf('href="/issues"'));
    expect(home.text).toContain("For you 6");
    expect(home.text).toContain("Pull requests to merge 1");
    // The sidebar counts what "For you" counts, and the pull requests ready to merge.
    expect(home.html).toContain('<span class="el">Hub</span><span class="ct" title="6">6</span>');
    expect(home.html).toContain('<span class="el">Pull requests</span><span class="ct" title="1">1</span>');
    expect(home.text).toContain("Pull request #10 · Ready to merge · Asked by Paul");
    expect(home.html).toContain('<a class="r t" href="/pulls/10">');
    expect(home.text).toContain("Account A · Blocked · #33");
    expect(home.html).toContain('<a class="r t" href="/issues/33">');
    expect(home.html).toContain('title="Open incident"');
    expect(home.html).toContain('<a class="r t" href="/issues/20">');
    // The `[human]` tag is a symbol, not part of the title; only Urgent and High get a chip.
    expect(home.text).toContain("Check on a phone Urgent");
    expect(home.text).not.toContain("[human]");
    expect(home.text).toContain("Triage, no priority 1");
    // Nothing that does not wait: no draft, no parked issue, nothing ranked, nothing of someone else's.
    for (const absent of ["Pull 11", "Pull 13", "Pull 14", "Held for now", "Already ranked", "Odd, and theirs", "Add a label", "Open session"]) expect(home.text).not.toContain(absent);
  });

  it("leaves out a kind with nothing waiting, and says so in one line when nothing waits at all", async () => {
    const { page } = await signedIn([issue(33, { labelled: ["P2"] }), issue(30, { labelled: ["triage"] })], OTHER);
    const home = await page("/hub");
    expect(home.text).toContain("Nothing is waiting on you.");
    for (const absent of ["Pull requests to merge", "Incidents", "By hand", "Triage, no priority"]) expect(home.text).not.toContain(absent);
  });

  it("says nothing has been copied, not that nothing waits, before the first copy", async () => {
    const { page } = await signedIn([]);
    const home = await page("/hub");
    expect(home.text).toContain("Nothing has been copied from GitHub yet.");
    expect(home.text).not.toContain("Nothing is waiting on you.");
  });

  it("opens one kind at length, and reads any other address as the whole page", async () => {
    const many = Array.from({ length: WAITING_FIRST + 2 }, (_, index) => issue(100 + index, { title: `[human] Step ${index}` }));
    const { page } = await signedIn([...many, issue(30, { labelled: ["triage"] })]);
    const home = await page("/hub");
    expect(home.html).toContain(`<a href="/hub?show=by_hand">Show all ${WAITING_FIRST + 2}</a>`);
    expect(home.text).not.toContain(`Step ${WAITING_FIRST + 1}`);
    const alone = await page("/hub?show=by_hand");
    for (let index = 0; index < WAITING_FIRST + 2; index++) expect(alone.text).toContain(`Step ${index} `);
    expect(alone.text).toContain("Everything for you");
    expect(alone.text).not.toContain("Triage, no priority");
    expect(parseShow(new URLSearchParams("show=by_hand"))).toBe("by_hand");
    expect(parseShow(new URLSearchParams("show=<script>"))).toBeUndefined();
    expect((await page("/hub?show=nonsense")).text).toContain("Triage, no priority 1");
  });

  it("shows Health as three tiles and the agents that called in the last day, each with the way to its own page", async () => {
    const { db, page } = await signedIn(TRACKER);
    if (!running) throw new Error("not started");
    running.providers.repository.deployments = {
      staging: [{ sha: "a".repeat(40), created_at: "2026-12-04T16:38:00Z" }],
      production: [{ sha: "b".repeat(40), created_at: "2026-12-03T12:00:00Z" }],
    };
    running.providers.repository.aheadBy = 12;
    running.providers.repository.runs = [{ head_sha: "c".repeat(40), status: "completed", conclusion: "success", updated_at: "2026-12-04T16:50:00Z" }];
    await agent(db, OTHER, "w", "working", 3, 33);
    await agent(db, OWNER, "b", "blocked", 9, 30);
    await agent(db, OTHER, "old", "working", 60 * 30, 31);
    const home = await page("/hub");
    expect(home.html).toContain('<a href="/health">All of Health</a>');
    expect(home.text).toContain("Staging Deployed 22m ago");
    expect(home.text).toContain("Production 12 commits behind main");
    expect(home.text).toContain("Main Checks passing");
    // Everyone's agents, none that last called more than a day ago, and not the reader's blocked one: that is a row above already.
    expect(home.text).toContain("Agents now 1");
    expect(home.text.split("Account B · Blocked")).toHaveLength(2);
    expect(home.html).toContain('<a href="/agents">All agents</a>');
    expect(home.text).toContain("Account W · Working · #33");
    expect(home.text).not.toContain("Account OLD");
    // One kind at length is only that kind.
    const alone = await page("/hub?show=by_hand");
    for (const absent of ["All of Health", "Agents now"]) expect(alone.text).not.toContain(absent);
  });

  it("keeps the last Health it read when GitHub cannot be read, and says how old it is", async () => {
    const db = await copied(TRACKER);
    let clock = NOON;
    running = await start({ db, now: () => clock, allowlist: [OWNER, OTHER] });
    running.providers.repository.deployments = { staging: [{ sha: "a".repeat(40), created_at: "2026-12-04T16:38:00Z" }] };
    const browser = running.browser();
    await browser.signIn(OWNER);
    const read = async () => textOf(await (await browser.get("/hub")).text());
    expect(await read()).toContain("Staging Deployed 22m ago");
    // Two hours on, the kept answer is too old to show unasked, and GitHub now refuses.
    running.providers.repository.failWith = 503;
    clock = new Date(NOON.getTime() + 2 * 3_600_000);
    const later = await read();
    expect(later).toContain("Staging Deployed 2h ago");
    expect(later).toContain("GitHub could not be read just now. Read 2h ago.");
  });

  it("says GitHub could not be read when no read has ever worked", async () => {
    const db = await copied(TRACKER);
    running = await start({ db, now: () => NOON, allowlist: [OWNER, OTHER] });
    running.providers.repository.failWith = 503;
    const browser = running.browser();
    await browser.signIn(OWNER);
    const home = textOf(await (await browser.get("/hub")).text());
    expect(home).toContain("Health All of Health GitHub could not be read just now.");
    expect(home).toContain("For you");
  });

  it("says so where there is no deploy, no run and no agent", async () => {
    const { page } = await signedIn(TRACKER);
    const home = await page("/hub");
    expect(home.text).toContain("Staging No deploy found");
    expect(home.text).toContain("Production No deploy found");
    expect(home.text).toContain("Main No run found");
    expect(home.text).toContain("Agents now 0");
    expect(home.text).toContain("No agent has called in the last day.");
  });

  it("escapes a title", async () => {
    const { page } = await signedIn([issue(30, { title: "<img src=x onerror=alert(1)>", labelled: ["triage"] })]);
    const home = await page("/hub");
    expect(home.html).not.toContain("<img src=x");
    expect(home.html).toContain("&lt;img src=x onerror=alert(1)&gt;");
  });
});
