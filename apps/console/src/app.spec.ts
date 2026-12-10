import { afterEach, describe, expect, it } from "vitest";

import { OWNER, start, STRANGER, testDatabase, type Running } from "./testing/harness.js";

let running: Running | undefined;
afterEach(async () => {
  await running?.stop();
  running = undefined;
});

const count = async (r: Running, sql: string) => Number((await r.db.query<{ n: string }>(sql)).rows[0]?.n);

describe("signed out", () => {
  it("shows the sign-in page and nothing else", async () => {
    running = await start();
    const browser = running.browser();
    const home = await browser.get("/");
    expect(home.status).toBe(200);
    const page = await home.text();
    expect(page).toContain("Continue with GitHub");
    // The door is the console's name and one thing to do: no line describing it, and no script.
    expect(page).toContain("<h1>Frapp Console</h1>");
    expect(page).not.toMatch(/<p[ >]/);
    expect(page).not.toContain("<script");
    for (const path of ["/agents", "/issues", "/hub", "/health", "/settings", "/no-such-page"]) {
      const response = await browser.get(path);
      expect([path, response.status, response.headers.get("location")]).toEqual([path, 303, "/"]);
    }
  });

  it("refuses a write", async () => {
    running = await start();
    const response = await running.browser().post("/auth/logout", { csrf: "x" });
    expect(response.status).toBe(401);
  });

  it("sends the headers that keep scripts, frames and other origins out", async () => {
    running = await start();
    const response = await running.browser().get("/");
    expect(response.headers.get("content-security-policy")).toContain("default-src 'none'");
    expect(response.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("referrer-policy")).toBe("same-origin");
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
});

describe("GitHub sign-in", () => {
  it("starts at the console's Supabase project with a challenge only this browser can answer", async () => {
    running = await start();
    const browser = running.browser();
    const response = await browser.get("/auth/login");
    const location = new URL(response.headers.get("location") ?? "");
    expect(location.origin + location.pathname).toBe("https://consoleref.supabase.co/auth/v1/authorize");
    expect(location.searchParams.get("provider")).toBe("github");
    expect(location.searchParams.get("redirect_to")).toBe(`${running.origin}/auth/callback`);
    expect(location.searchParams.get("code_challenge_method")).toBe("s256");
    expect(location.searchParams.get("code_challenge")).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(response.headers.getSetCookie()[0]).toMatch(/^console_pkce=[A-Za-z0-9_-]+; Path=\/; HttpOnly; SameSite=Lax; Max-Age=600$/);
  });

  it("lets an allowlisted account in to every section", async () => {
    running = await start();
    const browser = running.browser();
    const signedIn = await browser.signIn(OWNER);
    expect([signedIn.status, signedIn.headers.get("location")]).toEqual([303, "/"]);
    expect(browser.cookies.has("console_pkce")).toBe(false);
    const expected: Record<string, string> = {
      // Agents is a React page (#7402): its read says what waits on a person.
      "/agents.json": "Nothing waits on a person.",
      // All issues is a tab of the Roadmap, a React page (#7181): its read says it.
      "/roadmap/issues.json": "Nothing has been copied from GitHub yet",
      // Work is a React page (#7420): its read says nothing has been copied.
      "/work.json": "Not copied from GitHub yet",
      // Health's Overview is a React page (#7183): its read carries the release.
      "/health.json": "test-release",
      // Settings is a React page (#7405): its read says who is signed in.
      "/settings.json": "octo-owner",
    };
    for (const [path, text] of Object.entries(expected)) {
      const response = await browser.get(path);
      expect([path, response.status]).toEqual([path, 200]);
      expect(await response.text()).toContain(text);
    }
    expect(await count(running, "select count(*) as n from console.audit_log where action = 'sign_in'")).toBe(1);
    // Supabase's own session is ended: the console keeps its own.
    expect(running.providers.signedOutOfSupabase).toHaveLength(1);
  });

  it("keeps only a hash of the session cookie", async () => {
    running = await start();
    const browser = running.browser();
    await browser.signIn(OWNER);
    const cookie = browser.cookies.get("console_session") ?? "";
    expect(cookie).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const { rows } = await running.db.query<{ stored: string }>("select encode(id_hash, 'escape') as stored from console.sessions");
    expect(rows).toHaveLength(1);
    expect(rows[0]?.stored).not.toContain(cookie);
  });

  it("refuses an account that is not on the allowlist, on the server", async () => {
    running = await start();
    const browser = running.browser();
    const response = await browser.signIn(STRANGER);
    expect(response.status).toBe(403);
    expect(await response.text()).toContain("isn't available for this account");
    expect(browser.cookies.has("console_session")).toBe(false);
    expect(await count(running, "select count(*) as n from console.sessions")).toBe(0);
    expect(await count(running, "select count(*) as n from console.audit_log where action = 'sign_in_refused'")).toBe(1);
    expect(running.providers.signedOutOfSupabase).toHaveLength(1);
    expect((await browser.get("/agents")).status).toBe(303);
  });

  it("matches the account by GitHub's numeric id, never by its login", async () => {
    running = await start();
    // Someone who took over the owner's old login is a different account.
    const response = await running.browser().signIn({ id: 999, login: OWNER.login });
    expect(response.status).toBe(403);
  });

  it("refuses a code that did not start in this browser", async () => {
    running = await start();
    const victim = running.browser();
    const started = await victim.get("/auth/login");
    const challenge = new URL(started.headers.get("location") ?? "").searchParams.get("code_challenge") ?? "";
    const code = running.providers.codeFor(OWNER, challenge);
    // Another browser, with no verifier cookie or with its own, cannot use it.
    const noCookie = await running.browser().get(`/auth/callback?code=${code}`);
    expect(noCookie.status).toBe(400);
    const other = running.browser();
    await other.get("/auth/login");
    const stolen = await other.get(`/auth/callback?code=${running.providers.codeFor(OWNER, challenge)}`);
    expect(stolen.status).toBe(400);
    expect(await count(running, "select count(*) as n from console.sessions")).toBe(0);
  });

  it("does not complete when the person comes back without a code", async () => {
    running = await start();
    const browser = running.browser();
    await browser.get("/auth/login");
    const response = await browser.get("/auth/callback?error=access_denied");
    expect(response.status).toBe(400);
    expect(await response.text()).toContain("Sign-in did not complete.");
  });

  it("signs nobody in when GitHub cannot confirm the account", async () => {
    running = await start();
    running.providers.githubDown = true;
    const browser = running.browser();
    const response = await browser.signIn(OWNER);
    expect(response.status).toBe(502);
    expect(browser.cookies.has("console_session")).toBe(false);
    expect(running.providers.signedOutOfSupabase).toHaveLength(1);
  });

  it("never logs the sign-in code", async () => {
    running = await start();
    await running.browser().signIn(OWNER);
    expect(running.logs.join("\n")).not.toMatch(/code-\d/);
    expect(running.logs.some((line) => line.includes('"path":"/auth/callback"'))).toBe(true);
  });
});

describe("a session", () => {
  it("ends at once when its account leaves the allowlist", async () => {
    const db = await testDatabase();
    running = await start({ db });
    const browser = running.browser();
    await browser.signIn(OWNER);
    await running.stop();
    // The next deploy's allowlist no longer names the account.
    running = await start({ db, allowlist: [STRANGER] });
    const response = await fetch(`${running.origin}/agents`, {
      redirect: "manual",
      headers: { Cookie: `console_session=${browser.cookies.get("console_session")}` },
    });
    expect(response.status).toBe(403);
    expect(await count(running, "select count(*) as n from console.sessions")).toBe(0);
    await running.stop();
    running = undefined;
    await db.close();
  });

  it("ends twelve hours after sign-in", async () => {
    let clock = new Date("2026-12-04T12:00:00Z");
    running = await start({ now: () => clock });
    const browser = running.browser();
    await browser.signIn(OWNER);
    clock = new Date("2026-12-04T23:59:00Z");
    expect((await browser.get("/agents")).status).toBe(200);
    clock = new Date("2026-12-05T00:00:01Z");
    expect((await browser.get("/agents")).status).toBe(303);
  });

  it("signs out only from the console's own page", async () => {
    running = await start();
    const browser = running.browser();
    await browser.signIn(OWNER);
    const csrf = await browser.csrf();
    expect(csrf).toMatch(/^[A-Za-z0-9_-]{43}$/);

    expect((await browser.post("/auth/logout", { csrf }, { Origin: "https://elsewhere.example" })).status).toBe(403);
    expect((await browser.post("/auth/logout", { csrf }, {})).status).toBe(403);
    // What a browser sends from a page served with `Referrer-Policy: no-referrer`, which is why the console does not use it.
    expect((await browser.post("/auth/logout", { csrf }, { Origin: "null" })).status).toBe(403);
    expect((await browser.post("/auth/logout", { csrf: "wrong" })).status).toBe(403);
    expect((await browser.get("/agents")).status).toBe(200);

    const out = await browser.post("/auth/logout", { csrf });
    expect([out.status, out.headers.get("location")]).toEqual([303, "/"]);
    expect((await browser.get("/agents")).status).toBe(303);
    expect(await count(running, "select count(*) as n from console.sessions")).toBe(0);
    expect(await count(running, "select count(*) as n from console.audit_log where action = 'sign_out'")).toBe(1);
  });

  it("gets a plain 404 for a page that does not exist, and 405 for a method it does not take", async () => {
    running = await start();
    const browser = running.browser();
    await browser.signIn(OWNER);
    expect((await browser.get("/no-such-page")).status).toBe(404);
    const response = await fetch(`${running.origin}/agents`, { method: "DELETE" });
    expect(response.status).toBe(405);
  });
});

describe("the health route and the agent door", () => {
  it("answers 200 while the database is reachable, with the release", async () => {
    running = await start();
    const response = await fetch(`${running.origin}/healthz`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, release: "test-release", database: "reachable", github: "not_configured" });
  });

  it("answers 503 when the database is not", async () => {
    const db = await testDatabase();
    let down = false;
    const flaky = { ...db, query: ((text: string, params?: readonly unknown[]) => (down ? Promise.reject(new Error("down")) : db.query(text, params))) as typeof db.query };
    let clock = new Date("2026-12-04T12:00:00Z");
    running = await start({ db: flaky, now: () => clock });
    expect((await fetch(`${running.origin}/healthz`)).status).toBe(200);
    down = true;
    // The last answer is reused for five seconds, so the route cannot be used to flood the database.
    expect((await fetch(`${running.origin}/healthz`)).status).toBe(200);
    clock = new Date("2026-12-04T12:00:06Z");
    const response = await fetch(`${running.origin}/healthz`);
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ ok: false, release: "test-release", database: "unreachable", github: "not_configured" });
    // The process itself still answers, which is what the machine's updater asks before a restart.
    const alive = await fetch(`${running.origin}/livez`);
    expect(alive.status).toBe(200);
    expect(await alive.json()).toEqual({ ok: true, release: "test-release" });
    // A page says so plainly instead of failing.
    const page = await fetch(`${running.origin}/agents`, { redirect: "manual", headers: { Cookie: "console_session=" + "a".repeat(43) } });
    expect(page.status).toBe(503);
    await running.stop();
    running = undefined;
    await db.close();
  });

  it("answers 404 on the agent door for an address it does not have, signed in or not", async () => {
    running = await start();
    expect((await fetch(`${running.origin}/agent/anything`, { redirect: "manual" })).status).toBe(404);
    const browser = running.browser();
    await browser.signIn(OWNER);
    expect((await browser.get("/agent/anything")).status).toBe(404);
  });
});
