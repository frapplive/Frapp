import { afterEach, describe, expect, it } from "vitest";

import { checkInput, connectionKey, createConnections, NotConnected, sentryLookup, testCall, vercelLookup, type ConnectionInput } from "./connections.js";
import type { Db } from "./db.js";
import { OWNER, start, STRANGER, testDatabase, textOf, type Running } from "./testing/harness.js";
import type { ConnectAnswer, ConnectData, HealthData, SpeedData } from "../web/routes.js";

/** Made-up keys in the providers' shapes, built here so the repository's secret scan does not take them for real ones. */
const SENTRY_KEY = "c0ffee42".repeat(8);
const SENTRY_SECRET = "5ec2e7aa".repeat(8);
const POSTHOG_KEY = `phx_${"Zq7".repeat(14)}`;
const VERCEL_KEY = `vtest${"Kq9".repeat(8)}`;
const VERCEL_QUERY = "https://api.vercel.com/v2/observability/query?teamId=team_j9XLIANou5EpvALrr4bM9Nee";
const KEY = connectionKey("a private key for tests");
const NOON = new Date("2026-12-06T17:00:00Z");

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const ALL_PROJECTS = [{ slug: "frapp-api" }, { slug: "frapp-web" }, { slug: "frapp-mobile" }];

/** Sentry, PostHog and Vercel as the console calls them: a key is good when it is the one given here. */
function providers(answers: { sentry?: (key: string) => Response; posthog?: (key: string) => Response; vercel?: (key: string) => Response; reads?: (url: URL) => Response | null } = {}) {
  const calls: { url: string; auth: string; redirect: RequestRedirect | undefined; method?: string; body?: string }[] = [];
  const answer = (url: URL, init?: RequestInit): Response | null => {
    const auth = new Headers(init?.headers).get("authorization") ?? "";
    const key = auth.replace(/^Bearer /, "");
    if (url.href === "https://sentry.io/api/0/organizations/frapp-live/projects/") {
      calls.push({ url: url.href, auth, redirect: init?.redirect });
      return answers.sentry ? answers.sentry(key) : key === SENTRY_KEY ? json(200, ALL_PROJECTS) : json(401, { detail: "Invalid token" });
    }
    if (url.pathname === "/api/projects/" && (url.hostname === "us.posthog.com" || url.hostname === "eu.posthog.com")) {
      calls.push({ url: url.href, auth, redirect: init?.redirect });
      return answers.posthog ? answers.posthog(key) : key === POSTHOG_KEY ? json(200, { results: [{ id: 1, name: "Frapp" }] }) : json(401, { detail: "Invalid key" });
    }
    // The reads the agents' read tools need, which a passing test also tries (#7762): each answers unless a test says otherwise.
    const read = /\/(stats_v2|issues|events\/latest|query)\/$/.test(url.pathname) ? (answers.reads?.(url) ?? (url.pathname.endsWith("/issues/") ? json(200, [{ id: "6001" }]) : json(200, {}))) : null;
    if (read) return read;
    if (url.href === VERCEL_QUERY && init?.method === "POST") {
      calls.push({ url: url.href, auth, redirect: init.redirect, method: init.method, body: String(init.body) });
      return answers.vercel ? answers.vercel(key) : key === VERCEL_KEY ? json(200, { data: [], summary: [] }) : json(403, { error: { code: "forbidden" } });
    }
    return null;
  };
  const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    const found = answer(url, init);
    if (!found) throw new Error(`unexpected request to ${url.href}`);
    return found;
  }) as typeof fetch;
  return { calls, answer, fetchImpl };
}

const sentryInput = (key = SENTRY_KEY, extra: string | null = null): ConnectionInput => ({ key, extra, host: null });

const open: Db[] = [];
let running: Running | null = null;
afterEach(async () => {
  await running?.stop();
  running = null;
  for (const db of open.splice(0)) await db.close();
});
const database = async () => {
  const db = await testDatabase();
  open.push(db);
  return db;
};

describe("a provider key", () => {
  it("is refused before any call when it is not in the provider's shape", () => {
    expect(() => checkInput("sentry", sentryInput("not a token"))).toThrow(NotConnected);
    expect(() => checkInput("sentry", sentryInput(SENTRY_KEY, "short"))).toThrow(/client secret/);
    expect(() => checkInput("posthog", { key: SENTRY_KEY, extra: null, host: "us.posthog.com" })).toThrow(/phx_/);
    expect(() => checkInput("posthog", { key: POSTHOG_KEY, extra: null, host: null })).toThrow(/region/);
    expect(checkInput("posthog", { key: ` ${POSTHOG_KEY} `, extra: "ignored", host: "eu.posthog.com" })).toEqual({ key: POSTHOG_KEY, extra: null, host: "eu.posthog.com" });
  });

  it("takes a Vercel token loosely, with no client secret and no region", () => {
    expect(checkInput("vercel", { key: ` ${VERCEL_KEY} `, extra: "ignored", host: "us.posthog.com" })).toEqual({ key: VERCEL_KEY, extra: null, host: null });
    expect(() => checkInput("vercel", { key: "too short", extra: null, host: null })).toThrow(/not a Vercel token/);
    expect(() => checkInput("vercel", { key: `${VERCEL_KEY} more`, extra: null, host: null })).toThrow(NotConnected);
  });

  it("tests a Vercel token with the speed reader's own query, to api.vercel.com alone", async () => {
    const { calls, fetchImpl } = providers();
    expect(await testCall("vercel", { key: VERCEL_KEY, extra: null, host: null }, fetchImpl, NOON)).toEqual({ ok: true, found: "Reads frapp-web" });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ url: VERCEL_QUERY, auth: `Bearer ${VERCEL_KEY}`, redirect: "error", method: "POST" });
    expect(JSON.parse(calls[0]?.body ?? "{}")).toMatchObject({ metric: "vercel.function_invocation.count", aggregation: "sum", filter: "request_hostname eq 'app.frapp.live'", scope: { projectIds: ["prj_xkn32taKrJCgYRZoN6pZRfGfPT9T"] } });

    const vercel = { key: `${"x".repeat(23)}1`, extra: null, host: null };
    expect(await testCall("vercel", vercel, fetchImpl)).toEqual({ ok: false, reason: "Vercel refused the token (HTTP 403). Make it again with its scope set to the Frapp team." });
    expect(await testCall("vercel", vercel, providers({ vercel: () => json(401, {}) }).fetchImpl)).toEqual({ ok: false, reason: expect.stringMatching(/Vercel did not take the key \(HTTP 401\)/) });
    expect(await testCall("vercel", vercel, providers({ vercel: () => json(200, { error: "x" }) }).fetchImpl)).toEqual({ ok: false, reason: expect.stringMatching(/answer had no rows/) });
    const redirected = (async () => {
      throw new TypeError("fetch failed: redirect mode is set to error");
    }) as unknown as typeof fetch;
    const refused = await testCall("vercel", vercel, redirected);
    expect(refused).toEqual({ ok: false, reason: expect.stringMatching(/Vercel could not be reached/) });
    // No reason ever carries the token.
    for (const tested of [refused]) expect(JSON.stringify(tested)).not.toContain(vercel.key);
  });

  it("is tested with one read call that follows no redirect, then the read tools' reads", async () => {
    const { calls, fetchImpl } = providers();
    expect(await testCall("sentry", sentryInput(), fetchImpl)).toEqual({ ok: true, found: "Sees frapp-api, frapp-web, frapp-mobile; reads errors, events and volume" });
    expect(calls).toEqual([{ url: "https://sentry.io/api/0/organizations/frapp-live/projects/", auth: `Bearer ${SENTRY_KEY}`, redirect: "error" }]);
    expect(await testCall("posthog", { key: POSTHOG_KEY, extra: null, host: "eu.posthog.com" }, fetchImpl)).toEqual({ ok: true, found: "Sees Frapp; runs queries" });
    expect(calls[1]?.url).toBe("https://eu.posthog.com/api/projects/");
  });

  it("says what the read tools can't read with a key that passed, and keeps it (#7762)", async () => {
    const refused = providers({ reads: (url) => (url.pathname.endsWith("/stats_v2/") || url.pathname.endsWith("/query/") ? json(403, {}) : url.pathname.endsWith("/latest/") ? json(404, {}) : null) });
    expect(await testCall("sentry", sentryInput(), refused.fetchImpl)).toEqual({
      ok: true,
      found: "Sees frapp-api, frapp-web, frapp-mobile; can't read volume (HTTP 403): give it Organization: Read; can't read events (HTTP 404)",
    });
    expect(await testCall("posthog", { key: POSTHOG_KEY, extra: null, host: "us.posthog.com" }, refused.fetchImpl)).toEqual({ ok: true, found: "Sees Frapp; can't run queries (HTTP 403): give it query:read" });
  });

  it("fails its test with the provider's answer: a refused key, a missing project, a redirect", async () => {
    expect(await testCall("sentry", sentryInput(`${"0".repeat(63)}1`), providers().fetchImpl)).toEqual({ ok: false, reason: expect.stringMatching(/did not take the key \(HTTP 401\)/) });
    const missing = providers({ sentry: () => json(200, [{ slug: "frapp-api" }]) });
    expect(await testCall("sentry", sentryInput(), missing.fetchImpl)).toEqual({ ok: false, reason: expect.stringMatching(/can't see frapp-web, frapp-mobile/) });
    const forbidden = providers({ posthog: () => json(403, {}) });
    expect(await testCall("posthog", { key: POSTHOG_KEY, extra: null, host: "us.posthog.com" }, forbidden.fetchImpl)).toEqual({ ok: false, reason: "PostHog refused the key. Give it organization:read, user:read, project:read and query:read." });
    const sentryForbidden = providers({ sentry: () => json(403, {}) });
    expect(await testCall("sentry", sentryInput(), sentryForbidden.fetchImpl)).toEqual({ ok: false, reason: "Sentry refused the key (HTTP 403). It is missing a permission listed in step 1." });
    // fetch with redirect "error" rejects on a redirect: the key never follows it.
    const redirected = (async () => {
      throw new TypeError("fetch failed: redirect mode is set to error");
    }) as unknown as typeof fetch;
    expect(await testCall("sentry", sentryInput(), redirected)).toEqual({ ok: false, reason: expect.stringMatching(/could not be reached \(TypeError\): .*a redirect the console refused to follow/) });
  });

  it("is kept sealed only after a passing test, opens again, and does not open on the other provider's row", async () => {
    const db = await database();
    const { fetchImpl } = providers();
    const connections = createConnections({ db, key: () => KEY, fetchImpl, now: () => NOON });
    expect(await connections.connect(OWNER_ACTOR, "sentry", sentryInput(`${"0".repeat(63)}1`))).toMatchObject({ ok: false });
    expect((await db.query("select * from console.provider_keys")).rows).toEqual([]);

    expect(await connections.connect(OWNER_ACTOR, "sentry", sentryInput(SENTRY_KEY, SENTRY_SECRET))).toMatchObject({ ok: true });
    const [row] = (await db.query<{ key_sealed: Uint8Array; hint: string; set_by_login: string }>("select key_sealed, hint, set_by_login from console.provider_keys")).rows;
    expect(row?.hint).toBe(SENTRY_KEY.slice(-4));
    expect(Buffer.from(row?.key_sealed ?? []).toString("latin1")).not.toContain(SENTRY_KEY);
    expect(await connections.read("sentry")).toEqual({ key: SENTRY_KEY, extra: SENTRY_SECRET, host: null });
    expect((await connections.status()).get("sentry")).toMatchObject({ hint: SENTRY_KEY.slice(-4), setBy: OWNER.login, readable: true, extra: true });

    // Moved to the other provider's row, it does not open.
    await db.query("update console.provider_keys set provider = 'posthog', host = 'us.posthog.com' where provider = 'sentry'");
    expect(await connections.read("posthog")).toBeNull();
    expect((await connections.status()).get("posthog")).toMatchObject({ readable: false });
    // Nor with another App key.
    await db.query("update console.provider_keys set provider = 'sentry', host = null");
    const other = createConnections({ db, key: () => connectionKey("another private key"), fetchImpl });
    expect(await other.read("sentry")).toBeNull();
    expect(await other.retest("sentry")).toEqual({ ok: false, reason: expect.stringMatching(/can no longer be read/) });
  });

  it("can't be kept while the console holds no key to seal with", async () => {
    const db = await database();
    const connections = createConnections({ db, key: () => null, fetchImpl: providers().fetchImpl });
    expect(connections.canStore()).toBe(false);
    await expect(connections.connect(OWNER_ACTOR, "sentry", sentryInput())).rejects.toThrow(/connected to GitHub/);
  });

  it("is what the Sentry reader runs on before Infisical's, which stays the fallback", async () => {
    const db = await database();
    const connections = createConnections({ db, key: () => KEY, fetchImpl: providers().fetchImpl, now: () => NOON });
    const infisical = { apiToken: "from-infisical", clientSecret: "infisical-secret" };
    const fallback = async () => infisical;
    const down = async (): Promise<never> => {
      throw new Error("Secret Manager answered HTTP 403 for SENTRY_API_TOKEN in console-test.");
    };
    expect(await sentryLookup(connections, fallback, null)).toEqual({ use: infisical, source: "infisical" });
    expect(await sentryLookup(connections, async () => null, "infisical")).toEqual({ stop: true, blocked: null });

    // A kept key comes first. Without a client secret of its own, Infisical's keeps an existing webhook accepted.
    await connections.connect(OWNER_ACTOR, "sentry", sentryInput());
    expect(await sentryLookup(connections, fallback, "infisical")).toEqual({ use: { apiToken: SENTRY_KEY, clientSecret: "infisical-secret" }, source: "console" });
    expect(await sentryLookup(connections, down, "console")).toEqual({ use: { apiToken: SENTRY_KEY, clientSecret: null }, source: "console" });
    await connections.connect(OWNER_ACTOR, "sentry", sentryInput(SENTRY_KEY, SENTRY_SECRET));
    expect(await sentryLookup(connections, fallback, "console")).toEqual({ use: { apiToken: SENTRY_KEY, clientSecret: SENTRY_SECRET }, source: "console" });

    // Disconnected: Infisical's again, and when Infisical can't be read, the reader on the removed key stops.
    await connections.remove("sentry");
    expect(await sentryLookup(connections, fallback, "console")).toEqual({ use: infisical, source: "infisical" });
    expect(await sentryLookup(connections, down, "console")).toEqual({ stop: true, blocked: expect.stringMatching(/HTTP 403/) });
    // A reader already on Infisical's token keeps it through a failed read.
    expect(await sentryLookup(connections, down, "infisical")).toEqual({ keep: true, blocked: expect.stringMatching(/HTTP 403/) });
  });

  it("is the Vercel token speed reads with before Infisical's VERCEL_READ_TOKEN, sealed to Vercel alone", async () => {
    const db = await database();
    const connections = createConnections({ db, key: () => KEY, fetchImpl: providers().fetchImpl, now: () => NOON });
    const fallback = async () => "from-infisical";
    const down = async (): Promise<never> => {
      throw new Error("Secret Manager answered HTTP 403 for VERCEL_READ_TOKEN in console-test.");
    };
    expect(await vercelLookup(connections, fallback, null)).toEqual({ use: "from-infisical", source: "infisical" });
    expect(await vercelLookup(connections, async () => null, "infisical")).toEqual({ stop: true, blocked: null });

    expect(await connections.connect(OWNER_ACTOR, "vercel", { key: VERCEL_KEY, extra: null, host: null })).toEqual({ ok: true, found: "Reads frapp-web", hint: VERCEL_KEY.slice(-4) });
    expect(await vercelLookup(connections, fallback, "infisical")).toEqual({ use: VERCEL_KEY, source: "console" });
    expect(await vercelLookup(connections, down, "console")).toEqual({ use: VERCEL_KEY, source: "console" });

    // Sealed to Vercel: moved to Sentry's row it does not open.
    await db.query("update console.provider_keys set provider = 'sentry' where provider = 'vercel'");
    expect(await connections.read("sentry")).toBeNull();
    await db.query("update console.provider_keys set provider = 'vercel' where provider = 'sentry'");
    expect(await connections.read("vercel")).toEqual({ key: VERCEL_KEY, extra: null, host: null });

    // Disconnected: Infisical's again; when Infisical can't be read, a reader on the removed token stops, one on Infisical's keeps it.
    await connections.remove("vercel");
    expect(await vercelLookup(connections, fallback, "console")).toEqual({ use: "from-infisical", source: "infisical" });
    expect(await vercelLookup(connections, down, "console")).toEqual({ stop: true, blocked: expect.stringMatching(/HTTP 403/) });
    expect(await vercelLookup(connections, down, "infisical")).toEqual({ keep: true, blocked: expect.stringMatching(/HTTP 403/) });
  });

  it("reads as waiting, not unreadable, while the console holds no key to open it with", async () => {
    const db = await database();
    let key: Buffer | null = KEY;
    const connections = createConnections({ db, key: () => key, fetchImpl: providers().fetchImpl, now: () => NOON });
    await connections.connect(OWNER_ACTOR, "sentry", sentryInput());
    key = null;
    expect((await connections.status()).get("sentry")).toMatchObject({ readable: null });
    key = KEY;
    expect((await connections.status()).get("sentry")).toMatchObject({ readable: true });
  });

  it("keeps the stored key when a replacement fails its test", async () => {
    const db = await database();
    const connections = createConnections({ db, key: () => KEY, fetchImpl: providers().fetchImpl, now: () => NOON });
    await connections.connect(OWNER_ACTOR, "sentry", sentryInput());
    expect(await connections.connect(OWNER_ACTOR, "sentry", sentryInput(`${"0".repeat(63)}1`))).toMatchObject({ ok: false });
    expect(await connections.read("sentry")).toEqual({ key: SENTRY_KEY, extra: null, host: null });
  });
});

const OWNER_ACTOR = { githubId: OWNER.id, login: OWNER.login };

async function console_(options: { key?: Buffer | null; source?: "console" | "infisical"; vercelSource?: "console" | "infisical" } = {}) {
  const db = await database();
  const fake = providers();
  let changed = 0;
  const providersChanged: string[] = [];
  running = await start({
    db,
    now: () => NOON,
    allowlist: [OWNER, STRANGER],
    connectionKey: () => (options.key === undefined ? KEY : options.key),
    connectionsChanged: (provider) => {
      changed += 1;
      providersChanged.push(provider);
    },
    fetchFor: fake.answer,
    ...(options.source ? { sentrySource: () => options.source ?? null } : {}),
    ...(options.vercelSource ? { vercelSource: () => options.vercelSource ?? null } : {}),
  });
  const as = async (account: { id: number; login: string }) => {
    const browser = running!.browser();
    await browser.signIn(account);
    const csrf = await browser.csrf();
    const origin = running!.origin;
    return {
      async page(path: string) {
        const response = await browser.get(path);
        const html = await response.text();
        return { status: response.status, html, text: textOf(html), location: response.headers.get("location") };
      },
      /** The dialog's read (#7405): its status, its words as sent, and its body. */
      async dialog(provider: string) {
        const response = await browser.get(`/health/connect.json?provider=${provider}`);
        const raw = await response.text();
        return { status: response.status, raw, body: JSON.parse(raw) as ConnectData & { problem?: string } };
      },
      /** A form as the server pages sent it: redirected when it worked, a message page when refused. */
      async post(path: string, form: Record<string, string>, once = "") {
        const response = await browser.post(path, { csrf, ...(once ? { once } : {}), ...form });
        const html = await response.text();
        return { status: response.status, html, text: textOf(html), location: response.headers.get("location") };
      },
      /** A press as the React dialog sends it, asking in JSON. */
      async press(path: string, form: Record<string, string>, once = "") {
        const response = await browser.post(path, { csrf, ...(once ? { once } : {}), ...form }, { Origin: origin, Accept: "application/json" });
        const raw = await response.text();
        return { status: response.status, raw, body: JSON.parse(raw) as ConnectAnswer & { href?: string; notice?: string; problem?: string; found?: string }, location: response.headers.get("location") };
      },
    };
  };
  return { db, fake, as, changed: () => changed, providersChanged };
}

/** Overview's lines as "label value presses" text, from a read of /health.json (#7183: Health's lines are data). */
const linesOf = (body: string) =>
  (JSON.parse(body) as HealthData).console.lines.map((line) => [line.label, line.value, ...line.actions.map((action) => action.label)].join(" ")).join(" · ");

describe("connecting from Health", () => {
  it("shows Sentry's key and PostHog with Connect for the owner, and the status alone for anyone else", async () => {
    const { as } = await console_();
    const owner = await as(OWNER);
    const health = await owner.page("/health.json");
    expect(linesOf(health.html)).toMatch(/Sentry key Not connected Connect/);
    expect(linesOf(health.html)).toMatch(/PostHog Not connected Connect/);
    expect(health.html).toContain('"href":"/health/connect?provider=posthog"');
    const other = await as(STRANGER);
    const theirs = await other.page("/health.json");
    expect(linesOf(theirs.html)).toMatch(/PostHog Not connected/);
    expect(theirs.html).not.toContain("/health/connect");
    // The dialog's page is the app's for anyone; its read is the owner's alone, and says why to anyone else.
    const page = await other.page("/health/connect?provider=sentry");
    expect([page.status, page.html.includes('<div id="app">')]).toEqual([200, true]);
    const refused = await other.dialog("sentry");
    // A 200 that says why: the browser takes any 403 on a read as signed out (web/api.ts).
    expect([refused.status, refused.body]).toEqual([200, { problem: "Only the owner connects Sentry, PostHog and Vercel." }]);
    expect((await owner.dialog("nonsense")).status).toBe(404);
  });

  it("walks the owner through three steps, keeps a key only once its test passed, and never shows it again", async () => {
    const { db, fake, as, changed } = await console_();
    const owner = await as(OWNER);
    const page = await owner.page("/health/connect?provider=sentry");
    expect([page.status, page.html.includes('<div id="app">')]).toEqual([200, true]);
    const first = await owner.dialog("sentry");
    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({ provider: "sentry", name: "Sentry", stored: null, canStore: true });
    expect(first.body.make.scopes).toEqual(["Issue & Event: Read", "Project: Read", "Organization: Read"]);
    expect(first.body.make.href).toMatch(/^https:\/\//);
    expect(first.body.fields).toMatchObject({ key: { label: "Token" }, extra: { label: "Client secret" }, hosts: null });

    // A wrong key: Sentry's answer, said where it was pasted, the field empty, and nothing kept.
    const wrong = `${"0".repeat(63)}1`;
    const refused = await owner.press("/health/connect", { provider: "sentry", key: wrong, extra: "" });
    expect(refused.status).toBe(422);
    expect(refused.body.problem).toMatch(/Sentry did not take the key \(HTTP 401\)/);
    expect(refused.raw).not.toContain(wrong);
    // The same refusal from a form sent without the app is a page of its own.
    const page422 = await owner.post("/health/connect", { provider: "sentry", key: wrong, extra: "" });
    expect(page422.status).toBe(422);
    expect(page422.text).toMatch(/Sentry did not take the key/);
    expect(page422.html).not.toContain(wrong);
    expect((await db.query("select 1 from console.provider_keys")).rows).toHaveLength(0);
    expect(changed()).toBe(0);

    const kept = await owner.press("/health/connect", { provider: "sentry", key: SENTRY_KEY, extra: SENTRY_SECRET });
    expect(kept.status).toBe(202);
    expect(kept.body).toEqual({ href: "/health/connect?provider=sentry&step=3", notice: "Key tested and kept" });
    expect(kept.location).toBe("/health/connect?provider=sentry&step=3");
    expect(changed()).toBe(1);
    const tested = await owner.dialog("sentry");
    expect(tested.body.stored).toEqual({ hint: SENTRY_KEY.slice(-4), readable: true, host: null, tested: "just now" });
    expect(tested.body.next).toMatch(/show on Health within a minute/);
    const again = await owner.press("/health/connect/test", { provider: "sentry" });
    expect(again.status).toBe(200);
    expect(again.body.notice).toBe("Passed");
    expect(again.body.found).toMatch(/Sees frapp-api, frapp-web, frapp-mobile/);
    expect(fake.calls).toHaveLength(4);

    const health = await owner.page("/health.json");
    expect(linesOf(health.html)).toMatch(new RegExp(`Sentry key Connected in the console: Key …${SENTRY_KEY.slice(-4)}, by ${OWNER.login}, tested just now Replace Disconnect`));
    const audit = (await db.query<{ action: string; detail: unknown }>("select action, detail from console.audit_log where action like 'connection_%'")).rows;
    expect(audit).toEqual([{ action: "connection_set", detail: { provider: "sentry", hint: SENTRY_KEY.slice(-4) } }]);

    // The key, and its secret, are in no read, no answer, no audit row, no log line and no other table.
    const everything = [page.html, first.raw, refused.raw, page422.html, kept.raw, tested.raw, again.raw, health.html, ...running!.logs];
    for (const text of everything) {
      expect(text).not.toContain(SENTRY_KEY);
      expect(text).not.toContain(SENTRY_SECRET);
    }
    const tables = (await db.query<{ name: string }>("select table_name as name from information_schema.tables where table_schema = 'console'")).rows.map((row) => row.name);
    for (const table of tables) {
      const dumped = JSON.stringify((await db.query(`select * from console."${table}"`)).rows);
      expect(dumped, table).not.toContain(SENTRY_KEY);
      expect(dumped, table).not.toContain(SENTRY_SECRET);
    }
  });

  it("connects PostHog in its region, and disconnects it", async () => {
    const { db, fake, as, changed } = await console_();
    const owner = await as(OWNER);
    const first = await owner.dialog("posthog");
    expect(first.body.name).toBe("PostHog");
    expect(first.body.make.scopes.join(" ")).toMatch(/organization:read user:read project:read query:read/);
    expect(first.body.fields.key.label).toBe("Personal API key");
    expect(first.body.fields.hosts?.map((host) => host.value)).toEqual(["us.posthog.com", "eu.posthog.com"]);
    // A form sent without the app is redirected to the test step.
    const kept = await owner.post("/health/connect", { provider: "posthog", key: POSTHOG_KEY, host: "eu.posthog.com" });
    expect([kept.status, kept.location]).toEqual([303, "/health/connect?provider=posthog&step=3&done=provider_connected"]);
    expect(fake.calls[0]?.url).toBe("https://eu.posthog.com/api/projects/");
    expect((await owner.dialog("posthog")).body.stored?.host).toBe("eu.posthog.com");
    expect(linesOf((await owner.page("/health.json")).html)).toMatch(/PostHog Connected in the console/);
    // Another host than PostHog's two is never called.
    const elsewhere = await owner.press("/health/connect", { provider: "posthog", key: POSTHOG_KEY, host: "evil.example.com" });
    expect(elsewhere.body.problem).toMatch(/Pick the region/);
    expect(fake.calls).toHaveLength(1);

    const asked = await owner.dialog("posthog");
    expect(asked.body.disconnect).toMatch(new RegExp(`The key ending …${POSTHOG_KEY.slice(-4)} is removed from the console\\. Nothing in the console reads PostHog yet`));
    expect((await owner.dialog("sentry")).body.disconnect).toBeNull();
    const gone = await owner.press("/health/disconnect", { provider: "posthog" });
    expect([gone.status, gone.body, gone.location]).toEqual([202, { href: "/health", notice: "Key removed" }, "/health"]);
    expect((await db.query("select 1 from console.provider_keys")).rows).toHaveLength(0);
    expect(changed()).toBe(2);
    // Without the app, Disconnect lands on Health with its line.
    expect((await owner.post("/health/disconnect", { provider: "posthog" })).location).toMatch(/^\/health\?done=provider_disconnected/);
    expect((await db.query<{ action: string }>("select action from console.audit_log where action like 'connection_%' order by id")).rows.map((row) => row.action)).toEqual(["connection_set", "connection_removed"]);
  });

  it("says when Sentry is read with Infisical's token, and offers to connect a key here", async () => {
    const { as } = await console_({ source: "infisical" });
    const health = await (await as(OWNER)).page("/health.json");
    expect(linesOf(health.html)).toMatch(/Sentry key From Infisical Connect here/);
    expect(linesOf(health.html)).toMatch(/PostHog Not connected Connect/);
  });

  it("connects Vercel in three steps, from the Speed data line's press, and disconnects it", async () => {
    const { db, fake, as, changed, providersChanged } = await console_();
    const owner = await as(OWNER);
    // No pass has read yet; once one finds no token, the Speed data line offers the owner Connect Vercel.
    await db.query("insert into console.speed_reads (source, env, at, ok, reason) values ('web', 'staging', $1, false, 'VERCEL_READ_TOKEN not stored'), ('api', 'staging', $1, true, null), ('members', 'staging', $1, true, null)", [NOON]);
    const before = await owner.page("/health.json");
    expect(linesOf(before.html)).toMatch(/Vercel key Not connected Connect/);
    expect(linesOf(before.html)).toMatch(/Speed data API \(Sentry\) read just now · Web \(Vercel\) not reading: VERCEL_READ_TOKEN not stored · Members \(Sentry\) read just now Connect Vercel/);
    expect(before.html).toContain('"href":"/health/connect?provider=vercel&step=1"');
    // Anyone else reads the line with nothing to press.
    const theirs = await (await as(STRANGER)).page("/health.json");
    expect(theirs.html).not.toContain("provider=vercel");

    const first = await owner.dialog("vercel");
    expect(first.body.make).toMatchObject({ press: "Create Token", name: "Frapp console speed", scopesLabel: "Scope to give it", scopes: ["Team: Frapp"], href: "https://vercel.com/account/settings/tokens" });
    expect(first.body.make.then).toMatch(/can't be made read only/);
    expect(first.body.fields).toMatchObject({ key: { label: "Token" }, extra: null, hosts: null });

    const wrong = `${"x".repeat(23)}1`;
    const refused = await owner.press("/health/connect", { provider: "vercel", key: wrong });
    expect(refused.status).toBe(422);
    expect(refused.body.problem).toMatch(/Vercel refused the token \(HTTP 403\)/);
    expect(refused.raw).not.toContain(wrong);
    const kept = await owner.press("/health/connect", { provider: "vercel", key: VERCEL_KEY });
    expect(kept.body.href).toBe("/health/connect?provider=vercel&step=3");
    expect(changed()).toBe(1);
    const tested = await owner.dialog("vercel");
    expect(tested.body.stored).toMatchObject({ hint: VERCEL_KEY.slice(-4), readable: true, tested: "just now" });
    expect(tested.body.next).toMatch(/Speed data reads web speed with it within a minute/);
    expect(fake.calls.every((call) => call.url === VERCEL_QUERY && call.redirect === "error")).toBe(true);
    const health = await owner.page("/health.json");
    expect(linesOf(health.html)).toMatch(new RegExp(`Vercel key Connected in the console: Key …${VERCEL_KEY.slice(-4)}, by ${OWNER.login}, tested just now Replace Disconnect`));

    expect(tested.body.disconnect).toMatch(/VERCEL_READ_TOKEN from Infisical, if one is stored, and otherwise web speed stops reading/);
    const gone = await owner.press("/health/disconnect", { provider: "vercel" });
    expect((await db.query("select 1 from console.provider_keys")).rows).toHaveLength(0);
    expect(changed()).toBe(2);
    // Told which provider changed: only Vercel's starts a speed pass at once (main.ts).
    expect(providersChanged).toEqual(["vercel", "vercel"]);
    for (const text of [first.raw, refused.raw, kept.raw, tested.raw, health.html, gone.raw, ...running!.logs]) expect(text).not.toContain(VERCEL_KEY);
  });

  it("offers Connect Vercel on Speed's Web view to the owner alone, with reads kept, so no one is served the owner's press", async () => {
    const db = await database();
    running = await start({ db, now: () => NOON, allowlist: [OWNER, STRANGER], connectionKey: () => KEY, fetchFor: providers().answer, keptMs: 60_000 });
    await db.query("insert into console.speed_reads (source, env, at, ok, reason) values ('web', 'staging', $1, false, 'VERCEL_READ_TOKEN not stored')", [NOON]);
    const read = async (account: { id: number; login: string }) => {
      const browser = running!.browser();
      await browser.signIn(account);
      return (await (await browser.get("/health/speed.json?source=web&env=staging")).json()) as SpeedData;
    };
    expect((await read(OWNER)).emptyAction).toEqual({ label: "Connect Vercel", href: "/health/connect?provider=vercel&step=1", outside: false });
    // Read after the owner's answer was kept: theirs has the words and no press.
    const theirs = await read(STRANGER);
    expect(theirs.empty).toBe("Not reading: VERCEL_READ_TOKEN not stored.");
    expect(theirs.emptyAction).toBeNull();
  });

  it("says when web speed reads with Infisical's VERCEL_READ_TOKEN, and offers to connect a token here", async () => {
    const { as } = await console_({ vercelSource: "infisical" });
    expect(linesOf((await (await as(OWNER)).page("/health.json")).html)).toMatch(/Vercel key From Infisical Connect here/);
  });

  it("refuses anyone but the owner, and keeps nothing", async () => {
    const { db, fake, as } = await console_();
    const other = await as(STRANGER);
    const refused = await other.post("/health/connect", { provider: "sentry", key: SENTRY_KEY });
    expect(refused.status).toBe(403);
    expect(refused.text).toMatch(/Only the owner connects/);
    const asked = await other.press("/health/disconnect", { provider: "sentry" });
    expect([asked.status, asked.body]).toEqual([403, { problem: "Only the owner connects Sentry, PostHog and Vercel." }]);
    expect(fake.calls).toHaveLength(0);
    expect((await db.query("select 1 from console.provider_keys")).rows).toHaveLength(0);
  });

  it("runs one press once: the same press sent twice makes one call", async () => {
    const { fake, as } = await console_();
    const owner = await as(OWNER);
    const once = "connect-sentry-once-0001";
    const first = await owner.press("/health/connect", { provider: "sentry", key: SENTRY_KEY }, once);
    const second = await owner.press("/health/connect", { provider: "sentry", key: SENTRY_KEY }, once);
    expect(first.status).toBe(202);
    expect(second.status).toBeLessThan(400);
    expect(fake.calls).toHaveLength(1);
    // A form sent twice without the app is sent where the first went, marked as already done.
    const form = "connect-sentry-once-0002";
    const a = await owner.post("/health/connect", { provider: "sentry", key: SENTRY_KEY }, form);
    const b = await owner.post("/health/connect", { provider: "sentry", key: SENTRY_KEY }, form);
    expect([a.status, b.status]).toEqual([303, 303]);
    expect(b.location).toBe(`${a.location}&again=1`);
    expect(fake.calls).toHaveLength(2);
  });

  it("says why nothing can be kept while the console holds no key to seal with", async () => {
    const { db, as } = await console_({ key: null });
    const owner = await as(OWNER);
    const asked = await owner.dialog("sentry");
    expect([asked.body.canStore, asked.body.noKey]).toEqual([false, "A key can't be kept until the console is connected to GitHub."]);
    const refused = await owner.press("/health/connect", { provider: "sentry", key: SENTRY_KEY });
    expect(refused.status).toBe(422);
    expect(refused.body.problem).toMatch(/can't be kept until the console is connected to GitHub/);
    expect((await db.query("select 1 from console.provider_keys")).rows).toHaveLength(0);
  });
});
