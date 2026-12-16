import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { request } from "node:http";

import { afterEach, describe, expect, it } from "vitest";

import type { Db } from "./db.js";
import { createGithubCopy, storeItems } from "./github-copy.js";
import { personFor, waitingOn } from "./home.js";
import {
  briefOf,
  createSentry,
  factsOf,
  newErrors,
  newTodayUnfiled,
  scrubbed,
  sentryState,
  signedBySentry,
  storeFacts,
  webUrlOf,
  type Facts,
  type Sentry,
} from "./sentry.js";
import { fakeGithub, issue, labelsOf, type Stored } from "./testing/fake-github.js";
import { OWNER, start, testDatabase, textOf, type Running } from "./testing/harness.js";
import type { ErrorFiled, ErrorsData } from "../web/routes.js";
import { toolNamed } from "./tools.js";
import type { ToolContext } from "./tool-kit.js";

const NOON = new Date("2026-12-04T17:00:00Z");
/** Sentry's documented `issue.created` example, recorded with its ids, title and words replaced: nothing of a member's. */
const DELIVERY = readFileSync(new URL("./testing/sentry-issue-created.json", import.meta.url));
const SECRET = "client-secret-for-tests";
const sign = (body: Buffer | string, secret = SECRET) => createHmac("sha256", secret).update(body).digest("hex");

const open: Db[] = [];
let running: Running | undefined;
afterEach(async () => {
  await running?.stop();
  running = undefined;
  await Promise.all(open.splice(0).map((db) => db.close()));
});

async function database() {
  const db = await testDatabase();
  open.push(db);
  return db;
}

/** An issue as Sentry's API gives it. */
function apiIssue(id: string, over: Record<string, unknown> = {}) {
  return {
    id,
    shortId: `FRAPP-API-${id.slice(-2)}`,
    title: `Error ${id}`,
    level: "error",
    status: "unresolved",
    substatus: "new",
    project: { id: "1", slug: "frapp-api" },
    count: "2",
    userCount: 1,
    firstSeen: "2026-12-04T16:00:00Z",
    lastSeen: "2026-12-04T16:50:00Z",
    // What is never kept.
    culprit: "somewhere",
    metadata: { value: "a member's words" },
    ...over,
  };
}

/** Sentry's API, in memory: the list, one issue, and its environment tag (staging unless a test says otherwise). `hold` keeps every answer waiting until it resolves. */
function fakeSentry() {
  const issues = new Map<string, ReturnType<typeof apiIssue>>();
  const environments = new Map<string, string[]>();
  const state: { refuse: number | null; hold: Promise<void> | null; asked: string[]; listed: string[] | null } = { refuse: null, hold: null, asked: [], listed: null };
  const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    state.asked.push(`${url.pathname}${url.search}`);
    if (state.hold) await state.hold;
    const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
    if (new Headers(init?.headers).get("authorization") !== "Bearer api-token") return json(401, { detail: "Invalid token" });
    if (state.refuse) return json(state.refuse, { detail: "refused" });
    const base = "/api/0/organizations/frapp-live/issues/";
    if (url.pathname === base) {
      const listed = state.listed ?? [...issues.keys()];
      return json(200, listed.flatMap((id) => (issues.get(id) && issues.get(id)?.status === "unresolved" ? [issues.get(id)] : [])));
    }
    const tag = new RegExp(`^${base}(\\d+)/tags/environment/$`).exec(url.pathname);
    if (tag) return json(200, { key: "environment", topValues: (environments.get(tag[1] as string) ?? ["staging"]).map((value) => ({ value, name: value, count: 1 })) });
    const one = new RegExp(`^${base}(\\d+)/$`).exec(url.pathname);
    const found = one ? issues.get(one[1] as string) : undefined;
    return found ? json(200, found) : json(404, { detail: "The requested resource does not exist" });
  }) as typeof fetch;
  return { issues, environments, state, fetchImpl };
}

function reader(db: Db, sentry: ReturnType<typeof fakeSentry>, { clientSecret = null as string | null, at = () => NOON } = {}) {
  const changes: number[] = [];
  const reader = createSentry({ db, secrets: { apiToken: "api-token", clientSecret }, fetchImpl: sentry.fetchImpl, now: at, changed: () => changes.push(1) });
  return { reader, changes };
}

const columns = async (db: Db, table: string) =>
  (await db.query<{ column_name: string }>("select column_name from information_schema.columns where table_schema = 'console' and table_name = $1 order by ordinal_position", [table])).rows.map((row) => row.column_name);

describe("Sentry's signature", () => {
  const body = Buffer.from('{"action":"created"}');
  it("takes the hex HMAC of the exact bytes under the client secret", () => {
    expect(signedBySentry(SECRET, body, sign(body))).toBe(true);
  });
  it("refuses a wrong one, a missing one, one of another shape, and one of the right shape over other bytes", () => {
    expect(signedBySentry(SECRET, body, sign(body, "another secret"))).toBe(false);
    expect(signedBySentry(SECRET, body, undefined)).toBe(false);
    expect(signedBySentry(SECRET, body, `sha256=${sign(body)}`)).toBe(false);
    expect(signedBySentry(SECRET, body, sign(body).toUpperCase())).toBe(false);
    expect(signedBySentry(SECRET, Buffer.from('{"action":"created" }'), sign(body))).toBe(false);
  });
});

describe("what is kept of an error", () => {
  it("is only the listed facts, read from the recorded delivery; its web_url is never taken", async () => {
    const facts = factsOf((JSON.parse(DELIVERY.toString("utf8")) as { data: { issue: unknown } }).data.issue) as Facts;
    expect(Object.keys(facts).sort()).toEqual(["events", "firstSeen", "lastSeen", "level", "project", "sentryId", "shortId", "status", "substatus", "title", "users"]);
    expect(facts).toMatchObject({ sentryId: "7000000001", shortId: "FRAPP-API-1A", project: "frapp-api", events: 3, users: 1, substatus: "new" });
    const db = await database();
    await storeFacts(db, facts, NOON);
    const { rows } = await db.query<Record<string, unknown>>("select * from console.sentry_errors");
    expect(rows[0]?.web_url).toBe("https://frapp-live.sentry.io/issues/7000000001/");
    // Nothing of the event reached the database.
    expect(JSON.stringify(rows)).not.toMatch(/culprit|member's words|things\.service|evil\.example/);
  });

  it("has exactly these columns, so adding one is a decision a test makes someone take", async () => {
    const db = await database();
    expect(await columns(db, "sentry_errors")).toEqual([
      "sentry_id",
      "short_id",
      "title",
      "project",
      "environment",
      "level",
      "status",
      "substatus",
      "first_seen",
      "last_seen",
      "events",
      "users",
      "web_url",
      "seen_new_at",
      "github_issue",
      "updated_at",
    ]);
    expect(await columns(db, "sentry_sync")).toEqual(["only_row", "last_read_at", "last_delivery_at", "last_error", "last_error_at"]);
  });

  it("is none for a project that is not a Frapp one, or an issue that is not whole", () => {
    expect(factsOf(apiIssue("7000000002", { project: { slug: "empire-console-bot" } }))).toBeNull();
    expect(factsOf(apiIssue("not-a-number"))).toBeNull();
    expect(factsOf(apiIssue("7000000003", { count: "-1" }))).toBeNull();
    expect(factsOf(null)).toBeNull();
  });

  it("refuses a link that is not Sentry's own address for the issue", async () => {
    const db = await database();
    await expect(
      db.query(
        "insert into console.sentry_errors (sentry_id, short_id, title, project, level, status, first_seen, last_seen, events, users, web_url, seen_new_at, updated_at) values ('1', 'X-1', 't', 'frapp-api', 'error', 'unresolved', now(), now(), 0, 0, 'https://evil.example/', now(), now())",
      ),
    ).rejects.toThrow();
  });
});

describe("reading Sentry", () => {
  it("stores what the list names, with its environments, and an old issue first met now is not news", async () => {
    const db = await database();
    const sentry = fakeSentry();
    sentry.issues.set("7000000010", apiIssue("7000000010", { firstSeen: "2026-12-04T16:00:00Z" }));
    sentry.issues.set("7000000011", apiIssue("7000000011", { firstSeen: "2026-11-01T12:00:00Z", substatus: "ongoing" }));
    sentry.environments.set("7000000010", ["staging", "test-lab"]);
    sentry.environments.set("7000000011", ["production", "staging"]);
    const { reader: read, changes } = reader(db, sentry);
    expect(await read.refresh()).toBe(true);
    expect(changes).toHaveLength(1);
    // The list asks for unresolved issues seen in the last day, in production and staging only.
    const list = sentry.state.asked.find((asked) => asked.startsWith("/api/0/organizations/frapp-live/issues/?")) ?? "";
    expect(new URL(list, "https://sentry.io").searchParams.getAll("environment")).toEqual(["production", "staging"]);
    expect(new URL(list, "https://sentry.io").searchParams.get("query")).toBe("is:unresolved lastSeen:-24h");
    const fresh = await newErrors(db, NOON);
    expect(fresh.rows.map((error) => [error.shortId, error.environment])).toEqual([["FRAPP-API-10", "staging"]]);
    expect((await sentryState(db)).lastReadAt).toEqual(NOON);
    // A read that finds nothing new changes nothing and tells no page.
    expect(await read.refresh()).toBe(false);
    expect(changes).toHaveLength(1);
  });

  it("brings an error back when it regresses or is unresolved again, and lets it go when it is resolved", async () => {
    const db = await database();
    const sentry = fakeSentry();
    sentry.issues.set("7000000020", apiIssue("7000000020", { firstSeen: "2026-12-03T12:00:00Z" }));
    let at = NOON;
    const { reader: read } = reader(db, sentry, { at: () => at });
    await read.refresh();
    expect((await newErrors(db, at)).total).toBe(1);

    // Resolved in Sentry: the list stops naming it, and the row is read by itself, though not on every pass.
    sentry.issues.set("7000000020", apiIssue("7000000020", { firstSeen: "2026-12-03T12:00:00Z", status: "resolved", substatus: null }));
    const status = async () => (await db.query<{ status: string }>("select status from console.sentry_errors")).rows[0]?.status;
    at = new Date(NOON.getTime() + 60_000);
    await read.refresh();
    expect(await status()).toBe("unresolved");
    at = new Date(NOON.getTime() + 16 * 60_000);
    await read.refresh();
    expect(await status()).toBe("resolved");
    expect((await newErrors(db, at)).total).toBe(0);

    sentry.issues.set("7000000020", apiIssue("7000000020", { firstSeen: "2026-12-03T12:00:00Z", substatus: "regressed" }));
    at = new Date(NOON.getTime() + 20 * 60_000);
    await read.refresh();
    const back = await newErrors(db, at);
    expect(back.rows.map((error) => [error.shortId, error.seenNewAt.toISOString()])).toEqual([["FRAPP-API-20", at.toISOString()]]);
  });

  it("brings an error back when Sentry calls it regressed, though the console never saw it resolved", async () => {
    const db = await database();
    const sentry = fakeSentry();
    sentry.issues.set("7000000021", apiIssue("7000000021", { firstSeen: "2026-12-03T12:00:00Z", substatus: "ongoing" }));
    let at = NOON;
    const { reader: read } = reader(db, sentry, { at: () => at });
    await read.refresh();
    const firstNew = (await newErrors(db, at)).rows[0]?.seenNewAt;
    expect(firstNew?.toISOString()).toBe("2026-12-03T12:00:00.000Z");
    sentry.issues.set("7000000021", apiIssue("7000000021", { firstSeen: "2026-12-03T12:00:00Z", substatus: "regressed" }));
    at = new Date(NOON.getTime() + 60_000);
    await read.refresh();
    expect((await newErrors(db, at)).rows[0]?.seenNewAt).toEqual(at);
  });

  it("keeps nothing from a delivery for an error seen only outside production and staging", async () => {
    const db = await database();
    const sentry = fakeSentry();
    sentry.issues.set("7000000001", apiIssue("7000000001", { shortId: "FRAPP-API-1A" }));
    sentry.environments.set("7000000001", ["test-lab", "development"]);
    const { reader: read } = reader(db, sentry, { clientSecret: SECRET });
    expect(read.deliver("issue", JSON.parse(DELIVERY.toString("utf8")) as unknown)).toEqual({ taken: true });
    await read.settled();
    expect((await newErrors(db, NOON)).total).toBe(0);
    // Its counts are asked for the members' environments only, as the list's are.
    const one = sentry.state.asked.find((asked) => /issues\/7000000001\/\?/.test(asked)) ?? "";
    expect(new URL(one, "https://sentry.io").searchParams.getAll("environment")).toEqual(["production", "staging"]);
  });

  it("leaves a refused sign-in out of New errors, but not a failed one (#7807)", async () => {
    const db = await database();
    const sentry = fakeSentry();
    // A person declining Google's consent: sent on purpose at info, so Sentry counts it.
    sentry.issues.set("7000000040", apiIssue("7000000040", { title: "AuthRefusal: auth_callback refused (access_denied)", level: "info" }));
    // A sign-in that broke: still news.
    sentry.issues.set("7000000041", apiIssue("7000000041", { title: "AuthFailure: auth_callback failed (server_error)", level: "error" }));
    // The same name at another level was not sent by the refusal path, so it shows.
    sentry.issues.set("7000000042", apiIssue("7000000042", { title: "AuthRefusal: auth_callback refused (access_denied)", level: "error" }));
    // Every other expected refusal still shows: a run of links opened in the wrong browser is how a broken sign-in looks.
    sentry.issues.set("7000000043", apiIssue("7000000043", { title: "AuthRefusal: auth_callback refused (bad_code_verifier)", level: "info" }));
    sentry.issues.set("7000000044", apiIssue("7000000044", { title: "AuthRefusal: auth_callback refused (otp_expired)", level: "info" }));
    const { reader: read } = reader(db, sentry);
    await read.refresh();
    const shown = ["FRAPP-API-41", "FRAPP-API-42", "FRAPP-API-43", "FRAPP-API-44"];
    const fresh = await newErrors(db, NOON);
    expect(fresh.rows.map((error) => error.shortId).sort()).toEqual(shown);
    expect(fresh.total).toBe(4);
    expect((await newTodayUnfiled(db, NOON)).map((error) => error.shortId).sort()).toEqual(shown);
    // Kept all the same, so the console can still open it by id.
    expect((await db.query("select 1 from console.sentry_errors where sentry_id = '7000000040'")).rows).toHaveLength(1);
  });

  it("drops a row Sentry deleted", async () => {
    const db = await database();
    const sentry = fakeSentry();
    sentry.issues.set("7000000030", apiIssue("7000000030"));
    let at = NOON;
    const { reader: read } = reader(db, sentry, { at: () => at });
    await read.refresh();
    sentry.issues.delete("7000000030");
    at = new Date(NOON.getTime() + 16 * 60_000);
    await read.refresh();
    expect((await newErrors(db, at)).total).toBe(0);
  });

  it("says on Health what Sentry answered, never the token, and clears it with the next good read", async () => {
    const db = await database();
    const sentry = fakeSentry();
    const { reader: read } = reader(db, sentry);
    sentry.state.refuse = 403;
    await read.refresh();
    const failed = await sentryState(db);
    expect(failed.lastError).toBe("Sentry refused the token (HTTP 403).");
    expect(JSON.stringify(failed)).not.toContain("api-token");
    sentry.state.refuse = null;
    await read.refresh();
    expect((await sentryState(db)).lastError).toBeNull();
  });

  it("takes a delivery as a hint: the row is what the API says, not what the delivery said", async () => {
    const db = await database();
    const sentry = fakeSentry();
    sentry.issues.set("7000000001", apiIssue("7000000001", { shortId: "FRAPP-API-1A", title: "What the API says" }));
    const { reader: read } = reader(db, sentry, { clientSecret: SECRET });
    const payload = JSON.parse(DELIVERY.toString("utf8")) as unknown;
    expect(read.deliver("event_alert", payload)).toEqual({ taken: false });
    expect(read.deliver("issue", { data: { issue: { id: "7000000099", project: { slug: "empire-console-bot" } } } })).toEqual({ taken: false });
    expect(read.deliver("issue", payload)).toEqual({ taken: true });
    // Twice, as Sentry may send it: still one row.
    expect(read.deliver("issue", payload)).toEqual({ taken: true });
    await read.settled();
    const { rows } = await newErrors(db, NOON);
    expect(rows.map((error) => error.title)).toEqual(["What the API says"]);
    expect((await sentryState(db)).lastDeliveryAt).toEqual(NOON);
  });

  it("reads on a timer every minute without a webhook, and every five with one", async () => {
    const db = await database();
    let at = NOON;
    for (const [clientSecret, every] of [
      [null, 60_000],
      [SECRET, 300_000],
    ] as const) {
      const sentry = fakeSentry();
      const { reader: read } = reader(db, sentry, { clientSecret, at: () => at });
      await read.tick();
      const lists = () => sentry.state.asked.filter((asked) => asked.includes("issues/?")).length;
      expect(lists()).toBe(1);
      at = new Date(at.getTime() + every / 2);
      await read.tick();
      expect(lists()).toBe(1);
      at = new Date(at.getTime() + every / 2);
      await read.tick();
      expect(lists()).toBe(2);
    }
  });
});

describe("an issue that holds an error", () => {
  it("is found by the timed read when Beta Watch filed one, so the error waits on nobody", async () => {
    const db = await database();
    await storeItems(db, [issue(5, { title: "[beta] Things do not load", body: "`agent-suggestion: v1 fp=beta-watch/sentry/FRAPP-API-1A`" })], NOON);
    const sentry = fakeSentry();
    sentry.issues.set("7000000001", apiIssue("7000000001", { shortId: "FRAPP-API-1A", firstSeen: "2026-12-04T15:00:00Z" }));
    const { reader: read } = reader(db, sentry);
    await read.refresh();
    expect((await newErrors(db, NOON)).rows[0]?.githubIssue).toBe(5);
    expect(await newTodayUnfiled(db, NOON)).toEqual([]);
  });

  it("no longer holds it once closed and the error comes back, and an issue closed before is not linked again", async () => {
    const db = await database();
    await storeItems(db, [issue(5, { title: "Sentry FRAPP-API-1A: Error", state: "closed", closed_at: "2026-12-04T16:30:00Z" })], NOON);
    const sentry = fakeSentry();
    sentry.issues.set("7000000001", apiIssue("7000000001", { shortId: "FRAPP-API-1A", firstSeen: "2026-12-04T15:00:00Z" }));
    let at = NOON;
    const { reader: read } = reader(db, sentry, { at: () => at });
    await read.refresh();
    // Closed after the error was new: it answered this time.
    expect((await newErrors(db, at)).rows[0]?.githubIssue).toBe(5);
    sentry.issues.set("7000000001", apiIssue("7000000001", { shortId: "FRAPP-API-1A", firstSeen: "2026-12-04T15:00:00Z", status: "resolved", substatus: null }));
    at = new Date(NOON.getTime() + 16 * 60_000);
    await read.refresh();
    sentry.issues.set("7000000001", apiIssue("7000000001", { shortId: "FRAPP-API-1A", firstSeen: "2026-12-04T15:00:00Z", substatus: "regressed" }));
    at = new Date(NOON.getTime() + 20 * 60_000);
    await read.refresh();
    const back = (await newErrors(db, at)).rows[0];
    expect([back?.seenNewAt, back?.githubIssue]).toEqual([at, null]);
    expect((await newTodayUnfiled(db, at)).map((error) => error.shortId)).toEqual(["FRAPP-API-1A"]);
  });
});

describe("what is filed", () => {
  it("scrubs what could be a member's from the title, and carries the brief and Beta Watch's marker", () => {
    expect(scrubbed("Failed for someone@example.com on 0f8fad5b-d9cb-469f-a165-70867728950e after 12345678 tries")).toBe("Failed for [email] on [id] after [number] tries");
    expect(scrubbed("From 10.0.0.1 and 2001:db8:85a3:0:0:8a2e:370:7334 and fe80::1 at 16:42:31 in Foo::bar, release 0.17.0")).toBe("From [ip] and [ip] and [ip] at 16:42:31 in Foo::bar, release 0.17.0");
    const { title, text } = briefOf({
      sentryId: "7000000001",
      shortId: "FRAPP-API-1A",
      title: "Boom for someone@example.com",
      project: "frapp-api",
      environment: "staging",
      level: "error",
      status: "unresolved",
      substatus: "new",
      firstSeen: NOON,
      lastSeen: NOON,
      events: 3,
      users: 1,
      webUrl: webUrlOf("7000000001"),
      seenNewAt: NOON,
      githubIssue: null,
    });
    expect(title).toBe("Sentry FRAPP-API-1A: Boom for [email]");
    expect(text).toContain("Read it in Sentry first");
    expect(text).toContain("`agent-suggestion: v1 fp=beta-watch/sentry/FRAPP-API-1A`");
    expect(text).toContain("https://frapp-live.sentry.io/issues/7000000001/");
  });
});

/** A signed-in owner on a console that reads Sentry and can write to GitHub. */
async function console(items: Stored[], { clientSecret = SECRET as string | null, connected = true } = {}) {
  const db = await database();
  await storeItems(db, items, NOON);
  await db.query("update console.github_sync set last_read_at = $1", [NOON]);
  const github = fakeGithub(items);
  const copy = createGithubCopy({ db, app: github.app, now: () => NOON, log: () => {} });
  const sentry = fakeSentry();
  const made = reader(db, sentry, { clientSecret });
  let sentryNow: Sentry | null = connected ? made.reader : null;
  running = await start({ db, now: () => NOON, copy: () => ({ webhookSecret: "secret", copy, app: github.app }), sentry: () => sentryNow });
  const browser = running.browser();
  await browser.signIn(OWNER);
  const page = async (path: string) => {
    const response = await browser.get(path);
    const html = await response.text();
    return { status: response.status, html, text: textOf(html), location: response.headers.get("location") };
  };
  const csrf = await browser.csrf();
  const post = async (path: string) => {
    const response = await browser.post(path, { csrf });
    return { status: response.status, location: response.headers.get("location"), text: textOf(await response.text()) };
  };
  const origin = running.origin;
  const hook = (body: Buffer, headers: Record<string, string> = {}) =>
    fetch(`${origin}/hooks/sentry`, { method: "POST", body: new Uint8Array(body), headers: { "Content-Type": "application/json", "Sentry-Hook-Resource": "issue", "Request-ID": "req-1", ...headers } });
  return { db, page, post, hook, sentry, read: made.reader, github, browser, logs: running.logs, disconnect: () => (sentryNow = null) };
}

/** A post that states a body over the cap and sends none of it: the answer comes before any byte is read. */
function statedTooLong(signature: string): Promise<number> {
  const { port } = new URL(running?.origin ?? "");
  return new Promise((resolve, reject) => {
    const asked = request({ host: "127.0.0.1", port, path: "/hooks/sentry", method: "POST", headers: { "Content-Type": "application/json", "Content-Length": String(3 * 1024 * 1024), "Sentry-Hook-Signature": signature } }, (answer) => {
      answer.resume();
      resolve(answer.statusCode ?? 0);
      asked.destroy();
    });
    asked.on("error", reject);
    asked.flushHeaders();
  });
}

describe("the webhook route", () => {
  it("refuses until Sentry is connected with a client secret", async () => {
    const off = await console([], { connected: false });
    expect((await off.hook(DELIVERY, { "Sentry-Hook-Signature": sign(DELIVERY) })).status).toBe(503);
    await running?.stop();
    running = undefined;
    const noSecret = await console([], { clientSecret: null });
    expect((await noSecret.hook(DELIVERY, { "Sentry-Hook-Signature": sign(DELIVERY) })).status).toBe(503);
  });

  it("refuses no signature, a wrong one, and a body over the cap, and logs no body", async () => {
    const { hook, logs } = await console([]);
    expect((await hook(DELIVERY)).status).toBe(401);
    expect((await hook(DELIVERY, { "Sentry-Hook-Signature": sign(DELIVERY, "wrong") })).status).toBe(401);
    expect(await statedTooLong(sign(DELIVERY))).toBe(413);
    expect((await fetch(`${running?.origin}/hooks/sentry`)).status).toBe(405);
    expect(logs.join("\n")).not.toContain("Cannot read properties");
  });

  it("answers before it reads Sentry, and the row then appears from the API", async () => {
    const { hook, sentry, read, page } = await console([]);
    sentry.issues.set("7000000001", apiIssue("7000000001", { shortId: "FRAPP-API-1A", title: "Read from the API" }));
    sentry.environments.set("7000000001", ["production"]);
    let release = () => {};
    sentry.state.hold = new Promise<void>((resolve) => (release = resolve));
    const answered = await hook(DELIVERY, { "Sentry-Hook-Signature": sign(DELIVERY) });
    expect(answered.status).toBe(202);
    release();
    sentry.state.hold = null;
    await read.settled();
    const health = JSON.parse((await page("/health/errors.json")).html) as ErrorsData;
    expect(health.total).toBe(1);
    expect(health.rows[0]).toMatchObject({
      id: "7000000001",
      title: "Read from the API",
      href: "https://frapp-live.sentry.io/issues/7000000001/",
      action: { kind: "file", label: "File and plan it" },
    });
    expect(health.rows[0]?.facts).toContain("FRAPP-API-1A · frapp-api · production · 2 events · 1 person");
    // The delivery's own line is among the console's on Overview (#7183).
    expect((await page("/health.json")).html).toContain('"label":"Last Sentry delivery"');
  });
});

describe("File and plan it", () => {
  it("files one issue, and a second press links to it instead of filing another", async () => {
    const { db, post, sentry, read, github } = await console([issue(1, { labelled: ["area:api"] })]);
    sentry.issues.set("7000000001", apiIssue("7000000001", { shortId: "FRAPP-API-1A" }));
    await read.refresh();
    const first = await post("/errors/7000000001/file");
    expect(first.status).toBe(303);
    expect(first.location).toBe("/issues/2?done=error_filed&n=2");
    const filed = github.issues.get(2);
    expect(filed?.title).toBe("Sentry FRAPP-API-1A: Error [number]");
    expect(labelsOf(filed)).toEqual(["area:api", "bug", "triage"]);
    expect(filed?.body).toContain("fp=beta-watch/sentry/FRAPP-API-1A");
    const second = await post("/errors/7000000001/file");
    expect(second.location).toBe("/issues/2?done=error_filed&n=2&again=1");
    expect(github.sent.filter((sent) => sent.method === "POST" && sent.path === "/issues")).toHaveLength(1);
    expect((await db.query<{ github_issue: number }>("select github_issue from console.sentry_errors")).rows[0]?.github_issue).toBe(2);
  });

  it("answers Health's React press in JSON: where the issue is, or why it was not filed", async () => {
    const { sentry, read, browser } = await console([issue(1, { labelled: ["area:api"] })]);
    sentry.issues.set("7000000001", apiIssue("7000000001", { shortId: "FRAPP-API-1A" }));
    await read.refresh();
    const csrf = await browser.csrf();
    const press = async (id: string) => {
      const response = await browser.post(`/errors/${id}/file`, { csrf }, { Origin: running?.origin ?? "", Accept: "application/json" });
      return { status: response.status, body: (await response.json()) as ErrorFiled };
    };
    expect(await press("7000000001")).toEqual({ status: 200, body: { href: "/issues/2?done=error_filed&n=2" } });
    expect(await press("7000000001")).toEqual({ status: 200, body: { href: "/issues/2?done=error_filed&n=2&again=1" } });
    const missing = await press("7000000099");
    expect(missing.status).toBe(404);
    expect(missing.body).toHaveProperty("problem");
  });

  it("files one issue for two presses at once", async () => {
    const { post, sentry, read, github } = await console([issue(1, { labelled: ["area:api"] })]);
    sentry.issues.set("7000000001", apiIssue("7000000001", { shortId: "FRAPP-API-1A" }));
    await read.refresh();
    let release = () => {};
    github.state.hold = new Promise<void>((resolve) => (release = resolve));
    const both = Promise.all([post("/errors/7000000001/file"), post("/errors/7000000001/file")]);
    await new Promise((resolve) => setTimeout(resolve, 200));
    release();
    expect((await both).map((answer) => answer.location)).toEqual(["/issues/2?done=error_filed&n=2", "/issues/2?done=error_filed&n=2&again=1"]);
    expect(github.sent.filter((sent) => sent.method === "POST" && sent.path === "/issues")).toHaveLength(1);
  });

  it("links an issue the copy already holds that names the short id, and files nothing", async () => {
    const { post, sentry, read, github, page } = await console([issue(5, { title: "[beta] Things do not load", body: "`agent-suggestion: v1 fp=beta-watch/sentry/FRAPP-API-1A`" }), issue(6, { title: "Not FRAPP-API-1AB" })]);
    sentry.issues.set("7000000001", apiIssue("7000000001", { shortId: "FRAPP-API-1A" }));
    await read.refresh();
    expect((await post("/errors/7000000001/file")).location).toBe("/issues/5?done=error_filed&n=5&again=1");
    expect(github.sent.filter((sent) => sent.path === "/issues")).toHaveLength(0);
    const health = JSON.parse((await page("/health/errors.json")).html) as ErrorsData;
    expect(health.rows[0]?.action).toEqual({ kind: "issue", label: "Issue #5", href: "/issues/5" });
  });

  it("is a press of the signed-in person only, from the console's own page", async () => {
    const { sentry, read } = await console([]);
    sentry.issues.set("7000000001", apiIssue("7000000001"));
    await read.refresh();
    const stranger = await fetch(`${running?.origin}/errors/7000000001/file`, { method: "POST", redirect: "manual", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: "csrf=x" });
    expect(stranger.status).toBe(401);
  });

  it("answers 404 for an error the console does not hold", async () => {
    const { post } = await console([]);
    expect((await post("/errors/7000000404/file")).status).toBe(404);
  });
});

describe("where a new error waits", () => {
  it("waits on the owner only when it is new today and no issue holds it", async () => {
    const db = await database();
    const at = new Date("2026-12-04T17:00:00Z");
    await storeFacts(db, factsOf(apiIssue("7000000040", { firstSeen: "2026-12-04T15:00:00Z" })) as Facts, at);
    await storeFacts(db, factsOf(apiIssue("7000000041", { firstSeen: "2026-12-02T15:00:00Z" })) as Facts, at);
    await storeFacts(db, factsOf(apiIssue("7000000042", { firstSeen: "2026-12-04T16:00:00Z" })) as Facts, at);
    await db.query("update console.sentry_errors set github_issue = 9 where sentry_id = '7000000042'");
    expect((await newTodayUnfiled(db, at)).map((error) => error.sentryId)).toEqual(["7000000040"]);
    const owner = await waitingOn(db, personFor({ allowlist: [OWNER] }, { githubId: OWNER.id, login: OWNER.login }), at);
    expect(owner.errors.total).toBe(1);
    const other = await waitingOn(db, personFor({ allowlist: [OWNER] }, { githubId: 7, login: "someone" }), at);
    expect(other.errors.total).toBe(0);
  });

  it("is listed by list_errors, all of the week's or only today's unfiled", async () => {
    const db = await database();
    await storeFacts(db, factsOf(apiIssue("7000000050", { firstSeen: "2026-12-04T15:00:00Z" })) as Facts, NOON);
    await storeFacts(db, factsOf(apiIssue("7000000051", { firstSeen: "2026-12-01T15:00:00Z" })) as Facts, NOON);
    const listErrors = toolNamed("list_errors");
    const context = { db, now: NOON, publicUrl: "https://console.frapp.live" } as unknown as ToolContext;
    const all = (await listErrors?.run(context, {}))?.result as { total: number; errors: { short_id: string; sentry_url: string; file_it_at?: string }[] };
    expect(all.total).toBe(2);
    expect(all.errors[0]).toMatchObject({ short_id: "FRAPP-API-50", sentry_url: "https://frapp-live.sentry.io/issues/7000000050/", file_it_at: "https://console.frapp.live/health/errors?errors=all#error-7000000050" });
    const today = (await listErrors?.run(context, { new_today: true }))?.result as { total: number };
    expect(today.total).toBe(1);
  });
});
