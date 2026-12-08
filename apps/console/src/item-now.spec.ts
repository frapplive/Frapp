import { afterEach, describe, expect, it } from "vitest";

import { createCards } from "./cards.js";
import type { Db } from "./db.js";
import { storeItems } from "./github-copy.js";
import { personFor } from "./home.js";
import { readSidebar } from "./http/sidebar.js";
import { createSavedState, itemsNow, readyToMergeSaved, refreshItems, stuckSaved, type SavedState } from "./item-now.js";
import { createQueue } from "./queue.js";
import { roadmap } from "./roadmap.js";
import { noteRuleArrived } from "./settings.js";
import { stuckNow, sweepStalls } from "./stalls.js";
import { createStarts } from "./starts.js";
import { issue, type Stored } from "./testing/fake-github.js";
import { OWNER, STRANGER, testDatabase } from "./testing/harness.js";
import { metered, meteredDb } from "./timing.js";

/**
 * Saved state (#7177): what is written when a thing changes is what facts.ts
 * and the Stuck list say on read, a refresh writes only what changed, and a
 * reader that cannot trust the rows works it out as before.
 */

const HOUR = 3_600_000;
const QUIET = new Date("2026-12-01T00:00:00Z");
const after = (hours: number, minutes = 0) => new Date(QUIET.getTime() + hours * HOUR + minutes * 60_000);

const open: Db[] = [];
const states: SavedState<never>[] = [];
afterEach(async () => {
  for (const state of states.splice(0)) state.stop();
  await Promise.all(open.splice(0).map((db) => db.close()));
});

const quiet = (number: number, labels: string[], over: Parameters<typeof issue>[1] = {}) => issue(number, { labelled: labels, updated_at: QUIET.toISOString(), ...over });
/** A pull request the team opened (its author has a connection here), so one with failed checks and nobody on it is stuck. */
const teamPull = (number: number, body: string) =>
  issue(number, { title: `Team pull ${number}`, body, pull_request: { merged_at: null }, user: { login: OWNER.login }, updated_at: QUIET.toISOString() });

let connections = 0;
async function session(db: Db, on: number, at: Date, branch: string | null = null) {
  connections += 1;
  const { rows } = await db.query<{ id: number }>("insert into console.agent_connections (github_id, github_login, label, client_id) values ($1, $2, $3, 'client') returning id", [
    OWNER.id,
    OWNER.login,
    `Account ${connections}`,
  ]);
  await db.query("insert into console.agent_sessions (id, connection_id, started_at, last_seen_at, working_on, state, checked_in_at, branch) values ($1, $2, $3, $3, $4, 'working', $3, $5)", [
    `s${connections}`.padEnd(43, "x"),
    rows[0]?.id,
    at,
    on,
    branch,
  ]);
}

/** What the copy holds of a pull request's details: green and clean unless it has failed checks. */
const held = (db: Db, number: number, branch: string, failed = 0) =>
  db.query(
    "insert into console.github_pulls (number, head_sha, head_ref, base_ref, additions, deletions, changed_files, mergeable, mergeable_state, auto_merge, " +
      "checks_total, checks_passed, checks_failed, checks_running, failed_checks, review, in_queue, item_updated_at, read_at) " +
      "values ($1, $2, $3, 'main', 1, 1, 1, true, $4, false, 30, $5, $6, 0, $7::jsonb, 'none', false, $8, $8)",
    [number, "a".repeat(40), branch, failed ? "unstable" : "clean", 30 - failed, failed, JSON.stringify(failed ? ["lint"] : []), QUIET],
  );

/**
 * An epic with a stuck claim under it, a claim under no epic whose own pull request is red, a pull request
 * ready to merge, one red with nobody on it (stuck), issues in triage and the backlog, and a closed one.
 */
async function seeded() {
  const items: Stored[] = [
    issue(100, { title: "Epic" }),
    quiet(101, ["in-progress", "P2"], { title: "Under the epic", parent: 100 }),
    issue(102, { parent: 100, labelled: ["P2"] }),
    quiet(300, ["in-progress", "P2"], { title: "Under no epic" }),
    issue(500, { labelled: ["triage"] }),
    issue(501, { state: "closed", updated_at: QUIET.toISOString() }),
    teamPull(400, "Fixes #300"),
    teamPull(401, "Fixes #102"),
    teamPull(402, "Fixes #500"),
  ];
  const db = await testDatabase();
  open.push(db);
  await storeItems(db, items, QUIET);
  await noteRuleArrived(db, new Date("2026-11-01T00:00:00Z"));
  await session(db, 101, QUIET, "claude/one");
  await session(db, 300, QUIET, "claude/three");
  await held(db, 400, "claude/three", 1);
  await held(db, 401, "claude/ready");
  await held(db, 402, "claude/loose", 1);
  await sweepStalls({ db, acts: null, now: after(4) });
  return db;
}

const versions = async (db: Db) =>
  new Map((await db.query<{ number: number; version: number }>("select number, version from console.item_now")).rows.map((row) => [row.number, row.version]));

function cardsOn(db: Db, now: Date) {
  const starts = createStarts({ db, fire: () => Promise.reject(new Error("no")), key: () => null, now: () => now });
  return createCards({ db, queue: createQueue({ db, starts, now: () => now }), now: () => now });
}
const personOf = (account: { id: number; login: string }) => personFor({ allowlist: [OWNER, STRANGER] }, { githubId: account.id, login: account.login });

describe("saved state", () => {
  it("saves what facts.ts and the Stuck list say on read, so the Roadmap and the sidebar read the same from it", async () => {
    const db = await seeded();
    const now = after(4);
    await refreshItems(db, now);
    const { rows } = await db.query<{ number: number; is_pull: boolean; state: string; symbol: string; stuck_fix: string | null; reasons: string[] }>(
      "select number, is_pull, state, symbol, stuck_fix, reasons from console.item_now order by number",
    );
    expect(rows.map((row) => ({ number: row.number, isPull: row.is_pull, state: row.state, symbol: row.symbol, stuckFix: row.stuck_fix, reasons: row.reasons }))).toEqual(
      (await itemsNow(db, now)).sort((a, b) => a.number - b.number).map(({ number, isPull, state, symbol, stuckFix, reasons }) => ({ number, isPull, state, symbol, stuckFix, reasons })),
    );
    // The fixture holds each kind: a stuck claim, a claim whose red pull request is its fix, a pull request ready, one stuck.
    const row = (number: number) => rows.find((one) => one.number === number);
    expect(row(101)).toMatchObject({ state: "in_progress", stuck_fix: "restart" });
    expect(row(300)).toMatchObject({ state: "in_progress", stuck_fix: "fix_checks" });
    expect(row(401)).toMatchObject({ state: "ready_to_merge", symbol: "wt", stuck_fix: null });
    expect(row(402)).toMatchObject({ state: "needs_fix", symbol: "bad", stuck_fix: "fix_checks" });
    expect(row(501)).toMatchObject({ state: "done", symbol: "ok" });

    expect(await stuckSaved(db)).toEqual((await stuckNow(db, now)).map((one) => (one.kind === "pull" ? { kind: "pull", number: one.number, closes: one.closes } : { kind: "claim", number: one.number })).sort((a, b) => a.number - b.number));
    const trusted = () => Promise.resolve(true);
    expect(await roadmap(db, now, { all: true, saved: trusted })).toEqual(await roadmap(db, now, { all: true }));
    const cards = cardsOn(db, now);
    for (const account of [OWNER, STRANGER]) {
      expect(await readSidebar({ db, cards, saved: trusted }, personOf(account), now)).toEqual(await readSidebar({ db, cards }, personOf(account), now));
    }
    expect(await readyToMergeSaved(db)).toBe(1);
  });

  it("writes only the rows that changed: an agent turning up on a red pull request's issue rewrites that pull request alone", async () => {
    const db = await seeded();
    expect((await refreshItems(db, after(4))).length).toBeGreaterThan(0);
    // Nothing changed: nothing is written.
    expect(await refreshItems(db, after(4))).toEqual([]);
    const before = await versions(db);
    // A check-in on #500, which #402 closes: someone is on it now, so #402 is no longer stuck, until they have been gone the live time.
    await session(db, 500, after(4));
    expect(await refreshItems(db, after(4, 1))).toEqual([402]);
    const now = await versions(db);
    expect(now.get(402)).toBe((before.get(402) ?? 0) + 1);
    for (const [number, version] of before) if (number !== 402) expect(now.get(number), `#${number}`).toBe(version);
    const { rows } = await db.query<{ stuck_fix: string | null; stale_at: Date | null }>("select stuck_fix, stale_at from console.item_now where number = 402");
    expect(rows[0]?.stuck_fix).toBeNull();
    expect(rows[0]?.stale_at).toEqual(after(4, 11));
    // The clock alone turns it stuck again once the agent has been gone the live time: the tick's refresh finds its stale_at passed.
    // #400 (the red pull request of the stuck claim on #300, so the claim's fix and not stuck itself) is written again too, its stale_at
    // having passed, but nothing a reader sees changed, so its version stays.
    expect(await refreshItems(db, after(4, 12))).toEqual([400, 402]);
    expect((await db.query<{ stuck_fix: string | null }>("select stuck_fix from console.item_now where number = 402")).rows[0]?.stuck_fix).toBe("fix_checks");
    const later = await versions(db);
    expect(later.get(402)).toBe((now.get(402) ?? 0) + 1);
    expect(later.get(400)).toBe(now.get(400));
  });

  it("moves the ready-to-merge count when a pull request's checks turn green, and drops a row closed more than a day ago", async () => {
    const db = await seeded();
    await refreshItems(db, after(4));
    expect(await readyToMergeSaved(db)).toBe(1);
    await db.query("update console.github_pulls set checks_failed = 0, checks_passed = 30, failed_checks = '[]'::jsonb, mergeable_state = 'clean' where number = 402");
    expect(await refreshItems(db, after(4))).toEqual([402]);
    expect(await readyToMergeSaved(db)).toBe(2);
    // #501 was closed at QUIET: past a day later it has no row.
    expect(await refreshItems(db, after(25))).toContain(501);
    expect((await versions(db)).has(501)).toBe(false);
  });

  it("is read only once its first refresh landed, and falls back to working it out when a refresh fails", async () => {
    const db = await seeded();
    const logs: string[] = [];
    const now = after(4);
    const cards = cardsOn(db, now);
    const saved = createSavedState({ db, now: () => now, log: (line) => logs.push(line), people: () => [], sidebarOf: (person, at) => readSidebar({ db, cards }, person, at) });
    states.push(saved as SavedState<never>);
    expect(await saved.settled()).toBe(false);
    await saved.refresh();
    expect(await saved.settled()).toBe(true);
    // A change heard makes the rows untrusted until the refresh it starts has landed: a reader meanwhile works it out itself.
    await db.query("update console.github_pulls set checks_failed = 0, checks_passed = 30, failed_checks = '[]'::jsonb, mergeable_state = 'clean' where number = 402");
    saved.heard({ areas: ["pulls"] });
    expect(await saved.settled()).toBe(false);
    await expect.poll(() => saved.settled()).toBe(true);
    expect(await readyToMergeSaved(db)).toBe(2);
    // An agent's change is written a few seconds later, not at once; the rows are untrusted until then too.
    saved.heard({ areas: ["agents"] });
    expect(await saved.settled()).toBe(false);
    // A refresh that fails leaves the rows untrusted, so the sidebar counts from the board instead, and says so in the log.
    await db.exec("alter table console.item_now rename to item_now_gone");
    await saved.refresh();
    expect(await saved.settled()).toBe(false);
    expect(logs.some((line) => line.includes('"saved_state_failed"') && line.includes('"items"'))).toBe(true);
    const sidebar = await readSidebar({ db, cards, saved: () => saved.settled() }, personOf(STRANGER), now);
    expect(sidebar.pulls).toBe(2);
  });

  it("reads a person's sidebar in one query once it was saved after the newest change, and works it out again after one", async () => {
    const db = await seeded();
    const now = after(4);
    const cards = cardsOn(db, now);
    const counted = meteredDb(db);
    const saved = createSavedState({ db: counted, now: () => now, log: () => {}, people: () => [], sidebarOf: (person, at) => readSidebar({ db: counted, cards }, person, at) });
    states.push(saved as SavedState<never>);
    const person = personOf(STRANGER);
    const queries = async () => {
      let body: unknown;
      const meter = await metered(async (meter) => {
        body = await saved.sidebar(person);
        return meter;
      });
      return { queries: meter.queries, body };
    };
    const first = await queries();
    // Saved behind the read: wait for the row.
    await expect.poll(async () => (await db.query("select 1 from console.sidebar_now")).rows.length).toBe(1);
    const cold = await queries();
    expect(cold.queries).toBe(1);
    expect(cold.body).toEqual(first.body);
    saved.heard({ areas: ["agents"] });
    expect((await queries()).queries).toBeGreaterThan(1);
    // The playbook and Health change nothing it shows.
    await expect.poll(async () => (await queries()).queries).toBe(1);
    saved.heard({ areas: ["playbook", "health"] });
    expect((await queries()).queries).toBe(1);
  });
});
