import { afterEach, describe, expect, it } from "vitest";

import type { Db } from "./db.js";
import { upClass, upShare } from "./http/charts.js";
import { uptimeData } from "./http/health-data.js";
import type { HealthData, UptimeData } from "../web/routes.js";
import { OWNER, start, testDatabase, type Running } from "./testing/harness.js";
import { chipState, dueAt, GRANT_ISSUE, judged, probe, probePass, pruneUptime, REFUSED, STAGING_API_SERVICE, stripDays, TARGETS, uptimeView, type Target } from "./uptime.js";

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

  it("is Cloud Run's word that the newest revision is ready and serving, for the staging API", () => {
    const service = (state: string, ready: string, created: string) => JSON.stringify({ terminalCondition: { state }, latestReadyRevision: ready, latestCreatedRevision: created });
    expect(judged("serving", 200, service("CONDITION_SUCCEEDED", "frapp-api-00042", "frapp-api-00042"))).toBe(true);
    // A deploy that never became ready leaves the old revision serving: not up.
    expect(judged("serving", 200, service("CONDITION_SUCCEEDED", "frapp-api-00041", "frapp-api-00042"))).toBe(false);
    expect(judged("serving", 200, service("CONDITION_FAILED", "frapp-api-00042", "frapp-api-00042"))).toBe(false);
    expect(judged("serving", REFUSED, "")).toBe(false);
    expect(judged("serving", 200, "<html>")).toBe(false);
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
      return new Response(JSON.stringify({ terminalCondition: { state: "CONDITION_SUCCEEDED" }, latestReadyRevision: "r1", latestCreatedRevision: "r1" }), { status: 200 });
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

  it("counts an older refused read as no check at all, so the first good read after the grant is green", () => {
    const at = (minutes: number) => new Date(NOON.getTime() - minutes * 60_000);
    const refused = (minutes: number) => ({ at: at(minutes), up: false, ms: 80, status: REFUSED });
    expect(chipState([{ at: at(0), up: true, ms: 90, status: 200 }, refused(5), refused(10)], 5, NOON, "serving")).toBe("up");
    // One real miss behind refusals is one miss: amber, not down.
    expect(chipState([{ at: at(0), up: false, ms: 10_000, status: null }, refused(5), refused(10)], 5, NOON, "serving")).toBe("warn");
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

  it("leave a refused Cloud Run read out of the days, but count a read that got no answer as a miss", async () => {
    const db = await database();
    const at = new Date(NOON.getTime() - 60_000);
    await db.query("insert into console.uptime_checks (target, at, up, ms, status) values ('api-staging', $1, false, 80, $2), ('api', $1, false, 80, $2)", [at, REFUSED]);
    // A read that got no answer at all (no token, a timeout) is a miss like any other, not left out with the refusals.
    await db.query("insert into console.uptime_checks (target, at, up, ms, status) values ('api-staging', $1, false, 10000, null)", [new Date(at.getTime() - 300_000)]);
    const view = await uptimeView(db, NOON);
    const staging = view.find((row) => row.target.key === "api-staging");
    expect(staging).toMatchObject({ chip: "access", share: 0 });
    expect(staging?.days.at(-1)).toEqual({ day: "2026-12-06", checks: 1, ups: 0 });
    // Any other target's 403 is a miss like any other.
    expect(view.find((row) => row.target.key === "api")?.days.at(-1)).toEqual({ day: "2026-12-06", checks: 1, ups: 0 });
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
