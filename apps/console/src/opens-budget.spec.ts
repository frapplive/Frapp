import type { MovedRoute } from "../web/routes.js";
import { ROUTES, SHELL_BUDGET, SHELL_READ, movedRoute } from "../web/routes.js";

import { afterEach, describe, expect, it } from "vitest";

import type { Db } from "./db.js";
import type { GithubApp } from "./github-app.js";
import { createGithubCopy, storeItems, type GithubIssue } from "./github-copy.js";
import { OWNER, READ_ONLY, start, STRANGER, testDatabase, type Running } from "./testing/harness.js";

/**
 * Every open stays within what its route may read (#7665). Each moved page's address is opened as the owner on a console
 * with something in every list, cold (nothing kept), and its `Server-Timing` is held to the budget declared beside the
 * route in web/routes.ts: database queries, waves (round trips in a row) and calls to GitHub. A route has to declare a
 * budget to compile, and a sample address here to compile too, so a page added later falls under this at once.
 */

const NOON = new Date("2026-12-04T17:00:00Z");
const SESSION = "a".repeat(43);

const open: Db[] = [];
let running: Running | undefined;
afterEach(async () => {
  await running?.stop();
  running = undefined;
  await Promise.all(open.splice(0).map((db) => db.close()));
});

const issue = (number: number, over: Partial<GithubIssue> = {}): GithubIssue => ({
  number,
  title: `Issue ${number}`,
  state: "open",
  user: { login: "octo-author" },
  assignees: [],
  labels: [],
  comments: 1,
  body: "",
  created_at: "2026-11-01T12:00:00Z",
  updated_at: "2026-12-04T16:00:00Z",
  ...over,
});

/** An address of each moved page, with its named parts filled in from what `seeded` made. */
const SAMPLE: Record<MovedRoute["id"], (ids: { lesson: number; call: number }) => string> = {
  find: () => "/find?q=Issue",
  work: () => "/work",
  members: () => "/members",
  shipping: () => "/shipping",
  health: () => "/health",
  "health-access": () => "/health/access",
  "health-uptime": () => "/health/uptime",
  "health-agents": () => "/health/agents",
  // Its default open, Web: the console's own source reads only the session.
  "health-speed": () => "/health/speed",
  "health-errors": () => "/health/errors",
  "health-deploys": () => "/health/deploys",
  roadmap: () => "/roadmap",
  agents: () => "/agents",
  agent: () => `/agents/${SESSION}`,
  playbook: () => "/playbook",
  "lesson-new": () => "/playbook/new",
  lesson: ({ lesson }) => `/playbook/${lesson}`,
  "lesson-edit": ({ lesson }) => `/playbook/${lesson}/edit`,
  settings: () => "/settings",
  accounts: () => "/settings/accounts",
  "accounts-replace": () => "/settings/accounts/replace",
  "accounts-remove": () => "/settings/accounts/remove",
  "health-connect": () => "/health/connect?provider=sentry",
  "health-disconnect": () => "/health/disconnect?provider=sentry",
  gateway: () => "/settings/gateway",
  call: ({ call }) => `/settings/gateway/calls/${call}`,
};

/** A console with issues, a pull request, an agent at work with its calls, and a lesson, signed in as the owner. */
async function seeded() {
  const db = await testDatabase();
  open.push(db);
  await storeItems(db, [issue(1, { comments: 2 }), issue(2), issue(3, { pull_request: {} })], NOON);
  await db.query("update console.github_sync set last_read_at = $1", [NOON]);
  const { rows } = await db.query<{ id: number }>("insert into console.agent_connections (github_id, github_login, label, client_id) values ($1, $2, 'Account A', 'client') returning id", [OWNER.id, OWNER.login]);
  const at = new Date(NOON.getTime() - 5 * 60_000);
  await db.query("insert into console.agent_sessions (id, connection_id, started_at, last_seen_at, working_on, state, checked_in_at) values ($1, $2, $3, $3, 1, 'working', $3)", [SESSION, rows[0]?.id, at]);
  const call = await db.query<{ id: number }>("insert into console.agent_calls (at, session_id, method, tool, outcome) values ($1, $2, 'tools/call', 'check_in', 'ok') returning id", [at, SESSION]);
  const lesson = await db.query<{ id: number }>("insert into console.lessons (what_happened, do_next, github_id, github_login) values ('It went wrong.', 'Do it right.', $1, $2) returning id", [OWNER.id, OWNER.login]);
  const get: GithubApp["get"] = <T>() => Promise.resolve({ status: 200, body: [] as T, remaining: 4000, resetAt: null });
  const app: GithubApp = { ...READ_ONLY, get };
  const copy = createGithubCopy({ db, app, now: () => NOON, log: () => {} });
  running = await start({ db, now: () => NOON, allowlist: [OWNER, STRANGER], copy: () => ({ webhookSecret: "secret", copy, app }) });
  const browser = running.browser();
  await browser.signIn(OWNER);
  return { browser, ids: { lesson: Number(lesson.rows[0]?.id), call: Number(call.rows[0]?.id) } };
}

/** What a `Server-Timing` header says a request read. */
function readOf(response: Response) {
  const header = response.headers.get("server-timing") ?? "";
  const number = (pattern: RegExp) => Number(pattern.exec(header)?.[1] ?? NaN);
  return { queries: number(/"(\d+) queries/), waves: number(/(\d+) waves"/), github: number(/gh;dur=[\d.]+;desc="(\d+) calls"/) };
}

describe("every open's reads", () => {
  it("stay within the budget its route declares, the shell page and the sidebar's read too", async () => {
    const { browser, ids } = await seeded();
    const over: string[] = [];
    const within = (what: string, read: ReturnType<typeof readOf>, budget: { queries: number; waves: number; github: number }) => {
      for (const key of ["queries", "waves", "github"] as const) {
        expect(read[key], `${what} ${key}`).not.toBeNaN();
        if (read[key] > budget[key]) over.push(`${what}: ${read[key]} ${key}, budget ${budget[key]}`);
      }
    };
    for (const route of ROUTES) {
      const address = new URL(SAMPLE[route.id](ids), "http://console.test");
      expect(movedRoute(address.pathname)?.id, address.pathname).toBe(route.id);
      // The page itself: the shell, which reads the session and nothing else (src/http/app-shell.ts).
      const page = await browser.get(address.pathname + address.search);
      expect(page.status, address.pathname).toBe(200);
      within(`${route.id} page`, readOf(page), { queries: 1, waves: 1, github: 0 });
      const read = await browser.get(route.read(address.searchParams, address.pathname).url);
      expect(read.status, route.read(address.searchParams, address.pathname).url).toBe(200);
      within(route.id, readOf(read), route.budget);
    }
    within("shell", readOf(await browser.get(SHELL_READ.url)), SHELL_BUDGET);
    expect(over).toEqual([]);
  });
});
