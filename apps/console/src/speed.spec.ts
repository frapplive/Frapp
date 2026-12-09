import { readFileSync } from "node:fs";

import { afterEach, describe, expect, it } from "vitest";

import type { Db } from "./db.js";
import { speedDataLine as speedDataLineData } from "./http/health-lines.js";
import { shown } from "./testing/lines.js";

const speedDataLine = (...args: Parameters<typeof speedDataLineData>) => shown(speedDataLineData(...args));
import {
  lastWindow,
  oneAtATime,
  pruneSpeed,
  MEMBER_PROJECTS,
  NOTHING_TIMED,
  readMembers,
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
import { loadVercelToken } from "./secrets.js";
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

/** What members wait for, as Sentry answers it: one row per op asked for. */
const membersAnswer = (url: URL) =>
  json(JSON.stringify({ data: (/\[(.*)\]/.exec(url.searchParams.get("query") ?? "")?.[1] ?? "").split(",").map((op, n) => ({ "span.op": op, "count()": 40 + n, "p50(span.duration)": 1_300.4, "p95(span.duration)": 4_600 })) }));
/** Sentry answers the timing read with the 24h fixture, the 5xx read with its own, and the members' read with `membersAnswer`. */
const sentryAnswers = (url: URL) =>
  url.searchParams.get("query")?.includes("span.op:") ? membersAnswer(url) : json(fixture(url.searchParams.get("query")?.includes("5*") ? "sentry-staging-5xx" : "sentry-staging-24h"));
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

  it("keeps one row per route when two names trim or cut to the same one, so the store never names a route twice", async () => {
    const long = `GET /${"x".repeat(250)}`;
    const rows = sentryRows({ data: [{ transaction: `${long}a`, "count()": 5 }, { transaction: `${long}b`, "count()": 3 }, { transaction: " GET /a ", "count()": 2 }, { transaction: "GET /a", "count()": 1 }] });
    expect(rows.map((row) => [row.route.length, row.calls])).toEqual([[200, 5], [6, 2]]);
    const db = await database();
    await storeWindow(db, "api", "staging", lastWindow(NOW), rows.map((row) => ({ ...row, failed: 0 })));
    await storeSummary(db, "api", "staging", "1h", rows.map((row) => ({ ...row, failed: 0 })), NOW);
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
    // Every call gives up after 10 seconds.
    expect(asked.every((one) => one.init.signal instanceof AbortSignal)).toBe(true);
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

  it("reads each route's cold starts with the 24 hours, and a refusal of that one query leaves them unknown, not the read failed", async () => {
    const cold = { data: [], summary: [{ route: "/", function_start_type: "cold", vercel_function_invocation_count_sum: 6 }, { route: "/", function_start_type: "warm", vercel_function_invocation_count_sum: 3 }] };
    const answers = (refuse: boolean) => (url: URL, body: Record<string, unknown> | null) =>
      (body?.groupBy as string[] | undefined)?.includes("function_start_type") ? (refuse ? json("{}", 400) : json(JSON.stringify(cold))) : vercelAnswers(url, body);
    const read = provider(answers(false));
    const { summary } = await readVercel("tok", "staging", "24h", NOW, read.fetchImpl);
    expect(read.asked).toHaveLength(4);
    expect(summary.find((row) => row.route === "/")?.cold).toBe(6);
    // A route the answer leaves out is unknown, never 0%.
    expect(summary.find((row) => row.route === "/events")?.cold).toBeNull();
    const refused = await readVercel("tok", "staging", "24h", NOW, provider(answers(true)).fetchImpl);
    expect(refused.summary.find((row) => row.route === "/")).toMatchObject({ calls: 9, p50Ms: 41 });
    expect(refused.summary.find((row) => row.route === "/")?.cold).toBeUndefined();
    // Only the 24 hours ask.
    const hour = provider(answers(false));
    await readVercel("tok", "staging", "1h", NOW, hour.fetchImpl);
    expect(hour.asked).toHaveLength(3);
  });

  it("filters by the environment's hostname and merges calls, 5xx, p50 and p95 by route and bucket", async () => {
    const { fetchImpl, asked } = provider(vercelAnswers);
    const { summary, buckets } = await readVercel("tok", "staging", "1h", NOW, fetchImpl);
    expect(asked).toHaveLength(3);
    const first = JSON.parse(String(asked[0]?.init.body)) as Record<string, unknown>;
    expect(asked[0]?.url.toString()).toBe("https://api.vercel.com/v2/observability/query?teamId=team_j9XLIANou5EpvALrr4bM9Nee");
    expect(first).toMatchObject({ filter: `request_hostname eq '${WEB_HOSTS.staging}'`, groupBy: ["route", "http_status"], granularity: { minutes: 5 }, endTime: "2026-12-06T22:50:00.000Z", startTime: "2026-12-06T21:50:00.000Z" });
    expect(asked.every((one) => one.init.redirect === "error")).toBe(true);
    // The body is the shared one the Connect dialog's test call sends too (connections.ts), byte for byte as before #7401.
    expect(String(asked[0]?.init.body)).toBe(
      '{"metric":"vercel.function_invocation.count","aggregation":"sum","scope":{"type":"project","ownerId":"team_j9XLIANou5EpvALrr4bM9Nee","projectIds":["prj_xkn32taKrJCgYRZoN6pZRfGfPT9T"]},"filter":"request_hostname eq \'app.staging.frapp.live\'","groupBy":["route","http_status"],"startTime":"2026-12-06T21:50:00.000Z","endTime":"2026-12-06T22:50:00.000Z","granularity":{"minutes":5},"limit":100}',
    );
    expect(summary).toEqual(
      expect.arrayContaining([
        { route: "/", calls: 9, p50Ms: 41, p95Ms: 852, failed: 0 },
        // A 404 counts as a call, never as failed: only 5xx is the app broken.
        { route: "/events", calls: 11, p50Ms: 120, p95Ms: 218, failed: 1 },
      ]),
    );
    expect(asked.every((one) => one.init.signal instanceof AbortSignal)).toBe(true);
    expect(buckets.get("2026-12-06T22:40:00.000Z")).toEqual(expect.arrayContaining([{ route: "/events", calls: 9, p50Ms: 120, p95Ms: 218, failed: 1 }]));
    // A route with no counted call in a bucket is left out of it.
    expect(buckets.get("2026-12-06T22:45:00.000Z")).toEqual(expect.arrayContaining([{ route: "/events", calls: 2, p50Ms: null, p95Ms: null, failed: 0 }]));
  });
});

describe("reading what members wait for", () => {
  it("asks Sentry for the app's page-load and screen-change transactions in one environment, and keeps only those ops", async () => {
    const { fetchImpl, asked } = provider(() =>
      json(JSON.stringify({ data: [{ "span.op": "ui.load", "count()": 60, "p50(span.duration)": 1_312.6, "p95(span.duration)": 4_600 }, { "span.op": "http.client", "count()": 9, "p50(span.duration)": 1 }, { "span.op": "navigation", "count()": "12", "p50(span.duration)": null }] })),
    );
    const rows = await readMembers("s-tok", "members-mobile", "staging", "7d", fetchImpl);
    expect(rows).toEqual([
      { route: "ui.load", calls: 60, p50Ms: 1_313, p95Ms: 4_600, failed: 0 },
      { route: "navigation", calls: 12, p50Ms: null, p95Ms: null, failed: 0 },
    ]);
    const [{ url, init }] = asked as [Asked];
    expect(url.origin + url.pathname).toBe("https://sentry.io/api/0/organizations/frapp-live/events/");
    expect(Object.fromEntries([...url.searchParams].filter(([name]) => name !== "field"))).toEqual({
      dataset: "spans",
      project: MEMBER_PROJECTS["members-mobile"].project,
      environment: "staging",
      query: "is_transaction:true span.op:[ui.load,navigation]",
      sort: "-count()",
      per_page: "2",
      statsPeriod: "7d",
      referrer: "frapp-console.speed",
    });
    expect(url.searchParams.getAll("field")).toEqual(["span.op", "count()", "p50(span.duration)", "p95(span.duration)"]);
    expect(init.redirect).toBe("error");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer s-tok");
    expect(MEMBER_PROJECTS["members-web"]).toEqual({ project: "4511920505225216", ops: ["pageload", "navigation"] });
  });

  it("refuses an answer that is not a success or has no rows, naming only the status", async () => {
    await expect(readMembers("s-tok", "members-web", "production", "24h", provider(() => json("{}", 403)).fetchImpl)).rejects.toThrow(/403/);
    await expect(readMembers("s-tok", "members-web", "production", "24h", provider(() => json("{}")).fetchImpl)).rejects.toThrow("Sentry's answer had no rows.");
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
      // What members wait for is read with the API's key, so it names that one.
      ["members", "production", false, "SENTRY_API_TOKEN not stored"],
      ["members", "staging", false, "SENTRY_API_TOKEN not stored"],
      ["web", "production", false, "VERCEL_READ_TOKEN not stored"],
      ["web", "staging", false, "VERCEL_READ_TOKEN not stored"],
    ]);
    // Nothing changed the second time, so Health is not told again.
    expect(await speedPass(db, { sentry: null, vercel: null }, { fetchImpl, now: () => NOW })).toBe(false);
    const html = speedDataLine(reads, NOW);
    expect(html).toContain('VERCEL_READ_TOKEN not stored');
    expect(html).toContain("[idle]");
    // Each source whose key is not stored carries its press, when one is given (the owner's); none otherwise.
    const press = (source: string) => [{ label: `Connect ${source}`, href: `/health/connect?provider=${source}&step=1`, outside: false }];
    expect(speedDataLineData(reads, NOW, press).actions.map((action) => action.label)).toEqual(["Connect api", "Connect web"]);
    expect(speedDataLineData(reads, NOW).actions).toEqual([]);
  });

  it("reads both sources only from sentry.io and api.vercel.com, and stores windows, summaries and the read", async () => {
    const db = await database();
    const { fetchImpl, asked } = provider(both);
    await speedPass(db, { sentry: "s-tok", vercel: "v-tok" }, { fetchImpl, now: () => NOW });
    expect(new Set(asked.map((one) => one.url.hostname))).toEqual(new Set(["sentry.io", "api.vercel.com"]));
    // Per environment: Sentry 2 × (3 windows + 4 ranges) and the members' 2 apps × 2 ranges; Vercel 3 × 4 ranges and the 24 hours' cold starts.
    expect(asked).toHaveLength(2 * (14 + 4 + 12 + 1));
    const { rows: members } = await db.query<{ source: string; range: string; route: string; calls: number; p50_ms: number }>(
      "select source, range, route, calls, p50_ms from console.speed_summaries where source like 'members-%' and env = 'staging' and range = '24h' order by source, route",
    );
    expect(members.map((row) => [row.source, row.route, row.calls, row.p50_ms])).toEqual([
      ["members-mobile", "navigation", 41, 1_300],
      ["members-mobile", "ui.load", 40, 1_300],
      ["members-web", "navigation", 41, 1_300],
      ["members-web", "pageload", 40, 1_300],
    ]);
    const { rows: summaries } = await db.query<{ n: number }>("select count(*)::int as n from console.speed_summaries where source = 'api' and env = 'staging' and range = '7d'");
    expect(summaries[0]?.n).toBe(5);
    const { rows: windows } = await db.query<{ source: string; at: Date }>("select distinct source, at from console.speed_windows where env = 'staging' order by source, at");
    // The API's last three windows; the web's closed buckets of the last hour, never the open 22:50 one.
    expect(windows.map((one) => [one.source, new Date(one.at).toISOString()])).toEqual([
      ["api", "2026-12-06T22:35:00.000Z"],
      ["api", "2026-12-06T22:40:00.000Z"],
      ["api", "2026-12-06T22:45:00.000Z"],
      ["web", "2026-12-06T22:40:00.000Z"],
      ["web", "2026-12-06T22:45:00.000Z"],
    ]);
    const reads = await speedReads(db);
    expect(reads.every((read) => read.ok && read.reason === null)).toBe(true);
    expect(speedDataLine(reads, NOW)).toContain("[ok]");
    // Five minutes on, only the last hour is due: Sentry 2 × (3 windows + 1h), Vercel 3 × 1h, per environment; the members' read waits.
    asked.length = 0;
    await speedPass(db, { sentry: "s-tok", vercel: "v-tok" }, { fetchImpl, now: () => new Date(NOW.getTime() + 300_000) });
    expect(asked).toHaveLength(2 * (8 + 3));
    // An hour on, every range is due again.
    asked.length = 0;
    await speedPass(db, { sentry: "s-tok", vercel: "v-tok" }, { fetchImpl, now: () => new Date(NOW.getTime() + 3_600_000) });
    expect(asked).toHaveLength(2 * (14 + 4 + 12 + 1));
  });

  it("waits out the members' refresh when Sentry timed nothing, instead of asking again every pass", async () => {
    const db = await database();
    const empty = (url: URL, body: Record<string, unknown> | null) => (url.searchParams.get("query")?.includes("span.op:") ? json('{"data":[]}') : both(url, body));
    const { fetchImpl, asked } = provider(empty);
    await speedPass(db, { sentry: "s-tok", vercel: "v-tok" }, { fetchImpl, now: () => NOW });
    const members = () => asked.filter((one) => one.url.searchParams.get("query")?.includes("span.op:")).length;
    expect(members()).toBe(2 * 4);
    asked.length = 0;
    await speedPass(db, { sentry: "s-tok", vercel: "v-tok" }, { fetchImpl, now: () => new Date(NOW.getTime() + 300_000) });
    expect(members()).toBe(0);
    // The row that says so has no times, so the Speed tab draws nothing from it.
    const { rows } = await db.query<{ route: string; p50_ms: number | null }>("select route, p50_ms from console.speed_summaries where source = 'members-web' and env = 'staging' and range = '24h'");
    expect(rows).toEqual([{ route: NOTHING_TIMED, p50_ms: null }]);
  });

  it("shows a failing members' read on Health's line as Members, not as the API", () => {
    const at = new Date(NOW.getTime() - 60_000);
    const reads = [
      { source: "api" as const, env: "staging" as const, at, ok: true, reason: null },
      { source: "web" as const, env: "staging" as const, at, ok: true, reason: null },
      { source: "members" as const, env: "staging" as const, at, ok: false, reason: "Sentry answered HTTP 403" },
    ];
    const line = speedDataLine(reads, NOW);
    expect(line).toContain("[bad]");
    expect(line).toContain("Members (Sentry) failing in staging: Sentry answered HTTP 403");
    expect(line).toContain("API (Sentry) read");
  });

  it("stores nothing for a source when a read part way fails, leaving the last whole pass's figures", async () => {
    const db = await database();
    await storeSummary(db, "api", "staging", "24h", [{ route: "kept", calls: 1, p50Ms: 1, p95Ms: 1, failed: 0 }], new Date(NOW.getTime() - 86_400_000));
    let sentryCalls = 0;
    const { fetchImpl } = provider((url) => (++sentryCalls > 8 ? json("{}", 429) : sentryAnswers(url)));
    await speedPass(db, { sentry: "s-tok", vercel: null }, { fetchImpl, now: () => NOW });
    const { rows } = await db.query<{ route: string }>("select route from console.speed_summaries where env = 'staging'");
    expect(rows).toEqual([{ route: "kept" }]);
    const { rows: windows } = await db.query<{ n: number }>("select count(*)::int as n from console.speed_windows where env = 'staging'");
    expect(windows[0]?.n).toBe(0);
    expect((await speedReads(db)).find((read) => read.source === "api" && read.env === "staging")?.reason).toBe("Sentry's rate limit is used up (HTTP 429).");
  });

  it("says a key could not be read, in red, rather than that it is not stored", async () => {
    const db = await database();
    const { fetchImpl, asked } = provider(both);
    await speedPass(db, { sentry: null, vercel: null, blocked: { web: "Secret Manager answered HTTP 403 for VERCEL_READ_TOKEN in frapp-console." } }, { fetchImpl, now: () => NOW });
    expect(asked).toHaveLength(0);
    const reads = await speedReads(db);
    expect(reads.find((read) => read.source === "web")?.reason).toBe("Can't read VERCEL_READ_TOKEN: Secret Manager answered HTTP 403 for VERCEL_READ_TOKEN in frapp-console.");
    const html = speedDataLine(reads, NOW);
    expect(html).toContain("[bad]");
    expect(html).toContain("API (Sentry) not reading");
    // A key Secret Manager would not give is still mended by connecting one on Health: the web source carries its press.
    const press = (source: string) => [{ label: `Connect ${source}`, href: `/health/connect?provider=${source}&step=1`, outside: false }];
    expect(speedDataLineData(reads, NOW, press).actions.map((action) => action.label)).toEqual(["Connect api", "Connect web"]);
  });

  it("calls a store's failure the console's own, and keeps its error in the log only", async () => {
    const db = await database();
    const logs: string[] = [];
    const { fetchImpl } = provider(both);
    const failing = { ...db, query: (async (text: string, values?: unknown[]) => (/insert into console\.speed_windows/.test(text) ? Promise.reject(new Error("duplicate key value")) : db.query(text, values))) as Db["query"] };
    await speedPass(failing, { sentry: "s-tok", vercel: null }, { fetchImpl, now: () => NOW, log: (line) => logs.push(line) });
    expect((await speedReads(db)).find((read) => read.source === "api")?.reason).toBe("The console could not store what it read.");
    expect(logs.join("\n")).toContain("duplicate key value");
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
    expect(html).toContain("[bad]");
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
    expect(html).toContain("[wt]");
    expect(html).toContain("API (Sentry) behind, read");
  });
});

describe("the Vercel token", () => {
  const local = { DATABASE_URL: "postgres://localhost/console", SUPABASE_PUBLISHABLE_KEY: "sb" };
  const offline = (() => Promise.reject(new Error("a developer's machine is never sent to Google"))) as typeof fetch;

  it("comes from the environment on a developer's machine, and is none when unset or empty", async () => {
    expect(await loadVercelToken({ projectId: "p", env: local, fetchImpl: offline })).toBeNull();
    expect(await loadVercelToken({ projectId: "p", env: { ...local, VERCEL_READ_TOKEN: "" }, fetchImpl: offline })).toBeNull();
    expect(await loadVercelToken({ projectId: "p", env: { ...local, VERCEL_READ_TOKEN: "v" }, fetchImpl: offline })).toBe("v");
  });

  it("comes from Secret Manager on the machine, reads as none when missing, and throws when Secret Manager fails", async () => {
    const secretManager = (status: number) =>
      ((input: string | URL | Request) => {
        const url = String(input);
        if (url.startsWith("http://metadata")) return Promise.resolve(Response.json({ access_token: "t" }));
        if (!url.includes("/secrets/VERCEL_READ_TOKEN/")) return Promise.resolve(new Response("{}", { status: 404 }));
        if (status !== 200) return Promise.resolve(new Response("{}", { status }));
        return Promise.resolve(Response.json({ payload: { data: Buffer.from("the-token").toString("base64") } }));
      }) as typeof fetch;
    expect(await loadVercelToken({ projectId: "p", env: {}, fetchImpl: secretManager(200) })).toBe("the-token");
    expect(await loadVercelToken({ projectId: "p", env: {}, fetchImpl: secretManager(404) })).toBeNull();
    await expect(loadVercelToken({ projectId: "p", env: {}, fetchImpl: secretManager(403) })).rejects.toThrow("Secret Manager answered HTTP 403 for VERCEL_READ_TOKEN");
  });
});

describe("passes, one at a time", () => {
  it("skips the mark while a pass runs, and runs once more for a key change asked for meanwhile", async () => {
    let runs = 0;
    let finish: () => void = () => {};
    const passes = oneAtATime(
      () =>
        new Promise<void>((resolve) => {
          runs += 1;
          finish = resolve;
        }),
    );
    const first = passes.tick();
    expect(runs).toBe(1);
    // The five-minute mark while it runs: skipped.
    await passes.tick();
    expect(runs).toBe(1);
    // A Vercel key kept meanwhile (twice): one more pass, once the first ends.
    passes.now();
    passes.now();
    expect(runs).toBe(1);
    finish();
    await first;
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(runs).toBe(2);
    finish();
    await new Promise((resolve) => setTimeout(resolve, 0));
    // Nothing running: a key change starts a pass at once.
    passes.now();
    expect(runs).toBe(3);
    finish();
  });

  it("is started at once by a Vercel key change alone (main.ts)", () => {
    // main.ts runs only on the machine, so its wiring is read as text, as restart.spec.ts reads its order.
    const main = readFileSync(new URL("./main.ts", import.meta.url), "utf8");
    expect(main).toMatch(/connectionsChanged: \(provider\) => \{\s*sentryLookedAt = -Infinity;\s*if \(provider === "vercel"\) speedNow\(\);/);
    expect(main).toMatch(/speedNow = speedPasses\.now;/);
  });
});
