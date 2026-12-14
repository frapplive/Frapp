import { readFileSync } from "node:fs";

import { afterEach, describe, expect, it } from "vitest";

import type { Db } from "./db.js";
import { upClass, upShare } from "./http/charts.js";
import { uptimeData } from "./http/health-data.js";
import type { HealthData, UptimeData } from "../web/routes.js";
import { OWNER, start, testDatabase, type Running } from "./testing/harness.js";
import { chipState, dueAt, GRANT_ISSUE, judged, judgedServing, noAnswer, probe, probePass, pruneUptime, REFUSED, RETRY_MS, revisionsToRead, STAGING_API_SERVICE, stripDays, TARGETS, uptimeView, type Target } from "./uptime.js";

const NOON = new Date("2026-12-06T17:00:00Z");
const open: Db[] = [];
let running: Running | undefined;
afterEach(async () => {
  await running?.stop();
  running = undefined;
  await Promise.all(open.splice(0).map((db) => db.close()));
});

async function database() {
  const db = await testDatabase();
  open.push(db);
  return db;
}

const target = (rule: Target["rule"], every = 1): Target => ({ key: "t", name: "T", url: "https://t.example/", every, rule });
const answer = (status: number, body = "") => (async () => new Response(status === 204 ? null : body, { status })) as unknown as typeof fetch;

describe("what counts as up", () => {
  it("is any 2xx for a plain target, and nothing else", () => {
    expect(judged("answers", 200, "")).toBe(true);
    expect(judged("answers", 204, "")).toBe(true);
    expect(judged("answers", 401, "")).toBe(false);
    expect(judged("answers", 503, "")).toBe(false);
  });

  it("is 200 with status ok for the API's readiness, not a degraded 200 or a body that isn't JSON", () => {
    expect(judged("ready", 200, '{"status":"ok"}')).toBe(true);
    expect(judged("ready", 200, '{"status":"degraded"}')).toBe(false);
    expect(judged("ready", 200, "<html>")).toBe(false);
    expect(judged("ready", 503, '{"status":"ok"}')).toBe(false);
  });

  it("judges staging web as any 2xx now it has no wall, and keeps the wall's rule for the staging landing site", () => {
    expect(TARGETS.find((one) => one.key === "web-staging")).toMatchObject({ rule: "answers", url: "https://app.staging.frapp.live/", every: 15 });
    expect(TARGETS.find((one) => one.key === "landing-staging")?.rule).toBe("behind-wall");
  });

  it("counts Vercel's sign-in wall as up only for a target behind it", () => {
    expect(judged("behind-wall", 401, "")).toBe(true);
    expect(judged("behind-wall", 200, "")).toBe(true);
    expect(judged("behind-wall", 500, "")).toBe(false);
  });
});

const PATH = "projects/cs-project-6vw9f5xp/locations/us-east4/services/frapp-api/revisions";
const latest = (percent: number) => ({ type: "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST", percent });
const named = (revision: string, percent: number, tag?: string) => ({ type: "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision, percent, ...(tag ? { tag } : {}) });
const service = ({ ready, created, state = "CONDITION_SUCCEEDED", traffic }: { ready: string; created: string; state?: string; traffic: object[] }) => ({
  terminalCondition: { state },
  latestReadyRevision: `${PATH}/${ready}`,
  latestCreatedRevision: `${PATH}/${created}`,
  trafficStatuses: traffic,
});
const revision = (state: string) => ({ conditions: [{ type: "Ready", state }] });

describe("the staging API mid-deploy (#7892)", () => {
  it("is up while a new revision is made and starting, the old one ready and taking all traffic", () => {
    // deploy-cloud-run.mjs pins traffic to the old revision by name before it makes the new one.
    const mid = service({ ready: "frapp-api-old", created: "frapp-api-new", state: "CONDITION_RECONCILING", traffic: [named("frapp-api-old", 100, "known-good")] });
    expect(revisionsToRead(mid)).toEqual([]);
    expect(judgedServing(mid, {})).toBe(true);
  });

  it("is up once the candidate is ready at 0% and the old one still serves, when the old one reads Ready", () => {
    const tagged = service({ ready: "frapp-api-new", created: "frapp-api-new", traffic: [named("frapp-api-old", 100, "known-good"), named("frapp-api-new", 0, "candidate")] });
    expect(revisionsToRead(tagged)).toEqual(["frapp-api-old"]);
    expect(judgedServing(tagged, { "frapp-api-old": revision("CONDITION_SUCCEEDED") })).toBe(true);
  });

  it("is up when a candidate failed at 0% and the old revision serves", () => {
    const failed = service({ ready: "frapp-api-old", created: "frapp-api-new", state: "CONDITION_FAILED", traffic: [named("frapp-api-old", 100, "known-good"), named("frapp-api-new", 0, "candidate")] });
    expect(judgedServing(failed, {})).toBe(true);
  });

  it("is down when a revision taking traffic is not ready, or traffic goes nowhere it can name", () => {
    const split = service({ ready: "frapp-api-new", created: "frapp-api-new", traffic: [named("frapp-api-old", 100)] });
    expect(judgedServing(split, { "frapp-api-old": revision("CONDITION_FAILED") })).toBe(false);
    expect(judgedServing(split, { "frapp-api-old": { conditions: [] } })).toBe(false);
    expect(judgedServing(split, {})).toBe(false);
    expect(judgedServing(service({ ready: "r", created: "r", traffic: [] }), {})).toBe(false);
    expect(judgedServing({ trafficStatuses: [latest(100)] }, {})).toBe(false);
    // One share of traffic it can't name makes the whole check down, even beside a named one that is ready.
    expect(judgedServing({ trafficStatuses: [latest(50), named("old", 50)] }, { old: revision("CONDITION_SUCCEEDED") })).toBe(false);
  });

  it("counts a serving read with no answer from Google as neither up nor down, and only a serving one", () => {
    for (const status of [REFUSED, 500, 503, null]) expect(noAnswer("serving", status)).toBe(true);
    for (const status of [200, 404, undefined]) expect(noAnswer("serving", status)).toBe(false);
    for (const status of [REFUSED, 503, null]) expect(noAnswer("ready", status)).toBe(false);
  });
});

describe("one check", () => {
  it("keeps the status and the round trip", async () => {
    let at = 0;
    const clock = () => (at += 120);
    const check = await probe(target("ready"), { fetchImpl: answer(200, '{"status":"ok"}'), now: () => NOON, clock });
    expect(check).toEqual({ target: "t", at: NOON, up: true, ms: 120, status: 200 });
  });

  it("is down with no status when the connection fails", async () => {
    const refused = (async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;
    const check = await probe(target("answers"), { fetchImpl: refused, now: () => NOON });
    expect(check.up).toBe(false);
    expect(check.status).toBeNull();
  });

  it("asks Cloud Run as the console for a serving target, and nobody's token for any other", async () => {
    const asked: { url: string; authorization: string | null; redirect?: RequestRedirect }[] = [];
    const fetchImpl = (async (url: string, init?: RequestInit) => {
      asked.push({ url, authorization: new Headers(init?.headers).get("authorization"), redirect: init?.redirect });
      return new Response(JSON.stringify(service({ ready: "r1", created: "r1", traffic: [latest(100)] })), { status: 200 });
    }) as unknown as typeof fetch;
    const staging = TARGETS.find((one) => one.rule === "serving") as Target;
    expect(await probe(staging, { fetchImpl, now: () => NOON, token: async () => "console-token" })).toMatchObject({ target: "api-staging", up: true, status: 200 });
    await probe(target("answers"), { fetchImpl, now: () => NOON, token: async () => "console-token" });
    // A site's redirect is followed to the page a member lands on; Cloud Run's, with the console's token, never.
    expect(asked).toEqual([
      { url: STAGING_API_SERVICE, authorization: "Bearer console-token", redirect: "error" },
      { url: "https://t.example/", authorization: null, redirect: "follow" },
    ]);
  });

  it("reads a revision taking traffic that isn't the latest ready one, mid-deploy, and is up while it is Ready", async () => {
    const asked: string[] = [];
    const fetchImpl = (async (url: string) => {
      asked.push(url);
      if (url === STAGING_API_SERVICE) {
        return new Response(JSON.stringify(service({ ready: "frapp-api-new", created: "frapp-api-new", state: "CONDITION_RECONCILING", traffic: [named("frapp-api-old", 100), named("frapp-api-new", 0, "candidate")] })), { status: 200 });
      }
      return new Response(JSON.stringify(revision("CONDITION_SUCCEEDED")), { status: 200 });
    }) as unknown as typeof fetch;
    const staging = TARGETS.find((one) => one.rule === "serving") as Target;
    expect(await probe(staging, { fetchImpl, now: () => NOON, token: async () => "t" })).toMatchObject({ up: true, status: 200 });
    expect(asked).toEqual([STAGING_API_SERVICE, `${STAGING_API_SERVICE}/revisions/frapp-api-old`]);
  });

  it("asks Google once more after a 5xx, judges the second answer, and keeps Google's 5xx when it fails twice", async () => {
    const staging = TARGETS.find((one) => one.rule === "serving") as Target;
    const waits: number[] = [];
    const wait = async (ms: number) => void waits.push(ms);
    const answers = (...statuses: number[]) => {
      const left = [...statuses];
      return (async () => {
        const status = left.shift() ?? 500;
        return new Response(status === 200 ? JSON.stringify(service({ ready: "r1", created: "r2", state: "CONDITION_RECONCILING", traffic: [latest(100)] })) : "", { status });
      }) as unknown as typeof fetch;
    };
    // The time is the kept answer's round trip, not the wait or the failed try: Google's hiccup doesn't make the chip amber.
    let at = 0;
    const clock = () => (at += 100);
    expect(await probe(staging, { fetchImpl: answers(503, 200), now: () => NOON, token: async () => "t", wait, clock })).toEqual({ target: "api-staging", at: NOON, up: true, status: 200, ms: 100 });
    expect(waits).toEqual([RETRY_MS]);
    expect(await probe(staging, { fetchImpl: answers(503, 503), now: () => NOON, token: async () => "t", wait })).toMatchObject({ up: false, status: 503 });
    // No answer at all (a timeout, a refused connection) is asked again too.
    let tries = 0;
    const silentOnce = (async () => {
      tries += 1;
      if (tries === 1) throw new TypeError("fetch failed");
      return new Response(JSON.stringify(service({ ready: "r1", created: "r1", traffic: [latest(100)] })), { status: 200 });
    }) as unknown as typeof fetch;
    expect(await probe(staging, { fetchImpl: silentOnce, now: () => NOON, token: async () => "t", wait: async () => undefined })).toMatchObject({ up: true, status: 200 });
    expect(tries).toBe(2);
    // A refusal is an answer: not asked again.
    expect(await probe(staging, { fetchImpl: answers(REFUSED, 200), now: () => NOON, token: async () => "t", wait })).toMatchObject({ up: false, status: REFUSED });
    expect(waits).toEqual([RETRY_MS, RETRY_MS]);
  });

  it("stores a refused or failed revision read as the check's status, so it is Needs access or no answer, never down", async () => {
    const staging = TARGETS.find((one) => one.rule === "serving") as Target;
    for (const status of [REFUSED, 502]) {
      const fetchImpl = (async (url: string) =>
        url === STAGING_API_SERVICE ? new Response(JSON.stringify(service({ ready: "new", created: "new", traffic: [named("old", 100)] })), { status: 200 }) : new Response("", { status })) as unknown as typeof fetch;
      const check = await probe(staging, { fetchImpl, now: () => NOON, token: async () => "t", wait: async () => undefined });
      expect(check).toMatchObject({ up: false, status });
      expect(noAnswer("serving", check.status)).toBe(true);
    }
  });

  it("is down with no status when the console has no token to ask with", async () => {
    const staging = TARGETS.find((one) => one.rule === "serving") as Target;
    const check = await probe(staging, { fetchImpl: answer(200), now: () => NOON, token: () => Promise.reject(new Error("no metadata server")) });
    expect(check).toMatchObject({ up: false, status: null });
  });

  it("is down when no answer comes within the timeout", async () => {
    let signal: AbortSignal | undefined;
    const silent = ((_url: string, init?: RequestInit) => {
      signal = init?.signal ?? undefined;
      return new Promise((_resolve, reject) => init?.signal?.addEventListener("abort", () => reject(init.signal?.reason)));
    }) as unknown as typeof fetch;
    const pending = probe(target("answers"), { fetchImpl: silent, now: () => NOON });
    expect(signal).toBeDefined();
    (signal as AbortSignal & { dispatchEvent(event: Event): boolean }).dispatchEvent(new Event("abort"));
    const check = await pending;
    expect(check).toMatchObject({ up: false, status: null });
  });
});

describe("which targets are due", () => {
  it("is every one-minute target each minute, and a 15-minute one on the quarter hour", () => {
    expect(dueAt(new Date("2026-12-06T17:00:00Z")).map((one) => one.key)).toEqual(["console", "api", "web", "landing", "web-staging", "landing-staging", "api-staging"]);
    expect(dueAt(new Date("2026-12-06T17:01:20Z")).map((one) => one.key)).toEqual(["console", "api", "web", "landing"]);
    expect(dueAt(new Date("2026-12-06T17:05:00Z")).map((one) => one.key)).toEqual(["console", "api", "web", "landing", "api-staging"]);
    expect(dueAt(new Date("2026-12-06T17:15:00Z")).map((one) => one.key)).toContain("web-staging");
  });

  it("takes the nearest minute, so a timer a little early or late still lands on its quarter hour", () => {
    expect(dueAt(new Date("2026-12-06T17:14:59.900Z")).map((one) => one.key)).toContain("web-staging");
    expect(dueAt(new Date("2026-12-06T17:15:00.400Z")).map((one) => one.key)).toContain("web-staging");
  });

  it("never sends the staging API a request, which would keep it billed all day: Cloud Run's admin API is asked instead", () => {
    expect(TARGETS.some((one) => new URL(one.url).hostname === "api-staging.frapp.live")).toBe(false);
    expect(TARGETS.find((one) => one.name === "api-staging.frapp.live")).toMatchObject({ url: STAGING_API_SERVICE, rule: "serving", every: 5 });
  });

  it("names every row by its domain, and keeps the keys the 30 days of rows were stored under", () => {
    expect(TARGETS.map((one) => one.name)).toEqual(["console.frapp.live", "api.frapp.live", "app.frapp.live", "frapp.live", "app.staging.frapp.live", "staging.frapp.live", "api-staging.frapp.live"]);
    for (const key of ["console", "api", "web", "web-staging"]) expect(TARGETS.map((one) => one.key)).toContain(key);
  });
});

describe("the chip", () => {
  const ago = (minutes: number, up = true, ms = 100) => ({ at: new Date(NOON.getTime() - minutes * 60_000), up, ms });

  it("is green when the last checks were up and quick", () => {
    expect(chipState([ago(0), ago(1), ago(2)], 1, NOON)).toBe("up");
  });

  it("is amber for a slow answer or a single miss", () => {
    expect(chipState([ago(0, true, 1_500), ago(1)], 1, NOON)).toBe("warn");
    expect(chipState([ago(0, false), ago(1), ago(2)], 1, NOON)).toBe("warn");
    expect(chipState([ago(0), ago(1, false), ago(2)], 1, NOON)).toBe("warn");
  });

  it("is red when the last three all missed", () => {
    expect(chipState([ago(0, false), ago(1, false), ago(2, false)], 1, NOON)).toBe("down");
  });

  it("needs access when Google refused the console's read of a serving target, and only then", () => {
    const refused = { at: new Date(NOON.getTime() - 60_000), up: false, ms: 80, status: REFUSED };
    expect(chipState([refused], 5, NOON, "serving")).toBe("access");
    expect(chipState([refused, refused, refused], 1, NOON, "answers")).toBe("down");
  });

  it("skips Google's 5xx and unanswered reads of a serving target, and is grey with nothing else", () => {
    const at = (minutes: number) => new Date(NOON.getTime() - minutes * 60_000);
    expect(chipState([{ at: at(0), up: false, ms: 5_100, status: 503 }, { at: at(5), up: true, ms: 90, status: 200 }], 5, NOON, "serving")).toBe("up");
    expect(chipState([{ at: at(0), up: false, ms: 10_000, status: null }], 5, NOON, "serving")).toBe("none");
    // Any other target's 503 is a miss.
    expect(chipState([{ at: at(0), up: false, ms: 80, status: 503 }, { at: at(1), up: true, ms: 90, status: 200 }], 1, NOON, "answers")).toBe("warn");
  });

  it("counts an older refused read as no check at all, so the first good read after the grant is green", () => {
    const at = (minutes: number) => new Date(NOON.getTime() - minutes * 60_000);
    const refused = (minutes: number) => ({ at: at(minutes), up: false, ms: 80, status: REFUSED });
    expect(chipState([{ at: at(0), up: true, ms: 90, status: 200 }, refused(5), refused(10)], 5, NOON, "serving")).toBe("up");
    // One real miss behind refusals is one miss: amber, not down.
    expect(chipState([{ at: at(0), up: false, ms: 90, status: 200 }, refused(5), refused(10)], 5, NOON, "serving")).toBe("warn");
  });

  it("is grey with no checks, or none recent for its cadence", () => {
    expect(chipState([], 1, NOON)).toBe("none");
    expect(chipState([ago(10)], 1, NOON)).toBe("none");
    // A 15-minute target checked 20 minutes ago is still current.
    expect(chipState([ago(20)], 15, NOON)).toBe("up");
  });
});

describe("the strip's days", () => {
  it("are 30 UTC days ending today", () => {
    const days = stripDays(NOON);
    expect(days).toHaveLength(30);
    expect(days.at(-1)).toBe("2026-12-06");
    expect(days[0]).toBe("2026-11-07");
  });
});

describe("stored checks", () => {
  const passAt = (db: Db, iso: string, fetchImpl: typeof fetch) => probePass(db, { fetchImpl, now: () => new Date(iso) });

  it("are one row per due target, bucketed by UTC day across midnight", async () => {
    const db = await database();
    const ok = (async (url: string) => new Response(url.includes("/health/ready") ? '{"status":"ok"}' : "ok", { status: 200 })) as unknown as typeof fetch;
    expect(await passAt(db, "2026-12-05T23:59:00Z", ok)).toHaveLength(4);
    expect(await passAt(db, "2026-12-06T00:00:00Z", ok)).toHaveLength(7);
    const down = answer(503);
    await passAt(db, "2026-12-06T00:01:00Z", down);

    const view = await uptimeView(db, new Date("2026-12-06T00:02:00Z"));
    const api = view.find((row) => row.target.key === "api");
    expect(api?.days.at(-2)).toEqual({ day: "2026-12-05", checks: 1, ups: 1 });
    expect(api?.days.at(-1)).toEqual({ day: "2026-12-06", checks: 2, ups: 1 });
    expect(api?.share).toBeCloseTo(2 / 3);
    expect(api?.chip).toBe("warn");
    expect(api?.latest).toMatchObject({ up: false, status: 503 });
    const staging = view.find((row) => row.target.key === "web-staging");
    expect(staging?.days.at(-1)).toEqual({ day: "2026-12-06", checks: 1, ups: 1 });
  });

  it("count the closed days once a day and today on every look", async () => {
    const db = await database();
    const ok = answer(200, '{"status":"ok"}');
    await passAt(db, "2026-12-05T12:00:00Z", ok);
    await passAt(db, "2026-12-06T12:00:00Z", ok);
    const at = new Date("2026-12-06T13:00:00Z");
    expect((await uptimeView(db, at))[0]?.days.slice(-2).map((day) => day.checks)).toEqual([1, 1]);
    await passAt(db, "2026-12-06T12:01:00Z", ok);
    expect((await uptimeView(db, at))[0]?.days.slice(-2).map((day) => day.checks)).toEqual([1, 2]);
    // The next day reads every closed day again, the one that just ended included.
    expect((await uptimeView(db, new Date("2026-12-07T00:30:00Z")))[0]?.days.slice(-3).map((day) => day.checks)).toEqual([1, 2, 0]);
  });

  it("leave a serving read Google refused, failed or never answered out of the days, and count a real miss", async () => {
    const db = await database();
    const at = (minutes: number) => new Date(NOON.getTime() - minutes * 60_000);
    await db.query("insert into console.uptime_checks (target, at, up, ms, status) values ('api-staging', $1, false, 80, $2), ('api', $1, false, 80, $2)", [at(1), REFUSED]);
    // Google's 503 and a read with no answer (no token, a timeout) say nothing of the service either (#7892).
    await db.query("insert into console.uptime_checks (target, at, up, ms, status) values ('api-staging', $1, false, 5100, 503), ('api-staging', $2, false, 10000, null)", [at(6), at(11)]);
    // A 200 that judged the service down is a real miss.
    await db.query("insert into console.uptime_checks (target, at, up, ms, status) values ('api-staging', $1, false, 90, 200)", [at(16)]);
    const view = await uptimeView(db, NOON);
    const staging = view.find((row) => row.target.key === "api-staging");
    expect(staging).toMatchObject({ chip: "access", share: 0 });
    expect(staging?.days.at(-1)).toEqual({ day: "2026-12-06", checks: 1, ups: 0 });
    // Its chip and newest round trip come from real answers: three real misses behind Google's 503 are red.
    const later = new Date(NOON.getTime() + 30 * 60_000);
    const sinceNoon = (minutes: number) => new Date(NOON.getTime() + minutes * 60_000);
    await db.query(
      "insert into console.uptime_checks (target, at, up, ms, status) values ('api-staging', $1, false, 90, 200), ('api-staging', $2, false, 95, 200), ('api-staging', $3, false, 97, 200), ('api-staging', $4, false, 5100, 503)",
      [sinceNoon(10), sinceNoon(15), sinceNoon(20), sinceNoon(25)],
    );
    expect((await uptimeView(db, later)).find((row) => row.target.key === "api-staging")).toMatchObject({ chip: "down", latest: { status: 200, ms: 97 } });
    // Any other target's 403, 5xx or silence is a miss like any other.
    await db.query("insert into console.uptime_checks (target, at, up, ms, status) values ('api', $1, false, 80, 503), ('api', $2, false, 10000, null)", [at(2), at(3)]);
    expect((await uptimeView(db, NOON)).find((row) => row.target.key === "api")?.days.at(-1)).toEqual({ day: "2026-12-06", checks: 3, ups: 0 });
  });

  it("show the staging API green through a deploy once 0057 has put its stored misses right", async () => {
    const db = await database();
    const minute = (iso: string) => new Date(iso);
    // As stored before #7892: a deploy's check (status 200, judged down), Google's 503, and a good check.
    await db.query(
      "insert into console.uptime_checks (target, at, up, ms, status) values ('api-staging', $1, false, 120, 200), ('api-staging', $2, false, 5100, 503), ('api-staging', $3, true, 110, 200), ('api', $1, false, 80, 200), ('api-staging', $4, false, 120, 200), ('api-staging', $5, false, 120, 200)",
      // The fourth fired a little early for its minute; the fifth is a miss outside any listed minute, and stays one.
      [minute("2026-12-13T01:30:00.300Z"), minute("2026-12-12T18:05:00Z"), minute("2026-12-13T01:35:00Z"), minute("2026-12-14T02:59:59.800Z"), minute("2026-12-13T05:00:00Z")],
    );
    await db.query(readFileSync(new URL("../migrations/0057_uptime_staging_deploys.sql", import.meta.url), "utf8"));
    const view = await uptimeView(db, new Date("2026-12-14T06:00:00Z"));
    const staging = view.find((row) => row.target.key === "api-staging");
    expect(staging?.days.find((day) => day.day === "2026-12-13")).toEqual({ day: "2026-12-13", checks: 3, ups: 2 });
    expect(staging?.days.find((day) => day.day === "2026-12-14")).toEqual({ day: "2026-12-14", checks: 1, ups: 1 });
    expect(staging?.days.find((day) => day.day === "2026-12-12")).toEqual({ day: "2026-12-12", checks: 0, ups: 0 });
    // Another target's row at the same minute is not touched.
    expect(view.find((row) => row.target.key === "api")?.days.find((day) => day.day === "2026-12-13")).toEqual({ day: "2026-12-13", checks: 1, ups: 0 });
  });

  it("are pruned once older than 31 days, and not a minute before", async () => {
    const db = await database();
    const day = 86_400_000;
    for (const age of [31 * day + 60_000, 31 * day - 60_000]) {
      await db.query("insert into console.uptime_checks (target, at, up, ms, status) values ('api', $1, true, 100, 200)", [new Date(NOON.getTime() - age)]);
    }
    expect(await pruneUptime(db, NOON)).toBe(1);
    const { rows } = await db.query<{ n: number }>("select count(*)::int as n from console.uptime_checks");
    expect(rows[0]?.n).toBe(1);
  });

});

describe("the strip", () => {
  it("colours a day by its share up, and grey with none", () => {
    expect(upClass(0, 0)).toBe("u0");
    expect(upClass(1440, 1440)).toBe("u1");
    expect(upClass(1440, 1430)).toBe("u2");
    expect(upClass(1440, 1000)).toBe("u3");
  });

  it("never rounds a day with a miss up to 100%", () => {
    expect(upShare(1)).toBe("100%");
    expect(upShare(1439 / 1440)).toBe("99.9%");
  });

  it("says each day's share and checks, with a target's note, and where a row that needs access is put right", () => {
    const rows = [
      { target: TARGETS.find((one) => one.key === "landing-staging") as Target, chip: "up" as const, latest: null, days: [{ day: "2026-12-04", checks: 1440, ups: 1440 }, { day: "2026-12-05", checks: 0, ups: 0 }], share: 1 },
      { target: TARGETS.find((one) => one.key === "api-staging") as Target, chip: "access" as const, latest: { target: "api-staging", at: NOON, up: false, ms: 80, status: REFUSED }, days: [], share: null },
    ];
    const data = uptimeData(rows, NOON, GRANT_ISSUE);
    expect(data.rows[0]?.days.map((day) => day.said)).toEqual(["Dec 4: 100% up, 1,440 checks. Vercel's sign-in wall answering counts as up", "Dec 5: no data. Vercel's sign-in wall answering counts as up"]);
    expect(data.rows[0]).toMatchObject({ name: "staging.frapp.live", cadence: "Every 15 minutes", share: "100%", fix: null });
    expect(data.rows[1]).toMatchObject({ symbol: "hand", word: "Needs access", share: "No data", ms: null, fix: { label: "Set up", href: `https://github.com/frapplive/Frapp/issues/${GRANT_ISSUE}`, outside: true } });
  });
});

describe("Health", () => {
  it("serves each domain's state and 30 days to Overview and Uptime from stored checks", async () => {
    const db = await database();
    const at = new Date(NOON.getTime() - 60_000);
    for (const one of TARGETS) {
      await db.query("insert into console.uptime_checks (target, at, up, ms, status) values ($1, $2, $3, $4, $5)", [one.key, at, one.key !== "web", 140, one.key === "web" ? 500 : 200]);
    }
    running = await start({ db, now: () => NOON });
    const browser = running.browser();
    await browser.signIn(OWNER);
    const uptime = (await (await browser.get("/health/uptime.json")).json()) as UptimeData;
    expect(uptime.rows.map((row) => row.name)).toEqual(TARGETS.map((one) => one.name));
    expect(uptime.rows.find((row) => row.key === "api")).toMatchObject({ symbol: "ok", word: "Up", share: "100%", ms: "140 ms", cadence: "Every minute" });
    expect(uptime.rows.find((row) => row.key === "web")).toMatchObject({ symbol: "wt", share: "0.0%" });
    const staging = uptime.rows.find((row) => row.key === "landing-staging");
    expect(staging?.days).toHaveLength(30);
    expect(staging?.days.at(-1)?.said).toBe("Dec 6: 100% up, 1 check. Vercel's sign-in wall answering counts as up");
    expect(staging?.days.at(-2)?.said).toContain("Dec 5: no data");
    // Only the targets behind the wall say so: staging web has none now (#7464).
    expect(uptime.rows.find((row) => row.key === "api")?.note).toBeNull();
    expect(uptime.rows.find((row) => row.key === "web-staging")?.note).toBeNull();
    expect(uptime.rows.find((row) => row.key === "web-staging")?.days.at(-1)?.said).toBe("Dec 6: 100% up, 1 check");

    const overview = (await (await browser.get("/health.json")).json()) as HealthData;
    expect(overview.domains.map((domain) => [domain.name, domain.symbol, domain.href])).toContainEqual(["app.frapp.live", "wt", "/health/uptime#uptime-web"]);
    expect(overview.domains).toHaveLength(TARGETS.length);
  });

  it("makes the console amber when one of its lines is", async () => {
    // A machine that keeps backups and has made none yet: "Last backup: None yet", an amber line.
    running = await start({ now: () => NOON, backups: true });
    const browser = running.browser();
    await browser.signIn(OWNER);
    const overview = (await (await browser.get("/health.json")).json()) as HealthData;
    expect(overview.console).toMatchObject({ symbol: "wt", word: "A line needs a look" });
    expect(overview.console.lines.find((line) => line.label === "Last backup")).toMatchObject({ symbol: "wt", value: "None yet" });
  });

  it("sends an error's address from before the tabs to Health › Errors, and says how a write ended for the React page", async () => {
    running = await start({ now: () => NOON });
    const browser = running.browser();
    await browser.signIn(OWNER);
    const old = await browser.get("/health?errors=all");
    expect([old.status, old.headers.get("location")]).toEqual([303, "/health/errors?errors=all"]);
    expect(await (await browser.get("/notice.json?done=provider_disconnected")).json()).toMatchObject({ notice: { kind: "ok" } });
    expect(await (await browser.get("/notice.json?done=nonsense")).json()).toEqual({ notice: null });
  });

  it("shows every domain with no data before the first check", async () => {
    running = await start({ now: () => NOON });
    const browser = running.browser();
    await browser.signIn(OWNER);
    const uptime = (await (await browser.get("/health/uptime.json")).json()) as UptimeData;
    expect(uptime.rows.every((row) => row.symbol === "idle" && row.share === "No data")).toBe(true);
  });
});
