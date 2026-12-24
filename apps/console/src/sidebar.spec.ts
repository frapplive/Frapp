import { afterEach, describe, expect, it } from "vitest";

import type { Db } from "./db.js";
import { movedFrom } from "./http/server.js";
import { icon } from "./http/pages.js";
import { storeItems } from "./github-copy.js";
import { STYLES } from "./http/styles.js";
import { issue } from "./testing/fake-github.js";
import { OWNER, start, STRANGER, testDatabase, textOf, type Running } from "./testing/harness.js";

let running: Running | undefined;
const open: Db[] = [];
afterEach(async () => {
  await running?.stop();
  running = undefined;
  await Promise.all(open.splice(0).map((db) => db.close()));
});

const NOON = new Date("2026-12-04T17:00:00Z");

async function signedIn() {
  const db = await testDatabase();
  open.push(db);
  running = await start({ db, now: () => NOON, allowlist: [OWNER, STRANGER] });
  // An issue's page is a server page still (#7400 moves it): it draws the server's sidebar.
  await storeItems(db, [issue(6)], NOON);
  const browser = running.browser();
  await browser.signIn(OWNER);
  return { db, browser };
}

/** A server page that draws the sidebar: an issue's own, which marks the Roadmap. */
const SERVER_PAGE = "/issues/6";

/** A session id as the gateway makes them: 43 characters. */
const sessionId = (letter: string) => letter.repeat(43);

/** An agent session in account `label` that called a tool `minutesAgo` and last checked in as `state`. */
async function agent(db: Db, label: string, id: string, state: string | null, minutesAgo: number, on: number | null = null) {
  const { rows } = await db.query<{ id: number }>(
    "insert into console.agent_connections (github_id, github_login, label, client_id) values ($1, $2, $3, 'client') returning id",
    [OWNER.id, OWNER.login, label],
  );
  const at = new Date(NOON.getTime() - minutesAgo * 60_000);
  await db.query("insert into console.agent_sessions (id, connection_id, started_at, last_seen_at, working_on, state, checked_in_at) values ($1, $2, $3, $3, $4, $5, $3)", [
    id,
    rows[0]?.id,
    at,
    on,
    state,
  ]);
  await db.query("insert into console.agent_calls (at, session_id, method, tool, outcome) values ($1, $2, 'tools/call', 'check_in', 'ok')", [at, id]);
}

/** The sidebar's markup alone. */
const sidebarOf = (html: string) => /<div class="nv" data-sidebar>[\s\S]*?<\/nav>/.exec(html)?.[0] ?? "";
/** The places' names in the sidebar, in order. */
const placesOf = (html: string) => [...sidebarOf(html).matchAll(/<a class="rw[^"]*" href="([^"]+)"/g)].map((match) => match[1]);

describe("the sidebar", () => {
  it("lists the places in order (no Inbox since #7600), then Agents for a phone, and puts Settings, MCP gateway and Playbook in the menu", async () => {
    const { browser } = await signedIn();
    // An issue's page, which marks the Roadmap.
    const html = await (await browser.get(SERVER_PAGE)).text();
    expect(placesOf(html)).toEqual(["/work", "/roadmap", "/members", "/health", "/shipping", "/agents"]);
    expect(html).toContain('<a class="rw on" href="/roadmap" aria-current="page">');
    const menu = /<details class="menu up">[\s\S]*?<\/details>/.exec(html)?.[0] ?? "";
    // Each with its symbol and then its word, and nothing else: Sign out is on Settings.
    expect([...menu.matchAll(/<a class="mi" href="([^"]+)"[^>]*>(<svg[^>]*><path d="[^"]+"\/><\/svg>)?([^<]+)<\/a>/g)].map((match) => [match[1], !!match[2], match[3]])).toEqual([
      ["/settings", true, "Settings"],
      ["/settings/gateway", true, "MCP gateway"],
      ["/playbook", true, "Playbook"],
    ]);
    expect(menu).toContain(`href="/settings">${icon("settings")}Settings<`);
    expect(menu).toContain(`href="/settings/gateway">${icon("gateway")}MCP gateway<`);
    expect(menu).toContain(`href="/playbook">${icon("playbook")}Playbook<`);
    expect(menu).not.toContain("Sign out");
    expect(menu).not.toContain("/auth/logout");
    // Settings has one way in: the menu.
    expect(placesOf(html)).not.toContain("/settings");
  });

  it("signs out with the session's token, and Settings is a React page that reads who is signed in (#7405)", async () => {
    const { browser } = await signedIn();
    const shell = await (await browser.get("/settings")).text();
    expect(shell).toContain('<div id="app">');
    expect(sidebarOf(shell)).toBe("");
    const settings = (await (await browser.get("/settings.json")).json()) as { session: { login: string }; agents: { title: string; href: string }[] };
    expect(settings.session.login).toBe(OWNER.login);
    expect(settings.agents.map((row) => [row.title, row.href])).toEqual([
      ["MCP gateway", "/settings/gateway"],
      ["Starting agents", "/settings/accounts"],
    ]);
    // Signing out needs the session's token, as every write does.
    expect((await browser.post("/auth/logout", { csrf: "wrong" })).status).toBe(403);
    const out = await browser.post("/auth/logout", { csrf: await browser.csrf() });
    expect([out.status, out.headers.get("location")]).toEqual([303, "/"]);
  });

  it("scrolls only the agents: their rows sit in the list, under its heading", async () => {
    const { db, browser } = await signedIn();
    await agent(db, "Burner Account", sessionId("a"), "working", 5, 6861);
    const side = sidebarOf(await (await browser.get(SERVER_PAGE)).text());
    const list = /<div class="sbl">([\s\S]*?)<\/div><\/div><\/div>/.exec(side)?.[1] ?? "";
    expect(list).toContain(`href="/agents/${sessionId("a")}"`);
    expect(list).not.toContain('class="sbh');
    expect(side.indexOf('class="sbh')).toBeLessThan(side.indexOf('class="sbl"'));
  });

  it("lets the sidebar itself never scroll, the agents list scroll with no bar, and a dialog's scroller keep a thin one", () => {
    const rule = (selector: string) => new RegExp(`(?:^|\\n)${selector.replace(/\./g, "\\.")}\\{([^}]*)\\}`).exec(STYLES)?.[1] ?? "";
    expect(rule(".sd")).toContain("flex-direction:column");
    expect(rule(".sd")).not.toContain("overflow");
    expect(rule(".sbl")).toContain("overflow-y:auto");
    expect(rule(".sbl")).toContain("scrollbar-width:none");
    expect(rule(".pop.wide,.dbd,.cg")).toContain("scrollbar-width:thin");
    // Between the places and the account row, the list takes the room left and shrinks into it.
    expect(rule(".nv")).toContain("flex:1 1 auto;min-height:0");
    expect(rule(".sba")).toContain("flex:1;min-height:0");
    expect(rule(".sbp")).toContain("flex:none");
    // On a phone the account row is at the top, so its menu opens down, onto the screen.
    expect(STYLES).toContain(".me .menu.up .pop{top:calc(100% + 6px);bottom:auto}");
  });

  it("leaves every menu page to React, which marks it in its own sidebar (web/shell/sidebar.tsx)", async () => {
    const { browser } = await signedIn();
    for (const path of ["/settings", "/settings/gateway", "/settings/accounts", "/playbook"]) {
      const html = await (await browser.get(path)).text();
      expect(html, path).toContain('<div id="app">');
      expect(sidebarOf(html), path).toBe("");
    }
  });

  it("calls the gateway the MCP gateway wherever a person reads it", async () => {
    const { browser } = await signedIn();
    for (const path of ["/settings.json", "/settings/gateway.json", "/agents.json", "/settings/accounts.json", SERVER_PAGE]) {
      const text = textOf(await (await browser.get(path)).text());
      expect(text, path).not.toMatch(/the gateway/i);
    }
    expect(JSON.stringify(await (await browser.get("/settings.json")).json())).toContain("MCP gateway");
    expect(await (await browser.get(SERVER_PAGE)).text()).toContain(`${icon("gateway")}MCP gateway<`);
  });

  it("lists what needs a person and then what is working, with a dot on the ones that need a person, and leaves out the done and the silent", async () => {
    const { db, browser } = await signedIn();
    await agent(db, "Burner Account", sessionId("a"), "working", 5, 6861);
    await agent(db, "Paul Personal", sessionId("b"), "blocked", 10);
    await agent(db, "Frapp Devs Admin", sessionId("c"), "waiting_for_review", 15, 6875);
    await agent(db, "Old Account", sessionId("d"), "done", 20);
    await agent(db, "Quiet Account", sessionId("e"), "working", 60 * 30);
    // C posted a plan that waits for a yes.
    await db.query("insert into console.agent_plans (issue, body, by_github_id, by_login, by_label, by_session) values (6875, 'The plan.', $1, $2, 'Frapp Devs Admin', $3)", [
      OWNER.id,
      OWNER.login,
      sessionId("c"),
    ]);
    const side = sidebarOf(await (await browser.get(SERVER_PAGE)).text());
    const rows = [...side.matchAll(/<a class="sbr" href="\/agents\/(\w+)"[\s\S]*?<\/a>/g)].map((match) => ({ id: match[1]?.[0], text: textOf(match[0]).trim(), dot: match[0].includes('class="sbd"') }));
    // What needs a person comes first, then what is working (facts.ts `SESSION_STATES`).
    expect(rows).toEqual([
      { id: "b", text: "Paul Personal No issue named", dot: true },
      { id: "c", text: "Frapp Devs Admin #6875", dot: true },
      { id: "a", text: "Burner Account #6861", dot: false },
    ]);
    expect(textOf(side)).toContain("Agents 3");
    // The dot is named for what it means: the agent waits on the reader (#7054 renamed "Needs you").
    expect(side).toContain('<span class="sbd" role="img" aria-label="Waiting on you" title="Waiting on you"></span>');
    // An agent's own page is a React page (#7402), whose sidebar marks its row (web/shell/sidebar.tsx).
  });

  it("shows the dot only to someone who can act on it: the owner, or the account's own person", async () => {
    const { db } = await signedIn();
    await agent(db, "Burner Account", sessionId("a"), "blocked", 5);
    const teammate = (running as Running).browser();
    await teammate.signIn(STRANGER);
    const side = sidebarOf(await (await teammate.get(SERVER_PAGE)).text());
    expect(side).toContain("Burner Account");
    expect(side).not.toContain('class="sbd"');
  });

  it("says so when no agent is running", async () => {
    const { browser } = await signedIn();
    expect(textOf(sidebarOf(await (await browser.get(SERVER_PAGE)).text()))).toContain("None running");
  });
});

describe("the addresses", () => {
  it("land on Work from /, and on Work from /hub and every path under it, which has no pages (#7179, #7420)", async () => {
    const { db, browser } = await signedIn();
    const home = await browser.get("/");
    expect([home.status, home.headers.get("location")]).toEqual([303, "/work"]);
    // The old landing's "Show all" links go where that kind lives now (#6948; Issues since #7076; All issues since #7181).
    expect((await browser.get("/?show=triage")).headers.get("location")).toBe("/roadmap?tab=issues&show=triage");
    expect((await browser.get("/hub?show=triage")).headers.get("location")).toBe("/roadmap?tab=issues&show=triage");
    for (const path of ["/hub", "/hub/dev", "/hub/dev?before=4", "/hub/dev/1/ask", "/hub/no-such-channel"]) {
      const response = await browser.get(path);
      expect([path, response.status, response.headers.get("location")]).toEqual([path, 303, "/work"]);
    }
    // A page left open on the Hub sends its message: nothing is kept, with or without the session's token.
    for (const form of [{ csrf: await browser.csrf(), text: "Hello" }, { text: "Hello" }] as Record<string, string>[]) {
      const sent = await browser.post("/hub/dev", form);
      expect([sent.status, sent.headers.get("location")]).toEqual([303, "/work"]);
    }
    const asked = await browser.post("/hub/dev/1/ask", { csrf: await browser.csrf() });
    expect([asked.status, asked.headers.get("location")]).toEqual([303, "/work"]);
    expect((await db.query("select 1 from console.hub_messages")).rows).toEqual([]);
    expect((await db.query("select 1 from console.agent_starts")).rows).toEqual([]);
  });

  it("links to the Hub from no page (#7172)", async () => {
    const { browser } = await signedIn();
    for (const path of ["/roadmap", "/work", "/members", "/shipping", "/health", "/agents", "/settings", "/settings/gateway", "/playbook"]) {
      const response = await browser.get(path);
      expect([path, response.status]).toEqual([path, 200]);
      const html = await response.text();
      expect([path, /href="\/hub\b/.test(html)]).toEqual([path, false]);
      expect([path, textOf(sidebarOf(html)).includes("Hub")]).toEqual([path, false]);
    }
  });

  it("move every old Work address to its new place, keeping the query", async () => {
    const { browser } = await signedIn();
    const cases: [string, string][] = [
      // `/work` itself is the Work page now (#7420), so an issues-list link from before #6861 lands there.
      ["/work/roadmap", "/roadmap"],
      // Metrics became Shipping when Members came.
      ["/metrics?days=7&account=Account+A", "/shipping?days=7&account=Account+A"],
      ["/metrics.json?days=7", "/shipping.json?days=7"],
      ["/work/pulls", "/work"],
      ["/work/new", "/issues/new"],
      ["/work/issues/6861", "/issues/6861"],
      ["/work/pulls/6900", "/pulls/6900"],
      ["/work/related.json?title=x", "/issues/related.json?title=x"],
      // "Needs you" became the Inbox (#7054), which folded into Work (#7600).
      ["/needs-you", "/work"],
      ["/needs-you?done=answered", "/work?done=answered"],
      ["/inbox", "/work"],
      ["/inbox/answered", "/work#done"],
      // The old Stuck page, under any of its addresses, is Work's Needs you, where everything stuck lives (#7646).
      ["/needs-you/stalls", "/work#needs_you"],
      ["/inbox/stalls", "/work#needs_you"],
      ["/stalls", "/work#needs_you"],
    ];
    for (const [from, to] of cases) {
      const response = await browser.get(from);
      expect([from, response.status, response.headers.get("location")]).toEqual([from, 301, to]);
    }
  });

  it("send the issues list, with its filters, to the Roadmap's All issues tab (#7181)", async () => {
    const { browser } = await signedIn();
    const cases: [string, string][] = [
      ["/issues", "/roadmap?tab=issues"],
      ["/issues?show=by_hand&priority=P1", "/roadmap?tab=issues&priority=P1&show=by_hand"],
      // What is not a filter is dropped, and an epic that is not a number with it.
      ["/issues?q=x&epic=abc&area=chat", "/roadmap?tab=issues&area=chat"],
    ];
    for (const [from, to] of cases) {
      const response = await browser.get(from);
      expect([from, response.status, response.headers.get("location")]).toEqual([from, 303, to]);
    }
    // The related read stays where it is (New issue and an issue's page too: acts.spec.ts, work.spec.ts).
    expect((await browser.get("/issues/related.json?title=x")).status).toBe(200);
  });

  it("answer at their new places", async () => {
    const { browser } = await signedIn();
    for (const path of ["/roadmap", "/work", "/find?q=x"]) expect([path, (await browser.get(path)).status]).toEqual([path, 200]);
    expect((await browser.get("/work/nothing")).status).toBe(404);
  });

  it("are worked out the same way outside a request", () => {
    expect(movedFrom("/work/issues/12")).toBe("/issues/12");
    expect(movedFrom("/work/issues/12/comment")).toBeNull();
    expect(movedFrom("/issues")).toBeNull();
    expect(movedFrom("/needs-you/3/answer")).toBe("/work");
    expect(movedFrom("/needs-youth")).toBeNull();
  });
});
