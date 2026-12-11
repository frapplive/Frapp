import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { ACCESS_READ, APP_ROOT_ID, findRead, LIVE_FACTS, ROUTES, WORK_READ, SHELL_READ } from "../web/routes.js";
import { announce, parseFacts } from "./changes.js";
import { storeItems } from "./github-copy.js";
import { issue } from "./testing/fake-github.js";
import { createLive } from "./live.js";
import { PAGE_HEAD, readWebAssets } from "./http/app-shell.js";
import { SIDEBAR_AREAS } from "./http/pages.js";
import { OWNER, start, STRANGER, WEB, type Running } from "./testing/harness.js";

let running: Running | undefined;
let scratch: string[] = [];
afterEach(async () => {
  await running?.stop();
  running = undefined;
  for (const directory of scratch) rmSync(directory, { recursive: true, force: true });
  scratch = [];
});

async function signedIn(overrides: Parameters<typeof start>[0] = {}) {
  running = await start(overrides);
  const browser = running.browser();
  await browser.signIn(OWNER);
  return { running, browser };
}

describe("a route that has moved to React", () => {
  it("answers the shell page: the bundle by its hashed names, the session's token, and nothing written into it", async () => {
    const { running, browser } = await signedIn();
    const response = await browser.get("/find?q=sign-in");
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/html; charset=utf-8");
    expect(response.headers.get("cache-control")).toBe("no-store");
    const html = await response.text();
    expect(html).toContain(`<link rel="stylesheet" href="${WEB.style.path}">`);
    expect(html).toContain(`<body><div id="${APP_ROOT_ID}"></div><noscript>`);
    // A browser that runs no script is told why the page is empty.
    expect(html).toContain("This page of the console needs JavaScript.");
    // The same start of the head as a server page: how it is read, and the mark.
    expect(html).toContain(PAGE_HEAD);
    expect(await (await browser.get("/roadmap")).text()).toContain(PAGE_HEAD);
    // One script, from the console's own address, and no style or script of the page's own: the content security policy allows neither.
    expect([...html.matchAll(/<script[^>]*>[^<]*/g)].map((match) => match[0])).toEqual([`<script type="module" src="${WEB.script.path}">`]);
    expect(html).not.toMatch(/\sstyle=|<style/);
    const { rows } = await running.db.query<{ csrf_token: string }>("select csrf_token from console.sessions");
    expect(html).toContain(`<meta name="console-csrf" content="${rows[0]?.csrf_token}">`);
    // What was asked is written into the page only as the address of its own read, preloaded with the sidebar's so the
    // browser asks for both while the script loads (#7665): nothing read from the database is.
    expect([...html.matchAll(/<link rel="preload"[^>]*>/g)].map((match) => match[0])).toEqual([
      '<link rel="preload" as="fetch" href="/find.json?q=sign-in&amp;kind=all" crossorigin="anonymous">',
      '<link rel="preload" as="fetch" href="/shell.json" crossorigin="anonymous">',
    ]);
    expect(html.replace(/<link rel="preload"[^>]*>/g, "")).not.toContain("sign-in");
  });

  it("is told nothing while signed out, like every page", async () => {
    running = await start();
    const browser = running.browser();
    for (const path of ["/find", "/find?q=x", WEB.script.path, WEB.style.path]) {
      const response = await browser.get(path);
      expect([path, response.status, response.headers.get("location")]).toEqual([path, 303, "/"]);
    }
  });

  it("serves the bundle to the signed-in, to be kept for good", async () => {
    const { browser } = await signedIn();
    const script = await browser.get(WEB.script.path);
    expect([script.status, script.headers.get("content-type"), script.headers.get("cache-control")]).toEqual([200, "text/javascript; charset=utf-8", "private, max-age=31536000, immutable"]);
    expect(await script.text()).toBe(WEB.script.body.toString());
    const style = await browser.get(WEB.style.path);
    expect([style.status, style.headers.get("content-type")]).toEqual([200, "text/css; charset=utf-8"]);
    expect((await browser.get("/assets/app-OTHERHASH.js")).status).toBe(404);
  });

  it("says so when the build has no bundle, where the old page would have been", async () => {
    const { browser } = await signedIn({ web: null });
    const response = await browser.get("/find");
    expect(response.status).toBe(503);
    expect(await response.text()).toContain("This build of the console has no pages bundle.");
  });

  it("leaves a route not moved yet to the server's own page", async () => {
    const { running, browser } = await signedIn();
    // An issue's page is the server's until #7400; Settings, Starting agents, the MCP gateway and Health's key dialogs moved in #7403/#7405.
    await storeItems(running.db, [issue(6)], new Date());
    const html = await (await browser.get("/issues/6")).text();
    expect([html.includes('<script src="/assets/console.js" defer>'), html.includes('id="app"')]).toEqual([true, false]);
    // The old pages' Find dialog still lands on Find.
    expect(html).toContain('<form class="cmdin" method="get" action="/find" role="search">');
    for (const path of ["/settings", "/settings/gateway", "/settings/accounts", "/health/connect"]) {
      const shell = await (await browser.get(path)).text();
      expect([path, shell.includes('id="app"')]).toEqual([path, true]);
    }
  });
});

describe("the sidebar's read", () => {
  it("answers who is signed in, the counts and the running agents", async () => {
    const { running, browser } = await signedIn();
    const response = await browser.get(SHELL_READ.url);
    expect([response.status, response.headers.get("content-type")]).toEqual([200, "application/json"]);
    expect(await response.json()).toEqual({ login: OWNER.login, work: 0, incident: false, agents: [], moreAgents: 0 });

    // Work's count is what needs the reader (#7420): rows waiting in line move on their own, so they are not counted.
    for (const [position, state] of ["waiting", "waiting", "needs_yes", "held", "started"].entries()) {
      await running.db.query(
        "insert into console.agent_queue (kind, issue, state, position, by_github_id, by_login, created_at, changed_at) values ('plan', $1, $2, $3, $4, $5, now(), now())",
        [100 + position, state, position + 1, OWNER.id, OWNER.login],
      );
    }
    expect(await (await browser.get(SHELL_READ.url)).json()).toMatchObject({ work: 0 });
  });

  it("tells a signed-out script it is signed out, with an answer it can tell from a page", async () => {
    running = await start();
    for (const path of [SHELL_READ.url, "/find.json?q=x", "/issues/related.json?title=x"]) {
      const response = await fetch(running.origin + path, { redirect: "manual" });
      expect([path, response.status, response.headers.get("content-type")]).toEqual([path, 401, "application/json"]);
    }
  });

  it("listens only to facts the console announces", () => {
    // The React sidebar hears what the server pages' sidebar hears, and plans for the queue's count. A pull request's
    // checks are left out of both on purpose (pages.ts `SIDEBAR_AREAS`): the count catches up on the minute's read.
    expect(SHELL_READ.facts).toEqual([...SIDEBAR_AREAS, "plans"]);
    // Every read names lists the console announces, or one item in the form it announces them (src/changes.ts `Fact`).
    for (const fact of [...LIVE_FACTS, ...SHELL_READ.facts, ...ROUTES.flatMap((route) => route.read(new URLSearchParams(), route.path).facts)]) expect(parseFacts(fact)).toEqual([fact]);
  });
});

describe("a React page's read (#7177)", () => {
  const queriesOf = (response: Response) => Number(/"(\d+) queries/.exec(response.headers.get("server-timing") ?? "")?.[1] ?? NaN);

  it("gives an ETag the browser sends back, and answers 304 with nothing read past the session while what it shows stands", async () => {
    const live = createLive();
    const { browser } = await signedIn({ keptMs: 60_000, live });
    const find = findRead(new URLSearchParams({ q: "issue" })).url;
    for (const path of [SHELL_READ.url, WORK_READ.url, find]) {
      const first = await browser.get(path);
      expect(first.status, path).toBe(200);
      expect(first.headers.get("cache-control"), path).toBe("private, no-cache");
      const tag = first.headers.get("etag") ?? "";
      expect(tag, path).toMatch(/^"[\w-]{22}"$/);
      const body = await first.text();
      const again = await browser.get(path, { "If-None-Match": tag });
      expect(again.status, path).toBe(304);
      expect(await again.text(), path).toBe("");
      // The session is looked up, and nothing else.
      expect(queriesOf(again), path).toBeLessThanOrEqual(1);
      expect(queriesOf(again), path).toBeLessThan(queriesOf(first));
      // A change it shows makes the browser's copy stale: the next answer is read again, under a new tag.
      announce(live, ["agents", "issues", "cards"]);
      const changed = await browser.get(path, { "If-None-Match": tag });
      expect(changed.status, path).toBe(200);
      expect(changed.headers.get("etag"), path).not.toBe(tag);
      expect(await changed.text(), path).toBe(body);
    }
    // A change neither shows keeps both.
    const tags = await Promise.all([SHELL_READ.url, WORK_READ.url].map(async (path) => (await browser.get(path)).headers.get("etag") ?? ""));
    announce(live, ["playbook"]);
    for (const [index, path] of [SHELL_READ.url, WORK_READ.url].entries()) expect((await browser.get(path, { "If-None-Match": tags[index] ?? "" })).status, path).toBe(304);
    // Comments read in from GitHub are on one item and no list (#7186): every list read is kept, though the server pages still hear "talk".
    const lists = [SHELL_READ.url, WORK_READ.url, find, ACCESS_READ.url];
    const listTags = await Promise.all(lists.map(async (path) => (await browser.get(path)).headers.get("etag") ?? ""));
    announce(live, ["talk"], 7, []);
    for (const [index, path] of lists.entries()) expect((await browser.get(path, { "If-None-Match": listTags[index] ?? "" })).status, path).toBe(304);
    // Work is read again when what only its reader can do changes (#7600, once the Inbox's): a gap reported, an issue that is
    // theirs by hand, a card, an agent, a claim gone stuck. Access, when a gap is reported or granted.
    for (const area of ["gaps", "issues", "cards", "agents", "stalls"] as const) {
      const tag = (await browser.get(WORK_READ.url)).headers.get("etag") ?? "";
      announce(live, [area]);
      expect((await browser.get(WORK_READ.url, { "If-None-Match": tag })).status, area).toBe(200);
    }
    const access = (await browser.get(ACCESS_READ.url)).headers.get("etag") ?? "";
    announce(live, ["gaps"]);
    expect((await browser.get(ACCESS_READ.url, { "If-None-Match": access })).status).toBe(200);
  });

  it("keeps one person's answer from another, and keeps nothing when the server keeps nothing", async () => {
    const { running, browser } = await signedIn({ keptMs: 60_000, allowlist: [OWNER, STRANGER] });
    const tag = (await browser.get(WORK_READ.url)).headers.get("etag") ?? "";
    const other = running.browser();
    await other.signIn(STRANGER);
    // The owner's tag names the owner's answer (who may move rows): it is never the stranger's.
    const theirs = await other.get(WORK_READ.url, { "If-None-Match": tag });
    expect(theirs.status).toBe(200);
    expect((await theirs.json()) as { owner: boolean }).toMatchObject({ owner: false });
    await running.stop();
    const fresh = await signedIn();
    const unkept = await fresh.browser.get(SHELL_READ.url);
    expect(unkept.headers.get("etag")).toBeNull();
    expect(unkept.headers.get("cache-control")).toBe("private, no-cache");
  });
});

describe("a write from a React page", () => {
  it("passes the same checks as a server page's form: the origin, the session's token, a one-time value", async () => {
    const { running, browser } = await signedIn();
    const csrf = /<meta name="console-csrf" content="([^"]+)">/.exec(await (await browser.get("/find")).text())?.[1] ?? "";
    const once = "b25lLXRpbWUtdmFsdWUtMDAx";
    expect((await browser.post("/auth/logout", { csrf, once }, { Origin: "https://elsewhere.example" })).status).toBe(403);
    expect((await browser.post("/auth/logout", { csrf: "not-the-token", once })).status).toBe(403);
    const out = await browser.post("/auth/logout", { csrf, once });
    expect([out.status, out.headers.get("location")]).toEqual([303, "/"]);
    // What the browser kept of the JSON reads to revalidate goes with the session.
    expect(out.headers.get("clear-site-data")).toBe('"cache"');
    expect((await running.db.query("select 1 from console.sessions")).rows).toEqual([]);
    expect((await browser.get("/find")).headers.get("location")).toBe("/");
  });
});

describe("reading the bundle at boot", () => {
  const build = (manifest: unknown) => {
    const directory = mkdtempSync(join(tmpdir(), "console-assets-"));
    scratch.push(directory);
    if (manifest !== undefined) writeFileSync(join(directory, "manifest.json"), JSON.stringify(manifest));
    writeFileSync(join(directory, "app-AB12CD34.js"), "// script");
    writeFileSync(join(directory, "app-EF56GH78.css"), "/* styles */");
    return directory;
  };

  it("takes the two files the manifest names", () => {
    const assets = readWebAssets(build({ script: "app-AB12CD34.js", style: "app-EF56GH78.css" }));
    expect(assets?.script).toEqual({ path: "/assets/app-AB12CD34.js", body: Buffer.from("// script") });
    expect(assets?.style.path).toBe("/assets/app-EF56GH78.css");
  });

  it("is null without a manifest, and refuses one that names anything but the bundle's files", () => {
    expect(readWebAssets(build(undefined))).toBeNull();
    for (const script of ["../server.mjs", "/etc/passwd.js", ".hidden.js", "app-AB12CD34.css", "sub/app.js"]) {
      expect(() => readWebAssets(build({ script, style: "app-EF56GH78.css" }))).toThrow("does not name a script and a stylesheet");
    }
    expect(() => readWebAssets(build({ script: "app-AB12CD34.js" }))).toThrow("does not name a script and a stylesheet");
  });
});
