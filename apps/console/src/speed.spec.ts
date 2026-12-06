import { readFileSync } from "node:fs";

import { afterEach, describe, expect, it } from "vitest";

import type { Db } from "./db.js";
import { speedDataLine } from "./http/pages.js";
import {
  lastWindow,
  pruneSpeed,
  readSentry,
  readVercel,
  sentryRows,
  speedPass,
  speedReads,
  storeSummary,
  storeWindow,
  topRoutes,
  vercelAnswer,
  WEB_HOSTS,
  type RouteSpeed,
} from "./speed.js";
import { testDatabase } from "./testing/harness.js";

const fixture = (name: string) => readFileSync(new URL(`./testing/speed/${name}.json`, import.meta.url), "utf8");
const NOW = new Date("2026-12-06T22:52:10Z");
const open: Db[] = [];
afterEach(async () => {
  await Promise.all(open.splice(0).map((db) => db.close()));
});
async function database() {
  const db = await testDatabase();
  open.push(db);
  return db;
}

interface Asked {
  url: URL;
  init: RequestInit;
}

/** A fake provider: answers by URL and body, and keeps every request it was sent. */
function provider(answer: (url: URL, body: Record<string, unknown> | null) => Response) {
  const asked: Asked[] = [];
  const fetchImpl = (async (input: string | URL, init: RequestInit = {}) => {
    const url = new URL(String(input));
    asked.push({ url, init });
    return answer(url, typeof init.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : null);
  }) as unknown as typeof fetch;
  return { fetchImpl, asked };
}

const json = (text: string, status = 200) => new Response(text, { status, headers: { "content-type": "application/json" } });

/** Sentry answers the timing read with the 24h fixture and the 5xx read with its own. */
const sentryAnswers = (url: URL) => json(fixture(url.searchParams.get("query")?.includes("5*") ? "sentry-staging-5xx" : "sentry-staging-24h"));
/** Vercel answers by metric and aggregation with the 1h fixtures. */
const vercelAnswers = (_url: URL, body: Record<string, unknown> | null) =>
  json(fixture(body?.metric === "vercel.function_invocation.count" ? "vercel-staging-1h-counts" : body?.aggregation === "p50" ? "vercel-staging-1h-p50" : "vercel-staging-1h-p95"));
const both = (url: URL, body: Record<string, unknown> | null) => (url.hostname === "sentry.io" ? sentryAnswers(url) : vercelAnswers(url, body));

describe("reading Sentry", () => {
  it("parses the spans answer into routes in milliseconds, dropping a row with no route", () => {
    const rows = sentryRows(JSON.parse(fixture("sentry-staging-24h")));
    expect(rows).toHaveLength(5);
    expect(rows[0]).toEqual({ route: "GET /v1/bootstrap", calls: 3703, p50Ms: 196, p95Ms: 1710 });
  });

  it("asks the API project's transactions for one environment and range, and counts 5xx from a second read", async () => {
    const { fetchImpl, asked } = provider(sentryAnswers);
    const rows = await readSentry("tok", "staging", { range: "24h" }, fetchImpl);
    expect(asked).toHaveLength(2);
    const [timed, broken] = asked.map((one) => one.url);
    expect(timed?.origin + (timed?.pathname ?? "")).toBe("https://sentry.io/api/0/organizations/frapp-live/events/");
    expect(timed?.searchParams.get("dataset")).toBe("spans");
    expect(timed?.searchParams.get("environment")).toBe("staging");
    expect(timed?.searchParams.get("statsPeriod")).toBe("24h");
    expect(timed?.searchParams.getAll("field")).toEqual(["transaction", "count()", "p50(span.duration)", "p95(span.duration)"]);
    expect(broken?.searchParams.get("query")).toBe("is_transaction:true span.status_code:5*");
    expect(asked[0]?.init.redirect).toBe("error");
    expect((asked[0]?.init.headers as Record<string, string>).Authorization).toBe("Bearer tok");
    expect(rows.find((row) => row.route === "GET /v1/bootstrap")).toMatchObject({ calls: 3703, failed: 4 });
    expect(rows.find((row) => row.route === "GET /v1/channels/:id")).toMatchObject({ failed: 0 });
  });

  it("reads a window by its start and end", async () => {
    const { fetchImpl, asked } = provider(sentryAnswers);
    const start = lastWindow(NOW);
    await readSentry("tok", "production", { start, end: new Date(start.getTime() + 300_000) }, fetchImpl);
    expect(asked[0]?.url.searchParams.get("start")).toBe("2026-12-06T22:45:00.000Z");
    expect(asked[0]?.url.searchParams.get("end")).toBe("2026-12-06T22:50:00.000Z");
    expect(asked[0]?.url.searchParams.has("statsPeriod")).toBe(false);
  });
});

describe("reading Vercel", () => {
  it("takes the lists at the top or inside the connector's result", () => {
    expect(vercelAnswer({ data: [], summary: [] })).toEqual({ data: [], summary: [] });
    expect(vercelAnswer({ result: { data: [], summary: [{ route: "/" }] } }).summary).toHaveLength(1);
    expect(() => vercelAnswer({ error: "x" })).toThrow(/no rows/);
  });

  it("filters by the environment's hostname and merges calls, 5xx, p50 and p95 by route and bucket", async () => {
    const { fetchImpl, asked } = provider(vercelAnswers);
    const { summary, buckets } = await readVercel("tok", "staging", "1h", NOW, fetchImpl);
    expect(asked).toHaveLength(3);
    const first = JSON.parse(String(asked[0]?.init.body)) as Record<string, unknown>;
    expect(asked[0]?.url.toString()).toBe("https://api.vercel.com/v2/observability/query?teamId=team_j9XLIANou5EpvALrr4bM9Nee");
    expect(first).toMatchObject({ filter: `request_hostname eq '${WEB_HOSTS.staging}'`, groupBy: ["route", "http_status"], granularity: { minutes: 5 }, endTime: "2026-12-06T22:50:00.000Z", startTime: "2026-12-06T21:50:00.000Z" });
    expect(asked.every((one) => one.init.redirect === "error")).toBe(true);
    expect(summary).toEqual(
      expect.arrayContaining([
        { route: "/", calls: 9, p50Ms: 41, p95Ms: 852, failed: 0 },
        { route: "/events", calls: 9, p50Ms: 120, p95Ms: 218, failed: 1 },
      ]),
    );
    expect(buckets.get("2026-12-06T22:40:00.000Z")).toEqual(expect.arrayContaining([{ route: "/events", calls: 9, p50Ms: 120, p95Ms: 218, failed: 1 }]));
    // A route with no counted call in a bucket is left out of it.
    expect(buckets.get("2026-12-06T22:45:00.000Z")?.map((row) => row.route)).toEqual(["/"]);
  });
});

describe("storing", () => {
  const row = (route: string, calls: number, p95: number | null): RouteSpeed => ({ route, calls, p50Ms: p95 === null ? null : Math.round(p95 / 3), p95Ms: p95, failed: 0 });

  it("ranks routes by calls times p95", () => {
    expect(topRoutes([row("a", 100, 10), row("b", 2, 2000), row("c", 50, 100)]).map((one) => one.route)).toEqual(["c", "b", "a"]);
    expect(topRoutes(Array.from({ length: 80 }, (_, n) => row(`r${n}`, n, 10)))).toHaveLength(50);
  });

  it("puts each window on the five-minute mark that closed last", () => {
    expect(lastWindow(NOW).toISOString()).toBe("2026-12-06T22:45:00.000Z");
    expect(lastWindow(new Date("2026-12-06T22:50:00Z")).toISOString()).toBe("2026-12-06T22:45:00.000Z");
  });

  it("replaces a range's summary whole, and a window route by route", async () => {
    const db = await database();
    await storeSummary(db, "api", "staging", "24h", [row("a", 1, 10), row("b", 1, 10)], NOW);
    await storeSummary(db, "api", "staging", "24h", [row("c", 1, 10)], NOW);
    await storeSummary(db, "api", "production", "24h", [row("z", 1, 10)], NOW);
    const { rows: summaries } = await db.query<{ env: string; route: string }>("select env, route from console.speed_summaries order by env, route");
    expect(summaries).toEqual([{ env: "production", route: "z" }, { env: "staging", route: "c" }]);
    const at = lastWindow(NOW);
    await storeWindow(db, "web", "staging", at, [row("/", 3, 100)]);
    await storeWindow(db, "web", "staging", at, [row("/", 5, 200)]);
    const { rows: windows } = await db.query<{ calls: number; p95_ms: number }>("select calls, p95_ms from console.speed_windows");
    expect(windows).toEqual([{ calls: 5, p95_ms: 200 }]);
  });

  it("prunes windows older than 31 days", async () => {
    const db = await database();
    await storeWindow(db, "api", "staging", new Date(NOW.getTime() - 32 * 86_400_000), [row("old", 1, 1)]);
    await storeWindow(db, "api", "staging", new Date(NOW.getTime() - 30 * 86_400_000), [row("kept", 1, 1)]);
    expect(await pruneSpeed(db, NOW)).toBe(1);
    const { rows } = await db.query<{ route: string }>("select route from console.speed_windows");
    expect(rows).toEqual([{ route: "kept" }]);
  });
});

describe("a pass", () => {
  it("makes no request for a source whose key is not stored, and names the key", async () => {
    const db = await database();
    const { fetchImpl, asked } = provider(both);
    expect(await speedPass(db, { sentry: null, vercel: null }, { fetchImpl, now: () => NOW })).toBe(true);
    expect(asked).toHaveLength(0);
    const reads = await speedReads(db);
    expect(reads.map((read) => [read.source, read.env, read.ok, read.reason])).toEqual([
      ["api", "production", false, "SENTRY_API_TOKEN not stored"],
      ["api", "staging", false, "SENTRY_API_TOKEN not stored"],
      ["web", "production", false, "VERCEL_READ_TOKEN not stored"],
      ["web", "staging", false, "VERCEL_READ_TOKEN not stored"],
    ]);
    // Nothing changed the second time, so Health is not told again.
    expect(await speedPass(db, { sentry: null, vercel: null }, { fetchImpl, now: () => NOW })).toBe(false);
    const html = speedDataLine(reads, NOW);
    expect(html).toContain('<span class="mono">VERCEL_READ_TOKEN</span> not stored');
    expect(html).toContain('class="s idle"');
  });

  it("reads both sources only from sentry.io and api.vercel.com, and stores windows, summaries and the read", async () => {
    const db = await database();
    const { fetchImpl, asked } = provider(both);
    await speedPass(db, { sentry: "s-tok", vercel: "v-tok" }, { fetchImpl, now: () => NOW });
    expect(new Set(asked.map((one) => one.url.hostname))).toEqual(new Set(["sentry.io", "api.vercel.com"]));
    // Per environment: Sentry 2 × (window + 4 ranges), Vercel 3 × 4 ranges.
    expect(asked).toHaveLength(2 * (10 + 12));
    const { rows: summaries } = await db.query<{ n: number }>("select count(*)::int as n from console.speed_summaries where source = 'api' and env = 'staging' and range = '7d'");
    expect(summaries[0]?.n).toBe(5);
    const { rows: windows } = await db.query<{ source: string; at: Date }>("select distinct source, at from console.speed_windows where env = 'staging' order by source, at");
    expect(windows.map((one) => [one.source, new Date(one.at).toISOString()])).toEqual([
      ["api", "2026-12-06T22:45:00.000Z"],
      ["web", "2026-12-06T22:40:00.000Z"],
      ["web", "2026-12-06T22:45:00.000Z"],
    ]);
    const reads = await speedReads(db);
    expect(reads.every((read) => read.ok && read.reason === null)).toBe(true);
    expect(speedDataLine(reads, NOW)).toContain('class="s ok"');
  });

  it("keeps a refusal's status, never its body or the token, and stores no rows", async () => {
    const db = await database();
    const logs: string[] = [];
    const { fetchImpl } = provider((url) => (url.hostname === "sentry.io" ? json('{"detail":"secret-ish body"}', 401) : json("{}", 503)));
    await speedPass(db, { sentry: "s-tok", vercel: "v-tok" }, { fetchImpl, now: () => NOW, log: (line) => logs.push(line) });
    const reads = await speedReads(db);
    expect(reads.find((read) => read.source === "api")?.reason).toBe("Sentry refused the token (HTTP 401).");
    expect(reads.find((read) => read.source === "web")?.reason).toBe("Vercel answered HTTP 503.");
    const { rows } = await db.query<{ n: number }>("select (select count(*) from console.speed_windows)::int + (select count(*) from console.speed_summaries)::int as n");
    expect(rows[0]?.n).toBe(0);
    expect(logs.join("\n")).not.toMatch(/secret-ish|s-tok|v-tok/);
    const html = speedDataLine(reads, NOW);
    expect(html).toContain('class="s bad"');
    expect(html).toContain("Sentry refused the token (HTTP 401).");
  });

  it("refuses a redirect instead of following it with the token", async () => {
    const db = await database();
    const seen: RequestInit[] = [];
    const fetchImpl = (async (_input: string | URL, init: RequestInit = {}) => {
      seen.push(init);
      // What fetch does with `redirect: "error"` on a 3xx.
      if (init.redirect === "error") throw new TypeError("fetch failed: unexpected redirect");
      return json("{}", 302);
    }) as unknown as typeof fetch;
    await speedPass(db, { sentry: "s-tok", vercel: null }, { fetchImpl, now: () => NOW });
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((init) => init.redirect === "error")).toBe(true);
    expect((await speedReads(db)).find((read) => read.source === "api")?.reason).toBe("The provider did not answer.");
  });
});

describe("Health's line", () => {
  it("says not read yet before any pass, and behind when a read is old", () => {
    expect(speedDataLine([], NOW)).toContain("Not read yet");
    const old = new Date(NOW.getTime() - 20 * 60_000);
    const html = speedDataLine(
      [
        { source: "api", env: "staging", at: old, ok: true, reason: null },
        { source: "api", env: "production", at: NOW, ok: true, reason: null },
        { source: "web", env: "staging", at: NOW, ok: true, reason: null },
        { source: "web", env: "production", at: NOW, ok: true, reason: null },
      ],
      NOW,
    );
    expect(html).toContain('class="s wt"');
    expect(html).toContain("API (Sentry) behind, read");
  });
});
