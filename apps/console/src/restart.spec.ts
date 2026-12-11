import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer, request as httpRequest, Agent } from "node:http";
import type { AddressInfo } from "node:net";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { afterEach, describe, expect, it } from "vitest";

import { MCP_PATH } from "./agent-door.js";
import type { Db } from "./db.js";
import { afterAnswer, drainable } from "./drain.js";
import { createGithubCopy, storeItems } from "./github-copy.js";
import { BOOT_WAIT_MS, createGithubLink, type GithubState } from "./github-link.js";
import { fakeGithub, issue } from "./testing/fake-github.js";
import type { Granted } from "./github-app.js";
import { OWNER, start, testDatabase, type Running } from "./testing/harness.js";
import { KEPT_MS, PENDING_GIVEN_UP_MS, sweepKeys } from "./tool-keys.js";
import { TOOLS } from "./tools.js";

/**
 * What a deploy's restart does to the calls agents make (#6886): a stopping
 * process answers what it already took, a starting one tells a write to
 * come back rather than refusing it as read-only, and a write sent again
 * with the same key is made once. Caddy's part, holding requests while
 * nothing listens, is proved against real Caddy by the console-machine CI
 * job (scripts/ci/console-machine-check.sh).
 */

const NOON = new Date("2026-12-04T17:00:00Z");
const KEY_SHAPE_WORDS = '"key" must be 8 to 100 letters, digits or punctuation, with no spaces.';
const NR = "The console is not ready to write yet: it has just started, or GitHub has not answered. Nothing was changed: send this again in 5 seconds (with the same key, if you gave one).";

const open: Db[] = [];
const clients: Client[] = [];
let running: Running | undefined;
let clock = NOON;
afterEach(async () => {
  await Promise.all(clients.splice(0).map((client) => client.close().catch(() => {})));
  await running?.stop();
  running = undefined;
  clock = NOON;
  await Promise.all(open.splice(0).map((db) => db.close()));
});

describe("a stopping process", () => {
  it("lets an @Claude's start that a request left running finish before the database is closed (#6948)", async () => {
    const server = createServer((_request, response) => response.end("ok"));
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const stopping = drainable(server);
    let letGo: () => void = () => {};
    let started = false;
    let finished = false;
    void afterAnswer(async () => {
      started = true;
      await new Promise<void>((resolve) => (letGo = resolve));
      finished = true;
    });
    const closedAfter: boolean[] = [];
    const exited = new Promise<void>((resolve) =>
      stopping.drain({
        after: async () => {
          closedAfter.push(finished);
        },
        exit: () => resolve(),
        limitMs: 5_000,
      }),
    );
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(started).toBe(true);
    expect(closedAfter).toEqual([]);
    letGo();
    await exited;
    expect(closedAfter).toEqual([true]);
  });

  it("answers every request it already took, takes no new connection, and exits once they are answered", async () => {
    let exited: number | null = null;
    let closedDatabase = false;
    let streamsEnded = false;
    // A page's live stream: its headers are sent at once and it ends only when the process ends it.
    let stream: { end(): void } | null = null;
    const server = createServer((request, response) => {
      if (request.url === "/live") {
        response.writeHead(200, { "content-type": "text/event-stream" });
        response.write(": open\n\n");
        stream = response;
        return;
      }
      setTimeout(() => response.end("answered"), 300);
    });
    const stopping = drainable(server);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;
    // Keep-alive, the way Caddy talks to the console.
    const agent = new Agent({ keepAlive: true, maxSockets: 25 });
    const ask = () =>
      new Promise<{ status: number; body: string }>((resolve, reject) => {
        const sent = httpRequest({ host: "127.0.0.1", port, path: "/", agent }, (response) => {
          let body = "";
          response.on("data", (chunk: Buffer) => (body += chunk.toString()));
          response.on("end", () => resolve({ status: response.statusCode ?? 0, body }));
        });
        sent.on("error", reject);
        sent.end();
      });
    // Warm the pool, so some sockets sit idle when the stop comes.
    await Promise.all(Array.from({ length: 5 }, ask));
    const streamEnded = new Promise<void>((resolve) => {
      httpRequest({ host: "127.0.0.1", port, path: "/live", agent }, (response) => {
        response.resume();
        response.on("end", resolve);
      }).end();
    });
    await expect.poll(() => stream !== null).toBe(true);
    const inFlight = Array.from({ length: 20 }, ask);
    await new Promise((resolve) => setTimeout(resolve, 50));
    const began = Date.now();
    stopping.drain({
      before: () => {
        streamsEnded = true;
        // Ended a moment after the stop began, the way a stream still flushing would be.
        setTimeout(() => stream?.end(), 100);
      },
      after: async () => {
        closedDatabase = true;
      },
      exit: (code) => (exited ??= code),
      limitMs: 5_000,
    });
    expect(streamsEnded).toBe(true);
    // A connection made after the stop is refused, which is what Caddy retries on.
    await expect(
      new Promise((resolve, reject) => {
        const late = httpRequest({ host: "127.0.0.1", port, path: "/", agent: false }, resolve);
        late.on("error", reject);
        late.end();
      }),
    ).rejects.toMatchObject({ code: "ECONNREFUSED" });
    await streamEnded;
    const answers = await Promise.all(inFlight);
    expect(answers).toEqual(Array(20).fill({ status: 200, body: "answered" }));
    await expect.poll(() => exited, { timeout: 3_000 }).toBe(0);
    expect(closedDatabase).toBe(true);
    // It went when the last answer did, not at the cut-off nor after keep-alive's five seconds: the
    // stream's connection, kept alive once it ended, was closed with it.
    expect(Date.now() - began).toBeLessThan(2_000);
    agent.destroy();
  });
});

describe("connecting to GitHub at boot", () => {
  it("happens before the server listens, waited on for at most BOOT_WAIT_MS", () => {
    // main.ts runs a whole process and has no test of its own; this holds its order in place.
    const main = readFileSync(new URL("./main.ts", import.meta.url), "utf8");
    const wait = main.indexOf("await link.connectWithin(BOOT_WAIT_MS);");
    expect(wait).toBeGreaterThan(0);
    expect(main.indexOf("server.listen(")).toBeGreaterThan(wait);
    expect(main.indexOf("const stopping = drainable(server);")).toBeGreaterThan(0);
    expect(BOOT_WAIT_MS).toBeLessThan(30_000);
  });

  it("is connecting until the values are loaded, then connected; a slow load is waited on only so long, and two tries are one", async () => {
    let release: () => void = () => {};
    let loads = 0;
    const link = createGithubLink({
      load: () => {
        loads += 1;
        return new Promise<string>((resolve) => (release = () => resolve("values")));
      },
      make: (found) => ({ made: found }),
      log: () => {},
    });
    expect(link.state()).toBe("connecting");
    const began = Date.now();
    await link.connectWithin(50);
    expect(Date.now() - began).toBeLessThan(1_000);
    // Still loading: a write in this window is told to come back, not refused as read-only.
    expect([link.state(), link.current()]).toEqual(["connecting", null]);
    const second = link.connect();
    expect(loads).toBe(1);
    release();
    await second;
    expect([link.state(), link.current()]).toEqual(["connected", { made: "values" }]);
    await link.connect();
    expect(loads).toBe(1);
  });

  it("is not_configured with nothing stored, and blocked with values it cannot use", async () => {
    const none = createGithubLink({ load: () => Promise.resolve(null), make: () => ({}), log: () => {} });
    await none.connectWithin(1_000);
    expect(none.state()).toBe("not_configured");
    const lines: string[] = [];
    const bad = createGithubLink({
      load: () => Promise.resolve("values"),
      make: () => {
        throw new Error("GITHUB_APP_PRIVATE_KEY is not a key Node can read.");
      },
      log: (line) => lines.push(line),
    });
    await bad.connectWithin(1_000);
    expect([bad.state(), bad.blocked()]).toEqual(["blocked", "GITHUB_APP_PRIVATE_KEY is not a key Node can read."]);
    expect(lines.join("\n")).toContain("github_copy_blocked");
  });
});

// ── Through the agent door ───────────────────────────────────────────────────

/** A console with issues 1 and 2, whose GitHub link is wherever `link.state` says. */
async function console_(granted: Granted | null = { issues: "write", pull_requests: "read" }) {
  const db = await testDatabase();
  open.push(db);
  const items = [issue(1), issue(2)];
  await storeItems(db, items, NOON);
  await db.query("update console.github_sync set last_read_at = $1", [NOON]);
  const github = fakeGithub(items, granted);
  const copy = createGithubCopy({ db, app: github.app, now: () => NOON, log: () => {} });
  const link: { state: GithubState } = { state: "connected" };
  running = await start({
    db,
    now: () => clock,
    copy: () => (link.state === "connected" ? { webhookSecret: "secret", copy, app: github.app } : null),
    githubState: () => link.state,
  });
  return { db, github, link, running };
}

/** A connection let in, with a token of its own, and one session of it. */
async function agent(db: Db) {
  const token = randomBytes(32).toString("base64url");
  const { rows } = await db.query<{ id: number }>(
    "insert into console.agent_connections (github_id, github_login, label, client_id, client_name, created_at) values ($1, $2, 'Account A', 'frapp-console', 'Claude', $3) returning id",
    [OWNER.id, OWNER.login, NOON],
  );
  await db.query("insert into console.agent_tokens (token_hash, family, connection_id, kind, created_at, expires_at) values ($1, $1, $2, 'access', $3, $4)", [
    createHash("sha256").update(token).digest(),
    rows[0]?.id,
    NOON,
    new Date(NOON.getTime() + 30 * 86_400_000),
  ]);
  const client = new Client({ name: "claude-test", version: "1.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL((running as Running).origin + MCP_PATH), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
  clients.push(client);
  return client;
}

type Said = { content: { type: string; text: string }[]; isError?: boolean };
const call = async (client: Client, name: string, args: Record<string, unknown> = {}) => {
  const said = (await client.callTool({ name, arguments: args })) as Said;
  return { text: said.content[0]?.text ?? "", isError: said.isError === true };
};
const reasons = async (db: Db) => (await db.query<{ tool: string; outcome: string; reason: string | null }>("select tool, outcome, reason from console.agent_calls where method = 'tools/call' order by id")).rows;
const comments = (github: ReturnType<typeof fakeGithub>, number: number) => github.sent.filter((one) => one.method === "POST" && one.path === `/issues/${number}/comments`);

describe("a write while the console is starting", () => {
  it("is told to send it again in a few seconds, never that the console is read-only, and goes through once GitHub is connected", async () => {
    const { db, github, link } = await console_();
    link.state = "connecting";
    const client = await agent(db);
    const plan = { issue: 1, plan: "Change the one line.", key: "plan-6886-aaaa" };
    const first = await call(client, "post_plan", plan);
    expect(first).toEqual({ isError: true, text: "The console is not ready to write yet: it has just started, or GitHub has not answered. Nothing was changed: send this again in 5 seconds (with the same key, if you gave one)." });
    expect((await call(client, "whoami")).text).toContain('"why_not":"The console is starting and is not connected to GitHub yet"');
    expect(comments(github, 1)).toEqual([]);
    // Health says so too.
    expect(await (await fetch(`${(running as Running).origin}/healthz`)).json()).toMatchObject({ ok: true, github: "connecting" });

    link.state = "connected";
    const again = await call(client, "post_plan", plan);
    expect(again.isError).toBe(false);
    expect(comments(github, 1)).toHaveLength(1);
    expect(await reasons(db)).toEqual([
      { tool: "post_plan", outcome: "refused", reason: "not_ready" },
      { tool: "whoami", outcome: "ok", reason: null },
      { tool: "post_plan", outcome: "ok", reason: null },
    ]);
  });

  it("tells start_agent to come back too, and a write GitHub has not yet said it may make", async () => {
    const { db, link } = await console_(null);
    const client = await agent(db);
    // GitHub has not answered what the App may do: a wait, not read-only.
    expect(await call(client, "add_comment", { number: 1, text: "Hello", key: "comment-gggg" })).toEqual({ isError: true, text: NR });
    link.state = "connecting";
    expect(await call(client, "start_agent", { issue: 1, kind: "plan" })).toEqual({ isError: true, text: NR });
    // A tool that takes no key is told the same, with nothing about a key it cannot send.
    expect((await call(client, "set_priority", { number: 1, priority: "P2" })).text).toBe(NR);
    expect((await reasons(db)).map((row) => row.reason)).toEqual(["not_ready", "not_ready", "not_ready"]);
    // A refusal before any write frees the key.
    expect((await db.query("select key from console.tool_keys")).rows).toEqual([]);
  });

  it("is still refused as read-only when the App is really not there", async () => {
    const { db, link } = await console_();
    link.state = "not_configured";
    const client = await agent(db);
    expect(await call(client, "add_comment", { number: 1, text: "Hello" })).toEqual({ isError: true, text: "The console is not connected to GitHub. Nothing was changed." });
    expect((await reasons(db)).map((row) => row.reason)).toEqual(["read_only"]);
  });
});

describe("a write sent again with the same key", () => {
  it("is offered on every writing tool, and on no tool that only reads", () => {
    const keyed = TOOLS.filter((tool) => "key" in tool.inputSchema.properties).map((tool) => tool.name);
    expect(keyed.sort()).toEqual(["add_comment", "ask", "create_issue", "fix_conflicts", "investigate", "move_start", "post_note", "post_plan", "queue_add", "report", "send_message", "start_agent"]);
    for (const tool of TOOLS.filter((one) => keyed.includes(one.name))) {
      expect(tool.writes).toBe(true);
      expect(tool.description).toContain("send it again with the same key");
    }
  });

  it("leaves one plan, and the second answer is the first", async () => {
    const { db, github } = await console_();
    const client = await agent(db);
    const plan = { issue: 1, plan: "Change the one line.", key: "plan-6886-bbbb" };
    const first = await call(client, "post_plan", plan);
    const second = await call(client, "post_plan", plan);
    expect(first.isError).toBe(false);
    expect(second).toEqual(first);
    expect(comments(github, 1)).toHaveLength(1);
    expect((await db.query("select id from console.agent_plans")).rows).toHaveLength(1);
    // A new key is a new change.
    expect((await call(client, "post_plan", { ...plan, issue: 2, key: "plan-6886-cccc" })).isError).toBe(false);
    expect((await db.query("select id from console.agent_plans")).rows).toHaveLength(2);
  });

  it("writes once when the same key comes again while the first call is still running", async () => {
    const { db, github } = await console_();
    const client = await agent(db);
    const args = { title: "A slow one", description: "GitHub is slow today.", key: "issue-dddd" };
    let release: () => void = () => {};
    github.state.hold = new Promise<void>((resolve) => (release = resolve));
    const first = call(client, "create_issue", args);
    await expect.poll(() => github.sent.filter((one) => one.path === "/issues").length).toBe(1);
    expect(await call(client, "create_issue", args)).toEqual({ isError: true, text: "The first call with this key is still running. Ask again in a few seconds, with the same key." });
    release();
    const made = await first;
    expect(made.isError).toBe(false);
    expect(await call(client, "create_issue", args)).toEqual(made);
    expect(github.sent.filter((one) => one.path === "/issues")).toHaveLength(1);
    expect((await reasons(db)).map((row) => row.reason)).toEqual(["key_busy", null, null]);
  });

  it("is refused when the key was used with other arguments, or is too short", async () => {
    const { db, github } = await console_();
    const client = await agent(db);
    expect((await call(client, "post_note", { issue: 1, kind: "finding", text: "One.", key: "note-eeee" })).isError).toBe(false);
    expect(await call(client, "post_note", { issue: 1, kind: "finding", text: "Two.", key: "note-eeee" })).toEqual({
      isError: true,
      text: "That key was already used for a different post_note call. Make up a new key for a new change.",
    });
    expect(await call(client, "add_comment", { number: 1, text: "Hi", key: "short" })).toEqual({ isError: true, text: KEY_SHAPE_WORDS });
    // Four emoji are eight UTF-16 units but four characters: refused as not valid, not a database error.
    expect(await call(client, "add_comment", { number: 1, text: "Hi", key: "\u{1F600}\u{1F600}\u{1F600}\u{1F600}" })).toEqual({ isError: true, text: KEY_SHAPE_WORDS });
    expect((await db.query("select id from console.agent_notes")).rows).toHaveLength(1);
    expect(comments(github, 1)).toEqual([]);
  });

  it("really writes when sent again after a call refused before it wrote anything", async () => {
    const { db, github, link } = await console_();
    const client = await agent(db);
    const args = { title: "A new one", description: "Found while testing.", key: "issue-ffff" };
    link.state = "not_configured";
    expect((await call(client, "create_issue", args)).isError).toBe(true);
    link.state = "connected";
    const made = await call(client, "create_issue", args);
    expect(made.isError).toBe(false);
    expect(github.sent.filter((one) => one.path === "/issues")).toHaveLength(1);
    expect(JSON.parse(made.text)).toMatchObject({ number: 3 });
  });

  it("is never run again after a call that failed partway: the agent is told to look first", async () => {
    const { db, github } = await console_();
    const client = await agent(db);
    const args = { number: 1, text: "Found it.", key: "comment-hhhh" };
    // GitHub failing can come after it stored the comment (a timeout), so the outcome is unknown.
    github.state.refuse = 502;
    expect((await call(client, "add_comment", args)).isError).toBe(true);
    github.state.refuse = null;
    const again = await call(client, "add_comment", args);
    expect(again.isError).toBe(true);
    expect(again.text).toContain("may or may not have made the change");
    expect(comments(github, 1)).toEqual([]);
    expect((await reasons(db)).map((row) => row.reason)).toEqual(["github_502", "key_unknown"]);
    // A new key is a new change.
    expect((await call(client, "add_comment", { ...args, key: "comment-iiii" })).isError).toBe(false);
  });

  it("says a key whose first call never finished is unknown, never runs it again, and forgets keys after a day", async () => {
    const { db, github } = await console_();
    const client = await agent(db);
    const { rows } = await db.query<{ id: number }>("select id from console.agent_connections");
    // A process that stopped mid-call left its row pending.
    await db.query("insert into console.tool_keys (connection_id, tool, key, args_hash, state, created_at) values ($1, 'add_comment', 'stuck-key-1', $2, 'pending', $3)", [
      rows[0]?.id,
      createHash("sha256").update(JSON.stringify({ number: 1, text: "Once." })).digest("hex"),
      new Date(NOON.getTime() - PENDING_GIVEN_UP_MS - 1),
    ]);
    const said = await call(client, "add_comment", { number: 1, text: "Once.", key: "stuck-key-1" });
    expect([said.isError, said.text.includes("may or may not have made the change")]).toEqual([true, true]);
    expect(comments(github, 1)).toEqual([]);
    expect((await db.query("select state from console.tool_keys")).rows).toEqual([{ state: "unknown" }]);
    // A key from the last day is kept; an older one is not.
    expect((await call(client, "add_comment", { number: 2, text: "Fresh.", key: "fresh-key-1" })).isError).toBe(false);
    await db.query("update console.tool_keys set created_at = $1 where key = 'fresh-key-1'", [new Date(NOON.getTime() - KEPT_MS + 60_000)]);
    await db.query("update console.tool_keys set created_at = $1 where key = 'stuck-key-1'", [new Date(NOON.getTime() - KEPT_MS - 60_000)]);
    await sweepKeys(db, NOON);
    expect((await db.query("select key from console.tool_keys")).rows).toEqual([{ key: "fresh-key-1" }]);
  });
});
