import { afterEach, describe, expect, it } from "vitest";

import type { Db } from "../db.js";
import { speedReads, storeRead, storeSummary, storeWindow } from "../speed.js";
import { testDatabase } from "../testing/harness.js";
import { createTimings } from "../timing.js";
import { parseReport, storeReport } from "../api-speed.js";
import { appSpeed, BAD_MS, consoleSpeed, recordedView, GOAL_MS, LINE_FLOOR, lineOf, MEMBERS_FLOOR, time, weightedMedian, windowLabels } from "./speed-data.js";
import { speedHref } from "../../web/routes.js";

const NOW = new Date("2026-12-08T17:00:00Z");
const open: Db[] = [];
afterEach(async () => {
  await Promise.all(open.splice(0).map((db) => db.close()));
});
async function database() {
  const db = await testDatabase();
  open.push(db);
  return db;
}

const load = (path: string, ms: number, at: number, queries = 4) => ({ path, ms, queries, at });

describe("Speed for the console's own pages", () => {
  it("draws one bar per page against a 300 ms goal, past a second in the bad colour, with its worst, reads and loads on hover", () => {
    const timings = createTimings({ loop: () => ({ p99Ms: 2.5, maxMs: 40 }) });
    const at = NOW.getTime();
    timings.record(load("/issues/:n", 1_400, at, 12));
    timings.record(load("/issues/:n", 1_200, at, 12));
    timings.record(load("/health.json", 80, at + 300_000, 1));
    timings.roundTrip(3);
    const data = consoleSpeed(timings.read());
    expect([data.goalMs, data.goal, GOAL_MS, BAD_MS]).toEqual([300, "Goal 300 ms", 300, 1_000]);
    expect(data.routes.bars).toEqual([
      { key: "/issues/:n", label: "/issues/:n", ms: 1_300, said: "1,300 ms", bad: true, tip: "worst 1,400 ms · 12 reads a load · 2 loads", slowMs: null },
      { key: "/health.json", label: "/health.json", ms: 80, said: "80 ms", bad: false, tip: "worst 80 ms · 1 read a load · 1 load", slowMs: null },
    ]);
    expect([data.routes.title, data.routes.legend, data.members]).toEqual(["Median time, slowest first", null, null]);
    expect(data.stats).toEqual([
      { label: "Database round trip", value: "3 ms" },
      { label: "Event loop delay", value: "2.5 ms at worst for 99%" },
    ]);
    // One point a five-minute window, written in the owner's time.
    expect(data.line).toEqual({ title: "Median page time over the console's last 500 loads", points: [{ label: "12:00 PM", ms: 1_300 }, { label: "12:05 PM", ms: 80 }], note: null });
    // The console's pages have no environment; every source is offered, this one marked.
    expect(data.envs).toBeNull();
    // Web is first and the default (#7464), so its address is the tab's own.
    expect(data.sources).toEqual([
      { label: "Web", href: "/health/speed", on: false },
      { label: "API", href: "/health/speed?source=api", on: false },
      { label: "Console pages", href: "/health/speed?source=console", on: true },
    ]);
    expect(data.empty).toBeNull();
  });

  it("writes each window's day beside its time once the line runs over more than one day", () => {
    expect(windowLabels([new Date("2026-12-08T14:05:00Z"), new Date("2026-12-08T14:10:00Z")])).toEqual(["9:05 AM", "9:10 AM"]);
    expect(windowLabels([new Date("2026-12-07T14:05:00Z"), new Date("2026-12-08T14:05:00Z")])).toEqual(["Dec 7, 9:05 AM", "Dec 8, 9:05 AM"]);
  });

  it("says why there are no bars before a page is timed", () => {
    const data = consoleSpeed(createTimings({ loop: () => null }).read());
    expect([data.routes.bars, data.stats, data.line.points, data.empty]).toEqual([[], [], [], "No pages timed since the console last started."]);
  });
});

describe("Speed for the app's API and web", () => {
  it("draws the 24-hour routes slowest first with their slowest 5% behind, and the line as the calls-weighted median of the windows", async () => {
    const db = await database();
    await storeSummary(db, "api", "staging", "24h", [
      { route: "GET /chapters", calls: 40, p50Ms: 120, p95Ms: 400, failed: 0 },
      { route: "POST /messages", calls: 10, p50Ms: 1_500, p95Ms: 3_000, failed: 1 },
      { route: "GET /health", calls: 5, p50Ms: null, p95Ms: null, failed: 0 },
    ], NOW);
    await storeSummary(db, "api", "production", "24h", [{ route: "GET /only-production", calls: 1, p50Ms: 50, p95Ms: 60, failed: 0 }], NOW);
    await storeSummary(db, "api", "staging", "1h", [{ route: "GET /another-range", calls: 1, p50Ms: 9_000, p95Ms: 9_000, failed: 0 }], NOW);
    const window = new Date("2026-12-08T16:00:00Z");
    // (100 × 30 + 200 × 10) / 40 = 125, from 40 calls: over the floor.
    await storeWindow(db, "api", "staging", window, [
      { route: "GET /chapters", calls: 30, p50Ms: 100, p95Ms: 300, failed: 0 },
      { route: "POST /messages", calls: 10, p50Ms: 200, p95Ms: 300, failed: 0 },
      { route: "GET /health", calls: 7, p50Ms: null, p95Ms: null, failed: 0 },
    ]);
    // Older than a day: not on the line.
    await storeWindow(db, "api", "staging", new Date("2026-12-07T10:00:00Z"), [{ route: "GET /chapters", calls: 1, p50Ms: 9_999, p95Ms: 9_999, failed: 0 }]);

    // A second window an hour later, so the line has two points: 12 calls at 300 ms.
    await storeWindow(db, "api", "staging", new Date("2026-12-08T16:05:00Z"), [{ route: "GET /chapters", calls: 12, p50Ms: 300, p95Ms: 400, failed: 0 }]);
    // Under the floor: left out of the line, not drawn as zero.
    await storeWindow(db, "api", "staging", new Date("2026-12-08T16:10:00Z"), [{ route: "GET /chapters", calls: 2, p50Ms: 5_000, p95Ms: 5_000, failed: 0 }]);

    const data = await appSpeed(db, "api", "staging", [], NOW);
    expect(data.routes).toEqual({
      title: "Server time by route, last 24 hours",
      note: "Server time: how long the API took to answer a request. A member's screen still has to draw after it.",
      legend: ["Median", "Slowest 5%"],
      bars: [
        { key: "POST /messages", label: "POST /messages", ms: 1_500, said: "1.5 s · 3.0 s", bad: true, tip: "10 calls in 24 hours", slowMs: 3_000 },
        { key: "GET /chapters", label: "GET /chapters", ms: 120, said: "120 ms · 400 ms", bad: false, tip: "40 calls in 24 hours", slowMs: 400 },
      ],
    });
    // Two windows of 10+ calls in a day is far from half its five-minute windows, so they are gathered into 3-hour spans,
    // the point the windows' median at half the 54 calls: 125 ms, which the two 5-second calls do not move.
    expect(data.line).toEqual({
      title: "API server time median, every 3 hours, 3-hour spans with 10+ calls, Staging, last 24 hours",
      points: [{ label: "10:00 AM", ms: 125 }],
      note: "No line: fewer than two 3-hour spans in the last 24 hours had 10 calls or more.",
    });
    expect(data.envs).toEqual([
      { label: "Staging", href: "/health/speed?source=api", on: true },
      { label: "Production", href: "/health/speed?source=api&env=production", on: false },
    ]);
    expect(data.sources.map((source) => [source.label, source.href, source.on])).toEqual([
      ["Web", "/health/speed", false],
      ["API", "/health/speed?source=api", true],
      ["Console pages", "/health/speed?source=console", false],
    ]);
    // The environment switch reads the other environment's rows only.
    expect((await appSpeed(db, "api", "production", [], NOW)).routes.bars.map((bar) => bar.label)).toEqual(["GET /only-production"]);
  });

  it("titles the web's bars by first byte and says each route's share of cold starts where Vercel gave one", async () => {
    const db = await database();
    await storeSummary(db, "web", "staging", "24h", [
      { route: "/", calls: 40, p50Ms: 815, p95Ms: 1_900, failed: 0, cold: 10 },
      { route: "/chat", calls: 12, p50Ms: 378, p95Ms: 900, failed: 0, cold: null },
    ], NOW);
    const data = await appSpeed(db, "web", "staging", [], NOW);
    expect(data.routes.title).toBe("Server first byte by route, last 24 hours");
    expect(data.routes.bars.map((bar) => bar.tip)).toEqual(["40 calls in 24 hours · 25% cold starts", "12 calls in 24 hours"]);
  });

  it("says why a source has nothing, in the Speed data line's words", async () => {
    const db = await database();
    const why = async () => (await appSpeed(db, "web", "staging", await speedReads(db), NOW)).empty;
    expect(await why()).toBe("Not read yet.");
    await storeRead(db, "web", "staging", NOW, "VERCEL_READ_TOKEN not stored");
    expect(await why()).toBe("Not reading: VERCEL_READ_TOKEN not stored.");
    await storeRead(db, "web", "staging", NOW, "Vercel answered HTTP 403");
    expect(await why()).toBe("Failing: Vercel answered HTTP 403");
    await storeRead(db, "web", "staging", NOW, null);
    expect(await why()).toBe("No requests in the last 24 hours.");
  });

  it("offers the connect press only while the source's key is not stored, and only when one is given (the owner's)", async () => {
    const db = await database();
    const press = { label: "Connect Vercel", href: "/health/connect?provider=vercel&step=1", outside: false };
    const action = async (connect?: () => (typeof press)[]) => (await appSpeed(db, "web", "staging", await speedReads(db), NOW, connect)).emptyAction;
    expect(await action(() => [press])).toBeNull();
    await storeRead(db, "web", "staging", NOW, "VERCEL_READ_TOKEN not stored");
    expect(await action(() => [press])).toEqual(press);
    expect(await action()).toBeNull();
    await storeRead(db, "web", "staging", NOW, "Vercel answered HTTP 403");
    expect(await action(() => [press])).toBeNull();
    // Secret Manager not giving the fallback is a missing key too: connecting one on Health mends it.
    await storeRead(db, "web", "staging", NOW, "Can't read VERCEL_READ_TOKEN: Secret Manager answered HTTP 403 for VERCEL_READ_TOKEN in frapp-console.");
    expect(await action(() => [press])).toEqual(press);
  });

  it("says a source with figures from before its key went missing is not reading, over those figures, with the press", async () => {
    const db = await database();
    const press = { label: "Connect Vercel", href: "/health/connect?provider=vercel&step=1", outside: false };
    await storeSummary(db, "web", "staging", "24h", [{ route: "/events", calls: 4, p50Ms: 120, p95Ms: 300, failed: 0 }], NOW);
    await storeRead(db, "web", "staging", NOW, "VERCEL_READ_TOKEN not stored");
    const data = await appSpeed(db, "web", "staging", await speedReads(db), NOW, () => [press]);
    expect(data.routes.bars.map((bar) => bar.label)).toEqual(["/events"]);
    expect(data.empty).toBe("Not reading: VERCEL_READ_TOKEN not stored. These are the last figures read.");
    expect(data.emptyAction).toEqual(press);
    // Reading again: the figures alone.
    await storeRead(db, "web", "staging", NOW, null);
    const reading = await appSpeed(db, "web", "staging", await speedReads(db), NOW, () => [press]);
    expect([reading.empty, reading.emptyAction]).toEqual([null, null]);
  });
});

describe("Speed's line, which no longer swings on a single call", () => {
  const at = (iso: string) => new Date(iso);
  const day = (perWindow: number, ms = 100) =>
    Array.from({ length: 288 }, (_, index) => ({ at: new Date(NOW.getTime() - 86_400_000 + index * 300_000), calls: perWindow, ms: index === 10 ? 838 : ms }));

  it("keeps five-minute points when most windows have 10 calls or more (production)", () => {
    const line = lineOf(day(LINE_FLOOR), NOW);
    expect(line.bucket.minutes).toBe(5);
    expect(line.points).toHaveLength(288);
  });

  it("gathers one call a window into hours, and one cold start does not move its hour's point (staging)", () => {
    const line = lineOf(day(1), NOW);
    expect(line.bucket.minutes).toBe(60);
    expect(line.points).toHaveLength(24);
    // The hour holding the 838 ms cold start is drawn at its median, 100 ms, as every other hour is.
    expect(new Set(line.points.map((point) => point.ms))).toEqual(new Set([100]));
  });

  it("draws the middle call, not the mean: 11 calls at 100 ms and one at 5 s is 100 ms, not 508", () => {
    expect(weightedMedian([...Array.from({ length: 11 }, () => ({ calls: 1, ms: 100 })), { calls: 1, ms: 5_000 }])).toBe(100);
    // Weighted by calls: the busy window decides.
    expect(weightedMedian([{ calls: 30, ms: 120 }, { calls: 2, ms: 900 }, { calls: 5, ms: 80 }])).toBe(120);
  });

  it("keeps five-minute points when exactly half the day's windows reach the floor, and gathers them when fewer do", () => {
    const half = (reached: number) => day(1).map((one, index) => ({ ...one, calls: index < reached ? LINE_FLOOR : 1 }));
    expect(lineOf(half(144), NOW).bucket.minutes).toBe(5);
    expect(lineOf(half(143), NOW).bucket.minutes).toBe(15);
  });

  it("takes 3-hour spans and draws only those over the floor when even hours are too thin", () => {
    const line = lineOf([{ at: at("2026-12-08T10:00:00Z"), calls: 6, ms: 100 }, { at: at("2026-12-08T10:05:00Z"), calls: 6, ms: 300 }, { at: at("2026-12-08T13:00:00Z"), calls: 3, ms: 900 }], NOW);
    expect(line.bucket.minutes).toBe(180);
    expect(line.points).toEqual([{ at: at("2026-12-08T09:00:00Z"), ms: 100 }]);
  });

  it("leaves out windows older than a day", () => {
    expect(lineOf([{ at: at("2026-12-07T10:00:00Z"), calls: 50, ms: 9_999 }], NOW).points).toEqual([]);
  });
});

describe("What members wait for", () => {
  const members = async (db: Db, env: "staging" | "production" = "staging") => (await appSpeed(db, "web", env, await speedReads(db), NOW)).members;

  it("leads with page load and screen change on the web and the phone, median with the slowest 5% behind, a thin day shown over 7 days", async () => {
    const db = await database();
    await storeSummary(db, "members-web", "staging", "24h", [
      { route: "pageload", calls: 40, p50Ms: 3_800, p95Ms: 7_400, failed: 0 },
      { route: "navigation", calls: MEMBERS_FLOOR - 1, p50Ms: 900, p95Ms: 2_000, failed: 0 },
    ], NOW);
    await storeSummary(db, "members-web", "staging", "7d", [{ route: "navigation", calls: 130, p50Ms: 1_300, p95Ms: 3_900, failed: 0 }], NOW);
    await storeSummary(db, "members-mobile", "staging", "7d", [{ route: "ui.load", calls: 60, p50Ms: 1_300, p95Ms: 4_600, failed: 0 }], NOW);
    await storeSummary(db, "members-mobile", "production", "24h", [{ route: "navigation", calls: 500, p50Ms: 400, p95Ms: 1_200, failed: 0 }], NOW);
    const data = await members(db);
    expect(data?.title).toBe("What members wait for in Staging, last 24 hours");
    expect(data?.legend).toEqual(["Median", "Slowest 5%"]);
    expect(data?.note).toMatch(/^Page load: from opening the web app until the page is drawn\./);
    expect(data?.bars.map((bar) => [bar.label, bar.said, bar.slowMs, bar.bad, bar.tip])).toEqual([
      ["Web page load", "3.8 s · 7.4 s", 7_400, true, "40 timed in 24 hours"],
      ["Web screen change (7 days)", "1.3 s · 3.9 s", 3_900, true, "130 timed in 7 days"],
      ["Phone app open (7 days)", "1.3 s · 4.6 s", 4_600, true, "60 timed in 7 days"],
    ]);
    expect(data?.empty).toBeNull();
    // The other environment's rows only.
    expect((await members(db, "production"))?.bars.map((bar) => [bar.label, bar.said, bar.bad])).toEqual([["Phone screen change", "400 ms · 1.2 s", false]]);
  });

  it("says why there is nothing, in the members' read's words", async () => {
    const db = await database();
    expect((await members(db))?.empty).toBe("Not read yet.");
    await storeRead(db, "members", "staging", NOW, "Sentry answered HTTP 403");
    expect((await members(db))?.empty).toBe("Failing: Sentry answered HTTP 403");
    await storeRead(db, "members", "staging", NOW, null);
    expect((await members(db))?.empty).toBe("Nothing timed in members' browsers or phones in the last 7 days.");
    // Over figures already read, a failing read says they are the last ones read, not today's.
    await storeSummary(db, "members-web", "staging", "24h", [{ route: "pageload", calls: 40, p50Ms: 3_800, p95Ms: 7_400, failed: 0 }], NOW);
    expect((await members(db))?.empty).toBeNull();
    await storeRead(db, "members", "staging", NOW, "Sentry answered HTTP 403");
    const failing = await members(db);
    expect([failing?.bars.length, failing?.empty]).toEqual([1, "Failing: Sentry answered HTTP 403. These are the last figures read."]);
  });

  it("keeps a kind's 24 hours from exactly 20 timed, and takes its 7 days below that", async () => {
    const db = await database();
    await storeSummary(db, "members-web", "staging", "24h", [
      { route: "pageload", calls: MEMBERS_FLOOR, p50Ms: 3_000, p95Ms: 6_000, failed: 0 },
      { route: "navigation", calls: MEMBERS_FLOOR - 1, p50Ms: 900, p95Ms: 2_000, failed: 0 },
    ], NOW);
    await storeSummary(db, "members-web", "staging", "7d", [
      { route: "pageload", calls: 200, p50Ms: 9_000, p95Ms: 9_000, failed: 0 },
      { route: "navigation", calls: 200, p50Ms: 1_000, p95Ms: 3_000, failed: 0 },
    ], NOW);
    expect((await members(db))?.bars.map((bar) => [bar.label, bar.ms])).toEqual([
      ["Web page load", 3_000],
      ["Web screen change (7 days)", 1_000],
    ]);
  });

  it("says a wait in seconds from a second up", () => {
    expect([time(80), time(999), time(1_000), time(3_849), time(12_340)]).toEqual(["80 ms", "999 ms", "1.0 s", "3.8 s", "12.3 s"]);
  });
});

describe("Speed › API's own record (#7512)", () => {
  const minute = (at: string, routes: unknown[], callers: unknown[] = [], cold = false) => ({ at, cold, routes, callers });
  const routeMinute = (route: string, calls: [number, number, number, number], counts: number[], ms: { wait: number; checks: number; db: number; code: number }, dbCalls: number) => ({
    route,
    calls,
    counts,
    totalMs: ms.checks + ms.db + ms.code,
    waitMs: ms.wait,
    checksMs: ms.checks,
    dbMs: ms.db,
    codeMs: ms.code,
    dbCalls,
    authCalls: 0,
    storageCalls: 0,
    otherCalls: 0,
    heldHits: 9,
    heldMisses: 1,
  });

  it("says the totals, splits each busy route's average request, ranks routes by their share of the API's time, and flags a version polling while hidden", async () => {
    const db = await database();
    await storeReport(
      db,
      parseReport(
        {
          v: 1,
          env: "staging",
          instance: "0a1b2c3d",
          revision: "frapp-api-00042-abc",
          minutes: [
            minute(
              "2026-12-08T16:58:00.000Z",
              [
                // 40 calls of bootstrap, all near 100 ms (bucket 54), 4 s of the API's time in all.
                routeMinute("GET /v1/bootstrap", [40, 0, 0, 0], [54, 40], { wait: 200, checks: 800, db: 2_400, code: 800 }, 240),
                // 2 calls of activity, 1.2 s each (bucket 82), one failed.
                routeMinute("GET /v1/activity", [1, 0, 0, 1], [82, 2], { wait: 0, checks: 200, db: 1_800, code: 400 }, 28),
                routeMinute("GET (unmatched)", [0, 0, 2, 0], [0, 2], { wait: 0, checks: 0, db: 0, code: 1 }, 0),
              ],
              [
                { route: "GET /v1/bootstrap", app: "web", version: "abc1234", calls: 40, hidden: 36 },
                { route: "GET /v1/activity", app: "mobile", version: "0.17.0", calls: 2, hidden: 0 },
                { route: "GET (unmatched)", app: "other", version: "", calls: 2, hidden: 0 },
              ],
              true,
            ),
          ],
        },
        NOW,
      ),
    );
    const data = await appSpeed(db, "api", "staging", [], NOW);
    const view = data.recorded;
    if (!view) throw new Error("no record");
    expect(view.title).toBe("Every request, counted by the API, last 24 hours");
    expect(view.stats).toEqual([
      { label: "Requests", value: "44" },
      { label: "Failed (5xx)", value: "1 · 2%" },
      { label: "Cold starts", value: "1" },
      { label: "Last report", value: "11:58 AM" },
    ]);
    expect(view.empty).toBeNull();
    expect(view.ranges.map((one) => [one.label, one.href, one.on])).toEqual([
      ["Last 24 hours", "/health/speed?source=api", true],
      ["Last 7 days", "/health/speed?source=api&range=7d", false],
    ]);
    // The split: bootstrap's average request is 5 + 20 + 60 + 20 ms, with 6 database calls.
    const bootstrap = view.split.bars[0];
    expect(bootstrap?.parts).toEqual([5, 20, 60, 20]);
    expect(bootstrap?.said).toBe("105 ms · 6.0 DB");
    expect(bootstrap?.tip).toBe("Waiting 5 ms · Checks 20 ms · Database 60 ms · Our code 20 ms · 6.0 database calls · 40 calls");
    // Bootstrap took 4,000 of 6,401 ms: the most, so first; activity is slow at its slowest 5%, so hot.
    expect(view.routes.rows.map((row) => [row.route, row.cells[0], row.cells[1], row.hot])).toEqual([
      ["GET /v1/bootstrap", "40", "62%", false],
      ["GET /v1/activity", "2", "37%", true],
      ["GET (unmatched)", "2", "<1%", false],
    ]);
    expect(view.routes.rows[0]?.cells.slice(3)).toEqual(["6.0", "90%", "90%", "None"]);
    expect(view.routes.rows[0]?.href).toBe('https://frapp-live.sentry.io/explore/traces/?query=transaction%3A%22GET+%2Fv1%2Fbootstrap%22&environment=staging&statsPeriod=24h');
    expect(view.routes.rows[2]?.href).toBeNull();
    expect(view.callers.rows.map((row) => [row.cells, row.flag])).toEqual([
      [["Web", "abc1234", "40", "91%", "90%"], "Polls while hidden"],
      [["Phone", "0.17.0", "2", "5%", "None"], null],
      [["Other", "Unknown", "2", "5%", "None"], null],
    ]);
    // The other sources draw no record, and the 7-day span is read when asked.
    expect((await appSpeed(db, "web", "staging", [], NOW)).recorded).toBeNull();
    const week = await appSpeed(db, "api", "staging", [], NOW, () => [], "7d");
    expect(week.recorded?.title).toBe("Every request, counted by the API, last 7 days");
    // Switching environment keeps the span read.
    expect(week.envs?.map((one) => one.href)).toEqual([speedHref("api", "staging", "7d"), speedHref("api", "production", "7d")]);
  });

  it("says the API has not reported yet, or had nothing to count", async () => {
    const db = await database();
    expect((await appSpeed(db, "api", "production", [], NOW)).recorded?.empty).toBe("The API has not sent its own count yet. It sends one each minute from the first deploy that carries the recorder.");
    expect(recordedView({ routes: [], all: { calls: 0, failed: 0, ms: 0 }, callers: [], starts: 0, lastAt: new Date("2026-12-06T12:00:00Z") }, "staging", "24h", NOW).empty).toBe(
      "No requests in the last 24 hours. The API sends nothing while it has nothing to count.",
    );
  });
});
