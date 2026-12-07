import { afterEach, describe, expect, it } from "vitest";

import type { QueueData } from "../web/routes.js";
import { storeItems } from "./github-copy.js";
import { newOnce } from "./once.js";
import { setAtATime } from "./settings.js";
import { PROMPT_VERSION, sealKey, type Fire } from "./starts.js";
import { issue } from "./testing/fake-github.js";
import { OWNER, start, STRANGER, testDatabase, WEB, type Running } from "./testing/harness.js";

/**
 * The Queue page's side of the server (#7179): the shell page at `/queue`,
 * its read, the owner's move, Remove, and where "Start plan" lands.
 */

const NOON = new Date("2026-12-07T17:00:00Z");
const URL_A = "https://api.anthropic.com/v1/claude_code/routines/trig_01ABCDEFGHJKLMNOPQRSTUVW/fire";
const TOKEN = "sk-ant-oat01-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const KEY = sealKey("a secret only the machine holds");

let running: Running | undefined;
afterEach(async () => {
  await running?.stop();
  running = undefined;
});

/** A console with issues 1 to 5, one account that can be started, and one slot, so the second start waits. */
async function desk() {
  const db = await testDatabase();
  await storeItems(db, [1, 2, 3, 4, 5].map((number) => issue(number)), NOON);
  await db.query("update console.github_sync set last_read_at = $1", [NOON]);
  const { rows } = await db.query<{ id: string | number }>(
    "insert into console.agent_connections (github_id, github_login, label, client_id, client_name, last_used_at) values ($1, $2, 'Account A', 'frapp-console', 'Claude', $3) returning id",
    [OWNER.id, OWNER.login, NOON],
  );
  const connection = Number(rows[0]?.id);
  let made = 0;
  const fire: Fire = () => {
    made += 1;
    return Promise.resolve({ ok: true, sessionId: `session_0${made}`, sessionUrl: `https://claude.ai/code/session_0${made}` });
  };
  running = await start({ db, now: () => NOON, allowlist: [OWNER, STRANGER], fire, startKey: () => KEY });
  await setAtATime(db, { githubId: OWNER.id, login: OWNER.login, owner: true }, 1, NOON);
  const signedIn = async (account: typeof OWNER) => {
    const browser = (running as Running).browser();
    await browser.signIn(account);
    const csrf = await browser.csrf();
    const origin = (running as Running).origin;
    return {
      get: (path: string) => browser.get(path),
      queue: async () => (await (await browser.get("/queue.json")).json()) as QueueData,
      /** A server page's form. */
      form: (path: string, fields: Record<string, string> = {}) => browser.post(path, { csrf, once: newOnce(), ...fields }),
      /** A React page's write (web/api.ts `postForm`). */
      write: async (path: string, fields: Record<string, string> = {}) => {
        const response = await browser.post(path, { csrf, once: newOnce(), ...fields }, { Origin: origin, Accept: "application/json" });
        return { status: response.status, body: (await response.json()) as unknown };
      },
    };
  };
  const owner = await signedIn(OWNER);
  // The account's address, stored through its own page, with its task proven to run the current prompt.
  await owner.form("/settings/accounts/address", { label: "Account A", url: URL_A, token: TOKEN });
  await db.query("update console.agent_start_addresses set prompt_seen_at = $2, prompt_version = $3 where label = $1", ["Account A", NOON, PROMPT_VERSION]);
  const plan = async (number: number) => {
    const response = await owner.form(`/issues/${number}/start`, { kind: "plan", account: "" });
    return { status: response.status, location: response.headers.get("location") };
  };
  return { db, owner, signedIn, plan, connection };
}

const rowIn = (location: string | null) => Number(/^\/queue\?row=(\d+)$/.exec(location ?? "")?.[1]);

describe("the Queue page's address", () => {
  it("answers the shell page, and nothing to someone signed out", async () => {
    const { owner } = await desk();
    const page = await owner.get("/queue?row=4");
    expect(page.status).toBe(200);
    expect(await page.text()).toContain(`<script type="module" src="${WEB.script.path}">`);
    const stranger = await fetch(`${(running as Running).origin}/queue.json`, { redirect: "manual" });
    expect(stranger.status).toBe(401);
  });
});

describe("a plan started from an issue's page or the Roadmap", () => {
  it("lands on its row of the Queue, running or waiting, and a refusal is still said where it was pressed", async () => {
    const { owner, plan } = await desk();
    const first = await plan(1);
    expect([first.status, first.location]).toEqual([303, expect.stringMatching(/^\/queue\?row=\d+$/)]);
    const second = await plan(2);
    expect(second.location).toMatch(/^\/queue\?row=\d+$/);
    const fromRoadmap = await owner.form("/issues/3/start", { kind: "plan", account: "", back: "/roadmap" });
    expect(fromRoadmap.headers.get("location")).toMatch(/^\/queue\?row=\d+$/);

    const queue = await owner.queue();
    expect(queue.running.map((tile) => [tile.row, tile.issue])).toEqual([[rowIn(first.location), 1]]);
    expect(queue.line.map((row) => [row.id, row.issue])).toEqual([
      [rowIn(second.location), 2],
      [rowIn(fromRoadmap.headers.get("location")), 3],
    ]);

    // A second press on the same issue is refused on the page it was pressed on.
    const again = await owner.form("/issues/2/start", { kind: "plan", account: "" });
    expect(again.status).toBe(409);
    expect(await again.text()).toContain("A plan on #2 is already waiting in line.");
    const onRoadmap = await owner.form("/issues/2/start", { kind: "plan", account: "", back: "/roadmap" });
    expect(onRoadmap.status).toBe(409);
    expect(await onRoadmap.text()).toContain("Roadmap");
  });
});

describe("the Queue's read", () => {
  it("answers the slots, the running starts and the line, with every word a tile or a row says", async () => {
    const { db, owner, plan, connection } = await desk();
    const first = await plan(1);
    const second = await plan(2);
    expect(await owner.queue()).toEqual({
      atATime: 1,
      owner: true,
      running: [
        { start: expect.any(Number), row: rowIn(first.location), kind: "Plan", issue: 1, title: "Issue 1", issueHref: "/issues/1", account: "Account A", words: "Starting", symbol: "run", agentHref: null },
      ],
      line: [
        {
          id: rowIn(second.location),
          kind: "Plan",
          issue: 2,
          title: "Issue 2",
          account: "Console chooses",
          by: OWNER.login,
          words: "Waiting for a free slot, number 1 in line.",
          symbol: "wt",
          mayMove: true,
          mayRemove: true,
          href: "/issues/2",
        },
      ],
    });

    // Its session reaches the console: the tile says what the Agents page says of it, and opens its page.
    await db.query(
      "insert into console.agent_sessions (id, connection_id, client_name, started_at, last_seen_at, working_on, session_link, state, checked_in_at) values ('qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq', $1, 'claude', $2, $2, 1, 'https://claude.ai/code/session_01', 'working', $2)",
      [connection, NOON],
    );
    await db.query("insert into console.agent_calls (at, session_id, method, tool, outcome) values ($1, 'qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq', 'tools/call', 'check_in', 'ok')", [NOON]);
    const [tile] = (await owner.queue()).running;
    expect(tile).toMatchObject({ issue: 1, agentHref: "/agents/qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq", symbol: "run" });
    expect(tile?.words).not.toBe("Starting");
    expect((await owner.get("/agents/qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq")).status).toBe(200);
  });

  it("links a build waiting for its yes to its card, and gives anyone but the owner no move and only their own Remove", async () => {
    const { db, owner, signedIn, plan } = await desk();
    await plan(1);
    const mine = rowIn((await plan(2)).location);
    const { rows } = await db.query<{ id: string | number }>("insert into console.agent_plans (issue, body, by_github_id, by_login, by_label, by_session) values (3, 'The plan.', $1, $2, 'Account A', 'planner') returning id", [OWNER.id, OWNER.login]);
    const planId = Number(rows[0]?.id);
    await db.query("insert into console.agent_queue (kind, issue, plan_id, by_github_id, by_login, position, state, reason) values ('build', 3, $1, $2, $3, 50, 'needs_yes', 'Needs your yes.')", [planId, OWNER.id, OWNER.login]);
    await db.query("insert into console.agent_queue (kind, issue, by_github_id, by_login, by_connection_id, by_label, position, state, after_issue) values ('plan', 4, $1, $2, 1, 'Their Claude', 60, 'waiting', 5)", [STRANGER.id, STRANGER.login]);

    const line = (await owner.queue()).line;
    expect(line.map((row) => [row.issue, row.kind, row.words, row.href, row.by])).toEqual([
      [2, "Plan", "Waiting for a free slot, number 1 in line.", "/issues/2", OWNER.login],
      [3, "Build", "Needs your yes", "/inbox", OWNER.login],
      [4, "Plan", "Waiting for a free slot, number 2 in line. · After #5", "/issues/4", `${STRANGER.login} (Their Claude)`],
    ]);

    // Once the plan has an open card, the row goes to that card.
    const { rows: carded } = await db.query<{ id: string | number }>(
      "insert into console.agent_cards (issue, by_github_id, by_login, by_label, plan_id, question, options, reason) values (3, $1, $2, 'Account A', $3, 'Build it?', $4::jsonb, '') returning id",
      [OWNER.id, OWNER.login, planId, JSON.stringify([{ label: "Build it", effect: "Starts the build.", recommended: true, builds: true }, { label: "Hold", effect: "Starts nothing.", recommended: false, builds: false }])],
    );
    expect((await owner.queue()).line.find((row) => row.issue === 3)?.href).toBe(`/inbox#card-${Number(carded[0]?.id)}`);
    // A row the runner is starting this second is neither moved nor removed, by anyone.
    await db.query("update console.agent_queue set state = 'starting', changed_at = $1 where id = $2", [NOON, mine]);
    expect((await owner.queue()).line.find((row) => row.id === mine)).toMatchObject({ words: "Starting now", symbol: "run", mayMove: false, mayRemove: false });
    await db.query("update console.agent_queue set state = 'waiting' where id = $1", [mine]);

    const other = await signedIn(STRANGER);
    const seen = await other.queue();
    expect(seen.owner).toBe(false);
    expect(seen.line.map((row) => [row.issue, row.mayMove, row.mayRemove])).toEqual([
      [2, false, false],
      [3, false, false],
      [4, false, true],
    ]);
    expect(await other.write(`/queue/${mine}/move`, { to: "end" })).toEqual({ status: 403, body: { problem: "Only the owner reorders the line." } });
    expect(await other.write(`/queue/${mine}/cancel`)).toEqual({ status: 409, body: { problem: "That start is no longer waiting in line." } });
    expect((await owner.queue()).line.map((row) => row.issue)).toEqual([2, 3, 4]);
  });
});

describe("the owner's move", () => {
  it("puts a row at the top, at the end, or right above another, and refuses a place that is none or a row that left", async () => {
    const { owner, plan } = await desk();
    const started = rowIn((await plan(1)).location);
    const rows = new Map<number, number>();
    for (const number of [2, 3, 4]) rows.set(number, rowIn((await plan(number)).location));
    const row = (number: number) => rows.get(number) ?? 0;
    const order = async () => (await owner.queue()).line.map((one) => one.issue);

    expect(await owner.write(`/queue/${row(4)}/move`, { to: "top" })).toEqual({ status: 200, body: { ok: true } });
    expect(await order()).toEqual([4, 2, 3]);
    expect((await owner.write(`/queue/${row(4)}/move`, { to: "before", before: String(row(3)) })).status).toBe(200);
    expect(await order()).toEqual([2, 4, 3]);
    expect((await owner.write(`/queue/${row(2)}/move`, { to: "end" })).status).toBe(200);
    expect(await order()).toEqual([4, 3, 2]);

    expect(await owner.write(`/queue/${row(2)}/move`, { to: "somewhere" })).toEqual({ status: 400, body: { problem: "That is not a place in the line." } });
    expect((await owner.write(`/queue/${row(2)}/move`, { to: "before" })).status).toBe(400);
    expect(await owner.write(`/queue/${started}/move`, { to: "end" })).toEqual({ status: 409, body: { problem: "That start is no longer waiting in line where it was." } });
    expect(await order()).toEqual([4, 3, 2]);
  });
});

describe("Remove", () => {
  it("answers the Queue page as JSON, and an issue's page as a form that comes back to it", async () => {
    const { owner, plan } = await desk();
    await plan(1);
    const second = rowIn((await plan(2)).location);
    const third = rowIn((await plan(3)).location);
    const fourth = rowIn((await plan(4)).location);

    expect(await owner.write(`/queue/${second}/cancel`)).toEqual({ status: 200, body: { ok: true } });
    expect(await owner.write(`/queue/${second}/cancel`)).toEqual({ status: 409, body: { problem: "That start is no longer waiting in line." } });
    const fromIssue = await owner.form(`/queue/${third}/cancel`, { back: "/issues/3" });
    expect([fromIssue.status, fromIssue.headers.get("location")]).toEqual([303, "/issues/3?done=queue_cancelled"]);
    // With nowhere named, it comes back to the Queue.
    const bare = await owner.form(`/queue/${fourth}/cancel`);
    expect(bare.headers.get("location")).toBe("/queue?done=queue_cancelled");
    expect((await owner.queue()).line).toEqual([]);
  });
});
