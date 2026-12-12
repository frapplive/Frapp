import { afterEach, describe, expect, it, vi } from "vitest";

import { checkIn } from "./agent-door.js";
import { clock } from "./day.js";
import type { Db } from "./db.js";
import { storeItems } from "./github-copy.js";
import { createQueue, SILENT_SLOT_HOURS, type Placed } from "./queue.js";
import { movedNotice, movedStartOf, moveStart } from "./moves.js";
import { DEFAULT_AT_A_TIME, setAtATime, setMeterStops, STARTS_AN_HOUR } from "./settings.js";
import { createStarts, giveBack, GIVE_BACK_MINUTES, METER_FRESH_MINUTES, NotStarted, PROMPT_VERSION, sealKey, type Fire } from "./starts.js";
import { buildInLine } from "./plan-standing.js";
import { queueRowWords } from "./facts.js";
import { pressesOn } from "./presses.js";
import { issue } from "./testing/fake-github.js";
import { OWNER, testDatabase } from "./testing/harness.js";

/**
 * The start queue (#7018): every start but a test waits in one line, and the
 * runner starts the top row while fewer agents run than "At a time" allows.
 * Anthropic is never called: `fire` is a stand-in that hands each start its
 * own session.
 */

const NOON = new Date("2026-12-06T17:00:00Z");
const URL_A = "https://api.anthropic.com/v1/claude_code/routines/trig_01ABCDEFGHJKLMNOPQRSTUVW/fire";
const URL_B = "https://api.anthropic.com/v1/claude_code/routines/trig_01ZYXWVUTSRQPONMLKJHGFED/fire";
const TOKEN = "sk-ant-oat01-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const KEY = sealKey("a secret only the machine holds");
const owner = { githubId: OWNER.id, login: OWNER.login };

const open: Db[] = [];
afterEach(async () => {
  await Promise.all(open.splice(0).map((db) => db.close()));
});

/** A console with issues 1 to 9 and, by default, one account that can be started. */
async function desk({
  labels = ["Account A"],
  hub = false,
  ids = "in_link",
}: {
  labels?: string[];
  hub?: boolean;
  /**
   * What Anthropic answers a start with. "in_link": an id the session's own link carries, as these tests first assumed.
   * "cse": a `cse_…` id and page, which no session's link carries (what production answers, #7196). "url_only": a `cse_…`
   * id, and a page carrying the `session_…` id. "none": no id and no page.
   */
  ids?: "in_link" | "cse" | "url_only" | "none";
} = {}) {
  /** How many times the queue said the line moved: what tells open pages to read it again. */
  const told = { changed: 0 };
  const db = await testDatabase();
  open.push(db);
  await storeItems(db, Array.from({ length: 9 }, (_, at) => issue(at + 1)), NOON);
  let clock = NOON;
  let made = 0;
  const fired: { url: string; text: string }[] = [];
  const fire: Fire = (url, _token, text) => {
    made += 1;
    fired.push({ url, text });
    const n = String(made).padStart(2, "0");
    if (ids === "none") return Promise.resolve({ ok: true, sessionId: null, sessionUrl: null });
    if (ids === "cse") return Promise.resolve({ ok: true, sessionId: `cse_${n}`, sessionUrl: `https://claude.ai/code/cse_${n}` });
    if (ids === "url_only") return Promise.resolve({ ok: true, sessionId: `cse_${n}`, sessionUrl: `https://claude.ai/code/session_${n}` });
    return Promise.resolve({ ok: true, sessionId: `session_${n}`, sessionUrl: `https://claude.ai/code/session_${n}` });
  };
  // `hub` is said outright, off unless asked for, so nothing here changes with hub-switch.ts `HUB_ENABLED` (#7172).
  const starts = createStarts({ db, fire, key: () => KEY, now: () => clock, hub });
  const connections = new Map<string, number>();
  for (const [at, label] of labels.entries()) {
    const { rows } = await db.query<{ id: string | number }>(
      "insert into console.agent_connections (github_id, github_login, label, client_id, client_name, last_used_at) values ($1, $2, $3, 'frapp-console', 'Claude', $4) returning id",
      [OWNER.id, OWNER.login, label, NOON],
    );
    connections.set(label, Number(rows[0]?.id));
    await starts.setAddress(owner, label, at === 0 ? URL_A : URL_B, TOKEN);
    // Its task runs the current prompt, as a test start would have shown.
    await db.query("update console.agent_start_addresses set prompt_seen_at = $2, prompt_version = $3 where label = $1", [label, NOON, PROMPT_VERSION]);
  }
  const queue = createQueue({ db, starts, now: () => clock, hub, changed: () => void (told.changed += 1) });
  const plan = (number: number, extra: { after?: number } = {}) => queue.add({ kind: "plan", issue: number, account: null, by: owner, ...extra });
  /** A session of the start the queue made for `start`, checked in on its issue: what Anthropic's session does first. */
  const checkedIn = async (start: number, state: string, issueNumber: number | null = null, at = clock) => {
    const label = (await db.query<{ account_label: string; session_id: string }>("select account_label, session_id from console.agent_starts where id = $1", [start])).rows[0];
    await db.query(
      "insert into console.agent_sessions (id, connection_id, client_name, started_at, last_seen_at, working_on, session_link, state, checked_in_at) values ($1, $2, 'claude', $3, $3, $4, $5, $6, $3) " +
        "on conflict (id) do update set state = excluded.state, last_seen_at = excluded.last_seen_at, checked_in_at = excluded.checked_in_at",
      [`mcp-${start}`, connections.get(label?.account_label ?? "") ?? 0, at, issueNumber, `https://claude.ai/code/${label?.session_id ?? ""}`, state],
    );
  };
  /** Any MCP session, as it stands after a call: whose account, what it checked in on and with which link, and when it began. */
  const session = async (
    id: string,
    { label = "Account A", on = null, state = null, link = null, began = clock }: { label?: string; on?: number | null; state?: string | null; link?: string | null; began?: Date } = {},
  ) => {
    await db.query(
      "insert into console.agent_sessions (id, connection_id, client_name, started_at, last_seen_at, working_on, session_link, state, checked_in_at) values ($1, $2, 'claude', $3, $4, $5, $6, $7, $4) " +
        "on conflict (id) do update set state = excluded.state, working_on = excluded.working_on, session_link = excluded.session_link, last_seen_at = excluded.last_seen_at, checked_in_at = excluded.checked_in_at",
      [id, connections.get(label) ?? 0, began, clock, on, link, state],
    );
  };
  /** The session calls get_start for a start made in its account. */
  const took = (start: number, id: string, label = "Account A") => starts.steps(start, { githubId: OWNER.id, label }, id, PROMPT_VERSION);
  /** The start numbers that hold a slot, with how each one's session was tied (null: no session yet). */
  const holding = async () => (await queue.runningStarts()).map((one) => [one.start, one.session?.tiedBy ?? null]);
  return {
    db,
    starts,
    queue,
    told,
    plan,
    fired,
    checkedIn,
    session,
    took,
    holding,
    tick: (minutes: number) => {
      clock = new Date(clock.getTime() + minutes * 60_000);
    },
    now: () => clock,
  };
}

const startedId = (placed: Placed) => {
  if (placed.state !== "started") throw new Error(`Waiting: ${placed.reason ?? ""}`);
  return placed.started.id;
};

describe("the start queue", () => {
  it(`runs ${DEFAULT_AT_A_TIME} at a time, and the next starts when one finishes, goes silent, or its issue closes`, async () => {
    const { db, queue, plan, fired, checkedIn, tick } = await desk();
    const first = [];
    for (const number of [1, 2, 3, 4, 5]) first.push(startedId(await plan(number)));
    expect(await queue.running()).toBe(5);

    // The sixth waits, first in line, and nothing is sent to Anthropic for it.
    const sixth = await plan(6);
    expect(sixth).toMatchObject({ state: "waiting", place: 1 });
    expect(fired).toHaveLength(5);
    expect(await plan(7)).toMatchObject({ state: "waiting", place: 2 });
    expect((await queue.line()).map((row) => [row.issue, row.place])).toEqual([
      [6, 1],
      [7, 2],
    ]);

    // One checks in done: its slot frees, and the next pass starts the top row.
    await checkedIn(first[0] ?? 0, "done", 1);
    await queue.runOnce();
    expect(fired).toHaveLength(6);
    expect(JSON.parse(fired[5]?.text ?? "{}")).toMatchObject({ kind: "plan", issue: 6 });
    expect((await queue.line()).map((row) => [row.issue, row.place])).toEqual([[7, 1]]);

    // One still working whose issue closes is over too.
    await checkedIn(first[1] ?? 0, "working", 2);
    await queue.runOnce();
    expect(fired).toHaveLength(6);
    await db.query("update console.github_items set state = 'closed' where number = 2");
    await queue.runOnce();
    expect(fired).toHaveLength(7);
    expect(await queue.line()).toEqual([]);

    // Past SILENT_SLOT_HOURS with no call from them, the rest hold no slot.
    tick(SILENT_SLOT_HOURS * 60 + 1);
    expect(await queue.running()).toBe(0);
  });

  it("goes to Admin first when no account is named", async () => {
    const { starts, plan } = await desk({ labels: ["Burner Account", "Frapp Devs Admin"] });
    expect(await plan(1)).toMatchObject({ state: "started", started: { account: "Frapp Devs Admin" } });
    expect((await starts.recent()).map((row) => row.account)).toEqual(["Frapp Devs Admin"]);
  });

  it("keeps a start waiting, not refused, when every account is full this hour, and starts it when the hour has room", async () => {
    const { db, queue, plan, fired, tick } = await desk();
    // The account's hour is used up by starts that are no longer running (no answer: counted, but holding no slot).
    for (let at = 0; at < STARTS_AN_HOUR; at += 1)
      await db.query(
        "insert into console.agent_starts (account_github_id, account_login, account_label, kind, issue, by_github_id, by_login, outcome, reason, created_at) values ($1, $2, 'Account A', 'plan', null, $1, $2, 'failed', 'no_answer', $3)",
        [OWNER.id, OWNER.login, NOON],
      );
    const placed = await plan(1);
    expect(placed).toMatchObject({ state: "waiting", place: 1 });
    expect(placed.state === "waiting" ? placed.reason : "").toMatch(/started 25 agents in the last hour/);
    expect(fired).toHaveLength(0);
    // A named account that is full waits too.
    expect(await queue.add({ kind: "plan", issue: 2, account: { githubId: OWNER.id, label: "Account A" }, by: owner })).toMatchObject({ state: "waiting" });

    tick(61);
    await queue.runOnce();
    expect(fired.map((one) => JSON.parse(one.text).issue)).toEqual([1, 2]);
  });

  it("hands a second press the row or start of the first, and refuses a start whose own checks fail", async () => {
    const { queue, plan } = await desk();
    const running = [];
    for (const number of [1, 2, 3, 4, 5]) running.push(startedId(await plan(number)));
    const waiting = await plan(6);
    expect(waiting).toMatchObject({ state: "waiting" });
    // A second press while the first waits is handed that row (#7182), not refused.
    expect(await plan(6)).toMatchObject({ state: "waiting", row: waiting.row, already: true });
    // And one while the first is running is handed that start.
    expect(await plan(1)).toMatchObject({ state: "started", already: true, started: { id: running[0] } });
    // A build with no plan waiting is refused at once, with no row left in line.
    const refused = await queue.add({ kind: "build", issue: 7, account: null, by: owner }).catch((error: unknown) => error);
    expect(refused).toBeInstanceOf(NotStarted);
    expect((refused as Error).message).toBe("No plan is waiting on #7. Start with a plan.");
    expect((await queue.line()).map((row) => row.issue)).toEqual([6]);
  });

  it("lets a person or the owner cancel a waiting row, and nobody else", async () => {
    const { queue, plan } = await desk();
    for (const number of [1, 2, 3, 4, 5]) await plan(number);
    const waiting = await plan(6);
    const row = waiting.state === "waiting" ? waiting.row : 0;
    expect(await queue.cancel(row, { githubId: 99, login: "someone", owner: false })).toBe(false);
    expect(await queue.cancel(row, { githubId: 99, login: "paul", owner: true })).toBe(true);
    expect(await queue.cancel(row, { githubId: 99, login: "paul", owner: true })).toBe(false);
    expect(await queue.line()).toEqual([]);
  });

  it("starts a row now for the owner (#7353): it drops its after once the owner said so, goes first, and starts when a slot is free", async () => {
    const { db, queue, plan, fired, checkedIn } = await desk();
    const first = [];
    for (const number of [1, 2, 3, 4, 5]) first.push(startedId(await plan(number)));
    const six = (await plan(6)).row;
    const seven = (await plan(7, { after: 8 })).row;
    const paul = { githubId: OWNER.id, login: OWNER.login, owner: true };

    expect(await queue.startNow(seven, { ...paul, owner: false }, true)).toEqual({ refused: "not_allowed" });
    // It waits on #8, which is open: refused until the owner was asked and said Start anyway.
    expect(await queue.startNow(seven, paul, false)).toMatchObject({ refused: "asks_first", row: { id: seven, after: 8, afterMet: false } });
    expect((await queue.line()).map((one) => [one.issue, one.after])).toEqual([
      [6, null],
      [7, 8],
    ]);
    // An earlier pass's reason is not said again: the pass this press runs says why it still waits, or nothing does.
    await db.query("update console.agent_queue set reason = 'Every account is full this hour.' where id = $1", [seven]);
    // Every slot is full: it goes first, no longer waits on #8, and says it is first in line.
    expect(await queue.startNow(seven, paul, true)).toEqual({ top: true, issue: 7, reason: null });
    expect((await queue.line()).map((one) => [one.issue, one.after, one.place])).toEqual([
      [7, null, 1],
      [6, null, 2],
    ]);
    expect(fired).toHaveLength(5);
    // A slot frees (the plan on #1 finished): Start now on #6 puts it above #7 and starts it at once.
    await checkedIn(first[0] ?? 0, "waiting_for_review", 1);
    const started = await queue.startNow(six, paul, false);
    expect(started).toEqual({ started: expect.any(Number), issue: 6 });
    expect(fired.map((one) => JSON.parse(one.text).issue)).toEqual([1, 2, 3, 4, 5, 6]);
    expect((await queue.line()).map((one) => one.issue)).toEqual([7]);
    // A row no longer waiting, or held, is not started now.
    expect(await queue.startNow(six, paul, false)).toEqual({ refused: "not_waiting" });
    await db.query("update console.agent_queue set state = 'held' where id = $1", [seven]);
    expect(await queue.startNow(seven, paul, true)).toEqual({ refused: "not_waiting" });

    const { rows: written } = await db.query<{ detail: Record<string, unknown> }>("select detail from console.audit_log where action = 'queue_started_now' order by id");
    expect(written.map((one) => one.detail)).toEqual([
      { row: seven, kind: "plan", issue: 7, after: 8 },
      { row: six, kind: "plan", issue: 6, after: null },
    ]);
  });

  it("lets the owner move a waiting row to the top, between two rows, and to the end, and writes it down", async () => {
    const { db, queue, plan } = await desk();
    for (const number of [1, 2, 3, 4, 5]) await plan(number);
    const rows = new Map<number, number>();
    for (const number of [6, 7, 8, 9]) {
      const placed = await plan(number);
      rows.set(number, placed.row);
    }
    const row = (number: number) => rows.get(number) ?? 0;
    const paul = { githubId: OWNER.id, login: OWNER.login, owner: true };
    const order = async () => (await queue.line()).map((one) => [one.issue, one.place]);

    expect(await queue.move(row(9), { top: true }, paul)).toBe(true);
    expect(await order()).toEqual([[9, 1], [6, 2], [7, 3], [8, 4]]);
    // Right above #8: between #7 and #8.
    expect(await queue.move(row(9), { before: row(8) }, paul)).toBe(true);
    expect(await order()).toEqual([[6, 1], [7, 2], [9, 3], [8, 4]]);
    // Above the first row is the top.
    expect(await queue.move(row(8), { before: row(6) }, paul)).toBe(true);
    expect(await order()).toEqual([[8, 1], [6, 2], [7, 3], [9, 4]]);
    expect(await queue.move(row(8), { end: true }, paul)).toBe(true);
    expect(await order()).toEqual([[6, 1], [7, 2], [9, 3], [8, 4]]);
    // Before the row under it already: it stays where it is.
    expect(await queue.move(row(7), { before: row(9) }, paul)).toBe(true);
    expect(await order()).toEqual([[6, 1], [7, 2], [9, 3], [8, 4]]);

    const { rows: written } = await db.query<{ detail: Record<string, unknown> }>("select detail from console.audit_log where action = 'queue_moved' order by id");
    expect(written.map((one) => one.detail)).toEqual([
      { row: row(9), kind: "plan", issue: 9, to: "top", before: null },
      { row: row(9), kind: "plan", issue: 9, to: "before", before: row(8) },
      { row: row(8), kind: "plan", issue: 8, to: "before", before: row(6) },
      { row: row(8), kind: "plan", issue: 8, to: "end", before: null },
      { row: row(7), kind: "plan", issue: 7, to: "before", before: row(9) },
    ]);
  });

  it("refuses a move by anyone but the owner, of a row that started or was removed, and before a row that left the line", async () => {
    const { queue, plan } = await desk();
    const first = await plan(1);
    for (const number of [2, 3, 4, 5]) await plan(number);
    const sixth = await plan(6);
    const seventh = await plan(7);
    const paul = { githubId: OWNER.id, login: OWNER.login, owner: true };
    // Its own asker, when not the owner, may cancel it but not reorder the line.
    expect(await queue.move(seventh.row, { top: true }, { githubId: OWNER.id, login: OWNER.login, owner: false })).toBe(false);
    expect(await queue.move(first.row, { end: true }, paul)).toBe(false);
    expect(await queue.move(seventh.row, { before: first.row }, paul)).toBe(false);
    expect(await queue.move(seventh.row, { before: seventh.row }, paul)).toBe(false);
    expect(await queue.cancel(sixth.row, paul)).toBe(true);
    expect(await queue.move(sixth.row, { top: true }, paul)).toBe(false);
    expect(await queue.move(seventh.row, { before: sixth.row }, paul)).toBe(false);
    expect((await queue.line()).map((one) => one.issue)).toEqual([7]);
  });

  it("starts the row the owner moved to the top first, at once when a slot is free", async () => {
    const { queue, plan, fired, checkedIn } = await desk();
    const first = startedId(await plan(1));
    for (const number of [2, 3, 4, 5]) await plan(number);
    await plan(6);
    const seventh = await plan(7);
    await queue.move(seventh.row, { top: true }, { githubId: OWNER.id, login: OWNER.login, owner: true });
    await checkedIn(first, "done", 1);
    await queue.runOnce();
    expect(JSON.parse(fired[5]?.text ?? "{}")).toMatchObject({ kind: "plan", issue: 7 });
    expect((await queue.line()).map((one) => one.issue)).toEqual([6]);
  });

  it("tells open pages the line moved, and runs the line at once so the moved row takes a slot that was free", async () => {
    const { queue, plan, fired, checkedIn, told } = await desk();
    const first = startedId(await plan(1));
    for (const number of [2, 3, 4, 5]) await plan(number);
    await plan(6);
    const seventh = await plan(7);
    const paul = { githubId: OWNER.id, login: OWNER.login, owner: true };

    // Every slot taken: the move starts nothing, and says once that the line moved.
    const before = told.changed;
    await queue.move(seventh.row, { top: true }, paul);
    expect(told.changed).toBe(before + 1);
    expect(fired).toHaveLength(5);

    // A slot frees and no pass has run since. The move runs one itself: nothing here calls runOnce.
    await checkedIn(first, "done", 1);
    await queue.move(seventh.row, { end: true }, paul);
    await vi.waitFor(() => expect(fired).toHaveLength(6));
    expect(JSON.parse(fired[5]?.text ?? "{}")).toMatchObject({ kind: "plan", issue: 6 });
  });

  it("still puts a row between two others after the same gap has been halved more times than a number can hold", async () => {
    const { queue, plan } = await desk();
    for (const number of [1, 2, 3, 4, 5]) await plan(number);
    const rows = new Map<number, number>();
    for (const number of [6, 7, 8]) rows.set(number, (await plan(number)).row);
    const row = (number: number) => rows.get(number) ?? 0;
    const paul = { githubId: OWNER.id, login: OWNER.login, owner: true };
    // #7 and #8 take turns going right above the other, under #6: each move halves the gap under #6.
    for (let turn = 0; turn < 70; turn += 1) {
      const [moved, other] = turn % 2 === 0 ? [8, 7] : [7, 8];
      expect(await queue.move(row(moved), { before: row(other) }, paul)).toBe(true);
      expect((await queue.line()).map((one) => one.issue), `turn ${turn}`).toEqual([6, moved, other]);
    }
  }, 60_000);

  it("lists the starts that hold a slot, as many as it counts, each with its row and the session it became", async () => {
    const { queue, plan, checkedIn, tick } = await desk();
    const placed = [];
    for (const number of [1, 2, 3]) placed.push(await plan(number));
    const second = startedId(placed[1] as Placed);
    await checkedIn(second, "working", 2);
    const [first, , third] = placed.map((one) => startedId(one as Placed));
    expect((await queue.runningStarts()).map(({ start, issue, title, account, startedAt, row, session }) => ({ start, issue, title, account, startedAt, row, session: session?.id ?? null }))).toEqual([
      { start: first, issue: 1, title: "Issue 1", account: "Account A", startedAt: NOON, row: placed[0]?.row, session: null },
      { start: second, issue: 2, title: "Issue 2", account: "Account A", startedAt: NOON, row: placed[1]?.row, session: `mcp-${second}` },
      { start: third, issue: 3, title: "Issue 3", account: "Account A", startedAt: NOON, row: placed[2]?.row, session: null },
    ]);
    // One done: it holds no slot, in the list as in the count.
    await checkedIn(second, "done", 2);
    expect((await queue.runningStarts()).map((one) => one.issue)).toEqual([1, 3]);
    expect(await queue.running()).toBe(2);
    tick(SILENT_SLOT_HOURS * 60 + 1);
    expect(await queue.runningStarts()).toEqual([]);
    expect(await queue.running()).toBe(0);
  });

  it("takes a row out of the line once its issue is closed, so nothing starts on it", async () => {
    const { db, queue, plan } = await desk();
    for (const number of [1, 2, 3, 4, 5]) await plan(number);
    await plan(6);
    await db.query("update console.github_items set state = 'closed' where number = 6");
    await queue.runOnce();
    expect(await queue.line()).toEqual([]);
  });

  it("puts a posted plan's build in line waiting for a yes, under the plan's own row, and the yes takes its place", async () => {
    const { starts, queue, plan, fired, checkedIn } = await desk();
    const planned = startedId(await plan(1));
    expect(await plan(2)).toMatchObject({ state: "started" });
    for (const number of [3, 4, 5]) await plan(number);
    expect(await plan(6)).toMatchObject({ state: "waiting" });
    const posted = await starts.planPosted(1, "The plan.", { githubId: OWNER.id, login: OWNER.login, label: "Account A", session: "planner" });
    // Right under the plan's start, so above the plan for #6 that waits.
    expect((await queue.line()).map((row) => [row.kind, row.issue, row.state])).toEqual([
      ["build", 1, "needs_yes"],
      ["plan", 6, "waiting"],
    ]);
    // The yes: the row takes its place, ahead of #6's plan.
    expect(await queue.add({ kind: "build", issue: 1, plan: posted, account: null, by: owner })).toMatchObject({ state: "waiting", place: 1 });
    // A newer plan replaces the one said yes to: its row goes.
    const newer = await starts.planPosted(1, "A better plan.", { githubId: OWNER.id, login: OWNER.login, label: "Account A", session: "planner" });
    expect((await queue.line()).map((row) => [row.kind, row.issue, row.state, row.plan])).toEqual([
      ["build", 1, "needs_yes", newer],
      ["plan", 6, "waiting", null],
    ]);
    // A slot frees: a build waiting for a yes is passed over, and the plan under it starts.
    await checkedIn(planned, "done", 1);
    await queue.runOnce();
    expect(fired).toHaveLength(6);
    expect((await queue.line()).map((row) => [row.kind, row.state])).toEqual([["build", "needs_yes"]]);
  });

  it("sends a build given back for never checking in back to waiting for a yes", async () => {
    const { db, starts, queue, plan, tick, now } = await desk();
    startedId(await plan(1));
    const posted = await starts.planPosted(1, "The plan.", { githubId: OWNER.id, login: OWNER.login, label: "Account A", session: "planner" });
    // The plan's own session checked in, so the account picks up starts.
    await db.query("insert into console.agent_sessions (id, connection_id, client_name, started_at, last_seen_at, state, checked_in_at) select 'planner', id, 'claude', $1, $1, 'done', $1 from console.agent_connections", [now()]);
    tick(11);
    const built = startedId(await queue.add({ kind: "build", issue: 1, plan: posted, account: null, by: owner }));
    tick(GIVE_BACK_MINUTES + 1);
    expect((await giveBack(db, now())).map((one) => one.start)).toEqual([built]);
    expect((await queue.line()).map((row) => [row.kind, row.state, row.startId])).toEqual([["build", "needs_yes", null]]);
  });

  it("takes no Hub answer while the Hub is off, at the line or at the start, and keeps no row (#7172)", async () => {
    const { db, queue, starts, fired } = await desk();
    const { rows } = await db.query<{ id: string | number }>("insert into console.hub_messages (channel, body, github_id, github_login, created_at) values ('dev', '@Claude why?', $1, $2, $3) returning id", [OWNER.id, OWNER.login, NOON]);
    const ask = { kind: "answer", issue: null, message: Number(rows[0]?.id), account: { githubId: OWNER.id, label: "Account A" }, by: owner } as const;
    await expect(queue.add(ask)).rejects.toThrow("The Hub is off for now (#7172).");
    await expect(starts.start(ask)).rejects.toThrow("The Hub is off for now (#7172).");
    expect(await queue.line()).toEqual([]);
    expect((await db.query("select 1 from console.agent_starts where kind = 'answer'")).rows).toEqual([]);
    expect(fired).toHaveLength(0);
  });

  it("keeps no start of the hour back while the Hub is off: a plan may be the 25th, and the 26th is the hour's limit (#7172)", async () => {
    const { starts, fired } = await desk();
    const account = { githubId: OWNER.id, label: "Account A" };
    expect((await starts.accounts())[0]).toMatchObject({ room: 25, planRoom: 25 });
    for (let made = 1; made <= 25; made += 1) await starts.start({ kind: "plan", issue: 100 + made, account, by: owner });
    expect(fired).toHaveLength(25);
    expect((await starts.accounts())[0]).toMatchObject({ room: 0, planRoom: 0 });
    const refused = await starts.start({ kind: "plan", issue: 200, account, by: owner }).catch((error: unknown) => (error as Error).message);
    expect(refused).toBe("Account A has started 25 agents in the last hour, which is the most for one account.");
    expect(refused).not.toContain("Hub");
  });

  it("refuses an answer that was already waiting in line when the Hub went off, and says why on its message (#7172)", async () => {
    const { db, queue } = await desk();
    const { rows } = await db.query<{ id: string | number }>("insert into console.hub_messages (channel, body, github_id, github_login, created_at) values ('dev', '@Claude why?', $1, $2, $3) returning id", [OWNER.id, OWNER.login, NOON]);
    const message = Number(rows[0]?.id);
    await db.query("insert into console.agent_queue (kind, message, by_github_id, by_login, account_github_id, account_label, position, state) values ('answer', $1, $2, $3, $2, 'Account A', 0, 'waiting')", [message, OWNER.id, OWNER.login]);
    await queue.runOnce();
    expect((await db.query("select state, reason from console.agent_queue")).rows).toEqual([{ state: "refused", reason: "The Hub is off for now (#7172)." }]);
    expect((await db.query("select answer_problem from console.hub_messages where id = $1", [message])).rows).toEqual([{ answer_problem: "The Hub is off for now (#7172)." }]);
  });

  it("puts a Hub answer at the top of the line", async () => {
    const { db, queue, plan } = await desk({ hub: true });
    for (const number of [1, 2, 3, 4, 5]) await plan(number);
    await plan(6);
    const { rows } = await db.query<{ id: string | number }>("insert into console.hub_messages (channel, body, github_id, github_login, created_at) values ('dev', '@Claude why?', $1, $2, $3) returning id", [OWNER.id, OWNER.login, NOON]);
    const message = Number(rows[0]?.id);
    expect(await queue.add({ kind: "answer", issue: null, message, account: { githubId: OWNER.id, label: "Account A" }, by: owner })).toMatchObject({ state: "waiting", place: 1 });
    expect((await queue.line()).map((row) => row.kind)).toEqual(["answer", "plan"]);
  });

  it("holds a row with `after` until that issue closes", async () => {
    const { db, queue, plan, fired } = await desk();
    // It waits on #2, not on a slot, so it has no place (#7353).
    expect(await plan(1, { after: 2 })).toMatchObject({ state: "waiting", place: null });
    expect(fired).toHaveLength(0);
    // Later rows are not held up behind it.
    expect(await plan(3)).toMatchObject({ state: "started" });
    await db.query("update console.github_items set state = 'closed' where number = 2");
    await queue.runOnce();
    expect(fired.map((one) => JSON.parse(one.text).issue)).toEqual([3, 1]);
  });

  it("holds a plan or a build whose issue is blocked until its blockers close, and says what it waits for (#7181)", async () => {
    const { db, queue, plan, fired } = await desk();
    await db.query("update console.github_items set body = 'Blocked by #2, #3', text_blockers = null where number = 1");
    expect(await plan(1)).toMatchObject({ state: "waiting" });
    expect(fired).toHaveLength(0);
    // Later rows are not held up behind it.
    expect(await plan(4)).toMatchObject({ state: "started" });
    const [row] = await queue.forIssue(1);
    // It waits on its blockers, not on a slot: no place, and the owner's Start now cannot wave them through.
    expect(row).toMatchObject({ state: "waiting", blockedBy: [2, 3], place: null });
    expect(await queue.startNow(row?.id ?? 0, { owner: true, githubId: OWNER.id, login: OWNER.login }, true)).toEqual({ refused: "not_started", reason: "#1 is blocked by #2 and #3, still open. It can start once they close." });
    expect(queueRowWords(row as NonNullable<typeof row>)).toBe("Waits for #2 and #3");
    await db.query("update console.github_items set state = 'closed' where number = 2");
    await queue.runOnce();
    expect((await queue.forIssue(1))[0]).toMatchObject({ state: "waiting", blockedBy: [3] });
    await db.query("update console.github_items set state = 'closed' where number = 3");
    await queue.runOnce();
    expect(fired.map((one) => JSON.parse(one.text).issue)).toEqual([4, 1]);
  });

  it("never holds back a test start, which goes straight to starts.ts", async () => {
    const { starts, plan, fired } = await desk();
    for (const number of [1, 2, 3, 4, 5]) await plan(number);
    expect(await plan(6)).toMatchObject({ state: "waiting" });
    expect(await starts.start({ kind: "test", issue: null, account: { githubId: OWNER.id, label: "Account A" }, by: owner })).toMatchObject({ kind: "test" });
    expect(fired).toHaveLength(6);
  });

  it("frees a plan's slot once it checks in waiting for review, and keeps a build's while it watches its pull request", async () => {
    const { queue, plan, starts, fired, checkedIn } = await desk();
    const first = startedId(await plan(1));
    for (const number of [2, 3, 4, 5]) await plan(number);
    expect(await plan(6)).toMatchObject({ state: "waiting" });
    // A plan's steps end at waiting_for_review: its slot frees.
    await checkedIn(first, "waiting_for_review", 1);
    await queue.runOnce();
    expect(fired).toHaveLength(6);
    // A build at waiting_for_review is still at work on its pull request.
    const posted = await starts.planPosted(1, "The plan.", { githubId: OWNER.id, login: OWNER.login, label: "Account A", session: "planner" });
    const placed = await queue.add({ kind: "build", issue: 1, plan: posted, account: null, by: owner });
    expect(placed).toMatchObject({ state: "waiting", place: 1 });
  });

  it("checks a row again when it reaches the top: a parked issue, or an ended connection, is not started", async () => {
    const { db, queue, plan, fired, checkedIn } = await desk();
    const first = [];
    for (const number of [1, 2, 3, 4, 5]) first.push(startedId(await plan(number)));
    await plan(6);
    const { rows } = await db.query<{ id: string | number }>("select id from console.agent_connections limit 1");
    await queue.add({ kind: "plan", issue: 7, account: null, by: owner, agent: { connectionId: Number(rows[0]?.id), label: "Account A", session: "asker" } });
    await db.query(`update console.github_items set labels = '[{"name":"parked"}]'::jsonb where number = 6`);
    await db.query("update console.agent_connections set revoked_at = $1", [NOON]);
    await checkedIn(first[0] ?? 0, "done", 1);
    await queue.runOnce();
    expect(fired).toHaveLength(5);
    expect(await queue.line()).toEqual([]);
    const { rows: gone } = await db.query<{ issue: number; state: string; reason: string }>("select issue, state, reason from console.agent_queue where issue in (6, 7) order by issue");
    expect(gone).toEqual([
      { issue: 6, state: "refused", reason: "#6 is on hold: held on GitHub." },
      { issue: 7, state: "refused", reason: "The connection that asked for it has been ended." },
    ]);
  });

  it("gives a cancelled yes back: the build waits for a yes again and its card opens", async () => {
    const { db, starts, queue, plan } = await desk();
    for (const number of [1, 2, 3, 4, 5]) await plan(number);
    const card = { question: "Build it?", options: [{ label: "Build it", effect: "Starts the build.", recommended: true, builds: true }, { label: "Hold", effect: "Starts nothing.", recommended: false, builds: false }], reason: "" };
    const posted = await starts.planPosted(8, "The plan.", { githubId: OWNER.id, login: OWNER.login, label: "Account A", session: "planner" }, card);
    await db.query("update console.agent_cards set state = 'answered', answer_option = 0, answered_by_login = $1, answered_at = $2", [OWNER.login, NOON]);
    const yes = await queue.add({ kind: "build", issue: 8, plan: posted, account: null, by: owner });
    // A build waiting for a yes has no place: only rows that will start are counted.
    expect(yes).toMatchObject({ state: "waiting", place: 1 });
    expect(await queue.cancel(yes.row, { githubId: OWNER.id, login: OWNER.login, owner: false })).toBe(true);
    expect((await queue.line()).map((row) => [row.kind, row.state, row.place])).toEqual([["build", "needs_yes", null]]);
    expect((await db.query<{ state: string }>("select state from console.agent_cards")).rows).toEqual([{ state: "open" }]);
  });

  const CARD = {
    question: "Build it?",
    options: [
      { label: "Build it", effect: "Starts the build.", recommended: true, builds: true },
      { label: "Hold", effect: "Starts nothing.", recommended: false, builds: false },
    ],
    reason: "",
  };
  const planner = { githubId: OWNER.id, login: OWNER.login, label: "Account A", session: "planner" };

  it("hands a second yes on the same plan the row already in line, and still refuses a newer plan's and the planner's own (#7187)", async () => {
    const { db, starts, queue, plan } = await desk();
    for (const number of [1, 2, 3, 4, 5]) await plan(number);
    const posted = await starts.planPosted(8, "The plan.", planner, CARD);
    const first = await queue.add({ kind: "build", issue: 8, plan: posted, account: null, by: owner });
    expect(first).toEqual({ state: "waiting", row: first.row, place: 1, reason: null });
    // The same yes again is not an error: the same row, said to have been there already, and nothing new in line.
    const second = await queue.add({ kind: "build", issue: 8, plan: posted, account: null, by: owner });
    expect(second).toEqual({ state: "waiting", row: first.row, place: 1, reason: null, already: true });
    expect((await queue.line()).map((row) => [row.kind, row.state])).toEqual([["build", "waiting"]]);
    // The guards that belong to the yes still come first.
    const { rows } = await db.query<{ id: string | number }>("select id from console.agent_connections limit 1");
    await expect(queue.add({ kind: "build", issue: 8, plan: posted, account: null, by: owner, agent: { connectionId: Number(rows[0]?.id), label: "Account A", session: "planner" } })).rejects.toThrow(/session that posted a plan/);
    await expect(queue.add({ kind: "build", issue: 8, plan: posted + 1, account: null, by: owner })).rejects.toThrow(/newer plan/);
    // Any other second press is handed its row too (#7182).
    const six = await plan(6);
    expect(await plan(6)).toMatchObject({ row: six.row, already: true });
    // Its place is counted among the rows the runner will start: another build said yes to goes above it.
    const other = await starts.planPosted(9, "Another plan.", planner, CARD);
    expect(await queue.add({ kind: "build", issue: 9, plan: other, account: null, by: owner })).toMatchObject({ state: "waiting", place: 1 });
    expect((await starts.planFor(8))?.standing).toEqual({ kind: "queued", row: first.row, place: 2 });
    expect((await starts.planFor(9))?.standing).toMatchObject({ kind: "queued", place: 1 });
    expect(await queue.add({ kind: "build", issue: 8, plan: posted, account: null, by: owner })).toMatchObject({ row: first.row, place: 2, already: true });
    expect((await queue.line()).map((row) => [row.issue, row.place])).toEqual([
      [9, 1],
      [8, 2],
      [6, 3],
    ]);
  });

  it("answers the plan's open card when its build joins the line, says who, and opens it again when the row is cancelled or refused (#7187)", async () => {
    const { db, starts, queue, plan, checkedIn } = await desk();
    const first = [];
    for (const number of [1, 2, 3, 4, 5]) first.push(startedId(await plan(number)));
    const posted = await starts.planPosted(8, "The plan.", planner, CARD);
    const { rows } = await db.query<{ id: string | number }>("select id from console.agent_connections limit 1");
    const cardOf = async () => (await db.query<{ state: string; answer_option: number | null; answered_by_login: string | null }>("select state, answer_option, answered_by_login from console.agent_cards where plan_id = $1", [posted])).rows[0];
    expect(await cardOf()).toMatchObject({ state: "open" });
    // An agent adds the build after a person said yes in chat: that is the plan's yes, so the card is not left open.
    const yes = await queue.add({ kind: "build", issue: 8, plan: posted, account: null, by: owner, agent: { connectionId: Number(rows[0]?.id), label: "Account A", session: "hub" } });
    expect(await cardOf()).toEqual({ state: "answered", answer_option: null, answered_by_login: OWNER.login });
    const { rows: logged } = await db.query<{ actor_login: string; detail: Record<string, unknown> | string }>("select actor_login, detail from console.audit_log where action = 'card_answered'");
    const detail = typeof logged[0]?.detail === "string" ? (JSON.parse(logged[0].detail) as Record<string, unknown>) : logged[0]?.detail;
    expect([logged.length, logged[0]?.actor_login, detail]).toEqual([1, OWNER.login, expect.objectContaining({ issue: 8, option: null, queue_row: yes.row, agent: "Account A" })]);

    // Cancelled: the yes is taken back, and the card is there to answer again.
    expect(await queue.cancel(yes.row, { githubId: OWNER.id, login: OWNER.login, owner: true })).toBe(true);
    expect(await cardOf()).toMatchObject({ state: "open", answered_by_login: null });

    // Queued again, and the console dies while starting it: the row leaves the line, and the yes is taken back with it.
    const lost = await queue.add({ kind: "build", issue: 8, plan: posted, account: null, by: owner });
    await db.query("update console.agent_queue set state = 'starting', changed_at = $2 where id = $1", [lost.row, new Date(NOON.getTime() - 10 * 60_000)]);
    await queue.runOnce();
    expect((await db.query<{ state: string }>("select state from console.agent_queue where id = $1", [lost.row])).rows).toEqual([{ state: "removed" }]);
    expect(await cardOf()).toMatchObject({ state: "open" });

    // Queued again, then refused when it reaches the top (its issue was parked meanwhile): open again too.
    await queue.add({ kind: "build", issue: 8, plan: posted, account: null, by: owner });
    expect(await cardOf()).toMatchObject({ state: "answered" });
    await db.query(`update console.github_items set labels = '[{"name":"parked"}]'::jsonb where number = 8`);
    await checkedIn(first[0] ?? 0, "done", 1);
    await queue.runOnce();
    expect((await queue.line()).map((row) => [row.kind, row.state])).toEqual([["build", "needs_yes"]]);
    expect(await cardOf()).toMatchObject({ state: "open" });
    // A yes that finds its row back at needs a yes is told why, never that it is in line.
    await db.query(`update console.github_items set labels = '[]'::jsonb where number = 8`);
  });

  it("puts right what was queued before: an open card whose build is in line is answered, and a build waiting for a yes on a plan answered with no build leaves the line (#7187)", async () => {
    const { db, starts, queue, plan, now } = await desk();
    for (const number of [1, 2, 3, 4, 5]) await plan(number);
    const [queued, held, back] = [await starts.planPosted(6, "Queued.", planner, CARD), await starts.planPosted(7, "Held.", planner, CARD), await starts.planPosted(8, "Given back.", planner, CARD)];
    // 6: its build was put in line while its card stayed open (card 116 of the issue).
    await db.query("update console.agent_queue set state = 'waiting', reason = null, by_login = 'octo-other', by_github_id = 77 where plan_id = $1", [queued]);
    // 7: answered Hold, and its build still waits for a yes (row 17 of the issue).
    await db.query("update console.agent_cards set state = 'answered', answer_option = 1, answered_by_login = $2, answered_at = $3 where plan_id = $1", [held, OWNER.login, now()]);
    // 8: answered Hold too, then built from the issue's page, and that build was given back: its row is newer than the answer, and it does need a yes again.
    await db.query("update console.agent_cards set state = 'answered', answer_option = 1, answered_by_login = $2, answered_at = $3 where plan_id = $1", [back, OWNER.login, now()]);
    await db.query("update console.agent_queue set changed_at = $2 where plan_id = $1", [back, new Date(now().getTime() + 60_000)]);

    await queue.runOnce();
    const { rows: cards } = await db.query<{ plan_id: string | number; state: string; answered_by_login: string | null }>("select plan_id, state, answered_by_login from console.agent_cards order by plan_id");
    expect(cards.map((card) => [Number(card.plan_id), card.state, card.answered_by_login])).toEqual([
      [queued, "answered", "octo-other"],
      [held, "answered", OWNER.login],
      [back, "answered", OWNER.login],
    ]);
    const { rows: line } = await db.query<{ plan_id: string | number; state: string; reason: string | null }>("select plan_id, state, reason from console.agent_queue where kind = 'build' order by plan_id");
    expect(line.map((row) => [Number(row.plan_id), row.state, row.reason])).toEqual([
      [queued, "waiting", null],
      [held, "removed", "Answered, no build."],
      [back, "needs_yes", "Needs your yes."],
    ]);
    // Where each plan stands, by the one rule every page reads.
    expect([(await starts.planFor(6))?.standing, (await starts.planFor(7))?.standing, (await starts.planFor(8))?.standing]).toEqual([
      { kind: "queued", row: expect.any(Number) as number, place: 1 },
      { kind: "no_build" },
      { kind: "waits" },
    ]);
  });

  it("marks an account Anthropic turned away with 429 at its limit, so the next pass does not fire at it again", async () => {
    const db = await testDatabase();
    open.push(db);
    await storeItems(db, [issue(1)], NOON);
    let calls = 0;
    const starts = createStarts({ db, fire: () => ((calls += 1), Promise.resolve({ ok: false, reason: "http_429" })), key: () => KEY, now: () => NOON });
    await db.query("insert into console.agent_connections (github_id, github_login, label, client_id, client_name, last_used_at) values ($1, $2, 'Account A', 'frapp-console', 'Claude', $3)", [OWNER.id, OWNER.login, NOON]);
    await starts.setAddress(owner, "Account A", URL_A, TOKEN);
    const queue = createQueue({ db, starts, now: () => NOON });
    expect(await queue.add({ kind: "plan", issue: 1, account: null, by: owner })).toMatchObject({ state: "waiting" });
    await queue.runOnce();
    expect(calls).toBe(1);
    expect((await db.query("select 1 from console.account_limits where label = 'Account A'")).rows).toHaveLength(1);
  });

  it("frees a slot when a session goes quiet, or its pull request is merged or in the merge queue, and holds a row after an issue until the pull request closing it merged", async () => {
    const { db, queue, plan, fired, checkedIn, tick } = await desk();
    const first = [];
    for (const number of [1, 2, 3, 4, 5]) first.push(startedId(await plan(number)));
    expect(await plan(6)).toMatchObject({ state: "waiting" });
    // Each session checked in working on its issue, on its own branch.
    for (const [at, start] of first.entries()) {
      await checkedIn(start, "working", at + 1);
      await db.query("update console.agent_sessions set branch = $2 where id = $1", [`mcp-${start}`, `claude/${at + 1}`]);
    }
    await queue.runOnce();
    expect(fired).toHaveLength(5);
    // #1's pull request is in GitHub's merge queue: the work is done but for the merge.
    await storeItems(db, [issue(21, { title: "Pull 21", pull_request: { merged_at: null }, body: "Fixes #1" } as never)], NOON);
    await db.query(
      "insert into console.github_pulls (number, head_sha, head_ref, base_ref, mergeable, mergeable_state, auto_merge, checks_total, checks_passed, checks_failed, checks_running, failed_checks, review, in_queue, item_updated_at, read_at) values (21, $1, 'claude/1', 'main', true, 'clean', true, 1, 1, 0, 0, '[]'::jsonb, 'none', true, $2, $2)",
      ["a".repeat(40), NOON],
    );
    await queue.runOnce();
    expect(fired).toHaveLength(6);
    // A row after #9 waits while #9 is open, and goes once a pull request that closes it merged.
    expect(await plan(7, { after: 9 })).toMatchObject({ state: "waiting" });
    await storeItems(db, [issue(22, { title: "Pull 22", state: "closed", pull_request: { merged_at: "2026-12-06T16:00:00Z" }, body: "Fixes #9" } as never)], NOON);
    // #2's session goes quiet past SILENT_SLOT_HOURS: its slot frees too, and the row after #9 starts.
    tick(SILENT_SLOT_HOURS * 60 + 1);
    await checkedIn(first[2] ?? 0, "working", 3);
    await queue.runOnce();
    expect(fired.map((one) => JSON.parse(one.text).issue)).toContain(7);
  });

  describe("which session a start became (#7196)", () => {
    const LINK = "https://claude.ai/code/session_01XYZ";

    it("frees a finished plan's slot though Anthropic's id for the start (cse_…) is nowhere in the session's link (session_…)", async () => {
      const { db, queue, plan, fired, session, took, holding } = await desk({ ids: "cse" });
      await setAtATime(db, { ...owner, owner: true }, 1, NOON);
      const first = startedId(await plan(1));
      expect(await plan(2)).toMatchObject({ state: "waiting" });
      // No session of it has reached the console: it holds its slot, and says until when.
      expect(await queue.runningStarts()).toMatchObject([{ start: first, kind: "plan", issue: 1, account: "Account A", session: null, why: "No session of it has reached the console yet. It holds its slot until 19:00Z." }]);
      // Its session reads its steps and checks in with its own link: tied by get_start, and still running.
      await took(first, "mcp-a");
      await session("mcp-a", { on: 1, state: "working", link: LINK });
      await queue.runOnce();
      expect(fired).toHaveLength(1);
      expect(await queue.runningStarts()).toMatchObject([{ start: first, session: { tiedBy: "get_start", state: "working" }, why: "Its session last called at 17:00Z and has not stopped (working)." }]);
      // A plan's steps end at waiting_for_review: the slot frees on the next pass.
      await session("mcp-a", { on: 1, state: "waiting_for_review", link: LINK });
      await queue.runOnce();
      expect(fired).toHaveLength(2);
      expect(await holding()).toEqual([[first + 1, null]]);
    });

    it("frees a finished build's slot when Anthropic answered with no id at all, and its session never called get_start", async () => {
      const { db, queue, plan, starts, fired, session, holding } = await desk({ ids: "none" });
      await setAtATime(db, { ...owner, owner: true }, 1, NOON);
      const posted = await starts.planPosted(1, "The plan.", { githubId: OWNER.id, login: OWNER.login, label: "Account A", session: "planner" });
      const build = startedId(await queue.add({ kind: "build", issue: 1, plan: posted, account: null, by: owner }));
      expect(await plan(2)).toMatchObject({ state: "waiting" });
      // Tied by its account and its issue alone. A build waiting for review still watches its pull request: it keeps the slot.
      await session("mcp-a", { on: 1, state: "waiting_for_review", link: LINK });
      await queue.runOnce();
      expect(fired).toHaveLength(1);
      expect(await holding()).toEqual([[build, "account_and_issue"]]);
      await session("mcp-a", { on: 1, state: "done", link: LINK });
      await queue.runOnce();
      expect(fired).toHaveLength(2);
    });

    it("ties a session by the session_… id its link shares with the page Anthropic answered with, whatever the start's own id", async () => {
      const { db, queue, plan, fired, session, holding } = await desk({ ids: "url_only" });
      await setAtATime(db, { ...owner, owner: true }, 1, NOON);
      const first = startedId(await plan(1));
      expect(await plan(2)).toMatchObject({ state: "waiting" });
      // It checked in on no issue and never called get_start: only the link ties it. Another host and path around the id still match.
      await session("mcp-a", { state: "working", link: "https://claude.ai/chat/code/session_01?from=task" });
      expect(await holding()).toEqual([[first, "link"]]);
      await session("mcp-a", { state: "done", link: "https://claude.ai/chat/code/session_01?from=task" });
      await queue.runOnce();
      expect(fired).toHaveLength(2);
    });

    it("lets the newest session decide: one that says done under a new MCP session frees the slot though the one that called get_start never stopped", async () => {
      const { db, queue, plan, fired, session, took, holding, tick } = await desk({ ids: "cse" });
      await setAtATime(db, { ...owner, owner: true }, 1, NOON);
      const first = startedId(await plan(1));
      expect(await plan(2)).toMatchObject({ state: "waiting" });
      await took(first, "mcp-a");
      await session("mcp-a", { on: 1, state: "working", link: LINK });
      // The connection is opened again: a new MCP session, same account, same issue, and no link this time.
      tick(5);
      await session("mcp-b", { on: 1, state: "working" });
      expect(await holding()).toEqual([[first, "account_and_issue"]]);
      await session("mcp-b", { on: 1, state: "done" });
      await queue.runOnce();
      expect(fired).toHaveLength(2);
      expect((await holding()).map(([start]) => start)).toEqual([first + 1]);
    });

    it("frees the slot when the reconnected session checks in limit_hit and names no issue, as the saved prompt has it do", async () => {
      const { db, queue, plan, fired, session, took, holding, now } = await desk({ ids: "cse" });
      await setAtATime(db, { ...owner, owner: true }, 1, NOON);
      const first = startedId(await plan(1));
      expect(await plan(2)).toMatchObject({ state: "waiting" });
      await took(first, "mcp-a");
      await session("mcp-a", { on: 1, state: "working", link: LINK });
      await session("mcp-b", { on: 1, state: "working" });
      await checkIn(db, "mcp-b", { issue: null, branch: null, sessionLink: null, state: "limit_hit" }, now());
      expect((await db.query<{ working_on: number | null }>("select working_on from console.agent_sessions where id = 'mcp-b'")).rows).toEqual([{ working_on: 1 }]);
      await queue.runOnce();
      expect(fired).toHaveLength(2);
      expect((await holding()).map(([start]) => start)).toEqual([first + 1]);
    });

    it("does not tie by account and issue a session whose link names another Claude session than the one that called get_start: a person's own chat on the issue", async () => {
      const { db, queue, plan, fired, session, took, holding, tick } = await desk({ ids: "cse" });
      await setAtATime(db, { ...owner, owner: true }, 1, NOON);
      const first = startedId(await plan(1));
      expect(await plan(2)).toMatchObject({ state: "waiting" });
      await took(first, "mcp-a");
      await session("mcp-a", { on: 1, state: "working", link: LINK });
      // A chat in the same account checks in on #1, later, and says done: the start's own session still decides.
      tick(5);
      await session("chat", { on: 1, state: "done", link: "https://claude.ai/code/session_01OTHER" });
      await queue.runOnce();
      expect(fired).toHaveLength(1);
      expect(await holding()).toEqual([[first, "get_start"]]);
    });

    it("does not let the session that asked for a start become its session by reading its steps", async () => {
      const { db, plan, took, holding } = await desk({ ids: "cse" });
      const start = startedId(await plan(1));
      // An agent's session asked for it (start_agent), and then reads get_start to see what the plan agent was told.
      await db.query("update console.agent_starts set by_session = 'asker' where id = $1", [start]);
      await took(start, "asker");
      expect((await db.query<{ bound_session: string | null }>("select bound_session from console.agent_starts where id = $1", [start])).rows).toEqual([{ bound_session: null }]);
      expect(await holding()).toEqual([[start, null]]);
    });

    it.each(["blocked", "limit_hit", "done"])("frees a build's slot when its session checks in %s", async (state) => {
      const { db, queue, plan, starts, fired, session, took } = await desk({ ids: "cse" });
      await setAtATime(db, { ...owner, owner: true }, 1, NOON);
      const posted = await starts.planPosted(1, "The plan.", { githubId: OWNER.id, login: OWNER.login, label: "Account A", session: "planner" });
      const build = startedId(await queue.add({ kind: "build", issue: 1, plan: posted, account: null, by: owner }));
      expect(await plan(2)).toMatchObject({ state: "waiting" });
      await took(build, "mcp-a");
      await session("mcp-a", { on: 1, state: "waiting_for_review", link: LINK });
      await queue.runOnce();
      expect(fired).toHaveLength(1);
      await session("mcp-a", { on: 1, state, link: LINK });
      await queue.runOnce();
      expect(fired).toHaveLength(2);
    });

    it("does not tie by account and issue a session that began before the start, one in another account, or one that began after a later start on the issue", async () => {
      const { db, queue, starts, fired, session, holding, tick } = await desk({ ids: "cse", labels: ["Account A", "Account B"] });
      await setAtATime(db, { ...owner, owner: true }, 2, NOON);
      const inA = { githubId: OWNER.id, label: "Account A" };
      // A session of the account was already on #1 before any start was made on it.
      await session("before", { on: 1, state: "working" });
      tick(1);
      const first = startedId(await queue.add({ kind: "plan", issue: 1, account: inA, by: owner }));
      await session("before", { on: 1, state: "done" });
      // Another account's session on #1 says done.
      await session("elsewhere", { label: "Account B", on: 1, state: "done" });
      expect(await holding()).toEqual([[first, null]]);
      // A second start is made on #1 in the same account: a session that begins after it is the second start's, not the first's.
      // Made past the queue, which hands a second press the first start while it holds its slot (#7182).
      tick(11);
      const second = (await starts.start({ kind: "plan", issue: 1, account: inA, by: owner })).id;
      expect(await queue.add({ kind: "plan", issue: 2, account: inA, by: owner })).toMatchObject({ state: "waiting" });
      tick(1);
      await session("later", { on: 1, state: "working" });
      expect(await holding()).toEqual([
        [first, null],
        [second, "account_and_issue"],
      ]);
      // A start Anthropic turned away made no session: it does not end the window of the one before it.
      await db.query(
        "insert into console.agent_starts (account_github_id, account_login, account_label, kind, issue, by_github_id, by_login, outcome, reason, created_at) values ($1, $2, 'Account A', 'plan', 1, $1, $2, 'failed', 'http_429', $3)",
        [OWNER.id, OWNER.login, new Date(NOON.getTime() + 12.5 * 60_000)],
      );
      expect(await holding()).toEqual([
        [first, null],
        [second, "account_and_issue"],
      ]);
      // It says done: only the later start's slot frees, and the count is the list's length.
      await session("later", { on: 1, state: "done" });
      await queue.runOnce();
      expect(fired).toHaveLength(3);
      expect(await holding()).toEqual([
        [first, null],
        [second + 2, null],
      ]);
      expect(await queue.running()).toBe((await queue.runningStarts()).length);
      expect(await queue.running()).toBe(2);
    });
  });

  describe("what the Queue page says, and Release (#7353)", () => {
    const stuck = () => true;
    it("says what a row waits on: a row after an open issue has no place, and the pull request that closes it is named", async () => {
      const { db, queue, plan } = await desk();
      await setAtATime(db, { ...owner, owner: true }, 1, NOON);
      startedId(await plan(1));
      await plan(2, { after: 9 });
      await plan(3, { after: 8 });
      await plan(4);
      // #9 has an open pull request that closes it; #8 has none.
      await storeItems(db, [issue(31, { title: "Pull 31", pull_request: { merged_at: null }, body: "Fixes #9" } as never)], NOON);
      expect((await queue.line()).map((row) => [row.issue, row.place, row.after, row.afterMet, row.afterPull])).toEqual([
        [2, null, 9, false, 31],
        [3, null, 8, false, null],
        // Only the row that waits for a slot alone is numbered.
        [4, 1, null, true, null],
      ]);
      // Once #8 closes, its row waits for a slot too, and takes its place.
      await db.query("update console.github_items set state = 'closed' where number = 8");
      expect((await queue.line()).map((row) => [row.issue, row.place, row.afterMet])).toEqual([
        [2, null, false],
        [3, 1, true],
        [4, 2, true],
      ]);
    });

    it("gives a second yes the same place the Queue page draws, and none to a build waiting after an open issue", async () => {
      const { db, queue, plan } = await desk();
      await setAtATime(db, { ...owner, owner: true }, 1, NOON);
      startedId(await plan(1));
      await plan(2, { after: 9 });
      const build = async (number: number, after: number | null) => {
        const { rows } = await db.query<{ id: string | number }>("insert into console.agent_plans (issue, body, by_github_id, by_login, by_label, by_session) values ($1, 'The plan.', $2, $3, 'Account A', 'planner') returning id", [number, OWNER.id, OWNER.login]);
        await db.query("insert into console.agent_queue (kind, issue, plan_id, by_github_id, by_login, position, state, after_issue) values ('build', $1, $2, $3, $4, 100 + $1, 'waiting', $5)", [number, rows[0]?.id, OWNER.id, OWNER.login, after]);
        return Number(rows[0]?.id);
      };
      const free = await build(3, null);
      const held = await build(4, 8);
      expect((await queue.line()).map((row) => [row.issue, row.place])).toEqual([
        [2, null],
        [3, 1],
        [4, null],
      ]);
      expect(await buildInLine(db, free)).toMatchObject({ place: 1 });
      expect(await buildInLine(db, held)).toMatchObject({ place: null });
    });

    it("carries the account's usage limit on a running start", async () => {
      const { db, queue, plan } = await desk();
      const first = startedId(await plan(1));
      await db.query("insert into console.account_limits (github_id, label, hit_at, until, set_by_login) values ($1, 'Account A', $3, $2, 'octo')", [OWNER.id, new Date(NOON.getTime() + 3_600_000), NOON]);
      expect((await queue.runningStarts()).find((one) => one.start === first)).toMatchObject({ limitUntil: new Date(NOON.getTime() + 3_600_000), accountGithubId: OWNER.id, byGithubId: OWNER.id });
    });

    it("pauses a start whose account its own fresh meter calls out, and frees its slot for another account (#7467)", async () => {
      const { db, queue, plan, fired } = await desk({ labels: ["Account A", "Account B"] });
      await setAtATime(db, { ...owner, owner: true }, 1, NOON);
      const first = startedId(await plan(1));
      const firstAccount = JSON.parse(fired[0]?.text ?? "{}").account as string;
      expect(await plan(2)).toMatchObject({ state: "waiting" });
      const reset = new Date(NOON.getTime() + 2 * 3_600_000);
      const read = (at: Date, weekly = 100) =>
        db.query(
          "insert into console.account_meters (github_id, label, read_at, full_until, limits) values ($1, $2, $3, $4, $5::jsonb) on conflict (github_id, label) do update set read_at = excluded.read_at, limits = excluded.limits",
          [OWNER.id, firstAccount, at, reset, JSON.stringify([{ kind: "weekly_all", percent: weekly, resetsAt: reset.toISOString(), model: null }])],
        );
      // A stale reading says nothing: the start holds its slot.
      await read(new Date(NOON.getTime() - (METER_FRESH_MINUTES + 1) * 60_000));
      await queue.runOnce();
      expect(fired).toHaveLength(1);
      // Past its stop line but not out, what runs there still works: it keeps its slot.
      await read(NOON, 97);
      expect((await queue.runningStarts()).find((one) => one.start === first)).toMatchObject({ limitUntil: null });
      await queue.runOnce();
      expect(fired).toHaveLength(1);
      // Out by a fresh reading, it is paused until the reset, and the line goes on in the other account.
      await read(NOON);
      expect((await queue.runningStarts()).find((one) => one.start === first)).toMatchObject({ limitUntil: reset });
      await queue.runOnce();
      expect(fired).toHaveLength(2);
      expect(JSON.parse(fired[1]?.text ?? "{}")).toMatchObject({ issue: 2 });
      expect(JSON.parse(fired[1]?.text ?? "{}").account).not.toBe(firstAccount);
    });

    it("frees a released start's slot so the next row starts, keeps its branch and pull request, and writes it down", async () => {
      const { db, queue, plan, fired, checkedIn, tick } = await desk();
      await setAtATime(db, { ...owner, owner: true }, 1, NOON);
      const first = startedId(await plan(1));
      expect(await plan(2)).toMatchObject({ state: "waiting" });
      await checkedIn(first, "working", 1);
      await db.query("update console.agent_sessions set branch = 'claude/one' where id = $1", [`mcp-${first}`]);
      await storeItems(db, [issue(41, { title: "Pull 41", pull_request: { merged_at: null }, body: "Fixes #1" } as never)], NOON);
      await db.query(
        "insert into console.github_pulls (number, head_sha, head_ref, base_ref, mergeable, mergeable_state, auto_merge, checks_total, checks_passed, checks_failed, checks_running, failed_checks, review, in_queue, item_updated_at, read_at) values (41, $1, 'claude/one', 'main', true, 'clean', false, 1, 1, 0, 0, '[]'::jsonb, 'none', false, $2, $2)",
        ["b".repeat(40), NOON],
      );
      tick(30);
      // Someone else's press frees nothing.
      expect(await queue.release(first, { githubId: 999, login: "someone", owner: false }, stuck)).toEqual({ refused: "not_allowed" });
      // One that is not stuck by the page's rule is not released either.
      expect(await queue.release(first, { ...owner, owner: true }, () => false)).toEqual({ refused: "not_stuck" });
      expect(fired).toHaveLength(1);
      expect(await queue.release(first, { ...owner, owner: true }, stuck)).toEqual({ start: first, branch: "claude/one", pull: 41 });
      await queue.runOnce();
      expect(fired.map((one) => JSON.parse(one.text).issue)).toEqual([1, 2]);
      expect((await queue.runningStarts()).map((one) => one.start)).not.toContain(first);
      // Its session calling again takes no slot back, and a second release has nothing to free.
      await checkedIn(first, "working", 1);
      expect((await queue.runningStarts()).map((one) => one.start)).not.toContain(first);
      expect(await queue.release(first, { ...owner, owner: true }, stuck)).toEqual({ refused: "not_holding" });
      const { rows } = await db.query<{ action: string; detail: Record<string, unknown> }>("select action, detail from console.audit_log where action = 'start_released'");
      expect(rows).toEqual([{ action: "start_released", detail: { start: first, kind: "plan", issue: 1, account: "Account A", branch: "claude/one", pull: 41 } }]);
    });

    it("lets the start's asker release it, and says it had no branch or pull request when it had none", async () => {
      const { queue } = await desk();
      const asker = { githubId: 4242, login: "asker" };
      const made = await queue.add({ kind: "plan", issue: 1, account: null, by: asker });
      const id = startedId(made);
      expect(await queue.release(id, { ...asker, owner: false }, stuck)).toEqual({ start: id, branch: null, pull: null });
    });

    it("refuses a release when a session of the start called after the start was read: it is at work, not stuck", async () => {
      const { queue, plan, checkedIn, tick } = await desk();
      const first = startedId(await plan(1));
      tick(30);
      // The page judged it stuck with no session; its session ties itself between that read and the write.
      const refused = await queue.release(first, { ...owner, owner: true }, async () => {
        await checkedIn(first, "working", 1);
        return true;
      });
      expect(refused).toEqual({ refused: "not_stuck" });
      expect((await queue.runningStarts()).map((one) => one.start)).toContain(first);
    });

    it("keeps a fix's own pull request when it is released", async () => {
      const { db, queue, starts } = await desk();
      await storeItems(db, [issue(51, { title: "Pull 51", pull_request: { merged_at: null }, body: "" } as never)], NOON);
      const made = await starts.start({ kind: "chore", issue: 51, account: null, by: owner, job: "fix_conflicts", mayQueue: false } as never);
      expect(await queue.release(made.id, { ...owner, owner: true }, stuck)).toEqual({ start: made.id, branch: null, pull: 51 });
    });
  });

  // A pull request that conflicts with its base, so a fix for it may start.
  async function conflicted(db: Awaited<ReturnType<typeof desk>>["db"], number: number) {
    await db.query(
      "insert into console.github_pulls (number, head_sha, head_ref, base_ref, mergeable, mergeable_state, auto_merge, checks_total, checks_passed, checks_failed, checks_running, failed_checks, review, in_queue, item_updated_at, read_at) values ($1, $2, 'claude/fix', 'main', false, 'dirty', false, 1, 1, 0, 0, '[]'::jsonb, 'none', false, $3, $3)",
      [number, "a".repeat(40), NOON],
    );
  }

  it("starts a fix at once with the queue full and plans waiting, and still holds the plans (#7417)", async () => {
    const { db, queue, plan, fired } = await desk();
    await storeItems(db, [issue(51, { title: "Pull 51", pull_request: { merged_at: null }, body: "", user: { login: OWNER.login } } as never)], NOON);
    await conflicted(db, 51);
    await setAtATime(db, { ...owner, owner: true }, 2, NOON);
    await plan(1);
    await plan(2);
    for (const number of [3, 4, 5]) expect(await plan(number)).toMatchObject({ state: "waiting" });
    expect(fired).toHaveLength(2);

    const fix = await queue.add({ kind: "chore", issue: 51, account: null, by: owner, job: "fix_conflicts", mayQueue: false } as never);
    expect(fix).toMatchObject({ state: "started" });
    expect(fired).toHaveLength(3);
    expect(await queue.running()).toBe(3);
    // The plans keep their places: the cap still holds them, and the fix running past it counts.
    await queue.runOnce();
    expect(fired).toHaveLength(3);
    expect((await queue.line()).map((row) => row.issue)).toEqual([3, 4, 5]);
  });

  it("starts a fix that was already waiting at the bottom of a full line on the next pass (#7417)", async () => {
    const { db, queue, plan, fired } = await desk();
    await storeItems(db, [issue(51, { title: "Pull 51", pull_request: { merged_at: null }, body: "", user: { login: OWNER.login } } as never)], NOON);
    await conflicted(db, 51);
    await setAtATime(db, { ...owner, owner: true }, 1, NOON);
    await plan(1);
    expect(await plan(2)).toMatchObject({ state: "waiting" });
    // A fix row queued before this change: last in line, behind the plan.
    await db.query(
      "insert into console.agent_queue (kind, issue, by_github_id, by_login, job, may_queue, position, state, created_at, changed_at) values ('chore', 51, $1, $2, 'fix_conflicts', false, 1000000, 'waiting', $3, $3)",
      [OWNER.id, OWNER.login, NOON],
    );
    await queue.runOnce();
    expect(fired).toHaveLength(2);
    expect(JSON.parse(fired[1]?.text ?? "{}")).toMatchObject({ issue: 51 });
    expect((await queue.line()).map((row) => row.issue)).toEqual([2]);
  });

  it("runs as many at a time as the owner sets", async () => {
    const { db, queue, plan } = await desk();
    await setAtATime(db, { ...owner, owner: true }, 2, NOON);
    await plan(1);
    await plan(2);
    expect(await plan(3)).toMatchObject({ state: "waiting" });
    await setAtATime(db, { ...owner, owner: true }, 3, NOON);
    await queue.runOnce();
    expect(await queue.line()).toEqual([]);
    await expect(setAtATime(db, { ...owner, owner: false }, 4, NOON)).rejects.toThrow("Only the owner");
    await expect(setAtATime(db, { ...owner, owner: true }, 26, NOON)).rejects.toThrow("from 1 to 25");
  });
});

describe("pacing the 5-hour window (#7467)", () => {
  /** Account A's meter, read now: its 5-hour window `percent` used, resetting in `resetIn` minutes. */
  const read = (db: Db, label: string, at: Date, percent: number, resetIn = 240) =>
    db.query(
      "insert into console.account_meters (github_id, label, read_at, full_until, limits) values ($1, $2, $3, null, $4::jsonb) on conflict (github_id, label) do update set read_at = excluded.read_at, limits = excluded.limits",
      [
        OWNER.id,
        label,
        at,
        JSON.stringify([
          { kind: "session", percent, resetsAt: new Date(at.getTime() + resetIn * 60_000).toISOString(), model: null },
          { kind: "weekly_all", percent: 10, resetsAt: new Date(at.getTime() + 5 * 86_400_000).toISOString(), model: null },
        ]),
      ],
    );

  it("starts only what fits with the running agents' need, waits with when room comes, and Start now asks once then starts it anyway", async () => {
    const { db, queue, plan, fired } = await desk();
    // 88% used: a plan (4%) fits, and then a second does not, the first still needing its 4%.
    await read(db, "Account A", NOON, 88);
    startedId(await plan(1));
    expect(fired).toHaveLength(1);
    expect(await plan(2)).toMatchObject({ state: "waiting" });
    const [row] = await queue.line();
    // 88% + the first plan's 4%: 3% slack. A plan fits once it needs 3 of its 4% before the reset, 11 minutes before it (4:00 PM).
    expect(row).toMatchObject({ issue: 2, reason: "No account has room · next room about 3:48 PM on Account A" });
    expect(row?.roomConfirm).toBe("Account A's 5-hour window may fill before its agents finish. Any agent cut off pauses and picks up at 4:00 PM. Start anyway?");
    expect(queueRowWords(row!)).toBe("Waiting");
    // Start now asks first; Start anyway waives pacing and starts it.
    expect(await queue.startNow(row!.id, { ...owner, owner: true }, false)).toMatchObject({ refused: "asks_first", row: { id: row!.id } });
    expect(fired).toHaveLength(1);
    expect(await queue.startNow(row!.id, { ...owner, owner: true }, true)).toMatchObject({ started: expect.any(Number), issue: 2 });
    expect(fired).toHaveLength(2);
  });

  it("goes to an account with room, and passes over one without; with pacing off only the stop line holds", async () => {
    const { db, queue, plan, fired } = await desk({ labels: ["Account A", "Account B"] });
    await read(db, "Account A", NOON, 93);
    await read(db, "Account B", NOON, 10);
    startedId(await plan(1));
    expect(JSON.parse(fired[0]?.text ?? "{}").account).toBe("Account B");
    // Near the reset, the work lands in a fresh window: a nearly full account has room again.
    await read(db, "Account B", NOON, 94);
    await read(db, "Account A", NOON, 93, 5);
    startedId(await plan(2));
    expect(JSON.parse(fired[1]?.text ?? "{}").account).toBe("Account A");
    await read(db, "Account A", NOON, 94);
    expect(await plan(3)).toMatchObject({ state: "waiting" });
    await setMeterStops(db, { ...owner, owner: true }, { session: 95, weekly: 95, keepRoom: false }, NOON);
    await queue.runOnce();
    expect(fired).toHaveLength(3);
    expect(await queue.line()).toEqual([]);
  });

  it("waives pacing only on a yes to its own question, and a row passed over at the cap no longer says it waits for room", async () => {
    const { db, queue, plan, fired } = await desk();
    await read(db, "Account A", NOON, 88);
    startedId(await plan(1));
    // Waits on an open issue, then never reaches the room question: a yes to starting before #9 closes is not a yes to pacing.
    const after = (await plan(3, { after: 9 })).row;
    expect(await plan(2)).toMatchObject({ state: "waiting" });
    expect(await queue.startNow(after, { ...owner, owner: true }, true)).toMatchObject({});
    const { rows: waived } = await db.query<{ issue: number; pace_waived: boolean }>("select issue, pace_waived from console.agent_queue where issue in (2, 3) order by issue");
    expect(waived).toEqual([
      { issue: 2, pace_waived: false },
      { issue: 3, pace_waived: false },
    ]);
    expect(fired).toHaveLength(1);
    // At the cap the rows are passed over before pacing is asked: what an earlier pass said about room is cleared.
    await setAtATime(db, { ...owner, owner: true }, 1, NOON);
    await queue.runOnce();
    for (const row of await queue.line()) expect(row).toMatchObject({ roomConfirm: null, reason: null });
  });
});

describe("what happens after a press (#7182)", () => {
  const limitAt = (db: Db, label: string, until: Date) =>
    db.query("insert into console.account_limits (github_id, label, hit_at, until, set_by_login) values ($1, $2, $3, $4, 'octo') on conflict (github_id, label) do update set until = excluded.until", [OWNER.id, label, NOON, until]);
  const requeued = async (db: Db, start: number) =>
    (await db.query<{ id: string | number; state: string; position: number }>("select id, state, position from console.agent_queue where requeued_from = $1", [start])).rows;

  it("hands a second press the first one's row or start, and never starts a second agent", async () => {
    const { db, plan, fired } = await desk();
    await setAtATime(db, { ...owner, owner: true }, 1, NOON);
    const first = startedId(await plan(1));
    // Running: a second press is handed that start, however long after (no ten-minute window).
    expect(await plan(1)).toMatchObject({ state: "started", already: true, started: { id: first } });
    // Waiting in line: a second press is handed that row.
    const waiting = await plan(2);
    expect(waiting).toMatchObject({ state: "waiting" });
    expect(await plan(2)).toMatchObject({ state: "waiting", already: true, row: waiting.row });
    expect(fired).toHaveLength(1);
    expect((await db.query("select 1 from console.agent_starts where issue in (1, 2)")).rows).toHaveLength(1);
    expect((await db.query("select 1 from console.agent_queue where issue = 2")).rows).toHaveLength(1);
  });

  it("puts a start its account did not pick up back at the top of the line by itself, once", async () => {
    const { db, queue, plan, tick } = await desk();
    expect(await plan(3)).toMatchObject({ state: "started" });
    const first = startedId(await plan(1));
    // Its account is marked at its limit, and no session of it turns up.
    await limitAt(db, "Account A", new Date(NOON.getTime() + 6 * 3_600_000));
    tick(5);
    await queue.runOnce();
    expect(await requeued(db, first)).toEqual([]);
    tick(6);
    await queue.runOnce();
    const back = await requeued(db, first);
    expect(back).toHaveLength(1);
    expect(back[0]?.state).toBe("waiting");
    // At the top: above every other row in line.
    const { rows: top } = await db.query<{ id: string | number }>("select id from console.agent_queue where state in ('waiting', 'needs_yes', 'held') order by position, id limit 1");
    expect(Number(top[0]?.id)).toBe(Number(back[0]?.id));
    const { rows: released } = await db.query<{ released_by_login: string | null }>("select released_by_login from console.agent_starts where id = $1", [first]);
    expect(released[0]?.released_by_login).toBe("console");
    expect((await queue.runningStarts()).map((one) => one.start)).not.toContain(first);
    // A second pass puts nothing back twice.
    tick(1);
    await queue.runOnce();
    expect(await requeued(db, first)).toHaveLength(1);
    const { rows: audited } = await db.query<{ detail: { start: number } }>("select detail from console.audit_log where action = 'start_requeued'");
    // The other start in that account, also untaken, went back too; each once.
    expect(audited.map((row) => row.detail.start).sort()).toEqual([first - 1, first]);
  });

  it("leaves a start that did not check in for no known reason as it is: a stuck tile with Release", async () => {
    const { db, queue, plan, session, tick } = await desk();
    const first = startedId(await plan(1));
    tick(1);
    // Another session of the account checks in since (on another issue), so the account picks starts up: nothing says why this one was not.
    await session("other", { on: 5, state: "working" });
    tick(30);
    await queue.runOnce();
    expect(await requeued(db, first)).toEqual([]);
    expect((await queue.runningStarts()).map((one) => one.start)).toContain(first);
  });

  it("keeps a build's yes when it goes back in line", async () => {
    const { db, queue, starts, tick } = await desk();
    const posted = await starts.planPosted(1, "The plan.", { githubId: OWNER.id, login: OWNER.login, label: "Account A", session: "planner" });
    const built = startedId(await queue.add({ kind: "build", issue: 1, plan: posted, account: null, by: owner }));
    await limitAt(db, "Account A", new Date(NOON.getTime() + 6 * 3_600_000));
    tick(11);
    await queue.runOnce();
    const back = await requeued(db, built);
    expect(back).toHaveLength(1);
    // Waiting, not needs_yes: the yes was given and is kept, and its plan waits to be built again.
    expect(back[0]?.state).toBe("waiting");
    const { rows: plans } = await db.query<{ state: string }>("select state from console.agent_plans where id = $1", [posted]);
    expect(plans[0]?.state).toBe("waiting");
    // Another pass keeps the row: its plan waits, so it is not removed as "Its plan no longer waits."
    await queue.runOnce();
    expect((await requeued(db, built))[0]?.state).toBe("waiting");
  });
  it("reads every press's status from the rows themselves, in the same few queries for one target or twenty (presses.ts)", async () => {
    const { db, queue, starts, plan, session, tick, now } = await desk();
    await setAtATime(db, { ...owner, owner: true }, 2, NOON);
    let queries = 0;
    const counted: Db = { ...db, query: (text, params) => ((queries += 1), db.query(text, params)) };
    const read = async (issues: number[]) => {
      queries = 0;
      const said = await pressesOn(counted, issues.map((issue) => ({ kind: "plan" as const, issue })), now(), () => starts.accounts());
      return said;
    };
    const one = startedId(await plan(1));
    startedId(await plan(2));
    const waiting = await plan(3);
    // Starting, under LIVE_MINUTES; In line with its place.
    let said = await read([1, 2, 3, 4]);
    // The open rows and the newest starts: a fix's pull request head times would be the third, and accounts are read only for a start not picked up.
    expect(queries).toBe(2);
    expect(said.get(1)).toMatchObject({ state: "starting", words: "Starting in Account A", open: true });
    expect(said.get(3)).toMatchObject({ state: "in_line", href: `/work#row-${waiting.row}`, open: true });
    expect(said.get(3)?.words).toMatch(/^In line: Waiting for a free slot, number 1 in line\./);
    expect(said.has(4)).toBe(false);
    // Its session checks in working: Working, linking to the agent.
    tick(2);
    await session("mcp-one", { on: 1, state: "working" });
    said = await read([1]);
    expect(said.get(1)).toMatchObject({ state: "working", words: `Working, checked in ${clock(now())}`, href: "/agents/mcp-one" });
    // Twenty targets cost the same.
    await read(Array.from({ length: 20 }, (_, at) => at + 1));
    expect(queries).toBe(2);
    // Account A goes out of usage; #2's start, never picked up, goes back in line, and says so.
    await db.query("insert into console.account_limits (github_id, label, hit_at, until, set_by_login) values ($1, 'Account A', $2, $3, 'octo')", [OWNER.id, NOON, new Date(NOON.getTime() + 6 * 3_600_000)]);
    tick(10);
    await queue.runOnce();
    said = await read([2]);
    expect(said.get(2)).toMatchObject({ state: "in_line", open: true });
    expect(said.get(2)?.words).toMatch(/^Not picked up in Account A, back in line, number 1\./);
    // #1's session stops done with a note: a plan that ended shows nothing, the button is back.
    await session("mcp-one", { on: 1, state: "done" });
    expect((await read([1])).has(1)).toBe(false);
    expect(one).toBeGreaterThan(0);
  });
  it("does not hand a yes to a newer plan the build of an older one that still holds its slot", async () => {
    const { db, queue, starts, session, tick } = await desk();
    await setAtATime(db, { ...owner, owner: true }, 3, NOON);
    const first = await starts.planPosted(1, "The plan.", { githubId: OWNER.id, login: OWNER.login, label: "Account A", session: "planner" });
    const built = startedId(await queue.add({ kind: "build", issue: 1, plan: first, account: null, by: owner }));
    tick(1);
    await session("builder", { on: 1, state: "waiting_for_review" });
    tick(15);
    const newer = await starts.planPosted(1, "A newer plan.", { githubId: OWNER.id, login: OWNER.login, label: "Account A", session: "planner-2" });
    const yes = await queue.add({ kind: "build", issue: 1, plan: newer, account: null, by: owner });
    expect(yes).not.toMatchObject({ already: true });
    expect(yes.state === "started" ? yes.started.id : null).not.toBe(built);
  });

  it("refuses get_start to a start it put back in line, so a late session does not do the work twice", async () => {
    const { db, queue, plan, starts, tick } = await desk();
    const first = startedId(await plan(1));
    await db.query("insert into console.account_limits (github_id, label, hit_at, until, set_by_login) values ($1, 'Account A', $2, $3, 'octo')", [OWNER.id, NOON, new Date(NOON.getTime() + 6 * 3_600_000)]);
    tick(11);
    await queue.runOnce();
    await expect(starts.steps(first, { githubId: OWNER.id, label: "Account A" }, "late-session", PROMPT_VERSION)).rejects.toThrow(/put back in line/);
  });
});

describe("moving a paused build to another account (#7732)", () => {
  const ownerWho = { ...owner, owner: true };
  /** A plan posted on #1 by an agent, its build started in Account A, and a session of it working there. */
  async function pausedBuild(labels = ["Account A", "Account B"], branch: string | null = null) {
    const made = await desk({ labels });
    const { db, queue, checkedIn } = made;
    const { rows } = await db.query<{ id: string | number }>(
      "insert into console.agent_plans (issue, body, by_github_id, by_login, by_label, by_session) values (1, 'The plan.', $1, $2, 'Account A', 'planner') returning id",
      [OWNER.id, OWNER.login],
    );
    const plan = Number(rows[0]?.id);
    const build = startedId(await queue.add({ kind: "build", issue: 1, plan, account: { githubId: OWNER.id, label: "Account A" }, by: owner }));
    await checkedIn(build, "working", 1);
    if (branch) await db.query("update console.agent_sessions set branch = $2 where id = $1", [`mcp-${build}`, branch]);
    const limit = () =>
      db.query("insert into console.account_limits (github_id, label, hit_at, until, set_by_login) values ($1, 'Account A', $2, $3, 'octo')", [OWNER.id, made.now(), new Date(made.now().getTime() + 6 * 3_600_000)]);
    return { ...made, plan, build, limit };
  }
  const planRow = async (db: Db, plan: number) =>
    (await db.query<{ state: string; build_start_id: string | number | null; decided_by_login: string | null }>("select state, build_start_id, decided_by_login from console.agent_plans where id = $1", [plan])).rows[0];

  it("starts the same plan's build in another account at once, with the yes it had, and tells only the paused session to stop", async () => {
    const { db, queue, starts, plan, build, limit, fired, took } = await pausedBuild();
    await limit();
    const moved = await queue.moveStart(build, ownerWho, null);
    if ("refused" in moved) throw new Error(moved.refused);
    expect(moved).toMatchObject({ start: build, from: "Account A", to: null, started: { account: "Account B" }, branch: null, session: `mcp-${build}` });
    const next = moved.started?.id ?? 0;
    expect(JSON.parse(fired[1]?.text ?? "{}")).toMatchObject({ kind: "build", issue: 1, plan, account: "Account B" });
    // The plan stays built, now by the new start, and the yes is still who gave it.
    expect(await planRow(db, plan)).toMatchObject({ state: "built", decided_by_login: OWNER.login });
    expect(Number((await planRow(db, plan))?.build_start_id)).toBe(next);
    // The old start holds no slot and names the start that took over.
    expect((await queue.runningStarts()).map((one) => one.start)).toEqual([next]);
    expect(Number((await db.query<{ moved_to_start_id: number }>("select moved_to_start_id from console.agent_starts where id = $1", [build])).rows[0]?.moved_to_start_id)).toBe(next);
    // The paused session is refused; the new one reads the plan's steps, built from main.
    await expect(took(build, `mcp-${build}`)).rejects.toThrow(`Start ${build} was moved to another account by ${OWNER.login}: stop, push nothing, and check in as done.`);
    const steps = await took(next, "mcp-new", "Account B");
    expect(steps).toMatchObject({ kind: "build", moved_from: build, branch: null });
    expect(steps.steps).toContain("before it pushed a branch");
    expect(await starts.plan(plan)).toMatchObject({ state: "built" });
    const { rows: audits } = await db.query<{ detail: Record<string, unknown> }>("select detail from console.audit_log where action = 'start_moved'");
    expect(audits.map((one) => one.detail)).toEqual([{ start: build, kind: "build", issue: 1, from: "Account A", to: "any", row: moved.row, branch: null, pull: null }]);
  });

  it("carries a pushed branch and its pull request to the new build", async () => {
    const { db, queue, build, limit, took } = await pausedBuild(["Account A", "Account B"], "claude/one");
    await storeItems(db, [issue(41, { title: "Pull 41", pull_request: { merged_at: null }, body: "Fixes #1" } as never)], NOON);
    await db.query(
      "insert into console.github_pulls (number, head_sha, head_ref, base_ref, mergeable, mergeable_state, auto_merge, checks_total, checks_passed, checks_failed, checks_running, failed_checks, review, in_queue, item_updated_at, read_at) values (41, $1, 'claude/one', 'main', true, 'clean', false, 1, 1, 0, 0, '[]'::jsonb, 'none', false, $2, $2)",
      ["b".repeat(40), NOON],
    );
    await limit();
    const moved = await queue.moveStart(build, ownerWho, { githubId: OWNER.id, label: "Account B" });
    if ("refused" in moved) throw new Error(moved.refused);
    expect(moved).toMatchObject({ branch: "claude/one", pull: 41, to: "Account B" });
    const steps = await took(moved.started?.id ?? 0, "mcp-new", "Account B");
    expect(steps).toMatchObject({ moved_from: build, branch: "claude/one", pull: 41 });
    expect(steps.steps).toContain("Check out its branch claude/one");
  });

  it("refuses a running start, a finished one, someone who did not ask for it, and the account it is in", async () => {
    const { queue, build, limit, checkedIn } = await pausedBuild();
    expect(await queue.moveStart(build, ownerWho, null)).toEqual({ refused: "not_paused" });
    await limit();
    expect(await queue.moveStart(build, { githubId: 999, login: "someone", owner: false }, null)).toEqual({ refused: "not_allowed" });
    expect(await queue.moveStart(build, ownerWho, { githubId: OWNER.id, label: "Account A" })).toEqual({ refused: "same_account" });
    // Watching its pull request is not paused, even at the limit: its tile says so.
    await checkedIn(build, "waiting_for_review", 1);
    expect(await queue.moveStart(build, ownerWho, null)).toEqual({ refused: "not_paused" });
    await checkedIn(build, "done", 1);
    expect(await queue.moveStart(build, ownerWho, null)).toEqual({ refused: "not_holding" });
  });

  it("messages the paused session alone, never the issue the new build reads too", async () => {
    const { db, queue, build, limit } = await pausedBuild();
    await limit();
    const moved = await moveStart(db, queue, build, ownerWho, null, NOON);
    if ("refused" in moved) throw new Error(moved.refused);
    expect(moved.told).toBe(true);
    const { rows } = await db.query<{ body: string; to_session_id: string | null; to_issue: number | null }>("select body, to_session_id, to_issue from console.agent_messages");
    expect(rows).toEqual([{ body: `Start ${build} was moved to another account by ${OWNER.login}: stop, push nothing, and check in as done.`, to_session_id: `mcp-${build}`, to_issue: null }]);
    expect(movedNotice(moved)).toBe(`Moved start ${build} from Account A to Account B (start ${moved.started?.id}). It had pushed no branch, so the plan is built from main. The paused session is told to stop on its next call.`);
  });

  it("moves a build whose session stopped itself at the limit, which holds no slot (limit_hit)", async () => {
    const { queue, build, checkedIn } = await pausedBuild();
    await checkedIn(build, "limit_hit", 1);
    expect((await queue.runningStarts()).map((one) => one.start)).toEqual([]);
    expect((await queue.movableStarts()).map((one) => one.start)).toEqual([build]);
    expect(await queue.moveStart(build, ownerWho, null)).toMatchObject({ start: build, started: { account: "Account B" } });
    expect(await queue.movableStarts()).toEqual([]);
  });

  /** Account A's own meter, read at `at`: its weekly window `percent` used, resetting at `reset`. No account_limits row is written. */
  const meterRead = (db: Db, at: Date, reset: Date, percent = 100) =>
    db.query(
      "insert into console.account_meters (github_id, label, read_at, full_until, limits) values ($1, 'Account A', $2, $3, $4::jsonb) on conflict (github_id, label) do update set read_at = excluded.read_at, limits = excluded.limits",
      [OWNER.id, at, reset, JSON.stringify([{ kind: "weekly_all", percent, resetsAt: reset.toISOString(), model: null }])],
    );
  /** One row of Account A's usage history: its weekly percent at `at`. */
  const history = (db: Db, at: Date, weekly: number) =>
    db.query("insert into console.account_meter_readings (github_id, label, read_at, session_percent, weekly_percent) values ($1, 'Account A', $2, 10, $3)", [OWNER.id, at, weekly]);

  it("moves a build cut off mid-run in an account its own meter calls out, with no limit said and no limit_hit (#7769)", async () => {
    const { db, queue, build, tick, now } = await pausedBuild();
    // Its session said working and then went quiet: cut off, it never checked in limit_hit.
    tick(4 * 60);
    expect((await queue.runningStarts()).map((one) => one.start)).toEqual([]);
    expect(await queue.movableStarts()).toEqual([]);
    const reset = new Date(now().getTime() + 3 * 86_400_000);
    // The account ran out just after its last call, and has read out ever since.
    await history(db, new Date(NOON.getTime() - 3_600_000), 96);
    await history(db, new Date(NOON.getTime() + 5 * 60_000), 100);
    await history(db, now(), 100);
    await meterRead(db, now(), reset);
    expect((await db.query("select 1 from console.account_limits")).rows).toEqual([]);
    const movable = await queue.movableStarts();
    expect(movable.map((one) => one.start)).toEqual([build]);
    expect(movable[0]?.limitUntil).toEqual(reset);
    expect(await queue.moveStart(build, ownerWho, null)).toMatchObject({ start: build, from: "Account A", started: { account: "Account B" } });
    expect(await queue.movableStarts()).toEqual([]);
  });

  it("does not list a silent build whose account's meter has use left, or whose reading is stale", async () => {
    const { db, queue, tick, now } = await pausedBuild();
    tick(4 * 60);
    const reset = new Date(now().getTime() + 3 * 86_400_000);
    await meterRead(db, now(), reset, 97);
    expect(await queue.movableStarts()).toEqual([]);
    await meterRead(db, new Date(now().getTime() - (METER_FRESH_MINUTES + 1) * 60_000), reset);
    expect(await queue.movableStarts()).toEqual([]);
  });

  it("does not list a build abandoned well before its account's meter ran out on other work", async () => {
    const { db, queue, tick, now } = await pausedBuild();
    tick(10 * 60);
    // Use left five hours after its last call; out from seven hours on, past the flag time after it went quiet.
    await history(db, new Date(NOON.getTime() + 5 * 3_600_000), 60);
    await history(db, new Date(NOON.getTime() + 7 * 3_600_000), 100);
    await meterRead(db, now(), new Date(now().getTime() + 86_400_000));
    expect(await queue.movableStarts()).toEqual([]);
  });

  it("does not list a silent build watching its pull request, whatever its account's meter says", async () => {
    const { db, queue, build, checkedIn, tick, now } = await pausedBuild();
    await checkedIn(build, "waiting_for_review", 1);
    tick(4 * 60);
    await history(db, new Date(NOON.getTime() + 5 * 60_000), 100);
    await meterRead(db, now(), new Date(now().getTime() + 86_400_000));
    expect(await queue.movableStarts()).toEqual([]);
  });

  it("lists a build paused at a limit someone said once only, while its session is still within the silent time", async () => {
    const { queue, build, limit } = await pausedBuild();
    await limit();
    expect((await queue.movableStarts()).map((one) => one.start)).toEqual([build]);
  });

  it("tells only the session that was paused to stop, not a later session of that account on the issue", async () => {
    const { db, queue, build, limit, session, tick } = await pausedBuild();
    await limit();
    expect(await queue.moveStart(build, ownerWho, null)).toMatchObject({ start: build });
    expect(await movedStartOf(db, `mcp-${build}`)).toEqual({ start: build, by: OWNER.login });
    tick(30);
    await session("later", { label: "Account A", on: 1, state: "working" });
    expect(await movedStartOf(db, "later")).toBeNull();
  });

  it("names a pull request the paused session opened without saying its branch, in the notice and to the new build", async () => {
    const { db, queue, build, limit, took } = await pausedBuild();
    await storeItems(db, [issue(41, { title: "Pull 41", pull_request: { merged_at: null }, body: "Fixes #1" } as never)], NOON);
    await limit();
    const moved = await moveStart(db, queue, build, ownerWho, null, NOON);
    if ("refused" in moved) throw new Error(moved.refused);
    expect(movedNotice(moved)).toContain("Kept PR #41.");
    const steps = await took(moved.started?.id ?? 0, "mcp-new", "Account B");
    expect(steps).toMatchObject({ moved_from: build, branch: null, pull: 41 });
    expect(steps.steps).toContain("on pull request #41 rather than a new one");
  });

  it("lets the rows below a moved build start in the account it avoids", async () => {
    const { db, queue, build, limit, fired } = await pausedBuild();
    await limit();
    // Account B is at its limit too: the moved build waits.
    await db.query("insert into console.account_limits (github_id, label, hit_at, until, set_by_login) values ($1, 'Account B', $2, $3, 'octo')", [OWNER.id, NOON, new Date(NOON.getTime() + 6 * 3_600_000)]);
    const moved = await queue.moveStart(build, ownerWho, null);
    if ("refused" in moved) throw new Error(moved.refused);
    expect(moved.started).toBeNull();
    // Account A's limit lifts: the moved build still waits for B, and a plan below it starts in A.
    await db.query("delete from console.account_limits where label = 'Account A'");
    expect(await queue.add({ kind: "plan", issue: 2, account: null, by: owner })).toMatchObject({ state: "started", started: { account: "Account A" } });
    expect(fired.map((one) => JSON.parse(one.text).issue)).toEqual([1, 2]);
  });

  it("refuses a moved build once a newer plan is posted, and gives a refused one's plan back as a plain build", async () => {
    const { db, queue, plan, build, limit } = await pausedBuild();
    await limit();
    await db.query("insert into console.account_limits (github_id, label, hit_at, until, set_by_login) values ($1, 'Account B', $2, $3, 'octo')", [OWNER.id, NOON, new Date(NOON.getTime() + 6 * 3_600_000)]);
    const moved = await queue.moveStart(build, ownerWho, null);
    if ("refused" in moved) throw new Error(moved.refused);
    // Parked while it waits: when it reaches the top it is refused, its plan waits for a yes, and its row is a plain build of it.
    await db.query(`update console.github_items set labels = '[{"name":"parked"}]'::jsonb where number = 1`);
    await db.query("delete from console.account_limits where label = 'Account B'");
    await queue.runOnce();
    expect((await db.query("select state from console.agent_plans where id = $1", [plan])).rows[0]).toEqual({ state: "waiting" });
    expect((await db.query("select state, requeued_from, avoid_label from console.agent_queue where id = $1", [moved.row])).rows[0]).toEqual({ state: "needs_yes", requeued_from: null, avoid_label: null });

    // A newer plan posted while a moved build waits is the plan to say yes to: the moved build is refused.
    const second = await pausedBuild();
    await second.limit();
    await second.db.query("insert into console.account_limits (github_id, label, hit_at, until, set_by_login) values ($1, 'Account B', $2, $3, 'octo')", [OWNER.id, NOON, new Date(NOON.getTime() + 6 * 3_600_000)]);
    const again = await second.queue.moveStart(second.build, ownerWho, null);
    if ("refused" in again) throw new Error(again.refused);
    await second.db.query("insert into console.agent_plans (issue, body, by_github_id, by_login, by_label, by_session, posted_at) values (1, 'A newer plan.', $1, $2, 'Account A', 'planner2', (select max(posted_at) + interval '1 minute' from console.agent_plans))", [OWNER.id, OWNER.login]);
    await second.db.query("delete from console.account_limits where label = 'Account B'");
    await second.queue.runOnce();
    expect((await second.db.query<{ state: string; reason: string }>("select state, reason from console.agent_queue where id = $1", [again.row])).rows[0]).toMatchObject({ state: "refused", reason: "A newer plan was posted on #1. Read it before it is built." });
  });

  it("lets the start's asker move it", async () => {
    const { queue, build, limit } = await pausedBuild();
    await limit();
    expect(await queue.moveStart(build, { ...owner, owner: false }, null)).toMatchObject({ start: build, started: { account: "Account B" } });
  });

  it("waits in line, never in the account it left, and gives the plan back for a yes if the row is removed", async () => {
    const { db, queue, plan, build, limit, fired } = await pausedBuild(["Account A"]);
    await limit();
    const moved = await queue.moveStart(build, ownerWho, null);
    if ("refused" in moved) throw new Error(moved.refused);
    expect(moved.started).toBeNull();
    expect(fired).toHaveLength(1);
    // The limit lifts: "any" still never goes back to Account A, and the row keeps waiting with its plan built.
    await db.query("delete from console.account_limits");
    await queue.runOnce();
    expect(fired).toHaveLength(1);
    expect((await queue.line()).map((row) => [row.id, row.kind, row.state, row.requeuedFrom])).toEqual([[moved.row, "build", "waiting", build]]);
    expect(await planRow(db, plan)).toMatchObject({ state: "built", decided_by_login: OWNER.login });
    expect(await queue.cancel(moved.row, ownerWho)).toBe(true);
    expect(await planRow(db, plan)).toEqual({ state: "waiting", build_start_id: null, decided_by_login: null });
  });
});
