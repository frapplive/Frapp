import { generateKeyPairSync, sign, type KeyObject } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import {
  BadReport,
  INGEST_API_SPEED,
  parseReport,
  pruneApiSpeed,
  quantileOf,
  readApiRecord,
  RUNTIME_ACCOUNTS,
  speedBucket,
  storeReport,
  SPEED_BUCKETS,
  bucketBounds,
} from "./api-speed.js";
import type { Db } from "./db.js";
import { CERTS_URL, googleIdentity } from "./google-identity.js";
import { start, testDatabase, type Running } from "./testing/harness.js";

/** The API's own speed record (#7512): the report's check, the hours it adds into, the page's read and the ingest door. */

const open: Db[] = [];
const running: Running[] = [];
afterEach(async () => {
  await Promise.all(running.splice(0).map((one) => one.stop()));
  await Promise.all(open.splice(0).map((db) => db.close()));
});

const NOW = new Date("2026-12-13T15:30:20Z");
const minuteAgo = (n: number) => new Date(Date.UTC(2026, 11, 13, 15, 30 - n)).toISOString();

/** A route's minute as the recorder sends it, its calls all 2xx unless said. */
function route(name: string, times: number[], extra: Partial<Record<string, unknown>> = {}) {
  const counts = new Array<number>(SPEED_BUCKETS).fill(0);
  for (const ms of times) counts[speedBucket(ms)] = (counts[speedBucket(ms)] ?? 0) + 1;
  const sparse = counts.flatMap((count, index) => (count ? [index, count] : []));
  const total = times.reduce((sum, ms) => sum + ms, 0);
  return {
    route: name,
    calls: [times.length, 0, 0, 0],
    counts: sparse,
    totalMs: total,
    waitMs: 0,
    checksMs: total * 0.2,
    dbMs: total * 0.5,
    codeMs: total * 0.3,
    dbCalls: times.length * 3,
    authCalls: 0,
    storageCalls: 0,
    otherCalls: 0,
    heldHits: times.length,
    heldMisses: 0,
    ...extra,
  };
}

function report(minutes: unknown[], env = "staging", instance = "0a1b2c3d") {
  return { v: 1, env, instance, revision: "frapp-api-00042-abc", minutes };
}

describe("the time buckets", () => {
  // The API's speed-buckets.spec.ts checks this same vector: neither side can change alone.
  const SHARED_VECTOR: [number, number][] = [
    [0, 0],
    [0.4, 0],
    [1, 1],
    [1.5, 5],
    [2, 9],
    [10, 27],
    [37, 42],
    [100, 54],
    [250, 64],
    [1000, 80],
    [60_000, 127],
    [Number.NaN, 0],
  ];
  it.each(SHARED_VECTOR)("puts %p ms in bucket %p, as the API does", (ms, bucket) => {
    expect(speedBucket(ms)).toBe(bucket);
  });

  it("reads a quantile inside its bucket", () => {
    const [low, high] = bucketBounds(54);
    const median = quantileOf([54, 2], 0.5) as number;
    expect(median).toBeGreaterThanOrEqual(low);
    expect(median).toBeLessThan(high);
    expect(quantileOf([], 0.5)).toBeNull();
  });
});

describe("the runtime accounts", () => {
  it("are the ones .github/environments.json gives the API in each environment", () => {
    const file = JSON.parse(readFileSync(join(import.meta.dirname, "..", "..", "..", ".github", "environments.json"), "utf8")) as {
      environments: Record<string, { cloudRun: { projectId: string } }>;
    };
    for (const env of ["staging", "production"] as const) {
      // scripts/ci/lib/environments.mjs `cloudRunRuntime`.
      expect(RUNTIME_ACCOUNTS[env]).toBe(`frapp-api-runtime@${file.environments[env]?.cloudRun.projectId}.iam.gserviceaccount.com`);
    }
  });
});

describe("a report's check", () => {
  const good = () => report([{ at: minuteAgo(1), cold: false, routes: [route("GET /v1/bootstrap", [40, 60])], callers: [] }]);

  it("takes what the recorder sends", () => {
    const parsed = parseReport(good(), NOW);
    expect(parsed.env).toBe("staging");
    expect(parsed.minutes[0]?.routes[0]?.calls).toEqual([2, 0, 0, 0]);
  });

  it.each([
    ["another version", { ...good(), v: 2 }],
    ["an unknown environment", { ...good(), env: "local" }],
    ["an instance that is not 8 hex digits", { ...good(), instance: "../etc" }],
    ["a minute off its mark", report([{ at: "2026-12-13T15:29:30.000Z", cold: false, routes: [], callers: [] }])],
    ["a minute twice", report([{ at: minuteAgo(1), cold: false, routes: [], callers: [] }, { at: minuteAgo(1), cold: false, routes: [], callers: [] }])],
    ["buckets that disagree with the calls", report([{ at: minuteAgo(1), cold: false, routes: [route("GET /x", [5], { calls: [2, 0, 0, 0] })], callers: [] }])],
    ["buckets out of order", report([{ at: minuteAgo(1), cold: false, routes: [route("GET /x", [5, 500], { counts: [72, 1, 20, 1] })], callers: [] }])],
    ["a bucket past the last", report([{ at: minuteAgo(1), cold: false, routes: [route("GET /x", [5], { counts: [128, 1] })], callers: [] }])],
    ["a negative time", report([{ at: minuteAgo(1), cold: false, routes: [route("GET /x", [5], { dbMs: -1 })], callers: [] }])],
    ["a route named twice", report([{ at: minuteAgo(1), cold: false, routes: [route("GET /x", [5]), route("GET /x", [6])], callers: [] }])],
    ["more hidden calls than calls", report([{ at: minuteAgo(1), cold: false, routes: [], callers: [{ route: "GET /x", app: "web", version: "abc1234", calls: 1, hidden: 2 }] }])],
  ])("refuses %s", (_, body) => {
    expect(() => parseReport(body, NOW)).toThrow(BadReport);
  });

  it("leaves out a minute older than a day or from the future, and keeps the rest", () => {
    const parsed = parseReport(
      report([
        { at: "2026-12-12T15:00:00.000Z", cold: false, routes: [route("GET /x", [5])], callers: [] },
        { at: minuteAgo(1), cold: false, routes: [route("GET /x", [5])], callers: [] },
        // 40 s ahead of this clock: inside the two clocks' drift.
        { at: "2026-12-13T15:31:00.000Z", cold: false, routes: [route("GET /x", [5])], callers: [] },
        { at: "2026-12-13T15:32:00.000Z", cold: false, routes: [route("GET /x", [5])], callers: [] },
      ]),
      NOW,
    );
    expect(parsed.minutes.map((one) => one.at.toISOString())).toEqual([minuteAgo(1), "2026-12-13T15:31:00.000Z"]);
    expect(parsed.skipped).toBe(2);
  });
});

describe("the record", () => {
  it("adds minutes into hours exactly, counts a minute sent twice once, and reads quantiles as the API would", async () => {
    const db = await testDatabase();
    open.push(db);
    const fast = [3, 4, 5, 8, 12, 15, 20];
    const slow = [40, 45, 90, 400, 1200];
    const first = parseReport(
      report([
        {
          at: minuteAgo(2),
          cold: true,
          routes: [route("GET /v1/bootstrap", fast), route("GET /v1/activity", [700])],
          callers: [
            { route: "GET /v1/bootstrap", app: "web", version: "abc1234", calls: 5, hidden: 3 },
            { route: "GET /v1/bootstrap", app: "mobile", version: "0.17.0", calls: 2, hidden: 0 },
            { route: "GET /v1/activity", app: "web", version: "abc1234", calls: 1, hidden: 0 },
          ],
        },
        {
          at: minuteAgo(1),
          cold: false,
          routes: [route("GET /v1/bootstrap", slow, { calls: [4, 0, 0, 1] })],
          callers: [{ route: "GET /v1/bootstrap", app: "web", version: "abc1234", calls: 5, hidden: 5 }],
        },
      ]),
      NOW,
    );
    expect(await storeReport(db, first)).toEqual({ added: 2, repeated: 0 });
    // The answer was lost and the API sent the second minute again with a third: only the third is added.
    const again = parseReport(
      report([
        { at: minuteAgo(1), cold: false, routes: [route("GET /v1/bootstrap", slow, { calls: [4, 0, 0, 1] })], callers: [] },
        { at: minuteAgo(0), cold: false, routes: [route("GET /v1/activity", [300])], callers: [] },
      ]),
      new Date(NOW.getTime() + 60_000),
    );
    expect(await storeReport(db, again)).toEqual({ added: 1, repeated: 1 });

    const record = await readApiRecord(db, "staging", "24h", NOW);
    expect(record.all).toEqual({ calls: 14, failed: 1, ms: expect.closeTo([...fast, ...slow, 700, 300].reduce((a, b) => a + b, 0), 6) });
    const bootstrap = record.routes.find((one) => one.route === "GET /v1/bootstrap");
    expect(bootstrap?.calls).toEqual([11, 0, 0, 1]);
    expect(bootstrap?.dbCalls).toBe(36);
    expect(bootstrap?.hidden).toBe(8);
    // The summed buckets read back exactly as the API's quantileOf reads the same counts.
    const counts = new Array<number>(SPEED_BUCKETS).fill(0);
    for (const ms of [...fast, ...slow]) counts[speedBucket(ms)] = (counts[speedBucket(ms)] ?? 0) + 1;
    const sparse = counts.flatMap((count, index) => (count ? [index, count] : []));
    expect(bootstrap?.medianMs).toBeCloseTo(quantileOf(sparse, 0.5) as number, 9);
    expect(bootstrap?.slowMs).toBeCloseTo(quantileOf(sparse, 0.95) as number, 9);
    // Most time first: bootstrap's 1,842 ms before activity's 1,000.
    expect(record.routes.map((one) => one.route)).toEqual(["GET /v1/bootstrap", "GET /v1/activity"]);
    expect(record.callers).toEqual([
      { app: "web", version: "abc1234", calls: 11, hidden: 8 },
      { app: "mobile", version: "0.17.0", calls: 2, hidden: 0 },
    ]);
    expect(record.starts).toBe(1);
    expect(record.lastAt?.toISOString()).toBe(minuteAgo(0));
    // Production has nothing: staging's report is staging's.
    expect((await readApiRecord(db, "production", "24h", NOW)).all.calls).toBe(0);
  });

  it("forgets minutes after 8 days and hours after 31", async () => {
    const db = await testDatabase();
    open.push(db);
    await storeReport(db, parseReport(report([{ at: minuteAgo(1), cold: false, routes: [route("GET /x", [5])], callers: [{ route: "GET /x", app: "web", version: "", calls: 1, hidden: 0 }] }]), NOW));
    expect(await pruneApiSpeed(db, new Date(NOW.getTime() + 7 * 86_400_000))).toBe(0);
    expect(await pruneApiSpeed(db, new Date(NOW.getTime() + 9 * 86_400_000))).toBe(1);
    expect(await pruneApiSpeed(db, new Date(NOW.getTime() + 32 * 86_400_000))).toBe(2);
  });

  it("keeps the hours only 8 days while the database is past its size guard", async () => {
    const db = await testDatabase();
    open.push(db);
    await storeReport(db, parseReport(report([{ at: minuteAgo(1), cold: false, routes: [route("GET /x", [5])], callers: [{ route: "GET /x", app: "web", version: "", calls: 1, hidden: 0 }] }]), NOW));
    // Minute, hour and caller all go at 9 days when the guard is crossed.
    expect(await pruneApiSpeed(db, new Date(NOW.getTime() + 9 * 86_400_000), 0)).toBe(3);
  });

  it("keeps an app's first versions apart in an hour and counts the rest as (other)", async () => {
    const db = await testDatabase();
    open.push(db);
    const callers = (from: number, to: number) =>
      Array.from({ length: to - from }, (_, i) => ({ route: "GET /x", app: "web", version: `v${from + i}`, calls: 1, hidden: 0 }));
    const store = (at: string, list: ReturnType<typeof callers>) =>
      storeReport(db, parseReport(report([{ at, cold: false, routes: [route("GET /x", list.map(() => 5))], callers: list }]), NOW));
    await store(minuteAgo(3), callers(0, 15));
    // Ten more in one minute: five get rows, five fold into (other); then a known version keeps its row.
    await store(minuteAgo(2), callers(15, 25));
    await store(minuteAgo(1), [...callers(3, 4), ...callers(30, 32)]);
    const { rows } = await db.query<{ versions: string }>("select count(*) as versions from console.api_speed_callers where app = 'web' and version <> '(other)'");
    expect(Number(rows[0]?.versions)).toBe(20);
    const { rows: other } = await db.query<{ calls: string }>("select calls from console.api_speed_callers where version = '(other)'");
    expect(Number(other[0]?.calls)).toBe(7);
    const { rows: known } = await db.query<{ calls: string }>("select calls from console.api_speed_callers where version = 'v3'");
    expect(Number(known[0]?.calls)).toBe(2);
  });
});

/** A Google-like signer: its key published at CERTS_URL, its tokens shaped as the metadata server's with format=full. */
function google() {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const jwk = { ...publicKey.export({ format: "jwk" }), kid: "key-1", alg: "RS256", use: "sig" };
  let reads = 0;
  const token = (claims: Record<string, unknown>, key: KeyObject = privateKey, kid = "key-1") => {
    const head = Buffer.from(JSON.stringify({ alg: "RS256", kid, typ: "JWT" })).toString("base64url");
    const body = Buffer.from(JSON.stringify(claims)).toString("base64url");
    return `${head}.${body}.${sign("RSA-SHA256", Buffer.from(`${head}.${body}`), key).toString("base64url")}`;
  };
  const certs = (url: URL) => {
    if (url.href !== CERTS_URL) return null;
    reads += 1;
    return new Response(JSON.stringify({ keys: [jwk] }), { headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=3600" } });
  };
  return { token, certs, reads: () => reads };
}

const claimsFor = (audience: string, email: string, now: Date) => ({
  iss: "https://accounts.google.com",
  aud: audience,
  azp: "1234",
  sub: "1234",
  email,
  email_verified: true,
  iat: Math.floor(now.getTime() / 1000) - 10,
  exp: Math.floor(now.getTime() / 1000) + 3590,
});

describe("the Google identity check", () => {
  const AUD = "https://console.frapp.live";
  const check = (signer: ReturnType<typeof google>, now = NOW) =>
    googleIdentity(AUD, ((input: string | URL | Request) => Promise.resolve(signer.certs(new URL(String(input))) ?? new Response("", { status: 404 }))) as typeof fetch, () => now);

  it("lets in Google's token for this console and names its account", async () => {
    const signer = google();
    const verify = check(signer);
    expect(await verify(signer.token(claimsFor(AUD, RUNTIME_ACCOUNTS.staging, NOW)))).toEqual({ identity: { email: RUNTIME_ACCOUNTS.staging } });
    // The keys are kept: a second token reads none.
    await verify(signer.token(claimsFor(AUD, RUNTIME_ACCOUNTS.staging, NOW)));
    expect(signer.reads()).toBe(1);
  });

  it.each([
    ["another audience", (claims: Record<string, unknown>) => ({ ...claims, aud: "https://elsewhere.example" })],
    ["another issuer", (claims: Record<string, unknown>) => ({ ...claims, iss: "https://evil.example" })],
    ["an expired token", (claims: Record<string, unknown>) => ({ ...claims, exp: Math.floor(NOW.getTime() / 1000) - 120 })],
    ["an unverified account", (claims: Record<string, unknown>) => ({ ...claims, email_verified: false })],
  ])("refuses %s", async (_, change) => {
    const signer = google();
    const result = await check(signer)(signer.token(change(claimsFor(AUD, RUNTIME_ACCOUNTS.staging, NOW))));
    expect(result).toHaveProperty("refused");
  });

  it("refuses a token signed with another key, and asks Google again for an unknown key at most once a minute", async () => {
    const signer = google();
    const verify = check(signer);
    const { privateKey: stranger } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    expect(await verify(signer.token(claimsFor(AUD, RUNTIME_ACCOUNTS.staging, NOW), stranger))).toEqual({ refused: "the signature" });
    expect(await verify(signer.token(claimsFor(AUD, RUNTIME_ACCOUNTS.staging, NOW), stranger, "made-up"))).toEqual({ refused: "an unknown signing key" });
    expect(await verify(signer.token(claimsFor(AUD, RUNTIME_ACCOUNTS.staging, NOW), stranger, "made-up-2"))).toEqual({ refused: "an unknown signing key" });
    expect(signer.reads()).toBe(1);
    expect(await verify("not.a.token")).toEqual({ refused: "not a token" });
    // A header or claims that decode to JSON's null are refused, not a crash.
    const nothing = Buffer.from("null").toString("base64url");
    expect(await verify(`${nothing}.${nothing}.x`)).toEqual({ refused: "not a Google token" });
  });

  it("keeps serving kept keys while Google cannot be read, and asks again at most once a minute", async () => {
    const signer = google();
    let clock = NOW;
    let down = false;
    let reads = 0;
    const verify = googleIdentity(
      AUD,
      ((input: string | URL | Request) => {
        reads += 1;
        if (down) return Promise.resolve(new Response("", { status: 503 }));
        return Promise.resolve(signer.certs(new URL(String(input))) ?? new Response("", { status: 404 }));
      }) as typeof fetch,
      () => clock,
    );
    expect(await verify(signer.token(claimsFor(AUD, RUNTIME_ACCOUNTS.staging, clock)))).toHaveProperty("identity");
    down = true;
    clock = new Date(NOW.getTime() + 2 * 3_600_000);
    expect(await verify(signer.token(claimsFor(AUD, RUNTIME_ACCOUNTS.staging, clock)))).toHaveProperty("identity");
    expect(await verify(signer.token(claimsFor(AUD, RUNTIME_ACCOUNTS.staging, clock)))).toHaveProperty("identity");
    expect(reads).toBe(2);
  });
});

describe(`POST ${INGEST_API_SPEED}`, () => {
  async function console_(signer: ReturnType<typeof google>) {
    const app = await start({ now: () => NOW, fetchFor: (url) => signer.certs(url) });
    running.push(app);
    return app;
  }
  const post = (app: Running, token: string | null, body: unknown) =>
    fetch(app.origin + INGEST_API_SPEED, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
    });
  const minute = () => report([{ at: minuteAgo(1), cold: false, routes: [route("GET /v1/bootstrap", [40, 60])], callers: [] }]);

  it("stores the staging API's report, sent with its own account's token", async () => {
    const signer = google();
    const app = await console_(signer);
    const response = await post(app, signer.token(claimsFor(app.origin, RUNTIME_ACCOUNTS.staging, NOW)), minute());
    expect(response.status).toBe(204);
    expect((await readApiRecord(app.db, "staging", "24h", NOW)).all.calls).toBe(2);
    expect(app.logs.some((line) => line.includes('"event":"api_speed_report"') && line.includes('"added":1'))).toBe(true);
  });

  it("refuses a report without a token, with a stranger's token, or for the other environment's account", async () => {
    const signer = google();
    const app = await console_(signer);
    expect((await post(app, null, minute())).status).toBe(401);
    expect((await post(app, signer.token(claimsFor(app.origin, RUNTIME_ACCOUNTS.staging, NOW), generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey), minute())).status).toBe(401);
    const stranger = await post(app, signer.token(claimsFor(app.origin, "someone@example.com", NOW)), minute());
    expect(stranger.status).toBe(403);
    // Refused before its body is read.
    expect(app.logs.some((line) => line.includes('"reason":"another account"') && !line.includes('"env"'))).toBe(true);
    // Staging's account cannot write production's record.
    expect((await post(app, signer.token(claimsFor(app.origin, RUNTIME_ACCOUNTS.staging, NOW)), { ...minute(), env: "production" })).status).toBe(403);
    expect((await post(app, signer.token(claimsFor(app.origin, RUNTIME_ACCOUNTS.staging, NOW)), { ...minute(), v: 9 })).status).toBe(400);
    expect((await readApiRecord(app.db, "staging", "24h", NOW)).all.calls).toBe(0);
    expect((await readApiRecord(app.db, "production", "24h", NOW)).all.calls).toBe(0);
    // Nothing logged carries the token.
    expect(app.logs.join("\n")).not.toMatch(/eyJ/);
  });
});
