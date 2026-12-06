import { afterEach, describe, expect, it } from "vitest";

import type { Db } from "./db.js";
import { storeItems } from "./github-copy.js";
import { createQueue, SILENT_SLOT_HOURS, type Placed } from "./queue.js";
import { DEFAULT_AT_A_TIME, setAtATime } from "./settings.js";
import { createStarts, giveBack, GIVE_BACK_MINUTES, NotStarted, PROMPT_VERSION, sealKey, STARTS_AN_HOUR, type Fire } from "./starts.js";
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
async function desk({ labels = ["Account A"] }: { labels?: string[] } = {}) {
  const db = await testDatabase();
  open.push(db);
  await storeItems(db, Array.from({ length: 9 }, (_, at) => issue(at + 1)), NOON);
  let clock = NOON;
  let made = 0;
  const fired: { url: string; text: string }[] = [];
  const fire: Fire = (url, _token, text) => {
    made += 1;
    fired.push({ url, text });
    return Promise.resolve({ ok: true, sessionId: `session_${String(made).padStart(2, "0")}`, sessionUrl: `https://claude.ai/code/session_${String(made).padStart(2, "0")}` });
  };
  const starts = createStarts({ db, fire, key: () => KEY, now: () => clock });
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
  const queue = createQueue({ db, starts, now: () => clock });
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
  return {
    db,
    starts,
    queue,
    plan,
    fired,
    checkedIn,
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

  it("refuses a second press while the first waits, and a start whose own checks fail", async () => {
    const { queue, plan } = await desk();
    for (const number of [1, 2, 3, 4, 5]) await plan(number);
    expect(await plan(6)).toMatchObject({ state: "waiting" });
    await expect(plan(6)).rejects.toThrow("A plan on #6 is already waiting in line.");
    // A start made in the last ten minutes is a second press too, said now.
    await expect(plan(1)).rejects.toThrow("A plan was asked for on #1 in the last 10 minutes.");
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

  it("puts a Hub answer at the top of the line", async () => {
    const { db, queue, plan } = await desk();
    for (const number of [1, 2, 3, 4, 5]) await plan(number);
    await plan(6);
    const { rows } = await db.query<{ id: string | number }>("insert into console.hub_messages (channel, body, github_id, github_login, created_at) values ('dev', '@Claude why?', $1, $2, $3) returning id", [OWNER.id, OWNER.login, NOON]);
    const message = Number(rows[0]?.id);
    expect(await queue.add({ kind: "answer", issue: null, message, account: { githubId: OWNER.id, label: "Account A" }, by: owner })).toMatchObject({ state: "waiting", place: 1 });
    expect((await queue.line()).map((row) => row.kind)).toEqual(["answer", "plan"]);
  });

  it("holds a row with `after` until that issue closes", async () => {
    const { db, queue, plan, fired } = await desk();
    expect(await plan(1, { after: 2 })).toMatchObject({ state: "waiting", place: 1 });
    expect(fired).toHaveLength(0);
    // Later rows are not held up behind it.
    expect(await plan(3)).toMatchObject({ state: "started" });
    await db.query("update console.github_items set state = 'closed' where number = 2");
    await queue.runOnce();
    expect(fired.map((one) => JSON.parse(one.text).issue)).toEqual([3, 1]);
  });

  it("never holds back a test start, which goes straight to starts.ts", async () => {
    const { starts, plan, fired } = await desk();
    for (const number of [1, 2, 3, 4, 5]) await plan(number);
    expect(await plan(6)).toMatchObject({ state: "waiting" });
    expect(await starts.start({ kind: "test", issue: null, account: { githubId: OWNER.id, label: "Account A" }, by: owner })).toMatchObject({ kind: "test" });
    expect(fired).toHaveLength(6);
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
