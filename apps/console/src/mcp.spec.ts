import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { UnauthorizedError, type OAuthClientProvider } from "@modelcontextprotocol/sdk/client/auth.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { OAuthClientInformationMixed, OAuthClientMetadata, OAuthTokens } from "@modelcontextprotocol/sdk/shared/auth.js";
import type { WorkData } from "../web/routes.js";
import { afterEach, describe, expect, it } from "vitest";

import { MCP_PATH, REGISTERED_CLIENT, sweepDoor } from "./agent-door.js";
import { DETAILS_KEPT_MOST, isQuiet, record, sweepCalls, withoutSecrets, withoutSecretText } from "./call-log.js";
import { createLive } from "./live.js";
import { parseArguments } from "./tool-kit.js";
import { TOOLS } from "./tools.js";
import type { Db } from "./db.js";
import type { Granted } from "./github-app.js";
import { createGithubCopy, storeItems } from "./github-copy.js";
import { postMessage } from "./hub.js";
import { fakeGithub, issue, labelsOf, type Stored } from "./testing/fake-github.js";
import { csrfOf, listen, OWNER, start, STRANGER, testDatabase, textOf, type Running } from "./testing/harness.js";
import { PROMPT_VERSION } from "./starts.js";

/**
 * The agent door, end to end, with the official MCP client: it finds the
 * console's sign-in from a 401, a person approves it in a browser, it trades
 * the code for tokens, and then lists and calls tools. Nothing here speaks
 * the protocol by hand except where a test is about a malformed request.
 */

const NOON = new Date("2026-12-04T17:00:00Z");
const CALLBACK = "https://claude.ai/api/mcp/auth_callback";
const CLAUDE_DOCUMENT = "https://claude.ai/oauth/mcp-oauth-client-metadata";

const open: Db[] = [];
const clients: Client[] = [];
let running: Running | undefined;
let clock = NOON;
afterEach(async () => {
  await Promise.all(clients.splice(0).map((client) => client.close().catch(() => {})));
  await running?.stop();
  running = undefined;
  clock = NOON;
  failing = null;
  slowed = null;
  await Promise.all(open.splice(0).map((db) => db.close()));
});

/** What Claude keeps for one connector: its tokens, and where it was last sent to ask a person. */
class Keeps implements OAuthClientProvider {
  kept: OAuthTokens | undefined;
  verifier = "";
  sentTo: URL | undefined;
  clientMetadataUrl?: string;
  /** What the client was told to call itself: with a document, the document's own address. */
  saved: OAuthClientInformationMixed | undefined;
  constructor(private readonly how: "registered" | "document") {
    if (how === "document") this.clientMetadataUrl = CLAUDE_DOCUMENT;
  }
  get redirectUrl() {
    return CALLBACK;
  }
  get clientMetadata(): OAuthClientMetadata {
    return { redirect_uris: [CALLBACK], client_name: "Claude", token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"] };
  }
  clientInformation(): OAuthClientInformationMixed | undefined {
    return this.how === "registered" ? { client_id: REGISTERED_CLIENT } : this.saved;
  }
  saveClientInformation(information: OAuthClientInformationMixed) {
    this.saved = information;
  }
  tokens() {
    return this.kept;
  }
  saveTokens(tokens: OAuthTokens) {
    this.kept = tokens;
  }
  redirectToAuthorization(url: URL) {
    this.sentTo = url;
  }
  saveCodeVerifier(verifier: string) {
    this.verifier = verifier;
  }
  codeVerifier() {
    return this.verifier;
  }
}

/** Set to a piece of SQL to make every query holding it fail, as a database that is down would. */
let failing: string | null = null;
/** Set to a piece of SQL to make every query holding it take this long. */
let slowed: { sql: string; ms: number } | null = null;

async function console_(items: Stored[] = [issue(1)], granted: Granted | null = { issues: "write", pull_requests: "read" }, allowlist = [OWNER], keptMs = 0) {
  const real = await testDatabase();
  open.push(real);
  const db: Db = {
    query: (async (sql: string, values?: unknown[]) => {
      if (failing && sql.includes(failing)) throw new Error("the database is down");
      if (slowed && sql.includes(slowed.sql)) await new Promise((resolve) => setTimeout(resolve, slowed?.ms));
      return real.query(sql, values);
    }) as Db["query"],
    exec: (sql) => real.exec(sql),
    transaction: (run) => real.transaction(run),
    close: () => real.close(),
  };
  await storeItems(db, items, NOON);
  await db.query("update console.github_sync set last_read_at = $1", [NOON]);
  const github = fakeGithub(items, granted);
  const copy = createGithubCopy({ db, app: github.app, now: () => NOON, log: () => {} });
  running = await start({ db, now: () => clock, allowlist, keptMs, copy: () => ({ webhookSecret: "secret", copy, app: github.app }) });
  running.providers.documents.set(CLAUDE_DOCUMENT, { client_id: CLAUDE_DOCUMENT, client_name: "Claude", redirect_uris: [CALLBACK], token_endpoint_auth_method: "none" });
  return { ...github, db, running };
}

const hiddenOf = (html: string) => Object.fromEntries([...html.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)">/g)].map((match) => [match[1] as string, (match[2] as string).replace(/&amp;/g, "&")]));

/** A person, signed in to the console, answers the page Claude sent them to. Returns where their browser is sent next. */
async function answer(sentTo: URL, label: string | null, account = OWNER, open = true) {
  const browser = (running as Running).browser();
  await browser.signIn(account);
  const page = await browser.get(sentTo.pathname + sentTo.search);
  const html = await page.text();
  if (page.status !== 200) return { status: page.status, html, after: "", location: null, page, made: null, browser };
  const response = await browser.post("/connect", { ...hiddenOf(html), label: label ?? "", decision: label === null ? "cancel" : "connect" });
  // A cancel sends the browser straight back. A yes sends it to a page of the console's own first, which goes back by itself.
  const made = response.headers.get("location") ?? "";
  if (!made.startsWith("/connect/made?") || !open) return { status: response.status, html, after: "", location: response.headers.get("location"), page, response, made: null, browser };
  const shown = await browser.get(made);
  const after = await shown.text();
  const onward = /<meta http-equiv="refresh" content="\d+;url=([^"]+)">/.exec(after)?.[1]?.replace(/&amp;/g, "&") ?? null;
  return { status: shown.status, html, after, location: onward, page, response: shown, made, browser };
}

/** The whole of connecting, as Claude and a person do it. Returns a client that can call tools. */
async function connected(label = "Account A", how: "registered" | "document" = "registered", account = OWNER) {
  const { origin } = running as Running;
  const keeps = new Keeps(how);
  const first = new Client({ name: "claude-test", version: "1.0.0" });
  await expect(first.connect(new StreamableHTTPClientTransport(new URL(origin + MCP_PATH), { authProvider: keeps }))).rejects.toBeInstanceOf(UnauthorizedError);
  const sentTo = keeps.sentTo as URL;
  const answered = await answer(sentTo, label, account);
  const back = new URL(answered.location ?? "");
  const finishing = new StreamableHTTPClientTransport(new URL(origin + MCP_PATH), { authProvider: keeps });
  await finishing.finishAuth(back.searchParams.get("code") ?? "");
  const client = new Client({ name: "claude-test", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(new URL(origin + MCP_PATH), { authProvider: keeps });
  await client.connect(transport);
  clients.push(client);
  return { client, transport, keeps, sentTo, back, answered };
}

type Said = { content: { type: string; text: string }[]; isError?: boolean };
const call = async (client: Client, name: string, args: Record<string, unknown> = {}) => {
  const said = (await client.callTool({ name, arguments: args })) as Said;
  const text = said.content[0]?.text ?? "";
  return { isError: said.isError === true, text, value: said.isError ? null : (JSON.parse(text) as Record<string, unknown>) };
};

const logged = async (db: Db, where = "method = 'tools/call'") =>
  (await db.query<{ tool: string | null; target: number | null; outcome: string; reason: string | null; label: string | null; github_login: string | null; working_on: number | null; method: string }>(
    `select method, tool, target, outcome, reason, label, github_login, working_on from console.agent_calls where ${where} order by id`,
  )).rows;

const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  fetch((running as Running).origin + path, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) });

describe("finding the way in", () => {
  it("answers a call without a token with 401 and where the sign-in is described", async () => {
    const { db } = await console_();
    const response = await post(MCP_PATH, { jsonrpc: "2.0", id: 1, method: "initialize", params: {} });
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toBe(`Bearer resource_metadata="${running?.origin}/.well-known/oauth-protected-resource/agent/mcp"`);
    expect(await logged(db, "true")).toMatchObject([{ method: "request", outcome: "refused", reason: "no_token", label: null }]);
  });

  it("describes itself the way Claude's connector documentation asks", async () => {
    await console_();
    const origin = running?.origin ?? "";
    const resource = (await (await fetch(`${origin}/.well-known/oauth-protected-resource/agent/mcp`)).json()) as Record<string, unknown>;
    // The resource is the address typed into Claude, to the letter, and the console is its own authorization server.
    expect(resource).toMatchObject({ resource: `${origin}/agent/mcp`, authorization_servers: [origin] });
    const server = (await (await fetch(`${origin}/.well-known/oauth-authorization-server`)).json()) as Record<string, unknown>;
    expect(server).toMatchObject({
      issuer: origin,
      authorization_endpoint: `${origin}/connect`,
      token_endpoint: `${origin}/agent/token`,
      code_challenge_methods_supported: ["S256"],
      // These two together are what makes Claude use its own description of itself instead of registering.
      token_endpoint_auth_methods_supported: ["none"],
      client_id_metadata_document_supported: true,
    });
    // There is nowhere to register a client.
    expect(server.registration_endpoint).toBeUndefined();
  });

  it("takes a POST and nothing else at the endpoint, logs what it turned away, and answers 404 beside it", async () => {
    const { db } = await console_();
    const { keeps } = await connected();
    const origin = running?.origin ?? "";
    const bearer = { Authorization: `Bearer ${(keeps.kept as OAuthTokens).access_token}` };
    expect((await fetch(origin + MCP_PATH, { headers: bearer })).status).toBe(405);
    expect((await fetch(origin + MCP_PATH, { method: "DELETE", headers: bearer })).status).toBe(405);
    // Without a token the answer is the one every call gets: sign in first.
    expect((await fetch(origin + MCP_PATH)).status).toBe(401);
    expect((await fetch(`${origin}/agent/token`)).status).toBe(405);
    expect((await fetch(`${origin}/agent/anything`)).status).toBe(404);
    expect((await fetch(`${origin}/agent`)).status).toBe(404);
    // The official client asks for a stream by itself after it connects, so there are at least the two asked for here.
    const turnedAway = (await logged(db, "reason = 'not_post'")).map((row) => [row.method, row.outcome, row.label]);
    expect(turnedAway.filter(([method]) => method === "request").length).toBeGreaterThanOrEqual(2);
    expect(new Set(turnedAway.map((row) => row.join(" ")))).toEqual(new Set(["request refused Account A", "token refused "]));
    expect(turnedAway.filter(([method]) => method === "token")).toHaveLength(1);
    // A client asks for a stream as a matter of course, so none of these is counted as a refusal.
    const browser = (running as Running).browser();
    await browser.signIn(OWNER);
    expect(textOf(await (await browser.get("/settings/gateway")).text())).toContain("Refused or failed today 0");
  });
});

describe("letting a Claude account in", () => {
  it("connects the official client through the console's own sign-in, by the registered client id", async () => {
    const { db } = await console_();
    const { client, sentTo, back, answered } = await connected("Account A");
    // Claude is sent to the console's own page, with a challenge and the resource it wants.
    expect(sentTo.origin + sentTo.pathname).toBe(`${running?.origin}/connect`);
    expect(sentTo.searchParams.get("code_challenge_method")).toBe("S256");
    expect(sentTo.searchParams.get("resource")).toBe(`${running?.origin}/agent/mcp`);
    // The page says who asks, where the answer goes, and as whom it will act; it offers a name.
    const text = textOf(answered.html);
    expect(text).toContain("Connect Claude");
    expect(text).toContain("Claude, at claude.ai, will read the tracker and change issues as octo-owner.");
    // The page cannot tell which Claude account asked, and says what a yes hands over.
    expect(text).toContain("Whichever Claude account opened this page is the one that gets in.");
    expect(answered.html).toContain('name="label" required maxlength="40" autocomplete="off" spellcheck="false" value="Account A"');
    // Its form may lead to Claude's address and to nowhere else off the console.
    expect(answered.page.headers.get("content-security-policy")).toContain("form-action 'self' https://claude.ai;");
    // Pressing Connect says it was made, under which name and for whom, and then goes back to Claude with the code.
    expect(answered.status).toBe(200);
    expect(textOf(answered.after)).toContain("Connected");
    expect(textOf(answered.after)).toContain("Claude is connected as Account A, acting for octo-owner.");
    expect(answered.after).toContain(`<meta http-equiv="refresh" content="2;url=${CALLBACK}?code=`);
    expect(/<a class="btn" href="([^"]+)">Back to Claude<\/a>/.exec(answered.after)?.[1]?.replace(/&amp;/g, "&")).toBe(back.href);
    // The page holds a code, so no browser or proxy keeps it.
    expect(answered.response?.headers.get("cache-control")).toBe("no-store");
    // The form's own answer was a redirect to that page, so a reload or the Back button asks for the page, never for a second code.
    // The page is shown once: asked for again, the person lands where the connection is listed.
    const again = await answered.browser.get(answered.made ?? "");
    expect([again.status, again.headers.get("location")]).toEqual([303, "/settings/gateway"]);
    expect(back.origin + back.pathname).toBe(CALLBACK);
    expect(back.searchParams.get("iss")).toBe(running?.origin);
    expect(client.getServerVersion()).toMatchObject({ name: "frapp-console", version: "test-release" });
    // Its mark, for a client that shows one beside a server's name: a PNG and the SVG, at the console's own address.
    expect(client.getServerVersion()).toMatchObject({
      websiteUrl: running?.origin,
      icons: [
        { src: `${running?.origin}/assets/mark.png`, mimeType: "image/png", sizes: ["192x192"] },
        { src: `${running?.origin}/assets/mark.svg`, mimeType: "image/svg+xml", sizes: ["any"] },
      ],
    });
    expect(client.getInstructions()).toContain("check_in");
    const { rows } = await db.query("select github_login, label, client_id, client_name from console.agent_connections");
    expect(rows).toEqual([{ github_login: "octo-owner", label: "Account A", client_id: "frapp-console", client_name: "Claude" }]);
    const { rows: audits } = await db.query("select action, detail from console.audit_log where action like 'agent_%'");
    expect(audits).toEqual([{ action: "agent_connected", detail: { label: "Account A", client: "Claude" } }]);
    // No token is kept as it was given.
    const { rows: tokens } = await db.query<{ kind: string; length: number }>("select kind, length(token_hash) as length from console.agent_tokens order by kind");
    expect(tokens.map((token) => [token.kind, token.length])).toEqual([["access", 32], ["code", 32], ["refresh", 32]]);
  });

  it("connects by Claude's own description of itself, read from Anthropic's address", async () => {
    const { db } = await console_();
    const { client, sentTo } = await connected("Account B", "document");
    expect(sentTo.searchParams.get("client_id")).toBe(CLAUDE_DOCUMENT);
    expect((await client.listTools()).tools.length).toBe(TOOLS.length);
    const { rows } = await db.query("select label, client_id from console.agent_connections");
    expect(rows).toEqual([{ label: "Account B", client_id: CLAUDE_DOCUMENT }]);
  });

  it("sends someone who is not signed in through the sign-in and back to the same question", async () => {
    await console_();
    const keeps = new Keeps("registered");
    await expect(new Client({ name: "c", version: "1" }).connect(new StreamableHTTPClientTransport(new URL(running?.origin + MCP_PATH), { authProvider: keeps }))).rejects.toBeInstanceOf(UnauthorizedError);
    const sentTo = keeps.sentTo as URL;
    const browser = (running as Running).browser();
    const door = await browser.get(sentTo.pathname + sentTo.search);
    expect(door.status).toBe(200);
    expect(textOf(await door.text())).toContain("Sign in to connect Claude.");
    const signedIn = await browser.signIn(OWNER);
    expect(signedIn.headers.get("location")).toBe(sentTo.pathname + sentTo.search);
    expect(browser.cookies.has("console_next")).toBe(false);
    expect(textOf(await (await browser.get(signedIn.headers.get("location") ?? "")).text())).toContain("Connect Claude");
  });

  it("refuses a client that is not Claude, and one whose answer would go somewhere Claude did not declare", async () => {
    const { db } = await console_();
    const browser = (running as Running).browser();
    await browser.signIn(OWNER);
    const ask = (change: Record<string, string>) =>
      browser.get(`/connect?${new URLSearchParams({ response_type: "code", client_id: REGISTERED_CLIENT, redirect_uri: CALLBACK, state: "s", code_challenge: "c".repeat(43), code_challenge_method: "S256", ...change })}`);
    expect((await ask({})).status).toBe(200);
    for (const change of [
      { redirect_uri: "https://evil.example/callback" },
      { redirect_uri: "https://claude.ai.evil.example/api/mcp/auth_callback" },
      { client_id: "someone-else" },
      // A description of itself from anywhere but Anthropic is never even read.
      { client_id: "https://evil.example/client.json" },
      { client_id: "https://claude.ai.evil.example/client.json" },
      { client_id: "https://claude.ai/oauth/no-such-document" },
      { code_challenge_method: "plain" },
      { response_type: "token" },
      { resource: "https://another.example/mcp" },
    ] as Record<string, string>[]) {
      const response = await ask(change);
      expect([change, response.status]).toEqual([change, 400]);
      expect(response.headers.get("location")).toBeNull();
      expect(textOf(await response.text())).toContain("Can't connect");
    }
    // A document that names another address as its own, or declares another place to send a code, lets nothing in.
    (running as Running).providers.documents.set("https://claude.ai/oauth/odd", { client_id: "https://claude.ai/oauth/other", redirect_uris: [CALLBACK] });
    expect((await ask({ client_id: "https://claude.ai/oauth/odd" })).status).toBe(400);
    expect((await ask({ client_id: CLAUDE_DOCUMENT, redirect_uri: "https://claude.ai/somewhere-else" })).status).toBe(400);
    expect((await db.query("select 1 from console.agent_connections")).rows).toEqual([]);
  });

  it("makes no connection for a cancel, a bad name, a forged form, or an account off the allowlist", async () => {
    const { db } = await console_();
    const keeps = new Keeps("registered");
    await expect(new Client({ name: "c", version: "1" }).connect(new StreamableHTTPClientTransport(new URL(running?.origin + MCP_PATH), { authProvider: keeps }))).rejects.toBeInstanceOf(UnauthorizedError);
    const sentTo = keeps.sentTo as URL;
    const cancelled = await answer(sentTo, null);
    expect(new URL(cancelled.location ?? "").searchParams.get("error")).toBe("access_denied");
    const unnamed = await answer(sentTo, "  <b>!!  ");
    expect(unnamed.status).toBe(422);
    expect(textOf(await (unnamed.response as Response).text())).toContain("A name is up to 40 letters");
    // An underscore would end the signature under a comment early, so a name has none.
    expect((await answer(sentTo, "dev_box")).status).toBe(422);
    // A request longer than the console takes is said to be, signed in or not, and never silently dropped.
    const long = new URLSearchParams(sentTo.search);
    long.set("state", "s".repeat(2_500));
    for (const visitor of [(running as Running).browser(), await (async () => {
      const signedIn = (running as Running).browser();
      await signedIn.signIn(OWNER);
      return signedIn;
    })()]) {
      const tooLong = await visitor.get(`/connect?${long}`);
      expect(tooLong.status).toBe(400);
      expect(textOf(await tooLong.text())).toContain("That request is longer than the console takes.");
    }
    // Another site cannot press Connect for a signed-in person.
    const browser = (running as Running).browser();
    await browser.signIn(OWNER);
    const page = await (await browser.get(sentTo.pathname + sentTo.search)).text();
    const form = { ...hiddenOf(page), label: "Account A", decision: "connect" };
    expect((await browser.post("/connect", form, { Origin: "https://evil.example" })).status).toBe(403);
    expect((await browser.post("/connect", { ...form, csrf: "x".repeat(csrfOf(page).length) })).status).toBe(403);
    // Someone who is not on the allowlist never sees the page.
    const stranger = (running as Running).browser();
    expect((await stranger.signIn(STRANGER)).status).toBe(403);
    expect((await stranger.get(sentTo.pathname + sentTo.search)).status).toBe(200);
    expect((await db.query("select 1 from console.agent_connections")).rows).toEqual([]);
    expect((await db.query("select 1 from console.agent_tokens")).rows).toEqual([]);
  });

  it("shows the Connected page only to the person who made the connection, and only while its code lasts", async () => {
    const { db } = await console_([issue(1)], undefined, [OWNER, STRANGER]);
    const ask = async () => {
      const keeps = new Keeps("registered");
      await expect(new Client({ name: "c", version: "1" }).connect(new StreamableHTTPClientTransport(new URL(running?.origin + MCP_PATH), { authProvider: keeps }))).rejects.toBeInstanceOf(UnauthorizedError);
      return answer(keeps.sentTo as URL, "Account A", OWNER, false);
    };
    const held = await ask();
    expect(held.status).toBe(303);
    expect(held.location).toMatch(/^\/connect\/made\?made=[A-Za-z0-9_-]{43}$/);
    // Someone else who is signed in gets nothing from the address, and does not use it up.
    const other = (running as Running).browser();
    await other.signIn(STRANGER);
    const refused = await other.get(held.location ?? "");
    expect([refused.status, refused.headers.get("location")]).toEqual([303, "/settings/gateway"]);
    const shown = await held.browser.get(held.location ?? "");
    expect(shown.status).toBe(200);
    expect(textOf(await shown.text())).toContain("Claude is connected as Account A, acting for octo-owner.");
    // A page nobody opened stops being shown when the code in it has run out.
    const late = await ask();
    clock = new Date(clock.getTime() + 301_000);
    const gone = await late.browser.get(late.location ?? "");
    expect([gone.status, gone.headers.get("location")]).toEqual([303, "/settings/gateway"]);
    // One connection, signed in afresh the second time, and one audit row for each yes.
    expect((await db.query("select 1 from console.agent_connections")).rows).toHaveLength(1);
    expect((await db.query("select 1 from console.audit_log where action = 'agent_connected'")).rows).toHaveLength(2);
  });

  it("trades a code once, only for its own verifier, and a refresh token for a new pair", async () => {
    const { db } = await console_();
    const { keeps, back } = await connected();
    const token = (form: Record<string, string>) =>
      fetch(`${running?.origin}/agent/token`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(form).toString() });
    // The code the client already traded is spent.
    const again = await token({ grant_type: "authorization_code", code: back.searchParams.get("code") ?? "", code_verifier: keeps.verifier, client_id: REGISTERED_CLIENT, redirect_uri: CALLBACK });
    expect([again.status, await again.json()]).toEqual([400, { error: "invalid_grant" }]);
    // A fresh code with the wrong verifier, or for another client, gets nothing.
    for (const wrong of [{ code_verifier: "v".repeat(43) }, { client_id: "someone-else" }, { redirect_uri: "https://claude.ai/elsewhere" }]) {
      const fresh = new Keeps("registered");
      await expect(new Client({ name: "c", version: "1" }).connect(new StreamableHTTPClientTransport(new URL(running?.origin + MCP_PATH), { authProvider: fresh }))).rejects.toBeInstanceOf(UnauthorizedError);
      const code = new URL((await answer(fresh.sentTo as URL, "Account A")).location ?? "").searchParams.get("code") ?? "";
      const response = await token({ grant_type: "authorization_code", code, code_verifier: fresh.verifier, client_id: REGISTERED_CLIENT, redirect_uri: CALLBACK, ...wrong });
      expect([wrong, response.status]).toEqual([wrong, 400]);
    }
    // A refresh token gives a new pair, and the old access token keeps working until it runs out.
    const first = keeps.kept as OAuthTokens;
    const renewed = await token({ grant_type: "refresh_token", refresh_token: first.refresh_token ?? "", client_id: REGISTERED_CLIENT });
    const pair = (await renewed.json()) as OAuthTokens;
    expect(renewed.status).toBe(200);
    expect(pair).toMatchObject({ token_type: "Bearer", expires_in: 3600 });
    expect(pair.refresh_token).not.toBe(first.refresh_token);
    // Sent again within two minutes (a client that never got the answer), it still works; after that it does not.
    expect((await token({ grant_type: "refresh_token", refresh_token: first.refresh_token ?? "" })).status).toBe(200);
    clock = new Date(NOON.getTime() + 3 * 60_000);
    // A spent token that comes back later than that is held by two: every token from that sign-in stops, the newest pair too.
    const ping = (access: string) => post(MCP_PATH, { jsonrpc: "2.0", id: 1, method: "ping" }, { Authorization: `Bearer ${access}` });
    expect((await ping(pair.access_token)).status).toBe(200);
    expect((await token({ grant_type: "refresh_token", refresh_token: first.refresh_token ?? "" })).status).toBe(400);
    expect((await ping(pair.access_token)).status).toBe(401);
    expect((await token({ grant_type: "refresh_token", refresh_token: pair.refresh_token ?? "" })).status).toBe(400);
    expect((await db.query("select 1 from console.agent_tokens t join console.agent_connections c on c.id = t.connection_id where c.label = 'Account A' and t.kind <> 'code'")).rows).toEqual([]);
    expect((await token({ grant_type: "password", username: "a", password: "b" })).status).toBe(400);
    // A form too large to be one, with or without its length declared, and one that is not a form: each answered in JSON.
    for (const sent of [
      { headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `refresh_token=${"x".repeat(9_000)}` },
      { headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new Blob([`refresh_token=${"x".repeat(9_000)}`]).stream(), duplex: "half" },
      { headers: { "Content-Type": "application/json" }, body: "{}" },
    ]) {
      const response = await fetch(`${running?.origin}/agent/token`, { method: "POST", ...sent } as RequestInit);
      expect([response.status, await response.json()]).toEqual([400, { error: "invalid_request" }]);
    }
    // Each try at the token endpoint is in the log, with why it was refused and never the token.
    const rows = await logged(db, "method = 'token'");
    expect(rows.map((row) => [row.outcome, row.reason])).toEqual([
      ["ok", null],
      ["refused", "code"],
      ["refused", "verifier"],
      ["refused", "client"],
      ["refused", "client"],
      ["ok", null],
      ["ok", null],
      ["refused", "reused"],
      ["refused", "refresh_token"],
      ["refused", "grant_type"],
      ["invalid", "too_large"],
      ["invalid", "too_large"],
      ["invalid", "unreadable"],
    ]);
  });

  it("refuses a token that is wrong, run out, ended, or whose person is off the allowlist, from the next call on", async () => {
    const { db } = await console_();
    const { client, keeps } = await connected();
    expect((await call(client, "whoami")).value).toMatchObject({ connection: "Account A" });
    const bearer = { Authorization: `Bearer ${(keeps.kept as OAuthTokens).access_token}` };
    const ping = (headers: Record<string, string>) => post(MCP_PATH, { jsonrpc: "2.0", id: 9, method: "ping" }, headers);
    expect((await ping(bearer)).status).toBe(200);
    expect((await ping({ Authorization: `Bearer ${"x".repeat(43)}` })).status).toBe(401);
    expect((await ping({ Authorization: "Basic abc" })).status).toBe(401);
    // An hour on, the access token has run out.
    clock = new Date(NOON.getTime() + 3_601_000);
    expect((await ping(bearer)).status).toBe(401);
    clock = NOON;
    // The person ends the connection from the gateway page: its very next call is refused, and its refresh token is gone.
    const browser = (running as Running).browser();
    await browser.signIn(OWNER);
    const page = await (await browser.get("/settings/gateway")).text();
    expect(textOf(page)).toContain("Account A");
    // The address a Claude account is given can be copied whole, scheme and all.
    expect(page).toMatch(/<button class="ib cp" type="button" data-copy="https?:\/\/[^"]+\/agent\/mcp"/);
    const ended = await browser.post("/settings/connections/1/end", { csrf: csrfOf(page) });
    expect([ended.status, ended.headers.get("location")]).toEqual([303, "/settings/gateway?done=connection_ended"]);
    const refused = await ping(bearer);
    expect(refused.status).toBe(401);
    expect(refused.headers.get("www-authenticate")).toContain('error="invalid_token"');
    const renewed = await fetch(`${running?.origin}/agent/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: (keeps.kept as OAuthTokens).refresh_token ?? "" }).toString(),
    });
    expect(renewed.status).toBe(400);
    expect(textOf(await (await browser.get("/settings/gateway")).text())).toContain("No Claude account is connected.");
    expect((await db.query("select action, detail from console.audit_log where action = 'agent_connection_ended'")).rows).toEqual([{ action: "agent_connection_ended", detail: { connection: 1 } }]);
  });

  it("stops serving a connection the moment its person leaves the allowlist", async () => {
    await console_([issue(1)], undefined, [OWNER, STRANGER]);
    const keeps = new Keeps("registered");
    await expect(new Client({ name: "c", version: "1" }).connect(new StreamableHTTPClientTransport(new URL(running?.origin + MCP_PATH), { authProvider: keeps }))).rejects.toBeInstanceOf(UnauthorizedError);
    const back = new URL((await answer(keeps.sentTo as URL, "Theirs", STRANGER)).location ?? "");
    await new StreamableHTTPClientTransport(new URL(running?.origin + MCP_PATH), { authProvider: keeps }).finishAuth(back.searchParams.get("code") ?? "");
    const token = (keeps.kept as OAuthTokens).access_token;
    // The same database, served by a console whose allowlist no longer has them.
    const { db } = { db: open[0] as Db };
    await running?.stop();
    running = await start({ db, now: () => clock });
    const response = await post(MCP_PATH, { jsonrpc: "2.0", id: 1, method: "ping" }, { Authorization: `Bearer ${token}` });
    expect(response.status).toBe(401);
    // Nor can it renew: the token endpoint reads the allowlist too.
    const renewed = await fetch(`${running.origin}/agent/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: (keeps.kept as OAuthTokens).refresh_token ?? "" }).toString(),
    });
    expect([renewed.status, await renewed.json()]).toEqual([400, { error: "invalid_grant" }]);
    expect((await logged(db, "reason = 'not_on_allowlist'")).map((row) => [row.method, row.github_login])).toEqual([
      ["request", "octo-stranger"],
      ["token", "octo-stranger"],
    ]);
  });
});

describe("the tools", () => {
  it("lists every tool with what a client needs to show it", async () => {
    await console_();
    const { client } = await connected();
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name)).toEqual(["whoami", "check_in", "list_board", "list_pulls", "find_issues", "get_issue", "create_issue", "add_comment", "set_priority", "set_state", "close_issue", "reopen_issue", "find_lessons", "add_lesson", "confirm_lesson", "dispute_lesson", "list_graduates", "waiting_on", "list_agents", "post_note", "read_notes", "send_message", "read_inbox", "read_channel", "post_reply", "get_start", "list_calls", "get_call", "list_accounts", "start_agent", "queue_add", "queue_list", "fix_conflicts", "investigate", "post_plan", "get_plan", "list_journeys", "report_gap", "list_starts", "ask", "get_card", "list_cards", "answer_card", "list_errors"]);
    for (const tool of tools) {
      expect(tool.name.length).toBeLessThanOrEqual(64);
      expect(tool.title).toBeTruthy();
      expect(tool.annotations?.readOnlyHint).toBe(!["check_in", "create_issue", "add_comment", "set_priority", "set_state", "close_issue", "reopen_issue", "add_lesson", "confirm_lesson", "dispute_lesson", "post_note", "send_message", "read_inbox", "post_reply", "get_start", "start_agent", "queue_add", "fix_conflicts", "investigate", "post_plan", "report_gap", "ask", "get_card", "answer_card"].includes(tool.name));
      expect(tool.annotations?.destructiveHint).toBe(false);
      expect(tool.inputSchema).toMatchObject({ type: "object", additionalProperties: false });
    }
    // Nothing that merges, deploys or reads a secret is a tool.
    expect(tools.map((tool) => `${tool.name} ${tool.description}`).join(" ")).not.toMatch(/\b(merge_|deploy|secret_)/);
  });

  it("says what waits on the person a connection acts for, or on anyone named who can sign in", async () => {
    const other = { id: 4243, login: "octo-other", name: "Other" };
    const { db } = await console_(
      [
        issue(5, { title: "Pull 5", pull_request: {} }),
        issue(6, { title: "Staging is drifting", labelled: ["incident", "P1"] }),
        issue(7, { title: "[human] Rotate the key", labelled: ["P2"] }),
        issue(8, { title: "Something odd", labelled: ["triage"], assignees: [{ login: other.login }] }),
      ],
      undefined,
      [OWNER, other],
    );
    // The copy has read #5's details: nothing stops it, so it waits on a merge.
    await db.query(
      "insert into console.github_pulls (number, head_sha, head_ref, base_ref, additions, deletions, changed_files, mergeable, mergeable_state, auto_merge, " +
        "checks_total, checks_passed, checks_failed, checks_running, failed_checks, review, in_queue, item_updated_at, read_at) " +
        "values (5, $1, 'branch', 'main', 1, 1, 1, true, 'clean', false, 30, 30, 0, 0, '[]'::jsonb, 'none', false, $2, $2)",
      ["a".repeat(40), NOON],
    );
    const { client } = await connected();
    await call(client, "check_in", { issue: 7, state: "blocked" });
    type Answer = { who: string; merges: boolean; total: number; waiting: { kind: string; total: number; rows: Record<string, unknown>[] }[] };
    const mine = (await call(client, "waiting_on")).value as Answer;
    // Account A is signed in but has no start address yet, so it waits on its person too (#6879).
    expect([mine.who, mine.merges, mine.total]).toEqual([OWNER.login, true, 5]);
    expect(mine.waiting.map((kind) => [kind.kind, kind.total])).toEqual([["merge", 1], ["agents", 1], ["gaps", 0], ["stuck", 0], ["accounts", 1], ["errors", 0], ["incidents", 1], ["by_hand", 1], ["triage", 0]]);
    expect(mine.waiting[4]?.rows).toEqual([
      { account: "Account A", flag: "no_address", says: "Set up starting", fix: { label: "Set up", url: `${(running as Running).origin}/settings/accounts/setup?label=Account+A` } },
    ]);
    expect(mine.waiting[0]?.rows[0]).toMatchObject({ number: 5, console_url: `${(running as Running).origin}/pulls/5` });
    expect(mine.waiting[1]?.rows[0]).toMatchObject({ connection: "Account A", state: "blocked", working_on: 7 });
    // By name or by login, and one kind alone.
    const theirs = (await call(client, "waiting_on", { who: "other", kind: "triage" })).value as Answer;
    expect([theirs.who, theirs.merges, theirs.total]).toEqual([other.login, false, 1]);
    expect(theirs.waiting.map((kind) => [kind.kind, kind.rows.map((row) => row.number)])).toEqual([["triage", [8]]]);
    const nobody = await call(client, "waiting_on", { who: "octo-stranger" });
    expect([nobody.isError, nobody.text]).toEqual([true, expect.stringContaining("octo-owner, octo-other")]);
    // It only reads, and its calls are logged like any other's.
    expect((await logged(db)).filter((row) => row.tool === "waiting_on")).toHaveLength(3);
    // An account of theirs that can be started and has not reported the current saved prompt (#6986).
    await db.query(
      "insert into console.agent_start_addresses (github_id, github_login, label, url, token_sealed) select github_id, github_login, label, 'https://api.anthropic.com/v1/claude_code/routines/trig_abcdef/fire', '\\x00' from console.agent_connections limit 1",
    );
    const label = (await db.query<{ label: string }>("select label from console.agent_connections limit 1")).rows[0]?.label;
    const stale = (await call(client, "waiting_on", { kind: "accounts" })).value as Answer;
    // The name the kind had before #6879 still reads it.
    expect((await call(client, "waiting_on", { kind: "prompt" })).value).toEqual(stale);
    expect(stale.waiting).toEqual([
      {
        kind: "accounts",
        name: "Accounts",
        total: 1,
        rows: [
          {
            account: label,
            flag: "prompt",
            says: "Saved prompt is out of date: has not reported a version",
            fix: { label: "Claude tasks", url: "https://claude.ai/code/routines" },
            prompt_current: false,
            prompt_version: null,
            current_prompt_version: PROMPT_VERSION,
          },
        ],
      },
    ]);
  });

  it("reads the board, finds, and reads an issue with its comments", async () => {
    const { comments } = await console_([
      issue(5, { title: "[Epic] Chat" }),
      issue(6, { title: "Messages arrive twice", labelled: ["P1", "area:chat", "in-progress"], parent: 5, body: "Asked by: Paul, 2026-12-01\n\nSeen on a phone.", comments: 2 }),
      issue(7, { title: "Typing indicator sticks", labelled: ["P3", "area:chat"], body: "Blocked by #6" }),
      issue(8, { title: "Something odd", labelled: ["triage"] }),
    ]);
    comments.set(6, [
      { user: { login: "octo-author" }, body: "First look.", created_at: "2026-12-02T12:00:00Z" },
      { user: { login: "frapp-console[bot]" }, body: 'Found it.\n\n_Claude ("Account A", for Paul), from the Frapp console_', created_at: "2026-12-03T12:00:00Z" },
    ]);
    const { client } = await connected();
    const board = (await call(client, "list_board")).value as { sections: { state: string; total: number; issues: { number: number; priority: string | null; epic: number | null }[] }[] };
    expect(board.sections.map((section) => [section.state, section.total])).toEqual([["in_review", 0], ["in_progress", 1], ["backlog", 2], ["triage", 1], ["parked", 0]]);
    expect(board.sections[1]?.issues).toMatchObject([{ number: 6, priority: "P1", epic: 5 }]);
    const narrowed = (await call(client, "list_board", { state: "backlog", priority: "P3", area: "area:chat" })).value as typeof board;
    expect(narrowed.sections.map((section) => section.issues.map((one) => one.number))).toEqual([[7]]);
    // #6 is still open, so #7 waits for it (#7181); an issue nothing blocks has no blocked_by.
    expect(narrowed.sections[0]?.issues[0]).toMatchObject({ number: 7, blocked_by: [6] });
    expect(board.sections[1]?.issues[0]).not.toHaveProperty("blocked_by");
    expect((await call(client, "find_issues", { text: "typing sticks" })).value).toMatchObject({ found: [{ number: 7, kind: "issue", state: "backlog" }] });
    const read = (await call(client, "get_issue", { number: 6 })).value;
    expect(read).toMatchObject({
      number: 6,
      kind: "issue",
      title: "Messages arrive twice",
      state: "in_progress",
      priority: "P1",
      asked_by: "Paul",
      epic: { number: 5 },
      description: "Asked by: Paul, 2026-12-01\n\nSeen on a phone.",
      comment_count: 2,
      comments: [
        { by: "octo-author", text: "First look." },
        // A comment made through the console reads as its author's, without the signature line.
        { by: 'Claude ("Account A", for Paul)', text: "Found it." },
      ],
      url: "https://github.com/frapplive/Frapp/issues/6",
      console_url: `${running?.origin}/issues/6`,
    });
    expect((await call(client, "get_issue", { number: 6, comments: false })).value).not.toHaveProperty("comments");
    const missing = await call(client, "get_issue", { number: 999 });
    expect([missing.isError, missing.text]).toEqual([true, "The console's copy of GitHub has no #999."]);
  });

  it("reads the pull requests by whether they can merge, with why not, and the same on one pull request", async () => {
    const pull = (number: number, title: string, over: Parameters<typeof issue>[1] = {}) => issue(number, { title, pull_request: {}, ...over });
    const { db } = await console_([
      issue(11, { title: "Sign-in", body: "Asked by: Paul, 2026-12-01" }),
      pull(40, "Sign-in, the page", { body: "Fixes #11" }),
      pull(41, "Calendar week view"),
      pull(42, "A draft", { draft: true }),
      pull(43, "Just opened"),
    ]);
    // What the copy holds once it has read each one (src/github-pulls.ts); #43 has not been read.
    const held = (number: number, state: string, failed: string[], queued: boolean) =>
      db.query(
        "insert into console.github_pulls (number, head_sha, head_ref, base_ref, additions, deletions, changed_files, mergeable, mergeable_state, auto_merge, " +
          "checks_total, checks_passed, checks_failed, checks_running, failed_checks, review, in_queue, item_updated_at, read_at) " +
          "values ($1, $2, $3, 'main', 212, 38, 9, true, $4, false, 30, $5, $6, 0, $7::jsonb, 'none', $8, $9, $9)",
        [number, "a".repeat(40), `claude/branch-${number}`, state, 30 - failed.length, failed.length, JSON.stringify(failed), queued, NOON],
      );
    await held(40, "clean", [], false);
    await held(41, "blocked", ["web-tests", "api-tests"], false);
    await held(42, "draft", [], false);
    const { client } = await connected();

    const pulls = (await call(client, "list_pulls")).value as Record<string, { number: number; merging: Record<string, unknown> | null }[]>;
    expect(pulls.ready_to_merge).toMatchObject([
      {
        number: 40,
        title: "Sign-in, the page",
        asked_by: "Paul",
        closes: [11],
        merging: { state: "ready_to_merge", why_not: [], checks: { passed: 30, failed: 0, running: 0, of: 30 }, review: "none", conflicts: false, in_merge_queue: false, branch: "claude/branch-40", into: "main", additions: 212, deletions: 38, files: 9 },
        url: "https://github.com/frapplive/Frapp/pull/40",
        console_url: `${running?.origin}/pulls/40`,
      },
    ]);
    expect(pulls.merge_queue).toEqual([]);
    expect(pulls.needs_fix).toMatchObject([
      { number: 41, merging: { state: "needs_fix", why_not: ["2 of 30 checks failed"], checks: { failed: 2, failed_names: ["web-tests", "api-tests"] } } },
    ]);
    // One never read from GitHub only waits: it is open, with nothing known of its way to a merge. A draft comes last
    // in Open, as on the Pull requests page (#7182), marked a draft, with its facts and no verdict.
    expect(pulls.open).toMatchObject([{ number: 43, merging: null }, { number: 42, draft: true, merging: { checks: { passed: 30 } } }]);
    expect(pulls.open?.[0]).not.toHaveProperty("draft");
    expect(pulls.open?.[1]?.merging).not.toHaveProperty("state");
    expect(pulls).not.toHaveProperty("drafts");
    // The Work page holds the same open pull requests (#7420): every one the tool lists is a row there.
    const browser = (running as Running).browser();
    await browser.signIn(OWNER);
    const page = (await (await browser.get("/work.json")).json()) as WorkData;
    expect(page.sections.flatMap((section) => section.rows.flatMap((row) => (row.pull ? [row.pull.number] : []))).sort()).toEqual(
      (["ready_to_merge", "merge_queue", "needs_fix", "open"] as const).flatMap((group) => (pulls[group] ?? []).map((row) => row.number)).sort(),
    );
    expect(pulls).toMatchObject({ copied_from_github: NOON.toISOString(), merged_in_the_last_7_days: 0 });

    await db.query("update console.github_pulls set in_queue = true where number = 40");
    expect(((await call(client, "list_pulls")).value as typeof pulls).merge_queue).toMatchObject([{ number: 40, merging: { state: "merge_queue", in_merge_queue: true } }]);
    expect((await call(client, "get_issue", { number: 41, comments: false })).value).toMatchObject({
      kind: "pull_request",
      merging: { state: "needs_fix", why_not: ["2 of 30 checks failed"], review: "none", github_merges_it_when_ready: false, read_from_github: NOON.toISOString() },
    });
    expect((await call(client, "get_issue", { number: 43, comments: false })).value).toMatchObject({ kind: "pull_request", merging: null });
    expect((await call(client, "get_issue", { number: 11, comments: false })).value).not.toHaveProperty("merging");
  });

  it("files, comments, prioritises, moves, closes and reopens through the same acts as the buttons, named as the agent's", async () => {
    const { db, sent, issues, running } = await console_([issue(5, { title: "[Epic] Chat" }), issue(6, { title: "Old", labelled: ["area:chat", "triage", "keep-me"] })]);
    const { client } = await connected("Account B");
    const filed = (await call(client, "create_issue", { title: "Send button is cut off", description: "On a narrow phone.", state: "backlog", priority: "P2", area: "chat", kind: "bug", epic: 5 })).value;
    expect(filed).toMatchObject({ number: 7, state: "backlog", priority: "P2", url: "https://github.com/frapplive/Frapp/issues/7" });
    expect(sent[0]).toEqual({
      method: "POST",
      path: "/issues",
      body: {
        title: "Send button is cut off",
        // The asker is the person the connection acts for: an agent cannot file in another's name.
        body: 'Asked by: octo-owner (filed by Claude, "Account B", through the Frapp console), 2026-12-04\nEpic: #5\n\nOn a narrow phone.\n',
        labels: ["P2", "area:chat", "bug"],
      },
    });
    // The same thing sent twice is one issue.
    const twice = (await call(client, "create_issue", { title: "Send button is cut off", description: "On a narrow phone.", state: "backlog", priority: "P2" })).value;
    expect(twice).toMatchObject({ number: 7, already_filed: true });
    expect(issues.size).toBe(3);

    await call(client, "add_comment", { number: 6, text: "Looked into it." });
    expect(sent.at(-1)).toEqual({ method: "POST", path: "/issues/6/comments", body: { body: 'Looked into it.\n\n_Claude ("Account B", for octo-owner), from the Frapp console_' } });
    // Nothing leaves triage without a priority, to the backlog or past it; the labels it had are kept.
    for (const state of ["backlog", "in_progress"]) {
      const early = await call(client, "set_state", { number: 6, state });
      expect([early.isError, early.text]).toEqual([true, "An issue needs a priority before it leaves triage. Give it one first."]);
    }
    expect((await call(client, "set_priority", { number: 6, priority: "P3" })).value).toMatchObject({ number: 6, priority: "P3", state: "triage" });
    expect((await call(client, "set_state", { number: 6, state: "in_progress" })).value).toMatchObject({ state: "in_progress" });
    // One label off and one on, each by itself, so the labels it had are kept whatever else changes them meanwhile.
    expect(sent.slice(-2)).toEqual([
      { method: "DELETE", path: "/issues/6/labels/triage", body: undefined },
      { method: "POST", path: "/issues/6/labels", body: { labels: ["in-progress"] } },
    ]);
    expect(labelsOf(issues.get(6))).toEqual(["P3", "area:chat", "in-progress", "keep-me"]);
    expect((await call(client, "set_state", { number: 6, state: "in_review" })).value).toMatchObject({ state: "in_review" });
    expect((await call(client, "close_issue", { number: 6, reason: "completed" })).value).toMatchObject({ state: "done" });
    const closed = await call(client, "set_state", { number: 6, state: "backlog" });
    expect(closed.text).toBe("That issue is closed. Open it again first.");
    expect((await call(client, "reopen_issue", { number: 6 })).value).toMatchObject({ state: "in_review" });
    // The page a person opens shows what the agent did, at once.
    const browser = running.browser();
    await browser.signIn(OWNER);
    expect(textOf(await (await browser.get("/issues/7")).text())).toContain("Send button is cut off");

    // The audit log names the person and the connection, and never what was written.
    const { rows: audits } = await db.query<{ action: string; actor_login: string; detail: Record<string, unknown> }>(
      "select action, actor_login, detail from console.audit_log where action not like 'agent_%' and action <> 'sign_in' order by id",
    );
    expect(audits.map((row) => [row.action, row.actor_login, row.detail])).toEqual([
      ["issue_created", "octo-owner", { number: 7, epic: 5, agent: "Account B" }],
      ["comment_added", "octo-owner", { number: 6, agent: "Account B" }],
      ["priority_set", "octo-owner", { number: 6, priority: "P3", agent: "Account B" }],
      ["state_set", "octo-owner", { number: 6, state: "in_progress", agent: "Account B" }],
      ["state_set", "octo-owner", { number: 6, state: "in_review", agent: "Account B" }],
      ["issue_closed", "octo-owner", { number: 6, reason: "completed", agent: "Account B" }],
      ["issue_reopened", "octo-owner", { number: 6, agent: "Account B" }],
    ]);
    // The call log has a row for every call, refused ones too, with the number and the tool.
    const rows = await logged(db);
    expect(rows.map((row) => [row.tool, row.target, row.outcome, row.reason])).toEqual([
      ["create_issue", 7, "ok", null],
      ["create_issue", 7, "ok", null],
      ["add_comment", 6, "ok", null],
      ["set_state", 6, "invalid", "not_valid"],
      ["set_state", 6, "invalid", "not_valid"],
      ["set_priority", 6, "ok", null],
      ["set_state", 6, "ok", null],
      ["set_state", 6, "ok", null],
      ["close_issue", 6, "ok", null],
      ["set_state", 6, "invalid", "not_valid"],
      ["reopen_issue", 6, "ok", null],
    ]);
    expect(new Set(rows.map((row) => `${row.label} ${row.github_login}`))).toEqual(new Set(["Account B octo-owner"]));
    // Nothing that was written is anywhere in either log.
    const everything = JSON.stringify([(await db.query("select * from console.agent_calls")).rows, (await db.query("select * from console.audit_log")).rows, (await db.query("select * from console.agent_sessions")).rows]);
    for (const written of ["Send button", "narrow phone", "Looked into it"]) expect(everything).not.toContain(written);
  });

  it("says what is wrong with what it was sent, and changes nothing", async () => {
    const { sent } = await console_([issue(1, { labelled: ["area:chat"] }), issue(2, { pull_request: {}, title: "A pull request" })]);
    const { client } = await connected();
    for (const [name, args, says] of [
      ["create_issue", { title: "   ", description: "" }, "The title is empty."],
      ["create_issue", { title: "T", description: "", state: "backlog" }, "The backlog expects a priority. Give it one, or send it to triage."],
      ["create_issue", { title: "T", description: "", area: "invented" }, "That area is not one the tracker has."],
      ["create_issue", { title: "T", description: "", epic: 999 }, "That epic is not an open issue."],
      ["create_issue", { title: "T", description: "", priority: "P9" }, '"priority" is not one of: P1, P2, P3, P4.'],
      ["create_issue", { title: "T", description: "", labels: ["x"] }, 'There is no argument named "labels".'],
      ["create_issue", { description: "" }, '"title" is missing.'],
      ["create_issue", { title: "T", description: "", asked_by: "Paul" }, 'There is no argument named "asked_by".'],
      ["set_state", { number: 1, state: "parked" }, '"state" is not one of: triage, backlog, in_progress, in_review.'],
      ["set_priority", { number: "1", priority: "P1" }, '"number" is not a whole number.'],
      ["set_priority", { number: 2, priority: "P1" }, "#2 is a pull request. Only a comment can be made on one from here."],
      ["close_issue", { number: 2, reason: "completed" }, "#2 is a pull request. Only a comment can be made on one from here."],
      ["close_issue", { number: 1, reason: "merged" }, '"reason" is not one of: completed, not_planned.'],
      ["add_comment", { number: 1, text: "  " }, "The comment is empty."],
      ["add_comment", { number: 77, text: "Hello" }, "The console's copy of GitHub has no #77."],
    ] as const) {
      const said = await call(client, name, args);
      expect([name, args, said.isError, said.text]).toEqual([name, args, true, says]);
    }
    expect(sent).toEqual([]);
    // A pull request can be commented on.
    expect((await call(client, "add_comment", { number: 2, text: "Looks right." })).isError).toBe(false);
    // A tool the console does not have is the protocol's own error.
    await expect(client.callTool({ name: "merge_pull_request", arguments: { number: 2 } })).rejects.toThrow(/no tool by that name/);
  });

  it("leaves a live alert and the owner's hold to a person: an agent comments, and neither closes nor moves them", async () => {
    const { db, sent, issues } = await console_([
      issue(8, { title: "Staging API is down", labelled: ["incident", "P1"] }),
      issue(9, { title: "After the beta", labelled: ["parked", "P3", "in-progress"] }),
    ]);
    const { client } = await connected();
    const alert = "That issue is a live alert (incident). An agent may comment on it, and never closes or moves it. Nothing was changed.";
    for (const [name, args, says] of [
      ["close_issue", { number: 8, reason: "completed" }, alert],
      ["set_state", { number: 8, state: "in_progress" }, alert],
      ["set_state", { number: 9, state: "backlog" }, "That issue is parked: its owner is holding it where it is. Nothing was changed."],
    ] as const) {
      const said = await call(client, name, args);
      expect([name, said.isError, said.text]).toEqual([name, true, says]);
    }
    expect(sent).toEqual([]);
    expect(labelsOf(issues.get(9))).toEqual(["P3", "in-progress", "parked"]);
    expect(issues.get(8)?.state).toBe("open");
    // It can still say what it found.
    expect((await call(client, "add_comment", { number: 8, text: "The deploy before it changed the port." })).isError).toBe(false);
    expect((await logged(db)).map((row) => [row.tool, row.target, row.outcome, row.reason])).toEqual([
      ["close_issue", 8, "refused", "not_allowed"],
      ["set_state", 8, "refused", "not_allowed"],
      ["set_state", 9, "refused", "not_allowed"],
      ["add_comment", 8, "ok", null],
    ]);
    // The log's page says why in words.
    const browser = (running as Running).browser();
    await browser.signIn(OWNER);
    expect(textOf(await (await browser.get("/settings/gateway?outcome=refused")).text())).toContain("Refused: not an agent's to do");
  });

  it("answers a write with the reason when the console may only read, and says GitHub's refusal when it refuses", async () => {
    const { db, sent, state } = await console_([issue(1)], { issues: "read" });
    const { client } = await connected();
    expect((await call(client, "whoami")).value).toMatchObject({ acting_for: "octo-owner", github_login: "octo-owner", connection: "Account A", can_write: false, why_not: "The console's GitHub App can read issues but not write them" });
    // Reading still works.
    expect((await call(client, "get_issue", { number: 1 })).isError).toBe(false);
    for (const [name, args] of [
      ["create_issue", { title: "T", description: "" }],
      ["add_comment", { number: 1, text: "Hello" }],
      ["set_priority", { number: 1, priority: "P1" }],
      ["set_state", { number: 1, state: "in_progress" }],
      ["close_issue", { number: 1, reason: "completed" }],
      ["reopen_issue", { number: 1 }],
    ] as const) {
      const said = await call(client, name, args);
      expect([name, said.isError, said.text]).toEqual([name, true, "The console's GitHub App can read issues but not write them. Nothing was changed."]);
    }
    expect(sent).toEqual([]);
    expect((await logged(db, "outcome = 'refused' and method = 'tools/call'")).map((row) => row.reason)).toEqual(Array(6).fill("read_only"));
    await running?.stop();

    const second = await console_([issue(1)]);
    second.state.refuse = 403;
    const again = await connected();
    const refused = await call(again.client, "set_priority", { number: 1, priority: "P1" });
    expect([refused.isError, refused.text]).toEqual([true, "GitHub refused: the console's App is not allowed to do that. Nothing was changed."]);
    expect((await logged(second.db)).map((row) => [row.tool, row.outcome, row.reason])).toEqual([["set_priority", "failed", "github_403"]]);
    expect((await second.db.query("select 1 from console.audit_log where action = 'priority_set'")).rows).toEqual([]);
    void state;
  });
});

describe("what an agent is working on", () => {
  it("binds a session's later calls to the issue it checked in on, and shows it on the Agents page", async () => {
    const { db } = await console_([issue(6, { title: "Messages arrive twice", labelled: ["P1"] }), issue(7)]);
    const { client, transport } = await connected();
    expect((await call(client, "whoami")).value).toMatchObject({ checked_in: { issue: null, state: null } });
    const said = await call(client, "check_in", { issue: 6, state: "working", branch: "claude/fix-twice", session_link: "https://claude.ai/code/session_abc" });
    expect(said.value).toEqual({ checked_in: true, issue: 6, state: "working" });
    await call(client, "find_issues", { text: "anything" });
    await call(client, "get_issue", { number: 7 });
    const rows = await logged(db);
    // The check-in is about #6; the calls after it carry #6 as what the agent was working on.
    expect(rows.map((row) => [row.tool, row.target, row.working_on])).toEqual([
      ["whoami", null, null],
      ["check_in", 6, null],
      ["find_issues", null, 6],
      ["get_issue", 7, 6],
    ]);
    for (const [args, says] of [
      [{ issue: 99, state: "working" }, "The console's copy of GitHub has no #99."],
      [{ state: "napping" }, '"state" is not one of: starting, working, blocked, waiting_for_review, done, limit_hit.'],
      [{ state: "working", session_link: "https://evil.example/x" }, '"session_link" is not a link to claude.ai.'],
      [{ state: "working", branch: "a b; rm" }, '"branch" is not a branch name.'],
    ] as const) {
      expect((await call(client, "check_in", args)).text).toBe(says);
    }

    const browser = (running as Running).browser();
    await browser.signIn(OWNER);
    const agents = JSON.stringify(await (await browser.get("/agents.json")).json());
    expect(agents).toContain('"title":"Messages arrive twice","named":true,"number":6');
    expect(agents).toContain("Working · for octo-owner · last call just now");
    // The session's link is not on the list: it opens only for the Claude account that owns the session (talk.spec.ts).
    expect(agents).not.toContain("https://claude.ai/code/session_abc");
    // The gateway's log, narrowed to that issue, holds the calls made while working on it and the ones about it:
    // the check-in, the two reads after it, and the four check-ins that were refused.
    const log = textOf(await (await browser.get("/settings/gateway?issue=6")).text());
    expect(log).toContain("Calls 7");
    expect(log).toContain("check_in");
    expect(log).toContain("find_issues");
    expect(log).not.toContain("whoami #");
    const narrowed = textOf(await (await browser.get(`/settings/gateway?session=${transport.sessionId}&tool=get_issue&outcome=ok&person=octo-owner&connection=1`)).text());
    expect(narrowed).toContain("Calls 1");
    expect(textOf(await (await browser.get("/settings/gateway?outcome=failed")).text())).toContain("No call matches.");
    expect(textOf(await (await browser.get("/settings/gateway?all=1")).text())).toMatch(/Requests \d+/);

    // A session id from another connection, or one that never was, is a session that is over.
    const bearer = { Authorization: `Bearer ${((await connected("Account B")).keeps.kept as OAuthTokens).access_token}` };
    const other = await post(MCP_PATH, { jsonrpc: "2.0", id: 1, method: "ping" }, { ...bearer, "Mcp-Session-Id": transport.sessionId ?? "" });
    expect(other.status).toBe(404);
  });

  it("narrows the log by person, by connection and by session, and lets a person end only their own connection", async () => {
    const { db } = await console_([issue(1)], undefined, [OWNER, STRANGER]);
    const a = await connected("Account A");
    const b = await connected("Account B");
    const theirs = await connected("Theirs", "registered", STRANGER);
    await call(a.client, "whoami");
    for (let n = 0; n < 2; n += 1) await call(b.client, "whoami");
    for (let n = 0; n < 3; n += 1) await call(theirs.client, "whoami");
    const browser = (running as Running).browser();
    await browser.signIn(OWNER);
    const shows = async (query: string) => /Calls (\d+)/.exec(textOf(await (await browser.get(`/settings/gateway?${query}`)).text()))?.[1];
    expect(await shows("")).toBe("6");
    expect(await shows("person=octo-owner")).toBe("3");
    expect(await shows("person=octo-stranger")).toBe("3");
    expect(await shows("connection=2")).toBe("2");
    expect(await shows("connection=3")).toBe("3");
    expect(await shows(`session=${a.transport.sessionId}`)).toBe("1");
    expect(await shows(`session=${b.transport.sessionId}&person=octo-stranger`)).toBe("0");

    // Every row says where it came from and how long it took.
    const { rows } = await db.query<{ source: string | null; ms: number; session_id: string | null }>("select source, ms, session_id from console.agent_calls where method = 'tools/call' order by id");
    expect(rows.every((row) => /^(::ffff:)?127\.0\.0\.1$|^::1$/.test(row.source ?? ""))).toBe(true);
    expect(rows.every((row) => Number.isInteger(row.ms) && row.ms >= 0)).toBe(true);
    expect(rows.map((row) => row.session_id)).toEqual([a, b, b, theirs, theirs, theirs].map((one) => one.transport.sessionId));
    // The front door writes the address it saw last, and that is the one kept.
    const bearer = { Authorization: `Bearer ${(a.keeps.kept as OAuthTokens).access_token}` };
    await post(MCP_PATH, { jsonrpc: "2.0", id: 1, method: "ping" }, { ...bearer, "X-Forwarded-For": "203.0.113.9, 198.51.100.7" });
    expect((await db.query("select source from console.agent_calls order by id desc limit 1")).rows).toEqual([{ source: "198.51.100.7" }]);

    // The page offers the owner an end to their own connections and not to anyone else's, and the server holds to it.
    const page = await (await browser.get("/settings/gateway")).text();
    expect(page).toContain('action="/settings/connections/1/end"');
    expect(page).toContain('action="/settings/connections/2/end"');
    expect(page).not.toContain('action="/settings/connections/3/end"');
    expect((await browser.post("/settings/connections/3/end", { csrf: csrfOf(page) })).status).toBe(303);
    expect((await call(theirs.client, "whoami")).value).toMatchObject({ connection: "Theirs" });
    expect((await db.query("select 1 from console.audit_log where action = 'agent_connection_ended'")).rows).toEqual([]);
  });

  it("says how long a call took", async () => {
    const { db } = await console_();
    const { client } = await connected();
    // The read of the issue is held up, and the row's time has the wait in it.
    slowed = { sql: "console.github_items", ms: 60 };
    await call(client, "get_issue", { number: 1, comments: false });
    slowed = null;
    await call(client, "whoami");
    const { rows } = await db.query<{ tool: string; ms: number }>("select tool, ms from console.agent_calls where method = 'tools/call' order by id");
    expect(rows.map((row) => row.tool)).toEqual(["get_issue", "whoami"]);
    expect(rows[0]?.ms).toBeGreaterThanOrEqual(55);
    expect(rows[1]?.ms).toBeLessThan(55);
  });

  it("clears out what has ended: spent tokens, approvals nobody finished, and the log past its keep", async () => {
    const { db } = await console_();
    const { client } = await connected();
    await call(client, "whoami");
    const keeps = new Keeps("registered");
    await expect(new Client({ name: "c", version: "1" }).connect(new StreamableHTTPClientTransport(new URL(running?.origin + MCP_PATH), { authProvider: keeps }))).rejects.toBeInstanceOf(UnauthorizedError);
    await answer(keeps.sentTo as URL, "Never finished");
    const count = async (table: string) => Number((await db.query<{ n: string }>(`select count(*) as n from console.${table}`)).rows[0]?.n);
    expect(await count("agent_connections")).toBe(2);
    await sweepDoor(db, new Date(NOON.getTime() + 2 * 86_400_000));
    // The code and the access token have run out; the refresh token has not. The approval nobody finished is gone.
    expect((await db.query("select kind from console.agent_tokens")).rows).toEqual([{ kind: "refresh" }]);
    expect(await count("agent_connections")).toBe(1);
    expect(await count("agent_calls")).toBeGreaterThan(0);
    await sweepDoor(db, new Date(NOON.getTime() + 181 * 86_400_000));
    expect(await count("agent_calls")).toBe(0);
    expect(await count("agent_sessions")).toBe(0);
  });
});

describe("a request that is not the protocol", () => {
  it("answers each with the protocol's own error and logs it", async () => {
    const { db } = await console_();
    const { keeps } = await connected();
    const bearer = { Authorization: `Bearer ${(keeps.kept as OAuthTokens).access_token}` };
    const said = async (body: unknown) => {
      const response = await post(MCP_PATH, body, bearer);
      return [response.status, response.status === 202 ? null : ((await response.json()) as { error?: { code: number } }).error?.code ?? null];
    };
    expect(await said("{not json")).toEqual([400, -32700]);
    expect(await said([{ jsonrpc: "2.0", id: 1, method: "ping" }])).toEqual([400, -32600]);
    expect(await said({ id: 1, method: "ping" })).toEqual([400, -32600]);
    expect(await said({ jsonrpc: "2.0", id: 1, method: "resources/list" })).toEqual([200, -32601]);
    expect(await said({ jsonrpc: "2.0", method: "notifications/cancelled" })).toEqual([202, null]);
    expect(await said({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "whoami", arguments: [] } })).toEqual([200, null]);
    const large = await post(MCP_PATH, JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping", params: { pad: "x".repeat(300_000) } }), bearer);
    expect(large.status).toBe(413);
    // A client that asks for a version the console does not speak is offered the newest it does.
    const hello = await post(MCP_PATH, { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2099-01-01", capabilities: {}, clientInfo: { name: "x", version: "1" } } }, bearer);
    expect(((await hello.json()) as { result: { protocolVersion: string } }).result.protocolVersion).toBe("2025-11-25");
    expect(hello.headers.get("mcp-session-id")).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect((await logged(db, "outcome = 'invalid'")).map((row) => [row.method, row.reason])).toEqual([
      ["unreadable", "not_json"],
      ["unreadable", "not_a_message"],
      ["unreadable", "not_a_message"],
      ["resources/list", "unknown_method"],
      ["tools/call", "not_valid"],
      ["unreadable", "too_large"],
    ]);
    // A method the console does not offer is in the log and is not counted as something that failed: Claude tries one each time it connects.
    const browser = (running as Running).browser();
    await browser.signIn(OWNER);
    expect(textOf(await (await browser.get("/settings/gateway")).text())).toContain("Refused or failed today 5");
  });

  it("answers in JSON, and still writes the row, when the console's own database fails under a call", async () => {
    const { db } = await console_();
    const { keeps, transport } = await connected();
    const bearer = { Authorization: `Bearer ${(keeps.kept as OAuthTokens).access_token}` };
    // The session cannot be looked up.
    failing = "update console.agent_sessions";
    const lost = await post(MCP_PATH, { jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: "whoami", arguments: {} } }, { ...bearer, "Mcp-Session-Id": transport.sessionId ?? "" });
    expect([lost.status, lost.headers.get("content-type"), await lost.json()]).toEqual([500, "application/json", { jsonrpc: "2.0", id: 7, error: { code: -32603, message: "The console could not answer just now. If this was a change, it may not have been made." } }]);
    // Who is calling cannot be looked up.
    failing = "from console.agent_tokens t join";
    const unknown = await post(MCP_PATH, { jsonrpc: "2.0", id: 8, method: "ping" }, bearer);
    expect([unknown.status, await unknown.json()]).toEqual([503, { error: "temporarily_unavailable" }]);
    // The token endpoint cannot read its tokens.
    failing = "update console.agent_tokens";
    const renewed = await fetch(`${running?.origin}/agent/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: (keeps.kept as OAuthTokens).refresh_token ?? "" }).toString(),
    });
    expect([renewed.status, await renewed.json()]).toEqual([503, { error: "temporarily_unavailable" }]);
    failing = null;
    expect((await logged(db, "outcome = 'failed'")).map((row) => [row.method, row.outcome, row.reason, row.label])).toEqual([
      ["tools/call", "failed", "error", "Account A"],
      ["request", "failed", "error", null],
      ["token", "failed", "error", null],
    ]);
    // Nothing was spent by the failure: the same refresh token still renews.
    expect((await post(MCP_PATH, { jsonrpc: "2.0", id: 9, method: "ping" }, bearer)).status).toBe(200);
  });

  it("reads arguments against a tool's shape and lets nothing else through", () => {
    const shape = { number: { type: "integer", description: "n", min: 1 }, note: { type: "string", description: "s", max: 5, optional: true }, sure: { type: "boolean", description: "b", optional: true } } as const;
    expect(parseArguments(shape, { number: 4, note: "hello", sure: false })).toEqual({ number: 4, note: "hello", sure: false });
    expect(parseArguments(shape, { number: 4, note: null })).toEqual({ number: 4 });
    for (const bad of [{ number: 0 }, { number: 1.5 }, { number: 1e12 }, { number: 4, note: "too long" }, { number: 4, sure: "yes" }, { number: 4, __proto__: { x: 1 }, extra: 1 }, "text", [1]]) {
      expect(() => parseArguments(shape, bad)).toThrow();
    }
  });
});

describe("the call log", () => {
  /** Everything kept about the calls of one tool, oldest first. */
  const kept = async (db: Db, where: string) =>
    (
      await db.query<{
        id: number;
        method: string;
        quiet: boolean;
        rpc_id: string | null;
        http_status: number | null;
        client_version: string | null;
        protocol_version: string | null;
        request_bytes: number | null;
        response_bytes: number | null;
        arguments: string | null;
        result: string | null;
        result_bytes: number | null;
        error: string | null;
        user_agent: string | null;
        parts: Record<string, number> | null;
      }>(
        "select c.id, c.method, c.quiet, c.rpc_id, c.http_status, c.client_version, c.protocol_version, c.request_bytes, c.response_bytes, d.arguments, d.result, d.result_bytes, d.error, d.user_agent, d.parts " +
          `from console.agent_calls c left join console.agent_call_details d on d.call_id = c.id where ${where} order by c.id`,
      )
    ).rows;

  it("records what a call sent and what it was answered, with the client, the sizes and the time each part took", async () => {
    const { db } = await console_([issue(6, { title: "Messages arrive twice" })]);
    const { client } = await connected();
    await call(client, "get_issue", { number: 6, comments: false });
    await call(client, "set_priority", { number: 6, priority: "P9" });
    const [read, refused] = await kept(db, "c.method = 'tools/call'");
    expect(JSON.parse(read?.arguments ?? "")).toEqual({ number: 6, comments: false });
    expect(JSON.parse(read?.result ?? "")).toMatchObject({ number: 6, title: "Messages arrive twice" });
    expect(read).toMatchObject({ quiet: false, http_status: 200, client_version: "1.0.0", protocol_version: "2025-11-25", error: null });
    expect(read?.rpc_id).toMatch(/^\d+$/);
    expect(read?.request_bytes).toBeGreaterThan(50);
    expect(read?.response_bytes).toBeGreaterThan(read?.result_bytes ?? Infinity - 1);
    expect(read?.user_agent).toBeTruthy();
    expect(Object.keys(read?.parts ?? {}).sort()).toEqual(["caller", "read", "tool"]);
    // A call the tool turned away keeps the words it was answered with.
    expect(refused?.result).toContain('"priority" is not one of');
    // The handshake is kept too, and marked as what it is.
    const quiet = await kept(db, "c.quiet");
    expect(quiet.map((row) => row.method)).toEqual(expect.arrayContaining(["request", "token", "initialize", "notifications/initialized"]));
    expect(JSON.parse(quiet.find((row) => row.method === "initialize")?.result ?? "")).toEqual({ protocolVersion: "2025-11-25", serverInfo: expect.objectContaining({ name: "frapp-console" }) });
  });

  it("keeps none of what a Hub tool was sent or answered, called or refused", async () => {
    const { db } = await console_();
    const { client } = await connected();
    const asked = await postMessage(db, { githubId: OWNER.id, login: OWNER.login }, { channel: "dev", text: "a question only people should read" }, NOON);
    await client.callTool({ name: "read_channel", arguments: { channel: "dev" } });
    // Refused: this session was started for no message. Its arguments are still logged, blanked.
    await client.callTool({ name: "post_reply", arguments: { message: asked.id, text: "an answer only people should read" } });
    const all = JSON.stringify((await db.query("select c.*, d.* from console.agent_calls c left join console.agent_call_details d on d.call_id = c.id")).rows);
    expect(all).not.toContain("only people should read");
    const [read] = await kept(db, "c.tool = 'read_channel'");
    expect(JSON.parse(read?.result ?? "")).toMatchObject({ channel: "dev", messages: [{ id: asked.id, text: "[not recorded]" }] });
    const [reply] = await kept(db, "c.tool = 'post_reply'");
    expect(JSON.parse(reply?.arguments ?? "")).toEqual({ message: asked.id, text: "[not recorded]" });
  });

  it("never records a token, a code or an Authorization header, whatever a client sends", async () => {
    const { db } = await console_();
    const { client, keeps, back } = await connected();
    const tokens = keeps.kept as OAuthTokens;
    await client.callTool({ name: "whoami", arguments: { authorization: `Bearer ${tokens.access_token}`, note: `my token is Bearer ${tokens.access_token}`, nested: { refresh_token: tokens.refresh_token, cookie: "a=b" } } });
    // The refresh token is traded, so the token endpoint has seen a code and both kinds of token.
    const traded = await fetch(running?.origin + "/agent/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: tokens.refresh_token ?? "", client_id: REGISTERED_CLIENT }) });
    const pair = (await traded.json()) as OAuthTokens;
    const all = JSON.stringify((await db.query("select c.*, d.* from console.agent_calls c left join console.agent_call_details d on d.call_id = c.id")).rows);
    for (const secret of [tokens.access_token, tokens.refresh_token, pair.access_token, pair.refresh_token, back.searchParams.get("code"), keeps.verifier]) {
      expect(secret).toBeTruthy();
      expect(all).not.toContain(secret);
    }
    const [sent] = await kept(db, "c.tool = 'whoami'");
    expect(JSON.parse(sent?.arguments ?? "")).toEqual({ authorization: "[not recorded]", note: "my token is Bearer [not recorded]", nested: { refresh_token: "[not recorded]", cookie: "[not recorded]" } });
    const grants = await kept(db, "c.method = 'token'");
    expect(grants.map((row) => row.arguments)).toEqual(['{"grant_type":"authorization_code"}', '{"grant_type":"refresh_token"}']);
    expect(grants.map((row) => row.result)).toEqual(Array(2).fill('{"token_type":"Bearer","expires_in":3600,"scope":"console"}'));
    expect(withoutSecrets({ code: "x", codes: ["kept"], deep: [{ client_secret: "y" }] })).toEqual({ code: "[not recorded]", codes: ["kept"], deep: [{ client_secret: "[not recorded]" }] });
  });

  it("takes what is shaped like a secret out of words a client wrote, and out of what it was answered", async () => {
    const { db } = await console_([issue(6)]);
    const { client, keeps } = await connected();
    const tokens = keeps.kept as OAuthTokens;
    const browser = (running as Running).browser();
    await browser.signIn(OWNER);
    const cookie = [...browser.cookies].map(([name, value]) => `${name}=${value}`).join("; ");
    const cookieValues = [...browser.cookies.values()];
    // A comment that is refused (the issue is not in the copy) reaches nothing but the log.
    const body = [
      `curl -H "authorization: bearer ${tokens.access_token}" https://example.test`,
      `a bare token ${tokens.access_token} in a sentence`,
      `Cookie: ${cookie}`,
      `https://example.test/back?code=abc123&state=kept&refresh_token=${tokens.refresh_token}`,
    ].join("\n");
    await call(client, "add_comment", { number: 404, body });
    await call(client, "add_comment", { number: 6, body });
    const all = JSON.stringify((await db.query("select c.*, d.* from console.agent_calls c left join console.agent_call_details d on d.call_id = c.id")).rows);
    for (const secret of [tokens.access_token, tokens.refresh_token, ...cookieValues, "abc123"]) {
      expect(secret).toBeTruthy();
      expect(all).not.toContain(secret);
    }
    expect(all).toContain("state=kept");
    // The shapes, one by one; ordinary words and ids are left as they are.
    expect(withoutSecretText("BEARER abcdefgh12345678 and bearer of news")).toBe("Bearer [not recorded] and bearer of news");
    expect(withoutSecretText("Set-Cookie: sid=1; Path=/\nnext line")).toBe("Set-Cookie: [not recorded]\nnext line");
    expect(withoutSecretText("see ?access_token=x.y-z&page=2")).toBe("see ?access_token=[not recorded]&page=2");
    expect(withoutSecretText(`gho_${"a".repeat(36)} github_pat_${"b".repeat(30)}`)).toBe("[not recorded] [not recorded]");
    expect(withoutSecretText(`eyJ${"a".repeat(10)}.${"b".repeat(10)}.${"c".repeat(10)}`)).toBe("[not recorded]");
    expect(withoutSecretText(`${"a".repeat(43)} ${"a".repeat(42)} ${"a".repeat(44)}`)).toBe(`[not recorded] ${"a".repeat(42)} ${"a".repeat(44)}`);
    expect(withoutSecretText("commit 0e96d3099f5c8b48161309f017ae64b75d38a2a1 closes #6836, error code 5")).toBe("commit 0e96d3099f5c8b48161309f017ae64b75d38a2a1 closes #6836, error code 5");
    expect(withoutSecrets({ result: [{ text: "authorization: Basic abc" }] })).toEqual({ result: [{ text: "authorization: [not recorded]" }] });
  });

  it("keeps a client's handshake out of the first view and out of the count of what went wrong", async () => {
    await console_();
    const { client, keeps } = await connected();
    const bearer = { Authorization: `Bearer ${(keeps.kept as OAuthTokens).access_token}` };
    // What Claude does as a matter of course: probes a method the console does not have, and asks for a stream.
    await post(MCP_PATH, { jsonrpc: "2.0", id: 1, method: "server/discover" }, bearer);
    await fetch(running?.origin + MCP_PATH, { headers: bearer });
    await call(client, "whoami");
    await call(client, "set_priority", { number: 1, priority: "P9" });
    await post(MCP_PATH, "{not json", bearer);
    const browser = (running as Running).browser();
    await browser.signIn(OWNER);
    const page = textOf(await (await browser.get("/settings/gateway")).text());
    // Two tool calls and the request that was not JSON; of those, two did not end well.
    expect(page).toContain("Calls 3");
    expect(page).toContain("Calls today 2 Refused or failed today 2");
    for (const hidden of ["initialize", "server/discover", "no such method", "no token", "not a POST"]) expect(page).not.toContain(hidden);
    const everything = textOf(await (await browser.get("/settings/gateway?all=1")).text());
    for (const shown of ["initialize", "server/discover", "Not valid: no such method", "Refused: no token", "Refused: not a POST", "token"]) expect(everything).toContain(shown);
    expect(isQuiet({ method: "tools/call", outcome: "ok" })).toBe(false);
    expect(isQuiet({ method: "request", outcome: "refused", reason: "bad_token" })).toBe(false);
  });

  it("opens a row to everything recorded: under the row, and on a page of its own", async () => {
    const { db } = await console_([issue(6, { title: "Messages arrive twice" }), issue(7)]);
    const { client } = await connected("Paging Account");
    await call(client, "check_in", { issue: 7, state: "working" });
    await call(client, "get_issue", { number: 6, comments: false });
    await call(client, "whoami");
    const id = Number((await db.query<{ id: number }>("select id from console.agent_calls where tool = 'get_issue'")).rows[0]?.id);
    const browser = (running as Running).browser();
    // Signed out, a call's address tells nothing.
    expect((await browser.get(`/settings/gateway/calls/${id}?part=1`)).status).toBe(303);
    await browser.signIn(OWNER);
    const list = await (await browser.get("/settings/gateway")).text();
    expect(list).toContain(`<details class="cl" id="call-${id}" data-call="${id}">`);
    expect(list).toContain(`data-live="/settings/gateway/stream" data-live-last="${id + 1}"`);
    const part = await browser.get(`/settings/gateway/calls/${id}?part=1`);
    const html = await part.text();
    expect(html.startsWith("<div")).toBe(true);
    const text = textOf(html);
    expect(text).toContain("December 4, 2026 at 12:00:00 PM Eastern");
    expect(text).toContain("Paging Account for octo-owner Its calls");
    expect(text).toContain("claude-test 1.0.0 MCP 2025-11-25");
    expect(text).toContain("tools/call get_issue request id");
    expect(text).toContain("#6 while working on #7");
    expect(text).toContain("Done HTTP 200");
    expect(text).toMatch(/Took \d+ ms finding the caller \d+ ms reading the request \d+ ms the tool \d+ ms/);
    expect(text).toMatch(/Size [\d,]+ bytes sent [\d,]+ bytes answered/);
    // What was sent and answered, set out as JSON.
    expect(html).toContain("{\n  &quot;number&quot;: 6,\n  &quot;comments&quot;: false\n}");
    expect(html).toContain("&quot;title&quot;: &quot;Messages arrive twice&quot;");
    // The calls on either side of it in its session, each a link to its own page.
    expect(text).toMatch(/Around it in this session .* check_in .* get_issue .* whoami/);
    expect(html).toContain(`href="/settings/gateway/calls/${id - 1}"`);
    expect(html).toContain(`href="/settings/gateway/calls/${id + 1}"`);
    const own = await browser.get(`/settings/gateway/calls/${id}`);
    expect(own.status).toBe(200);
    expect(textOf(await own.text())).toContain("get_issue");
    expect((await browser.get("/settings/gateway/calls/999999")).status).toBe(404);
    expect((await browser.get("/settings/gateway/calls/999999?part=1")).status).toBe(404);
  });

  it("pages by a cursor, newest first, and keeps the filter on the way to older calls", async () => {
    const { db } = await console_();
    const { caller, session } = { caller: { connectionId: 1, githubId: OWNER.id, login: OWNER.login, label: "Account A" }, session: null };
    await db.query("insert into console.agent_connections (github_id, github_login, label, client_id) values ($1, $2, 'Account A', 'frapp-console')", [OWNER.id, OWNER.login]);
    for (let n = 0; n < 230; n += 1) await record(db, { caller, session, method: "tools/call", tool: n % 2 ? "whoami" : "list_board", outcome: "ok", ms: n, source: null }, new Date(NOON.getTime() + n * 1000));
    const browser = (running as Running).browser();
    await browser.signIn(OWNER);
    const rowsOf = (html: string) => [...html.matchAll(/data-call="(\d+)"/g)].map((match) => Number(match[1]));
    const first = await (await browser.get("/settings/gateway?tool=whoami")).text();
    expect(textOf(first)).toContain("Calls 115 The newest 100 of 115");
    expect(rowsOf(first)).toHaveLength(100);
    expect(rowsOf(first)[0]).toBe(230);
    const older = /href="([^"]+before=(\d+)[^"]*)">Older/.exec(first);
    expect(older?.[1]).toBe("/settings/gateway?tool=whoami&amp;before=32#calls");
    const second = await (await browser.get("/settings/gateway?tool=whoami&before=32")).text();
    expect(rowsOf(second)).toEqual([30, 28, 26, 24, 22, 20, 18, 16, 14, 12, 10, 8, 6, 4, 2]);
    // An older page is not live, and offers the way back to the newest.
    expect(second).not.toContain("data-live=");
    expect(second).toContain('href="/settings/gateway?tool=whoami#calls">Newest');
    expect(second).not.toContain(">Older<");
  });

  it("lets an agent read the log: a page of calls by filter, and one call in full", async () => {
    await console_([issue(6), issue(7)]);
    const a = await connected("Account A");
    const b = await connected("Account B");
    await call(a.client, "get_issue", { number: 6, comments: false });
    await call(a.client, "set_priority", { number: 6, priority: "P9" });
    await call(b.client, "get_issue", { number: 7, comments: false });
    type Listed = { calls: { id: number; tool: string | null; method: string; connection: string; issue: number | null; outcome: string; console_url: string }[]; next_before: number | null };
    const list = async (args: Record<string, unknown>) => (await call(b.client, "list_calls", args)).value as unknown as Listed;
    const all = await list({});
    // Newest first; the handshake is not in it, and the reading of the log is.
    expect(all.calls.map((one) => [one.connection, one.tool])).toEqual([
      ["Account B", "get_issue"],
      ["Account A", "set_priority"],
      ["Account A", "get_issue"],
    ]);
    expect((await list({ connection: "Account A" })).calls.map((one) => one.tool)).toEqual(["set_priority", "get_issue"]);
    expect((await list({ issue: 7 })).calls.map((one) => one.connection)).toEqual(["Account B"]);
    expect((await list({ outcome: "invalid" })).calls.map((one) => one.tool)).toEqual(["set_priority"]);
    expect((await list({ tool: "get_issue", person: "octo-owner", session: a.transport.sessionId })).calls).toHaveLength(1);
    expect((await list({ since: new Date(NOON.getTime() + 60_000).toISOString() })).calls).toEqual([]);
    expect((await list({ everything: true })).calls.some((one) => one.method === "initialize")).toBe(true);
    const page = await list({ tool: "get_issue", limit: 1 });
    expect(page.calls.map((one) => one.issue)).toEqual([7]);
    expect((await list({ tool: "get_issue", limit: 1, before: page.next_before })).calls.map((one) => one.issue)).toEqual([6]);
    expect((await call(b.client, "list_calls", { since: "last tuesday" })).text).toBe('"since" is not a date and time.');

    const read = all.calls[2];
    expect(read?.console_url).toBe(`${running?.origin}/settings/gateway/calls/${read?.id}`);
    const one = (await call(b.client, "get_call", { id: read?.id })).value as { arguments: { value: unknown; cut: boolean }; result: { value: { number: number } }; after: { tool: string }[]; ms_by_part: Record<string, number>; detail_kept: boolean };
    expect(one).toMatchObject({ tool: "get_issue", issue: 6, outcome: "ok", connection: "Account A", detail_kept: true });
    expect(one.arguments).toMatchObject({ value: { number: 6, comments: false }, cut: false });
    expect(one.result.value.number).toBe(6);
    expect(one.after.map((next) => next.tool)).toEqual(["set_priority"]);
    expect(one.ms_by_part).toHaveProperty("tool");
    expect((await call(b.client, "get_call", { id: 999_999 })).text).toBe("The log has no call 999999.");
  });

  it("tells an open page of a call as it is made, and of the ones it missed while away", async () => {
    const { db } = await console_([issue(6)]);
    const { client } = await connected();
    await call(client, "whoami");
    const browser = (running as Running).browser();
    // Signed out, there is no stream.
    expect((await browser.get("/settings/gateway/stream")).status).toBe(303);
    await browser.signIn(OWNER);
    const listen = async (query: string, headers: Record<string, string> = {}) => {
      const response = await fetch(`${running?.origin}/settings/gateway/stream${query}`, { headers: { Cookie: [...browser.cookies].map(([name, value]) => `${name}=${value}`).join("; "), ...headers } });
      const reader = (response.body as ReadableStream<Uint8Array>).getReader();
      let text = "";
      return {
        response,
        /** Reads until the stream has sent this many calls, and returns them. */
        async calls(n: number) {
          const found = () => [...text.matchAll(/id: (\d+)\nevent: call\ndata: (.*)\n\n/g)].map((match) => ({ eventId: Number(match[1]), ...(JSON.parse(match[2] as string) as { id: number; tool: string | null; refused: boolean; html: string | null }) }));
          while (found().length < n) {
            const { value, done } = await reader.read();
            if (done) break;
            text += new TextDecoder().decode(value);
          }
          return found();
        },
        close: () => reader.cancel(),
      };
    };
    const all = await listen("");
    expect(all.response.headers.get("content-type")).toBe("text/event-stream; charset=utf-8");
    expect(all.response.headers.get("content-security-policy")).toContain("default-src 'none'");
    const narrowed = await listen("?tool=get_issue");
    await call(client, "get_issue", { number: 6, comments: false });
    await call(client, "set_priority", { number: 6, priority: "P9" });
    const [read, refused] = await all.calls(2);
    const id = Number((await db.query<{ id: number }>("select id from console.agent_calls where tool = 'get_issue'")).rows[0]?.id);
    expect(read).toMatchObject({ eventId: id, id, tool: "get_issue", refused: false });
    expect(read?.html).toContain(`<details class="cl" id="call-${id}" data-call="${id}">`);
    expect(refused).toMatchObject({ tool: "set_priority", refused: true });
    // A page with a filter is sent every call's numbers, and the row only of a call that passes its filter.
    expect((await narrowed.calls(2)).map((one) => one.html !== null)).toEqual([true, false]);
    await all.close();
    await narrowed.close();
    // A browser that comes back says the last call it saw, and is sent what came after it.
    const back = await listen("?after=0", { "Last-Event-ID": String(id) });
    expect((await back.calls(1)).map((one) => one.tool)).toEqual(["set_priority"]);
    await back.close();
    // A page that starts says the newest call there was when it was read.
    const started = await listen(`?after=${id - 1}`);
    expect((await started.calls(2)).map((one) => one.tool)).toEqual(["get_issue", "set_priority"]);
    await started.close();
  });

  it("starts a page's stream after the newest call of all, so a filter far back neither reloads the page nor counts a call twice", async () => {
    const { db } = await console_();
    const caller = { connectionId: 1, githubId: OWNER.id, login: OWNER.login, label: "Account A" };
    await db.query("insert into console.agent_connections (github_id, github_login, label, client_id) values ($1, $2, 'Account A', 'frapp-console')", [OWNER.id, OWNER.login]);
    const make = (tool: string, n: number) => record(db, { caller, session: null, method: "tools/call", tool, outcome: "ok", ms: 1, source: null }, new Date(NOON.getTime() + n * 1000));
    await make("get_issue", 0);
    for (let n = 1; n <= 230; n += 1) await make("whoami", n);
    const browser = (running as Running).browser();
    await browser.signIn(OWNER);
    // The newest row each of these shows is 230 calls back, or there is none; the stream still starts at the newest call.
    for (const filter of ["?tool=get_issue", "?tool=close_issue", "?outcome=failed"]) {
      const page = await (await browser.get(`/settings/gateway${filter}`)).text();
      expect(page).toContain('data-live-last="231"');
    }
    const cookies = { Cookie: [...browser.cookies].map(([name, value]) => `${name}=${value}`).join("; ") };
    const read = async (after: number) => {
      const response = await fetch(`${running?.origin}/settings/gateway/stream?tool=get_issue&after=${after}`, { headers: cookies });
      const reader = (response.body as ReadableStream<Uint8Array>).getReader();
      let text = "";
      // The retry line comes first; what was missed comes in the next write.
      while (!/event: /.test(text)) {
        const turn = await Promise.race([reader.read(), new Promise<null>((done) => setTimeout(() => done(null), 300))]);
        if (turn === null || turn.done) break;
        text += new TextDecoder().decode(turn.value);
      }
      await reader.cancel();
      return text;
    };
    // From the newest call there is nothing to catch up on: no reload, and no call sent to be counted again.
    expect(await read(231)).not.toMatch(/event: /);
    // Only a page that really was away for more than is sent one by one is told to load again, and it then starts from the newest.
    expect(await read(1)).toContain("event: reload");
  });

  it("sends what a page missed ahead of what is published while that is read, and writes rows in the order of their ids", async () => {
    const live = createLive();
    const written: string[] = [];
    const response = { writableLength: 0, writeHead() {}, write: (text: string) => written.push(text), end() {}, on() {} };
    let caughtUp: (events: { event: string; data: unknown; id: number }[]) => void = () => {};
    live.stream<number>({ on() {} } as never, response as never, {
      topic: "t",
      headers: {},
      render: (id) => [{ event: "call", data: { id }, id }],
      first: () => new Promise((done) => (caughtUp = done)),
    });
    // Published before the catch-up has been read: held, not lost, and sent after it.
    live.publish("t", 3);
    expect(written.join("")).not.toContain("event:");
    caughtUp([{ event: "call", data: { id: 2 }, id: 2 }, { event: "call", data: { id: 3 }, id: 3 }]);
    await new Promise((done) => setImmediate(done));
    live.publish("t", 4);
    expect([...written.join("").matchAll(/id: (\d+)/g)].map((match) => match[1])).toEqual(["2", "3", "3", "4"]);
    live.close();
    // Calls recorded at the same moment are told to the pages in the order of their ids.
    const { db } = await console_();
    const browser = (running as Running).browser();
    await browser.signIn(OWNER);
    const stream = await fetch(`${running?.origin}/settings/gateway/stream?all=1`, { headers: { Cookie: [...browser.cookies].map(([name, value]) => `${name}=${value}`).join("; ") } });
    const reader = (stream.body as ReadableStream<Uint8Array>).getReader();
    await Promise.all(Array.from({ length: 12 }, () => fetch(running?.origin + MCP_PATH, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })));
    let text = "";
    while ([...text.matchAll(/event: call/g)].length < 12) {
      const { value, done } = await reader.read();
      if (done) break;
      text += new TextDecoder().decode(value);
    }
    await reader.cancel();
    const ids = [...text.matchAll(/id: (\d+)/g)].map((match) => Number(match[1]));
    expect(ids).toHaveLength(12);
    expect(ids).toEqual([...ids].sort((a, b) => a - b));
    expect(Number((await db.query<{ n: number }>("select count(*)::int as n from console.agent_calls")).rows[0]?.n)).toBe(12);
  });

  it("removes what a call sent and was answered at the end of its keep, and the row at the end of its own", async () => {
    const { db } = await console_();
    const { client } = await connected();
    await call(client, "whoami");
    const count = async (table: string) => Number((await db.query<{ n: string }>(`select count(*) as n from console.${table}`)).rows[0]?.n);
    const rows = await count("agent_calls");
    expect(await count("agent_call_details")).toBeGreaterThan(0);
    await sweepCalls(db, new Date(NOON.getTime() + 29 * 86_400_000));
    expect(await count("agent_call_details")).toBeGreaterThan(0);
    await sweepCalls(db, new Date(NOON.getTime() + 31 * 86_400_000));
    expect(await count("agent_call_details")).toBe(0);
    expect(await count("agent_calls")).toBe(rows);
    // The opened row then says why there is nothing more, and the tool says the same.
    const id = Number((await db.query<{ id: number }>("select id from console.agent_calls where tool = 'whoami'")).rows[0]?.id);
    const browser = (running as Running).browser();
    await browser.signIn(OWNER);
    expect(textOf(await (await browser.get(`/settings/gateway/calls/${id}?part=1`)).text())).toContain("What a call sent and was answered is kept 30 days.");
    expect((await call(client, "get_call", { id })).value).toMatchObject({ detail_kept: false, arguments: { value: null } });
    // Never more than the newest so many, however fast they come.
    const later = new Date(NOON.getTime() + 32 * 86_400_000);
    await db.query("insert into console.agent_calls (at, method, outcome) select $1, 'tools/call', 'ok' from generate_series(1, $2::int)", [later, DETAILS_KEPT_MOST + 40]);
    await db.query("insert into console.agent_call_details (call_id, at, arguments) select id, at, '{}' from console.agent_calls where at = $1", [later]);
    await sweepCalls(db, later);
    expect(await count("agent_call_details")).toBe(DETAILS_KEPT_MOST);
    const oldest = (await db.query<{ id: number; lowest: number }>("select (select min(call_id) from console.agent_call_details) as id, (select min(id) from console.agent_calls where at = $1) as lowest", [later])).rows[0];
    expect(Number(oldest?.id)).toBe(Number(oldest?.lowest) + 40);
  });
});

describe("pages that update by themselves", () => {
  const stream = async (areas: string, account = OWNER) => {
    const browser = (running as Running).browser();
    await browser.signIn(account);
    return { browser, live: await listen((running as Running).origin, browser, `/live?areas=${areas}`) };
  };

  it("tells an open Agents page of a check-in within two seconds, and nothing of a read or a refused call", async () => {
    await console_([issue(6)]);
    const { client } = await connected();
    const { live } = await stream("agents");
    expect(live.response.headers.get("content-type")).toBe("text/event-stream; charset=utf-8");
    const other = await stream("pulls");
    // What signing in took, as forms, is not this test's.
    await live.drop();
    await other.live.drop();
    await call(client, "get_issue", { number: 6, comments: false });
    // Refused: no such priority.
    expect((await call(client, "set_priority", { number: 6, priority: "P9" })).isError).toBe(true);
    const asked = performance.now();
    await call(client, "check_in", { issue: 6, state: "working" });
    const heard = await live.next("changed");
    // The first word the page hears is the check-in's: the read and the refusal said nothing.
    expect(heard?.data).toEqual({ areas: ["agents"], issue: 6 });
    expect((heard?.at ?? Infinity) - asked).toBeLessThan(2_000);
    // A page that shows only pull requests is not told.
    expect(await other.live.next("changed", 300)).toBeNull();
    await live.close();
    await other.live.close();
  });

  it("names the facts a write changed to a React page's stream: a comment's item and its lists but not Agents, a state's every list (#7186)", async () => {
    await console_([issue(6)]);
    const { client } = await connected();
    const browser = (running as Running).browser();
    await browser.signIn(OWNER);
    const facts = await listen((running as Running).origin, browser, "/live?facts=issues,agents,nonsense");
    const { live: areas } = await stream("issues");
    await facts.drop();
    await areas.drop();
    await call(client, "add_comment", { number: 6, text: "A comment." });
    // A comment moves its row in the issues list but nothing Agents shows: the React pages hear that list and the item.
    expect((await facts.next("changed"))?.data).toEqual({ facts: ["issues", "issue:6"] });
    expect((await areas.next("changed"))?.data).toEqual({ areas: ["issues"], issue: 6 });
    await call(client, "set_priority", { number: 6, priority: "P1" });
    // A priority changes Agents' words too: every list it names, then the item.
    expect((await facts.next("changed"))?.data).toEqual({ facts: ["issues", "agents", "issue:6"] });
    // A change the page lists nothing of, on no item, is not sent.
    await call(client, "add_lesson", { what_happened: "Something happened here.", do_next: "Do this next time instead.", area: "dx" });
    expect(await facts.next("changed", 300)).toBeNull();
    await facts.close();
    await areas.close();
  });

  it("tells a page of a person's change made from another tab, and of a new agent session", async () => {
    await console_([issue(6)]);
    const { live } = await stream("agents");
    await connected();
    // Connecting is a person's yes in the browser, then the client's `initialize`: a new session on the Agents page.
    expect((await live.next("changed"))?.data).toMatchObject({ areas: ["agents"] });
    expect((await live.next("changed"))?.data).toEqual({ areas: ["agents"] });
    await live.drop();
    const browser = (running as Running).browser();
    await browser.signIn(OWNER);
    const page = await (await browser.get("/settings/gateway")).text();
    expect((await browser.post("/settings/connections/1/end", { csrf: csrfOf(page) })).status).toBe(303);
    expect((await live.next("changed"))?.data).toMatchObject({ areas: ["agents"] });
    // A form the console refuses changed nothing.
    expect((await browser.post("/settings/connections/1/end", { csrf: "wrong" })).status).toBe(403);
    expect(await live.next("changed", 300)).toBeNull();
    await live.close();
  });

  it("is for a signed-in person on the allowlist only, read again for every word sent", async () => {
    const second = { id: 5151, login: "octo-second" };
    const allowlist = [OWNER, second];
    await console_([issue(6)], undefined, allowlist);
    // The other person's agent keeps calling after the one watching leaves the allowlist.
    const { client } = await connected("Account B", "registered", second);
    const signedOut = await fetch(`${running?.origin}/live?areas=agents`, { redirect: "manual" });
    expect(signedOut.status).toBe(303);
    const { live } = await stream("agents");
    await call(client, "check_in", { issue: 6, state: "working" });
    expect(await live.next("changed")).not.toBeNull();
    allowlist.splice(0, 1);
    expect((await call(client, "check_in", { issue: 6, state: "done" })).isError).toBe(false);
    expect(await live.next("changed", 300)).toBeNull();
    await live.close();
  });

  it("drops what Work kept when an agent posts a plan, so the next load shows its card to review (#7177, #7420)", async () => {
    await console_([issue(6)], undefined, [OWNER], 60_000);
    const { client } = await connected();
    const browser = (running as Running).browser();
    await browser.signIn(OWNER);
    const cards = async () => ((await (await browser.get("/work.json")).json()) as WorkData).sections.flatMap((section) => section.rows).filter((row) => row.button?.kind === "review").length;
    expect(await cards()).toBe(0);
    // Kept: a second read with nothing announced reads only the session (#7180: Work is a React page's JSON read).
    const kept = await browser.get("/work.json");
    expect(Number(/"(\d+) queries/.exec(kept.headers.get("server-timing") ?? "")?.[1])).toBeLessThanOrEqual(1);
    expect((await call(client, "post_plan", { issue: 6, plan: "Change the one line." })).isError).toBe(false);
    expect(await cards()).toBe(1);
  });

  it("marks a page fetched by address as live, and not one that sits under a dialog", async () => {
    await console_([issue(6)]);
    const browser = (running as Running).browser();
    await browser.signIn(OWNER);
    // Issues' list, Pull requests and Agents are React pages (#7181, #7182, #7402); an issue's own page is still the server's.
    expect(await (await browser.get("/issues/6")).text()).toContain('<main class="pane" data-live-areas="');
    // Under a dialog, a form is being filled in. (A form's answer is in playbook.spec.ts.)
    expect(await (await browser.get("/issues/new")).text()).not.toContain("data-live-areas");
  });
});
