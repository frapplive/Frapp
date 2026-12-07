import { afterEach, describe, expect, it } from "vitest";

import type { Db } from "./db.js";
import { dayStartsFor } from "./day.js";
import { periodOf, readByAccount, readMetrics } from "./metrics.js";
import { STARTS_AN_HOUR } from "./starts.js";
import { OWNER, start, testDatabase, textOf, type Running } from "./testing/harness.js";

/**
 * The Metrics page (#6949): its sums against rows seeded inside and outside
 * the period, the change against the period before, the start-to-merge
 * median, and that no read is without a date bound. Names are made up.
 */

// Noon in the owner's time zone on Dec 14; the 7 days began Dec 8 at 05:00 UTC, the 7 before them Dec 1.
const NOON = new Date("2026-12-14T17:00:00Z");

const open: Db[] = [];
let running: Running | undefined;
afterEach(async () => {
  await running?.stop();
  running = undefined;
  await Promise.all(open.splice(0).map((db) => db.close()));
});

async function database(): Promise<Db> {
  const db = await testDatabase();
  open.push(db);
  return db;
}

async function item(db: Db, number: number, { pull = false, created, closed, merged, closes = [] }: { pull?: boolean; created: string; closed?: string; merged?: string; closes?: number[] }) {
  await db.query(
    "insert into console.github_items (number, is_pull, title, state, merged_at, closes, created_at, updated_at, closed_at) values ($1, $2, $3, $4, $5, $6, $7, $7, $8)",
    [number, pull, `Item ${number}`, closed || merged ? "closed" : "open", merged ? new Date(merged) : null, JSON.stringify(closes), new Date(created), closed || merged ? new Date(closed ?? merged ?? created) : null],
  );
}

async function startRow(db: Db, label: string, kind: string, at: string, issue: number | null = null, outcome = "started") {
  await db.query(
    "insert into console.agent_starts (account_github_id, account_login, account_label, kind, issue, by_github_id, by_login, outcome, created_at) values (1, 'octo', $1, $2, $3, 1, 'octo', $4, $5)",
    [label, kind, issue, outcome, new Date(at)],
  );
}

/** One call through the door, under its account's connection, made the first time the account calls. */
async function callRow(db: Db, label: string, at: string, method = "tools/call") {
  const found = await db.query<{ id: string | number }>("select id from console.agent_connections where label = $1", [label]);
  const id =
    found.rows[0]?.id ??
    (
      await db.query<{ id: string | number }>(
        "insert into console.agent_connections (github_id, github_login, label, client_id, client_name, last_used_at) values (1, 'octo', $1, 'frapp-console', 'Claude', $2) returning id",
        [label, new Date(at)],
      )
    ).rows[0]?.id;
  await db.query("insert into console.agent_calls (at, connection_id, label, session_id, method, tool, outcome) values ($1, $2, $3, 's1', $4, 'get_issue', 'ok')", [new Date(at), id, label, method]);
  // A call with no connection is no account's, as on the Agents page.
  await db.query("insert into console.agent_calls (at, session_id, method, tool, outcome) values ($1, 's0', 'tools/call', 'get_issue', 'ok')", [new Date(at)]);
}

async function seeded(): Promise<Db> {
  const db = await database();
  // Issues: two closed in the 7 days, one closed the week before, one opened and still open; one long before both periods.
  await item(db, 10, { created: "2026-12-09T15:00:00Z", closed: "2026-12-10T15:00:00Z" });
  await item(db, 11, { created: "2026-12-12T15:00:00Z", closed: "2026-12-13T15:00:00Z" });
  await item(db, 12, { created: "2026-12-02T15:00:00Z", closed: "2026-12-03T15:00:00Z" });
  await item(db, 13, { created: "2026-12-14T15:00:00Z" });
  await item(db, 14, { created: "2026-10-01T15:00:00Z", closed: "2026-10-02T15:00:00Z" });
  // Pull requests: two merged in the 7 days (one fixing #10, built from a start), one merged before, one open.
  await item(db, 20, { pull: true, created: "2026-12-10T11:00:00Z", merged: "2026-12-10T14:00:00Z", closes: [10] });
  // Merged at 03:00 UTC on Dec 13: still Dec 12 in the owner's zone.
  await item(db, 21, { pull: true, created: "2026-12-12T12:00:00Z", merged: "2026-12-13T03:00:00Z", closes: [11] });
  await item(db, 22, { pull: true, created: "2026-12-02T12:00:00Z", merged: "2026-12-03T12:00:00Z", closes: [12] });
  await item(db, 23, { pull: true, created: "2026-12-14T12:00:00Z" });
  // Starts: a build on #10 four hours before its pull request merged, another on #11 that is 19 hours, a plan, a failure, and one the week before.
  await startRow(db, "Frapp Devs Admin", "build", "2026-12-10T10:00:00Z", 10);
  await startRow(db, "Burner Account", "build", "2026-12-12T08:00:00Z", 11);
  await startRow(db, "Burner Account", "plan", "2026-12-12T07:00:00Z", 11);
  await startRow(db, "Burner Account", "build", "2026-12-12T09:00:00Z", 11, "failed");
  await startRow(db, "Shawn", "build", "2026-12-02T10:00:00Z", 12);
  // Tool calls: three in the 7 days by two accounts, a handshake that is not a tool call, one the week before.
  await callRow(db, "Frapp Devs Admin", "2026-12-10T12:00:00Z");
  await callRow(db, "Frapp Devs Admin", "2026-12-10T12:05:00Z");
  await callRow(db, "Shawn", "2026-12-11T12:00:00Z");
  await callRow(db, "Shawn", "2026-12-11T12:01:00Z", "initialize");
  await callRow(db, "Shawn", "2026-12-04T12:00:00Z");
  return db;
}

describe("the Metrics page's numbers", () => {
  it("takes 7, 14 or 30 days from the address, and 14 for anything else", () => {
    expect(["7", "14", "30", "15", null, "7; drop"].map(periodOf)).toEqual([7, 14, 30, 14, 14, 14]);
    expect(dayStartsFor(NOON, 2).map((day) => day.toISOString())).toEqual(["2026-12-13T05:00:00.000Z", "2026-12-14T05:00:00.000Z"]);
  });

  it("sums each day in the owner's zone, and counts the period before for the change", async () => {
    const metrics = await readMetrics(await seeded(), 7, NOON);
    expect(metrics.merged.days.map((day) => day.day)).toEqual(["2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13", "2026-12-14"]);
    expect(metrics.merged.days.map((day) => day.value)).toEqual([0, 0, 1, 0, 1, 0, 0]);
    expect([metrics.merged.total, metrics.merged.before]).toEqual([2, 1]);
    expect([metrics.closed.total, metrics.closed.before]).toEqual([2, 1]);
    expect([metrics.opened.total, metrics.opened.before]).toEqual([3, 1]);
    // The failed start is not counted.
    expect([metrics.starts.total, metrics.starts.before]).toEqual([3, 1]);
    expect(metrics.starts.days.find((day) => day.day === "2026-12-12")?.values).toEqual({ "Burner Account": 2 });
    expect([metrics.calls.total, metrics.calls.before]).toEqual([3, 1]);
    expect(metrics.calls.days.find((day) => day.day === "2026-12-10")?.values).toEqual({ "Frapp Devs Admin": 2 });
    // 4 hours and 19 hours: the median of two is their middle. The week before, Shawn's start was 26 hours from its merge.
    expect(metrics.startToMerge).toMatchObject({ hours: 11.5, before: 26, matched: 2 });
  });

  it("matches each merged pull request once, to the latest build start before it was opened", async () => {
    const db = await seeded();
    // A second build on #10, half an hour before its pull request was opened: the retry, so the first start no longer counts.
    await startRow(db, "Burner Account", "build", "2026-12-10T10:30:00Z", 10);
    const metrics = await readMetrics(db, 7, NOON);
    // 3.5 hours (the retry to its merge) and 19 hours, two pull requests.
    expect(metrics.startToMerge).toMatchObject({ hours: 11.25, matched: 2 });
  });

  it("bounds every read, and every branch of one, by a date", async () => {
    const db = await seeded();
    const asked: { text: string; params: readonly unknown[] }[] = [];
    const watched: Db = { ...db, query: (text, params) => (asked.push({ text, params: params ?? [] }), db.query(text, params)) };
    await readMetrics(watched, 30, NOON);
    expect(asked.length).toBe(4);
    for (const one of asked) expect(one.params[0]).toEqual(dayStartsFor(NOON, 60)[0]);
    const [items, starts, calls, matched] = asked.map((one) => one.text);
    // Each of the three branches over the GitHub copy, on its indexed column.
    expect(items?.match(/where updated_at >= \$1 /g)?.length).toBe(3);
    expect(starts).toMatch(/where created_at >= \$1 /);
    expect(calls).toMatch(/where c\.at >= \$1 /);
    expect(matched).toMatch(/s\.created_at >= \$3 /);
    expect(matched).toMatch(/where p\.updated_at >= \$1 /);
  });

  it("is a place in the sidebar, leads with four tiles and draws four charts", async () => {
    running = await start({ db: await seeded(), now: () => NOON });
    const browser = running.browser();
    await browser.signIn(OWNER);
    const html = await (await browser.get("/metrics?days=7")).text();
    expect(html).toContain('<a class="rw on" href="/metrics" aria-current="page">');
    expect(html).toContain('<a class="chip on" href="/metrics?days=7" aria-current="page">7 days</a>');
    expect(html.match(/class="tl"/g)?.length).toBe(4);
    expect(html.match(/<figure class="ch"/g)?.length).toBe(4);
    const text = textOf(html);
    expect(text).toContain("2 Pull requests merged +1 vs before");
    expect(text).toContain("11.5 h Median, start to merge");
    expect(text).toContain("2 merged pull requests close a build's issue");
    expect(html).toContain('<h2 class="mh"><b>2</b>issues closed, 3 opened</h2>');
    // Fourteen days when the address asks for something else.
    expect(await (await browser.get("/metrics?days=9")).text()).toContain('<a class="chip on" href="/metrics?days=14" aria-current="page">14 days</a>');
  });

  it("leads By account with each account's usage window", async () => {
    running = await start({ db: await seeded(), now: () => NOON });
    const browser = running.browser();
    await browser.signIn(OWNER);
    const html = await (await browser.get("/metrics?days=7")).text();
    // Funnels for the two accounts that planned or built in the 7 days, in colour order.
    expect(html.match(/<figure class="mfn"/g)?.length).toBe(2);
    expect(html.indexOf("Frapp Devs Admin: 0 plans")).toBeLessThan(html.indexOf("Burner Account: 0 plans"));
    const text = textOf(html);
    expect(text).toContain("open, waiting longest");
    expect(text).toContain("#23");
  });
});

/** A plan posted by an account, built or not, and its card, answered or not. */
async function planRow(db: Db, label: string, issue: number, posted: string, { built, answered }: { built?: string; answered?: string } = {}) {
  const { rows } = await db.query<{ id: string | number }>(
    "insert into console.agent_plans (issue, body, by_github_id, by_login, by_label, posted_at, state, decided_at) values ($1, 'Plan', 1, 'octo', $2, $3, $4, $5) returning id",
    [issue, label, new Date(posted), built ? "built" : "waiting", built ? new Date(built) : null],
  );
  await db.query(
    "insert into console.agent_cards (issue, by_github_id, by_login, by_label, plan_id, question, options, reason, state, answered_at, created_at) values ($1, 1, 'octo', $2, $3, 'Build it?', $4, 'Why', $5, $6, $7)",
    [issue, label, rows[0]?.id, JSON.stringify([{ label: "Build it", effect: "x", recommended: true, builds: true }, { label: "Hold", effect: "y", recommended: false, builds: false }]), answered ? "answered" : "open", answered ? new Date(answered) : null, new Date(posted)],
  );
}

async function limitRow(db: Db, label: string, hit: string, until: string | null) {
  await db.query("insert into console.account_limits (github_id, label, hit_at, until, set_by_login, by_agent) values (1, $1, $2, $3, 'octo', true)", [label, new Date(hit), until ? new Date(until) : null]);
}

describe("the Metrics page by account", () => {
  async function seededByAccount(): Promise<Db> {
    const db = await seeded();
    // Admin: a plan start at 08:00, its plan posted at 09:00, a yes at 09:30 (the build at 10:00 is seeded above), a plan replaced, and one before the period.
    await startRow(db, "Frapp Devs Admin", "plan", "2026-12-10T08:00:00Z", 10);
    await planRow(db, "Frapp Devs Admin", 10, "2026-12-10T09:00:00Z", { built: "2026-12-10T09:30:00Z", answered: "2026-12-10T09:30:00Z" });
    await planRow(db, "Frapp Devs Admin", 30, "2026-12-11T09:00:00Z");
    await db.query("update console.agent_plans set state = 'replaced', decided_at = $1 where issue = 30", [new Date("2026-12-11T10:00:00Z")]);
    await planRow(db, "Frapp Devs Admin", 31, "2026-12-01T09:00:00Z", { built: "2026-12-01T10:00:00Z", answered: "2026-12-01T10:00:00Z" });
    // Burner: its plan on #11, answered after two hours.
    await planRow(db, "Burner Account", 11, "2026-12-12T07:30:00Z", { built: "2026-12-12T09:30:00Z", answered: "2026-12-12T09:30:00Z" });
    // An open pull request closing nobody's build, one idle since October, one of Admin's closed unmerged, and the sizes of the two merged.
    await item(db, 24, { pull: true, created: "2026-12-13T12:00:00Z", closes: [99] });
    await item(db, 26, { pull: true, created: "2026-10-01T12:00:00Z", closes: [98] });
    await item(db, 27, { pull: true, created: "2026-12-11T15:00:00Z", closed: "2026-12-12T15:00:00Z", closes: [10] });
    // A later plan start on #10 is not the one that wrote the plan posted before it.
    await startRow(db, "Frapp Devs Admin", "plan", "2026-12-10T09:30:00Z", 10);
    await db.query("insert into console.github_pulls (number, head_sha, additions, deletions, item_updated_at, read_at) values (20, 'a', 120, 30, now(), now()), (21, 'b', 40, 5, now(), now())");
    // Limits: Shawn at its limit until 3:40 PM, Burner hit two hours ago with no reset time.
    await callRow(db, "Burner Account", "2026-12-14T16:00:00Z");
    await limitRow(db, "Shawn", "2026-12-14T16:00:00Z", "2026-12-14T20:40:00Z");
    await limitRow(db, "Burner Account", "2026-12-14T15:00:00Z", null);
    return db;
  }

  it("counts each account's funnel, stage medians and lines, and lists the worst pull requests", async () => {
    const data = await readByAccount(await seededByAccount(), 7, NOON);
    const admin = data.accounts.find((one) => one.label === "Frapp Devs Admin");
    const burner = data.accounts.find((one) => one.label === "Burner Account");
    // Two plans posted in the 7 days; the replaced one is no yes, and the one before the period is not counted.
    // #27 opened and was closed unmerged: still opened.
    expect(admin?.funnel).toEqual({ plans: 2, approved: 1, builds: 1, opened: 2, merged: 1 });
    expect(admin?.starts).toEqual({ plan: 2, build: 1 });
    // Planning an hour, the card half an hour, building the median of 1 and 29 hours, review three hours.
    expect(admin?.stages).toEqual({ planning: 1, waiting: 0.5, building: 15, review: 3 });
    expect(admin?.lines).toEqual({ added: 120, removed: 30 });
    expect(admin?.startToMerge).toBe(4);
    // Burner planned half an hour (07:00 to 07:30); its failed build is not one.
    expect(burner?.funnel).toEqual({ plans: 1, approved: 1, builds: 1, opened: 1, merged: 1 });
    expect(burner?.stages).toEqual({ planning: 0.5, waiting: 2, building: 4, review: 15 });
    // Shawn built only the week before: not in the 7 days.
    expect(data.accounts.find((one) => one.label === "Shawn")).toBeUndefined();
    // The one idle since October leads, though nothing touched it in the lookback.
    expect(data.waiting.map((one) => [one.number, one.account])).toEqual([
      [26, null],
      [24, null],
      [23, null],
    ]);
    expect([data.openTotal, data.mergedTotal]).toEqual([3, 2]);
    expect(data.slowest.map((one) => [one.number, one.account, one.hours])).toEqual([
      [21, "Burner Account", 15],
      [20, "Frapp Devs Admin", 3],
    ]);
    // The usage windows: every account with an open connection.
    expect(data.windows.map((one) => one.label).sort()).toEqual(["Burner Account", "Frapp Devs Admin", "Shawn"]);
  });

  it("bounds every read by a date", async () => {
    const db = await seededByAccount();
    const asked: string[] = [];
    const watched: Db = { ...db, query: (text, params) => (asked.push(text), db.query(text, params)) };
    await readByAccount(watched, 30, NOON);
    const own = asked.filter((text) => /agent_plans|agent_cards|github_items i/.test(text) || /kind in \('plan', 'build'\)/.test(text));
    expect(own.length).toBe(5);
    // The open pull requests are read through the open index, with no date: the one idle longest is the one to see.
    const [openRead, ...dated] = [own.find((text) => /where i\.state = 'open' and i\.is_pull$/.test(text)), ...own.filter((text) => !/where i\.state = 'open' and i\.is_pull$/.test(text))];
    expect(openRead).toBeDefined();
    expect(dated.length).toBe(4);
    for (const text of dated) expect(text).toMatch(/(posted_at|answered_at|created_at|updated_at) >= \$1 /);
  });

  it("shows each account's limit as a chip, a meter for the hour, and a table sorted by merged", async () => {
    running = await start({ db: await seededByAccount(), now: () => NOON });
    const browser = running.browser();
    await browser.signIn(OWNER);
    const html = await (await browser.get("/metrics?days=7")).text();
    const text = textOf(html);
    expect(text).toContain("Shawn At limit until Dec 14, 15:40");
    expect(text).toContain("Burner Account Limit hit 2h ago");
    expect(text).toContain("Frapp Devs Admin Clear");
    expect(html).toContain(`aria-label="Shawn: 0 of ${STARTS_AN_HOUR} starts this hour, ${STARTS_AN_HOUR} left"`);
    expect(text).toContain("3 accounts, 1 at the limit now");
    expect(text).toContain("2 merged from 3 plans");
    // Tiles in colour order, though the accounts are read by name.
    expect(html.indexOf(`Frapp Devs Admin: 0 of ${STARTS_AN_HOUR}`)).toBeLessThan(html.indexOf(`Burner Account: 0 of ${STARTS_AN_HOUR}`));
    expect(html.indexOf(`Burner Account: 0 of ${STARTS_AN_HOUR}`)).toBeLessThan(html.indexOf(`Shawn: 0 of ${STARTS_AN_HOUR}`));
    // Both merged one, so the table falls back to colour order; each account keeps its colour.
    const table = /<table class="mtb" aria-label="Plans, builds[^"]*">(.*?)<\/table>/s.exec(html)?.[1] ?? "";
    expect(table.indexOf("Frapp Devs Admin")).toBeLessThan(table.indexOf("Burner Account"));
    expect(table).toContain('<i class="sw k1" aria-hidden="true"></i>Frapp Devs Admin');
    expect(table).toContain("+120 −30");
    expect(text).toContain("Burner Account · 15 h");
  });

  it("sorts the table by merged, and lists five of each problem", async () => {
    const db = await seededByAccount();
    // Burner merges a second pull request on #11, so it leads the table; and seven more open pull requests.
    await item(db, 25, { pull: true, created: "2026-12-12T13:00:00Z", merged: "2026-12-13T12:00:00Z", closes: [11] });
    for (let number = 40; number < 47; number++) await item(db, number, { pull: true, created: `2026-12-0${number - 39}T12:00:00Z` });
    const data = await readByAccount(db, 7, NOON);
    expect(data.waiting.length).toBe(5);
    expect(data.openTotal).toBe(10);
    running = await start({ db, now: () => NOON });
    const browser = running.browser();
    await browser.signIn(OWNER);
    const html = await (await browser.get("/metrics?days=7")).text();
    const table = /<table class="mtb" aria-label="Plans, builds[^"]*">(.*?)<\/table>/s.exec(html)?.[1] ?? "";
    expect(table.indexOf("Burner Account")).toBeLessThan(table.indexOf("Frapp Devs Admin"));
    expect(textOf(html)).toContain("10 open, waiting longest");
  });
});
