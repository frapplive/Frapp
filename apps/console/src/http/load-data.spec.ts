import { afterEach, describe, expect, it } from "vitest";

import { storeActiveMembers, storeLoadMinutes, storeLoadRead, type ApiLoad, type LoadHour, type LoadMinute } from "../api-load.js";
import type { Db } from "../db.js";
import { testDatabase } from "../testing/harness.js";
import { appSpeed, BUSY_FACTOR, CPU_NEAR_FULL, loadVerdict, loadView, VERDICT_LEAST_HOURS } from "./speed-data.js";

/** Load beside speed as Speed › API draws it (#7513): the verdict, what is not read yet, the charts and the database. */

const open: Db[] = [];
afterEach(async () => {
  await Promise.all(open.splice(0).map((db) => db.close()));
});

const hour = (h: number, requests: number, latency: number, cpu: number, members: number | null = null): LoadHour => ({
  at: new Date(Date.UTC(2026, 11, 13, h)),
  requests,
  latencyP95Ms: latency,
  cpuPeak: cpu,
  activeMembers: members,
});
/** Six quiet hours at 300 ms, and busy hours slow at 900 ms with the given CPU. */
const day = (busyCpu: number) => [
  ...[0, 1, 2, 3, 4, 5].map((h) => hour(h, 100, 300, 0.2)),
  hour(18, 1_000, 900, busyCpu),
  hour(19, 1_200, 880, busyCpu - 0.05),
];

describe("the verdict", () => {
  it("says busy-hour slowness matches CPU near 100% when the slow hours' CPU reached it", () => {
    expect(loadVerdict(day(0.97))).toBe(
      "Busy-hour slowness matches CPU near 100%: in the 2 slow hours (slowest 5% at least 600 ms; 2 of them busier than the middle hour), the API's CPU reached 97%.",
    );
  });

  it("says it does not, and how high CPU went, when the slow hours' CPU stayed under it", () => {
    expect(loadVerdict(day(0.42))).toBe(
      "Busy-hour slowness does not match CPU near 100%: in the 2 slow hours (slowest 5% at least 600 ms; 2 of them busier than the middle hour), CPU peaked at 42%.",
    );
  });

  it("says there is nothing to explain when no hour was slow", () => {
    expect(loadVerdict([0, 1, 2, 3, 4, 5, 6].map((h) => hour(h, 100 * h + 1, 300 + h, 0.5)))).toMatch(/^No slow hours: no hour's slowest 5% reached 2 times the quiet hours' 30\d ms/);
  });

  it("says too little rather than guess, counting only hours with requests, CPU and speed all read", () => {
    const hours = [hour(0, 100, 300, 0.2), hour(1, 0, 300, 0.2), { ...hour(2, 100, 300, 0.2), cpuPeak: null }];
    expect(loadVerdict(hours)).toBe(`Too little to say yet: 1 hour with requests, CPU and speed all read, and the verdict needs ${VERDICT_LEAST_HOURS}.`);
  });

  it("measures slow hours against the quiet hours' middle, not the whole window's", () => {
    // Four quiet hours at 200 ms and four busy ones at 700: the whole window's middle is 450 ms (900 to be slow, so none
    // would be), the quiet hours' 200 ms (400 to be slow, so all four busy ones are).
    const hours = [...[0, 1, 2, 3].map((h) => hour(h, 100, 200, 0.2)), ...[18, 19, 20, 21].map((h) => hour(h, 1_000, 700, 0.5))];
    expect(loadVerdict(hours)).toContain("in the 4 slow hours (slowest 5% at least 400 ms;");
  });

  it("counts an hour at exactly twice the quiet hours' middle as slow, and CPU at exactly 85% as near 100%", () => {
    const hours = [...[0, 1, 2, 3, 4, 5].map((h) => hour(h, 100, 300, 0.2)), hour(18, 1_000, 600, CPU_NEAR_FULL)];
    expect(loadVerdict(hours)).toBe("Busy-hour slowness matches CPU near 100%: in the 1 slow hour (slowest 5% at least 600 ms; 1 of them busier than the middle hour), the API's CPU reached 85%.");
    const under = [...hours.slice(0, 6), hour(18, 1_000, 599, 0.84)];
    expect(loadVerdict(under)).toMatch(/^No slow hours/);
  });

  it("names its thresholds as constants for the owner to tune", () => {
    expect([BUSY_FACTOR, CPU_NEAR_FULL]).toEqual([2, 0.85]);
  });
});

const EMPTY: ApiLoad = { steps: [], hours: [], queries: [], dbTotal: null, reads: [] };

describe("what is not read yet", () => {
  it("links Cloud Run's and the database's Needs access to the owner's step, staging's database to #7764 and production's to #7867", () => {
    const reads = (["cloud-run", "database", "members"] as const).map((source) => ({ source, at: new Date(), ok: false, refused: true, reason: "Refused." }));
    const connect = [{ label: "Connect PostHog", href: "/health/connect/posthog", outside: false }];
    const staging = loadView({ ...EMPTY, reads }, "staging", "24h", connect).needs;
    expect(staging.map((one) => [one.key, one.words, one.action?.href])).toEqual([
      ["cloud-run", "Cloud Run: Needs access. Refused.", "https://github.com/frapplive/Frapp/issues/7866"],
      ["database", "The database: Needs access. Refused.", "https://github.com/frapplive/Frapp/issues/7764"],
      ["members", "Members active: Needs access. Refused.", "/health/connect/posthog"],
    ]);
    expect(loadView({ ...EMPTY, reads }, "production", "24h").needs[1]?.action?.href).toBe("https://github.com/frapplive/Frapp/issues/7867");
  });

  it("says a source never read is not read yet, a failing one why, and nothing for one that read", () => {
    const needs = loadView(
      { ...EMPTY, reads: [{ source: "cloud-run", at: new Date(), ok: false, refused: false, reason: "Cloud Monitoring answered HTTP 500 for cpu." }, { source: "members", at: new Date(), ok: true, refused: false, reason: null }] },
      "staging",
      "24h",
    ).needs;
    expect(needs).toEqual([
      { key: "cloud-run", words: "Cloud Run: the last read failed. Cloud Monitoring answered HTTP 500 for cpu.", action: null },
      { key: "database", words: "The database: not read yet.", action: null },
    ]);
  });
});

describe("the charts and the database", () => {
  it("draws four charts on the same steps, requests as a minute's rate, CPU in percent, with each step's requests and members in its tooltip", () => {
    const at = new Date("2026-12-13T14:00:00Z");
    const view = loadView(
      {
        ...EMPTY,
        steps: [{ at, requests: 600, failed: 3, cpuP95: 0.456, latencyP95Ms: 812.4, instances: 2, coldStarts: 1, activeMembers: 12 }],
        hours: [hour(14, 600, 812, 0.456, 12)],
      },
      "staging",
      "7d",
    );
    expect(view.charts.map((chart) => [chart.key, chart.kind, chart.points.map((point) => point.value)])).toEqual([
      ["requests", "bar", [10]],
      ["cpu", "line", [46]],
      ["latency", "line", [812]],
      ["instances", "line", [2]],
    ]);
    expect(view.charts[0]?.points[0]?.said).toEqual(["600 requests, 3 failed", "1 cold start", "12 members active, 50 requests each"]);
    // A day's ten-minute step names its hour's members, not a share of them.
    const daySaid = loadView({ ...EMPTY, steps: [{ at, requests: 60, failed: 0, cpuP95: 0.1, latencyP95Ms: 100, instances: 1, coldStarts: 0, activeMembers: 12 }] }, "staging", "24h").charts[0]?.points[0]?.said;
    expect(daySaid).toEqual(["60 requests", "12 members active that hour"]);
    expect(view.verdictNote).toMatch(/^A slow hour is one whose slowest 5%/);
    expect(view.stats).toEqual([
      { label: "Requests", value: "600" },
      { label: "Highest CPU", value: "46%" },
      { label: "Most instances", value: "2" },
      { label: "Cold starts", value: "1" },
      { label: "Requests per active member", value: "50 an hour" },
    ]);
    expect(view.empty).toBeNull();
  });

  it("lists the costliest statements with their share, and Realtime polling's share of the database's time", () => {
    const view = loadView(
      { ...EMPTY, queries: [{ queryid: "1", role: "authenticator", query: "select * from realtime.list_changes($1, $2, $3, $4)", calls: 4_000, ms: 30_000 }], dbTotal: { ms: 40_000, realtimeMs: 30_000, calls: 9_000 } },
      "production",
      "24h",
    );
    expect(view.database.rows).toEqual([{ key: "1\nauthenticator", query: "select * from realtime.list_changes($1, $2, $3, $4)", cells: ["authenticator", "4,000", "30.0 s", "7.5 ms", "75%"] }]);
    expect(view.database.realtime).toBe("Realtime polling: 75% of the database's time (30.0 s of 40.0 s).");
    expect(view.empty).toBe("No Cloud Run figures for the last 24 hours yet.");
  });
});

describe("Speed › API", () => {
  it("carries the load on the record's span, read in one query, and nothing on the web's", async () => {
    const db = await testDatabase();
    open.push(db);
    const now = new Date("2026-12-13T15:30:00Z");
    const minute = (at: string): LoadMinute => ({ at: new Date(at), cpuP95: 0.3, memoryP95: 0.2, instances: 1, requests: [20, 0, 0, 0], latencyP95Ms: 250, coldStarts: 0, startupP95Ms: null });
    await storeLoadMinutes(db, "staging", [minute("2026-12-13T15:00:00Z"), minute("2026-12-13T15:10:00Z")]);
    await storeActiveMembers(db, "staging", [{ at: new Date("2026-12-13T15:00:00Z"), members: 2 }]);
    await storeLoadRead(db, "cloud-run", "staging", now, null);
    const api = await appSpeed(db, "api", "staging", [], now);
    expect(api.load?.charts[0]?.points.map((point) => point.value)).toEqual([2, 2]);
    expect(api.load?.stats.at(-1)).toEqual({ label: "Requests per active member", value: "20 an hour" });
    expect(api.load?.needs.map((one) => one.key)).toEqual(["database", "members"]);
    expect((await appSpeed(db, "web", "staging", [], now)).load).toBeNull();
  });
});
