import { createHmac, createVerify, generateKeyPairSync } from "node:crypto";
import { request as httpRequest, type ClientRequest } from "node:http";

import { afterEach, describe, expect, it } from "vitest";

import type { Db } from "./db.js";
import { appJwt, createGithubApp, GithubRefused, readPrivateKey, signedByGithub, type GithubApp } from "./github-app.js";
import { askedByLine, closedBy, copyState, createGithubCopy, DROP_AT_MOST, fillTextBlockers, namedIn, PAGE, readOrder, storeItems, sweepDeliveries, toRow, type GithubIssue } from "./github-copy.js";
import { blockersNamed, textBlockers } from "./facts.js";
import { loadGithubSecrets } from "./secrets.js";
import { copyLines as copyLinesData } from "./http/health-lines.js";
import { overviewText, shown } from "./testing/lines.js";
import type { HealthData } from "../web/routes.js";

const copyLines = (...args: Parameters<typeof copyLinesData>) => shown(copyLinesData(...args));
import { pullAnswers } from "./testing/fake-github.js";
import { announce, areasForCopy } from "./changes.js";
import { createLive } from "./live.js";
import { listen, OWNER, READ_ONLY, type Running, start, testDatabase } from "./testing/harness.js";

const { privateKey: PEM, publicKey: PUBLIC } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  privateKeyEncoding: { type: "pkcs1", format: "pem" },
  publicKeyEncoding: { type: "spki", format: "pem" },
});
const NOON = new Date("2026-12-04T17:00:00Z");
const SECRET = "a webhook secret";
/** What `namedIn` adds for a delivery that says nothing about a pull request's details. */
const NOTHING_MORE = { pulls: [], shas: [], queue: false };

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

/** An issue as GitHub lists it. */
function issue(number: number, updated: string, over: Partial<GithubIssue> = {}): GithubIssue {
  return {
    number,
    title: `Issue ${number}`,
    state: "open",
    user: { login: "octo-owner" },
    assignees: [],
    labels: [{ name: "P2", color: "ededed" }],
    comments: 0,
    body: "The body.",
    created_at: "2026-11-01T00:00:00Z",
    updated_at: updated,
    ...over,
  };
}

/** GitHub's issues of one repository, answering the two reads the copy makes, the way GitHub orders and pages them. */
function fakeGithub(initial: GithubIssue[] = []) {
  const issues = new Map(initial.map((item) => [item.number, item]));
  const asked: string[] = [];
  let failing: (() => Error) | null = null;
  // Pull request details are another module's reads (github-pulls.spec.ts). Here GitHub has none to give:
  // every pull request answers 404 and the merge queue is empty, and `asked` stays the copy's own reads.
  const details = pullAnswers(new Map(), { queue: [], refuse: {} });
  const app: GithubApp = {
    ...READ_ONLY,
    get<T>(path: string) {
      const reply = (body: unknown) => Promise.resolve({ status: 200, body: body as T, remaining: 4000, resetAt: null });
      if (/^\/(pulls|commits|git)\//.test(path)) {
        try {
          return reply(details(path));
        } catch (error) {
          return Promise.reject(error as Error);
        }
      }
      asked.push(path);
      if (failing) return Promise.reject(failing());
      const one = /^\/issues\/(\d+)$/.exec(path);
      if (one) {
        const found = issues.get(Number(one[1]));
        return found ? reply(found) : Promise.reject(new GithubRefused(404, path));
      }
      const query = new URL(`https://x${path}`).searchParams;
      expect(query.get("state")).toBe("all");
      expect(query.get("sort")).toBe("updated");
      expect(query.get("direction")).toBe("asc");
      const since = query.get("since");
      const page = Number(query.get("page") ?? 1);
      const size = Number(query.get("per_page") ?? 30);
      const listed = [...issues.values()]
        .filter((item) => !since || new Date(item.updated_at) >= new Date(since))
        .sort((a, b) => a.updated_at.localeCompare(b.updated_at) || a.number - b.number);
      return reply(listed.slice((page - 1) * size, page * size));
    },
  };
  return {
    app,
    asked,
    issues,
    set: (item: GithubIssue) => issues.set(item.number, item),
    fail: (error: (() => Error) | null) => {
      failing = error;
    },
  };
}

const minute = (n: number) => new Date(Date.UTC(2026, 10, 1, 0, n)).toISOString().replace(".000", "");
const numbers = async (db: Db) => (await db.query<{ number: number }>("select number from console.github_items order by number")).rows.map((row) => row.number);

describe("a delivery's signature", () => {
  it("matches GitHub's published example", () => {
    // docs.github.com, "Validating webhook deliveries", "Testing the webhook payload validation".
    const header = "sha256=757107ea0eb2509fc211221cce984b8a37570b6d7586c22c46f4379c8b043e17";
    expect(signedByGithub("It's a Secret to Everybody", Buffer.from("Hello, World!"), header)).toBe(true);
  });

  it("refuses another body, another secret, and anything that is not a SHA-256 signature", () => {
    const body = Buffer.from('{"zen":"Keep it logically awesome."}');
    const good = `sha256=${createHmac("sha256", SECRET).update(body).digest("hex")}`;
    expect(signedByGithub(SECRET, body, good)).toBe(true);
    expect(signedByGithub(SECRET, Buffer.from('{"zen":"changed"}'), good)).toBe(false);
    expect(signedByGithub("another secret", body, good)).toBe(false);
    expect(signedByGithub(SECRET, body, undefined)).toBe(false);
    expect(signedByGithub(SECRET, body, good.replace("sha256=", "sha1="))).toBe(false);
    expect(signedByGithub(SECRET, body, "sha256=abcd")).toBe(false);
    expect(signedByGithub(SECRET, body, "sha256=not hex at all")).toBe(false);
  });
});

describe("the App's own identity", () => {
  it("is a JWT GitHub can verify with the App's public key, good for under ten minutes", () => {
    const jwt = appJwt("Iv23example", readPrivateKey(PEM), NOON);
    const [header = "", payload = "", signature = ""] = jwt.split(".");
    expect(JSON.parse(Buffer.from(header, "base64url").toString())).toEqual({ alg: "RS256", typ: "JWT" });
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString()) as { iat: number; exp: number; iss: string };
    const seconds = NOON.getTime() / 1000;
    expect(claims).toEqual({ iat: seconds - 60, exp: seconds + 540, iss: "Iv23example" });
    expect(claims.exp - claims.iat).toBeLessThanOrEqual(600);
    expect(createVerify("RSA-SHA256").update(`${header}.${payload}`).verify(PUBLIC, Buffer.from(signature, "base64url"))).toBe(true);
  });

  it("reads a key whose line breaks a secret store flattened, and says nothing of a key it cannot read", () => {
    expect(readPrivateKey(PEM.replace(/\n/g, "\\n")).type).toBe("private");
    expect(() => readPrivateKey("-----BEGIN RSA PRIVATE KEY-----\nsomething secret\n-----END RSA PRIVATE KEY-----")).toThrow(
      /^GITHUB_APP_PRIVATE_KEY is not a private key Node can read\./,
    );
  });
});

describe("reading GitHub as the App", () => {
  function github() {
    const calls: { method: string; url: string; authorization: string; body: string | null }[] = [];
    let clock = NOON;
    let tokens = 0;
    let next: Response | null = null;
    const installed: { permissions: Record<string, string>; down: boolean; missing: boolean } = { permissions: { issues: "write", metadata: "read" }, down: false, missing: false };
    const fetchImpl = ((input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      const authorization = new Headers(init?.headers).get("authorization") ?? "";
      calls.push({ method: init?.method ?? "GET", url, authorization, body: typeof init?.body === "string" ? init.body : null });
      if (url.endsWith("/repos/acme/app/installation")) {
        if (installed.missing) return Promise.resolve(new Response("{}", { status: 404 }));
        return Promise.resolve(installed.down ? new Response("{}", { status: 503 }) : Response.json({ id: 77, app_slug: "frapp-console", permissions: installed.permissions }));
      }
      if (url.endsWith("/app/installations/77/access_tokens")) {
        tokens += 1;
        return Promise.resolve(Response.json({ token: `token-${tokens}`, expires_at: new Date(clock.getTime() + 3_600_000).toISOString() }, { status: 201 }));
      }
      const reply = next ?? Response.json([{ number: 1 }], { headers: { "x-ratelimit-remaining": "4999", "x-ratelimit-reset": "1796410800" } });
      next = null;
      return Promise.resolve(reply);
    }) as typeof fetch;
    const app = createGithubApp({ secrets: { clientId: "Iv23example", privateKey: PEM }, repository: "acme/app", fetchImpl, now: () => clock });
    return {
      app,
      calls,
      installed,
      later: (ms: number) => {
        clock = new Date(clock.getTime() + ms);
      },
      answerNext: (response: Response) => {
        next = response;
      },
    };
  }

  it("finds its installation, takes an hour's token, and uses that token for the read", async () => {
    const { app, calls } = github();
    const reply = await app.get<{ number: number }[]>("/issues?state=all");
    expect(reply.body).toEqual([{ number: 1 }]);
    expect(reply.remaining).toBe(4999);
    expect(calls.map((call) => `${call.method} ${call.url}`)).toEqual([
      "GET https://api.github.com/repos/acme/app/installation",
      "POST https://api.github.com/app/installations/77/access_tokens",
      "GET https://api.github.com/repos/acme/app/issues?state=all",
    ]);
    // The first two are signed by the App itself; the read carries the installation's token.
    expect(calls[0]?.authorization.split(".")).toHaveLength(3);
    expect(calls[2]?.authorization).toBe("Bearer token-1");
  });

  it("writes with the installation's token, as JSON, and takes a removal's empty answer", async () => {
    const { app, calls, answerNext } = github();
    answerNext(Response.json({ number: 9 }, { status: 201 }));
    expect(await app.send<{ number: number }>("POST", "/issues", { title: "A title" })).toEqual({ number: 9 });
    expect(calls.at(-1)).toMatchObject({ method: "POST", url: "https://api.github.com/repos/acme/app/issues", authorization: "Bearer token-1", body: '{"title":"A title"}' });
    answerNext(new Response(null, { status: 204 }));
    expect(await app.send("DELETE", "/issues/9/labels/triage")).toBeNull();
    answerNext(new Response("{}", { status: 403, headers: { "x-ratelimit-remaining": "4000" } }));
    await expect(app.send("PATCH", "/issues/9", { state: "closed" })).rejects.toMatchObject({ status: 403, retryAt: null });
  });

  it("says in words that the App is not installed, and finds the installation once it is", async () => {
    const { app, installed } = github();
    installed.missing = true;
    await expect(app.get("/issues")).rejects.toMatchObject({
      status: 404,
      message: "The console's GitHub App is not installed on acme/app. Install it there from the App's settings page, under Install App.",
    });
    expect(app.login()).toBeNull();
    // Installed since: the next read finds it, with nothing restarted.
    installed.missing = false;
    expect((await app.get("/issues")).status).toBe(200);
    expect(app.login()).toBe("frapp-console[bot]");
  });

  it("takes a new token after a refusal that is not the hourly allowance", async () => {
    const { app, calls, answerNext } = github();
    const minted = () => calls.filter((call) => call.url.endsWith("/access_tokens")).length;
    await app.get("/issues");
    expect(minted()).toBe(1);
    answerNext(new Response("{}", { status: 403, headers: { "x-ratelimit-remaining": "4000" } }));
    await expect(app.send("POST", "/issues", { title: "x" })).rejects.toMatchObject({ status: 403 });
    await app.get("/issues");
    expect(minted()).toBe(2);
    // The allowance being spent is not the token's fault, and it is kept.
    answerNext(new Response("{}", { status: 403, headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "1796410800" } }));
    await expect(app.get("/issues")).rejects.toMatchObject({ status: 403 });
    await app.get("/issues");
    expect(minted()).toBe(2);
  });

  it("says what the installation was granted, and asks GitHub again only after ten minutes", async () => {
    const { app, calls, installed, later } = github();
    const asked = () => calls.filter((call) => call.url.endsWith("/installation")).length;
    expect(await app.allowed()).toEqual({ issues: "write", metadata: "read" });
    // The read that needs a token finds the installation already known.
    await app.get("/issues/1");
    expect(asked()).toBe(1);
    installed.permissions = { issues: "read" };
    later(9 * 60_000);
    expect(await app.allowed()).toEqual({ issues: "write", metadata: "read" });
    expect(asked()).toBe(1);
    later(2 * 60_000);
    // The old answer is given at once, and the new one is there for whoever asks next.
    expect(await app.allowed()).toEqual({ issues: "write", metadata: "read" });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(await app.allowed()).toEqual({ issues: "read" });
    expect(asked()).toBe(2);
  });

  it("keeps the last answer about what it may do while GitHub cannot be asked, and has none before the first", async () => {
    const down = github();
    down.installed.down = true;
    expect(await down.app.allowed()).toBeNull();
    const { app, installed, later } = github();
    expect(await app.allowed()).toEqual({ issues: "write", metadata: "read" });
    installed.down = true;
    later(11 * 60_000);
    await app.allowed();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(await app.allowed()).toEqual({ issues: "write", metadata: "read" });
  });

  it("keeps the token until it is nearly over, then takes a new one", async () => {
    const { app, calls, later } = github();
    await app.get("/issues/1");
    later(50 * 60_000);
    await app.get("/issues/1");
    expect(calls.filter((call) => call.url.endsWith("/access_tokens"))).toHaveLength(1);
    later(6 * 60_000);
    await app.get("/issues/1");
    expect(calls.filter((call) => call.url.endsWith("/access_tokens"))).toHaveLength(2);
    expect(calls.at(-1)?.authorization).toBe("Bearer token-2");
    // The installation is asked for once.
    expect(calls.filter((call) => call.url.endsWith("/installation"))).toHaveLength(1);
  });

  it("drops a token GitHub no longer takes, and says when a spent allowance comes back", async () => {
    const { app, calls, answerNext } = github();
    await app.get("/issues/1");
    answerNext(new Response("{}", { status: 401 }));
    await expect(app.get("/issues/1")).rejects.toMatchObject({ status: 401, retryAt: null });
    await app.get("/issues/1");
    expect(calls.filter((call) => call.url.endsWith("/access_tokens"))).toHaveLength(2);

    answerNext(new Response("{}", { status: 403, headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "1796410800" } }));
    const refused = await app.get("/issues/1").catch((error: unknown) => error);
    expect(refused).toBeInstanceOf(GithubRefused);
    expect((refused as GithubRefused).retryAt).toEqual(new Date(1796410800 * 1000));
    expect((refused as GithubRefused).message).toBe("GitHub answered HTTP 403 for GET /repos/acme/app/issues/1.");
  });
});

describe("what a row holds", () => {
  it("is an issue or a pull request, with its epic, people and labels", () => {
    expect(
      toRow(
        issue(6785, "2026-12-04T16:59:57Z", {
          parent_issue_url: "https://api.github.com/repos/frapplive/Frapp/issues/6608",
          assignees: [{ login: "octo-owner" }, null],
          labels: [{ name: "P2", color: "ededed" }, "plain", { name: "" }],
          comments: 3,
        }),
      ),
    ).toMatchObject({ number: 6785, is_pull: false, parent_number: 6608, assignees: ["octo-owner"], labels: [{ name: "P2", color: "ededed" }, { name: "plain", color: "" }], comments: 3, draft: false, merged_at: null });
    expect(toRow(issue(6784, "2026-12-04T17:00:00Z", { pull_request: { merged_at: "2026-12-04T18:00:00Z" }, draft: true, state: "closed" }))).toMatchObject({
      is_pull: true,
      draft: true,
      state: "closed",
      merged_at: "2026-12-04T18:00:00Z",
    });
    expect(() => toRow({ ...issue(1, minute(1)), title: undefined as unknown as string })).toThrow(/without a number, a title or its dates/);
  });

  it("keeps who asked for it, and the issues a pull request's body says it closes", () => {
    expect(toRow(issue(7, minute(1), { body: "Asked by: Paul, 2026-12-04\n\nFixes #3" }))).toMatchObject({ asked_by: "Paul", closes: [] });
    expect(toRow(issue(8, minute(1), { body: "Fixes #3, closes #3 and resolves #5.", pull_request: {} }))).toMatchObject({ asked_by: null, closes: [3, 5] });
    expect(toRow(issue(9, minute(1), { body: null }))).toMatchObject({ asked_by: null, closes: [] });
  });

  it("finds who asked on an issue's line or a pull request's, and takes no long or empty answer for a name", () => {
    expect(askedByLine("Asked by: Paul, 2026-12-04")).toBe("Paul");
    expect(askedByLine("**Asked by:** Shawn (in chat)")).toBe("Shawn");
    expect(askedByLine("Intro\n\nAsked by: pre-push review of PR #1\n")).toBe("pre-push review of PR #1");
    expect(askedByLine("_Requested by **Paul** · [project thread](https://example.test)_")).toBe("Paul");
    expect(askedByLine("No such line")).toBeNull();
    expect(askedByLine(null)).toBeNull();
    expect(askedByLine(`Asked by: ${"x".repeat(80)}`)).toBeNull();
    for (const nobody of ["none", "None", "nobody", "n/a", "--"]) expect(askedByLine(`Asked by: ${nobody}`)).toBeNull();
  });

  it("finds the issues a pull request closes, in the words GitHub itself acts on", () => {
    expect(closedBy("Fixes #12 and closes #3.\nResolved #9. Mentions #40.")).toEqual([12, 3, 9]);
    expect(closedBy(null)).toEqual([]);
  });

  it("is never replaced by an older answer, and is by one of the same moment", async () => {
    const db = await database();
    expect(await storeItems(db, [issue(1, minute(5), { title: "Newer" })], NOON)).toBe(1);
    expect(await storeItems(db, [issue(1, minute(4), { title: "Older" })], NOON)).toBe(0);
    // An epic is not touched when a sub-issue joins it, so the same moment can carry a change.
    expect(await storeItems(db, [issue(1, minute(5), { title: "Same moment", parent_issue_url: "https://api.github.com/repos/a/b/issues/9" })], NOON)).toBe(1);
    const { rows } = await db.query("select title, parent_number from console.github_items");
    expect(rows).toEqual([{ title: "Same moment", parent_number: 9 }]);
    // Two answers for one number in one page: the later one stays, and the statement does not fail.
    expect(await storeItems(db, [issue(2, minute(1), { title: "First" }), issue(2, minute(1), { title: "Second" })], NOON)).toBe(1);
    expect(await storeItems(db, [], NOON)).toBe(0);
  });
});

describe("the copy", () => {
  it("is made whole the first time, a page at a time, and then only reads what changed", async () => {
    const db = await database();
    const all = Array.from({ length: 2 * PAGE + 30 }, (_, index) => issue(index + 1, minute(index)));
    const github = fakeGithub(all);
    let clock = NOON;
    const copy = createGithubCopy({ db, app: github.app, now: () => clock, log: () => {} });

    expect(await copy.refresh()).toBe("full");
    expect(await numbers(db)).toEqual(all.map((item) => item.number));
    const state = await copyState(db);
    expect(state).toMatchObject({ items: 230, fullCopyAt: NOON, lastReadAt: NOON, lastError: null });
    expect(state.caughtUpTo).toEqual(new Date(minute(229)));
    expect(github.asked).toHaveLength(3);

    // Nothing changed: one request, which finds only the newest item again.
    github.asked.length = 0;
    clock = new Date(NOON.getTime() + 300_000);
    expect(await copy.refresh()).toBe("caught_up");
    expect(github.asked).toHaveLength(1);

    github.set(issue(7, "2026-12-04T17:03:00Z", { title: "Changed", state: "closed", state_reason: "completed" }));
    github.set(issue(999, "2026-12-04T17:04:00Z"));
    expect(await copy.refresh()).toBe("caught_up");
    const { rows } = await db.query("select title, state, state_reason from console.github_items where number = 7");
    expect(rows).toEqual([{ title: "Changed", state: "closed", state_reason: "completed" }]);
    expect((await copyState(db)).caughtUpTo).toEqual(new Date("2026-12-04T17:04:00Z"));
    expect((await copyState(db)).items).toBe(231);
  });

  it("gets past more than a page of items changed in the same moment", async () => {
    const db = await database();
    // A bulk edit: 250 items carry one timestamp, then a few later ones.
    const bulk = Array.from({ length: 250 }, (_, index) => issue(index + 1, minute(10)));
    const later = [issue(900, minute(11)), issue(901, minute(12))];
    const github = fakeGithub([...bulk, ...later]);
    const copy = createGithubCopy({ db, app: github.app, now: () => NOON, log: () => {} });
    await copy.refresh();
    expect((await copyState(db)).items).toBe(252);
  });

  it("carries on a first copy that was cut short from where it had reached", async () => {
    const db = await database();
    const all = Array.from({ length: 2 * PAGE + 30 }, (_, index) => issue(index + 1, minute(index)));
    const github = fakeGithub(all);
    const logs: string[] = [];
    const copy = createGithubCopy({ db, app: github.app, now: () => NOON, log: (line) => logs.push(line) });
    // GitHub fails after the first page.
    const real = github.app.get.bind(github.app);
    let calls = 0;
    github.app.get = ((path: string) => (++calls === 2 ? Promise.reject(new GithubRefused(502, "GET /issues")) : real(path))) as GithubApp["get"];
    await expect(copy.refresh()).rejects.toThrow("GitHub answered HTTP 502");
    const cut = await copyState(db);
    expect(cut).toMatchObject({ items: PAGE, fullCopyAt: null });
    expect(cut.lastError).toBe("the first copy: GitHub answered HTTP 502 for GET /issues.");
    expect(logs.some((line) => line.includes("github_copy_failed"))).toBe(true);

    github.asked.length = 0;
    expect(await copy.refresh()).toBe("full");
    expect((await copyState(db)).items).toBe(230);
    expect((await copyState(db)).lastError).toBeNull();
    // It did not start over: the first question already carries where it had reached.
    expect(github.asked[0]).toContain("since=");
    expect(github.asked).toHaveLength(2);
  });

  it("reads everything again once a day, which is how a change that moves no clock is found", async () => {
    const db = await database();
    const github = fakeGithub([issue(1, minute(1)), issue(2, minute(2))]);
    let clock = NOON;
    const copy = createGithubCopy({ db, app: github.app, now: () => clock, log: () => {} });
    await copy.refresh();
    // A sub-issue joins an epic: GitHub leaves its updated_at as it was.
    github.set(issue(1, minute(1), { parent_issue_url: "https://api.github.com/repos/a/b/issues/2" }));
    clock = new Date(NOON.getTime() + 3_600_000);
    expect(await copy.refresh()).toBe("caught_up");
    expect((await db.query("select parent_number from console.github_items where number = 1")).rows).toEqual([{ parent_number: null }]);
    clock = new Date(NOON.getTime() + 25 * 3_600_000);
    expect(await copy.refresh()).toBe("full");
    expect((await db.query("select parent_number from console.github_items where number = 1")).rows).toEqual([{ parent_number: 2 }]);
  });

  it("waits out a spent allowance instead of asking again", async () => {
    const db = await database();
    const github = fakeGithub([issue(1, minute(1))]);
    let clock = NOON;
    const copy = createGithubCopy({ db, app: github.app, now: () => clock, log: () => {} });
    const back = new Date(NOON.getTime() + 20 * 60_000);
    github.fail(() => new GithubRefused(403, "GET /issues", back));
    await expect(copy.refresh()).rejects.toThrow("HTTP 403");
    github.fail(null);
    github.asked.length = 0;
    expect(await copy.refresh()).toBe("waiting");
    expect(github.asked).toHaveLength(0);
    clock = new Date(back.getTime() + 1000);
    expect(await copy.refresh()).toBe("full");
  });

  it("still catches up while the daily whole copy keeps failing, and tries that again an hour later", async () => {
    const db = await database();
    const github = fakeGithub([issue(1, minute(1)), issue(2, minute(2))]);
    let clock = NOON;
    const copy = createGithubCopy({ db, app: github.app, now: () => clock, log: () => {} });
    await copy.refresh();

    // A day on, the whole list fails every time; a question with `since` is still answered.
    const real = github.app.get.bind(github.app);
    let whole: "fails" | "works" = "fails";
    github.app.get = ((path: string) =>
      whole === "fails" && path.startsWith("/issues?") && !path.includes("since=") ? Promise.reject(new GithubRefused(502, "GET /issues")) : real(path)) as GithubApp["get"];
    clock = new Date(NOON.getTime() + 25 * 3_600_000);
    github.set(issue(2, "2026-12-05T17:30:00Z", { title: "Changed while the delivery was missed" }));
    await expect(copy.refresh()).rejects.toThrow("HTTP 502");
    expect((await db.query("select title from console.github_items where number = 2")).rows).toEqual([{ title: "Changed while the delivery was missed" }]);
    const state = await copyState(db);
    expect(state.caughtUpTo).toEqual(new Date("2026-12-05T17:30:00Z"));
    expect(state.fullCopyAt).toEqual(NOON);
    expect(state.lastError).toBe("the whole copy: GitHub answered HTTP 502 for GET /issues.");

    // Five minutes later only the catch-up is asked, and Health still says the whole copy is failing.
    github.asked.length = 0;
    clock = new Date(clock.getTime() + 300_000);
    expect(await copy.refresh()).toBe("caught_up");
    expect(github.asked).toHaveLength(1);
    expect(github.asked[0]).toContain("since=");
    const between = await copyState(db);
    expect(between.lastReadAt).toEqual(clock);
    expect(copyLines(between, clock)).toContain("Failing: the whole copy: GitHub answered HTTP 502 for GET /issues.");

    whole = "works";
    clock = new Date(clock.getTime() + 3_600_000);
    expect(await copy.refresh()).toBe("full");
    expect((await copyState(db)).lastError).toBeNull();
  });

  it("gets past one item it cannot store, and stores the rest of its page", async () => {
    const db = await database();
    const noTitle = { ...issue(2, minute(2)), title: undefined } as unknown as GithubIssue;
    const github = fakeGithub([
      issue(1, minute(1), { title: "A NUL\u0000 in the title", body: "and\u0000 in the body" }),
      noTitle,
      issue(3, minute(3), { created_at: "not a date" }),
      issue(4, minute(4)),
    ]);
    const logs: string[] = [];
    const copy = createGithubCopy({ db, app: github.app, now: () => NOON, log: (line) => logs.push(line) });
    expect(await copy.refresh()).toBe("full");
    expect(await numbers(db)).toEqual([1, 4]);
    expect((await db.query("select title, body from console.github_items where number = 1")).rows).toEqual([{ title: "A NUL in the title", body: "and in the body" }]);
    const skipped = logs.filter((line) => line.includes("github_copy_item_skipped")).map((line) => (JSON.parse(line) as { number: number }).number);
    expect(skipped.sort()).toEqual([2, 3]);
    expect((await copyState(db)).caughtUpTo).toEqual(new Date(minute(4)));
  });

  it("throws when nothing in an answer can be stored, because that is not one item's fault", async () => {
    const db = await database();
    const noTitle = { ...issue(2, minute(2)), title: undefined } as unknown as GithubIssue;
    await expect(storeItems(db, [noTitle], NOON)).rejects.toThrow("without a number, a title or its dates");
    await expect(storeItems(db, [issue(3, minute(3), { created_at: "not a date" }), issue(4, "nor this")], NOON)).rejects.toThrow();
    expect(await numbers(db)).toEqual([]);
  });

  it("drops an issue deleted on GitHub while its delivery was missed, at the next whole copy", async () => {
    const db = await database();
    const github = fakeGithub([issue(1, minute(1)), issue(2, minute(2)), issue(3, minute(3))]);
    let clock = NOON;
    const logs: string[] = [];
    const copy = createGithubCopy({ db, app: github.app, now: () => clock, log: (line) => logs.push(line) });
    await copy.refresh();
    github.issues.delete(2);
    clock = new Date(NOON.getTime() + 3_600_000);
    expect(await copy.refresh()).toBe("caught_up");
    expect(await numbers(db)).toEqual([1, 2, 3]);
    clock = new Date(NOON.getTime() + 25 * 3_600_000);
    expect(await copy.refresh()).toBe("full");
    expect(await numbers(db)).toEqual([1, 3]);
    expect(logs.some((line) => line.includes('"github_copy_dropped"') && line.includes("[2]"))).toBe(true);
  });

  it("drops nothing when a whole list is missing more than a deletion or two would explain", async () => {
    const db = await database();
    const all = Array.from({ length: DROP_AT_MOST + 5 }, (_, index) => issue(index + 1, minute(index)));
    const github = fakeGithub(all);
    let clock = NOON;
    const logs: string[] = [];
    const copy = createGithubCopy({ db, app: github.app, now: () => clock, log: (line) => logs.push(line) });
    await copy.refresh();
    // GitHub's list comes back nearly empty.
    for (const item of all.slice(1)) github.issues.delete(item.number);
    clock = new Date(NOON.getTime() + 25 * 3_600_000);
    expect(await copy.refresh()).toBe("full");
    expect(await numbers(db)).toHaveLength(DROP_AT_MOST + 5);
    expect(logs.some((line) => line.includes('"github_copy_kept_missing"'))).toBe(true);
  });
});

describe("what the list of issues leaves out (#7181)", () => {
  const REPO = "https://api.github.com/repos/frapplive/Frapp";
  /** GitHub answering the two reads, 100 at a time: an epic's sub-issues in its own order, and what an issue's links say block it. */
  function answering(children: Map<number, number[]>, blockers: Map<number, { number: number; repository_url: string }[]>) {
    const asked: string[] = [];
    const app = {
      get<T>(path: string) {
        asked.push(path);
        const match = /^\/issues\/(\d+)\/(sub_issues|dependencies\/blocked_by)\?per_page=(\d+)&page=(\d+)$/.exec(path);
        if (!match) return Promise.reject(new GithubRefused(404, path));
        const [number, per, page] = [match[1], match[3], match[4]].map(Number) as [number, number, number];
        const all = match[2] === "sub_issues" ? (children.get(number) ?? []).map((one) => ({ number: one, repository_url: REPO })) : (blockers.get(number) ?? []);
        const from = (page - 1) * per;
        return Promise.resolve({ status: 200, body: all.slice(from, from + per) as T, remaining: 4000, resetAt: null });
      },
    };
    return { app, asked };
  }

  it("stores an epic's sub-issue order across pages, and what its links say block an issue, from this repository only", async () => {
    const db = await database();
    const steps = Array.from({ length: PAGE + 5 }, (_, index) => 1000 + PAGE + 5 - index);
    const under10 = { parent_issue_url: `${REPO}/issues/10` };
    await storeItems(db, [issue(10, "2026-12-01T00:00:00Z"), issue(20, "2026-12-01T00:00:00Z"), issue(1000, "2026-12-01T00:00:00Z"), ...steps.map((number) => issue(number, "2026-12-01T00:00:00Z", under10))], NOON);
    const { app, asked } = answering(
      // #1000 is listed too, but the copy holds it under no parent: GitHub named another repository's #1000.
      new Map([[10, [...steps.slice(0, 3), 1000, ...steps.slice(3)]]]),
      new Map([[20, [{ number: 6451, repository_url: REPO }, { number: 7, repository_url: "https://api.github.com/repos/frapplive/other" }]]]),
    );
    await readOrder(db, app, [
      issue(10, "2026-12-01T00:00:00Z", { repository_url: REPO, sub_issues_summary: { total: steps.length }, issue_dependencies_summary: { total_blocked_by: 0 } }),
      issue(20, "2026-12-01T00:00:00Z", { repository_url: REPO, sub_issues_summary: { total: 0 }, issue_dependencies_summary: { total_blocked_by: 2 } }),
      // No summary, and a pull request: nothing is asked.
      issue(30, "2026-12-01T00:00:00Z"),
      issue(40, "2026-12-01T00:00:00Z", { pull_request: {}, sub_issues_summary: { total: 3 } }),
    ]);
    expect(asked).toEqual(["/issues/10/sub_issues?per_page=100&page=1", "/issues/10/sub_issues?per_page=100&page=2", "/issues/20/dependencies/blocked_by?per_page=100&page=1"]);
    const { rows } = await db.query<{ number: number; sub_position: number | null }>("select number, sub_position from console.github_items where number > 1000 order by sub_position");
    expect(rows.map((row) => row.number)).toEqual(steps);
    expect(rows.at(-1)?.sub_position).toBe(PAGE + 6);
    expect((await db.query<{ sub_position: number | null }>("select sub_position from console.github_items where number = 1000")).rows[0]?.sub_position).toBeNull();
    const links = async (number: number) => (await db.query<{ blocked_by: number[] }>("select blocked_by from console.github_items where number = $1", [number])).rows[0]?.blocked_by;
    expect(await links(20)).toEqual([6451]);
    // A link removed: the summary says none, and the stored ones are cleared with no request.
    asked.length = 0;
    await readOrder(db, app, [issue(20, "2026-12-02T00:00:00Z", { issue_dependencies_summary: { total_blocked_by: 0 } })]);
    expect(asked).toEqual([]);
    expect(await links(20)).toEqual([]);
  });

  it("reads them with every copy and delivery, and one issue's failed read costs the others nothing", async () => {
    const db = await database();
    const github = fakeGithub([
      issue(10, minute(1), { sub_issues_summary: { total: 2 }, issue_dependencies_summary: { total_blocked_by: 0 } }),
      issue(11, minute(1), { parent_issue_url: `${REPO}/issues/10`, issue_dependencies_summary: { total_blocked_by: 1 } }),
      issue(12, minute(1), { parent_issue_url: `${REPO}/issues/10`, issue_dependencies_summary: { total_blocked_by: 1 } }),
    ]);
    const answers = new Map<string, unknown>([
      ["/issues/10/sub_issues?per_page=100&page=1", [{ number: 12 }, { number: 11 }]],
      ["/issues/12/dependencies/blocked_by?per_page=100&page=1", [{ number: 11 }]],
    ]);
    const read = github.app.get.bind(github.app);
    const app = {
      ...github.app,
      get<T>(path: string) {
        if (!/\/(sub_issues|dependencies)/.test(path)) return read<T>(path);
        // #11's links cannot be read: #12's still are.
        const body = answers.get(path);
        return body === undefined ? Promise.reject(new GithubRefused(500, path)) : Promise.resolve({ status: 200, body: body as T, remaining: 4000, resetAt: null });
      },
    };
    const logs: string[] = [];
    const copy = createGithubCopy({ db, app, now: () => NOON, log: (line) => logs.push(line) });
    await copy.refresh();
    const row = async (number: number) => (await db.query<{ sub_position: number | null; blocked_by: number[] }>("select sub_position, blocked_by from console.github_items where number = $1", [number])).rows[0];
    expect(await row(12)).toEqual({ sub_position: 1, blocked_by: [11] });
    expect(await row(11)).toEqual({ sub_position: 2, blocked_by: [] });
    expect(logs.some((line) => line.includes("github_copy_order_failed") && line.includes('"number":11'))).toBe(true);
    // A link removed on GitHub: its delivery re-reads both issues, and #12's summary now says none.
    github.set(issue(12, minute(2), { parent_issue_url: `${REPO}/issues/10`, issue_dependencies_summary: { total_blocked_by: 0 } }));
    const { settled } = await copy.deliver({ id: "dep-1", event: "issue_dependencies", payload: { action: "blocked_by_removed", blocked_issue: { number: 12 }, blocking_issue: { number: 11 } } });
    await settled;
    expect((await row(12))?.blocked_by).toEqual([]);
  });

  it("keeps a re-read issue's order and links, which the list's row does not carry", async () => {
    const db = await database();
    await storeItems(db, [issue(1, "2026-12-01T00:00:00Z")], NOON);
    await db.query("update console.github_items set sub_position = 3, blocked_by = '[2]'::jsonb where number = 1");
    await storeItems(db, [issue(1, "2026-12-02T00:00:00Z", { title: "Renamed" })], NOON);
    const { rows } = await db.query<{ title: string; sub_position: number; blocked_by: number[] }>("select title, sub_position, blocked_by from console.github_items where number = 1");
    expect(rows[0]).toEqual({ title: "Renamed", sub_position: 3, blocked_by: [2] });
  });
});

describe("a delivery", () => {
  it("names what changed, and the console reads that again from GitHub", async () => {
    const db = await database();
    const github = fakeGithub([issue(5, minute(9), { title: "As GitHub has it now" })]);
    const logs: string[] = [];
    const copy = createGithubCopy({ db, app: github.app, now: () => NOON, log: (line) => logs.push(line) });
    // The payload is older than GitHub's present state; it is only a hint.
    const first = await copy.deliver({ id: "d-1", event: "issues", payload: { action: "edited", issue: { number: 5, title: "As the payload had it" } } });
    expect(first.taken).toBe(true);
    await first.settled;
    expect((await db.query("select title from console.github_items")).rows).toEqual([{ title: "As GitHub has it now" }]);
    expect(github.asked).toEqual(["/issues/5"]);
    expect((await copyState(db)).lastDeliveryAt).toEqual(NOON);

    // The same delivery again changes nothing and asks GitHub nothing.
    const again = await copy.deliver({ id: "d-1", event: "issues", payload: { issue: { number: 5 } } });
    expect(again.taken).toBe(false);
    expect(github.asked).toHaveLength(1);

    const ping = await copy.deliver({ id: "d-2", event: "ping", payload: { zen: "Keep it logically awesome." } });
    expect(ping.taken).toBe(true);
    expect(logs).toContain(JSON.stringify({ event: "github_ping", delivery: "d-2" }));
  });

  it("reads both ends of a sub-issue change, and a pull request by its number", () => {
    expect(namedIn("sub_issues", { action: "sub_issue_added", sub_issue: { number: 6785 }, parent_issue: { number: 6608 } })).toEqual({ read: [6785, 6608], gone: [], ...NOTHING_MORE });
    // A closed pull request's item is read again; its details are not, and the queue it may have left is.
    expect(namedIn("pull_request", { action: "closed", pull_request: { number: 6784 } })).toEqual({ read: [6784], gone: [], pulls: [], shas: [], queue: true });
    expect(namedIn("pull_request", { action: "synchronize", pull_request: { number: 6784 } })).toEqual({ read: [6784], gone: [], pulls: [6784], shas: [], queue: true });
    // A label, an assignee or a review request changes nothing a detail read holds: the item alone is read.
    for (const action of ["labeled", "unlabeled", "assigned", "review_requested"]) {
      expect(namedIn("pull_request", { action, pull_request: { number: 6784 } })).toEqual({ read: [6784], gone: [], pulls: [], shas: [], queue: false });
    }
    expect(namedIn("issue_comment", { action: "created", issue: { number: 12 }, comment: {} })).toEqual({ read: [12], gone: [], ...NOTHING_MORE });
    expect(namedIn("issues", { action: "deleted", issue: { number: 12 } })).toEqual({ read: [], gone: [12], ...NOTHING_MORE });
    expect(namedIn("issues", { action: "transferred", issue: { number: 12 } })).toEqual({ read: [], gone: [12], ...NOTHING_MORE });
    expect(namedIn("ping", { zen: "x" })).toEqual({ read: [], gone: [], ...NOTHING_MORE });
    expect(namedIn("issues", null)).toEqual({ read: [], gone: [], ...NOTHING_MORE });
  });

  it("reads both ends of a dependency link added or removed (#7181)", () => {
    expect(namedIn("issue_dependencies", { action: "blocked_by_added", blocked_issue: { number: 6460 }, blocking_issue: { number: 6451 } })).toEqual({ read: [6460, 6451], gone: [], ...NOTHING_MORE });
    expect(namedIn("issue_dependencies", { action: "blocked_by_removed", blocked_issue: { number: 6460 }, blocking_issue: { number: 6451 } })).toEqual({ read: [6460, 6451], gone: [], ...NOTHING_MORE });
  });

  it("reads a reviewed pull request and its details again, and only the item for a comment on its code", () => {
    expect(namedIn("pull_request_review", { action: "submitted", pull_request: { number: 6809 } })).toEqual({ read: [6809], gone: [], pulls: [6809], shas: [], queue: false });
    for (const event of ["pull_request_review_comment", "pull_request_review_thread"]) {
      expect(namedIn(event, { action: "created", pull_request: { number: 6809 } })).toEqual({ read: [6809], gone: [], ...NOTHING_MORE });
    }
  });

  it("reads the details of the pull requests a finished check names, by number and by commit", () => {
    const sha = "a".repeat(40);
    const suite = { head_sha: sha, pull_requests: [{ number: 6809 }, { number: 6809 }, { id: 1 }] };
    expect(namedIn("check_suite", { action: "completed", check_suite: suite })).toEqual({ read: [], gone: [], pulls: [6809], shas: [sha], queue: false });
    expect(namedIn("check_suite", { action: "rerequested", check_suite: suite })).toMatchObject({ pulls: [6809], shas: [sha] });
    // Only just asked for: nothing has run, and the push that asked is a pull request delivery of its own.
    expect(namedIn("check_suite", { action: "requested", check_suite: suite })).toEqual({ read: [], gone: [], ...NOTHING_MORE });
    expect(namedIn("check_run", { action: "created", check_run: suite })).toEqual({ read: [], gone: [], ...NOTHING_MORE });
    expect(namedIn("check_run", { action: "completed", check_run: { head_sha: sha } })).toEqual({ read: [], gone: [], pulls: [], shas: [sha], queue: false });
    expect(namedIn("status", { sha, state: "success", context: "ci" })).toEqual({ read: [], gone: [], pulls: [], shas: [sha], queue: false });
    // A commit is taken only when it reads as one.
    expect(namedIn("status", { sha: "'; drop table", state: "success" })).toEqual({ read: [], gone: [], ...NOTHING_MORE });
    expect(namedIn("merge_group", { action: "checks_requested", merge_group: { head_ref: "refs/heads/gh-readonly-queue/main/pr-1-abc" } })).toEqual({ read: [], gone: [], pulls: [], shas: [], queue: true });
  });

  it("takes the events it has no use for yet without reading anything", () => {
    const nothing = { read: [], gone: [], ...NOTHING_MORE };
    expect(namedIn("workflow_run", { action: "completed", workflow_run: { id: 1, pull_requests: [{ number: 6809 }] } })).toEqual(nothing);
    expect(namedIn("deployment_status", { deployment_status: { state: "success" }, deployment: { environment: "staging" } })).toEqual(nothing);
    expect(namedIn("push", { ref: "refs/heads/main", commits: [] })).toEqual(nothing);
  });

  it("removes an issue GitHub deleted, or no longer answers for", async () => {
    const db = await database();
    const github = fakeGithub([issue(1, minute(1)), issue(2, minute(2)), issue(3, minute(3))]);
    const copy = createGithubCopy({ db, app: github.app, now: () => NOON, log: () => {} });
    await copy.refresh();
    await (await copy.deliver({ id: "d-1", event: "issues", payload: { action: "deleted", issue: { number: 1 } } })).settled;
    github.issues.delete(2);
    await (await copy.deliver({ id: "d-2", event: "issues", payload: { action: "edited", issue: { number: 2 } } })).settled;
    expect(await numbers(db)).toEqual([3]);
  });

  it("that cannot be read leaves an error on record, and the catch-up read clears it", async () => {
    const db = await database();
    const github = fakeGithub([issue(1, minute(1))]);
    const copy = createGithubCopy({ db, app: github.app, now: () => NOON, log: () => {} });
    await copy.refresh();
    github.set(issue(1, minute(30), { title: "Changed" }));
    github.fail(() => new GithubRefused(502, "GET /issues/1"));
    await (await copy.deliver({ id: "d-1", event: "issues", payload: { issue: { number: 1 } } })).settled;
    expect((await copyState(db)).lastError).toBe("reading again after a issues delivery: GitHub answered HTTP 502 for GET /issues/1.");
    github.fail(null);
    await copy.refresh();
    expect((await copyState(db)).lastError).toBeNull();
    expect((await db.query("select title from console.github_items")).rows).toEqual([{ title: "Changed" }]);
  });

  it("whose reading failed is taken again when GitHub is asked to send it again, and is owed to the next refresh", async () => {
    const db = await database();
    const github = fakeGithub([issue(1, minute(1)), issue(2, minute(2))]);
    let clock = NOON;
    const copy = createGithubCopy({ db, app: github.app, now: () => clock, log: () => {} });
    await copy.refresh();
    // A sub-issue joins an epic, which moves no clock, and GitHub is down when the console reads it again.
    github.set(issue(1, minute(1), { parent_issue_url: "https://api.github.com/repos/a/b/issues/2" }));
    github.fail(() => new GithubRefused(502, "GET /issues/1"));
    const payload = { action: "sub_issue_added", sub_issue: { number: 1 }, parent_issue: { number: 2 } };
    const first = await copy.deliver({ id: "d-1", event: "sub_issues", payload });
    expect(first.taken).toBe(true);
    await first.settled;
    expect((await db.query("select id from console.github_deliveries")).rows).toEqual([]);
    expect((await db.query("select parent_number from console.github_items where number = 1")).rows).toEqual([{ parent_number: null }]);

    // GitHub still fails for that one item: it stays owed, and the catch-up read is not held up by it.
    const real = github.app.get.bind(github.app);
    github.fail(null);
    github.app.get = ((path: string) => (path === "/issues/1" ? Promise.reject(new GithubRefused(502, "GET /issues/1")) : real(path))) as GithubApp["get"];
    expect(await copy.refresh()).toBe("caught_up");
    github.app.get = real;

    // The next refresh reads what the delivery named, although nothing that asks "what changed since" could find it.
    clock = new Date(NOON.getTime() + 300_000);
    expect(await copy.refresh()).toBe("caught_up");
    expect((await db.query("select parent_number from console.github_items where number = 1")).rows).toEqual([{ parent_number: 2 }]);

    // And the same delivery sent again from the App's page is new, not a repeat.
    const again = await copy.deliver({ id: "d-1", event: "sub_issues", payload });
    expect(again.taken).toBe(true);
    await again.settled;
    expect((await copy.deliver({ id: "d-1", event: "sub_issues", payload })).taken).toBe(false);
  });

  it("is counted when it is remembered and not when it is a repeat", async () => {
    const db = await database();
    let clock = NOON;
    const copy = createGithubCopy({ db, app: fakeGithub().app, now: () => clock, log: () => {} });
    expect((await copy.deliver({ id: "p-1", event: "ping", payload: {} })).taken).toBe(true);
    expect((await copyState(db)).lastDeliveryAt).toEqual(NOON);
    clock = new Date(NOON.getTime() + 60_000);
    expect((await copy.deliver({ id: "p-1", event: "ping", payload: {} })).taken).toBe(false);
    expect((await copyState(db)).lastDeliveryAt).toEqual(NOON);
  });

  it("is forgotten after a week", async () => {
    const db = await database();
    const copy = createGithubCopy({ db, app: fakeGithub().app, now: () => new Date(NOON.getTime() - 8 * 86_400_000), log: () => {} });
    await copy.deliver({ id: "old", event: "ping", payload: {} });
    await createGithubCopy({ db, app: fakeGithub().app, now: () => NOON, log: () => {} }).deliver({ id: "new", event: "ping", payload: {} });
    expect(await sweepDeliveries(db, NOON)).toBe(1);
    expect((await db.query("select id from console.github_deliveries")).rows).toEqual([{ id: "new" }]);
  });
});

describe("telling the open pages", () => {
  it("tells them after a catch-up read, and after a delivery whose read failed, so neither is left to a reload", async () => {
    const db = await database();
    const github = fakeGithub([issue(5, minute(9))]);
    const told: boolean[] = [];
    const copy = createGithubCopy({ db, app: github.app, now: () => NOON, log: () => {}, changed: ({ items }) => told.push(items) });
    await copy.refresh();
    expect(told).toEqual([true]);
    github.fail(() => new Error("GitHub is down"));
    const { settled } = await copy.deliver({ id: "fails-1", event: "issues", payload: { action: "edited", issue: { number: 5 } } });
    await settled;
    // The failure is on Health, and what was stored before it is news too.
    expect(told).toEqual([true, true]);
  });

  it("carries on when telling them throws", async () => {
    const db = await database();
    const github = fakeGithub([issue(5, minute(9))]);
    const copy = createGithubCopy({ db, app: github.app, now: () => NOON, log: () => {}, changed: () => { throw new Error("no pages"); } });
    await expect(copy.refresh()).resolves.toBe("full");
    expect(await numbers(db)).toEqual([5]);
  });
});

describe("the route GitHub posts to", () => {
  const sign = (body: string, secret = SECRET) => `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;
  const post = (origin: string, body: string, headers: Record<string, string>) =>
    fetch(`${origin}/hooks/github`, { method: "POST", body, headers: { "Content-Type": "application/json", ...headers } });

  async function connected() {
    const db = await database();
    const github = fakeGithub([issue(5, minute(9))]);
    const copy = createGithubCopy({ db, app: github.app, now: () => NOON, log: () => {} });
    running = await start({ db, copy: () => ({ webhookSecret: SECRET, copy, app: github.app }) });
    return { db, github, origin: running.origin, logs: running.logs };
  }

  it("takes a signed delivery from a caller with no session, and applies it", async () => {
    const { db, origin } = await connected();
    const body = JSON.stringify({ action: "opened", issue: { number: 5 } });
    const response = await post(origin, body, { "X-Hub-Signature-256": sign(body), "X-GitHub-Event": "issues", "X-GitHub-Delivery": "abc-1" });
    expect(response.status).toBe(202);
    await expect.poll(() => numbers(db)).toEqual([5]);
    // GitHub sending it again gets a plain 200 and nothing is read twice.
    const again = await post(origin, body, { "X-Hub-Signature-256": sign(body), "X-GitHub-Event": "issues", "X-GitHub-Delivery": "abc-1" });
    expect(again.status).toBe(200);
  });

  it("tells the open pages once what a delivery named is stored, so a page that fetches itself finds it", async () => {
    const db = await database();
    const github = fakeGithub([issue(5, minute(9))]);
    const live = createLive();
    // As main.ts wires it.
    const copy = createGithubCopy({ db, app: github.app, now: () => NOON, log: () => {}, changed: ({ items, numbers }) => announce(live, areasForCopy(items), numbers ?? null) });
    running = await start({ db, copy: () => ({ webhookSecret: SECRET, copy, app: github.app }), live });
    const browser = running.browser();
    await browser.signIn(OWNER);
    const issues = await listen(running.origin, browser, "/live?areas=issues");
    const pulls = await listen(running.origin, browser, "/live?areas=pulls");
    const facts = await listen(running.origin, browser, "/live?facts=issues");
    const body = JSON.stringify({ action: "opened", issue: { number: 5 } });
    const sent = performance.now();
    expect((await post(running.origin, body, { "X-Hub-Signature-256": sign(body), "X-GitHub-Event": "issues", "X-GitHub-Delivery": "live-1" })).status).toBe(202);
    const heard = await issues.next("changed");
    expect(heard?.data).toEqual({ areas: ["issues"] });
    expect((heard?.at ?? Infinity) - sent).toBeLessThan(2_000);
    // Stored before it was told: the row is there the moment the page hears.
    expect(await numbers(db)).toEqual([5]);
    // A React page hears the item the delivery read again as well as its list, so a read of #5 alone is dropped too (#7186).
    expect((await facts.next("changed"))?.data).toEqual({ facts: ["issues", "issue:5"] });
    await facts.close();
    await pulls.drop();
    // A place in the merge queue changing reaches a page of pull requests: #5 is held as queued, and the queue now holds nothing.
    await db.query(
      "insert into console.github_pulls (number, head_sha, head_ref, base_ref, additions, deletions, changed_files, mergeable, mergeable_state, auto_merge, " +
        "checks_total, checks_passed, checks_failed, checks_running, failed_checks, review, in_queue, item_updated_at, read_at) " +
        "values (5, $1, 'claude/five', 'main', 1, 1, 1, true, 'clean', false, 1, 1, 0, 0, '[]'::jsonb, 'none', true, $2, $2)",
      ["a".repeat(40), NOON],
    );
    const queued = JSON.stringify({ action: "checks_requested", merge_group: { head_ref: "refs/heads/gh-readonly-queue/main/pr-5-abc" } });
    expect((await post(running.origin, queued, { "X-Hub-Signature-256": sign(queued), "X-GitHub-Event": "merge_group", "X-GitHub-Delivery": "live-2" })).status).toBe(202);
    expect((await pulls.next("changed"))?.data).toEqual({ areas: ["pulls"] });
    // Checks and the queue alone are not news to a page of issues.
    expect(await issues.next("changed", 300)).toBeNull();
    await issues.close();
    await pulls.close();
  });

  it("refuses an unsigned or wrongly signed delivery before reading what it says", async () => {
    const { db, origin, logs } = await connected();
    const body = JSON.stringify({ action: "opened", issue: { number: 5 } });
    const headers = { "X-GitHub-Event": "issues", "X-GitHub-Delivery": "abc-2" };
    expect((await post(origin, body, headers)).status).toBe(401);
    expect((await post(origin, body, { ...headers, "X-Hub-Signature-256": sign(body, "guessed") })).status).toBe(401);
    expect((await post(origin, `${body} `, { ...headers, "X-Hub-Signature-256": sign(body) })).status).toBe(401);
    expect(await numbers(db)).toEqual([]);
    expect((await db.query("select id from console.github_deliveries")).rows).toEqual([]);
    expect(logs.filter((entry) => entry.includes("hook_refused"))).toHaveLength(3);
  });

  it("answers 400 to a signed delivery that is not JSON or names no event, 405 to a GET, and 413 past its size", async () => {
    const { origin } = await connected();
    const form = "payload=%7B%7D";
    expect((await post(origin, form, { "X-Hub-Signature-256": sign(form), "X-GitHub-Event": "issues", "X-GitHub-Delivery": "abc-3" })).status).toBe(400);
    expect((await post(origin, "{}", { "X-Hub-Signature-256": sign("{}") })).status).toBe(400);
    const get = await fetch(`${origin}/hooks/github`, { redirect: "manual" });
    expect(get.status).toBe(405);
    const big = "x".repeat(2 * 1024 * 1024 + 1);
    expect((await post(origin, big, { "X-Hub-Signature-256": sign(big), "X-GitHub-Event": "issues", "X-GitHub-Delivery": "abc-4" })).status).toBe(413);
  });

  it("takes a delivery GitHub sends as a form", async () => {
    const { db, origin } = await connected();
    const body = `payload=${encodeURIComponent(JSON.stringify({ action: "opened", issue: { number: 5 } }))}`;
    const response = await post(origin, body, {
      "Content-Type": "application/x-www-form-urlencoded",
      "X-Hub-Signature-256": sign(body),
      "X-GitHub-Event": "issues",
      "X-GitHub-Delivery": "abc-6",
    });
    expect(response.status).toBe(202);
    await expect.poll(() => numbers(db)).toEqual([5]);
  });

  it("reads the bodies of only a few callers at one moment, and none from a caller with no signature", async () => {
    const { origin } = await connected();
    const { hostname, port } = new URL(origin);
    /** A caller who sends its headers and then stalls on its body. */
    const stalled = (signature: string | null) =>
      new Promise<{ request: ClientRequest; status: Promise<number> }>((resolve) => {
        const request = httpRequest({
          hostname,
          port,
          path: "/hooks/github",
          method: "POST",
          headers: { "Content-Type": "application/json", "Content-Length": "1000", ...(signature ? { "X-Hub-Signature-256": signature } : {}) },
        });
        const status = new Promise<number>((done) => {
          request.on("response", (response) => {
            response.resume();
            done(response.statusCode ?? 0);
          });
          request.on("error", () => done(0));
        });
        request.write("{", () => resolve({ request, status }));
      });
    const shaped = `sha256=${"0".repeat(64)}`;

    // No signature of the right shape: answered at once, with the body still unsent.
    const unsigned = await stalled(null);
    expect(await unsigned.status).toBe(401);
    const misshapen = await stalled("sha256=abcd");
    expect(await misshapen.status).toBe(401);

    // Four callers with a signature of the right shape hold a body open; the fifth is turned away.
    const holding = await Promise.all([1, 2, 3, 4].map(() => stalled(shaped)));
    const fifth = await stalled(shaped);
    expect(await fifth.status).toBe(503);
    for (const caller of [unsigned, misshapen, fifth, ...holding]) caller.request.destroy();

    // Once they are gone a real delivery is taken again.
    const body = JSON.stringify({ zen: "Keep it logically awesome." });
    await expect
      .poll(async () => (await post(origin, body, { "X-Hub-Signature-256": sign(body), "X-GitHub-Event": "ping", "X-GitHub-Delivery": `abc-${Math.random()}` })).status)
      .toBe(202);
  });

  it("answers 503 until the App's secrets are stored, so GitHub records the delivery as not taken", async () => {
    running = await start();
    const body = "{}";
    const response = await post(running.origin, body, { "X-Hub-Signature-256": sign(body), "X-GitHub-Event": "ping", "X-GitHub-Delivery": "abc-5" });
    expect(response.status).toBe(503);
  });
});

describe("the Health page's GitHub lines", () => {
  it("say not connected, copying, current, and behind", async () => {
    running = await start();
    const browser = running.browser();
    await browser.signIn(OWNER);
    expect(overviewText((await (await browser.get("/health.json")).json()) as HealthData)).toContain("Not connected|GitHub copy|Not connected");
    await running.stop();

    const db = await database();
    const github = fakeGithub([issue(1, minute(1)), issue(2, minute(2))]);
    let clock = NOON;
    const copy = createGithubCopy({ db, app: github.app, now: () => clock, log: () => {} });
    running = await start({ db, now: () => clock, copy: () => ({ webhookSecret: SECRET, copy, app: github.app }) });
    const signedIn = running.browser();
    await signedIn.signIn(OWNER);
    const page = async () => overviewText((await (await signedIn.get("/health.json")).json()) as HealthData);

    expect(await page()).toContain("First copy under way");
    expect(await page()).toContain("None yet|Last GitHub delivery|None yet");
    await copy.refresh();
    await copy.deliver({ id: "d-1", event: "ping", payload: {} });
    clock = new Date(NOON.getTime() + 12 * 60_000);
    const current = await page();
    expect(current).toContain('Current|GitHub copy|2 issues and pull requests, read 12m ago');
    expect(current).toContain("Received|Last GitHub delivery|December 4, 2026 at 12:00 PM Eastern");

    github.fail(() => new GithubRefused(502, "GET /issues"));
    await copy.refresh().catch(() => {});
    expect(await page()).toContain(
      'Failing|GitHub copy|Failing: the catch-up read: GitHub answered HTTP 502 for GET /issues. Holding 2 issues and pull requests, read 12m ago',
    );
  });

  it("say behind when no whole copy has finished for two days, and failing before a first copy that cannot start", () => {
    const base = { items: 10, caughtUpTo: NOON, lastReadAt: NOON, lastDeliveryAt: null, lastError: null, lastErrorAt: null, pullsReadAt: null, pullsError: null, pullsErrorAt: null };
    const twoDaysOn = new Date(NOON.getTime() + 49 * 3_600_000);
    expect(copyLines({ ...base, fullCopyAt: NOON }, twoDaysOn)).toContain("Behind|");
    expect(copyLines({ ...base, fullCopyAt: NOON }, new Date(NOON.getTime() + 47 * 3_600_000))).toContain("Current|");
    const neverRead = { ...base, items: 0, caughtUpTo: null, lastReadAt: null, fullCopyAt: null, lastError: "the first copy: GitHub answered HTTP 401 for GET /repos/a/b/installation as the App.", lastErrorAt: NOON };
    expect(copyLines(neverRead, NOON)).toContain("Failing: the first copy: GitHub answered HTTP 401");
  });

  it("say why, when the App's values are stored and the console cannot start with them", async () => {
    const reason = "GITHUB_APP_PRIVATE_KEY is not a private key Node can read. Store the whole .pem file GitHub gave, first line to last.";
    expect(copyLines(null, NOON, reason)).toContain(`Can't connect|GitHub copy|Can't connect: ${reason}`);
    expect(copyLines(null, NOON, "<b>")).toContain("Can't connect: <b>");
    running = await start({ copyBlocked: () => "Secret Manager answered HTTP 403 for GITHUB_APP_PRIVATE_KEY in console-test." });
    const browser = running.browser();
    await browser.signIn(OWNER);
    expect(overviewText((await (await browser.get("/health.json")).json()) as HealthData)).toContain("Can't connect: Secret Manager answered HTTP 403 for GITHUB_APP_PRIVATE_KEY in console-test.");
  });
});

describe("the App's secrets", () => {
  const key = { DATABASE_URL: "db", SUPABASE_PUBLISHABLE_KEY: "key" };
  const offline = (() => Promise.reject(new Error("no network expected"))) as typeof fetch;

  it("come from the environment on a developer's machine, all three or none", async () => {
    expect(await loadGithubSecrets({ projectId: "p", env: key, fetchImpl: offline })).toBeNull();
    expect(await loadGithubSecrets({ projectId: "p", env: { ...key, GITHUB_APP_CLIENT_ID: "1", GITHUB_APP_PRIVATE_KEY: "k" }, fetchImpl: offline })).toBeNull();
    expect(
      await loadGithubSecrets({ projectId: "p", env: { ...key, GITHUB_APP_CLIENT_ID: "1", GITHUB_APP_PRIVATE_KEY: "k", GITHUB_WEBHOOK_SECRET: "s" }, fetchImpl: offline }),
    ).toEqual({ clientId: "1", privateKey: "k", webhookSecret: "s" });
  });

  it("come from Secret Manager on the machine, and read as not stored when one is missing", async () => {
    const secretManager = (missing: string | null, broken = false) =>
      ((input: string | URL | Request) => {
        const url = String(input);
        if (url.startsWith("http://metadata")) return Promise.resolve(Response.json({ access_token: "t" }));
        const name = /secrets\/([A-Z_]+)\//.exec(url)?.[1] ?? "";
        if (broken) return Promise.resolve(new Response("{}", { status: 500 }));
        if (name === missing) return Promise.resolve(new Response("{}", { status: 404 }));
        return Promise.resolve(Response.json({ payload: { data: Buffer.from(`value-of-${name}`).toString("base64") } }));
      }) as typeof fetch;
    expect(await loadGithubSecrets({ projectId: "p", env: {}, fetchImpl: secretManager(null) })).toEqual({
      clientId: "value-of-GITHUB_APP_CLIENT_ID",
      privateKey: "value-of-GITHUB_APP_PRIVATE_KEY",
      webhookSecret: "value-of-GITHUB_WEBHOOK_SECRET",
    });
    expect(await loadGithubSecrets({ projectId: "p", env: {}, fetchImpl: secretManager("GITHUB_WEBHOOK_SECRET") })).toBeNull();
    await expect(loadGithubSecrets({ projectId: "p", env: {}, fetchImpl: secretManager(null, true) })).rejects.toThrow("Secret Manager answered HTTP 500");
  });
});

describe("what blocks an issue, stored with it (#7776)", () => {
  const BODIES: [string, string | null][] = [
    ["Plain", "Nothing waits here."],
    ["After #3 lands", "Blocked by #4"],
    ["[human] After #5", "- **Blocked by:** #6, #7 and owner/repo#8\nnot blocked by #9\n> Blocked by #6"],
    ["Self", "Blocked by #10 and #12"],
    ["No body", null],
  ];
  it("is the numbers its words name, worked out when it is stored and for rows stored before, as reading the body says", async () => {
    const db = await database();
    await storeItems(
      db,
      BODIES.map(([title, body], index) => issue(10 + index, minute(index), { title, body })),
      NOON,
    );
    const { rows } = await db.query<{ number: number; title: string; body: string | null; text_blockers: number[] | null }>(
      "select number, title, body, text_blockers from console.github_items order by number",
    );
    for (const row of rows) {
      expect(row.text_blockers, `#${row.number}`).toEqual(textBlockers(row.title, row.body));
      // Read with what was stored, the rule says what it says from the body.
      expect(blockersNamed({ number: row.number, title: row.title, body: null, links: [2], named: row.text_blockers })).toEqual(
        blockersNamed({ number: row.number, title: row.title, body: row.body, links: [2] }),
      );
    }
    expect(rows.find((row) => row.number === 12)?.text_blockers).toEqual([6, 7, 5]);

    // A row stored before the column was is filled once, and only once.
    await db.query("update console.github_items set text_blockers = null where number in (11, 12)");
    expect(await fillTextBlockers(db)).toBe(2);
    expect(await fillTextBlockers(db)).toBe(0);
    const { rows: filled } = await db.query<{ number: number; text_blockers: number[] }>("select number, text_blockers from console.github_items where number in (11, 12) order by number");
    expect(filled.map((row) => row.text_blockers)).toEqual([[4, 3], [6, 7, 5]]);
  });
});
