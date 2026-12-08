import { afterEach, describe, expect, it } from "vitest";

import type { Db } from "../db.js";
import { speedReads, storeRead, storeSummary, storeWindow } from "../speed.js";
import { testDatabase } from "../testing/harness.js";
import { createTimings } from "../timing.js";
import { appSpeed, BAD_MS, consoleSpeed, GOAL_MS, windowLabels } from "./speed-data.js";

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
    expect(data.bars).toEqual([
      { key: "/issues/:n", label: "/issues/:n", ms: 1_300, said: "1,300 ms", bad: true, tip: "worst 1,400 ms · 12 reads a load · 2 loads" },
      { key: "/health.json", label: "/health.json", ms: 80, said: "80 ms", bad: false, tip: "worst 80 ms · 1 read a load · 1 load" },
    ]);
    expect(data.stats).toEqual([
      { label: "Database round trip", value: "3 ms" },
      { label: "Event loop delay", value: "2.5 ms at worst for 99%" },
    ]);
    // One point a five-minute window, written in the owner's time.
    expect(data.line).toEqual({ title: "Median page time over the console's last 500 loads", points: [{ label: "12:00 PM", ms: 1_300 }, { label: "12:05 PM", ms: 80 }] });
    // The console's pages have no environment; every source is offered, this one marked.
    expect(data.envs).toBeNull();
    expect(data.sources).toEqual([
      { label: "Console pages", href: "/health/speed", on: true },
      { label: "API", href: "/health/speed?source=api", on: false },
      { label: "Web", href: "/health/speed?source=web", on: false },
    ]);
    expect(data.empty).toBeNull();
  });

  it("writes each window's day beside its time once the line runs over more than one day", () => {
    expect(windowLabels([new Date("2026-12-08T14:05:00Z"), new Date("2026-12-08T14:10:00Z")])).toEqual(["9:05 AM", "9:10 AM"]);
    expect(windowLabels([new Date("2026-12-07T14:05:00Z"), new Date("2026-12-08T14:05:00Z")])).toEqual(["Dec 7, 9:05 AM", "Dec 8, 9:05 AM"]);
  });

  it("says why there are no bars before a page is timed", () => {
    const data = consoleSpeed(createTimings({ loop: () => null }).read());
    expect([data.bars, data.stats, data.line.points, data.empty]).toEqual([[], [], [], "No pages timed since the console last started."]);
  });
});

describe("Speed for the app's API and web", () => {
  it("draws the 24-hour routes slowest first, and the line as the calls-weighted median of each window", async () => {
    const db = await database();
    await storeSummary(db, "api", "staging", "24h", [
      { route: "GET /chapters", calls: 40, p50Ms: 120, p95Ms: 400, failed: 0 },
      { route: "POST /messages", calls: 10, p50Ms: 1_500, p95Ms: 3_000, failed: 1 },
      { route: "GET /health", calls: 5, p50Ms: null, p95Ms: null, failed: 0 },
    ], NOW);
    await storeSummary(db, "api", "production", "24h", [{ route: "GET /only-production", calls: 1, p50Ms: 50, p95Ms: 60, failed: 0 }], NOW);
    await storeSummary(db, "api", "staging", "1h", [{ route: "GET /another-range", calls: 1, p50Ms: 9_000, p95Ms: 9_000, failed: 0 }], NOW);
    const window = new Date("2026-12-08T16:00:00Z");
    // (100 × 30 + 200 × 10) / 40 = 125.
    await storeWindow(db, "api", "staging", window, [
      { route: "GET /chapters", calls: 30, p50Ms: 100, p95Ms: 300, failed: 0 },
      { route: "POST /messages", calls: 10, p50Ms: 200, p95Ms: 300, failed: 0 },
      { route: "GET /health", calls: 7, p50Ms: null, p95Ms: null, failed: 0 },
    ]);
    // Older than a day: not on the line.
    await storeWindow(db, "api", "staging", new Date("2026-12-07T10:00:00Z"), [{ route: "GET /chapters", calls: 1, p50Ms: 9_999, p95Ms: 9_999, failed: 0 }]);

    const data = await appSpeed(db, "api", "staging", [], NOW);
    expect(data.bars).toEqual([
      { key: "POST /messages", label: "POST /messages", ms: 1_500, said: "1,500 ms", bad: true, tip: "slowest 5% 3,000 ms · 10 calls in 24 hours" },
      { key: "GET /chapters", label: "GET /chapters", ms: 120, said: "120 ms", bad: false, tip: "slowest 5% 400 ms · 40 calls in 24 hours" },
    ]);
    expect(data.line).toEqual({ title: "API median in Staging, last 24 hours", points: [{ label: "11:00 AM", ms: 125 }] });
    expect(data.envs).toEqual([
      { label: "Staging", href: "/health/speed?source=api", on: true },
      { label: "Production", href: "/health/speed?source=api&env=production", on: false },
    ]);
    expect(data.sources.map((source) => [source.label, source.href, source.on])).toEqual([
      ["Console pages", "/health/speed", false],
      ["API", "/health/speed?source=api", true],
      ["Web", "/health/speed?source=web", false],
    ]);
    // The environment switch reads the other environment's rows only.
    expect((await appSpeed(db, "api", "production", [], NOW)).bars.map((bar) => bar.label)).toEqual(["GET /only-production"]);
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
    expect(data.bars.map((bar) => bar.label)).toEqual(["/events"]);
    expect(data.empty).toBe("Not reading: VERCEL_READ_TOKEN not stored. These are the last figures read.");
    expect(data.emptyAction).toEqual(press);
    // Reading again: the figures alone.
    await storeRead(db, "web", "staging", NOW, null);
    const reading = await appSpeed(db, "web", "staging", await speedReads(db), NOW, () => [press]);
    expect([reading.empty, reading.emptyAction]).toEqual([null, null]);
  });
});
