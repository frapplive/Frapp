import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { METER_CONNECT_PATH } from "./http/meter-connect-http.js";
import { AGENTS_READ, USAGE_HISTORY_PATH, type AgentsData, type UsageHistory } from "../web/routes.js";
import { OWNER, start, STRANGER, type Running } from "./testing/harness.js";
import { cliFromEnv, CliProblem, configDir, createCli, parseMeter, RENEW_AHEAD_MS, USAGE_BETA, USAGE_URL } from "./claude-cli.js";

// A stand-in for the official CLI, as it behaves without a terminal (tried on 2.1.339): `auth login` prints its link and
// reads the code from standard input; `auth status --json` says who is signed in. A good code stores a sign-in.
const FAKE = `#!${process.execPath}
const fs = require("node:fs");
const path = require("node:path");
const dir = process.env.CLAUDE_CONFIG_DIR;
const file = path.join(dir, ".credentials.json");
const [a, b] = process.argv.slice(2);
if (a === "auth" && b === "login") {
  process.stdout.write("Opening browser to sign in…\\nIf the browser didn't open, visit:\\nhttps://claude.ai/oauth/authorize?code=true&state=abc\\nPaste code here if prompted > ");
  let input = "";
  process.stdin.on("data", (chunk) => (input += chunk));
  process.stdin.on("end", () => {
    if (input.trim() !== "good-code") { process.stdout.write("Invalid code"); process.exit(1); }
    fs.writeFileSync(file, JSON.stringify({ claudeAiOauth: { accessToken: "secret-token", refreshToken: "r", expiresAt: Date.now() + 8 * 3600000, scopes: ["user:inference", "user:profile"] } }));
    process.stdout.write("Login successful.");
  });
} else if (a === "auth" && b === "status") {
  // Whether the real one renews the token here is what step 0 checks on the machine; this one leaves it as it is.
  const signedIn = fs.existsSync(file);
  process.stderr.write("(node:1) Warning: something on standard error\\n");
  process.stdout.write(JSON.stringify(signedIn ? { loggedIn: true, email: "admin@example.com", subscriptionType: "max" } : { loggedIn: false }));
  if (!signedIn) process.exit(1);
} else if (a === "-p") {
  // A request to Anthropic renews the stored token, as the real CLI does: the send to a cloud session (refused, no such
  // session) unless the directory says it does not, and the one-turn prompt only where the directory says it does.
  const bare = process.argv.includes("--cloud") || (process.argv.includes("--strict-mcp-config") && process.argv[process.argv.indexOf("--tools") + 1] === "" && process.argv.includes("haiku"));
  const sid = process.argv[process.argv.indexOf("--cloud") + 1];
  if (process.argv.includes("--cloud") && !/^session_01[1-9A-HJ-NP-Za-km-z]{22}$/.test(sid)) process.exit(3);
  if (!bare) process.exit(4);
  fs.appendFileSync(path.join(dir, "calls.log"), (process.argv.includes("--cloud") ? "cloud" : "prompt") + " " + process.cwd() + "\\n");
  const renews = process.argv.includes("--cloud") ? !fs.existsSync(path.join(dir, "cloud-does-not-renew")) : fs.existsSync(path.join(dir, "prompt-renews"));
  if (renews && fs.existsSync(file)) {
    const kept = JSON.parse(fs.readFileSync(file, "utf8"));
    kept.claudeAiOauth.accessToken = "renewed-token";
    kept.claudeAiOauth.expiresAt = Date.now() + 8 * 3600000;
    fs.writeFileSync(file, JSON.stringify(kept));
  }
  process.stdout.write(JSON.stringify({ ok: false, error: "Session not found" }));
  process.exit(1);
} else process.exit(2);
`;

const ACCOUNT = { githubId: 42, label: "Frapp Devs Admin" };

describe("the Claude CLI on the machine (#7467 step 0)", () => {
  let home: string;
  let cli: string;
  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), "claude-cli-"));
    cli = join(home, "claude");
    await writeFile(cli, FAKE, { mode: 0o755 });
  });
  afterEach(() => rm(home, { recursive: true, force: true }));

  const meterFetch = (seen: { auth?: string; beta?: string }[]) =>
    (async (url: string, init: RequestInit) => {
      const headers = init.headers as Record<string, string>;
      seen.push({ auth: headers.Authorization, beta: headers["anthropic-beta"] });
      expect(url).toBe(USAGE_URL);
      return new Response(JSON.stringify({ limits: [{ kind: "session", percent: 40, resets_at: "2026-12-08T22:50:00Z", is_active: true }, { kind: "weekly_all", percent: 24, resets_at: "2026-12-11T22:59:00Z" }, { kind: "weekly_scoped", percent: 39, scope: { model: "fable" } }] }), { status: 200 });
    }) as unknown as typeof fetch;

  it("signs an account in with the pasted code, keeps it in the account's own directory, then reads its meter", async () => {
    const seen: { auth?: string; beta?: string }[] = [];
    const claude = createCli({ cli, home }, meterFetch(seen));
    const link = await claude.begin(ACCOUNT);
    expect(link).toBe("https://claude.ai/oauth/authorize?code=true&state=abc");
    await claude.finish(ACCOUNT, "  good-code \n");
    expect(await claude.meter(ACCOUNT)).toEqual([
      { kind: "session", percent: 40, resetsAt: "2026-12-08T22:50:00Z", model: null },
      { kind: "weekly_all", percent: 24, resetsAt: "2026-12-11T22:59:00Z", model: null },
      { kind: "weekly_scoped", percent: 39, resetsAt: null, model: "fable" },
    ]);
    expect(seen).toEqual([{ auth: "Bearer secret-token", beta: USAGE_BETA }]);
    // Each account keeps its sign-in in its own directory, and forgetting it leaves nothing to read.
    expect(JSON.parse(await readFile(join(configDir({ home }, ACCOUNT), ".credentials.json"), "utf8")).claudeAiOauth.accessToken).toBe("secret-token");
    await claude.forget(ACCOUNT);
    expect(await claude.meter(ACCOUNT)).toBeNull();
  });

  it("says a refused code, and a code with no sign-in waiting, without storing anything", async () => {
    const claude = createCli({ cli, home }, meterFetch([]));
    await expect(claude.finish(ACCOUNT, "good-code")).rejects.toThrow("No sign-in is waiting");
    await claude.begin(ACCOUNT);
    await expect(claude.finish(ACCOUNT, "bad-code")).rejects.toBeInstanceOf(CliProblem);
    // The refused sign-in is over: a second Finish finds none waiting, and writes to no ended pipe.
    await expect(claude.finish(ACCOUNT, "good-code")).rejects.toThrow("No sign-in is waiting");
    expect(await claude.meter(ACCOUNT)).toBeNull();
  });

  it("says the meter's refusal as its status, and that the CLI is missing where the machine has none", async () => {
    const claude = createCli({ cli, home }, (async () => new Response("no", { status: 403 })) as unknown as typeof fetch);
    await claude.begin(ACCOUNT);
    await claude.finish(ACCOUNT, "good-code");
    await expect(claude.meter(ACCOUNT)).rejects.toThrow("The usage meter answered HTTP 403.");
    const none = cliFromEnv({});
    expect(none.installed()).toBe(false);
    await expect(none.begin(ACCOUNT)).rejects.toThrow("not installed");
    expect(cliFromEnv({ CONSOLE_CLAUDE_CLI: cli, STATE_DIRECTORY: home }).installed()).toBe(true);
  });

  it("reads the meter alone for the meter reader: none with no sign-in, the limits once signed in, and a refusal as a CliProblem", async () => {
    const seen: { auth?: string; beta?: string }[] = [];
    const claude = createCli({ cli, home }, meterFetch(seen));
    expect(await claude.meter(ACCOUNT)).toBeNull();
    await claude.begin(ACCOUNT);
    await claude.finish(ACCOUNT, "good-code");
    expect((await claude.meter(ACCOUNT))?.map((one) => one.kind)).toEqual(["session", "weekly_all", "weekly_scoped"]);
    expect(seen).toEqual([{ auth: "Bearer secret-token", beta: USAGE_BETA }]);
    const refused = createCli({ cli, home }, (async () => new Response("no", { status: 401 })) as unknown as typeof fetch);
    await expect(refused.meter(ACCOUNT)).rejects.toThrow("The usage meter answered HTTP 401.");
    // A fetch error that quotes the request never carries the token into the problem.
    const broken = createCli({ cli, home }, (async () => {
      throw new TypeError("fetch failed: Authorization: Bearer secret-token");
    }) as unknown as typeof fetch);
    const failed = await broken.meter(ACCOUNT).then(() => null, (error: unknown) => error);
    expect(failed).toBeInstanceOf(CliProblem);
    expect(String((failed as Error).message)).not.toContain("secret-token");
  });

  it("renews a sign-in at its expiry: the cloud send each round, the prompt only once expired, and that not again soon after a failure", async () => {
    const seen: { auth?: string; beta?: string }[] = [];
    const claude = createCli({ cli, home }, meterFetch(seen));
    await claude.begin(ACCOUNT);
    await claude.finish(ACCOUNT, "good-code");
    const dir = configDir({ home }, ACCOUNT);
    const file = join(dir, ".credentials.json");
    const expireIn = async (ms: number) => {
      const kept = JSON.parse(await readFile(file, "utf8"));
      kept.claudeAiOauth.expiresAt = Date.now() + ms;
      kept.claudeAiOauth.accessToken = "old-token";
      await writeFile(file, JSON.stringify(kept));
    };
    const calls = async () => (await readFile(join(dir, "calls.log"), "utf8").catch(() => "")).trim().split("\n").filter(Boolean);
    const renewed: string[] = [];
    const read = () => claude.meter(ACCOUNT, (how) => renewed.push(how));

    // Far from its expiry: read as it is, nothing run.
    await expireIn(2 * 3_600_000);
    await read();
    expect(renewed).toEqual([]);
    expect(await calls()).toEqual([]);
    expect(seen.at(-1)?.auth).toBe("Bearer old-token");

    // Inside RENEW_AHEAD_MS: the cloud send renews it, in the account's own directory, and the meter reads the new token.
    await expireIn(RENEW_AHEAD_MS - 60_000);
    await read();
    expect(renewed).toEqual(["cloud"]);
    expect(seen.at(-1)?.auth).toBe("Bearer renewed-token");
    expect(await calls()).toEqual([`cloud ${dir}`]);

    // Not yet expired and the cloud send did not renew: nothing said, and no prompt spends usage yet.
    await writeFile(join(dir, "cloud-does-not-renew"), "");
    await expireIn(RENEW_AHEAD_MS - 60_000);
    await read();
    expect(renewed).toEqual(["cloud"]);
    expect((await calls()).slice(1)).toEqual([`cloud ${dir}`]);

    // Expired: the one-turn prompt renews it.
    await writeFile(join(dir, "prompt-renews"), "");
    await expireIn(-60_000);
    await read();
    expect(renewed).toEqual(["cloud", "prompt"]);
    expect((await calls()).slice(2)).toEqual([`cloud ${dir}`, `prompt ${dir}`]);

    // Neither renews: said once; the next round sends to the cloud again but runs no prompt within RENEW_RETRY_MS.
    await rm(join(dir, "prompt-renews"));
    await expireIn(-60_000);
    await read();
    await read();
    expect(renewed).toEqual(["cloud", "prompt", "none"]);
    expect((await calls()).slice(4)).toEqual([`cloud ${dir}`, `prompt ${dir}`, `cloud ${dir}`]);
    expect(seen.at(-1)?.auth).toBe("Bearer old-token");
  });

  it("keeps account directories apart and to safe names", () => {
    expect(configDir({ home: "/var/lib/console/claude" }, ACCOUNT)).toMatch(/^\/var\/lib\/console\/claude\/42-frapp-devs-admin-[0-9a-f]{8}$/);
    expect(configDir({ home: "/h" }, { githubId: 7, label: "../../etc" })).toMatch(/^\/h\/7-etc-[0-9a-f]{8}$/);
    // Two labels that read the same once made safe still get two directories.
    expect(configDir({ home: "/h" }, { githubId: 7, label: "Max 1" })).not.toBe(configDir({ home: "/h" }, { githubId: 7, label: "max.1" }));
  });

  it("never passes on a stored sign-in it cannot read, which would quote the token", async () => {
    const claude = createCli({ cli, home }, meterFetch([]));
    await mkdir(configDir({ home }, ACCOUNT), { recursive: true });
    await writeFile(join(configDir({ home }, ACCOUNT), ".credentials.json"), '{"claudeAiOauth":{"accessToken":"secret-tok');
    const failed = await claude.meter(ACCOUNT).then(() => null, (error: unknown) => error);
    expect(failed).toBeInstanceOf(CliProblem);
    expect(String((failed as Error).message)).not.toContain("secret");
  });

  it("reads only what it needs from the meter", () => {
    expect(parseMeter({ limits: [{ kind: "session", percent: 8, resets_at: null }, { kind: "weekly_all", percent: 100, resets_at: "2026-12-11T22:59:00Z" }, { kind: "odd" }] })).toEqual([
      { kind: "session", percent: 8, resetsAt: null, model: null },
      { kind: "weekly_all", percent: 100, resetsAt: "2026-12-11T22:59:00Z", model: null },
    ]);
    expect(() => parseMeter({})).toThrow("no limits");
    // Every entry is kept, so Check shows what the meter said even when a window is missing (meter.ts judges that).
    expect(parseMeter({ limits: [{ kind: "weekly_all", percent: 93, resets_at: null }] })).toEqual([{ kind: "weekly_all", percent: 93, resetsAt: null, model: null }]);
  });
});

describe("Connect on Health › Agents (#7467 step 2)", () => {
  let home: string;
  let cli: string;
  let running: Running | null = null;
  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), "claude-connect-"));
    cli = join(home, "claude");
    await writeFile(cli, FAKE, { mode: 0o755 });
  });
  afterEach(async () => {
    await running?.stop();
    running = null;
    await rm(home, { recursive: true, force: true });
  });

  // The weekly reset is ahead of the real clock this test runs on: one already past is not drawn (it read 2026-12-11 until it was, #7769).
  const weekReset = new Date(Date.now() + 3 * 86_400_000).toISOString().replace(/\.\d{3}Z$/, "Z");
  const meterAnswer = (async () =>
    new Response(JSON.stringify({ limits: [{ kind: "session", percent: 8, resets_at: "2026-12-09T07:09:59Z" }, { kind: "weekly_all", percent: 93, resets_at: weekReset }] }), { status: 200 })) as unknown as typeof fetch;

  it("lets each person connect, read and disconnect their own account's meter, and no one else's", async () => {
    running = await start({ allowlist: [OWNER, STRANGER], cli: createCli({ cli, home }, meterAnswer) });
    const db = running.db;
    const connect = async (person: { id: number; login: string }, label: string) =>
      db.query("insert into console.agent_connections (github_id, github_login, label, client_id, created_at) values ($1, $2, $3, $4, now())", [person.id, person.login, label, `client-${label}`]);
    await connect(OWNER, "Admin");
    await connect(STRANGER, "Shawn");
    const owner = running.browser();
    await owner.signIn(OWNER);
    const other = running.browser();
    await other.signIn(STRANGER);
    const rows = async (who: typeof owner) => ((await (await who.get(AGENTS_READ.url)).json()) as AgentsData).accounts;
    const row = async (who: typeof owner, label: string) => (await rows(who)).find((one) => one.label === label);

    // Not connected: its own person is offered Connect, and the owner sees the other's row with nothing to press.
    // It has no start address yet, so Set up is the row's action and Show usage waits in ⋯.
    expect(await row(owner, "Admin")).toMatchObject({ action: { kind: "setup" }, menu: { connect: true, disconnect: false }, meter: { state: "none" } });
    expect(await row(owner, "Shawn")).toMatchObject({ action: null, menu: { disconnect: false, test: false } });

    // A press on someone else's account is refused and never reaches the CLI.
    const refused = await other.post(METER_CONNECT_PATH, { csrf: await other.csrf(), step: "begin", label: "Admin" });
    expect(refused.status).toBe(404);
    // Nor may the owner act on another person's account: its row shows, but its sign-in stays that person's.
    const notOwners = await owner.post(METER_CONNECT_PATH, { csrf: await owner.csrf(), step: "begin", label: "Shawn" });
    expect(notOwners.status).toBe(404);

    const begun = await owner.post(METER_CONNECT_PATH, { csrf: await owner.csrf(), step: "begin", label: "Admin" });
    expect(await begun.json()).toEqual({ link: "https://claude.ai/oauth/authorize?code=true&state=abc" });
    const finished = await owner.post(METER_CONNECT_PATH, { csrf: await owner.csrf(), step: "finish", label: "Admin", code: "good-code" });
    expect(await finished.json()).toEqual({ done: true, email: "admin@example.com" });
    // The meter was read at once: the row shows both windows and where new starts stop.
    expect(await row(owner, "Admin")).toMatchObject({
      menu: { reconnect: true, disconnect: true, history: true },
      meter: { state: "on", windows: [{ name: "5-hour", percent: 8, stop: 95 }, { name: "Week", percent: 93, resetsAt: weekReset, stop: 95 }] },
    });
    // Its usage history has the reading, for anyone who can read the tab; an account that is not connected has none.
    const history = (await (await other.get(`${USAGE_HISTORY_PATH}?label=Admin&person=${OWNER.login}`)).json()) as UsageHistory;
    expect(history).toMatchObject({ label: "Admin", points: [{ session: 8, weekly: 93 }], stops: { session: 95, weekly: 95 } });
    expect((await other.get(`${USAGE_HISTORY_PATH}?label=Nobody&person=${OWNER.login}`)).status).toBe(404);
    // Test now is its own person's, and the console says why it could not start one (no start address here).
    expect((await other.post(METER_CONNECT_PATH, { csrf: await other.csrf(), step: "test", label: "Admin" })).status).toBe(404);
    const tested = await owner.post(METER_CONNECT_PATH, { csrf: await owner.csrf(), step: "test", label: "Admin" });
    expect(tested.status).toBe(409);
    expect(await tested.json()).toMatchObject({ problem: expect.any(String) });
    expect(JSON.stringify(await rows(owner))).not.toContain("secret-token");

    const gone = await owner.post(METER_CONNECT_PATH, { csrf: await owner.csrf(), step: "disconnect", label: "Admin" });
    expect(await gone.json()).toEqual({ done: true });
    expect(await row(owner, "Admin")).toMatchObject({ menu: { connect: true }, meter: { state: "none" } });
    // Its history goes with it, so a sign-in as another Claude account under the same label starts a chart of its own.
    expect((await running!.db.query("select 1 from console.account_meter_readings where label = 'Admin'")).rows).toEqual([]);
    await expect(readFile(join(configDir({ home }, { githubId: OWNER.id, label: "Admin" }), ".credentials.json"))).rejects.toThrow();
  });

  it("keeps Disconnect for a sign-in whose meter does not answer, and draws the owner's stop lines", async () => {
    running = await start({ allowlist: [OWNER], cli: createCli({ cli, home }, (async () => new Response("no", { status: 403 })) as unknown as typeof fetch) });
    const db = running.db;
    await db.query("insert into console.agent_connections (github_id, github_login, label, client_id, created_at) values ($1, $2, 'Admin', 'c', now())", [OWNER.id, OWNER.login]);
    await db.query("insert into console.settings (key, value, set_by_login, set_at) values ('meter_stops', '{\"session\": 80, \"weekly\": 90}'::jsonb, 'octo-owner', now())");
    const owner = running.browser();
    await owner.signIn(OWNER);
    await owner.post(METER_CONNECT_PATH, { csrf: await owner.csrf(), step: "begin", label: "Admin" });
    const finished = await owner.post(METER_CONNECT_PATH, { csrf: await owner.csrf(), step: "finish", label: "Admin", code: "good-code" });
    expect(await finished.json()).toMatchObject({ done: true, problem: expect.stringContaining("Connected, but the meter did not answer") });
    // The sign-in is kept on the machine, so the row offers Reconnect and Disconnect; its stale mark is never read for starting.
    const data = (await (await owner.get(AGENTS_READ.url)).json()) as AgentsData;
    expect(data.accounts[0]).toMatchObject({ action: { kind: "setup" }, word: "Needs setup", menu: { reconnect: true, disconnect: true }, meter: { state: "stale", readAt: null, windows: [{ stop: 80 }, { stop: 90 }] } });
    const gone = await owner.post(METER_CONNECT_PATH, { csrf: await owner.csrf(), step: "disconnect", label: "Admin" });
    expect(await gone.json()).toEqual({ done: true });
    await expect(readFile(join(configDir({ home }, { githubId: OWNER.id, label: "Admin" }), ".credentials.json"))).rejects.toThrow();
  });

  it("offers nothing to connect where the machine has no CLI", async () => {
    running = await start({ allowlist: [OWNER], cli: cliFromEnv({}) });
    await running.db.query("insert into console.agent_connections (github_id, github_login, label, client_id, created_at) values ($1, $2, 'Admin', 'c', now())", [OWNER.id, OWNER.login]);
    const owner = running.browser();
    await owner.signIn(OWNER);
    const data = (await (await owner.get(AGENTS_READ.url)).json()) as AgentsData;
    expect(data.accounts[0]).toMatchObject({ action: { kind: "setup" }, menu: { connect: false, reconnect: false, disconnect: false }, meter: { state: "none" } });
  });
});
