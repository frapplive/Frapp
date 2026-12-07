import { afterEach, describe, expect, it } from "vitest";

import type { Db } from "./db.js";
import { storeItems } from "./github-copy.js";
import { personFor, WAITING_ALONE, WAITING_FIRST, waitingOn } from "./home.js";
import { holdsSecret } from "./secret-shapes.js";
import { PROMPT_VERSION } from "./starts.js";
import { markLimit } from "./usage.js";
import { issue, type Stored } from "./testing/fake-github.js";
import { OWNER, type Running, signedIn as signIn, start, testDatabase, textOf } from "./testing/harness.js";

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

describe("the old Hub landing (#6948)", () => {
  /** `hub: true` is the console with its Hub on; left out, it is off, as the console runs while hub-switch.ts `HUB_ENABLED` is false (#7172). */
  async function signedIn(items: Stored[], account = OWNER, hub = false) {
    const db = await copied(items);
    running = await start({ db, now: () => NOON, allowlist: [OWNER, OTHER], hub });
    const browser = running.browser();
    const first = await browser.signIn(account);
    const page = async (path: string) => {
      const response = await browser.get(path);
      const html = await response.text();
      return { status: response.status, html, text: textOf(html), location: response.headers.get("location") };
    };
    return { db, page, first };
  }

  it("is gone: with the Hub on, signing in lands on the Hub, which is the #dev channel, with none of the landing's lists", async () => {
    const { db, page, first } = await signedIn(TRACKER, OWNER, true);
    expect(first.headers.get("location")).toBe("/");
    expect((await page("/")).location).toBe("/hub");
    expect((await page("/hub")).location).toBe("/hub/dev");
    await agent(db, OWNER, "a", "blocked", 5, 33);
    const hub = await page("/hub/dev");
    expect(hub.status).toBe(200);
    expect(hub.html).toMatch(/<a class="rw on" href="\/hub" aria-current="page">/);
    expect(hub.html).toContain('placeholder="Message #dev"');
    for (const absent of ["For you", "Agents now", "All of Health", "Pull requests to merge", "Back to the Hub", "Everything for you"]) expect(hub.text).not.toContain(absent);
  });

  it("is gone: with the Hub off (#7172), signing in lands on the Inbox, with none of the landing's lists", async () => {
    const { page, first } = await signedIn(TRACKER);
    expect(first.headers.get("location")).toBe("/");
    expect((await page("/")).location).toBe("/inbox");
    const inbox = await page("/inbox");
    expect(inbox.status).toBe(200);
    expect(inbox.html).toMatch(/<a class="rw on" href="\/inbox" aria-current="page">/);
    // The Inbox has its own "Pull requests to merge" (#7076); the rest of the landing is nowhere.
    for (const absent of ["Agents now", "All of Health", "Back to the Hub", "Everything for you"]) expect(inbox.text).not.toContain(absent);
  });

  it.each([false, true])("sends each old Show all link where that kind lives now (Hub on: %s)", async (hub) => {
    const { page } = await signedIn(TRACKER, OWNER, hub);
    const expected: Record<string, string> = {
      merge: "/inbox#merge",
      agents: "/inbox#agents",
      gaps: "/inbox#gaps",
      // Every stalled claim is a row on the Stuck page (#7173).
      stalled: "/inbox/stalls",
      accounts: "/inbox#accounts",
      // Renamed by #6879: a link written before still lands on its rows.
      prompt: "/inbox#accounts",
      errors: "/health",
      incidents: "/health",
      by_hand: "/issues?show=by_hand",
      triage: "/issues?show=triage",
    };
    for (const [kind, where] of Object.entries(expected)) {
      expect((await page(`/hub?show=${kind}`)).location).toBe(where);
      expect((await page(`/?show=${kind}`)).location).toBe(where);
    }
    expect((await page("/hub?show=<script>")).location).toBe(hub ? "/hub/dev" : "/inbox");
  });

  it("counts in the Inbox only what waits on the reader alone, and draws exactly the rows it counts (#7076)", async () => {
    const { db, page } = await signedIn(TRACKER);
    await agent(db, OWNER, "a", "blocked", 5, 33);
    const inbox = await page("/inbox");
    // The ready pull request and the blocked agent: each a row that opens where its one press is.
    expect(inbox.html).toContain('<section class="st" id="merge">');
    expect(inbox.html).toContain('<div class="r t ac" id="merge-10">');
    expect(inbox.html).toContain('<a class="tt el" href="/pulls/10">Pull 10</a>');
    // Merging is never the console's: the row's press opens GitHub.
    expect(inbox.html).toContain('href="https://github.com/frapplive/Frapp/pull/10" target="_blank" rel="noreferrer" aria-label="Merge #10 on GitHub"');
    expect(inbox.html).toContain('<section class="st" id="agents">');
    // The agent is drawn as the Agents page draws it (agent-view-pages.ts `agentRow`).
    expect(inbox.html).toMatch(/<section class="st" id="agents">[\s\S]*?<a class="r t ag" href="\/agents\/a">/);
    // Incidents, by hand, triage and stalled claims live elsewhere now.
    for (const gone of ['id="incidents"', 'id="by_hand"', 'id="triage"', 'id="stalled"', "/issues/20/investigate"]) expect(inbox.html).not.toContain(gone);
    for (const absent of ["Check on a phone", "Something odd", "Staging is drifting"]) expect(inbox.text).not.toContain(absent);
    // The blocked agent's account has no start address, so it is a third row, under Accounts (#6879).
    expect(inbox.html).toContain('<section class="st" id="accounts">');
    const rows = inbox.html.match(/ id="(?:merge|gap|account)-[^"]+"|<a class="r t ag" |<article class="cd/g) ?? [];
    expect(rows).toHaveLength(3);
    expect(inbox.html).toMatch(/<span class="el">Inbox<\/span><span class="ct" title="3">3<\/span>/);
    // The owner's ready pull request is an Inbox row, so the Pull requests row carries no number for them.
    expect(inbox.html).toContain('<span class="el">Pull requests</span></a>');
    // An open incident is a red dot on Health, with its words and no number.
    expect(inbox.html).toMatch(/<span class="el">Health<\/span><span class="sbd bad" role="img" aria-label="Open incident" title="Open incident"><\/span><\/a>/);
  });

  it("counts nothing in the Inbox for someone with nothing of theirs, and keeps their Pull requests number (#7076)", async () => {
    const { page } = await signedIn(TRACKER, OTHER);
    const inbox = await page("/inbox");
    expect(inbox.html).not.toContain('id="merge-');
    expect(inbox.html).toContain('<span class="el">Inbox</span></a>');
    expect(inbox.html).toContain('<span class="el">Pull requests</span><span class="ct" title="1">1</span>');
    // The incident is the owner's, but the dot says one is open to everyone.
    expect(inbox.html).toContain('<span class="sbd bad" role="img" aria-label="Open incident"');
  });

  it("draws no Health dot while no incident is open", async () => {
    const { page } = await signedIn(TRACKER.filter((one) => one.number !== 20));
    expect((await page("/inbox")).html).not.toContain('class="sbd bad"');
  });

  it("finds By hand and Triage on Issues, as links with their numbers and no sidebar badge (#7076)", async () => {
    const { page } = await signedIn(TRACKER);
    const board = await page("/issues");
    expect(board.html).toContain('<nav class="mid fl iv" aria-label="Issue views"><a class="chip" href="/issues?show=by_hand">By hand <span class="n">3</span></a><a class="chip" href="/issues?show=triage">Triage <span class="n">4</span></a></nav>');
    expect(board.html).toMatch(/<span class="el">Issues<\/span><\/a>/);
    // By hand: the open `[human]` issues, any state but parked, by priority then last change.
    const hand = await page("/issues?show=by_hand");
    expect(hand.html).toContain('<a class="chip on" href="/issues" aria-current="true">By hand <span class="n">3</span></a>');
    expect([...hand.html.matchAll(/<a class="tb" href="\/issues\/(\d+)"/g)].map((match) => Number(match[1]))).toEqual([22, 21, 24]);
    expect(hand.text).not.toContain("Held for now");
    expect(hand.html).toContain('<a href="/issues">All sections</a>');
  });

  it("draws an account that needs its person in the Inbox as a row that does the job, counts it, and says it on Starting agents", async () => {
    const { db, page } = await signedIn([]);
    await accounts(db);
    await account(db, OWNER, "Account E", PROMPT_VERSION, false);
    await account(db, OWNER, "Account F", PROMPT_VERSION);
    await started(db, "Account F", -1, "failed", "http_401");
    await account(db, OWNER, "Account G", PROMPT_VERSION);
    await started(db, "Account G", 15, "started");
    const needs = await page("/inbox");
    expect(needs.html).toContain('<section class="st" id="accounts">');
    // One row each, the flag's sentence first, then the account; the setup's order decides which flag (starts.ts `accountFlag`).
    expect(needs.text).toContain("Accounts 5");
    expect(needs.text).toContain("Saved prompt is out of date Account B · has not reported a version");
    expect(needs.text).toContain("Set up starting Account C");
    expect(needs.text).toContain("Sign this account in to the console again: reconnect the console's connector in Claude Account E");
    for (const absent of ["Account A", "Account D"]) expect(needs.text).not.toContain(absent);
    const rowOf = (label: string) => {
      const at = needs.html.indexOf(`id="account-${OWNER.id}-Account-${label}"`);
      return needs.html.slice(at, needs.html.indexOf('<div class="r t', at + 10) > 0 ? needs.html.indexOf('<div class="r t', at + 10) : needs.html.indexOf("</section>", at));
    };
    // An older prompt keeps its three actions: copy the prompt, open Claude's tasks, start a test that comes back here. No dismiss.
    const prompt = rowOf("B");
    expect(needs.html).toContain(`<div class="r t top ac" id="account-${OWNER.id}-Account-B">`);
    expect(prompt).toContain('title="Out of date"');
    expect(prompt).toContain('aria-label="Copy the prompt"');
    expect(prompt).toContain('href="https://claude.ai/code/routines" target="_blank"');
    expect(prompt).toContain('action="/settings/accounts/test"');
    expect(prompt).not.toMatch(/Dismiss/i);
    expect(prompt).not.toContain('name="from"');
    // The others carry their one fix.
    expect(rowOf("C")).toContain('href="/settings/accounts/setup?label=Account+C"');
    expect(rowOf("C")).toContain('title="No start address"');
    expect(rowOf("E")).toContain('href="/settings/gateway"');
    expect(rowOf("E")).toContain('title="Signed out"');
    expect(needs.text).toContain("Anthropic did not take the token. Make a new one in this account Account F");
    expect(rowOf("F")).toContain('title="Start refused"');
    expect(rowOf("F")).toContain('href="/settings/accounts/replace?label=Account+F"');
    // Not picking up starts: its scheduled task, opened in a new tab, and a test start, which still goes.
    expect(needs.text).toMatch(/Account G has not picked up a start since .+ Open its scheduled task\. Account G/);
    expect(rowOf("G")).toContain('title="Not picking up starts"');
    expect(rowOf("G")).toContain('href="https://claude.ai/code/routines" target="_blank"');
    expect(rowOf("G")).toContain('action="/settings/accounts/test"');
    expect(rowOf("C")).not.toContain('action="/settings/accounts/test"');
    expect(needs.html).toMatch(/<span class="el">Inbox<\/span><span class="ct" title="5">5<\/span>/);
    // No stored token reaches the page: the rows say what to do, never what is stored.
    const section = needs.html.slice(needs.html.indexOf('<section class="st" id="accounts">'), needs.html.indexOf("</section>", needs.html.indexOf('id="accounts"')));
    // (Leaving out the prompt the copy button holds, and the page's own form tokens.)
    expect(holdsSecret(section.replace(/data-copy="[^"]*"/g, "").replace(/<input type="hidden"[^>]*>/g, ""))).toBe(false);
    // Starting agents shows every account, and says it with the row's one state symbol, from the same rule.
    const settings = await page("/settings/accounts");
    expect(settings.text).toContain("Saved prompt has not reported a version");
    expect(settings.text).toContain("Runs the current prompt");
    expect(settings.html.match(/title="Out of date"/g)?.length).toBe(2);
    expect(settings.html.match(/title="Signed out"/g)?.length).toBe(1);
    expect(settings.html.match(/title="Start refused"/g)?.length).toBe(1);
    expect(settings.text).toContain("Anthropic did not take the token. Make a new one in this account.");
    expect(settings.text).toContain("Sign this account in to the console again: reconnect the console's connector in Claude.");
    // Each out-of-date row carries the copy control too: the heading's, Account B's and Account D's.
    expect(settings.html.match(/aria-label="Copy the prompt"/g)?.length).toBe(3);
    // At its limit, the limit's symbol wins (one per row), and the prompt can still be copied from the row.
    await markLimit(db, { githubId: OWNER.id, label: "Account B" }, { until: new Date(NOON.getTime() + 3_600_000), by: OWNER.login, byAgent: false }, NOON);
    const limited = await page("/settings/accounts");
    const rowB = limited.html.slice(limited.html.indexOf('id="account-' + OWNER.id + '-Account-B"'));
    expect(rowB.slice(0, rowB.indexOf('id="account-', 10))).toContain('title="At its limit"');
    expect(rowB.slice(0, rowB.indexOf('id="account-', 10))).not.toContain('title="Out of date"');
    expect(limited.html.match(/aria-label="Copy the prompt"/g)?.length).toBe(3);
  });

  it("shows every issue done by hand on Issues, not only the first few", async () => {
    const many = Array.from({ length: WAITING_FIRST + 2 }, (_, index) => issue(100 + index, { title: `[human] Step ${index}` }));
    const { page } = await signedIn([...many, issue(30, { labelled: ["triage"] })]);
    const hand = await page("/issues?show=by_hand");
    expect(hand.html.match(/<a class="tb" /g)).toHaveLength(WAITING_FIRST + 2);
    expect(hand.text).toContain(`By hand ${WAITING_FIRST + 2}`);
  });

  it("leaves out a kind with nothing waiting on the reader", async () => {
    const { page } = await signedIn([issue(33, { labelled: ["P2"] }), issue(30, { labelled: ["triage"] })], OTHER);
    const needs = await page("/inbox");
    for (const absent of ["Incidents", "By hand", "Triage, no priority", "Pull requests to merge", "Agents waiting on you"]) expect(needs.text).not.toContain(absent);
  });

  it("escapes a title", async () => {
    const { page } = await signedIn([pull(10, { title: "<img src=x onerror=alert(1)>" })]);
    const needs = await page("/inbox");
    expect(needs.html).not.toContain("<img src=x");
    expect(needs.html).toContain("&lt;img src=x onerror=alert(1)&gt;");
  });
});
