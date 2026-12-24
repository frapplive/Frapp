import { afterEach, describe, expect, it } from "vitest";

import type { MetricsData } from "../web/routes.js";
import { metricsHref, metricsRead, periodOf } from "../web/routes.js";
import { announce } from "./changes.js";
import type { Db } from "./db.js";
import { journeyWord, type JourneyEnd, type JourneyStage } from "./facts.js";
import { refreshJourneys, type PostedJourney } from "./journeys.js";
import { changeOf, dayPosition, metricsOf, outSpans, quantile, readMetrics, spanWords, type AccountsNow, type MetricsFacts } from "./metrics.js";
import { createLive } from "./live.js";
import { dayStartsFor } from "./day.js";
import { PROMPT_VERSION, type Account } from "./starts.js";
import { OWNER, start, testDatabase, WEB, type Running } from "./testing/harness.js";

/**
 * The Shipping page (#7601): merged pull requests and how long they took,
 * plans that never merged and why, and each account's room. The fixture is
 * shaped like the issue's Dec 6-10 check; names are made up.
 */

// 5 PM in the owner's time zone on Dec 10.
const NOW = new Date("2026-12-10T22:00:00Z");
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

const PAUL = { id: 1, login: "paul" };
const SHAWN = { id: 2, login: "shawn" };
const ADMIN = "Admin";
const BURNER = "Burner";
const SHAWN_LABEL = "Shawn";

const account = (who: { id: number; login: string }, label: string, over: Partial<Account> = {}): Account => ({
  githubId: who.id,
  login: who.login,
  label,
  ready: true,
  setAt: NOW,
  startedLastHour: 0,
  room: 25,
  planRoom: 25,
  lastStartAt: null,
  working: [],
  limitUntil: null,
  promptSeenAt: NOW,
  promptVersion: PROMPT_VERSION,
  lastCheckInAt: null,
  silentSince: null,
  lastTestAt: null,
  testOut: false,
  buildUntakenAt: null,
  signedIn: true,
  refusedFor: null,
  ...over,
});

// ── The rule ─────────────────────────────────────────────────────────────────

let ids = 0;
type Build = PostedJourney["builds"][number];

/** A journey: posted at `posted`, by default by Paul's Admin, with its stages as long as given and its builds. */
function journey(over: {
  posted: Date;
  by?: { login: string; label: string };
  stage?: JourneyStage;
  end?: JourneyEnd | null;
  yes?: number;
  build?: number;
  review?: number;
  builds?: { login: string; label: string }[];
  merged?: boolean;
}): PostedJourney {
  const stage = over.stage ?? (over.merged ? "merged" : "waiting_for_yes");
  const end = over.end ?? null;
  const approvedAt = over.yes === undefined ? null : new Date(over.posted.getTime() + over.yes);
  const openedAt = approvedAt && over.build !== undefined ? new Date(approvedAt.getTime() + over.build) : null;
  const mergedAt = openedAt && over.merged && over.review !== undefined ? new Date(openedAt.getTime() + over.review) : null;
  const builds: Build[] = (over.builds ?? []).map((one) => ({ start: ++ids, account: one.label, login: one.login, at: (approvedAt ?? over.posted).toISOString(), outcome: "started", reason: null }));
  const by = over.by ?? { login: PAUL.login, label: ADMIN };
  const planId = ++ids;
  return {
    planId,
    issue: 7000 + planId,
    postedAt: over.posted,
    postedBy: by.label,
    postedLogin: by.login,
    stage,
    end,
    word: journeyWord({ stage, end }),
    approvedAt,
    approvedBy: approvedAt ? "paul" : null,
    builds,
    pulls: openedAt ? [{ number: 9000 + planId, state: mergedAt ? "merged" : "open", opened: openedAt.toISOString(), merged: mergedAt?.toISOString() ?? null, how: "fixes" }] : [],
    openedAt,
    mergedAt,
    follows: null,
    supersededBy: end === "replaced" ? planId + 1 : null,
    workedOutAt: NOW,
  };
}

const ACCOUNTS = { [ADMIN]: { login: PAUL.login, label: ADMIN }, [BURNER]: { login: PAUL.login, label: BURNER }, [SHAWN_LABEL]: { login: SHAWN.login, label: SHAWN_LABEL } };

/**
 * Dec 6-10 as the issue counted it: 131 merged (Admin 77 on Dec 6-8, then out until Dec 11 23:00Z; Burner 29; Shawn 25),
 * each waiting 11 minutes for a yes, building 40 and in review 56, but a slow tenth in review 5 hours. 68 more plans never
 * merged: 42 replaced, 12 ended without a pull request, 11 refused, 3 still building. Builds: Admin 96 that began and 7
 * that never ran, Burner 40 and 6, Shawn 46 and 5.
 */
function december(): MetricsFacts {
  const merged: PostedJourney[] = [];
  const spread = (count: number, label: keyof typeof ACCOUNTS, first: string, days: number) => {
    for (let index = 0; index < count; index++) {
      const posted = new Date(Date.parse(first) + ((index * days * 20) / count) * HOUR);
      const slow = merged.length % 10 === 0;
      merged.push(journey({ posted, by: ACCOUNTS[label], yes: 11 * MINUTE, build: 40 * MINUTE, review: slow ? 5 * HOUR : 56 * MINUTE, builds: [ACCOUNTS[label]], merged: true }));
    }
  };
  spread(77, ADMIN, "2026-12-06T13:00:00Z", 2.4);
  spread(29, BURNER, "2026-12-06T13:00:00Z", 4);
  spread(25, SHAWN_LABEL, "2026-12-06T13:00:00Z", 4);
  const never: PostedJourney[] = [];
  const add = (count: number, end: JourneyEnd | null, stage: JourneyStage) => {
    for (let index = 0; index < count; index++) never.push(journey({ posted: new Date(Date.parse("2026-12-07T15:00:00Z") + index * MINUTE), end, stage, by: ACCOUNTS[BURNER] }));
  };
  add(42, "replaced", "waiting_for_yes");
  add(12, "ended_without_pull", "building");
  add(11, "refused", "waiting_for_yes");
  add(3, null, "building");
  const builds = (label: keyof typeof ACCOUNTS, began: number, neverRan: number) => [
    ...Array.from({ length: began }, () => ({ ...ACCOUNTS[label], at: new Date("2026-12-07T12:00:00Z"), began: true, neverRan: false })),
    ...Array.from({ length: neverRan }, () => ({ ...ACCOUNTS[label], at: new Date("2026-12-07T12:00:00Z"), began: false, neverRan: true })),
  ];
  return {
    posted: [...merged, ...never],
    merged,
    titles: new Map(),
    earliest: new Date("2026-12-01T12:00:00Z"),
    builds: [...builds(ADMIN, 96, 7), ...builds(BURNER, 40, 6), ...builds(SHAWN_LABEL, 46, 5)],
    readings: [],
    limits: [{ githubId: PAUL.id, label: ADMIN, hitAt: new Date("2026-12-08T23:00:00Z"), until: new Date("2026-12-11T23:00:00Z") }],
  };
}

const NOW_ACCOUNTS: AccountsNow = {
  accounts: [account(PAUL, ADMIN, { limitUntil: new Date("2026-12-11T23:00:00Z") }), account(PAUL, BURNER), account(SHAWN, SHAWN_LABEL)],
  meters: new Map(),
};

const tile = (data: MetricsData, key: string) => data.tiles.find((one) => one.key === key);

describe("the Shipping numbers", () => {
  it("count merges by the account that ran the last build, and say the finding in words", () => {
    const data = metricsOf(december(), NOW_ACCOUNTS, 7, NOW, null);
    expect(tile(data, "merged")).toMatchObject({ figure: "131", sub: "18.7 a day" });
    expect(data.chart.series).toEqual([ADMIN, BURNER, SHAWN_LABEL]);
    const totals = (name: string) => data.chart.points.reduce((sum, point) => sum + (point.count[name] ?? 0), 0);
    expect([totals(ADMIN), totals(BURNER), totals(SHAWN_LABEL)]).toEqual([77, 29, 25]);
    // Admin merged nothing on Dec 9 or 10: it was out.
    expect(data.chart.points.slice(-2).map((point) => [point.label, point.count[ADMIN]])).toEqual([
      ["December 9", 0],
      ["December 10", 0],
    ]);
    expect(data.chart.heading).toBe("Admin merged 77 in 3 days, then ran out");
    // Its out span is shaded from Dec 8, 6 PM in the owner's zone, to now.
    expect(data.chart.bands).toEqual([{ series: ADMIN, from: expect.closeTo(4.75, 2), to: expect.closeTo(6.71, 2), said: "Admin out of usage, Dec 8, 18:00 Eastern to now" }]);
    // A day's shares add to 100.
    const day = data.chart.points.find((point) => point.label === "December 7")!;
    expect(Object.values(day.share).reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(99);
  });

  it("time a merged plan from post to merge, and each stage, with the slowest tenth", () => {
    const data = metricsOf(december(), NOW_ACCOUNTS, 7, NOW, null);
    expect(tile(data, "lead")).toMatchObject({ figure: "1.8 hours", sub: "Slowest tenth 5.9 hours" });
    expect(data.stages.map((stage) => [stage.word, stage.median, stage.slow])).toEqual([
      ["Waiting for a yes", "11 minutes", "11 minutes"],
      ["Building to pull request", "40 minutes", "40 minutes"],
      ["Pull request open to merged", "56 minutes", "5 hours"],
    ]);
    // A stage's list is its ten slowest plans, slowest first.
    expect(data.stages[2]?.plans).toHaveLength(10);
    expect(data.stages[2]?.plans[0]?.word).toBe("5 hours");
  });

  it("say what share of the period's plans never merged, by why, and list them", () => {
    const data = metricsOf(december(), NOW_ACCOUNTS, 7, NOW, null);
    expect(tile(data, "never")).toMatchObject({
      figure: "34%",
      sub: "42 replaced by a re-plan · 12 ended without a pull request · 11 refused · 3 still going",
      href: "/shipping?days=7&never=all",
    });
    expect(data.never.map((reason) => [reason.key, reason.plans.length])).toEqual([
      ["replaced", 42],
      ["ended_without_pull", 12],
      ["refused", 11],
      ["going", 3],
    ]);
    expect(data.never[0]?.plans[0]?.href).toMatch(/^\/issues\/\d+$/);
  });

  it("give each account its builds, merges, landed share and builds that never ran, and its state now", () => {
    const data = metricsOf(december(), NOW_ACCOUNTS, 7, NOW, null);
    expect(data.rows.map((row) => [row.name, row.builds, row.merged, row.landed, row.neverRan, row.symbol])).toEqual([
      [ADMIN, 96, 77, "80%", 7, "wt"],
      [BURNER, 40, 29, "73%", 6, "ok"],
      [SHAWN_LABEL, 46, 25, "54%", 5, "ok"],
    ]);
    // Full, and until when: the page says the time in the reader's own zone.
    expect([data.rows[0]?.word, data.rows[0]?.until]).toEqual(["Full", "2026-12-11T23:00:00.000Z"]);
    expect(data.history).toBe("Last 14 days");
    expect(data.rows[0]?.meter.windows.map((window) => window.name)).toEqual(["5-hour", "Week"]);
    // Room now: two of three, naming the one that is out and until when, for the page to say in the reader's time.
    expect(tile(data, "room")).toMatchObject({ figure: "2 of 3", change: null, outs: [{ name: ADMIN, until: "2026-12-11T23:00:00.000Z", word: "Out of usage" }] });
  });

  it("narrow everything to one account", () => {
    const data = metricsOf(december(), NOW_ACCOUNTS, 7, NOW, BURNER);
    expect(data.account).toBe(BURNER);
    expect(tile(data, "merged")?.figure).toBe("29");
    expect(data.chart.series).toEqual([BURNER]);
    expect(data.chart.bands).toEqual([]);
    expect(data.rows.map((row) => row.name)).toEqual([BURNER]);
    expect(tile(data, "room")).toMatchObject({ figure: "Has room", sub: "Takes new starts" });
    // An account nobody has is All.
    expect(metricsOf(december(), NOW_ACCOUNTS, 7, NOW, "Nobody").account).toBeNull();
  });

  it("compare with the period before only once it holds data", () => {
    const facts = december();
    expect(metricsOf({ ...facts, earliest: new Date("2026-11-20T12:00:00Z") }, NOW_ACCOUNTS, 7, NOW, null).tiles.map((one) => one.change)).toEqual([
      { word: "Up from 0", dir: "up", good: true },
      null,
      null,
      null,
    ]);
    // The console's first plan came after the period before began: nothing to compare with.
    expect(metricsOf({ ...facts, earliest: new Date("2026-12-05T12:00:00Z") }, NOW_ACCOUNTS, 7, NOW, null).tiles.every((one) => one.change === null)).toBe(true);
    expect(changeOf(131, 100, false, String)).toEqual({ word: "Up 31% from 100", dir: "up", good: true });
    expect(changeOf(2, 3, true, (value) => `${value} hours`)).toEqual({ word: "Down 33% from 3 hours", dir: "down", good: true });
    expect(changeOf(34, 30, true, (value) => `${value}%`, true)).toEqual({ word: "Up 4 points from 30%", dir: "up", good: false });
    expect(changeOf(21, 20, true, (value) => `${value}%`, true)?.word).toBe("Up 1 point from 20%");
    expect(changeOf(5, 5, true, String)).toEqual({ word: "Same as the period before", dir: "same", good: null });
  });

  it("say a slower plan and more plans never merged as bad news, against a period before that holds both", () => {
    const facts = december();
    const before = (journey: PostedJourney, shift: number) => ({ ...journey, postedAt: new Date(journey.postedAt.getTime() - shift), mergedAt: journey.mergedAt ? new Date(journey.mergedAt.getTime() - shift) : null });
    const week = 7 * 24 * HOUR;
    // The week before: the same merges, each an hour quicker, and half as many plans that never merged.
    const quicker = facts.merged.map((journey) => before({ ...journey, mergedAt: new Date((journey.mergedAt as Date).getTime() - HOUR) }, week));
    const fewer = facts.posted.filter((journey) => !journey.mergedAt).slice(0, 34).map((journey) => before(journey, week));
    const data = metricsOf({ ...facts, earliest: new Date("2026-11-01T12:00:00Z"), merged: [...quicker, ...facts.merged], posted: [...quicker, ...fewer, ...facts.posted] }, NOW_ACCOUNTS, 7, NOW, null);
    expect(tile(data, "merged")?.change).toEqual({ word: "Same as the period before", dir: "same", good: null });
    expect(tile(data, "lead")?.change).toMatchObject({ dir: "up", good: false });
    expect(tile(data, "never")?.change).toMatchObject({ word: "Up 13 points from 21%", dir: "up", good: false });
  });

  it("credit a merge to the last build that began, not one given back after it", () => {
    const posted = new Date("2026-12-09T15:00:00Z");
    const plan = journey({ posted, yes: MINUTE, build: MINUTE, review: MINUTE, builds: [ACCOUNTS[ADMIN]], merged: true });
    plan.builds.push({ start: ++ids, account: BURNER, login: PAUL.login, at: posted.toISOString(), outcome: "given_back", reason: "never_picked_up" });
    const facts: MetricsFacts = { posted: [plan], merged: [plan], titles: new Map(), earliest: null, builds: [], readings: [], limits: [] };
    const data = metricsOf(facts, NOW_ACCOUNTS, 7, NOW, null);
    expect(data.chart.series).toEqual([ADMIN]);
    expect(data.rows.find((row) => row.name === BURNER)?.merged).toBe(0);
  });

  it("count only the period's builds in an account's row", () => {
    const facts = december();
    const earlier = { login: PAUL.login, label: BURNER, at: new Date("2026-11-30T12:00:00Z"), began: true, neverRan: true };
    const data = metricsOf({ ...facts, builds: [...facts.builds, earlier, earlier] }, NOW_ACCOUNTS, 7, NOW, null);
    expect(data.rows.find((row) => row.name === BURNER)).toMatchObject({ builds: 40, neverRan: 6 });
  });

  it("say why a plan ended without a pull request, and leave out a stage with no plans in it", () => {
    const posted = new Date("2026-12-09T15:00:00Z");
    const refused = journey({ posted, end: "ended_without_pull", stage: "building" });
    refused.builds.push({ start: ++ids, account: ADMIN, login: PAUL.login, at: posted.toISOString(), outcome: "failed", reason: "http_429" });
    const closed = journey({ posted, end: "ended_without_pull", stage: "pull_open", yes: MINUTE, build: MINUTE });
    // Merged with no console yes: no time waiting for one, and no console build.
    const outside = journey({ posted, yes: MINUTE, build: MINUTE, review: MINUTE, merged: true });
    const unasked = { ...outside, approvedAt: null };
    const facts: MetricsFacts = { posted: [refused, closed, unasked], merged: [unasked], titles: new Map(), earliest: null, builds: [], readings: [], limits: [] };
    const data = metricsOf(facts, NOW_ACCOUNTS, 7, NOW, null);
    expect(data.never[0]?.plans.map((plan) => plan.word)).toEqual(["Ended without a pull request: its pull request closed, not merged", expect.stringMatching(/^Ended without a pull request: .+/)]);
    expect(data.never[0]?.plans[1]?.word).not.toContain("session finished");
    expect(data.stages.map((stage) => stage.key)).toEqual(["review"]);
    // A merge with no console build is a series, never the account a heading names.
    expect(data.chart.series).toEqual(["No console build"]);
    expect(data.chart.heading).toBe("1 merged in 7 days, none from a console build");
  });

  it("keep two people's connections of the same name apart (#7377)", () => {
    const octo = { login: "octo", label: "Account A" };
    const other = { login: "other", label: "Account A" };
    const posted = [
      journey({ posted: new Date("2026-12-09T15:00:00Z"), by: octo, yes: MINUTE, build: MINUTE, review: MINUTE, builds: [octo], merged: true }),
      journey({ posted: new Date("2026-12-09T15:00:00Z"), by: other, yes: MINUTE, build: MINUTE, review: MINUTE, builds: [other], merged: true }),
      journey({ posted: new Date("2026-12-09T16:00:00Z"), by: other, yes: MINUTE, build: MINUTE, review: MINUTE, builds: [other], merged: true }),
    ];
    const facts: MetricsFacts = { posted, merged: posted, titles: new Map(), earliest: null, builds: [], readings: [], limits: [] };
    const all = metricsOf(facts, { accounts: [], meters: new Map() }, 7, NOW, null);
    expect(all.accounts).toEqual(["Account A (octo)", "Account A (other)"]);
    expect(all.chart.series).toEqual(["Account A (octo)", "Account A (other)"]);
    expect(metricsOf(facts, { accounts: [], meters: new Map() }, 7, NOW, "Account A (other)").tiles[0]?.figure).toBe("2");
    // A pick written with its login holds in a period where the name is no longer shared.
    const alone: MetricsFacts = { ...facts, posted: posted.slice(1), merged: posted.slice(1) };
    const kept = metricsOf(alone, { accounts: [], meters: new Map() }, 7, NOW, "Account A (other)");
    expect([kept.accounts, kept.account, kept.tiles[0]?.figure]).toEqual([["Account A"], "Account A", "2"]);
  });

  it("say so when nothing merged", () => {
    const empty: MetricsFacts = { posted: [], merged: [], titles: new Map(), earliest: null, builds: [], readings: [], limits: [] };
    const data = metricsOf(empty, { accounts: [], meters: new Map() }, 14, NOW, null);
    expect(data.chart.heading).toBe("No pull requests merged in these 14 days");
    expect(data.tiles.map((one) => one.figure)).toEqual(["0", "None merged", "No plans", "0 of 0"]);
    expect(data.rows).toEqual([]);
  });
});

describe("the parts of the rule", () => {
  it("say a span in words, never abbreviated", () => {
    expect([0, MINUTE, 11 * MINUTE, 2.2 * HOUR, HOUR, 50 * HOUR].map(spanWords)).toEqual(["0 minutes", "1 minute", "11 minutes", "2.2 hours", "1 hour", "2.1 days"]);
  });

  it("take the median and the slowest tenth", () => {
    expect(quantile([], 0.5)).toBeNull();
    expect(quantile([5, 1, 3], 0.5)).toBe(3);
    expect(quantile([...Array(10).keys()], 0.9)).toBe(8);
  });

  it("join a meter's readings at 100% to the next below, with the limit mark", () => {
    const facts: MetricsFacts = {
      ...december(),
      readings: [
        { githubId: 2, label: "S", at: new Date("2026-12-09T10:00:00Z"), session: 50, weekly: 90 },
        { githubId: 2, label: "S", at: new Date("2026-12-09T11:00:00Z"), session: 100, weekly: 90 },
        { githubId: 2, label: "S", at: new Date("2026-12-09T12:00:00Z"), session: 100, weekly: 91 },
        { githubId: 2, label: "S", at: new Date("2026-12-09T14:00:00Z"), session: 3, weekly: 91 },
        { githubId: 2, label: "S", at: new Date("2026-12-10T20:00:00Z"), session: 40, weekly: 100 },
      ],
      limits: [{ githubId: 2, label: "S", hitAt: new Date("2026-12-09T13:00:00Z"), until: new Date("2026-12-09T15:00:00Z") }],
    };
    expect(outSpans(facts, 2, "S", NOW).map((span) => [span.from.toISOString(), span.to.toISOString()])).toEqual([
      ["2026-12-09T11:00:00.000Z", "2026-12-09T15:00:00.000Z"],
      ["2026-12-10T20:00:00.000Z", NOW.toISOString()],
    ]);
  });

  it("place a moment along the chart's days", () => {
    const bounds = dayStartsFor(NOW, 7);
    expect(dayPosition(bounds, bounds[0]!)).toBe(0);
    expect(dayPosition(bounds, new Date(bounds[3]!.getTime() + 12 * HOUR))).toBeCloseTo(3.5);
    expect(dayPosition(bounds, new Date(0))).toBe(0);
  });
});

describe("the page's address", () => {
  it("takes 7, 14 or 30 days, and 14 for anything else", () => {
    expect(["7", "14", "30", "15", null, "7; drop"].map(periodOf)).toEqual([7, 14, 30, 14, 14, 14]);
  });

  it("leaves out what is the default, and reads only the period and the account", () => {
    expect(metricsHref({})).toBe("/shipping");
    expect(metricsHref({ days: 7, account: "Account A", chart: "share", never: "all", stage: "yes" })).toBe("/shipping?days=7&account=Account+A&chart=share&never=all&stage=yes");
    const read = metricsRead(new URLSearchParams("days=30&account=Account+A&never=all&chart=share"));
    expect([read.key, read.url]).toEqual([["shipping", "30", "Account A"], "/shipping.json?days=30&account=Account+A"]);
    expect(metricsRead(new URLSearchParams("days=9")).url).toBe("/shipping.json?days=14");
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

const hoursAgo = (hours: number) => new Date(NOW.getTime() - hours * HOUR);

async function planRow(db: Db, issue: number, posted: Date, label = "Account A", login = "octo"): Promise<number> {
  const { rows } = await db.query<{ id: number }>(
    "insert into console.agent_plans (issue, body, by_github_id, by_login, by_label, posted_at, state) values ($1, 'The plan.', 1, $2, $3, $4, 'waiting') returning id",
    [issue, login, label, posted],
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

async function itemRow(db: Db, number: number, created: Date, pull?: { body: string; mergedAt?: Date }): Promise<void> {
  const closes = pull ? [...pull.body.matchAll(/\bfixes\s+#(\d+)/gi)].map((match) => Number(match[1])) : [];
  await db.query(
    "insert into console.github_items (number, is_pull, title, state, body, closes, created_at, updated_at, merged_at) values ($1, $2, $3, $4, $5, $6::jsonb, $7, $7, $8)",
    [number, Boolean(pull), `Item ${number}`, pull?.mergedAt ? "closed" : "open", pull?.body ?? null, JSON.stringify(closes), created, pull?.mergedAt ?? null],
  );
}

/**
 * Plans on issues 1 to 3 in the last 7 days, the one on issue 2 built by Account B and merged; a plan posted 40 days
 * ago on issue 4 whose pull request merged yesterday; and one long before on issue 3.
 */
async function seeded(): Promise<Db> {
  const db = await database();
  for (const issue of [1, 2, 3, 4]) await itemRow(db, issue, hoursAgo(2000));
  await planRow(db, 1, hoursAgo(30));
  const built = await planRow(db, 2, hoursAgo(28));
  await buildRow(db, 2, hoursAgo(27), "Account B", built);
  await itemRow(db, 40, hoursAgo(20), { body: "Fixes #2", mergedAt: hoursAgo(10) });
  await planRow(db, 3, hoursAgo(26), "Account B");
  const old = await planRow(db, 4, hoursAgo(40 * 24));
  await buildRow(db, 4, hoursAgo(40 * 24 - 1), "Account A", old);
  await itemRow(db, 41, hoursAgo(30), { body: "Fixes #4", mergedAt: hoursAgo(24) });
  await planRow(db, 3, new Date("2026-10-01T15:00:00Z"));
  await refreshJourneys(db, { now: NOW });
  return db;
}

describe("the Shipping read", () => {
  it("reads plans by their post time and merges by their merge time, two periods back", async () => {
    const read = await readMetrics(await seeded(), 7, NOW);
    expect(read.posted.map((one) => [one.issue, one.postedBy, one.postedLogin])).toEqual([
      [1, "Account A", "octo"],
      [2, "Account A", "octo"],
      [3, "Account B", "octo"],
    ]);
    // The plan posted 40 days ago merged yesterday: it counts as a merge, not as a plan of the period.
    expect(read.merged.map((one) => one.issue)).toEqual([4, 2]);
    expect(read.titles.get(4)).toBe("Item 4");
    expect(read.earliest?.toISOString()).toBe("2026-10-01T15:00:00.000Z");
    expect(read.builds.map((one) => [one.label, one.began, one.neverRan])).toEqual([["Account B", true, false]]);
  });

  it("reads a build given back unpicked as one that never ran, and one older than two periods not at all", async () => {
    const db = await seeded();
    await db.query(
      "insert into console.agent_starts (account_github_id, account_login, account_label, kind, issue, by_github_id, by_login, outcome, reason, given_back_at, created_at) values (1, 'octo', 'Account A', 'build', 1, 1, 'octo', 'started', 'never_picked_up', $1, $1)",
      [hoursAgo(5)],
    );
    await buildRow(db, 1, hoursAgo(20 * 24), "Account A");
    const read = await readMetrics(db, 7, NOW);
    expect(read.builds.map((one) => [one.label, one.began, one.neverRan]).sort()).toEqual([
      ["Account A", false, true],
      ["Account B", true, false],
    ]);
  });
});

describe("the Shipping page's address", () => {
  it("answers the shell page, and its read, filtered, with nothing to someone signed out", async () => {
    running = await start({ db: await seeded(), now: () => NOW });
    const browser = running.browser();
    await browser.signIn(OWNER);
    const page = await browser.get("/shipping?days=7&account=Account+B");
    expect(page.status).toBe(200);
    expect(await page.text()).toContain(`<script type="module" src="${WEB.script.path}">`);

    const all = (await (await browser.get("/shipping.json?days=7")).json()) as MetricsData;
    expect(all.days).toBe(7);
    expect(all.periods.map((period) => period.words)).toEqual(["7 days", "14 days", "30 days"]);
    expect([all.account, all.accounts]).toEqual([null, ["Account A", "Account B"]]);
    expect(all.tiles.map((one) => one.figure).slice(0, 1)).toEqual(["2"]);

    const one = (await (await browser.get("/shipping.json?days=7&account=Account+B")).json()) as MetricsData;
    expect([one.account, one.tiles[0]?.figure]).toEqual(["Account B", "1"]);
    // A period or an account the page does not offer is the default.
    const odd = (await (await browser.get("/shipping.json?days=9&account=Nobody")).json()) as MetricsData;
    expect([odd.days, odd.account]).toEqual([14, null]);

    const stranger = await fetch(`${running.origin}/shipping.json`, { redirect: "manual" });
    expect(stranger.status).toBe(401);
  });
});

describe("the Shipping read kept by the server", () => {
  it("is kept a while, and read again once a journey is written", async () => {
    const db = await seeded();
    const live = createLive();
    running = await start({ db, now: () => NOW, live, keptMs: 60_000 });
    const browser = running.browser();
    await browser.signIn(OWNER);
    const never = async () => ((await (await browser.get("/shipping.json?days=7")).json()) as MetricsData).never.reduce((sum, reason) => sum + reason.plans.length, 0);
    expect(await never()).toBe(2);
    await planRow(db, 1, hoursAgo(2));
    await refreshJourneys(db, { now: NOW });
    // Kept: the page asked again for some other change.
    expect(await never()).toBe(2);
    announce(live, ["journeys"]);
    expect(await never()).toBe(3);
  });
});
