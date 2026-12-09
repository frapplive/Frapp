import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { checkLines, CLAUDE_SIGN_IN_PATH } from "./http/claude-sign-in-http.js";
import { OWNER, start, STRANGER, type Running } from "./testing/harness.js";
import { cliFromEnv, CliProblem, configDir, createCli, parseMeter, parseStatus, USAGE_BETA, USAGE_URL } from "./claude-cli.js";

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
    fs.writeFileSync(file, JSON.stringify({ claudeAiOauth: { accessToken: "secret-token", refreshToken: "r", expiresAt: 1765300000000, scopes: ["user:inference", "user:profile"] } }));
    process.stdout.write("Login successful.");
  });
} else if (a === "auth" && b === "status") {
  // Whether the real one renews the token here is what step 0 checks on the machine; this one leaves it as it is.
  const signedIn = fs.existsSync(file);
  process.stderr.write("(node:1) Warning: something on standard error\\n");
  process.stdout.write(JSON.stringify(signedIn ? { loggedIn: true, email: "admin@example.com", subscriptionType: "max" } : { loggedIn: false }));
  if (!signedIn) process.exit(1);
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

  it("signs an account in with the pasted code, then reads who it is, its token's expiry before and after, and the meter", async () => {
    const seen: { auth?: string; beta?: string }[] = [];
    const claude = createCli({ cli, home }, meterFetch(seen));
    const link = await claude.begin(ACCOUNT);
    expect(link).toBe("https://claude.ai/oauth/authorize?code=true&state=abc");
    await claude.finish(ACCOUNT, "  good-code \n");
    const check = await claude.check(ACCOUNT);
    expect(check).toEqual({
      signedIn: { loggedIn: true, email: "admin@example.com", subscription: "max" },
      expiresBefore: new Date(1765300000000).toISOString(),
      expiresAfter: new Date(1765300000000).toISOString(),
      scopes: ["user:inference", "user:profile"],
      meter: {
        limits: [
          { kind: "session", percent: 40, resetsAt: "2026-12-08T22:50:00Z", model: null },
          { kind: "weekly_all", percent: 24, resetsAt: "2026-12-11T22:59:00Z", model: null },
          { kind: "weekly_scoped", percent: 39, resetsAt: null, model: "fable" },
        ],
      },
    });
    expect(seen).toEqual([{ auth: "Bearer secret-token", beta: USAGE_BETA }]);
    // The page's lines name the account and the meter, never the token.
    const lines = checkLines(check).join("\n");
    expect(lines).toContain("Signed in as admin@example.com (max)");
    expect(lines).toContain("Meter session: 40%, resets 2026-12-08T22:50:00Z");
    expect(lines).not.toContain("secret-token");
    // Each account keeps its sign-in in its own directory.
    expect(JSON.parse(await readFile(join(configDir({ home }, ACCOUNT), ".credentials.json"), "utf8")).claudeAiOauth.accessToken).toBe("secret-token");
  });

  it("says a refused code, and a code with no sign-in waiting, without storing anything", async () => {
    const claude = createCli({ cli, home }, meterFetch([]));
    await expect(claude.finish(ACCOUNT, "good-code")).rejects.toThrow("No sign-in is waiting");
    await claude.begin(ACCOUNT);
    await expect(claude.finish(ACCOUNT, "bad-code")).rejects.toBeInstanceOf(CliProblem);
    // The refused sign-in is over: a second Finish finds none waiting, and writes to no ended pipe.
    await expect(claude.finish(ACCOUNT, "good-code")).rejects.toThrow("No sign-in is waiting");
    const check = await claude.check(ACCOUNT);
    expect(check.signedIn.loggedIn).toBe(false);
    expect(check.meter).toEqual({ problem: "No sign-in is stored for this account." });
  });

  it("says the meter's refusal as its status, and that the CLI is missing where the machine has none", async () => {
    const claude = createCli({ cli, home }, (async () => new Response("no", { status: 403 })) as unknown as typeof fetch);
    await claude.begin(ACCOUNT);
    await claude.finish(ACCOUNT, "good-code");
    expect((await claude.check(ACCOUNT)).meter).toEqual({ problem: "The usage meter answered HTTP 403." });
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
    const failed = await claude.check(ACCOUNT).then(() => null, (error: unknown) => error);
    expect(failed).toBeInstanceOf(CliProblem);
    expect(String((failed as Error).message)).not.toContain("secret");
  });

  it("reads only what it needs from the status and the meter", () => {
    expect(parseStatus('{"loggedIn":true,"email":"a@b.c","subscriptionType":"pro","orgId":"x"}')).toEqual({ loggedIn: true, email: "a@b.c", subscription: "pro" });
    expect(() => parseStatus("not json")).toThrow(CliProblem);
    expect(parseMeter({ limits: [{ kind: "session", percent: 8, resets_at: null }, { kind: "weekly_all", percent: 100, resets_at: "2026-12-11T22:59:00Z" }, { kind: "odd" }] })).toEqual([
      { kind: "session", percent: 8, resetsAt: null, model: null },
      { kind: "weekly_all", percent: 100, resetsAt: "2026-12-11T22:59:00Z", model: null },
    ]);
    expect(() => parseMeter({})).toThrow("no limits");
    // Every entry is kept, so Check shows what the meter said even when a window is missing (meter.ts judges that).
    expect(parseMeter({ limits: [{ kind: "weekly_all", percent: 93, resets_at: null }] })).toEqual([{ kind: "weekly_all", percent: 93, resetsAt: null, model: null }]);
  });
});

describe("the Claude sign-in page (#7467 step 0)", () => {
  let running: Running | null = null;
  afterEach(async () => {
    await running?.stop();
    running = null;
  });

  it("shows each person their own accounts and the owner every one, and says when the machine has no CLI yet", async () => {
    running = await start({ allowlist: [OWNER, STRANGER], cli: cliFromEnv({}) });
    const db = running.db;
    const connect = async (person: { id: number; login: string }, label: string) =>
      db.query(
        "insert into console.agent_connections (github_id, github_login, label, client_id, created_at) values ($1, $2, $3, $4, now())",
        [person.id, person.login, label, `client-${label}`],
      );
    await connect(OWNER, "Admin");
    await connect(STRANGER, "Shawn");

    const owner = running.browser();
    await owner.signIn(OWNER);
    const page = await owner.get(CLAUDE_SIGN_IN_PATH);
    expect(page.status).toBe(200);
    const text = await page.text();
    expect(text).toContain("The Claude CLI is not on this machine yet");
    expect(text).toContain("<h2>Admin</h2>");
    expect(text).toContain("<h2>Shawn</h2>");

    const other = running.browser();
    await other.signIn(STRANGER);
    const theirs = await (await other.get(CLAUDE_SIGN_IN_PATH)).text();
    expect(theirs).toContain("<h2>Shawn</h2>");
    expect(theirs).not.toContain("<h2>Admin</h2>");
    // A press naming someone else's account changes nothing and comes back to the page.
    const pressed = await other.post(`${CLAUDE_SIGN_IN_PATH}/begin`, { csrf: await other.csrf(), github_id: String(OWNER.id), label: "Admin" });
    expect(pressed.status).toBe(303);
    expect(pressed.headers.get("location")).toBe(CLAUDE_SIGN_IN_PATH);
    expect(await (await other.get(CLAUDE_SIGN_IN_PATH)).text()).not.toContain("Admin");
    // The press never reached the CLI: had it, the owner's page would carry its problem under Admin.
    expect(await (await owner.get(CLAUDE_SIGN_IN_PATH)).text()).not.toContain("not installed");
  });
});
