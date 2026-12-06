import { writeFileSync } from "node:fs";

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
import { createStarts } from "./starts.js";
import { readSidebar } from "./http/sidebar.js";
import { announce } from "./changes.js";
import { createLive, type Live } from "./live.js";
import { holdsSecret } from "./secret-shapes.js";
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
  metered,
  once,
  meteredDb,
  pathPattern,
  serverTiming,
} from "./timing.js";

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
  more: { sidebarKeptMs?: number; live?: Live; github?: Github } = {},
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
    ...(more.sidebarKeptMs ? { sidebarKeptMs: more.sidebarKeptMs } : {}),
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
    queries: Number(/"(\d+) queries"/.exec(header)?.[1] ?? NaN),
  };
}

const PAGES = [
  "/hub/dev",
  "/inbox",
  "/issues",
  "/issues/1",
  "/pulls",
  "/agents",
  "/health",
] as const;

/**
 * The most database calls each page may make for the owner, sidebar included, as #6947 left them.
 * A page that grows past its number fails here: look at what it reads before raising it.
 */
const QUERIES_MOST: Record<(typeof PAGES)[number], number> = {
  // The Hub's channel (#6948), measured when it replaced the old landing. One more (#7024 part 2) for whether the
  // reader's next message would follow Claude's answer (hub.ts `followsAnswer`): one query on their newest message there.
  "/hub/dev": 29,
  "/inbox": 31,
  // One more each (the Hub's too) for the sidebar's Inbox count, which reads the reader's stored start addresses
  // for an out-of-date saved prompt (#6986): one small query on that table alone.
  // And one more each for the sidebar's Hub row, which turns while the reader's own @Claude waits on its answer
  // (#7024, hub.ts `waitingAnswer`): one query that reads the last minutes' answer starts and joins each to its message by its key.
  "/issues": 32,
  "/issues/1": 44,
  "/pulls": 26,
  "/agents": 33,
  // One more for Health's chips and Uptime card (#7071, uptime.ts `uptimeView`): one query, day counts and the newest checks together.
  "/health": 32,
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
      /^total;dur=[\d.]+, db;dur=[\d.]+;desc="3 queries", gh;dur=0$/,
    );
  });

  it("shares a read made twice in a request that only reads, and never in one that writes", async () => {
    let reads = 0;
    const read = () => once("board", async () => ++reads);
    await metered(async () => expect([await read(), await read()]).toEqual([1, 1]), { reading: true });
    await metered(async () => expect([await read(), await read()]).toEqual([2, 3]));
    expect(await read()).toBe(4);
  });

  it("keeps the slowest pages with their median, worst and queries, and the database round trip", () => {
    const timings = createTimings({ most: 4 });
    expect(timings.read()).toEqual({
      slowest: [],
      requests: 0,
      liveShare: null,
      roundTrip: null,
    });
    timings.record({ path: "/hub", ms: 10, queries: 4, live: false });
    timings.record({ path: "/issues/:n", ms: 50, queries: 9, live: true });
    timings.record({ path: "/issues/:n", ms: 30, queries: 9, live: false });
    timings.record({ path: "/issues/:n", ms: 90, queries: 11, live: true });
    timings.record({ path: "/hub", ms: 20, queries: 4, live: false }); // the first /hub is pushed out
    timings.roundTrip(3);
    timings.roundTrip(5);
    timings.roundTrip(40);
    expect(timings.read()).toEqual({
      slowest: [
        { path: "/issues/:n", loads: 3, medianMs: 50, worstMs: 90, queries: 9 },
        { path: "/hub", loads: 1, medianMs: 20, worstMs: 20, queries: 4 },
      ],
      requests: 4,
      liveShare: 0.5,
      roundTrip: { median: 5, latest: 40, samples: 3 },
    });
  });
});

describe("every answer carries its timing", () => {
  it("on a page, a piece of JSON, the agent door and a refusal, as numbers and fixed names only", async () => {
    const { browser, running } = await console_();
    const answers = [
      await browser.get("/issues"),
      await browser.get("/find.json?q=Issue"),
      await browser.get("/agent/mcp"),
      await browser.get("/nowhere"),
      await fetch(running.origin + "/hub"),
    ];
    for (const response of answers) {
      const { header, total, queries } = timingOf(response);
      expect(header).toMatch(
        /^total;dur=[\d.]+, db;dur=[\d.]+;desc="\d+ queries", gh;dur=[\d.]+$/,
      );
      expect(total).toBeGreaterThanOrEqual(0);
      expect(queries).toBeGreaterThanOrEqual(0);
      expect(holdsSecret(header)).toBe(false);
    }
  });

  it("on the request's log line, with no cookie, token or query string", async () => {
    const { browser, running } = await console_();
    await browser.get("/issues?q=sk-" + "a".repeat(30));
    const line = running.logs
      .map((one) => JSON.parse(one) as Record<string, unknown>)
      .find((one) => one.event === "request" && one.path === "/issues");
    expect(line).toMatchObject({
      method: "GET",
      status: 200,
      queries: expect.any(Number),
      db_ms: expect.any(Number),
      gh_ms: expect.any(Number),
    });
    expect(holdsSecret(JSON.stringify(line))).toBe(false);
  });

  it("says a page fetched again by an open tab is a refetch, not a click", async () => {
    const { browser, running } = await console_();
    await fetch(running.origin + "/issues", {
      headers: {
        Cookie: [...browser.cookies]
          .map(([name, value]) => `${name}=${value}`)
          .join("; "),
        "X-Console-Live": "1",
      },
    });
    const line = running.logs
      .map((one) => JSON.parse(one) as Record<string, unknown>)
      .find((one) => one.event === "request" && one.path === "/issues");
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
    const cards = createCards({ db, starts, now: () => NOON });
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
      // The first load warms what is kept a while (the comments, GitHub's grant); the second is a click.
      await browser.get(path);
      const response = await browser.get(path);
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

describe("what #6947 changed", () => {
  it("keeps a person's sidebar between pages, and reads it again once something it shows is announced", async () => {
    const live = createLive();
    const { browser } = await console_(OWNER, undefined, {
      sidebarKeptMs: 60_000,
      live,
    });
    const queries = async () => timingOf(await browser.get("/agents")).queries;
    // The first load warms what is kept a while besides; a change then drops the sidebar for the load measured.
    await queries();
    announce(live, ["agents"]);
    const first = await queries();
    const kept = await queries();
    expect(kept).toBeLessThan(first);
    // A change to anything the sidebar shows drops it, so the page that fetches itself again shows it.
    announce(live, ["agents"]);
    expect(await queries()).toBe(first);
    // A change it does not show keeps it.
    announce(live, ["playbook"]);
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
    expect(published).toContainEqual({ areas: ["talk"], issue: 1 });
    expect(await (await browser.get("/issues/1")).text()).toContain("First!");
  });

  it("answers Health without waiting on GitHub for longer than the Hub does, and shows where the time went", async () => {
    const { browser, running } = await console_(OWNER, undefined, {
      github: { health: () => new Promise(() => {}) } as unknown as Github,
    });
    const started = performance.now();
    const response = await browser.get("/health");
    expect(response.status).toBe(200);
    expect(performance.now() - started).toBeLessThan(2_500);
    const html = await response.text();
    expect(html).toContain("Database round trip");
    // The pages a signed-in person loaded are in its table; a stranger's are not.
    await fetch(running.origin + "/strangers-words");
    const again = await (await browser.get("/health")).text();
    expect(again).toMatch(/\/health<\/span><span class="mu sm va num">[\d.]+ ms median/);
    expect(again).not.toContain("strangers-words");
    expect(html).toMatch(/Speed/);
  });
});
