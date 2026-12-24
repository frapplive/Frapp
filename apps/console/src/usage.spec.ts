import { afterEach, describe, expect, it } from "vitest";

import { createCards } from "./cards.js";
import { createQueue } from "./queue.js";
import type { Db } from "./db.js";
import { createActs } from "./github-act.js";
import { storeItems } from "./github-copy.js";
import { createStarts, NotStarted, PROMPT_VERSION, sealKey, type Fire } from "./starts.js";
import { fakeGithub, issue } from "./testing/fake-github.js";
import { OWNER, type Running, start, STRANGER, testDatabase, textOf } from "./testing/harness.js";
import type { AccountsData } from "../web/routes.js";
import type { ToolContext } from "./tool-kit.js";
import { toolNamed } from "./tools.js";
import { accountsData, limitLine } from "./http/accounts-data.js";
import { agentsData } from "./health.js";
import { accountUsage, clearLimit, dayStarts, markLimit, resetTime, usageKey, usageOf } from "./usage.js";

/**
 * How much each Claude account has been used (#6878): counted from the calls,
 * starts and limit reports the console holds, shown on the Agents page and
 * Starting agents, and handed to list_accounts. Every login and account name
 * here is made up: the repository is public.
 */

// Noon in the owner's time zone (America/New_York); today began at 05:00 UTC.
const NOON = new Date("2026-12-04T17:00:00Z");
const URL_A = "https://api.anthropic.com/v1/claude_code/routines/trig_01ABCDEFGHJKLMNOPQRSTUVW/fire";
const TOKEN_A = "sk-ant-oat01-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const KEY = sealKey("a secret only the machine holds");

const open: Db[] = [];
let running: Running | undefined;
afterEach(async () => {
  await running?.stop();
  running = undefined;
  await Promise.all(open.splice(0).map((db) => db.close()));
});

async function database(): Promise<Db> {
  const db = await testDatabase();
  open.push(db);
  await storeItems(db, [issue(1)], NOON);
  return db;
}

async function connection(db: Db, account: { id: number; login: string }, label: string, revoked = false): Promise<number> {
  const { rows } = await db.query<{ id: string | number }>(
    "insert into console.agent_connections (github_id, github_login, label, client_id, client_name, last_used_at, revoked_at) values ($1, $2, $3, 'frapp-console', 'Claude', $4, $5) returning id",
    [account.id, account.login, label, NOON, revoked ? NOON : null],
  );
  return Number(rows[0]?.id);
}

/** One call through the door. */
async function call(db: Db, connectionId: number, session: string, at: string, method = "tools/call") {
  await db.query("insert into console.agent_calls (at, connection_id, session_id, method, tool, outcome) values ($1, $2, $3, $4, $5, 'ok')", [
    new Date(at),
    connectionId,
    session,
    method,
    method === "tools/call" ? "get_issue" : null,
  ]);
}

async function startRow(db: Db, account: { id: number; login: string }, label: string, kind: string, at: string, outcome = "started", reason: string | null = null, depth = "standard") {
  await db.query(
    "insert into console.agent_starts (account_github_id, account_login, account_label, kind, by_github_id, by_login, outcome, reason, created_at, depth) values ($1, $2, $3, $4, $1, $2, $5, $6, $7, $8)",
    [account.id, account.login, label, kind, outcome, reason, new Date(at), depth],
  );
}

describe("an account's usage", () => {
  it("starts each of the seven days at midnight in the owner's time zone, across a change of the clocks", () => {
    expect(dayStarts(NOON).map((day) => day.toISOString())).toEqual([
      "2026-11-28T05:00:00.000Z",
      "2026-11-29T05:00:00.000Z",
      "2026-11-30T05:00:00.000Z",
      "2026-12-01T05:00:00.000Z",
      "2026-12-02T05:00:00.000Z",
      "2026-12-03T05:00:00.000Z",
      "2026-12-04T05:00:00.000Z",
    ]);
    // The week the clocks went back (2026-11-01): the day before is 25 hours long.
    const days = dayStarts(new Date("2026-11-03T17:00:00Z")).map((day) => day.toISOString());
    expect(days.slice(-4)).toEqual(["2026-10-31T04:00:00.000Z", "2026-11-01T04:00:00.000Z", "2026-11-02T05:00:00.000Z", "2026-11-03T05:00:00.000Z"]);
  });

  it("counts starts, sessions, calls and hours for today and the 7 days, under the account a revoked connection belonged to", async () => {
    const db = await database();
    const a = await connection(db, OWNER, "Account A");
    const aBefore = await connection(db, OWNER, "Account A", true);
    const b = await connection(db, STRANGER, "Account B");

    // Today: one session of 90 minutes with 3 tool calls and a handshake that is not one.
    await call(db, a, "s-today", "2026-12-04T14:00:00Z", "initialize");
    await call(db, a, "s-today", "2026-12-04T14:30:00Z");
    await call(db, a, "s-today", "2026-12-04T15:00:00Z");
    await call(db, a, "s-today", "2026-12-04T15:30:00Z");
    // Across midnight: 23:30 to 00:30 in New York. An hour in the 7 days, nothing on either day alone.
    await call(db, a, "s-night", "2026-12-04T04:30:00Z");
    await call(db, a, "s-night", "2026-12-04T05:30:00Z");
    // Three days ago, on a connection since revoked: still Account A's.
    await call(db, aBefore, "s-old", "2026-12-01T15:00:00Z");
    await call(db, aBefore, "s-old", "2026-12-01T17:00:00Z");
    // Eight days ago: outside the window.
    await call(db, a, "s-gone", "2026-11-26T15:00:00Z");
    // Another account.
    await call(db, b, "s-b", "2026-12-04T16:00:00Z");

    // A deep start (#7010) counts under its kind and again under deep; a failed one under neither.
    await startRow(db, OWNER, "Account A", "plan", "2026-12-04T13:00:00Z", "started", null, "deep");
    await startRow(db, OWNER, "Account A", "build", "2026-12-04T13:30:00Z", "failed", "http_429", "deep");
    await startRow(db, OWNER, "Account A", "build", "2026-12-04T13:40:00Z", "failed", "no_answer");
    await startRow(db, OWNER, "Account A", "test", "2026-12-02T13:00:00Z");
    // An @Claude answer from the Hub is a start like any other.
    await startRow(db, OWNER, "Account A", "answer", "2026-12-04T13:50:00Z");

    const usage = await accountUsage(db, NOON);
    const accountA = usage.get(usageKey({ githubId: OWNER.id, label: "Account A" }));
    expect(accountA?.today).toEqual({ starts: { plan: 1, build: 1, test: 0, answer: 1, chore: 0, investigate: 0, resume: 0, job: 0, review: 0, failed: 1, deep: 1 }, sessions: 2, calls: 4, hours: 1.5 });
    expect(accountA?.lastSevenDays).toEqual({ starts: { plan: 1, build: 1, test: 1, answer: 1, chore: 0, investigate: 0, resume: 0, job: 0, review: 0, failed: 1, deep: 1 }, sessions: 3, calls: 7, hours: 4.5 });
    expect(accountA?.days.map((day) => [day.day, day.calls])).toEqual([
      ["2026-11-28", 0],
      ["2026-11-29", 0],
      ["2026-11-30", 0],
      ["2026-12-01", 2],
      ["2026-12-02", 0],
      ["2026-12-03", 1],
      ["2026-12-04", 4],
    ]);
    expect(accountA?.limit).toBeNull();
    expect(usage.get(usageKey({ githubId: STRANGER.id, label: "Account B" }))?.today).toMatchObject({ sessions: 1, calls: 1, hours: 0 });
  });

  it("takes a reset time only as a time that is ahead, and not by more than a week and a day", () => {
    expect(resetTime("2026-12-04T23:00:00Z", NOON)).toEqual(new Date("2026-12-04T23:00:00Z"));
    expect(resetTime("2026-12-04T18:00:00-05:00", NOON)).toEqual(new Date("2026-12-04T23:00:00Z"));
    expect(resetTime("tomorrow", NOON)).toMatch(/not a time/);
    // With no zone it would be read as the server's: refused.
    expect(resetTime("2026-12-04T23:00:00", NOON)).toMatch(/not a time with its zone/);
    expect(resetTime("2026-12-04T10:00:00Z", NOON)).toMatch(/already passed/);
    expect(resetTime("2026-12-20T10:00:00Z", NOON)).toMatch(/more than 8 days/);
  });
});

describe("an account at its usage limit", () => {
  const fire: Fire = () => Promise.resolve({ ok: true, sessionId: "session_01", sessionUrl: "https://claude.ai/code/session_01" });

  async function desk() {
    const db = await database();
    const github = fakeGithub([issue(1)]);
    const connectionId = await connection(db, OWNER, "Account A");
    await connection(db, OWNER, "Account B");
    const starts = createStarts({ db, fire, key: () => KEY, now: () => NOON });
    await starts.setAddress({ githubId: OWNER.id, login: OWNER.login }, "Account A", URL_A, TOKEN_A);
    await starts.setAddress({ githubId: OWNER.id, login: OWNER.login }, "Account B", URL_A.replace("UVW", "UVX"), TOKEN_A);
    await db.query("insert into console.agent_sessions (id, connection_id, started_at, last_seen_at) values ('agent-a', $1, $2, $2)", [connectionId, NOON]);
    const context: ToolContext = {
      db,
      caller: { githubId: OWNER.id, login: OWNER.login, connectionId, label: "Account A" },
      asker: { githubId: OWNER.id, login: OWNER.login, name: "Person A", agent: "Account A" },
      session: { id: "agent-a", clientName: "claude", clientVersion: null, protocol: null, workingOn: null, branch: null, sessionLink: null, state: null },
      people: [],
      now: NOON,
      publicUrl: "https://console.example",
      acts: createActs({ db, app: github.app, now: () => NOON }),
      writing: () => Promise.resolve({ can: true, why: "" }),
      comments: () => Promise.resolve(null),
      commented: () => {},
      starts,
      queue: createQueue({ db, starts, now: () => NOON }),
      cards: createCards({ db, queue: createQueue({ db, starts, now: () => NOON }), now: () => NOON }),
    };
    const run = async (name: string, args: Record<string, unknown> = {}) => (await toolNamed(name)?.run(context, args))?.result as Record<string, unknown>;
    return { db, starts, run, context };
  }

  it("is recorded when an agent checks in with limit_hit, and list_accounts says so", async () => {
    const { db, run, context } = await desk();
    await expect(toolNamed("check_in")?.run(context, { state: "working", resets_at: "2026-12-04T23:00:00Z" })).rejects.toThrow(/goes with the state "limit_hit"/);
    await expect(toolNamed("check_in")?.run(context, { state: "limit_hit", resets_at: "soon" })).rejects.toThrow(/not a time/);

    expect(await run("check_in", { state: "limit_hit", resets_at: "2026-12-04T23:00:00Z" })).toMatchObject({ checked_in: true, state: "limit_hit" });
    const { rows } = await db.query("select state from console.agent_sessions where id = 'agent-a'");
    expect(rows).toEqual([{ state: "limit_hit" }]);

    const accounts = (await run("list_accounts")).accounts as Record<string, unknown>[];
    expect(accounts[0]).toMatchObject({
      name: "Account A",
      can_be_started: false,
      limit: { hit_at: NOON.toISOString(), until: "2026-12-04T23:00:00.000Z", at_limit_now: true, said_by: "an agent (Account A)" },
    });
    expect(accounts[1]).toMatchObject({ name: "Account B", can_be_started: true, limit: null });
    expect(accounts[0]).toHaveProperty("usage.today.tool_calls", 0);

    // A later check-in leaves the limit on the account.
    await run("check_in", { state: "done" });
    expect(((await run("list_accounts")).accounts as Record<string, unknown>[])[0]).toMatchObject({ limit: { at_limit_now: true } });
  });

  it("hands list_accounts the same numbers the pages show, from the calls and starts seeded", async () => {
    const { db, run, context } = await desk();
    await call(db, context.caller.connectionId, "s-today", "2026-12-04T14:00:00Z");
    await call(db, context.caller.connectionId, "s-today", "2026-12-04T15:00:00Z");
    await call(db, context.caller.connectionId, "s-before", "2026-12-01T15:00:00Z");
    await call(db, context.caller.connectionId, "s-before", "2026-12-01T17:00:00Z");
    await startRow(db, OWNER, "Account A", "plan", "2026-12-04T13:00:00Z");
    await startRow(db, OWNER, "Account A", "build", "2026-12-02T13:00:00Z", "failed", "http_429");
    const accounts = (await run("list_accounts")).accounts as Record<string, unknown>[];
    expect(accounts[0]).toMatchObject({
      name: "Account A",
      usage: {
        today: { starts: { plan: 1, build: 0, test: 0, answer: 0, chore: 0, failed: 0 }, sessions: 1, tool_calls: 2, hours_at_work: 1 },
        last_7_days: { starts: { plan: 1, build: 0, test: 0, answer: 0, chore: 0, failed: 1 }, sessions: 2, tool_calls: 4, hours_at_work: 3 },
      },
    });
  });

  it("is never shortened by an agent's report, and a person's mark replaces it", async () => {
    const { db, run } = await desk();
    const accountA = { githubId: OWNER.id, label: "Account A" };
    const limitOf = async () => (await accountUsage(db, NOON)).get(usageKey(accountA))?.limit;
    await markLimit(db, accountA, { until: new Date("2026-12-05T17:00:00Z"), by: OWNER.login, byAgent: false }, NOON);

    // No reset time, then an earlier one: the person's 24 hours stand, and say who set them.
    await run("check_in", { state: "limit_hit" });
    expect(await limitOf()).toMatchObject({ until: new Date("2026-12-05T17:00:00Z"), by: OWNER.login, byAgent: false });
    await run("check_in", { state: "limit_hit", resets_at: "2026-12-04T19:00:00Z" });
    expect(await limitOf()).toMatchObject({ until: new Date("2026-12-05T17:00:00Z"), byAgent: false });
    // A later one is taken.
    await run("check_in", { state: "limit_hit", resets_at: "2026-12-06T17:00:00Z" });
    expect(await limitOf()).toMatchObject({ until: new Date("2026-12-06T17:00:00Z"), by: "Account A", byAgent: true });
    // A person's mark replaces it, shorter or not.
    await markLimit(db, accountA, { until: new Date("2026-12-04T18:00:00Z"), by: OWNER.login, byAgent: false }, NOON);
    expect(await limitOf()).toMatchObject({ until: new Date("2026-12-04T18:00:00Z"), byAgent: false });
  });

  it("shows a limit with no reset time for five hours, then as last hit", async () => {
    const { db, starts } = await desk();
    const accountA = { githubId: OWNER.id, label: "Account A" };
    await markLimit(db, accountA, { until: null, by: "Account A", byAgent: true }, NOON);
    const usage = (await accountUsage(db, NOON)).get(usageKey(accountA));
    if (!usage) throw new Error("no usage");
    expect(limitLine(usage, new Date(NOON.getTime() + 3_600_000))).toBe("Hit its usage limit 1h ago, reset time not known · reported by Account A");
    expect(limitLine(usage, new Date(NOON.getTime() + 6 * 3_600_000))).toMatch(/^Last hit its usage limit/);
    // Its own person is offered "Its limit has lifted" while it was said lately, then the control that marks it again.
    const mine = (await starts.accounts()).filter((one) => one.label === "Account A");
    const presses = (at: Date) => accountsData({ accounts: mine, starts: [], lastTests: new Map(), canStore: true, gaps: [], reach: [], usage: new Map([[usageKey(accountA), usage]]), reader: { githubId: OWNER.id, login: OWNER.login, owner: true }, now: at }).accounts[0]?.presses;
    expect(presses(new Date(NOON.getTime() + 3_600_000))).toContain("clear_limit");
    expect(presses(new Date(NOON.getTime() + 6 * 3_600_000))).toContain("mark_limit");
    // Its person can say it lifted, and a second press changes nothing.
    expect(await clearLimit(db, accountA, OWNER.login, NOON)).toBe(true);
    expect(await clearLimit(db, accountA, OWNER.login, NOON)).toBe(false);
    expect((await accountUsage(db, NOON)).get(usageKey(accountA))?.limit).toMatchObject({ until: NOON, by: OWNER.login, byAgent: false });
  });

  it("reads an account its meter calls full the same on Starting agents as on Health › Agents, and counts a resume start", async () => {
    const { db, starts } = await desk();
    const accountA = { githubId: OWNER.id, label: "Account A" };
    // Nothing has run in it yet, so its usage is the empty one Starting agents draws.
    const usage = usageOf(await accountUsage(db, NOON), accountA, NOON);
    const [one] = (await starts.accounts()).filter((account) => account.label === "Account A");
    if (!one) throw new Error("no account");
    // Nobody said it is at its limit: only its own meter says it is near full until tomorrow (#7467).
    const metered = { ...one, signedIn: true, refusedFor: null, promptVersion: PROMPT_VERSION, meterRead: true, meterFullUntil: new Date(NOON.getTime() + 24 * 3_600_000) };
    const resumed = { ...usage, today: { ...usage.today, starts: { ...usage.today.starts, resume: 1 } } };
    const row = accountsData({ accounts: [metered], starts: [], lastTests: new Map(), canStore: true, gaps: [], reach: [], usage: new Map([[usageKey(accountA), resumed]]), reader: { githubId: OWNER.id, login: OWNER.login, owner: true }, now: NOON }).accounts[0];
    const health = agentsData([metered], [], { limits: new Map(), lost: new Map() }, NOON, OWNER.id).accounts[0];
    expect(health?.state).toBe("out_of_usage");
    expect(row?.symbol).toBe(health?.symbol);
    expect(row?.word).toMatch(/^Out of usage until /);
    // The meter never writes a mark, so the press stays "mark it" (#7484).
    expect(row?.presses).toContain("mark_limit");
    // A resume start is a start like any other in the account's usage line.
    expect(row?.lines.find((line) => line.text.startsWith("Today "))?.text).toMatch(new RegExp(`^Today ${usage.today.starts.plan + usage.today.starts.build + usage.today.starts.test + usage.today.starts.answer + usage.today.starts.chore + usage.today.starts.investigate + 1} start`));
  });

  it("is passed over by a start that names no account, and refuses one that names it", async () => {
    const { db, starts } = await desk();
    await markLimit(db, { githubId: OWNER.id, label: "Account A" }, { until: new Date("2026-12-04T23:00:00Z"), by: OWNER.login, byAgent: false }, NOON);

    const named = await starts.start({ kind: "plan", issue: 1, account: { githubId: OWNER.id, label: "Account A" }, by: { githubId: OWNER.id, login: OWNER.login } }).catch((error: unknown) => error);
    expect(named).toBeInstanceOf(NotStarted);
    expect((named as Error).message).toMatch(/Account A is at its usage limit until 2026-12-04T23:00:00.000Z/);

    expect(await starts.start({ kind: "plan", issue: 1, account: null, by: { githubId: OWNER.id, login: OWNER.login } })).toMatchObject({ account: "Account B" });

    await markLimit(db, { githubId: OWNER.id, label: "Account B" }, { until: new Date("2026-12-04T23:00:00Z"), by: OWNER.login, byAgent: false }, NOON);
    await expect(starts.start({ kind: "test", issue: null, account: null, by: { githubId: OWNER.id, login: OWNER.login } })).rejects.toThrow(/Every Claude account that can be started is at its usage limit/);
    // A test in a named account still goes: it is how a person checks an address they just stored.
    expect(await starts.start({ kind: "test", issue: null, account: { githubId: OWNER.id, label: "Account A" }, by: { githubId: OWNER.id, login: OWNER.login } })).toMatchObject({ account: "Account A" });

    // A limit with no reset time said blocks nothing: nobody knows when it lifts.
    await markLimit(db, { githubId: OWNER.id, label: "Account B" }, { until: null, by: OWNER.login, byAgent: false }, NOON);
    expect(await starts.start({ kind: "test", issue: null, account: null, by: { githubId: OWNER.id, login: OWNER.login } })).toMatchObject({ account: "Account B" });
  });

  const by = { githubId: OWNER.id, login: OWNER.login };
  const reading = (db: Db, label: string, readAt: Date, fullUntil: Date | null) =>
    db.query("insert into console.account_meters (github_id, label, read_at, full_until, limits) values ($1, $2, $3, $4, '[]'::jsonb)", [OWNER.id, label, readAt, fullUntil]);

  it("near full by its own meter (#7467), passes the account over and refuses it by name; an old reading, or one with room, holds nothing", async () => {
    const { db, starts } = await desk();
    await reading(db, "Account A", new Date(NOON.getTime() - 60_000), new Date("2026-12-11T22:59:59Z"));

    const named = await starts.start({ kind: "plan", issue: 1, account: { githubId: OWNER.id, label: "Account A" }, by }).catch((error: unknown) => error);
    expect(named).toBeInstanceOf(NotStarted);
    expect((named as Error).message).toMatch(/Account A's own usage meter says it is nearly used up until 2026-12-11T22:59:59.000Z/);
    expect(await starts.start({ kind: "plan", issue: 1, account: null, by })).toMatchObject({ account: "Account B" });
    // The account's state says so, and when it resets.
    const a = (await starts.accounts()).find((account) => account.label === "Account A");
    expect(a?.meterFullUntil?.toISOString()).toBe("2026-12-11T22:59:59.000Z");

    // A reading older than METER_FRESH_MINUTES is no longer trusted: the reader may have stopped.
    await db.query("update console.account_meters set read_at = $1", [new Date(NOON.getTime() - 20 * 60_000)]);
    expect((await starts.accounts()).find((account) => account.label === "Account A")?.meterFullUntil).toBeNull();
    // A fresh one with room holds nothing either.
    await db.query("update console.account_meters set read_at = $1, full_until = null", [NOON]);
    await storeItems(db, [issue(2)], NOON);
    expect(await starts.start({ kind: "plan", issue: 2, account: { githubId: OWNER.id, label: "Account A" }, by })).toMatchObject({ account: "Account A" });
  });
});

describe("the usage on the pages", () => {

  it("shows each account's usage on Starting agents, and lets a person mark only their own account at its limit", async () => {
    const db = await database();
    const a = await connection(db, OWNER, "Account A");
    await connection(db, STRANGER, "Account B");
    await call(db, a, "s-today", "2026-12-04T14:00:00Z");
    await call(db, a, "s-today", "2026-12-04T15:30:00Z");
    await call(db, a, "s-before", "2026-12-02T15:00:00Z");
    await startRow(db, OWNER, "Account A", "plan", "2026-12-04T13:00:00Z");

    let clock = NOON;
    running = await start({ db, now: () => clock, allowlist: [OWNER, STRANGER], startKey: () => KEY });
    const browser = running.browser();
    await browser.signIn(OWNER);
    const read = async (path: string) => {
      const response = await browser.get(path);
      const html = await response.text();
      return { status: response.status, html, text: textOf(html) };
    };

    // The Agents page shows what each agent is doing, not the accounts (#7402): their usage is on Starting agents and Shipping.
    const accounts = async () => ((await (await browser.get("/settings/accounts.json")).json()) as AccountsData).accounts;
    const lines = (rows: AccountsData["accounts"], label: string) => rows.find((row) => row.label === label)?.lines.map((line) => line.text).join(" ") ?? "";
    const before = await accounts();
    expect(lines(before, "Account A")).toContain("Today 1 start · 1 session · 2 calls · 1.5 h 7 days 1 start · 2 sessions · 3 calls · 1.5 h");
    expect(before.find((row) => row.label === "Account A")?.daysWords).toBe("3 tool calls over 7 days; most on Dec 4 (2)");
    // The mark is on the person's own row only.
    expect(before.map((row) => [row.label, row.presses.includes("mark_limit")])).toEqual([
      ["Account A", true],
      ["Account B", false],
    ]);
    const csrf = await browser.csrf();

    // Someone else's account is refused, and nothing is written.
    const refused = await browser.post("/settings/accounts/limit", { csrf, label: "Account B", hours: "5" });
    expect(refused.status).toBe(403);
    expect(textOf(await refused.text())).toContain("That is not one of your connected Claude accounts.");
    expect(await browser.post("/settings/accounts/limit", { csrf, label: "Account A", hours: "4" }).then((response) => response.status)).toBe(422);
    expect((await db.query("select 1 from console.account_limits")).rows).toEqual([]);

    expect((await browser.post("/settings/accounts/limit", { csrf, label: "Account A", hours: "5" })).status).toBe(303);
    const marked = await accounts();
    expect(lines(marked, "Account A")).toContain("At its usage limit until Dec 4, 17:00 · marked by octo-owner just now");
    expect(marked.find((row) => row.label === "Account A")?.presses).toContain("clear_limit");
    clock = new Date(NOON.getTime() + 60_000);

    // Asked in JSON, as the React page asks, the answer says what came of it.
    const lifted = await browser.post("/settings/accounts/limit/clear", { csrf, label: "Account A", once: "clear-limit-once-1" }, { Origin: running.origin, Accept: "application/json" });
    expect([lifted.status, await lifted.json()]).toEqual([202, { href: "/settings/accounts", notice: "Limit cleared" }]);
    const cleared = await accounts();
    expect(lines(cleared, "Account A")).toContain("Last hit its usage limit");
    expect(cleared.find((row) => row.label === "Account A")?.presses).not.toContain("clear_limit");

    // On an issue's page, an account at its limit is offered but cannot be pressed.
    await createStarts({ db, fire: () => Promise.resolve({ ok: false, reason: "http_500" }), key: () => KEY, now: () => clock }).setAddress({ githubId: OWNER.id, login: OWNER.login }, "Account A", URL_A, TOKEN_A);
    await markLimit(db, { githubId: OWNER.id, label: "Account A" }, { until: new Date("2026-12-04T23:00:00Z"), by: OWNER.login, byAgent: false }, clock);
    const issuePage = (await read("/issues/1")).html;
    expect(issuePage).toMatch(/<button class="mi off" type="submit" name="account" value="[^"]*:Account A" disabled>Plan it in Account A \(at its limit\)<\/button>/);
    expect(issuePage).toContain('<button class="mi" type="submit" name="account" value="">Plan it, any free account (waits in line)</button>');
    const { rows } = await db.query<{ action: string }>("select action from console.audit_log where action like 'account_limit%' order by id");
    expect(rows.map((row) => row.action)).toEqual(["account_limit_marked", "account_limit_cleared"]);
  });
});
