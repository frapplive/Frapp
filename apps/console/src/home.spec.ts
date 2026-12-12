import { afterEach, describe, expect, it } from "vitest";

import type { Db } from "./db.js";
import { storeItems } from "./github-copy.js";
import { personFor, WAITING_ALONE, WAITING_FIRST, waitingOn } from "./home.js";
import { openIssues } from "./work.js";
import { PROMPT_VERSION } from "./starts.js";
import { markLimit } from "./usage.js";
import { issue, type Stored } from "./testing/fake-github.js";
import { OWNER, type Running, signedIn as signIn, start, testDatabase, textOf } from "./testing/harness.js";
import { holdsSecret } from "./secret-shapes.js";
import type { AccountsData, AgentsData, IssuesData, ShellData, TriageData, WorkData, WorkRow } from "../web/routes.js";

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


/**
 * A connected Claude account of `who`'s, signed in unless `signed` is false, with a start address when `version` is given
 * (null: none reported yet). Returns the connection's id.
 */
async function account(db: Db, who: { id: number; login: string }, label: string, version?: number | null, signed = true) {
  const { rows } = await db.query<{ id: number }>("insert into console.agent_connections (github_id, github_login, label, client_id) values ($1, $2, $3, 'client') returning id", [who.id, who.login, label]);
  const id = Number(rows[0]?.id);
  if (signed) await signIn(db, id);
  if (version === undefined) return id;
  await db.query(
    "insert into console.agent_start_addresses (github_id, github_login, label, url, token_sealed, set_at, prompt_version) values ($1, $2, $3, 'https://api.anthropic.com/v1/claude_code/routines/trig_abcdef/fire', '\\x00', $4, $5)",
    [who.id, who.login, label, NOON, version],
  );
  return id;
}

/** A start made in the owner's `label` `minutesAgo`, with its outcome and reason, not yet taken by a session. */
const started = (db: Db, label: string, minutesAgo: number, outcome: "started" | "failed", reason: string | null = null) =>
  db.query(
    "insert into console.agent_starts (account_github_id, account_login, account_label, kind, by_github_id, by_login, outcome, reason, created_at) values ($1, $2, $3, 'test', $1, $2, $4, $5, $6)",
    [OWNER.id, OWNER.login, label, outcome, reason, new Date(NOON.getTime() - minutesAgo * 60_000)],
  );

/** The owner's accounts that wait on them, as label and flag. */
const flagged = async (db: Db) => (await waitingOn(db, personFor(PEOPLE, OWNER_IS), NOON)).accounts.rows.map((one) => [one.label, one.flag.kind]);

/** The owner's current "Account A", out-of-date "Account B" and unset-up "Account C", and the other person's out-of-date "Account D". */
async function accounts(db: Db) {
  await account(db, OWNER, "Account A", PROMPT_VERSION);
  await account(db, OWNER, "Account B", null);
  await account(db, OWNER, "Account C");
  await account(db, OTHER, "Account D", null);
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

  it("reads only the issues that could wait, and finds the same as reading every open issue would (#7776)", async () => {
    const db = await copied([
      ...TRACKER,
      // An assignee written in other letters is still theirs; an incident someone else holds still lights Health's dot.
      issue(40, { title: "[Human] Sign the form", labelled: ["P1"], assignees: [{ login: OTHER.login.toUpperCase() }] }),
      issue(41, { title: "Their incident", labelled: ["incident"], ...assigned(OTHER.login) }),
    ]);
    const all = await openIssues(db);
    for (const who of [OWNER_IS, OTHER_IS]) {
      const person = personFor(PEOPLE, who);
      const waiting = await waitingOn(db, person, NOON, ["incidents", "by_hand", "triage"]);
      // The rules home.ts applies, on every open issue.
      const mine = all.filter((one) =>
        one.assignees.length > 0 ? one.assignees.some((login) => login.toLowerCase() === who.login.toLowerCase()) : person.owner && one.claimedBy === null,
      );
      expect(numbers(waiting.incidents.rows).sort()).toEqual(numbers(mine.filter((one) => one.incident)).sort());
      expect(numbers(waiting.by_hand.rows).sort()).toEqual(numbers(mine.filter((one) => one.byHand && !one.incident && one.state !== "parked")).sort());
      expect(numbers(waiting.triage.rows).sort()).toEqual(numbers(mine.filter((one) => one.state === "triage" && !one.priority && !one.byHand && !one.incident)).sort());
      expect(waiting.anyIncident).toBe(true);
    }
    expect(numbers((await waitingOn(db, personFor(PEOPLE, OTHER_IS), NOON)).by_hand.rows)).toContain(40);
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


describe("an account that needs its person (#6879)", () => {
  it("waits on the account's own person alone, one row each with what it needs, and nothing for a healthy one", async () => {
    const db = await copied([]);
    await accounts(db);
    const mine = await waitingOn(db, personFor(PEOPLE, OWNER_IS), NOON);
    // Account A runs the current prompt and is signed in: nothing. B runs an older prompt (#6986); C has no start address.
    expect(mine.accounts.rows.map((one) => [one.label, one.flag.kind])).toEqual([
      ["Account B", "prompt"],
      ["Account C", "no_address"],
    ]);
    expect(mine.total).toBe(2);
    // Only an account's own person can fix it, so the owner is not shown Account D.
    const theirs = await waitingOn(db, personFor(PEOPLE, OTHER_IS), NOON);
    expect(theirs.accounts.rows.map((one) => one.label)).toEqual(["Account D"]);
  });

  it("is gone for that account alone once a start reports the current version", async () => {
    const db = await copied([]);
    await accounts(db);
    await account(db, OWNER, "Account E", null);
    expect(await flagged(db)).toEqual([
      ["Account B", "prompt"],
      ["Account C", "no_address"],
      ["Account E", "prompt"],
    ]);
    await db.query("update console.agent_start_addresses set prompt_version = $1, prompt_seen_at = $2 where label = 'Account B'", [PROMPT_VERSION, NOON]);
    expect(await flagged(db)).toEqual([
      ["Account C", "no_address"],
      ["Account E", "prompt"],
    ]);
  });

  it("says signed out while none of its open connections holds a live token, and not once one does", async () => {
    const db = await copied([]);
    const id = await account(db, OWNER, "Account A", PROMPT_VERSION, false);
    expect(await flagged(db)).toEqual([["Account A", "signed_out"]]);
    // An expired refresh token, a spent one, and a live one on a revoked connection all leave it signed out.
    await signIn(db, id, new Date(NOON.getTime() - 1000));
    const spent = await account(db, OWNER, "Account A", undefined, false);
    await signIn(db, spent);
    await db.query("update console.agent_tokens set used_at = $2 where connection_id = $1", [spent, NOON]);
    const revoked = await account(db, OWNER, "Account A", undefined, true);
    await db.query("update console.agent_connections set revoked_at = $2 where id = $1", [revoked, NOON]);
    expect(await flagged(db)).toEqual([["Account A", "signed_out"]]);
    // An hour's access token is enough: it can call the console now.
    await db.query("insert into console.agent_tokens (token_hash, family, connection_id, kind, expires_at) values ('\\x01', '\\x01', $1, 'access', $2)", [id, new Date(NOON.getTime() + 3_600_000)]);
    expect(await flagged(db)).toEqual([]);
  });

  it("says the token was refused while the newest start since the address was stored failed with a 401", async () => {
    const db = await copied([]);
    await account(db, OWNER, "Account A", PROMPT_VERSION);
    // A 401 from before the address was stored was the old token's.
    await db.query("update console.agent_start_addresses set set_at = $1", [new Date(NOON.getTime() - 30 * 60_000)]);
    await started(db, "Account A", 40, "failed", "http_401");
    expect(await flagged(db)).toEqual([]);
    await started(db, "Account A", 20, "failed", "http_401");
    const [row] = (await waitingOn(db, personFor(PEOPLE, OWNER_IS), NOON)).accounts.rows;
    expect(row?.flag).toEqual({ kind: "start_refused", words: "Anthropic did not take the token. Make a new one in this account", fix: { label: "Replace", href: "/settings/accounts/replace?label=Account+A", outside: false } });
    // Another failure is not the token's; and a start that went shows the token works.
    await started(db, "Account A", 15, "failed", "http_429");
    expect(await flagged(db)).toEqual([]);
    await started(db, "Account A", 12, "failed", "http_401");
    expect(await flagged(db)).toEqual([["Account A", "start_refused"]]);
    // A token that can no longer be read is put right the same way.
    await started(db, "Account A", 11, "failed", "token_unreadable");
    expect(await flagged(db)).toEqual([["Account A", "start_refused"]]);
    await db.query("update console.agent_starts set taken_at = created_at");
    await started(db, "Account A", 1, "started");
    expect(await flagged(db)).toEqual([]);
  });

  it("is one row for an account connected under two logins, as starting keys it on its person and name", async () => {
    const db = await copied([]);
    await account(db, OWNER, "Account C");
    await account(db, { id: OWNER.id, login: "octo-renamed" }, "Account C");
    expect(await flagged(db)).toEqual([["Account C", "no_address"]]);
  });

  it("says not picking up starts while a start went untaken, and names its scheduled task", async () => {
    const db = await copied([]);
    await account(db, OWNER, "Account A", PROMPT_VERSION);
    await started(db, "Account A", 15, "started");
    const [row] = (await waitingOn(db, personFor(PEOPLE, OWNER_IS), NOON)).accounts.rows;
    expect(row?.flag.kind).toBe("silent");
    expect(row?.flag.words).toMatch(/^Account A has not picked up a start since .+\. Open its scheduled task\.$/);
    expect(row?.flag.fix).toEqual({ label: "Claude tasks", href: "https://claude.ai/code/routines", outside: true });
  });
});

describe("the old Hub landing (#6948), and what waits on the reader on Work (#7180, #7600)", () => {
  async function signedIn(items: Stored[], account = OWNER) {
    const db = await copied(items);
    running = await start({ db, now: () => NOON, allowlist: [OWNER, OTHER] });
    const browser = running.browser();
    const first = await browser.signIn(account);
    const page = async (path: string) => {
      const response = await browser.get(path);
      const html = await response.text();
      return { status: response.status, html, text: textOf(html), location: response.headers.get("location") };
    };
    /** What was the Inbox's (#7600): Work's Needs you rows that are no piece of work. */
    const inbox = async (): Promise<{ hands: WorkRow[] }> => {
      const work = (await (await browser.get("/work.json")).json()) as WorkData;
      return { hands: (work.sections.find((section) => section.key === "needs_you")?.rows ?? []).filter((row) => row.mark !== null) };
    };
    const json = async <T,>(path: string) => (await (await browser.get(path)).json()) as T;
    return { db, page, first, inbox, json };
  }

  it("is gone: signing in lands on Work, which is a React page (#7600)", async () => {
    const { page, first } = await signedIn(TRACKER);
    expect(first.headers.get("location")).toBe("/");
    expect((await page("/")).location).toBe("/work");
    const work = await page("/work");
    expect(work.status).toBe(200);
    expect(work.html).toContain('<div id="app">');
    for (const absent of ["Agents now", "All of Health", "Back to the Hub", "Everything for you"]) expect(work.text).not.toContain(absent);
    expect((await page("/inbox")).location).toBe("/work");
  });

  it("sends each old Show all link where that kind lives now", async () => {
    const { page } = await signedIn(TRACKER);
    const expected: Record<string, string> = {
      // Ready pull requests live on Work's Needs you (#7420), and account warnings on Settings (#7180).
      merge: "/work",
      // What was the Inbox's is Work's Needs you (#7600).
      agents: "/work#needs_you",
      gaps: "/work#needs_you",
      // Everything stuck is a row of Work's Needs you, with its fix (#7646).
      stalled: "/work#needs_you",
      // Health › Agents is the accounts' one home (#7183).
      accounts: "/health/agents",
      // Renamed by #6879: a link written before still lands on its rows.
      prompt: "/health/agents",
      errors: "/health/errors",
      incidents: "/health",
      // Issues' list is the Roadmap's All issues tab (#7181).
      by_hand: "/roadmap?tab=issues&show=by_hand",
      triage: "/roadmap?tab=issues&show=triage",
    };
    for (const [kind, where] of Object.entries(expected)) {
      expect((await page(`/hub?show=${kind}`)).location).toBe(where);
      expect((await page(`/?show=${kind}`)).location).toBe(where);
    }
    // The Hub's own address has no page: it goes to Work, which has its place in the sidebar (#7179, #7420).
    expect((await page("/hub?show=<script>")).location).toBe("/work");
    expect((await page("/?show=<script>")).location).toBe("/work");
  });

  it("holds and counts only what waits on the reader: their agents; no by-hand issues, no triage, no merges, no accounts (#7180, #7646)", async () => {
    const { db, inbox, json } = await signedIn(TRACKER);
    await accounts(db);
    await agent(db, OWNER, "a", "blocked", 5, 33);
    const read = await inbox();
    // The blocked agent opens its page.
    expect(read.hands.map((hand) => [hand.key, hand.href, hand.mark?.symbol, hand.button])).toEqual([["agent-a", "/agents/a", expect.any(String), { kind: "open", label: "Open agent", href: "/agents/a" }]]);
    // The ready pull request, the incident, the by-hand issues and triage (the Roadmap's To triage, #7646) and the accounts
    // that need setting up live elsewhere.
    const said = JSON.stringify(read);
    for (const absent of ["Pull 10", "Staging is drifting", "Something odd", "Check on a phone", "Rotate the key", "Account B", "Account C"]) expect(said).not.toContain(absent);
    // The sidebar's one count (web/shell/sidebar.tsx, #7600): Needs you's rows, the ready pull request, which everyone sees,
    // the owner too (#7420), and the agent above. An open incident is a red dot on Health, with no number.
    expect(await json<ShellData>("/shell.json")).toMatchObject({ work: 2, incident: true });
  });

  it("holds for someone else only what is theirs, and keeps their Work number", async () => {
    const { inbox, json } = await signedIn(TRACKER, OTHER);
    // Their by-hand issue is on the Roadmap's To triage now (#7646), not Work.
    expect((await inbox()).hands.map((hand) => hand.key)).toEqual([]);
    // The ready pull request everyone is told of. The incident is the owner's, but the dot says one is open to everyone.
    expect(await json<ShellData>("/shell.json")).toMatchObject({ work: 1, incident: true });
  });

  it("draws no Health dot while no incident is open", async () => {
    const { json } = await signedIn(TRACKER.filter((one) => one.number !== 20));
    expect((await json<ShellData>("/shell.json")).incident).toBe(false);
  });

  it("finds By hand and Triage on All issues, as links with their numbers and no sidebar badge (#7076, #7181)", async () => {
    const { json } = await signedIn(TRACKER);
    const board = await json<IssuesData>("/roadmap/issues.json");
    expect(board.views.map((view) => [view.word, view.count, view.on, view.href])).toEqual([
      ["By hand", "3", false, "/roadmap?tab=issues&show=by_hand"],
      ["Triage", "4", false, "/roadmap?tab=issues&show=triage"],
    ]);
    // By hand: the open `[human]` issues, any state but parked, by priority then last change.
    const hand = await json<IssuesData>("/roadmap/issues.json?show=by_hand");
    expect(hand.views[0]).toMatchObject({ on: true, href: "/roadmap?tab=issues" });
    expect(hand.byHand?.rows.map((row) => row.number)).toEqual([22, 21, 24]);
    expect(JSON.stringify(hand)).not.toContain("Held for now");
    expect(hand.allSections).toBe("/roadmap?tab=issues");
  });

  it("says an account that needs its person on Health › Agents and Starting agents, not on Work (#7180, #7183)", async () => {
    const { db, page, inbox, json } = await signedIn([]);
    await accounts(db);
    await account(db, OWNER, "Account E", PROMPT_VERSION, false);
    await account(db, OWNER, "Account F", PROMPT_VERSION);
    await started(db, "Account F", -1, "failed", "http_401");
    await account(db, OWNER, "Account G", PROMPT_VERSION);
    await started(db, "Account G", 15, "started");
    expect((await inbox()).hands).toEqual([]);
    expect((await json<ShellData>("/shell.json")).work).toBe(0);
    const agents = await page("/health/agents.json");
    const rows = (JSON.parse(agents.html) as AgentsData).accounts;
    const rowOf = (label: string) => rows.find((row) => row.label === `Account ${label}`);
    // One row each, its one state in the glossary's words, the flag's sentence, and the one place that puts it right.
    // An older saved prompt is put right on Starting agents, which holds the prompt to copy, Claude's tasks and the test start.
    expect(rowOf("B")).toMatchObject({ state: "needs_setup", word: "Needs setup", reason: "Saved prompt is out of date", action: { kind: "setup", label: "Set up", href: "/settings/accounts", outside: false } });
    expect(rowOf("C")).toMatchObject({ state: "needs_setup", reason: "Set up starting", action: { href: "/settings/accounts?setup=Account+C", outside: false } });
    expect(rowOf("E")).toMatchObject({ reason: "Sign this account in to the console again: reconnect the console's connector in Claude", action: { href: "/settings/gateway" } });
    expect(rowOf("F")).toMatchObject({ reason: "Anthropic did not take the token. Make a new one in this account", action: { href: "/settings/accounts/replace?label=Account+F" } });
    // Not picking up starts, with no usage meter connected: said with since when, where that came from on hover, and Test.
    expect(rowOf("G")).toMatchObject({ state: "not_picking_up", action: { kind: "test" } });
    expect(rowOf("G")?.word).toMatch(/^Usage not connected · no start taken since /);
    expect(rowOf("G")?.about).toMatch(/A start made on .+ was never picked up/);
    expect(rowOf("A")).toMatchObject({ state: "ready", word: "Usage not connected", action: null });
    // No stored token reaches the read: the rows say what to do, never what is stored.
    expect(holdsSecret(agents.html)).toBe(false);
    // Starting agents shows every account, with the row's one state from the same rule (facts.ts `accountState`).
    const settings = await json<AccountsData>("/settings/accounts.json");
    const said = (label: string) => settings.accounts.find((row) => row.label === `Account ${label}`)?.lines.map((line) => line.text).join(" ") ?? "";
    expect(said("B")).toContain("prompt has not reported a version");
    expect(said("A")).toContain("current prompt");
    expect(said("F")).toContain("Anthropic did not take the token. Make a new one in this account.");
    expect(said("E")).toContain("Sign this account in to the console again: reconnect the console's connector in Claude.");
    expect(settings.accounts.filter((row) => row.word === "Needs setup").map((row) => row.label)).toEqual(expect.arrayContaining(["Account B", "Account C", "Account E", "Account F"]));
    // Each out-of-date row offers the prompt to copy (beside the page's own): Account B's and Account D's.
    expect(settings.accounts.filter((row) => row.stale).map((row) => row.label).sort()).toEqual(["Account B", "Account D"]);
    // At its limit, the limit's state wins (one per row), and the prompt can still be copied from the row.
    await markLimit(db, { githubId: OWNER.id, label: "Account B" }, { until: new Date(NOON.getTime() + 3_600_000), by: OWNER.login, byAgent: false }, NOON);
    const rowB = (await json<AccountsData>("/settings/accounts.json")).accounts.find((row) => row.label === "Account B");
    expect(rowB).toMatchObject({ symbol: "wt", stale: true });
    expect(rowB?.word).toMatch(/^Out of usage until /);
  });

  it("shows every issue done by hand on All issues, not only the first few", async () => {
    const many = Array.from({ length: WAITING_FIRST + 2 }, (_, index) => issue(100 + index, { title: `[human] Step ${index}` }));
    const { json } = await signedIn([...many, issue(30, { labelled: ["triage"] })]);
    const hand = await json<IssuesData>("/roadmap/issues.json?show=by_hand");
    expect(hand.byHand?.rows).toHaveLength(WAITING_FIRST + 2);
    expect(hand.byHand?.total).toBe(String(WAITING_FIRST + 2));
  });

  it("holds nothing for a reader with nothing of theirs, and draws no badge", async () => {
    const { inbox, json } = await signedIn([issue(33, { labelled: ["P2"] }), issue(30, { labelled: ["triage"] })], OTHER);
    expect(await inbox()).toEqual({ hands: [] });
    expect((await json<ShellData>("/shell.json")).work).toBe(0);
  });

  it("hands a title over as text, for the page to draw as text", async () => {
    const { page, json } = await signedIn([issue(40, { title: "[human] <img src=x onerror=alert(1)>" })]);
    expect((await json<TriageData>("/roadmap/triage.json")).rows[0]?.title).toBe("<img src=x onerror=alert(1)>");
    const html = (await page("/issues/40")).html;
    expect(html).not.toContain("<img src=x");
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
  });
});
