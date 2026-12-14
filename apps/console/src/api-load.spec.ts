import { readFileSync } from "node:fs";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import {
  API_PROJECTS,
  bucketRange,
  cloudRunPass,
  LoadRefused,
  membersHogql,
  membersPass,
  mergeDistributions,
  NoFigures,
  METRICS,
  minutesOf,
  MONITORING,
  pruneApiLoad,
  quantileOfDistribution,
  readActiveMembers,
  readApiLoad,
  readCloudRun,
  SCOPING_PROJECT,
  storeActiveMembers,
  storeLoadMinutes,
  timeSeriesUrl,
  type LoadMinute,
  type TimeSeries,
} from "./api-load.js";
import type { Db } from "./db.js";
import { testDatabase } from "./testing/harness.js";

/** Load beside speed (#7513): Cloud Monitoring's answer read into minutes, the members' count, storage and the page's read. */

const open: Db[] = [];
afterEach(async () => {
  await Promise.all(open.splice(0).map((db) => db.close()));
});
const database = async () => {
  const db = await testDatabase();
  open.push(db);
  return db;
};

const NOW = new Date("2026-12-13T15:30:20Z");
/** The end of a one-minute alignment window `n` minutes before 15:30. */
const end = (n: number) => new Date(Date.UTC(2026, 11, 13, 15, 30 - n)).toISOString();
const minuteStart = (n: number) => new Date(Date.UTC(2026, 11, 13, 15, 29 - n));

/** Exponential buckets as Cloud Run lays out its CPU shares: scale 0.01, growth 2 (bucket 1 is 0.01 to 0.02, ...). */
const SHARES = { exponentialBuckets: { numFiniteBuckets: 10, growthFactor: 2, scale: 0.01 } };
const distribution = (counts: number[], options: object = SHARES) => ({ distributionValue: { count: String(counts.reduce((a, b) => a + b, 0)), bucketOptions: options, bucketCounts: counts.map(String) } });
const point = (n: number, value: object) => ({ interval: { startTime: end(n + 1), endTime: end(n) }, value });

/** A recorded answer of `timeSeries.list` for each metric over two minutes, as Cloud Monitoring spells it. */
const ANSWER: Record<(typeof METRICS)[number]["key"], TimeSeries[]> = {
  cpu: [
    // Two revisions in one minute: their distributions are merged, never averaged.
    { points: [point(1, distribution([0, 0, 0, 0, 0, 0, 2])), point(0, distribution([0, 0, 0, 0, 0, 0, 0, 1]))] },
    { points: [point(1, distribution([0, 0, 0, 0, 0, 0, 0, 2]))] },
  ],
  memory: [{ points: [point(1, distribution([0, 0, 0, 0, 0, 1]))] }],
  instances: [
    { metric: { labels: { state: "active" } }, points: [point(1, { int64Value: "1" }), point(0, { int64Value: "1" })] },
    { metric: { labels: { state: "idle" } }, points: [point(1, { int64Value: "1" })] },
  ],
  requests: [
    { metric: { labels: { response_code_class: "2xx", response_code: "200" } }, points: [point(1, { int64Value: "90" }), point(0, { int64Value: "40" })] },
    { metric: { labels: { response_code_class: "2xx", response_code: "204" } }, points: [point(1, { int64Value: "10" })] },
    { metric: { labels: { response_code_class: "5xx", response_code: "503" } }, points: [point(1, { int64Value: "2" })] },
  ],
  latency: [{ points: [point(1, distribution([0, 98, 2], { explicitBuckets: { bounds: [0, 100, 1000] } }))] }],
  startup: [{ points: [point(0, distribution([0, 0, 1], { explicitBuckets: { bounds: [0, 1000, 4000] } }))] }],
};

describe("the API's projects", () => {
  it("are the ones .github/environments.json names for Cloud Run", () => {
    const file = JSON.parse(readFileSync(join(import.meta.dirname, "..", "..", "..", ".github", "environments.json"), "utf8")) as {
      environments: Record<string, { cloudRun: { projectId: string } }>;
      console: { projectId: string };
    };
    for (const env of ["staging", "production"] as const) expect(API_PROJECTS[env]).toBe(file.environments[env]?.cloudRun.projectId);
    expect(SCOPING_PROJECT).toBe(file.console.projectId);
  });
});

describe("distributions", () => {
  it("bound each bucket of an exponential, linear and explicit layout, the underflow and overflow included", () => {
    expect(bucketRange(SHARES, 0)).toEqual([0, 0.01]);
    expect(bucketRange(SHARES, 3)).toEqual([0.04, 0.08]);
    expect(bucketRange(SHARES, 11)).toEqual([10.24, 10.24]);
    expect(bucketRange({ linearBuckets: { numFiniteBuckets: 4, width: 10, offset: 0 } }, 2)).toEqual([10, 20]);
    expect(bucketRange({ explicitBuckets: { bounds: [0, 100, 1000] } }, 2)).toEqual([100, 1000]);
    expect(bucketRange({ explicitBuckets: { bounds: [0, 100, 1000] } }, 3)).toEqual([1000, 1000]);
    expect(bucketRange({}, 1)).toBeNull();
  });

  it("read a quantile on a straight line inside its bucket, and none from an empty one", () => {
    // 100 counted, 98 in 0-100 ms and 2 in 100-1000 ms: the 95th is 95/98ths into the first.
    expect(quantileOfDistribution({ options: { explicitBuckets: { bounds: [0, 100, 1000] } }, counts: [0, 98, 2] }, 0.95)).toBeCloseTo((95 / 98) * 100, 5);
    expect(quantileOfDistribution({ options: SHARES, counts: [] }, 0.95)).toBeNull();
  });

  it("merge series per minute, and leave out a series laid out unlike the first", () => {
    const merged = mergeDistributions([
      { points: [point(0, distribution([1, 1]))] },
      { points: [point(0, distribution([0, 2]))] },
      { points: [point(0, distribution([5], { explicitBuckets: { bounds: [1] } }))] },
    ]);
    expect([...merged.keys()]).toEqual([minuteStart(0).getTime()]);
    expect(merged.get(minuteStart(0).getTime())?.counts).toEqual([1, 3]);
  });
});

describe("Cloud Monitoring's answer", () => {
  it("is read into one row a minute: shares and times at their slowest 5%, instances and requests summed, cold starts counted", () => {
    const minutes = minutesOf(ANSWER);
    expect(minutes.map((one) => one.at)).toEqual([minuteStart(1), minuteStart(0)]);
    const [first, second] = minutes as [LoadMinute, LoadMinute];
    // CPU: 2 instance-minutes in bucket 6 (0.32 to 0.64 of a share) and 2 in bucket 7 (0.64 to 1.28); the 95th of 4 is
    // 1.8 of the way through bucket 7's two: 0.64 + 0.64 × 0.9.
    expect(first.cpuP95).toBeCloseTo(1.216, 6);
    expect(first.memoryP95).toBeGreaterThan(0.16);
    expect(first.instances).toBe(2);
    expect(first.requests).toEqual([100, 0, 0, 2]);
    expect(first.latencyP95Ms).toBeGreaterThan(0);
    expect(first.coldStarts).toBe(0);
    expect(second).toMatchObject({ instances: 1, requests: [40, 0, 0, 0], memoryP95: null, latencyP95Ms: null, coldStarts: 1 });
    expect(second.startupP95Ms).toBeGreaterThan(1000);
  });

  it("is asked of the console's own project for one service in one API project, a minute at a time", () => {
    const url = new URL(timeSeriesUrl("production", METRICS[0], new Date(end(15)), new Date(end(0))));
    expect(`${url.origin}${url.pathname}`).toBe(`${MONITORING}/projects/frapp-console/timeSeries`);
    expect(url.searchParams.get("filter")).toBe(
      'metric.type = "run.googleapis.com/container/cpu/utilizations" AND resource.type = "cloud_run_revision" AND resource.labels.service_name = "frapp-api" AND resource.labels.project_id = "cs-project-nyit2x59"',
    );
    expect(url.searchParams.get("aggregation.alignmentPeriod")).toBe("60s");
    expect(url.searchParams.get("aggregation.perSeriesAligner")).toBe("ALIGN_DELTA");
  });

  it("is read with one call a metric, the token sent only to Monitoring and no redirect followed", async () => {
    const asked: { url: string; init: RequestInit }[] = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      asked.push({ url, init });
      const type = new URL(url).searchParams.get("filter")?.match(/metric.type = "([^"]+)"/)?.[1];
      const key = METRICS.find((one) => one.type === type)?.key;
      return new Response(JSON.stringify({ timeSeries: key ? ANSWER[key] : [] }), { status: 200 });
    }) as typeof fetch;
    const minutes = await readCloudRun("staging", { fetchImpl, token: async () => "the-token", now: NOW });
    expect(asked).toHaveLength(METRICS.length);
    expect(asked.every(({ url, init }) => url.startsWith(`${MONITORING}/`) && init.redirect === "error" && (init.headers as Record<string, string>).Authorization === "Bearer the-token")).toBe(true);
    expect(minutes).toHaveLength(2);
  });

  it("follows a page token, at most three pages a metric", async () => {
    let calls = 0;
    const fetchImpl = (async () => {
      calls += 1;
      return new Response(JSON.stringify({ timeSeries: [], nextPageToken: "more" }), { status: 200 });
    }) as unknown as typeof fetch;
    // Every page empty: the whole read is said to have no figures, after three pages of each metric.
    await expect(readCloudRun("staging", { fetchImpl, token: async () => "t", now: NOW })).rejects.toBeInstanceOf(NoFigures);
    expect(calls).toBe(3 * METRICS.length);
  });

  it("says a 403 is the owner's step, not a failure", async () => {
    const fetchImpl = (async () => new Response("{}", { status: 403 })) as unknown as typeof fetch;
    await expect(readCloudRun("staging", { fetchImpl, token: async () => "t", now: NOW })).rejects.toBeInstanceOf(LoadRefused);
  });
});

describe("the Cloud Run pass", () => {
  it("stores each environment on its own: one refused, the other read", async () => {
    const db = await database();
    const fetchImpl = (async (url: string) => {
      if (url.includes("cs-project-nyit2x59")) return new Response("{}", { status: 403 });
      const type = new URL(url).searchParams.get("filter")?.match(/metric.type = "([^"]+)"/)?.[1];
      const key = METRICS.find((one) => one.type === type)?.key;
      return new Response(JSON.stringify({ timeSeries: key ? ANSWER[key] : [] }), { status: 200 });
    }) as typeof fetch;
    const lines: string[] = [];
    await cloudRunPass(db, { fetchImpl, token: async () => "t", now: NOW, log: (line) => lines.push(line) });
    const { rows: reads } = await db.query<{ env: string; ok: boolean; refused: boolean }>("select env, ok, refused from console.api_load_reads where source = 'cloud-run' order by env");
    expect(reads).toEqual([
      { env: "production", ok: false, refused: true },
      { env: "staging", ok: true, refused: false },
    ]);
    const { rows } = await db.query<{ n: string | number }>("select count(*) as n from console.api_load_minutes where env = 'staging'");
    expect(Number(rows[0]?.n)).toBe(2);
    expect(lines.join("\n")).toContain('"env":"production"');
    expect(lines.join("\n")).not.toContain("Bearer");
  });

  it("calls an empty answer from an environment never heard from the owner's step, and one after figures a quiet span", async () => {
    const db = await database();
    const empty = (async () => new Response(JSON.stringify({}), { status: 200 })) as unknown as typeof fetch;
    await cloudRunPass(db, { fetchImpl: empty, token: async () => "t", now: NOW });
    const reads = async () => (await db.query<{ env: string; ok: boolean; refused: boolean }>("select env, ok, refused from console.api_load_reads where source = 'cloud-run' order by env")).rows;
    expect(await reads()).toEqual([
      { env: "production", ok: false, refused: true },
      { env: "staging", ok: false, refused: true },
    ]);
    // Staging once sent figures; its next empty answer is staging asleep, not a step left undone.
    await storeLoadMinutes(db, "staging", [minute(new Date("2026-12-13T10:00:00Z"))]);
    await cloudRunPass(db, { fetchImpl: empty, token: async () => "t", now: NOW });
    expect(await reads()).toEqual([
      { env: "production", ok: false, refused: true },
      { env: "staging", ok: true, refused: false },
    ]);
  });

  it("never throws when the machine has no Google identity", async () => {
    const db = await database();
    await cloudRunPass(db, { token: async () => Promise.reject(new Error("The metadata server answered HTTP 404 for a token.")), now: NOW });
    const { rows } = await db.query<{ ok: boolean; refused: boolean; reason: string }>("select ok, refused, reason from console.api_load_reads where env = 'staging'");
    expect(rows[0]).toEqual({ ok: false, refused: false, reason: "The metadata server answered HTTP 404 for a token." });
  });
});

const minute = (at: Date, extra: Partial<LoadMinute> = {}): LoadMinute => ({
  at,
  cpuP95: 0.5,
  memoryP95: 0.3,
  instances: 1,
  requests: [10, 0, 0, 0],
  latencyP95Ms: 200,
  coldStarts: 0,
  startupP95Ms: null,
  ...extra,
});

describe("storage", () => {
  it("replaces a minute read again, and rolls the hour up from all its minutes, keeping its members' count", async () => {
    const db = await database();
    const hour = new Date("2026-12-13T14:00:00Z");
    await storeActiveMembers(db, "staging", [{ at: hour, members: 4 }]);
    await storeLoadMinutes(db, "staging", [minute(new Date("2026-12-13T14:10:00Z")), minute(new Date("2026-12-13T14:11:00Z"), { cpuP95: 0.9, requests: [30, 0, 0, 1], latencyP95Ms: 600 })]);
    // Read again once complete: the minute is replaced, not added.
    await storeLoadMinutes(db, "staging", [minute(new Date("2026-12-13T14:10:00Z"), { requests: [20, 0, 0, 0], latencyP95Ms: 300, coldStarts: 1 })]);
    const { rows } = await db.query<Record<string, unknown>>(
      "select minutes, cpu_p95_peak, instances_peak, requests_2xx, requests_5xx, latency_p95_ms, latency_p95_peak, cold_starts, active_members from console.api_load_hours where env = 'staging'",
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ minutes: 2, cpu_p95_peak: 0.9, instances_peak: 1, latency_p95_peak: 600, cold_starts: 1, active_members: 4 });
    expect(Number(rows[0]?.requests_2xx)).toBe(50);
    expect(Number(rows[0]?.requests_5xx)).toBe(1);
    // Weighed by requests: (20 × 300 + 31 × 600) / 51.
    expect(rows[0]?.latency_p95_ms).toBeCloseTo((20 * 300 + 31 * 600) / 51, 5);
  });

  it("prunes the database's statements and totals past 31 days", async () => {
    const db = await database();
    const now = new Date("2026-12-13T15:00:00Z");
    for (const at of ["2026-11-01T10:00:00Z", "2026-12-13T10:00:00Z"]) {
      await db.query("insert into console.db_query_totals (env, at, total_ms, calls, realtime_ms) values ('staging', $1, 1, 1, 0)", [at]);
      await db.query("insert into console.db_top_queries (env, at, queryid, role_name, query, calls, total_ms) values ('staging', $1, 1, 'authenticator', 'select 1', 1, 1)", [at]);
    }
    expect(await pruneApiLoad(db, now)).toBe(2);
    const { rows } = await db.query<{ n: string | number }>("select (select count(*) from console.db_query_totals) + (select count(*) from console.db_top_queries) as n");
    expect(Number(rows[0]?.n)).toBe(2);
  });

  it("prunes minutes past 8 days and hours past 90", async () => {
    const db = await database();
    const now = new Date("2026-12-13T15:00:00Z");
    await storeLoadMinutes(db, "staging", [minute(new Date("2026-12-01T10:00:00Z")), minute(new Date("2026-12-13T10:00:00Z"))]);
    await storeActiveMembers(db, "staging", [{ at: new Date("2026-08-01T10:00:00Z"), members: 1 }]);
    expect(await pruneApiLoad(db, now)).toBe(2);
    const { rows } = await db.query<{ n: string | number }>("select (select count(*) from console.api_load_minutes) + (select count(*) from console.api_load_hours) as n");
    // One minute and two hours (the old minute's hour and today's) are left.
    expect(Number(rows[0]?.n)).toBe(3);
  });
});

describe("the page's read", () => {
  it("steps a day by ten minutes and a week by hours, with the hours for the verdict and each source's last read", async () => {
    const db = await database();
    await storeLoadMinutes(db, "staging", [
      minute(new Date("2026-12-13T14:01:00Z")),
      minute(new Date("2026-12-13T14:05:00Z"), { cpuP95: 0.8, instances: 2 }),
      minute(new Date("2026-12-13T14:12:00Z"), { requests: [5, 0, 0, 2] }),
    ]);
    await storeActiveMembers(db, "staging", [{ at: new Date("2026-12-13T14:00:00Z"), members: 3 }]);
    const since = new Date("2026-12-12T16:00:00Z");
    const day = await readApiLoad(db, "staging", "24h", since);
    expect(day.steps.map((step) => step.at.toISOString())).toEqual(["2026-12-13T14:00:00.000Z", "2026-12-13T14:10:00.000Z"]);
    expect(day.steps[0]).toMatchObject({ requests: 20, cpuP95: 0.8, instances: 2 });
    expect(day.steps[1]).toMatchObject({ requests: 7, failed: 2 });
    expect(day.hours).toEqual([expect.objectContaining({ requests: 27, cpuPeak: 0.8, activeMembers: 3 })]);
    expect(day.queries).toEqual([]);
    expect(day.dbTotal).toBeNull();
    const week = await readApiLoad(db, "staging", "7d", since);
    expect(week.steps).toEqual([expect.objectContaining({ requests: 27, activeMembers: 3 })]);
    // A day's ten-minute steps carry their hour's members for the tooltip.
    expect(day.steps.map((step) => step.activeMembers)).toEqual([3, 3]);
    // Production has nothing; staging's rows are not its.
    expect((await readApiLoad(db, "production", "24h", since)).steps).toEqual([]);
  });
});

describe("an hour with members counted but no Cloud Run figures", () => {
  it("is no step and no hour of the week: the page says there are no figures instead of drawing zeros", async () => {
    const db = await database();
    await storeActiveMembers(db, "production", [{ at: new Date("2026-12-13T14:00:00Z"), members: 9 }]);
    const week = await readApiLoad(db, "production", "7d", new Date("2026-12-06T16:00:00Z"));
    expect(week.steps).toEqual([]);
    expect(week.hours).toEqual([]);
  });
});

describe("members active", () => {
  it("counts people per hour in one environment, the landing site's visitors left out, and never reads an id", () => {
    const hogql = membersHogql();
    expect(hogql).toContain("count(distinct person_id) as members");
    expect(hogql).toContain("properties.environment = {env}");
    expect(hogql).toContain("'frapp.live', 'www.frapp.live', 'staging.frapp.live'");
    expect(hogql).not.toMatch(/select[^,]*person_id\s*,/);
  });

  it("is read from the key's first project, the environment passed as a value", async () => {
    const asked: { url: string; body: unknown }[] = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      asked.push({ url, body: init.body ? JSON.parse(String(init.body)) : null });
      if (url.endsWith("/api/projects/")) return new Response(JSON.stringify({ results: [{ id: 569878, name: "Frapp production" }] }), { status: 200 });
      return new Response(JSON.stringify({ results: [["2026-12-13 14:00:00", 3], ["2026-12-13T15:00:00Z", "5"]] }), { status: 200 });
    }) as typeof fetch;
    const hours = await readActiveMembers("production", { key: "phx_key", host: "us.posthog.com" }, fetchImpl);
    expect(hours).toEqual([
      { at: new Date("2026-12-13T14:00:00Z"), members: 3 },
      { at: new Date("2026-12-13T15:00:00Z"), members: 5 },
    ]);
    expect(asked[1]?.url).toBe("https://us.posthog.com/api/projects/569878/query/");
    expect(asked[1]?.body).toMatchObject({ query: { kind: "HogQLQuery", values: { env: "production" } } });
  });

  it("says PostHog needs connecting when no key is kept", async () => {
    const db = await database();
    await membersPass(db, null, { now: NOW });
    const { rows } = await db.query<{ refused: boolean; reason: string }>("select refused, reason from console.api_load_reads where source = 'members' and env = 'staging'");
    expect(rows[0]).toEqual({ refused: true, reason: "PostHog is not connected: connect it on Health." });
  });
});
