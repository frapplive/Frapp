import { writeFileSync } from "node:fs";
import type { RoadmapData } from "../web/routes.js";

import { afterEach, describe, expect, it } from "vitest";

import type { Db } from "./db.js";
import type { GithubApp } from "./github-app.js";
import type { Github } from "./github.js";
import {
  createGithubCopy,
  storeItems,
  type GithubIssue,
} from "./github-copy.js";
import { personFor } from "./home.js";
import { createCards } from "./cards.js";
import { createQueue } from "./queue.js";
import { createStarts } from "./starts.js";
import { readSidebar } from "./http/sidebar.js";
import { announce } from "./changes.js";
import { createLive, type Live } from "./live.js";
import { holdsSecret } from "./secret-shapes.js";
import type { SpeedData } from "../web/routes.js";
import {
  OWNER,
  READ_ONLY,
  start,
  STRANGER,
  testDatabase,
  type Running,
} from "./testing/harness.js";
import {
  createTimings,
  poolWaited,
  poolWaitsRead,
  metered,
  once,
  meteredDb,
  pathPattern,
  serverTiming,
  begin,
  end,
  logFields,
  walls,
  watchEventLoop,
} from "./timing.js";
import { findSession, createSession } from "./sessions.js";

const NOON = new Date("2026-12-04T17:00:00Z");

const open: Db[] = [];
let running: Running | undefined;
afterEach(async () => {
  await running?.stop();
  running = undefined;
  await Promise.all(open.splice(0).map((db) => db.close()));
});

const issue = (
  number: number,
  over: Partial<GithubIssue> = {},
): GithubIssue => ({
  number,
  title: `Issue ${number}`,
  state: "open",
  user: { login: "octo-author" },
  assignees: [],
  labels: [],
  comments: 0,
  body: "",
  created_at: "2026-11-01T12:00:00Z",
  updated_at: "2026-12-04T16:00:00Z",
  ...over,
});

/** A console with a few issues and a pull request copied, signed in as `account`. `get` is the App's one read a page may make of GitHub. */
async function console_(
  account = OWNER,
  get: GithubApp["get"] = <T>() =>
    Promise.resolve({
      status: 200,
      body: [] as T,
      remaining: 4000,
      resetAt: null,
    }),
  more: { keptMs?: number; savedState?: boolean; live?: Live; github?: Github } = {},
) {
  const db = await testDatabase();
  open.push(db);
  await storeItems(
    db,
    [issue(1, { comments: 2 }), issue(2), issue(3, { pull_request: {} })],
    NOON,
  );
  await db.query("update console.github_sync set last_read_at = $1", [NOON]);
  // One agent at work on issue 1, so the reads that run per agent (its plans, its starts) are counted too.
  const { rows } = await db.query<{ id: number }>(
    "insert into console.agent_connections (github_id, github_login, label, client_id) values ($1, $2, 'Account A', 'client') returning id",
    [OWNER.id, OWNER.login],
  );
  const at = new Date(NOON.getTime() - 5 * 60_000);
  await db.query(
    "insert into console.agent_sessions (id, connection_id, started_at, last_seen_at, working_on, state, checked_in_at) values ($1, $2, $3, $3, 1, 'working', $3)",
    ["a".repeat(43), rows[0]?.id, at],
  );
  await db.query("insert into console.agent_calls (at, session_id, method, tool, outcome) values ($1, $2, 'tools/call', 'check_in', 'ok')", [at, "a".repeat(43)]);
  const app: GithubApp = { ...READ_ONLY, get };
  const copy = createGithubCopy({ db, app, now: () => NOON, log: () => {} });
  running = await start({
    db,
    now: () => NOON,
    allowlist: [OWNER, STRANGER],
    copy: () => ({ webhookSecret: "secret", copy, app }),
    ...(more.keptMs ? { keptMs: more.keptMs } : {}),
    ...(more.savedState ? { savedState: true } : {}),
    ...(more.live ? { live: more.live } : {}),
    ...(more.github ? { github: more.github } : {}),
  });
  const browser = running.browser();
  await browser.signIn(account);
  return { db, browser, running };
}

/** The numbers a `Server-Timing` header carries. */
function timingOf(response: Response) {
  const header = response.headers.get("server-timing") ?? "";
  const number = (name: string) =>
    Number(new RegExp(`${name};dur=([\\d.]+)`).exec(header)?.[1] ?? NaN);
  return {
    header,
    total: number("total"),
    db: number("db"),
    gh: number("gh"),
    queries: Number(/"(\d+) queries/.exec(header)?.[1] ?? NaN),
  };
}

const PAGES = [
  "/roadmap/issues.json",
  "/issues/1",
  "/work.json",
  "/agents.json",
  "/health.json",
  "/health/uptime.json",
  "/health/agents.json",
  "/health/speed.json?source=console",
  "/health/speed.json?source=api&env=staging",
  "/health/errors.json",
  "/health/deploys.json",
] as const;

/**
 * The most database calls each page may make for the owner, sidebar included, as #6947 left them.
 * A page that grows past its number fails here: look at what it reads before raising it.
 */
const QUERIES_MOST: Record<(typeof PAGES)[number], number> = {
  // One more on every page for the sidebar's Queue count (#7179, sidebar.ts `waitingStarts`, since replaced by Work's count, #7420): one count on the line's
  // index, read beside the sidebar's others. Measured: each page below went up by exactly one; the Inbox had room for it.
  // Two fewer each since the Hub went off (#7172, measured): the sidebar no longer reads the Hub's number or whether
  // the reader's own @Claude waits on its answer. Both reads went with the Hub's page (#7179).
  // The Inbox was a React page (#7180) whose read folded into Work's (#7600).
  // One more each for the sidebar's Inbox count, which reads the reader's stored start addresses
  // for an out-of-date saved prompt (#6986): one small query on that table alone.
  // All issues' read (#7181): the board, the stuck claims and what GitHub grants, with no sidebar (the shell's own read has it). Measured 7.
  "/roadmap/issues.json": 7,
  // One more (#7018) for the start queue's rows on the issue, drawn in its Agents section with Cancel.
  "/issues/1": 45,
  // Work's read (#7420), with no sidebar: the running starts and the line, the reader's cards, the open pull requests with
  // their fix views and presses, today's merges and the titles of what rows wait on.
  // Measured 15. Since #7600 it also reads what was the Inbox's (home.ts `waitingOn` for agents, gaps, by-hand issues and
  // stuck claims, what an answer to each question does now, and the cards answered today): measured 28, where the
  // Inbox's own read was 29. One more for the steps started on an epic's go (#7017, goes.ts `goStarts`), read beside the others.
  // One more since everything stuck lives in Needs you (#7646): the stuck list (stalls.ts `stuckNow`, its claims the ones
  // `waitingOn` already read this request) and the claims paused on usage (`outOfUsageNow`), read beside the others. Measured 29 → 30.
  // One more for the builds stopped at their limit that Move to another account offers (#7732, queue.ts `stoppedAtLimit`),
  // read beside the others; the paused running ones come from the running starts already read. Measured 30 → 31.
  "/work.json": 31,
  // Agents is a React read (#7402), with no sidebar and no accounts' usage rows. Measured 7 on a first load: the session, the
  // sessions seen, and `withWork`'s set-based reads (issues, pull requests, plans, starts, stall settings).
  "/agents.json": 7,
  // One more for the accounts not picking up starts (#7087): `readAccounts`, one query, read beside the others.
  // One more for Health's domains and Uptime (#7071, uptime.ts `uptimeView`): one query, day counts and the newest checks together.
  // One more for the provider keys connected on Health (#7072, connections.ts `status`): one query on that table, read beside the others.
  // One more for the "Speed data" line (#7111, speed.ts `speedReads`).
  // Health split into tabs (#7183): the server page that was "/health" (35 with the sidebar) became Overview's read, which
  // draws no sidebar. Measured, a JSON read's first load: Overview reads the session, the round trip, the sessions, the
  // backups, the accounts, the uptime, the keys, the speed reads and the copied incidents (some kept from the pages
  // above); Uptime the session and its one query; Agents the session, the accounts, the line and `accountFacts`' one query.
  // Two more for Overview's account lines (#7467 step 3): `accountFacts`' meter read and its models read, the same reads
  // as Agents, kept under "meters" so a second load reads neither.
  // One more for the "Database egress" line (#7776, db-egress.ts `egressDays`), read beside the others.
  "/health.json": 11,
  "/health/uptime.json": 2,
  // Two more (#7467 step 3): `accountFacts`' models read (#7129) and the running starts, for each row's paused count.
  // Four more with pacing (#7467): the room each row says (pacing.ts `readPacing`: the fresh readings with the setting,
  // the running starts with when each was taken, and the 7 days of history its figures are learned from, two reads kept
  // for 10 minutes). The tab's answer is kept per person until something changes.
  "/health/agents.json": 10,
  // Speed, Errors and Deploys became React reads too (#7184), with no sidebar. Measured, a first load: the console's own
  // Speed reads the session alone (its numbers are in memory); the app's reads the session, the collector's last reads
  // (for why a source has none) and its two queries, the routes and the windows. Errors reads the session and Sentry's
  // errors with their count. Deploys reads the session alone: GitHub's answer is kept in memory. The API's source reads
  // one more, beside those two: its own record (#7512), in one query; and one more again, its load beside speed (#7513),
  // in one query too.
  "/health/speed.json?source=console": 1,
  "/health/speed.json?source=api&env=staging": 6,
  "/health/errors.json": 3,
  "/health/deploys.json": 1,
};

describe("the meter", () => {
  it("names a path by what it is, never which one", () => {
    expect(pathPattern("/issues/6947")).toBe("/issues/:n");
    expect(pathPattern("/settings/gateway/calls/" + "a".repeat(43))).toBe(
      "/settings/gateway/calls/:id",
    );
    expect(pathPattern("/")).toBe("/");
  });

  it("counts the database calls made for one request, and none made outside one", async () => {
    const db = meteredDb(await testDatabase());
    open.push(db);
    await db.query("select 1");
    const meter = await metered(async (meter) => {
      await db.query("select 1");
      await Promise.all([
        db.query("select 2"),
        db.transaction((tx) => tx.query("select 3")),
      ]);
      return meter;
    });
    expect(meter.queries).toBe(3);
    expect(serverTiming(meter)).toMatch(
      /^total;dur=[\d.]+, db;dur=[\d.]+;desc="3 queries, [23] waves", pool;dur=0;desc="added up over its queries", gh;dur=0;desc="0 calls", other;dur=[\d.]+$/,
    );
  });

  it("counts queries in flight together once, waits in a row as waves, and what is left as other (#7074)", async () => {
    let now = 0;
    const meter = await metered(async (meter) => meter, { clock: () => now });
    // Two queries together, 0 to 30 and 10 to 40: one wave, 40 ms of wall time, not 60.
    begin(meter, "db");
    now = 10;
    begin(meter, "db");
    now = 30;
    end(meter, "db");
    now = 40;
    end(meter, "db");
    // A gap of 10, then a query from 50 to 70 with a GitHub wait from 60 to 90 over it.
    now = 50;
    begin(meter, "db");
    now = 60;
    begin(meter, "gh");
    now = 70;
    end(meter, "db");
    now = 90;
    end(meter, "gh");
    // A third query back to back with nothing else, 90 to 100, then 20 of rendering.
    begin(meter, "db");
    now = 100;
    end(meter, "db");
    now = 120;
    expect(meter.queries).toBe(4);
    expect(meter.waves).toBe(3);
    // Busy 0-40 and 50-100: 90 of 120, so 30 left (the gap at 40-50 and the 20 at the end).
    expect(walls(meter)).toEqual({ total: 120, db: 70, gh: 30, other: 30 });
    expect(meter.ghCalls).toBe(1);
    expect(serverTiming(meter)).toBe('total;dur=120, db;dur=70;desc="4 queries, 3 waves", pool;dur=0;desc="added up over its queries", gh;dur=30;desc="1 calls", other;dur=30');
    expect(logFields(meter)).toEqual({ db_wall_ms: 70, queries: 4, waves: 3, pool_ms: 0, gh_ms: 30, gh_calls: 1, other_ms: 30 });
    // A query still in flight counts up to the moment asked.
    begin(meter, "db");
    now = 130;
    expect(walls(meter)).toEqual({ total: 130, db: 80, gh: 30, other: 30 });
  });

  it("adds a query's wait for a pool connection to its request, and keeps every wait for Speed's stats (#7665)", async () => {
    const meter = await metered(async (meter) => {
      poolWaited(40);
      poolWaited(60);
      return meter;
    });
    expect(meter.poolMs).toBe(100);
    expect(serverTiming(meter)).toContain('pool;dur=100;desc="added up over its queries"');
    // A background job's wait has no request, and is kept for the stats all the same.
    poolWaited(500);
    const read = poolWaitsRead();
    expect(read?.p95Ms).toBeGreaterThanOrEqual(500);
    expect(read?.count).toBeGreaterThanOrEqual(3);
  });

  it("shares a read made twice in a request that only reads, and never in one that writes", async () => {
    let reads = 0;
    const read = () => once("board", async () => ++reads);
    await metered(async () => expect([await read(), await read()]).toEqual([1, 1]), { reading: true });
    await metered(async () => expect([await read(), await read()]).toEqual([2, 3]));
    expect(await read()).toBe(4);
  });

  it("keeps the slowest pages with their median, worst and queries, and the database round trip", () => {
    let loop: { p99Ms: number; maxMs: number } | null = null;
    let clock = 0;
    const timings = createTimings({ most: 4, loop: () => loop, pool: () => null, clock: () => clock });
    expect(timings.read()).toEqual({
      slowest: [],
      roundTrip: null,
      loop: null,
      series: [],
      pool: null,
    });
    loop = { p99Ms: 1.5, maxMs: 30 };
    timings.record({ path: "/hub", ms: 10, queries: 4 });
    clock = 60_000;
    timings.record({ path: "/issues/:n", ms: 50, queries: 9 });
    clock = 290_000;
    timings.record({ path: "/issues/:n", ms: 30, queries: 9 });
    // A new five-minute window.
    clock = 300_000;
    timings.record({ path: "/issues/:n", ms: 90, queries: 11 });
    clock = 610_000;
    timings.record({ path: "/hub", ms: 20, queries: 4 }); // the first /hub is pushed out
    timings.roundTrip(3);
    timings.roundTrip(5);
    timings.roundTrip(40);
    expect(timings.read()).toEqual({
      slowest: [
        { path: "/issues/:n", loads: 3, medianMs: 50, worstMs: 90, queries: 9 },
        { path: "/hub", loads: 1, medianMs: 20, worstMs: 20, queries: 4 },
      ],
      roundTrip: 5,
      loop: { p99Ms: 1.5, maxMs: 30 },
      // The median load per window, oldest first: the pushed-out /hub is in none.
      series: [
        { at: 0, medianMs: 40 },
        { at: 300_000, medianMs: 90 },
        { at: 600_000, medianMs: 20 },
      ],
      pool: null,
    });
  });

  it("shows a held event loop in the window it was held in, less the watch's own tick (#7074)", async () => {
    const watch = watchEventLoop({ windowMs: 300, resolution: 10 });
    try {
      expect(watch.read()).toBeNull();
      await new Promise((resolve) => setTimeout(resolve, 100));
      const until = performance.now() + 120;
      while (performance.now() < until) {
        // Holds the loop, as a background job would.
      }
      await new Promise((resolve) => setTimeout(resolve, 260));
      const held = watch.read();
      expect(held?.maxMs).toBeGreaterThan(80);
      expect(held?.maxMs).toBeLessThan(1_000);
      // A free loop's next window reads near nothing: the 10 ms tick itself is taken off.
      await new Promise((resolve) => setTimeout(resolve, 320));
      expect(watch.read()?.p99Ms).toBeLessThan(15);
    } finally {
      watch.stop();
    }
  });

  it("reads a session without a write, and moves last_seen_at at most once a minute (#7074)", async () => {
    const db = await testDatabase();
    open.push(db);
    const { id } = await createSession(db, { githubId: 1, login: "octo" }, NOON);
    const writes: Array<() => Promise<unknown>> = [];
    const touch = (write: () => Promise<unknown>) => void writes.push(write);
    const seen = async () => (await db.query<{ last_seen_at: Date }>("select last_seen_at from console.sessions")).rows[0]?.last_seen_at;
    const at = (seconds: number) => new Date(NOON.getTime() + seconds * 1000);
    expect(await findSession(db, id, at(30), touch)).toMatchObject({ login: "octo" });
    expect(await findSession(db, id, at(60), touch)).toMatchObject({ login: "octo" });
    expect(writes).toHaveLength(0);
    expect(await findSession(db, id, at(61), touch)).toMatchObject({ login: "octo" });
    expect(writes).toHaveLength(1);
    await writes[0]?.();
    expect(new Date((await seen()) as Date).getTime()).toBe(at(61).getTime());
    expect(await findSession(db, id, at(90), touch)).not.toBeNull();
    expect(writes).toHaveLength(1);
    // An ended session is refused as before, and writes nothing.
    expect(await findSession(db, id, at(13 * 3600), touch)).toBeNull();
    expect(writes).toHaveLength(1);
  });
});

describe("every answer carries its timing", () => {
  it("on a page, a piece of JSON, the agent door and a refusal, as numbers and fixed names only", async () => {
    const { browser, running } = await console_();
    const answers = [
      await browser.get("/settings"),
      await browser.get("/find.json?q=Issue"),
      await browser.get("/agent/mcp"),
      await browser.get("/nowhere"),
      await fetch(running.origin + "/hub"),
    ];
    for (const response of answers) {
      const { header, total, queries } = timingOf(response);
      expect(header).toMatch(
        /^total;dur=[\d.]+, db;dur=[\d.]+;desc="\d+ queries, \d+ waves", pool;dur=[\d.]+;desc="added up over its queries", gh;dur=[\d.]+;desc="\d+ calls", other;dur=[\d.]+$/,
      );
      expect(total).toBeGreaterThanOrEqual(0);
      expect(queries).toBeGreaterThanOrEqual(0);
      expect(holdsSecret(header)).toBe(false);
    }
  });

  it("on the request's log line, with no cookie, token or query string", async () => {
    const { browser, running } = await console_();
    await browser.get("/roadmap/issues.json?q=sk-" + "a".repeat(30));
    const line = running.logs
      .map((one) => JSON.parse(one) as Record<string, unknown>)
      .find((one) => one.event === "request" && one.path === "/roadmap/issues.json");
    expect(line).toMatchObject({
      method: "GET",
      status: 200,
      queries: expect.any(Number),
      db_wall_ms: expect.any(Number),
      waves: expect.any(Number),
      gh_ms: expect.any(Number),
      other_ms: expect.any(Number),
    });
    expect(holdsSecret(JSON.stringify(line))).toBe(false);
  });

  it("says a page fetched again by an open tab is a refetch, not a click", async () => {
    const { browser, running } = await console_();
    await fetch(running.origin + "/settings", {
      headers: {
        Cookie: [...browser.cookies]
          .map(([name, value]) => `${name}=${value}`)
          .join("; "),
        "X-Console-Live": "1",
      },
    });
    const line = running.logs
      .map((one) => JSON.parse(one) as Record<string, unknown>)
      .find((one) => one.event === "request" && one.path === "/settings");
    expect(line?.live).toBe(true);
  });
});

describe("queries per page", () => {
  it("stay at or under what #6947 left each page, sidebar included", async () => {
    const { browser, db } = await console_();
    const rows: string[] = [];
    // The sidebar alone, read the way the server reads it.
    const starts = createStarts({
      db,
      fire: () => Promise.reject(new Error("no")),
      key: () => null,
      now: () => NOON,
    });
    const cards = createCards({ db, queue: createQueue({ db, starts, now: () => NOON }), now: () => NOON });
    const sidebarQueries = async (account: typeof OWNER) =>
      (
        await metered(async (meter) => {
          await readSidebar(
            { db: meteredDb(db), cards },
            personFor({ allowlist: [OWNER, STRANGER] } as never, {
              githubId: account.id,
              login: account.login,
            }),
            NOON,
          );
          return meter;
        })
      ).queries;
    const sidebar = await sidebarQueries(OWNER);
    const counts: Record<string, number> = {};
    for (const path of PAGES) {
      // The first load warms what is kept a while (the comments, GitHub's grant); the second is a click. A JSON read's
      // second load is its kept answer (server.ts `keptJson`), so its first is the one counted.
      const first = await browser.get(path);
      // All issues' read is never kept (roadmap-http.ts), so, like a page, its second load is the click; it was measured after
      // the Inbox's read warmed GitHub's grant until #7600 deleted that read.
      const response = path.endsWith(".json") && path !== "/roadmap/issues.json" ? first : await browser.get(path);
      expect(response.status).toBe(200);
      const { queries } = timingOf(response);
      const bytes = (await response.arrayBuffer()).byteLength;
      counts[path] = queries;
      rows.push(
        `| ${path} | ${queries} | ${queries - sidebar} | ${(bytes / 1024).toFixed(1)} KB |`,
      );
    }
    // `QUERY_TABLE=<file> vitest run src/timing.spec.ts` writes the table a pull request quotes. Read by hand, never by a build.
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    const table = process.env["QUERY_TABLE"];
    if (table)
      writeFileSync(
        table,
        [
          `sidebar alone: owner ${sidebar}, anyone else ${await sidebarQueries(STRANGER)}`,
          "| page | queries | less the sidebar read alone | HTML |",
          "| --- | --- | --- | --- |",
          ...rows,
        ].join("\n") + "\n",
      );
    for (const path of PAGES)
      expect(counts[path], path).toBeLessThanOrEqual(QUERIES_MOST[path]);
  });
});

/**
 * The most database calls a second load may make with nothing announced between (#7177): what is kept (fact-cache.ts)
 * answers the rest. Every page still reads the session and the connected accounts' names for their marks (marks.ts).
 * Health's Overview is a JSON read since #7183 (server.ts `keptJson`): a second load with nothing announced is its kept
 * answer, so it reads the session alone. Its fresh round trip and session count are read when the answer is made again.
 */
const WARM_MOST = { "/work.json": 1, "/roadmap.json": 1, "/issues/1": 4, "/health.json": 1 } as const;

describe("what #7177 changed", () => {
  it("answers a second load from what is kept, and reads again once something it shows is announced", async () => {
    const live = createLive();
    const { browser, running } = await console_(OWNER, undefined, { keptMs: 60_000, savedState: true, live });
    // A first load: the saved state's refresh at boot runs behind it, and its rows are read only once it has landed.
    await browser.get("/work");
    const counts: Record<string, { cold: number; warm: number }> = {};
    for (const path of Object.keys(WARM_MOST) as (keyof typeof WARM_MOST)[]) {
      // The first load warms what is kept beyond these reads (the comments, GitHub's grant); a change then makes the next one cold.
      await browser.get(path);
      announce(live, ["issues"]);
      const cold = timingOf(await browser.get(path)).queries;
      const warm = timingOf(await browser.get(path)).queries;
      counts[path] = { cold, warm };
      expect(warm, path).toBeLessThanOrEqual(WARM_MOST[path]);
      expect(warm, path).toBeLessThan(cold);
    }
    // `QUERY_TABLE=<file>` writes the counts a pull request quotes, as above. Read by hand, never by a build.
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    const table = process.env["QUERY_TABLE"];
    if (table) writeFileSync(`${table}.warm`, JSON.stringify(counts, null, 2) + "\n");
    expect(running.logs.filter((line) => line.includes("saved_state_failed"))).toEqual([]);
  });

  it("drops an item page's kept reads when a change names it, and keeps them for one that names another", async () => {
    const live = createLive();
    const { browser } = await console_(OWNER, undefined, { keptMs: 60_000, live });
    const queries = async () => timingOf(await browser.get("/issues/1")).queries;
    await queries();
    const warm = await queries();
    // Health is an area neither the page nor its sidebar drops on: only the issue it names counts.
    announce(live, ["health"], 2);
    expect(await queries()).toBe(warm);
    announce(live, ["health"], 1);
    expect(await queries()).toBeGreaterThan(warm);
  });

  it("writes the saved state when a change is announced, so the Roadmap's Stuck tile follows a pull request going green", async () => {
    const live = createLive();
    const { browser, db, running } = await console_(OWNER, undefined, { savedState: true, live });
    // A red pull request of the team's, with nobody on it: stuck.
    await storeItems(db, [issue(40, { title: "Red", body: "Fixes #2", pull_request: {}, user: { login: OWNER.login } })], NOON);
    await db.query(
      "insert into console.github_pulls (number, head_sha, head_ref, base_ref, additions, deletions, changed_files, mergeable, mergeable_state, auto_merge, checks_total, checks_passed, checks_failed, checks_running, failed_checks, review, in_queue, item_updated_at, read_at) " +
        "values (40, $1, 'claude/red', 'main', 1, 1, 1, true, 'unstable', false, 30, 29, 1, 0, '[\"lint\"]'::jsonb, 'none', false, $2, $2)",
      ["a".repeat(40), NOON],
    );
    const stuck = async () => ((await (await browser.get("/roadmap.json")).json()) as RoadmapData).tiles.stuck.value;
    announce(live, ["pulls"]);
    await expect.poll(stuck).toBe(1);
    await db.query("update console.github_pulls set checks_failed = 0, checks_passed = 30, failed_checks = '[]'::jsonb, mergeable_state = 'clean' where number = 40");
    announce(live, ["pulls"]);
    // Through the server's own wiring (onAnnounce): without it the saved rows would go on saying stuck.
    await expect.poll(stuck).toBe(0);
    expect(running.logs.filter((line) => line.includes("saved_state_failed"))).toEqual([]);
  });
});

describe("what #6947 changed", () => {
  it("keeps a person's sidebar between pages, and reads it again once something it shows is announced", async () => {
    const live = createLive();
    const { browser } = await console_(OWNER, undefined, {
      keptMs: 60_000,
      live,
    });
    // The sidebar's own read (/shell.json), which every page's sidebar is, React's and the server's alike, kept by one rule.
    const queries = async () => timingOf(await browser.get("/shell.json")).queries;
    // The first load warms what is kept a while besides; a change then drops the sidebar for the load measured.
    await queries();
    announce(live, ["agents"]);
    const first = await queries();
    const kept = await queries();
    expect(kept).toBeLessThan(first);
    // A change to anything the sidebar shows drops it, so the page that fetches itself again shows it.
    announce(live, ["agents"]);
    expect(await queries()).toBe(first);
    // A change it does not show keeps it: the playbook's, and the call log's, which is announced as often as once a second (#7403).
    announce(live, ["playbook"]);
    expect(await queries()).toBe(kept);
    announce(live, ["calls"]);
    expect(await queries()).toBe(kept);
  });

  it("answers an issue's page without waiting on a GitHub that does not answer, and says its comments are loading", async () => {
    let answer: (() => void) | undefined;
    const live = createLive();
    const { browser } = await console_(
      OWNER,
      <T>() =>
        new Promise<{
          status: number;
          body: T;
          remaining: number;
          resetAt: null;
        }>(
          (resolve) =>
            (answer = () =>
              resolve({
                status: 200,
                body: [
                  {
                    user: { login: "octo" },
                    body: "First!",
                    created_at: "2026-12-04T12:00:00Z",
                  },
                ] as T,
                remaining: 4000,
                resetAt: null,
              })),
        ),
      { live },
    );
    const published: unknown[] = [];
    const listener = { publish: live.publish.bind(live) };
    live.publish = (topic, change) => {
      published.push(change);
      listener.publish(topic, change);
    };
    const started = performance.now();
    const response = await browser.get("/issues/1");
    expect(performance.now() - started).toBeLessThan(1_500);
    const html = await response.text();
    expect(html).toContain("Loading comments.");
    expect(timingOf(response).gh).toBeLessThan(1_000);
    // When GitHub answers, the page is told to fetch itself again, and then shows them.
    answer?.();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(published).toContainEqual({ areas: ["talk"], issue: 1, facts: ["issue:1"] });
    expect(await (await browser.get("/issues/1")).text()).toContain("First!");
  });

  it("answers Health without waiting on GitHub for longer than the Hub does, and shows where the time went", async () => {
    const { browser, running } = await console_(OWNER, undefined, {
      github: { health: () => new Promise(() => {}) } as unknown as Github,
      // Speed's read is worked out again on each look, so the second shows the loads after the first.
      keptMs: 0,
    });
    const started = performance.now();
    // Overview's read (#7183) waits on GitHub no longer than the Hub did.
    const response = await browser.get("/health.json");
    expect(response.status).toBe(200);
    expect(performance.now() - started).toBeLessThan(2_500);
    const speed = (await (await browser.get("/health/speed.json?source=console")).json()) as SpeedData;
    expect(speed.stats.map((stat) => stat.label)).toContain("Database round trip");
    // The pages a signed-in person loaded are in its bars, their JSON reads too (#7184); a stranger's are not.
    await fetch(running.origin + "/strangers-words");
    const again = (await (await browser.get("/health/speed.json?source=console")).json()) as SpeedData;
    expect(again.routes.bars.map((bar) => bar.label)).toEqual(expect.arrayContaining(["/health.json", "/health/speed.json"]));
    expect(again.routes.bars.find((bar) => bar.label === "/health.json")?.said).toMatch(/^[\d.,]+ ms$/);
    expect(again.routes.bars.map((bar) => bar.label)).not.toContain("/strangers-words");
  });

  it("carries the event loop's delay above Speed's bars, sampled round trip or not", async () => {
    const db = await testDatabase();
    open.push(db);
    running = await start({ db, now: () => NOON, timings: createTimings({ loop: () => ({ p99Ms: 2.5, maxMs: 40 }) }) });
    const browser = running.browser();
    await browser.signIn(OWNER);
    const speed = (await (await browser.get("/health/speed.json?source=console")).json()) as SpeedData;
    expect(speed.stats).toContainEqual({ label: "Event loop delay", value: "2.5 ms at worst for 99%" });
  });

  it("counts the database waits a page makes, and leaves the once-a-minute session write out of the page", async () => {
    const db = await testDatabase();
    open.push(db);
    let clock = NOON;
    running = await start({ db, now: () => clock });
    const browser = running.browser();
    await browser.signIn(OWNER);
    const seen = async () => new Date((await db.query<{ last_seen_at: Date }>("select last_seen_at from console.sessions")).rows[0]?.last_seen_at as Date).getTime();
    clock = new Date(NOON.getTime() + 30_000);
    const within = timingOf(await browser.get("/settings"));
    expect(await seen()).toBe(NOON.getTime());
    expect(within.queries).toBeGreaterThan(0);
    expect(Number(/(\d+) waves/.exec(within.header)?.[1])).toBeGreaterThan(0);
    clock = new Date(NOON.getTime() + 61_000);
    const after = timingOf(await browser.get("/settings"));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(await seen()).toBe(clock.getTime());
    // The write went out on its own: the page counted the same queries as a next one that makes no write.
    clock = new Date(NOON.getTime() + 62_000);
    const steady = timingOf(await browser.get("/settings"));
    expect(await seen()).toBe(NOON.getTime() + 61_000);
    expect(after.queries).toBe(steady.queries);
  });
});
