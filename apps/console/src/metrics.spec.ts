import { afterEach, describe, expect, it } from "vitest";

import type { MetricsData } from "../web/routes.js";
import { metricsHref, metricsRead, periodOf } from "../web/routes.js";
import type { Db } from "./db.js";
import { journeyWord, type JourneyEnd, type JourneyStage, type PullNow } from "./facts.js";
import { refreshJourneys, type PostedJourney } from "./journeys.js";
import { funnelOf, readFunnel, readUsage, usageFor, type FunnelFacts } from "./metrics.js";
import { announce } from "./changes.js";
import { createLive } from "./live.js";
import { OWNER, start, testDatabase, WEB, type Running } from "./testing/harness.js";

/**
 * The Metrics page (#7185): the funnel counts each plan once, followed along
 * its journey to the furthest it got, whatever account did each part, and
 * says where the rest went; usage is hours and starts by day. Names are made up.
 */

// Noon in the owner's time zone on Dec 14.
const NOON = new Date("2026-12-14T17:00:00Z");
const hoursAgo = (hours: number) => new Date(NOON.getTime() - hours * 3_600_000);

// ── The rule ─────────────────────────────────────────────────────────────────

let plans = 0;
type Build = PostedJourney["builds"][number];
type Pull = PostedJourney["pulls"][number];
const build = (account: string, outcome = "started", reason: string | null = null): Build => ({ start: ++plans, account, login: "octo", at: hoursAgo(5).toISOString(), outcome, reason });
const pull = (number: number, state: Pull["state"], how: Pull["how"] = "fixes"): Pull => ({
  number,
  state,
  opened: hoursAgo(3).toISOString(),
  merged: state === "merged" ? hoursAgo(1).toISOString() : null,
  how,
});

/** A journey as the table holds it: by default a plan Account A posted that waits for a yes. */
function journey(over: { stage?: JourneyStage; end?: JourneyEnd | null; approved?: boolean; builds?: Build[]; pulls?: Pull[]; postedBy?: string; issue?: number } = {}): PostedJourney {
  const stage = over.stage ?? "waiting_for_yes";
  const end = over.end ?? null;
  const pulls = over.pulls ?? [];
  const merged = pulls.find((one) => one.merged);
  const planId = ++plans;
  return {
    planId,
    issue: over.issue ?? 100 + planId,
    postedAt: hoursAgo(10),
    postedBy: over.postedBy ?? "Account A",
    stage,
    end,
    word: journeyWord({ stage, end }),
    approvedAt: over.approved ? hoursAgo(8) : null,
    approvedBy: over.approved ? "octo-owner" : null,
    builds: over.builds ?? [],
    pulls,
    openedAt: pulls[0] ? new Date(pulls[0].opened) : null,
    mergedAt: merged?.merged ? new Date(merged.merged) : null,
    follows: null,
    supersededBy: end === "replaced" ? planId + 1 : null,
    workedOutAt: NOON,
  };
}

const facts = (journeys: PostedJourney[], pulls: Record<number, PullNow> = {}): FunnelFacts => ({
  journeys,
  titles: new Map(journeys.map((one) => [one.issue, `Issue ${one.issue}`])),
  pulls: new Map(Object.entries(pulls).map(([number, state]) => [Number(number), state])),
});

const counts = (steps: MetricsData["steps"]) => steps.map((step) => [step.word, step.count]);
const dropsOf = (steps: MetricsData["steps"], step: string) => steps.find((one) => one.key === step)?.drops.map((drop) => [drop.word, drop.plans.length]);

describe("the funnel", () => {
  it("counts each plan once at the furthest it got, a Part of or stacked pull request as Opened", () => {
    const steps = funnelOf(
      facts([
        journey(),
        journey({ stage: "in_line", approved: true }),
        journey({ stage: "building", approved: true, builds: [build("Account A")] }),
        journey({ stage: "pull_open", approved: true, builds: [build("Account A")], pulls: [pull(1, "open", "part_of")] }),
        journey({ stage: "pull_open", approved: true, builds: [build("Account A")], pulls: [pull(2, "open", "branch")] }),
        journey({ stage: "merged", approved: true, builds: [build("Account A")], pulls: [pull(3, "merged")] }),
      ]),
      null,
    );
    expect(counts(steps)).toEqual([
      ["Plans", 6],
      ["Approved", 5],
      ["Built", 4],
      ["Opened", 3],
      ["Merged", 1],
    ]);
    expect(dropsOf(steps, "plans")).toEqual([["Waiting for a yes", 1]]);
    expect(dropsOf(steps, "approved")).toEqual([["Build in line", 1]]);
    expect(dropsOf(steps, "built")).toEqual([["Building", 1]]);
    expect(dropsOf(steps, "merged")).toEqual([]);
  });

  it("counts a rebuild after a dead account once, under either account", () => {
    const rebuilt = journey({ stage: "merged", approved: true, builds: [build("Account A", "given_back", "never_picked_up"), build("Account B")], pulls: [pull(4, "merged")] });
    const all = funnelOf(facts([rebuilt]), null);
    expect(counts(all).map(([, count]) => count)).toEqual([1, 1, 1, 1, 1]);
    expect(counts(funnelOf(facts([rebuilt]), "Account B")).map(([, count]) => count)).toEqual([1, 1, 1, 1, 1]);
    expect(counts(funnelOf(facts([rebuilt]), "Account A")).map(([, count]) => count)).toEqual([1, 1, 1, 1, 1]);
  });

  it("names a plan superseded by a re-plan, held, refused or never picked up where it stopped", () => {
    const steps = funnelOf(
      facts([
        journey({ end: "replaced" }),
        journey({ end: "replaced" }),
        journey({ end: "refused" }),
        journey({ stage: "in_line", end: "held", approved: true }),
        journey({ stage: "in_line", end: "never_picked_up", approved: true, builds: [build("Account A", "given_back", "never_picked_up")] }),
      ]),
      null,
    );
    expect(dropsOf(steps, "plans")).toEqual([
      ["Superseded by a re-plan", 2],
      ["Refused", 1],
    ]);
    expect(dropsOf(steps, "approved")).toEqual([
      ["Held", 1],
      ["Not picked up", 1],
    ]);
  });

  it("splits a build that ended without a pull request by why", () => {
    const steps = funnelOf(
      facts([
        journey({ stage: "building", end: "ended_without_pull", approved: true, builds: [build("Account A")] }),
        journey({ stage: "building", end: "ended_without_pull", approved: true, builds: [build("Account A")] }),
        journey({ stage: "pull_open", end: "ended_without_pull", approved: true, builds: [build("Account A")], pulls: [pull(5, "closed")] }),
      ]),
      null,
    );
    expect(dropsOf(steps, "built")).toEqual([["Ended without a pull request: Its session finished with none", 2]]);
    // Its pull request opened, then closed unmerged: it reached Opened, and went no further.
    expect(dropsOf(steps, "opened")).toEqual([["Ended without a pull request: Its pull request closed, not merged", 1]]);
  });

  it("counts as Built only a build that began: not one Anthropic refused, nor one still waiting on Anthropic", () => {
    const steps = funnelOf(
      facts([
        journey({ stage: "building", end: "ended_without_pull", approved: true, builds: [build("Account A", "failed", "http_429")] }),
        journey({ stage: "building", approved: true, builds: [build("Account A", "asked")] }),
        journey({ stage: "building", approved: true, builds: [build("Account A", "given_back", "never_picked_up"), build("Account B")] }),
      ]),
      null,
    );
    expect(counts(steps).map(([, count]) => count)).toEqual([3, 3, 1, 0, 0]);
    expect(dropsOf(steps, "approved")).toEqual([
      ["Building", 1],
      ["Ended without a pull request: This account has started as many sessions as Anthropic allows for now.", 1],
    ]);
  });

  it("keeps a pull request the copy already calls merged or closed where its journey stands, until the journey catches up", () => {
    const open = (number: number) => journey({ stage: "pull_open", approved: true, builds: [build("Account A")], pulls: [pull(number, "open")] });
    const steps = funnelOf(facts([open(20), open(21)], { 20: "merged", 21: "closed" }), null);
    expect(dropsOf(steps, "opened")).toEqual([["Open", 2]]);
  });

  it("tells an open pull request from one in the merge queue, a draft, and one that needs a fix", () => {
    const open = (number: number, state: Pull["state"] = "open") => journey({ stage: "pull_open", approved: true, builds: [build("Account A")], pulls: [pull(number, state)] });
    const steps = funnelOf(facts([open(10), open(11), open(12), open(13, "draft"), open(14)], { 10: "merge_queue", 11: "merge_queue", 12: "open", 13: "draft", 14: "needs_fix" }), null);
    expect(dropsOf(steps, "opened")).toEqual([
      ["Merge queue", 2],
      ["Draft", 1],
      ["Needs a fix", 1],
      ["Open", 1],
    ]);
    const queued = steps.find((step) => step.key === "opened")?.drops[0];
    expect(queued?.key).toBe("opened.pull:merge_queue");
    // Newest plan first, each opening its issue.
    const [newer, older] = queued?.plans ?? [];
    expect(newer!.plan).toBeGreaterThan(older!.plan);
    expect([newer!.title, newer!.href, newer!.word]).toEqual([`Issue ${newer!.issue}`, `/issues/${newer!.issue}`, "Pull request open"]);
  });

  it("holds an account's plans, the ones it posted or built, and draws nothing with none", () => {
    const journeys = [journey({ postedBy: "Account A" }), journey({ postedBy: "Account B" }), journey({ postedBy: "Account B", stage: "building", approved: true, builds: [build("Account A")] })];
    expect(funnelOf(facts(journeys), "Account A")[0]?.count).toBe(2);
    expect(funnelOf(facts(journeys), "Account B")[0]?.count).toBe(2);
    expect(funnelOf(facts(journeys), "Account C")).toEqual([]);
    expect(funnelOf(facts([]), null)).toEqual([]);
  });
});

describe("the page's address", () => {
  it("takes 7, 14 or 30 days, and 14 for anything else", () => {
    expect(["7", "14", "30", "15", null, "7; drop"].map(periodOf)).toEqual([7, 14, 30, 14, 14, 14]);
  });

  it("leaves out what is the default, and reads only the period and the account", () => {
    expect(metricsHref({})).toBe("/metrics");
    expect(metricsHref({ days: 7, account: "Account A", drop: "plans.replaced", show: "starts" })).toBe("/metrics?days=7&account=Account+A&show=starts&drop=plans.replaced");
    const read = metricsRead(new URLSearchParams("days=30&account=Account+A&drop=plans.replaced&show=starts"));
    expect([read.key, read.url]).toEqual([["metrics", "30", "Account A"], "/metrics.json?days=30&account=Account+A"]);
    expect(metricsRead(new URLSearchParams("days=9")).url).toBe("/metrics.json?days=14");
  });
});

// ── Against the database ─────────────────────────────────────────────────────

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

async function planRow(db: Db, issue: number, posted: Date, label = "Account A"): Promise<number> {
  const { rows } = await db.query<{ id: number }>(
    "insert into console.agent_plans (issue, body, by_github_id, by_login, by_label, posted_at, state) values ($1, 'The plan.', 1, 'octo', $2, $3, 'waiting') returning id",
    [issue, label, posted],
  );
  return Number(rows[0]!.id);
}

async function buildRow(db: Db, issue: number, at: Date, label = "Account A", planId?: number): Promise<void> {
  const { rows } = await db.query<{ id: number }>(
    "insert into console.agent_starts (account_github_id, account_login, account_label, kind, issue, by_github_id, by_login, outcome, created_at) values (1, 'octo', $1, 'build', $2, 1, 'octo', 'started', $3) returning id",
    [label, issue, at],
  );
  if (planId) await db.query("update console.agent_plans set state = 'built', decided_by_login = 'octo-owner', decided_at = $3, build_start_id = $2 where id = $1", [planId, rows[0]!.id, at]);
}

async function issueRow(db: Db, number: number, created: Date, pull?: { body: string; inQueue?: boolean }): Promise<void> {
  const closes = pull ? [...pull.body.matchAll(/\bfixes\s+#(\d+)/gi)].map((match) => Number(match[1])) : [];
  await db.query(
    "insert into console.github_items (number, is_pull, title, state, body, closes, created_at, updated_at) values ($1, $2, $3, 'open', $4, $5::jsonb, $6, $6)",
    [number, Boolean(pull), `Item ${number}`, pull?.body ?? null, JSON.stringify(closes), created],
  );
  if (pull?.inQueue) {
    await db.query("insert into console.github_pulls (number, head_sha, head_ref, base_ref, item_updated_at, read_at, in_queue) values ($1, 'abc', 'branch', 'main', $2, $2, true)", [number, created]);
  }
}

/** Three plans in the last 7 days (one built by Account B, its pull request in the merge queue) and one long before. */
async function seeded(): Promise<Db> {
  const db = await database();
  await issueRow(db, 1, hoursAgo(200));
  await issueRow(db, 2, hoursAgo(200));
  await issueRow(db, 3, hoursAgo(200));
  await planRow(db, 1, hoursAgo(30));
  const built = await planRow(db, 2, hoursAgo(28));
  await buildRow(db, 2, hoursAgo(27), "Account B", built);
  await issueRow(db, 40, hoursAgo(20), { body: "Fixes #2", inQueue: true });
  await planRow(db, 3, hoursAgo(26), "Account B");
  await planRow(db, 3, new Date("2026-11-01T15:00:00Z"));
  await refreshJourneys(db, { now: NOON });
  return db;
}

describe("the funnel's read", () => {
  it("reads only the period's plans, with each issue's title and an open pull request's state", async () => {
    const read = await readFunnel(await seeded(), 7, NOON);
    expect(read.journeys.map((one) => [one.issue, one.postedBy])).toEqual([
      [1, "Account A"],
      [2, "Account A"],
      [3, "Account B"],
    ]);
    expect(read.titles.get(2)).toBe("Item 2");
    expect(read.pulls.get(40)).toBe("merge_queue");
    const steps = funnelOf(read, null);
    expect(counts(steps)).toEqual([
      ["Plans", 3],
      ["Approved", 1],
      ["Built", 1],
      ["Opened", 1],
      ["Merged", 0],
    ]);
    expect(dropsOf(steps, "opened")).toEqual([["Merge queue", 1]]);
    // Account B posted one plan and built another.
    expect(funnelOf(read, "Account B")[0]?.count).toBe(2);
  });

  it("is bounded by the plan's post time", async () => {
    const db = await seeded();
    const asked: string[] = [];
    const watched: Db = { ...db, query: (text, params) => (asked.push(text), db.query(text, params)) };
    await readFunnel(watched, 30, NOON);
    expect(asked[0]).toMatch(/where p\.posted_at >= \$1 and p\.posted_at <= \$2/);
  });
});

/** One call through the door, under its account's connection, in session `session`. */
async function callRow(db: Db, label: string, at: Date, session: string) {
  const found = await db.query<{ id: string | number }>("select id from console.agent_connections where label = $1", [label]);
  const id =
    found.rows[0]?.id ??
    (
      await db.query<{ id: string | number }>(
        "insert into console.agent_connections (github_id, github_login, label, client_id, client_name, last_used_at) values (1, 'octo', $1, 'frapp-console', 'Claude', $2) returning id",
        [label, at],
      )
    ).rows[0]?.id;
  await db.query("insert into console.agent_calls (at, connection_id, label, session_id, method, tool, outcome) values ($1, $2, $3, $4, 'tools/call', 'get_issue', 'ok')", [at, id, label, session]);
}

describe("the usage read", () => {
  it("gives hours at work and starts by day and account, over 30 days", async () => {
    const db = await database();
    // Account A worked two hours on Dec 13, and three weeks before; Account B made a start on Dec 14 and one that failed.
    await callRow(db, "Account A", new Date("2026-12-13T15:00:00Z"), "s1");
    await callRow(db, "Account A", new Date("2026-12-13T17:00:00Z"), "s1");
    await callRow(db, "Account A", new Date("2026-11-22T15:00:00Z"), "s2");
    await callRow(db, "Account A", new Date("2026-11-22T15:30:00Z"), "s2");
    await buildRow(db, 9, new Date("2026-12-14T15:00:00Z"), "Account B");
    await db.query(
      "insert into console.agent_starts (account_github_id, account_login, account_label, kind, issue, by_github_id, by_login, outcome, reason, created_at) values (1, 'octo', 'Account B', 'build', 9, 1, 'octo', 'failed', 'http_429', $1)",
      [new Date("2026-12-14T16:00:00Z")],
    );
    const usage = await readUsage(db, 30, NOON);
    expect(usage.series).toEqual(["Account A", "Account B"]);
    expect(usage.points).toHaveLength(30);
    expect(usage.points.at(-1)).toEqual({ label: "December 14", hours: { "Account A": 0, "Account B": 0 }, starts: { "Account A": 0, "Account B": 1 } });
    expect(usage.points.at(-2)?.hours).toEqual({ "Account A": 2, "Account B": 0 });
    expect(usage.points.find((point) => point.label === "November 22")?.hours["Account A"]).toBe(0.5);
    // Seven days leave out November.
    const week = await readUsage(db, 7, NOON);
    expect(week.points.map((point) => point.label)).toEqual(["December 8", "December 9", "December 10", "December 11", "December 12", "December 13", "December 14"]);
    expect(usageFor(week, "Account B").series).toEqual(["Account B"]);
    expect(usageFor(week, "Account B").points.at(-1)?.starts).toEqual({ "Account B": 1 });
    expect(usageFor(week, "Account C")).toEqual({ series: [], points: [] });
  });
});

describe("the Metrics page's address", () => {
  it("answers the shell page, and its read, filtered, with nothing to someone signed out", async () => {
    running = await start({ db: await seeded(), now: () => NOON });
    const browser = running.browser();
    await browser.signIn(OWNER);
    const page = await browser.get("/metrics?days=7&account=Account+B");
    expect(page.status).toBe(200);
    expect(await page.text()).toContain(`<script type="module" src="${WEB.script.path}">`);

    const all = (await (await browser.get("/metrics.json?days=7")).json()) as MetricsData;
    expect(all.days).toBe(7);
    expect(all.periods.map((period) => period.words)).toEqual(["7 days", "14 days", "30 days"]);
    expect([all.account, all.accounts]).toEqual([null, ["Account A", "Account B"]]);
    expect(all.steps.map((step) => step.count)).toEqual([3, 1, 1, 1, 0]);

    const one = (await (await browser.get("/metrics.json?days=7&account=Account+B")).json()) as MetricsData;
    expect([one.account, one.steps[0]?.count]).toEqual(["Account B", 2]);
    // A period or an account the page does not offer is the default.
    const odd = (await (await browser.get("/metrics.json?days=9&account=Nobody")).json()) as MetricsData;
    expect([odd.days, odd.account, odd.steps[0]?.count]).toEqual([14, null, 3]);

    const stranger = await fetch(`${running.origin}/metrics.json`, { redirect: "manual" });
    expect(stranger.status).toBe(401);
  });
});

describe("the Metrics read kept by the server", () => {
  it("is kept a while, and read again once a journey is written", async () => {
    const db = await seeded();
    const live = createLive();
    running = await start({ db, now: () => NOON, live, keptMs: 60_000 });
    const browser = running.browser();
    await browser.signIn(OWNER);
    const plans = async () => ((await (await browser.get("/metrics.json?days=7")).json()) as MetricsData).steps[0]?.count;
    expect(await plans()).toBe(3);
    await planRow(db, 1, hoursAgo(2));
    await refreshJourneys(db, { now: NOON });
    // Kept: the page asked again for some other change.
    expect(await plans()).toBe(3);
    announce(live, ["journeys"]);
    expect(await plans()).toBe(4);
  });
});
