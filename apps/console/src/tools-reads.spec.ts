import { createHash, randomBytes } from "node:crypto";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { afterEach, describe, expect, it } from "vitest";

import { MCP_PATH } from "./agent-door.js";
import { connectionKey, createConnections } from "./connections.js";
import type { Db } from "./db.js";
import { canonicalOf, gapGroupKey, gapGroups, servedBy, type Gap } from "./gaps.js";
import { BOUNDS, boundedQuery, countRead, ReadRefused, tool, type ToolContext } from "./tool-kit.js";
import { analyticsHogql, contextsOf, crumbOf, crumbsOf, framesOf, hostAndPath, tagsOf, tapMessage, usageRows } from "./tools-reads.js";
import { OWNER, start, testDatabase, type Running } from "./testing/harness.js";
import { READS_SETTINGS_PATH, type SettingsData } from "../web/routes.js";

/**
 * The agents' read tools (#7762), end to end with the official MCP client: Sentry and PostHog answered by a stand-in
 * that also carries what must never reach an agent, the console's own records, the bounds, the owner's switches, and
 * the gaps folded into one row per missing thing.
 */

const NOON = new Date("2026-12-11T17:00:00Z");
const OTHER = { id: 5150, login: "octo-other" };
const KEY = connectionKey("a private key for tests");
const SENTRY_TOKEN = `sntrys_${"b".repeat(40)}`;
const POSTHOG_KEY = `phx_${"c".repeat(40)}`;

const open: Db[] = [];
const clients: Client[] = [];
let running: Running | undefined;
afterEach(async () => {
  await Promise.all(clients.splice(0).map((client) => client.close().catch(() => {})));
  await running?.stop();
  running = undefined;
  await Promise.all(open.splice(0).map((db) => db.close()));
});

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/** What Sentry's API holds, with the parts that must never be copied: a user, a request, breadcrumbs, variables, source lines. */
const ISSUE = {
  id: "6001",
  shortId: "FRAPP-API-3K",
  // As Sentry titles it: the exception's type and its message, which here carries a member's email and a long id.
  title: "TypeError: cannot read 'id' of member@example.com (user 12345678)",
  culprit: "ChatService.send",
  level: "error",
  status: "unresolved",
  substatus: "ongoing",
  project: { slug: "frapp-api", id: "11" },
  firstSeen: "2026-12-10T10:00:00Z",
  lastSeen: "2026-12-11T16:00:00Z",
  count: "42",
  userCount: 7,
  firstRelease: { version: "api@1.2.0" },
  lastRelease: { version: "api@1.2.3" },
};
const EVENT = {
  dateCreated: "2026-12-11T16:00:00Z",
  release: { version: "api@1.2.3" },
  user: { email: "member@example.com", ip_address: "10.0.0.1" },
  tags: [
    { key: "environment", value: "staging" },
    { key: "user.email", value: "member@example.com" },
    { key: "handled", value: "no" },
    { key: "url", value: "https://api.example.com/x?token=abc" },
  ],
  contexts: { device: { model: "iPhone", name: "Sam's iPhone", timezone: "America/New_York" }, user: { email: "member@example.com" } },
  entries: [
    { type: "request", data: { url: "https://api.example.com/chat", headers: [["Authorization", "Bearer x"]] } },
    { type: "breadcrumbs", data: { values: [{ message: "member typed a secret" }] } },
    {
      type: "exception",
      data: {
        values: [
          {
            type: "TypeError",
            value: "cannot read 'id' of member@example.com",
            mechanism: { type: "onunhandledrejection", handled: false },
            stacktrace: {
              frames: [
                { filename: "node:internal/process", function: "processTicks", lineNo: 1, inApp: false, vars: { a: 1 } },
                { filename: "src/chat/chat.service.ts", absPath: "/srv/app/src/chat/chat.service.ts", function: "ChatService.send", lineNo: 88, inApp: true, vars: { password: "hunter2" }, context: [[88, "const id = user.id"]] },
              ],
            },
          },
        ],
      },
    },
  ],
};

/** A phone's hang, with breadcrumbs of every kind, each carrying what must never reach an agent. All made up. */
const PHONE_ISSUE = { ...ISSUE, id: "8001", shortId: "FRAPP-MOBILE-9Z", title: "App Hang Fully Blocked", culprit: "-[RCTTextInputComponentView _setAttributedString:]", project: { slug: "frapp-mobile", id: "13" } };
const PHONE_EVENT = {
  eventID: "4c872d4f70714596a8175ad1b920155a",
  dateCreated: "2026-12-11T16:00:00Z",
  release: { version: "live.frapp.mobile.staging@0.17.0+34" },
  user: { email: "member@example.com", ip_address: "10.0.0.1" },
  tags: [
    { key: "environment", value: "staging" },
    { key: "os.name", value: "iOS" },
  ],
  contexts: {
    device: { family: "iOS", model: "iPhone15,2", name: "Sam's iPhone", memory_size: 6_000_000_000, simulator: false, timezone: "America/New_York", locale: "en_US", boot_time: "2026-12-01T00:00:00Z" },
    os: { name: "iOS", version: "18.1", build: "22B83", kernel_version: "Darwin Kernel Version 24" },
    app: { app_version: "0.17.0", app_build: "34", app_identifier: "live.frapp.mobile.staging", in_foreground: true, device_app_hash: "abc123" },
    expo_updates: { update_id: "update-1", channel: "staging", runtime_version: "0.17.0" },
    culture: { timezone: "America/New_York" },
    trace: { trace_id: "a".repeat(32) },
  },
  entries: [
    { type: "request", data: { url: "https://api.example.com/x?q=private" } },
    {
      type: "breadcrumbs",
      data: {
        values: [
          { timestamp: "2026-12-11T15:59:50.000Z", type: "navigation", category: "navigation", level: "info", message: "Navigation to /chat-thread", data: { from: "/", to: "/chat-thread" } },
          { timestamp: "2026-12-11T15:59:51.000Z", type: "http", category: "fetch", level: "info", data: { method: "GET", status_code: 200, url: "https://api-staging.frapp.live/v1/search?q=Sam%20Smith&token=abc" } },
          { timestamp: "2026-12-11T15:59:52.000Z", type: "navigation", category: "ui.lifecycle", level: "info", data: { screen: "RNSScreen", parentViewController: "RNSNavigationController", title: "Sam Smith", window: "<UIWindow: 0x0000000105066080; opaque = true>" } },
          {
            timestamp: "2026-12-11T15:59:53.000Z",
            type: "user",
            category: "touch",
            level: "info",
            message: "Touch event within element: TextInput",
            data: { path: [{ name: "TextInput", label: "Message Sam Smith" }, { name: "BottomSheetTextInput", file: "sheet.tsx" }, { name: "BottomSheetView" }, { name: "Hello Sam, see you at 5" }] },
          },
          { timestamp: "2026-12-11T15:59:53.500Z", type: "user", category: "touch", level: "info", message: "Touch event within element: Sam Smith" },
          { timestamp: "2026-12-11T15:59:54.000Z", type: "user", category: "touch", level: "info", message: "_dockItemButtonWasTapped:withEvent:", data: { view: "<UIKeyboardDockItemButton: 0x000000012da5ad80; opaque = false>" } },
          { timestamp: 1797004795, type: "system", category: "device.event", level: "info", data: { action: "UIKeyboardDidShowNotification" } },
          { timestamp: "2026-12-11T15:59:56.000Z", type: "debug", category: "console", level: "warning", message: "send failed for member@example.com user 12345678", data: { arguments: ["Hello Sam, see you at 5"] } },
          { timestamp: "2026-12-11T15:59:57.000Z", type: "default", category: "chat.draft", level: "info", message: "draft kept", data: { text: "Hello Sam, see you at 5" } },
        ],
      },
    },
    { type: "exception", data: { values: [{ type: "App Hang Fully Blocked", mechanism: { type: "AppHang" }, stacktrace: { frames: [{ function: "-[RCTTextInputComponentView _setAttributedString:]", inApp: true }] } }] } },
  ],
};
const PHONE_EVENTS = Array.from({ length: 12 }, (_, at) => ({
  eventID: at.toString(16).padStart(32, "0"),
  dateCreated: `2026-12-11T${String(15 - (at % 10)).padStart(2, "0")}:00:00Z`,
  user: { email: "member@example.com", ip_address: "10.0.0.1" },
  tags: [
    { key: "environment", value: "staging" },
    { key: "release", value: "live.frapp.mobile.staging@0.17.0+34" },
    { key: "device", value: "iPhone15,2" },
    { key: "os", value: "iOS 18.1" },
    { key: "user", value: "email:member@example.com" },
    { key: "server_name", value: "Sams-iPhone" },
  ],
}));

interface Asked {
  url: URL;
  init: RequestInit | undefined;
}

/** Sentry's and PostHog's stand-ins; `asked` keeps every call they took. */
function providers(override: (url: URL) => Response | null = () => null) {
  const asked: Asked[] = [];
  const answer = (url: URL, init?: RequestInit): Response | null => {
    if (url.hostname !== "sentry.io" && !url.hostname.endsWith("posthog.com")) return null;
    asked.push({ url, init });
    const own = override(url);
    if (own) return own;
    const path = url.pathname;
    if (path === "/api/0/organizations/frapp-live/shortids/FRAPP-API-3K/") return json({ group: ISSUE, groupId: "6001" });
    if (path === "/api/0/organizations/frapp-live/issues/6001/") return json(ISSUE);
    if (path === "/api/0/organizations/frapp-live/issues/6001/events/latest/") return json(EVENT);
    if (path === "/api/0/organizations/frapp-live/shortids/FRAPP-MOBILE-9Z/") return json({ group: PHONE_ISSUE, groupId: "8001" });
    if (path === "/api/0/organizations/frapp-live/issues/8001/") return json(PHONE_ISSUE);
    if (path === "/api/0/organizations/frapp-live/issues/8001/events/latest/" || path === `/api/0/organizations/frapp-live/issues/8001/events/${PHONE_EVENT.eventID}/`) return json(PHONE_EVENT);
    if (path === "/api/0/organizations/frapp-live/issues/8001/events/") return json(PHONE_EVENTS);
    if (path === "/api/0/organizations/frapp-live/projects/") return json([{ id: "11", slug: "frapp-api" }, { id: "12", slug: "frapp-web" }, { id: "13", slug: "frapp-mobile" }]);
    if (path === "/api/0/organizations/frapp-live/stats_v2/")
      return json({
        intervals: ["2026-12-10T00:00:00Z", "2026-12-11T00:00:00Z"],
        groups: [
          { by: { outcome: "accepted", project: 11 }, series: { "sum(quantity)": [100, 120] } },
          { by: { outcome: "rate_limited", project: 11 }, series: { "sum(quantity)": [5, 0] } },
          { by: { outcome: "accepted", project: 12 }, series: { "sum(quantity)": [30, 40] } },
        ],
      });
    if (path === "/api/0/customers/frapp-live/") return json({ onDemandPeriodStart: "2026-12-01", onDemandPeriodEnd: "2026-12-31", categories: { spans: { reserved: 10_000_000 }, errors: { reserved: 50_000 } } });
    if (path === "/api/0/organizations/frapp-live/events-stats/") return json({ data: [[1796860800, [{ count: 900 }]], [1796947200, [{ count: 1200 }]]] });
    if (path === "/api/projects/") return json({ results: [{ id: 77, name: "Frapp" }] });
    if (path === "/api/projects/77/query/")
      return json({
        columns: ["day", "value", "events"],
        results: [
          ["2026-12-10", "posthog-js", 300],
          ["2026-12-10", "posthog-react-native", 200],
          ["2026-12-11", "posthog-js", 310],
        ],
      });
    return json({ detail: "not found" }, 404);
  };
  return { asked, answer };
}

/** A Claude account a person has let in. */
async function account(db: Db, label: string, who = OWNER) {
  const token = randomBytes(32).toString("base64url");
  const { rows } = await db.query<{ id: number }>(
    "insert into console.agent_connections (github_id, github_login, label, client_id, client_name, created_at) values ($1, $2, $3, 'frapp-console', 'Claude', $4) returning id",
    [who.id, who.login, label, NOON],
  );
  const hash = createHash("sha256").update(token).digest();
  await db.query("insert into console.agent_tokens (token_hash, family, connection_id, kind, created_at, expires_at) values ($1, $1, $2, 'access', $3, $4)", [hash, rows[0]?.id, NOON, new Date(NOON.getTime() + 30 * 86_400_000)]);
  return token;
}

async function session(token: string) {
  const client = new Client({ name: "claude-test", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(new URL((running as Running).origin + MCP_PATH), { requestInit: { headers: { Authorization: `Bearer ${token}` } } });
  await client.connect(transport);
  clients.push(client);
  return client;
}

type Said = { content: { type: string; text: string }[]; isError?: boolean };
const call = async (client: Client, name: string, args: Record<string, unknown> = {}) => {
  const said = (await client.callTool({ name, arguments: args })) as Said;
  const text = said.content[0]?.text ?? "";
  return { isError: said.isError === true, text, value: said.isError ? null : (JSON.parse(text) as Record<string, unknown>) };
};

async function console_({ sentry = true, posthog = true, override }: { sentry?: boolean; posthog?: boolean; override?: (url: URL) => Response | null } = {}) {
  const db = await testDatabase();
  open.push(db);
  const stand = providers(override);
  if (posthog) {
    const kept = createConnections({ db, key: () => KEY, fetchImpl: (async () => json({ results: [{ id: 77, name: "Frapp" }] })) as typeof fetch });
    await kept.connect({ githubId: OWNER.id, login: OWNER.login }, "posthog", { key: POSTHOG_KEY, extra: null, host: "us.posthog.com" });
  }
  stand.asked.length = 0;
  running = await start({ db, now: () => NOON, allowlist: [OWNER, OTHER], connectionKey: () => KEY, fetchFor: stand.answer, ...(sentry ? { sentryToken: () => SENTRY_TOKEN } : {}) });
  return { db, stand };
}

describe("sentry_error", () => {
  it("answers the issue and its latest event's stack and device, and never the user, request, breadcrumbs, variables or source lines", async () => {
    const { db, stand } = await console_();
    const agent = await session(await account(db, "Account A"));
    const said = await call(agent, "sentry_error", { id: "frapp-api-3k" });
    expect(said.isError).toBe(false);
    expect(said.value).toMatchObject({
      short_id: "FRAPP-API-3K",
      sentry_id: "6001",
      title: "TypeError: cannot read 'id' of [email] (user [number])",
      project: "frapp-api",
      events: 42,
      people: 7,
      last_release: "api@1.2.3",
      latest_event: {
        environment: "staging",
        release: "api@1.2.3",
        tags: { environment: "staging", handled: "no" },
        contexts: { device: { model: "iPhone" } },
        exception: "TypeError",
        mechanism: "onunhandledrejection",
        handled: false,
        frames: [
          { file: "src/chat/chat.service.ts", function: "ChatService.send", line: 88, in_app: true },
          { file: "node:internal/process", function: "processTicks", line: 1, in_app: false },
        ],
      },
      sentry_url: "https://frapp-live.sentry.io/issues/6001/",
    });
    for (const never of ["member@example.com", "10.0.0.1", "hunter2", "Bearer", "member typed", "Sam's", "America/", "const id = user.id", "/srv/app", "token=abc"]) expect(said.text).not.toContain(never);
    // The token went to Sentry alone, and is not in the answer or the log.
    expect(stand.asked.every((one) => one.url.hostname === "sentry.io" && new Headers(one.init?.headers).get("Authorization") === `Bearer ${SENTRY_TOKEN}`)).toBe(true);
    expect(stand.asked.every((one) => one.init?.redirect === "error")).toBe(true);
    const logged = await db.query<{ result: string | null }>("select d.result from console.agent_call_details d join console.agent_calls c on c.id = d.call_id where c.tool = 'sentry_error'");
    expect(JSON.stringify(logged.rows)).not.toContain(SENTRY_TOKEN);
    expect(JSON.stringify(logged.rows)).toContain("FRAPP-API-3K");
  });

  it("reads a numeric id, refuses an issue outside the Frapp projects, and says what to ask for when Sentry refuses", async () => {
    const outside = { ...ISSUE, id: "7001", project: { slug: "someone-else" } };
    const { db } = await console_({ override: (url) => (url.pathname.endsWith("/issues/7001/") ? json(outside) : url.pathname.endsWith("/issues/403/") ? json({}, 403) : null) });
    const agent = await session(await account(db, "Account A"));
    expect((await call(agent, "sentry_error", { id: "6001" })).value).toMatchObject({ short_id: "FRAPP-API-3K" });
    expect((await call(agent, "sentry_error", { id: "7001" })).text).toContain("not one of frapp-api, frapp-web, frapp-mobile");
    const refused = await call(agent, "sentry_error", { id: "403" });
    expect(refused).toMatchObject({ isError: true });
    expect(refused.text).toContain("HTTP 403");
    expect(refused.text).toContain("Organization: Read, Project: Read and Issue & Event: Read");
    expect((await call(agent, "sentry_error", { id: "drop table" })).text).toContain("not a Sentry short id");
  });

  it("says Sentry is not connected when the console holds no token", async () => {
    const { db } = await console_({ sentry: false });
    const agent = await session(await account(db, "Account A"));
    const said = await call(agent, "sentry_error", { id: "FRAPP-API-3K" });
    expect(said).toMatchObject({ isError: true });
    expect(said.text).toContain("Sentry is not connected to the console");
    const [row] = (await db.query<{ outcome: string; reason: string }>("select outcome, reason from console.agent_calls where tool = 'sentry_error'")).rows;
    expect(row).toEqual({ outcome: "refused", reason: "not_connected" });
  });
});

describe("sentry_event", () => {
  /** What no answer about the phone's event may carry: who, where, what was typed or titled, and the iOS window's address. */
  const NEVER = ["member@example.com", "10.0.0.1", "Sam", "Hello", "America/", "en_US", "0x0000", "q=", "token=abc", "private", "abc123", "12345678", "kernel"];

  it("answers the latest event's breadcrumbs, device, OS and app, each kept field by field", async () => {
    const { db } = await console_();
    const agent = await session(await account(db, "Account A"));
    const said = await call(agent, "sentry_event", { id: "FRAPP-MOBILE-9Z" });
    expect(said.isError).toBe(false);
    expect(said.value).toMatchObject({
      short_id: "FRAPP-MOBILE-9Z",
      event_id: PHONE_EVENT.eventID,
      environment: "staging",
      release: "live.frapp.mobile.staging@0.17.0+34",
      contexts: {
        device: { family: "iOS", model: "iPhone15,2", memory_size: 6_000_000_000, simulator: false },
        os: { name: "iOS", version: "18.1", build: "22B83" },
        app: { app_version: "0.17.0", app_build: "34", app_identifier: "live.frapp.mobile.staging", in_foreground: true },
        expo_updates: { update_id: "update-1", channel: "staging", runtime_version: "0.17.0" },
      },
      exception: "App Hang Fully Blocked",
      breadcrumbs: [
        { kind: "navigation", category: "navigation", message: "Navigation to /chat-thread", from: "/", to: "/chat-thread", at: "2026-12-11T15:59:50.000Z" },
        { kind: "network", method: "GET", status: 200, url: "api-staging.frapp.live/v1/search" },
        { kind: "screen", screen: "RNSScreen", parent: "RNSNavigationController" },
        { kind: "tap", message: "Touch event within element: TextInput", path: ["TextInput", "BottomSheetTextInput (sheet.tsx)", "BottomSheetView"] },
        { kind: "tap", message: "Touch event within element: [hidden]" },
        { kind: "tap", message: "_dockItemButtonWasTapped:withEvent:", view: "UIKeyboardDockItemButton" },
        { kind: "system", action: "UIKeyboardDidShowNotification", at: "2026-12-11T15:59:55.000Z" },
        { kind: "console", level: "warning", message: "send failed for [email] user [number]" },
        { kind: "other", category: "chat.draft", message: "draft kept" },
      ],
      sentry_url: `https://frapp-live.sentry.io/issues/8001/events/${PHONE_EVENT.eventID}/`,
    });
    expect(Object.keys((said.value as { contexts: object }).contexts).sort()).toEqual(["app", "device", "expo_updates", "os"]);
    for (const never of NEVER) expect(said.text).not.toContain(never);
  });

  it("reads one event by id, only the kinds asked, and the ones nearest the error", async () => {
    const { db, stand } = await console_();
    const agent = await session(await account(db, "Account A"));
    const said = await call(agent, "sentry_event", { id: "8001", event: PHONE_EVENT.eventID.toUpperCase(), kinds: "tap, navigation", breadcrumbs: 2 });
    expect(said.value).toMatchObject({ breadcrumbs: [{ kind: "tap", message: "Touch event within element: [hidden]" }, { kind: "tap", view: "UIKeyboardDockItemButton" }], breadcrumbs_left_out: 2 });
    expect(stand.asked.some((one) => one.url.pathname.endsWith(`/events/${PHONE_EVENT.eventID}/`))).toBe(true);
    expect((await call(agent, "sentry_event", { id: "8001", kinds: "taps" })).text).toContain('"kinds" has taps');
    expect((await call(agent, "sentry_event", { id: "8001", event: "../../users" })).text).toContain('"event" is not an event id');
    expect((await call(agent, "sentry_event", { id: "8001", breadcrumbs: 0 })).value).toMatchObject({ breadcrumbs: [], breadcrumbs_left_out: 9 });
  });
});

describe("sentry_events", () => {
  it("lists an issue's events newest first with the allowed tags, and never the user or a server's name", async () => {
    const { db, stand } = await console_();
    const agent = await session(await account(db, "Account A"));
    const said = await call(agent, "sentry_events", { id: "FRAPP-MOBILE-9Z", environment: "staging", release: "live.frapp.mobile.staging@0.17.0+34", most: 3 });
    expect(said.isError).toBe(false);
    expect(said.value).toMatchObject({
      short_id: "FRAPP-MOBILE-9Z",
      more: true,
      events: [{ event_id: PHONE_EVENTS[0]?.eventID, environment: "staging", release: "live.frapp.mobile.staging@0.17.0+34", tags: { device: "iPhone15,2", os: "iOS 18.1" } }, {}, {}],
    });
    expect((said.value as { events: unknown[] }).events).toHaveLength(3);
    for (const never of ["member@example.com", "10.0.0.1", "Sams-iPhone", "email:"]) expect(said.text).not.toContain(never);
    const asked = stand.asked.find((one) => one.url.pathname.endsWith("/issues/8001/events/"));
    expect(asked?.url.searchParams.get("environment")).toBe("staging");
    expect(asked?.url.searchParams.get("query")).toBe('release:"live.frapp.mobile.staging@0.17.0+34"');
    expect((await call(agent, "sentry_events", { id: "8001" })).value).toMatchObject({ more: true });
    expect(((await call(agent, "sentry_events", { id: "8001" })).value as { events: unknown[] }).events).toHaveLength(10);
    expect((await call(agent, "sentry_events", { id: "8001", release: 'x" OR user:*' })).text).toContain('"release" is not a release name');
  });
});

describe("what a Sentry event keeps", () => {
  it("keeps a URL's host and path alone, a code name's tap, and only the named contexts", () => {
    expect(hostAndPath("https://api.example.com/v1/members/3f2a9c1e-1111-4222-8333-444455556666/notes?q=Sam#top")).toBe("api.example.com/v1/members/[id]/notes");
    expect(hostAndPath("/v1/search?q=Sam")).toBe("/v1/search");
    expect(hostAndPath(42)).toBeNull();
    expect(tapMessage("Touch event within element: Animated(Anonymous)", ["Animated(Anonymous)", "View"])).toBe("Touch event within element: Animated(Anonymous)");
    // A one-word label looks like a code name; only a name the crumb's own component path holds is kept.
    expect(tapMessage("Touch event within element: Jordan", ["View", "Pressable"])).toBe("Touch event within element: [hidden]");
    expect(tapMessage("Touch event within element: Sam's row: 5 unread")).toBe("Touch event within element: [hidden]");
    expect(tapMessage('div.row > button[aria-label="Message Sam"]')).toBe("div.row > button");
    expect(tapMessage('button.reply[title="Reply to [Sam] about rent"]')).toBe("button.reply");
    expect(tapMessage("button.reply[title=Sam")).toBe("button.reply");
    expect(hostAndPath("https://api.example.com/v1/invites/sam%40example.com")).toBe("api.example.com/v1/invites/[email]");
    expect(hostAndPath("data:text/plain,hello sam rent 450")).toBe("data:");
    expect(hostAndPath("http://73.162.4.19:443/v1/x")).toBe("[ip]:443/v1/x");
    expect(crumbOf({ category: "navigation", data: { from: "/join?token=abcDEFghiJKLmnop", to: "/auth/callback#access_token=x&refresh_token=abc123" } })).toMatchObject({ from: "/join", to: "/auth/callback" });
    expect(crumbOf({ category: "console", message: "connect ECONNREFUSED 73.162.4.19:443 from fe80::1ff:fe23:4567:890a" })).toMatchObject({ message: "connect ECONNREFUSED [ip]:443 from [ip]" });
    expect(contextsOf({ contexts: { device: { name: "Sam's iPhone" }, user: { id: "1" }, os: { name: "Android", version: 15 } } })).toEqual({ os: { name: "Android", version: 15 } });
    expect(crumbOf({ category: "ui.lifecycle", type: "navigation", data: { screen: "Sam's chat", title: "Sam" } })).toMatchObject({ kind: "screen", screen: null });
    expect(crumbOf({ category: "navigation", data: { to: "/members/123456789" } })).toMatchObject({ to: "/members/[number]" });
    expect(crumbsOf({ entries: [] }, null, 10)).toEqual({ crumbs: [], total: 0 });
  });
});

describe("sentry_usage", () => {
  it("answers accepted and dropped per project and day, with the quota", async () => {
    const { db, stand } = await console_();
    const agent = await session(await account(db, "Account A"));
    const said = await call(agent, "sentry_usage", { days: 2, category: "span" });
    expect(said.value).toMatchObject({
      category: "span",
      rows: [
        { day: "2026-12-10", project: "frapp-api", accepted: 100, dropped: 5 },
        { day: "2026-12-10", project: "frapp-web", accepted: 30, dropped: 0 },
        { day: "2026-12-11", project: "frapp-api", accepted: 120, dropped: 0 },
        { day: "2026-12-11", project: "frapp-web", accepted: 40, dropped: 0 },
      ],
      accepted: 290,
      dropped: 5,
      quota: { reserved: 10_000_000, period_start: "2026-12-01", period_end: "2026-12-31" },
    });
    const stats = stand.asked.find((one) => one.url.pathname.endsWith("/stats_v2/"));
    expect(stats?.url.searchParams.get("category")).toBe("span");
    expect(stats?.url.searchParams.get("statsPeriod")).toBe("2d");
  });

  it("counts one environment per day: what span volume staging sent", async () => {
    const { db, stand } = await console_();
    const agent = await session(await account(db, "Account A"));
    const said = await call(agent, "sentry_usage", { days: 1, category: "span", environment: "staging", project: "frapp-api" });
    expect(said.value).toMatchObject({ category: "span", environment: "staging", project: "frapp-api", days: [{ day: "2026-12-10", count: 900 }, { day: "2026-12-11", count: 1200 }], total: 2100 });
    const query = stand.asked.find((one) => one.url.pathname.endsWith("/events-stats/"))?.url.searchParams;
    expect(query?.get("dataset")).toBe("spans");
    expect(query?.get("environment")).toBe("staging");
    expect(query?.getAll("project")).toEqual(["11"]);
    expect((await call(agent, "sentry_usage", { days: 1, category: "replay", environment: "staging" })).text).toContain("does not count replays by environment");
  });

  it("says the quota is not readable where the subscription is refused", async () => {
    const { db } = await console_({ override: (url) => (url.pathname.startsWith("/api/0/customers/") ? json({}, 403) : null) });
    const agent = await session(await account(db, "Account A"));
    expect((await call(agent, "sentry_usage", { days: 1 })).value).toMatchObject({ quota: "The quota is not readable with this token." });
  });
});

describe("analytics_query", () => {
  it("runs the console's own HogQL with the kept key, grouped by one allowed property", async () => {
    const { db, stand } = await console_();
    const agent = await session(await account(db, "Account A"));
    const said = await call(agent, "analytics_query", { days: 2, event: "$pageview", group_by: "platform" });
    expect(said.value).toMatchObject({
      project: "Frapp",
      event: "$pageview",
      group_by: "platform",
      rows: [
        { day: "2026-12-10", platform: "posthog-js", events: 300 },
        { day: "2026-12-10", platform: "posthog-react-native", events: 200 },
        { day: "2026-12-11", platform: "posthog-js", events: 310 },
      ],
      total: 810,
    });
    const query = stand.asked.find((one) => one.url.pathname === "/api/projects/77/query/");
    expect(query?.url.hostname).toBe("us.posthog.com");
    expect(new Headers(query?.init?.headers).get("Authorization")).toBe(`Bearer ${POSTHOG_KEY}`);
    const body = JSON.parse(String(query?.init?.body)) as { query: { kind: string; query: string; values: Record<string, string> } };
    expect(body.query.kind).toBe("HogQLQuery");
    // The event is a placeholder's value, never written into the query.
    expect(body.query.query).toContain("event = {event}");
    expect(body.query.query).not.toContain("$pageview");
    expect(body.query.values).toEqual({ event: "$pageview" });
    expect(said.text).not.toContain(POSTHOG_KEY);
  });

  it("refuses an event name that is not one, and says PostHog is not connected when it is not", async () => {
    const { db } = await console_({ posthog: false });
    const agent = await session(await account(db, "Account A"));
    expect((await call(agent, "analytics_query", { days: 1, event: "x' or 1=1 --" })).text).toContain("not an event's name");
    expect((await call(agent, "analytics_query", { days: 1 })).text).toContain("PostHog is not connected to the console");
  });

  it("builds a query that reads no person, no id and no property but the one allowed", () => {
    for (const group of ["platform", "app_version", "release", "none"] as const) {
      const hogql = analyticsHogql(7, group, "$screen");
      expect(hogql).not.toMatch(/person|distinct_id|\$ip|email/);
      expect(hogql).toContain("interval 7 day");
      expect(hogql).toContain("limit 201");
    }
    expect(analyticsHogql(3, "none", null)).not.toContain("event =");
  });
});

describe("console_records", () => {
  it("reads the audit log, meter readings and starts, filtered, and blanks anything shaped like a secret", async () => {
    const { db } = await console_({ sentry: false, posthog: false });
    await db.query("insert into console.audit_log (at, actor_login, action, detail) values ($1, 'octo-owner', 'settings_set', $2::jsonb), ($1, 'octo-other', 'gap_granted', '{\"number\": 12}'::jsonb), ($3, 'octo-owner', 'old', '{}'::jsonb)", [
      new Date(NOON.getTime() - 3_600_000),
      JSON.stringify({ token: `ghp_${"z".repeat(36)}` }),
      new Date(NOON.getTime() - 20 * 86_400_000),
    ]);
    await db.query("insert into console.account_meter_readings (github_id, label, read_at, session_percent, weekly_percent) values ($1, 'Account A', $2, 40, 12), ($1, 'Account B', $2, 90, 70)", [OWNER.id, new Date(NOON.getTime() - 60_000)]);
    const agent = await session(await account(db, "Account A"));
    const audit = await call(agent, "console_records", { what: "audit" });
    expect((audit.value as { rows: { action: string }[] }).rows.map((row) => row.action)).toEqual(["gap_granted", "settings_set"]);
    expect(audit.text).not.toContain("z".repeat(36));
    expect((await call(agent, "console_records", { what: "audit", issue: 12 })).value).toMatchObject({ rows: [{ action: "gap_granted", by: "octo-other" }] });
    expect((await call(agent, "console_records", { what: "audit", since: "2026-11-01T00:00:00Z", person: "octo-owner" })).value).toMatchObject({ rows: [{ action: "settings_set" }, { action: "old" }] });
    expect((await call(agent, "console_records", { what: "meter", account: "Account B" })).value).toMatchObject({ rows: [{ account: "Account B", session_percent: 90, weekly_percent: 70 }] });
    expect((await call(agent, "console_records", { what: "starts" })).value).toMatchObject({ what: "starts", rows: [] });
    expect((await call(agent, "console_records", { what: "audit", since: "yesterday" })).text).toContain("not an ISO 8601 time");
  });

  it("cuts its rows at 200 and says more were left out", async () => {
    const { db } = await console_({ sentry: false, posthog: false });
    await db.query("insert into console.account_meter_readings (github_id, label, read_at, session_percent, weekly_percent) select $1, 'Account A', $2::timestamptz - make_interval(secs => g), 1, 1 from generate_series(1, 250) g", [OWNER.id, NOON]);
    const agent = await session(await account(db, "Account A"));
    const said = (await call(agent, "console_records", { what: "meter" })).value as { rows: unknown[]; more?: boolean };
    expect(said.rows).toHaveLength(BOUNDS.rows);
    expect(said.more).toBe(true);
  });

  it("says when its database has no pg_stat_statements", async () => {
    const { db } = await console_({ sentry: false, posthog: false });
    const agent = await session(await account(db, "Account A"));
    const said = await call(agent, "console_records", { what: "slow_queries" });
    expect(said).toMatchObject({ isError: true });
    expect(said.text).toContain("does not have pg_stat_statements on");
  });
});

describe("bounds", () => {
  it("refuses a session's 21st read in a minute, and lets it read again once the minute has passed", () => {
    const at = Date.parse("2026-12-11T12:00:00Z");
    for (let index = 0; index < BOUNDS.perMinute; index += 1) countRead("session-bounds", at + index);
    expect(() => countRead("session-bounds", at + 30_000)).toThrow(ReadRefused);
    expect(() => countRead("session-bounds", at + 30_000)).toThrow("Try again in 30 s.");
    // Another session is counted on its own.
    expect(() => countRead("session-other", at + 30_000)).not.toThrow();
    expect(() => countRead("session-bounds", at + 60_001 + BOUNDS.perMinute)).not.toThrow();
  });

  it("stops a provider call past its time, and says so", async () => {
    const { db } = await console_({
      override: (url) =>
        url.pathname.endsWith("/projects/")
          ? null
          : url.pathname.endsWith("/stats_v2/")
            ? (new Promise<Response>(() => {}) as unknown as Response)
            : null,
    });
    const agent = await session(await account(db, "Account A"));
    const began = Date.now();
    const said = await call(agent, "sentry_usage", { days: 1 });
    expect(said).toMatchObject({ isError: true });
    expect(said.text).toContain("took longer than 5 seconds");
    expect(Date.now() - began).toBeLessThan(8_000);
  }, 15_000);
});

describe("the owner's switches", () => {
  it("leave a switched-off family out of that person's tool list, refuse its call, and leave everyone else's alone", async () => {
    const { db } = await console_();
    const mine = await session(await account(db, "Account A"));
    const theirs = await session(await account(db, "Their account", OTHER));
    const names = async (client: Client) => (await client.listTools()).tools.map((one) => one.name);
    expect(await names(theirs)).toEqual(expect.arrayContaining(["sentry_error", "sentry_usage", "analytics_query", "console_records"]));
    for (const name of ["sentry_error", "sentry_usage", "analytics_query", "console_records"]) {
      const listed = (await mine.listTools()).tools.find((one) => one.name === name);
      expect(listed?.annotations?.readOnlyHint).toBe(true);
    }

    // The owner switches Sentry off for the other person on Settings.
    const browser = (running as Running).browser();
    await browser.signIn(OWNER);
    const form: Record<string, string> = { csrf: await browser.csrf() };
    for (const person of [OWNER, OTHER]) for (const family of ["sentry", "analytics", "records"]) form[`reads_${person.id}_${family}`] = person === OTHER && family === "sentry" ? "0" : "1";
    const saved = await browser.post(READS_SETTINGS_PATH, form, { Origin: (running as Running).origin, Accept: "application/json" });
    expect(saved.status).toBe(202);
    const settings = (await (await browser.get("/settings.json")).json()) as SettingsData;
    const reads = settings.forms.find((one) => one.id === "reads");
    expect(reads?.fields.find((one) => one.name === `reads_${OTHER.id}_sentry`)).toMatchObject({ value: 0, label: "octo-other · Sentry" });
    expect(reads?.fields.find((one) => one.name === `reads_${OWNER.id}_sentry`)).toMatchObject({ value: 1 });

    expect(await names(theirs)).not.toContain("sentry_error");
    expect(await names(theirs)).toContain("analytics_query");
    const refused = await call(theirs, "sentry_error", { id: "FRAPP-API-3K" });
    expect(refused).toMatchObject({ isError: true });
    expect(refused.text).toContain("The owner switched the Sentry read tools off for you");
    expect((await call(mine, "sentry_error", { id: "FRAPP-API-3K" })).isError).toBe(false);
  });

  it("is the owner's alone to change", async () => {
    const { db } = await console_();
    await account(db, "Their account", OTHER);
    const browser = (running as Running).browser();
    await browser.signIn(OTHER);
    const saved = await browser.post(READS_SETTINGS_PATH, { csrf: await browser.csrf(), [`reads_${OWNER.id}_sentry`]: "0" }, { Origin: (running as Running).origin, Accept: "application/json" });
    expect(saved.status).toBe(403);
    expect((await db.query("select 1 from console.tool_switches")).rows).toHaveLength(0);
  });
});

describe("the parts, by themselves", () => {
  it("frames: the crash first, at most 50, every in-app frame kept before a library one", () => {
    const frames = Array.from({ length: 80 }, (_, at) => ({ filename: `f${at}.ts`, function: `fn${at}`, lineNo: at, inApp: at % 10 === 0 }));
    const read = framesOf({ entries: [{ type: "exception", data: { values: [{ type: "Error", stacktrace: { frames } }] } }] });
    expect(read.total).toBe(80);
    expect(read.frames).toHaveLength(50);
    expect(read.frames.filter((one) => one.in_app)).toHaveLength(8);
    expect(read.frames[0]).toMatchObject({ file: "f79.ts" });
  });

  it("tags: only the allowed ones", () => {
    expect(tagsOf({ tags: [{ key: "user", value: "id:1" }, { key: "release", value: "web@2" }, { key: "browser.name", value: "Safari" }] })).toEqual({ release: "web@2", "browser.name": "Safari" });
  });

  it("usage: an unknown project id is named by its number", () => {
    const rows = usageRows({ intervals: ["2026-12-11T00:00:00Z"], groups: [{ by: { outcome: "accepted", project: 99 }, series: { "sum(quantity)": [3] } }] }, new Map());
    expect(rows).toEqual([{ day: "2026-12-11", project: "project 99", accepted: 3, dropped: 0 }]);
  });
});

describe("one row per missing thing", () => {
  /** The spellings agents sent report_gap through 12-11 for the console's refusal to comment on a pull request. */
  const PR_COMMENT = [
    "add_comment on a pull request",
    "console add_comment on a pull request",
    "console add_comment on PR",
    "console add_comment on PRs",
    "console add_comment on pull requests",
    "console GitHub App: comment on pull request",
    "console GitHub App: comment on pull requests",
    "FrappCon add_comment on a pull request",
    "FrappCon add_comment on pull requests",
    "Frapp console GitHub App: Pull requests write",
  ];
  const gap = (id: number, kind: Gap["kind"], what: string): Gap => ({
    id,
    githubId: OWNER.id,
    login: OWNER.login,
    label: `Account ${id}`,
    kind,
    what,
    neededFor: "x",
    issue: null,
    couldGoOn: true,
    reports: 1,
    firstAt: NOON,
    lastAt: new Date(NOON.getTime() + id),
    clearedAt: null,
    clearedBy: null,
  });

  it("folds every spelling of the PR-comment refusal into one row", () => {
    const groups = gapGroups(PR_COMMENT.map((what, index) => gap(index + 1, "permission", what)));
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ key: "gaps-permission-console-comments-on-pull-requests", what: "Console comments on pull requests", reports: PR_COMMENT.length });
  });

  it("folds one thing filed under different kinds, and keeps different things apart", () => {
    const groups = gapGroups([gap(1, "connector", "Sentry"), gap(2, "host", "sentry.io"), gap(3, "host", "Sentry API (sentry.io)"), gap(4, "connector", "Supabase"), gap(5, "connector", "Supabase (console project)"), gap(6, "permission", "Supabase project coggvoqsseqvwwnushda (console DB)")]);
    expect(groups.map((one) => [one.key, one.reports])).toEqual([
      ["gaps-permission-console-database", 1],
      ["gaps-connector-console-database", 1],
      ["gaps-connector-supabase", 1],
      ["gaps-host-sentry", 2],
      ["gaps-connector-sentry", 1],
    ]);
    // A name that only shares a word keeps its own row.
    expect(canonicalOf("registry.npmjs.org")).toBeNull();
    expect(canonicalOf("GitHub Actions artifacts")).toBeNull();
    expect(gapGroupKey({ kind: "tool", what: "C#" })).not.toBe(gapGroupKey({ kind: "tool", what: "C" }));
    expect(gapGroupKey({ kind: "permission", what: "Console: issues write" })).not.toBe(gapGroupKey({ kind: "permission", what: "issues write" }));
    // The canonical names fold to themselves.
    expect(canonicalOf("Console database")).toBe("console database");
    expect(canonicalOf("Console comments on PRs")).toBe("console comments on pull requests");
    expect(gapGroupKey({ kind: "host", what: "api.vercel.com" })).toBe("gaps-host-api-vercel-com");
    expect(canonicalOf("Docker Hub / public.ecr.aws pull rate limit")).toBe(canonicalOf("pkg-containers.githubusercontent.com"));
    expect(canonicalOf("dockerd (cloud sandbox)")).toBe(canonicalOf("Docker daemon (cloud sandbox bringup)"));
  });

  it("names the console's tools for what they serve, in report_gap's answer and on the Access row", async () => {
    expect(servedBy("sentry.io")).toEqual(["sentry_error", "sentry_events", "sentry_event", "sentry_usage", "list_errors"]);
    expect(servedBy("us.posthog.com")).toEqual(["analytics_query"]);
    expect(servedBy("console production database (audit_log, account_meter_readings)")).toEqual(["console_records"]);
    expect(servedBy("sentry.io", new Set(["sentry"]))).toBeNull();
    expect(servedBy("Mobbin")).toBeNull();

    const { db } = await console_({ sentry: false, posthog: false });
    const agent = await session(await account(db, "Account A"));
    const said = await call(agent, "report_gap", { kind: "host", what: "sentry.io", needed_for: "Read FRAPP-API-3K's stack.", could_go_on: true });
    expect(said.value).toMatchObject({ reported: true, use_instead: ["sentry_error", "sentry_events", "sentry_event", "sentry_usage", "list_errors"], served: "The console serves this: sentry_error, sentry_events, sentry_event, sentry_usage and list_errors." });
    const browser = (running as Running).browser();
    await browser.signIn(OWNER);
    const access = (await (await browser.get("/health/access.json")).json()) as { rows: { key: string; title: string; place: string }[] };
    expect(access.rows).toEqual([expect.objectContaining({ key: "gaps-host-sentry", title: "Cannot reach Sentry", place: expect.stringContaining("The console serves this: sentry_error") })]);
  });
});

describe("what the review asked to pin (#7762)", () => {
  it("refuses a session's 21st read through a tool, with the reason in the log", async () => {
    const { db } = await console_({ sentry: false, posthog: false });
    const agent = await session(await account(db, "Account A"));
    for (let index = 0; index < BOUNDS.perMinute; index += 1) expect((await call(agent, "console_records", { what: "meter" })).isError).toBe(false);
    const over = await call(agent, "console_records", { what: "meter" });
    expect(over).toMatchObject({ isError: true });
    expect(over.text).toContain("Too many reads");
    const reasons = (await db.query<{ reason: string | null }>("select reason from console.agent_calls where tool = 'console_records' order by id")).rows.map((row) => row.reason);
    expect(reasons.at(-1)).toBe("rate_limited");
  });

  it("runs a database read under its time limit, in a transaction of its own", async () => {
    // PGlite runs one statement at a time and never cancels one, so the limit is pinned by what is sent.
    const sent: string[] = [];
    let inside = false;
    const tx: Db = {
      async query<R>(text: string) {
        sent.push(`${inside ? "tx" : "db"}: ${text}`);
        return { rows: [] as R[] };
      },
      async exec() {},
      transaction: () => Promise.reject(new Error("nested")),
      async close() {},
    };
    const db: Db = { ...tx, async transaction(work) { inside = true; try { return await work(tx); } finally { inside = false; } } };
    await boundedQuery(db, "select 1", [], 5_000);
    expect(sent).toEqual(["tx: set local statement_timeout = 5000", "tx: select 1"]);
  });

  it("says a read Postgres cancelled for its time was too slow", async () => {
    const slow = tool({
      name: "slow_read",
      title: "A slow read",
      description: "A read Postgres cancels.",
      writes: false,
      bounded: true,
      input: {},
      async run() {
        throw Object.assign(new Error("canceling statement due to statement timeout"), { code: "57014" });
      },
    });
    const db = await testDatabase();
    open.push(db);
    const context = { db, caller: { connectionId: 1, githubId: OWNER.id, login: OWNER.login, label: "A" }, session: null, now: NOON } as unknown as ToolContext;
    await expect(slow.run(context, {})).rejects.toMatchObject({ code: "too_slow" });
  });

  it("refuses a filter a record does not have, rather than dropping it", async () => {
    const { db } = await console_({ sentry: false, posthog: false });
    const agent = await session(await account(db, "Account A"));
    expect((await call(agent, "console_records", { what: "audit", account: "Account A" })).text).toContain("audit can't be narrowed by account");
    expect((await call(agent, "console_records", { what: "meter", issue: 12 })).text).toContain("meter can't be narrowed by issue");
    expect((await call(agent, "console_records", { what: "slow_queries", since: "2026-12-01T00:00:00Z" })).text).toContain("it takes no filter");
  });

  it("gives a start's session link only to its own account's person", async () => {
    const { db } = await console_({ sentry: false, posthog: false });
    await db.query(
      "insert into console.agent_starts (account_github_id, account_login, account_label, kind, issue, by_github_id, by_login, outcome, session_url, created_at) values ($1, $2, 'Mine', 'plan', 11, $1, $2, 'started', 'https://claude.ai/code/session_mine', $5), ($3, $4, 'Theirs', 'plan', 12, $3, $4, 'started', 'https://claude.ai/code/session_theirs', $5)",
      [OWNER.id, OWNER.login, OTHER.id, OTHER.login, new Date(NOON.getTime() - 60_000)],
    );
    const agent = await session(await account(db, "Account A"));
    const said = await call(agent, "console_records", { what: "starts" });
    expect(said.text).toContain("session_mine");
    expect(said.text).not.toContain("session_theirs");
  });

  it("groups PostHog counts by event name", async () => {
    expect(analyticsHogql(1, "event", null)).toContain("toString(event) as value");
    expect(analyticsHogql(1, "event", null)).toContain("order by day desc");
  });

  it("does not read back a switched-off family's answers through the call log", async () => {
    const { db } = await console_();
    const mine = await session(await account(db, "Account A"));
    const theirs = await session(await account(db, "Their account", OTHER));
    expect((await call(mine, "sentry_error", { id: "FRAPP-API-3K" })).isError).toBe(false);
    await db.query("insert into console.tool_switches (github_id, family, off_by_login, off_at) values ($1, 'sentry', $2, $3)", [OTHER.id, OWNER.login, NOON]);
    const [made] = (await db.query<{ id: string }>("select id from console.agent_calls where tool = 'sentry_error'")).rows;
    const read = await call(theirs, "get_call", { id: Number(made?.id) });
    expect(read.text).not.toContain("ChatService.send");
    expect(read.value).toMatchObject({ result: expect.stringContaining("switched the Sentry read tools off") });
    expect(JSON.stringify((await call(mine, "get_call", { id: Number(made?.id) })).value)).toContain("ChatService.send");
  });
});
