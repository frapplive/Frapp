import { afterEach, describe, expect, it } from "vitest";

import { REGISTERED_CLIENT } from "./agent-door.js";
import { createCards } from "./cards.js";
import { createQueue } from "./queue.js";
import type { Db } from "./db.js";
import { reportGap } from "./gaps.js";
import { createGithubCopy, storeItems } from "./github-copy.js";
import { again, done, noticeOf, NOTICES, type NoticeCode } from "./http/notice.js";
import { noticeLine } from "./http/pages.js";
import { claimOnce, newOnce, ONCE_KEPT_MS, OutcomeUnknown, outcomeOf, Replayed, StillWorking } from "./once.js";
import { PENDING_GIVEN_UP_MS } from "./tool-keys.js";
import { createStarts, PROMPT_VERSION, sealKey, type Fire } from "./starts.js";
import { fakeGithub, issue, type Stored } from "./testing/fake-github.js";
import { OWNER, start, testDatabase, textOf, type Running } from "./testing/harness.js";
import { ACCOUNTS_ADDRESS_PATH as ADDRESS_PATH, ACCOUNTS_REMOVE_PATH as REMOVE_PATH, LIMIT_CLEAR_PATH, LIMIT_PATH, movedRoute } from "../web/routes.js";

/**
 * Every write a person presses says how it ended, and the same press
 * received twice does its work once (#7027): the notice codes a redirect
 * carries (http/notice.ts), the line the frame draws from them, and the
 * one-time value every form carries (once.ts).
 */

const NOON = new Date("2026-12-04T17:00:00Z");
const URL_A = "https://api.anthropic.com/v1/claude_code/routines/trig_01ABCDEFGHJKLMNOPQRSTUVW/fire";
const TOKEN_A = "sk-ant-oat01-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const KEY = sealKey("a secret only the machine holds");
const AGENT = "a".repeat(43);

const open: Db[] = [];
let running: Running | undefined;
afterEach(async () => {
  await running?.stop();
  running = undefined;
  await Promise.all(open.splice(0).map((db) => db.close()));
});

describe("the notice codes", () => {
  it("add the code and its numbers to a location, keeping its query and its # part", () => {
    expect(done("/issues/12#comments", "commented", { n: 12 })).toBe("/issues/12?done=commented&n=12#comments");
    expect(done("/settings/accounts/setup?label=Burner+Account&step=4", "address_stored")).toBe("/settings/accounts/setup?label=Burner+Account&step=4&done=address_stored");
    expect(done("/inbox?done=answered&n=3", "released", { n: 4 })).toBe("/inbox?done=released&n=4");
    expect(again("/inbox?done=answered")).toBe("/inbox?done=answered&again=1");
    expect(again("/agents/a1#m4")).toBe("/agents/a1#m4");
  });

  it("draw nothing for a code the console does not know, and print nothing written in the address", async () => {
    const db = await testDatabase();
    open.push(db);
    expect(await noticeOf(db, new URLSearchParams("done=<script>"))).toBeNull();
    expect(await noticeOf(db, new URLSearchParams("done=constructor"))).toBeNull();
    // A number that is not one is left out; nothing else from the address reaches the words.
    expect(await noticeOf(db, new URLSearchParams("done=released&n=<b>hi</b>"))).toEqual({ kind: "ok", words: "Released" });
    expect(await noticeOf(db, new URLSearchParams("done=answered&again=1&words=Hacked"))).toEqual({ kind: "ok", words: "Already answered" });
  });

  it("look a start up to say what was started, where, and link its issue", async () => {
    const db = await testDatabase();
    open.push(db);
    await db.query(
      "insert into console.agent_starts (account_github_id, account_login, account_label, kind, issue, by_github_id, by_login, outcome) values ($1, $2, 'Burner Account', 'build', 6948, $1, $2, 'started')",
      [OWNER.id, OWNER.login],
    );
    // A line that names the start it made (`{start}`), as an investigation's does.
    expect(await noticeOf(db, new URLSearchParams("done=investigate_started&start=1"))).toEqual({
      kind: "ok",
      words: "A build agent on #6948 in Burner Account",
      link: { href: "/issues/6948", text: "#6948" },
    });
    expect(await noticeOf(db, new URLSearchParams("done=investigate_started&start=99"))).toEqual({ kind: "ok", words: "An agent" });
  });

  it("draw one line with its symbol, its words escaped and the thing as a link, and a close mark", () => {
    const html = noticeLine({ kind: "ok", words: "Released #6720 <now>", link: { href: "/issues/6720", text: "#6720" } });
    expect(html).toContain('role="status"');
    expect(html).toContain('data-notice="go"');
    expect(html).toContain('Released <a href="/issues/6720">#6720</a> &lt;now&gt;');
    expect(html).toContain('aria-label="Close"');
    const refused = noticeLine({ kind: "bad", words: "GitHub did not answer." });
    expect(refused).toContain('data-notice="stay"');
    expect(refused).toContain('class="s bad"');
    expect(noticeLine(null)).toBe("");
  });
});

describe("a form's one-time value", () => {
  it("runs the first post, hands a second the first's answer, and frees a refused one", async () => {
    const db = await testDatabase();
    open.push(db);
    const value = newOnce();
    const first = await claimOnce(db, OWNER.id, value, () => NOON);
    expect(first).not.toBeNull();
    // Still running: the second waits, then is told so.
    await expect(claimOnce(db, OWNER.id, value, () => NOON, 0)).rejects.toBeInstanceOf(StillWorking);
    await first?.finish({ kept: "/issues/1?done=commented&n=1" });
    await expect(claimOnce(db, OWNER.id, value, () => NOON)).rejects.toEqual(new Replayed("/issues/1?done=commented&n=1"));
    // Another person's value of the same text is theirs.
    expect(await claimOnce(db, OWNER.id + 1, value, () => NOON)).not.toBeNull();

    const refused = newOnce();
    await (await claimOnce(db, OWNER.id, refused, () => NOON))?.finish("refused");
    expect(await claimOnce(db, OWNER.id, refused, () => NOON)).not.toBeNull();
  });

  it("never runs a value again whose first post failed partway, or never came back, and says to look first", async () => {
    const db = await testDatabase();
    open.push(db);
    const failedPartway = newOnce();
    await (await claimOnce(db, OWNER.id, failedPartway, () => NOON))?.finish("unknown");
    await expect(claimOnce(db, OWNER.id, failedPartway, () => NOON)).rejects.toBeInstanceOf(OutcomeUnknown);
    // A post whose process stopped stays pending; past two minutes a repeat is told to look, not made to wait.
    const stopped = newOnce();
    await claimOnce(db, OWNER.id, stopped, () => NOON);
    await expect(claimOnce(db, OWNER.id, stopped, () => new Date(NOON.getTime() + PENDING_GIVEN_UP_MS + 1))).rejects.toBeInstanceOf(OutcomeUnknown);
  });

  it("is settled by how the post was answered: kept, refused, or unknown", () => {
    expect(outcomeOf({ headersSent: true, status: 303, location: "/issues/1?done=commented&n=1" })).toEqual({ kept: "/issues/1?done=commented&n=1" });
    expect(outcomeOf({ headersSent: true, status: 201, location: "/agents/a1#m4" })).toEqual({ kept: "/agents/a1#m4" });
    expect(outcomeOf({ headersSent: true, status: 422, location: null })).toBe("refused");
    expect(outcomeOf({ headersSent: true, status: 303, location: "https://claude.ai/back" })).toBe("refused");
    expect(outcomeOf({ headersSent: true, status: 201, location: null })).toBe("unknown");
    expect(outcomeOf({ headersSent: true, status: 502, location: null })).toBe("unknown");
    expect(outcomeOf({ headersSent: false, status: 200, location: null })).toBe("unknown");
  });

  it("waits for a first post still running, and goes where it went", async () => {
    const db = await testDatabase();
    open.push(db);
    const value = newOnce();
    const first = await claimOnce(db, OWNER.id, value, () => NOON);
    const second = claimOnce(db, OWNER.id, value, () => NOON);
    await first?.finish({ kept: "/inbox?done=answered" });
    await expect(second).rejects.toEqual(new Replayed("/inbox?done=answered"));
  });

  it("runs a form with no value, or one of the wrong shape, as before, and forgets values after ten minutes", async () => {
    const db = await testDatabase();
    open.push(db);
    expect(await claimOnce(db, OWNER.id, null, () => NOON)).toBeNull();
    expect(await claimOnce(db, OWNER.id, "short", () => NOON)).toBeNull();
    const value = newOnce();
    await (await claimOnce(db, OWNER.id, value, () => NOON))?.finish({ kept: "/" });
    expect(await claimOnce(db, OWNER.id, value, () => new Date(NOON.getTime() + ONCE_KEPT_MS + 1))).not.toBeNull();
  });
});

/** A console with everything a person can press: issues on GitHub, an account that can be started, a plan's card, a gap, an agent, a connection and a new error. */
async function desk() {
  const items: Stored[] = [issue(1), issue(2, { labelled: ["P2"] }), issue(3, { labelled: ["triage", "P2"] }), issue(4, { labelled: ["P2"] }), issue(5, { title: "Pull 5", pull_request: { merged_at: null }, user: { login: OWNER.login } })];
  const db = await testDatabase();
  open.push(db);
  await storeItems(db, items, NOON);
  await db.query("update console.github_sync set last_read_at = $1", [NOON]);
  const github = fakeGithub(items);
  const copy = createGithubCopy({ db, app: github.app, now: () => NOON, log: () => {} });
  const { rows } = await db.query<{ id: string | number }>(
    "insert into console.agent_connections (github_id, github_login, label, client_id, client_name, last_used_at) values ($1, $2, 'Account A', 'frapp-console', 'Claude', $3) returning id",
    [OWNER.id, OWNER.login, NOON],
  );
  const connection = Number(rows[0]?.id);
  // A pull request that conflicts with main, for "Fix conflicts" (#7052).
  await db.query(
    "insert into console.github_pulls (number, head_sha, head_ref, base_ref, mergeable, mergeable_state, auto_merge, checks_total, checks_passed, checks_failed, checks_running, failed_checks, review, in_queue, item_updated_at, read_at) " +
      "values (5, $1, 'claude/5', 'main', false, 'dirty', false, 1, 1, 0, 0, '[]'::jsonb, 'none', false, $2, $2)",
    ["a".repeat(40), NOON],
  );
  await db.query(
    "insert into console.agent_sessions (id, connection_id, client_name, started_at, last_seen_at, working_on, state, checked_in_at) values ($1, $2, 'claude', $3, $3, 1, 'working', $3)",
    [AGENT, connection, NOON],
  );
  await db.query("insert into console.agent_calls (at, session_id, method, tool, outcome) values ($1, $2, 'tools/call', 'check_in', 'ok')", [NOON, AGENT]);
  const fired: string[] = [];
  const fire: Fire = (_url, _token, text) => {
    fired.push(text);
    return Promise.resolve({ ok: true, sessionId: `session_${fired.length}`, sessionUrl: `https://claude.ai/code/session_${fired.length}` });
  };
  // The Hub is off (hub-switch.ts `HUB_ENABLED`, #7172). This desk's own starts and queue run with it on, as they did before its page went.
  const starts = createStarts({ hub: true, db, fire, key: () => KEY, now: () => NOON });
  await starts.setAddress({ githubId: OWNER.id, login: OWNER.login }, "Account A", URL_A, TOKEN_A);
  // Its task is proven to call get_start, so a fix can be started in it.
  const tested = await starts.start({ kind: "test", issue: null, account: { githubId: OWNER.id, label: "Account A" }, by: { githubId: OWNER.id, login: OWNER.login } });
  await starts.steps(tested.id, { githubId: OWNER.id, label: "Account A" }, "tester", PROMPT_VERSION);
  createCards({ db, queue: createQueue({ hub: true, db, starts, now: () => NOON }), now: () => NOON });
  const card = { question: "Build the plan for #4?", options: [{ label: "Build it", effect: "Starts the build.", recommended: true, builds: true }, { label: "Hold", effect: "Starts nothing.", recommended: false, builds: false }], reason: "" };
  await starts.planPosted(4, "The plan.", { githubId: OWNER.id, login: OWNER.login, label: "Account A", session: "planner" }, card);
  const { gap } = await reportGap(db, { githubId: OWNER.id, login: OWNER.login, label: "Account A" }, { kind: "connector", what: "Sentry", neededFor: "reading errors", couldGoOn: true, issue: 1 }, NOON);
  await db.query(
    "insert into console.sentry_errors (sentry_id, short_id, title, project, level, status, first_seen, last_seen, events, users, web_url, seen_new_at, updated_at) values ('4242', 'CONSOLE-1', 'TypeError: x is undefined', 'console', 'error', 'unresolved', $1, $1, 3, 1, 'https://frapp-live.sentry.io/issues/4242/', $1, $1)",
    [NOON],
  );

  // A plan waiting in the start queue until an issue that never closes does, for Cancel (#7018).
  const { rows: line } = await db.query<{ id: string | number }>(
    "insert into console.agent_queue (kind, issue, by_github_id, by_login, after_issue, position, state) values ('plan', 4, $1, $2, 999, 0, 'waiting') returning id",
    [OWNER.id, OWNER.login],
  );
  const waiting = Number(line[0]?.id);

  running = await start({ db, now: () => NOON, copy: () => ({ webhookSecret: "secret", copy, app: github.app }), fire, startKey: () => KEY });
  const browser = running.browser();
  await browser.signIn(OWNER);
  const csrf = await browser.csrf();
  const post = async (path: string, form: Record<string, string>, once = newOnce()) => {
    const response = await browser.post(path, { csrf, once, ...form });
    const html = await response.text();
    return { status: response.status, html, text: textOf(html), location: response.headers.get("location") };
  };
  return { db, github, browser, post, fired, gap: gap.id, connection, waiting, csrf };
}

/** The code a location carries, and whether the frame knows it. */
const codeOf = (location: string | null) => new URL(location ?? "/", "http://console").searchParams.get("done");
const known = (code: string | null): code is NoticeCode => code !== null && Object.hasOwn(NOTICES, code);

describe("every POST route a person presses", () => {
  /**
   * Each route, in an order that leaves the next one something to do, with the
   * code its redirect carries. Sign out is left out: it lands on the sign-in page.
   */
  const ROUTES = (ids: { gap: number; connection: number; waiting: number }): { name: string; path: string; form: Record<string, string>; code: NoticeCode }[] => [
    { name: "file an issue", path: "/issues/new", form: { title: "A new one", text: "", where: "backlog", priority: "P2", area: "", kind: "bug", epic: "" }, code: "filed" },
    { name: "comment", path: "/issues/1/comment", form: { text: "Seen." }, code: "commented" },
    { name: "set the priority", path: "/issues/1/priority", form: { priority: "P1" }, code: "priority_set" },
    { name: "move to the Backlog", path: "/issues/3/backlog", form: {}, code: "to_backlog" },
    { name: "close", path: "/issues/2/close", form: { reason: "completed" }, code: "closed" },
    { name: "reopen", path: "/issues/2/reopen", form: {}, code: "reopened" },
    { name: "file a new error", path: "/errors/4242/file", form: {}, code: "error_filed" },
    { name: "save the stall settings", path: "/settings/stalls", form: { flag_hours: "6", release_hours: "24" }, code: "settings_saved" },
    { name: "save the start queue's At a time", path: "/settings/queue", form: { at_a_time: "4" }, code: "settings_saved" },
    { name: "save pacing and the stop lines", path: "/settings/pacing", form: { keep_room: "1", stop_session: "95", stop_weekly: "95" }, code: "settings_saved" },
    // Its days as the page sends them, comma-joined (#7584).
    { name: "switch a scheduled job on", path: "/settings/jobs", form: { job: "backlog-grooming", enabled: "1", weekdays: "0,3", at: "20:30" }, code: "settings_saved" },
    { name: "cancel a start waiting in line", path: `/queue/${ids.waiting}/cancel`, form: { back: "/issues/4" }, code: "queue_cancelled" },
    // Before the address is stored again: a fix is read from get_start, so it needs a task proven to call it.
    { name: "fix a pull request's conflicts", path: "/pulls/5/fix", form: { back: "/pulls" }, code: "fix_started" },
    { name: "replace a start address", path: ADDRESS_PATH, form: { label: "Account A", url: URL_A, token: TOKEN_A, from: "replace" }, code: "address_stored" },
    { name: "start a test agent", path: "/settings/accounts/test", form: { label: "Account A" }, code: "test_started" },
    { name: "mark a gap granted", path: `/inbox/gaps/${ids.gap}/granted`, form: {}, code: "granted" },
    { name: "mark an account at its limit", path: LIMIT_PATH, form: { label: "Account A", hours: "1" }, code: "limit_marked" },
    { name: "clear its limit", path: LIMIT_CLEAR_PATH, form: { label: "Account A" }, code: "limit_cleared" },
    // No claim is stalled here, so it was already given back: still a line, saying so.
    { name: "release a stalled claim", path: "/inbox/stalls/1/release", form: {}, code: "released" },
    { name: "remove a start address", path: REMOVE_PATH, form: { label: "Account A", typed: "Account A" }, code: "address_removed" },
    { name: "end a connection", path: `/settings/connections/${ids.connection}/end`, form: {}, code: "connection_ended" },
  ];

  it("redirects with a code the frame knows, and the page it lands on draws its line", async () => {
    const made = await desk();
    const ended: string[] = [];
    for (const route of ROUTES(made)) {
      const answer = await made.post(route.path, route.form);
      // A refusal is drawn as a page with the notice line in its bad state; a write that worked redirects with its code.
      if (answer.status !== 303) {
        expect(answer.html, `${route.name}: ${answer.status} ${answer.text.slice(0, 300)}`).toContain('class="ntc bad"');
        ended.push(`${route.name}: refused`);
        continue;
      }
      const code = codeOf(answer.location);
      expect(known(code), `${route.name}: ${answer.location}`).toBe(true);
      expect(code, route.name).toBe(route.code);
      const to = new URL(answer.location ?? "/", "http://console.test");
      if (movedRoute(to.pathname)) {
        // A React page (web/landed.ts) asks how the write ended, by the same address.
        const asked = (await (await made.browser.get(`/notice.json${to.search}`)).json()) as { notice: { kind: string } | null };
        expect(asked.notice?.kind, route.name).toBe("ok");
      } else {
        const landed = await (await made.browser.get(answer.location ?? "/")).text();
        expect(landed, route.name).toContain('<div class="ntc" role="status"');
      }
      ended.push(`${route.name}: ${code}`);
    }
    // Each route ended in its own code: none of them was refused on the way.
    expect(ended).toEqual(ROUTES(made).map((route) => `${route.name}: ${route.code}`));
  }, 60_000);

  it("puts what was not done in the same line, in its bad state, keeping what was typed", async () => {
    const { post, browser, csrf } = await desk();
    // A form sent without JSON is told why on a page of its own.
    const refused = await post("/issues/1/priority", { priority: "P9" });
    expect(refused.status).toBe(422);
    expect(refused.text).toContain("That priority is not one the tracker has.");
    // An issue's page asks in JSON (#7400): told why in place, and a comment's words are handed back for its box.
    const asJson = async (path: string, form: Record<string, string>) => {
      const response = await browser.post(path, { csrf, once: newOnce(), ...form }, { Origin: running?.origin ?? "", Accept: "application/json" });
      return [response.status, await response.json()];
    };
    expect(await asJson("/issues/1/priority", { priority: "P9" })).toEqual([422, { problem: "That priority is not one the tracker has." }]);
    expect(await asJson("/issues/1/comment", { text: " " })).toEqual([422, { problem: "The comment is empty.", draft: " " }]);
    // An agent's page asks in JSON (#7402): what was not sent is said beside the box, which keeps what was typed.
    const unsent = await browser.post(`/agents/${AGENT}/message`, { csrf, once: newOnce(), text: "" }, { Origin: running?.origin ?? "", Accept: "application/json" });
    expect([unsent.status, await unsent.json()]).toEqual([422, { problem: expect.any(String) }]);
  });
});

describe("a start pressed on the Roadmap (#7068, #7181)", () => {
  it("is told its row on Work (#7179, #7420), and why not when an agent is live; the issue's page still asks first", async () => {
    const { post, browser, csrf } = await desk();
    const asJson = async (path: string, form: Record<string, string>) => {
      const response = await browser.post(path, { csrf, once: newOnce(), ...form }, { Origin: running?.origin ?? "", Accept: "application/json" });
      return {
        status: response.status,
        location: response.headers.get("location"),
        body: (await response.json()) as { href?: string; notice?: string; problem?: string; confirm?: { words: string; fields: Record<string, string> } },
      };
    };
    // The Roadmap asks for JSON: told the row its start landed on, or, with an agent live on it, why nothing started.
    const fromRoadmap = await asJson("/issues/3/start", { kind: "plan", account: "" });
    expect([fromRoadmap.status, fromRoadmap.body.href, fromRoadmap.location]).toEqual([201, expect.stringMatching(/^\/work#row-\d+$/), fromRoadmap.body.href]);
    const live = await asJson("/issues/1/start", { kind: "plan", account: "" });
    expect([live.status, live.body.problem]).toEqual([409, expect.stringContaining("Open #1 to start another.")]);
    // A form sent without JSON lands on its row.
    const started = await post("/issues/2/start", { kind: "plan", account: `${OWNER.id}:Account A` });
    expect(started.status).toBe(303);
    expect(started.location).toMatch(/^\/work#row-\d+$/);
    // An agent is live on #1: the issue's page (#7400), which says it can ask (`ask`), is asked first, and the start sent again goes ahead.
    const asked = await asJson("/issues/1/start", { kind: "plan", account: `${OWNER.id}:Account A`, ask: "1" });
    expect([asked.status, asked.body.confirm?.fields]).toEqual([409, { kind: "plan", account: `${OWNER.id}:Account A` }]);
    expect(asked.body.confirm?.words).toEqual(expect.any(String));
    const confirmed = await asJson("/issues/1/start", { ...asked.body.confirm?.fields, again: "1" });
    expect([confirmed.status, confirmed.body.href]).toEqual([201, expect.stringMatching(/^\/work#row-\d+$/)]);
  });
});

describe("the same press received twice", () => {
  it("adds one comment, and sends the second where the first went, saying it was already done", async () => {
    const { post, github } = await desk();
    const value = newOnce();
    const first = await post("/issues/1/comment", { text: "Seen." }, value);
    const second = await post("/issues/1/comment", { text: "Seen." }, value);
    expect(first.location).toBe("/issues/1?done=commented&n=1#comments");
    expect(second.location).toBe("/issues/1?done=commented&n=1&again=1#comments");
    expect(github.sent.filter((call) => call.method === "POST" && call.path.endsWith("/comments"))).toHaveLength(1);
  });

  it("files one issue, starts one agent, and answers a card once", async () => {
    const { post, fired, db, browser, csrf } = await desk();
    const filing = newOnce();
    const form = { title: "Twice", text: "", where: "backlog", priority: "P2", area: "", kind: "bug", epic: "" };
    const [a, b] = [await post("/issues/new", form, filing), await post("/issues/new", form, filing)];
    expect(codeOf(b.location)).toBe("filed");
    expect(new URL(b.location ?? "", "http://c").searchParams.get("again")).toBe("1");
    expect(new URL(a.location ?? "", "http://c").pathname).toBe(new URL(b.location ?? "", "http://c").pathname);

    const starting = newOnce();
    await post("/issues/2/start", { kind: "plan", account: `${OWNER.id}:Account A` }, starting);
    await post("/issues/2/start", { kind: "plan", account: `${OWNER.id}:Account A` }, starting);
    const testing = newOnce();
    await post("/settings/accounts/test", { label: "Account A" }, testing);
    await post("/settings/accounts/test", { label: "Account A" }, testing);
    // After the desk's own proven test: one plan and one test, each sent twice.
    expect((await db.query("select kind from console.agent_starts order by id offset 1")).rows).toEqual([{ kind: "plan" }, { kind: "test" }]);

    // A card answered twice, even from two pages (two values), as the Inbox and an agent's page ask (#7402): one answer,
    // one start, and the second says it was already answered.
    const answer = async () => (await browser.post("/inbox/1/answer", { csrf, once: newOnce(), option: "1" }, { Origin: running?.origin ?? "", Accept: "application/json" })).json();
    const firstAnswer = await answer();
    expect(firstAnswer).toEqual({ href: expect.stringMatching(/^\/work#row-\d+$/), notice: expect.any(String) });
    expect(await answer()).toEqual({ notice: "Already answered" });
    expect(fired.filter((text) => JSON.parse(text).kind === "build")).toHaveLength(1);
  }, 30_000);

  it("keeps one message to an agent (one lesson: playbook.spec.ts)", async () => {
    const { db, browser, csrf } = await desk();
    // An agent's page asks in JSON (#7402): the repeat is told the first was sent, and sends nothing.
    const message = newOnce();
    const asJson = () => browser.post(`/agents/${AGENT}/message`, { csrf, once: message, text: "Look at #1." }, { Origin: running?.origin ?? "", Accept: "application/json" });
    expect([(await asJson()).status, await (await asJson()).json()]).toEqual([201, { again: true, href: `/agents/${AGENT}#talk` }]);
    expect((await db.query("select count(*)::int as n from console.agent_messages")).rows).toEqual([{ n: 1 }]);
  });

  it("ends in the same state for close, reopen, priority, backlog, the limit, the gap and the stall settings", async () => {
    const { post, github, db, gap } = await desk();
    const twice = async (path: string, form: Record<string, string>) => {
      const value = newOnce();
      const first = await post(path, form, value);
      const second = await post(path, form, value);
      expect([first.status, second.status], path).toEqual([303, 303]);
      expect(second.location, path).toContain("again=1");
    };
    const before = github.sent.length;
    await twice("/issues/2/close", { reason: "completed" });
    await twice("/issues/2/reopen", {});
    await twice("/issues/1/priority", { priority: "P1" });
    await twice("/issues/3/backlog", {});
    // Each was made once on GitHub, and none wrote a comment.
    const writes = github.sent.slice(before).filter((call) => call.method !== "GET");
    expect(writes.filter((call) => call.path.endsWith("/comments"))).toEqual([]);
    expect(writes.filter((call) => call.method === "PATCH" && call.path === "/issues/2")).toHaveLength(2);

    await twice(LIMIT_PATH, { label: "Account A", hours: "1" });
    await twice(`/inbox/gaps/${gap}/granted`, {});
    await twice("/settings/stalls", { flag_hours: "6", release_hours: "24" });
    expect((await db.query("select count(*)::int as n from console.access_gaps where cleared_at is not null")).rows).toEqual([{ n: 1 }]);
  });

  it("runs a press once though the browser gave up on the first post while its work went on", async () => {
    const { github, csrf, browser } = await desk();
    const value = newOnce();
    let release = () => {};
    github.state.hold = new Promise<void>((resolve) => (release = resolve));
    // A comment, which nothing but the one-time value keeps from being made twice.
    const form = new URLSearchParams({ csrf, once: value, text: "Held by GitHub." }).toString();
    const headers = { Cookie: [...browser.cookies].map(([name, cookie]) => `${name}=${cookie}`).join("; "), "Content-Type": "application/x-www-form-urlencoded", Origin: running?.origin ?? "" };
    // The first tap's request is dropped by the browser for the second, while GitHub is still taking the comment.
    const leaving = new AbortController();
    const first = fetch(`${running?.origin}/issues/1/comment`, { method: "POST", redirect: "manual", headers, body: form, signal: leaving.signal }).catch(() => null);
    await new Promise((resolve) => setTimeout(resolve, 150));
    leaving.abort();
    await first;
    await new Promise((resolve) => setTimeout(resolve, 100));
    const second = fetch(`${running?.origin}/issues/1/comment`, { method: "POST", redirect: "manual", headers, body: form });
    await new Promise((resolve) => setTimeout(resolve, 200));
    release();
    const answered = await second;
    expect(answered.status).toBe(303);
    expect(answered.headers.get("location")).toContain("again=1");
    expect(github.sent.filter((call) => call.method === "POST" && call.path.endsWith("/comments"))).toHaveLength(1);
  });

  it("releases a claim once, and stores or removes an address to the same end", async () => {
    const { post, db } = await desk();
    const twice = async (path: string, form: Record<string, string>) => {
      const value = newOnce();
      const first = await post(path, form, value);
      const second = await post(path, form, value);
      expect([first.status, second.status], path).toEqual([303, 303]);
      expect(second.location, path).toContain("again=1");
      return [first, second];
    };
    const [released] = await twice("/inbox/stalls/1/release", {});
    expect(codeOf(released?.location ?? null)).toBe("released");
    // Two pages, two values: the second release finds it no longer held, and says so.
    expect((await post("/inbox/stalls/1/release", {})).location).toBe("/issues/1?done=released&n=1&again=1");

    const audits = async () => (await db.query<{ n: number }>("select count(*)::int as n from console.audit_log where action like 'agent_start_address_%'")).rows[0]?.n;
    const before = await audits();
    await twice(ADDRESS_PATH, { label: "Account A", url: URL_A, token: TOKEN_A, from: "replace" });
    await twice(REMOVE_PATH, { label: "Account A", typed: "Account A" });
    expect((await audits()) ?? 0).toBe((before ?? 0) + 2);
    expect((await db.query("select count(*)::int as n from console.agent_start_addresses")).rows).toEqual([{ n: 0 }]);
  });

  it("frees a refused press, so sending the same form again really sends", async () => {
    const { post, github } = await desk();
    const value = newOnce();
    const refused = await post("/issues/1/comment", { text: "" }, value);
    expect(refused.status).toBe(422);
    const sent = await post("/issues/1/comment", { text: "Now with words." }, value);
    expect(sent.location).toBe("/issues/1?done=commented&n=1#comments");
    expect(github.sent.filter((call) => call.method === "POST" && call.path.endsWith("/comments"))).toHaveLength(1);
  });

  it("still takes a form from a page opened before the value existed", async () => {
    const { browser, github } = await desk();
    const csrf = await browser.csrf();
    const answer = await browser.post("/issues/1/comment", { csrf, text: "No value." });
    expect(answer.status).toBe(303);
    expect(github.sent.filter((call) => call.method === "POST" && call.path.endsWith("/comments"))).toHaveLength(1);
  });

  it("draws a fresh value into every form, each time the page is drawn", async () => {
    const { browser } = await desk();
    // The server's one page with a form left since an issue's page moved to React (#7400, whose writes make their own value,
    // web/api.ts `postForm`): Connect Claude.
    const connect = `/connect?${new URLSearchParams({ response_type: "code", client_id: REGISTERED_CLIENT, redirect_uri: "https://claude.ai/api/mcp/auth_callback", state: "s", code_challenge: "c".repeat(43), code_challenge_method: "S256" })}`;
    const values = async () => [...(await (await browser.get(connect)).text()).matchAll(/name="once" value="([^"]+)"/g)].map((found) => found[1]);
    const [first, second] = [await values(), await values()];
    expect(first.length).toBeGreaterThan(0);
    expect(new Set(first).size).toBe(first.length);
    expect(first.some((value) => second.includes(value))).toBe(false);
  });
});
