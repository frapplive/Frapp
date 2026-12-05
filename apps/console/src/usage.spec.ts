import { afterEach, describe, expect, it } from "vitest";

import { createCards } from "./cards.js";
import type { Db } from "./db.js";
import { createActs } from "./github-act.js";
import { storeItems } from "./github-copy.js";
import { createStarts, NotStarted, sealKey, type Fire } from "./starts.js";
import { fakeGithub, issue } from "./testing/fake-github.js";
import { OWNER, start, STRANGER, testDatabase, textOf, type Running } from "./testing/harness.js";
import type { ToolContext } from "./tool-kit.js";
import { toolNamed } from "./tools.js";
import { accountUsage, dayStarts, markLimit, resetTime, usageKey } from "./usage.js";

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

async function startRow(db: Db, account: { id: number; login: string }, label: string, kind: string, at: string, outcome = "started", reason: string | null = null) {
  await db.query(
    "insert into console.agent_starts (account_github_id, account_login, account_label, kind, by_github_id, by_login, outcome, reason, created_at) values ($1, $2, $3, $4, $1, $2, $5, $6, $7)",
    [account.id, account.login, label, kind, outcome, reason, new Date(at)],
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

    await startRow(db, OWNER, "Account A", "plan", "2026-12-04T13:00:00Z");
    await startRow(db, OWNER, "Account A", "build", "2026-12-04T13:30:00Z", "failed", "http_429");
    await startRow(db, OWNER, "Account A", "build", "2026-12-04T13:40:00Z", "failed", "no_answer");
    await startRow(db, OWNER, "Account A", "test", "2026-12-02T13:00:00Z");

    const usage = await accountUsage(db, NOON);
    const accountA = usage.get(usageKey({ githubId: OWNER.id, label: "Account A" }));
    expect(accountA?.today).toEqual({ starts: { plan: 1, build: 1, test: 0, failed: 1 }, sessions: 2, calls: 4, hours: 1.5 });
    expect(accountA?.lastSevenDays).toEqual({ starts: { plan: 1, build: 1, test: 1, failed: 1 }, sessions: 3, calls: 7, hours: 4.5 });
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
    expect(resetTime("tomorrow", NOON)).toMatch(/not a time/);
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
      cards: createCards({ db, starts, now: () => NOON }),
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

  it("is passed over by a start that names no account, and refuses one that names it", async () => {
    const { db, starts } = await desk();
    await markLimit(db, { githubId: OWNER.id, label: "Account A" }, { until: new Date("2026-12-04T23:00:00Z"), by: OWNER.login, byAgent: false }, NOON);

    const named = await starts.start({ kind: "plan", issue: 1, account: { githubId: OWNER.id, label: "Account A" }, by: { githubId: OWNER.id, login: OWNER.login } }).catch((error: unknown) => error);
    expect(named).toBeInstanceOf(NotStarted);
    expect((named as Error).message).toMatch(/Account A is at its usage limit until 2026-12-04T23:00:00.000Z/);

    expect(await starts.start({ kind: "plan", issue: 1, account: null, by: { githubId: OWNER.id, login: OWNER.login } })).toMatchObject({ account: "Account B" });

    await markLimit(db, { githubId: OWNER.id, label: "Account B" }, { until: new Date("2026-12-04T23:00:00Z"), by: OWNER.login, byAgent: false }, NOON);
    await expect(starts.start({ kind: "test", issue: null, account: null, by: { githubId: OWNER.id, login: OWNER.login } })).rejects.toThrow(/Every Claude account that can be started is at its usage limit/);

    // A limit with no reset time said blocks nothing: nobody knows when it lifts.
    await markLimit(db, { githubId: OWNER.id, label: "Account B" }, { until: null, by: "Account B", byAgent: true }, NOON);
    expect(await starts.start({ kind: "test", issue: null, account: null, by: { githubId: OWNER.id, login: OWNER.login } })).toMatchObject({ account: "Account B" });
  });
});

describe("the usage on the pages", () => {
  const csrfOf = (html: string) => /name="csrf" value="([^"]+)"/.exec(html)?.[1] ?? "";

  it("shows each account's usage on the Agents page and Starting agents, and lets a person mark only their own account at its limit", async () => {
    const db = await database();
    const a = await connection(db, OWNER, "Account A");
    await connection(db, STRANGER, "Account B");
    await call(db, a, "s-today", "2026-12-04T14:00:00Z");
    await call(db, a, "s-today", "2026-12-04T15:30:00Z");
    await startRow(db, OWNER, "Account A", "plan", "2026-12-04T13:00:00Z");

    running = await start({ db, now: () => NOON, allowlist: [OWNER, STRANGER], startKey: () => KEY });
    const browser = running.browser();
    await browser.signIn(OWNER);
    const read = async (path: string) => {
      const response = await browser.get(path);
      const html = await response.text();
      return { status: response.status, html, text: textOf(html) };
    };

    const agents = await read("/agents");
    expect(agents.status).toBe(200);
    expect(agents.text).toContain("Claude accounts 2");
    expect(agents.text).toContain("Account A for octo-owner Today 1 start · 1 session · 2 calls · 1.5 h 7 days 1 start · 1 session · 2 calls · 1.5 h");
    expect(agents.text).toContain("Account B for octo-stranger Today 0 starts · 0 sessions · 0 calls · 0 h");
    expect(agents.html).toContain('aria-label="Tool calls a day: 2026-11-28 0 calls, 2026-11-29 0 calls, 2026-11-30 0 calls, 2026-12-01 0 calls, 2026-12-02 0 calls, 2026-12-03 0 calls, 2026-12-04 2 calls"');

    const before = await read("/settings/accounts");
    expect(before.text).toContain("Today 1 start · 1 session · 2 calls · 1.5 h");
    // The mark is on the person's own row only.
    expect(before.html.match(/action="\/settings\/accounts\/limit"/g)).toHaveLength(1);
    const csrf = csrfOf(before.html);

    // Someone else's account is refused, and nothing is written.
    const refused = await browser.post("/settings/accounts/limit", { csrf, label: "Account B", hours: "5" });
    expect(refused.status).toBe(403);
    expect(textOf(await refused.text())).toContain("That is not one of your connected Claude accounts.");
    expect(await browser.post("/settings/accounts/limit", { csrf, label: "Account A", hours: "4" }).then((response) => response.status)).toBe(400);
    expect((await db.query("select 1 from console.account_limits")).rows).toEqual([]);

    expect((await browser.post("/settings/accounts/limit", { csrf, label: "Account A", hours: "5" })).status).toBe(303);
    const marked = await read("/settings/accounts");
    expect(marked.text).toContain("At its usage limit until Dec 4, 17:00 · marked by octo-owner just now");
    expect(marked.html).toContain('action="/settings/accounts/limit/clear"');
    expect((await read("/agents")).text).toContain("At its usage limit until Dec 4, 17:00");

    expect((await browser.post("/settings/accounts/limit/clear", { csrf, label: "Account A" })).status).toBe(303);
    const cleared = await read("/settings/accounts");
    expect(cleared.text).toContain("Last hit its usage limit just now");
    expect(cleared.html).not.toContain('action="/settings/accounts/limit/clear"');
    const { rows } = await db.query<{ action: string }>("select action from console.audit_log where action like 'account_limit%' order by id");
    expect(rows.map((row) => row.action)).toEqual(["account_limit_marked", "account_limit_cleared"]);
  });
});
