import { afterEach, describe, expect, it } from "vitest";

import type { Db } from "./db.js";
import { upClass, upShare } from "./http/charts.js";
import { uptimeData } from "./http/health-data.js";
import type { HealthData, UptimeData } from "../web/routes.js";
import { OWNER, start, testDatabase, type Running } from "./testing/harness.js";
import { chipState, judged, probe, probePass, pruneUptime, stripDays, TARGETS, uptimeView, type Target } from "./uptime.js";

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

const target = (rule: Target["rule"]): Target => ({ key: "t", name: "T", url: "https://t.example/", rule });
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

describe("the targets", () => {
  it("are named by their domain, and keep the keys the 30 days of rows were stored under", () => {
    expect(TARGETS.map((one) => [one.key, one.name])).toEqual([
      ["console", "console.frapp.live"],
      ["api", "api.frapp.live"],
      ["web", "app.frapp.live"],
      ["landing", "frapp.live"],
    ]);
  });
});

describe("the chip", () => {
  const ago = (minutes: number, up = true, ms = 100) => ({ at: new Date(NOON.getTime() - minutes * 60_000), up, ms });

  it("is green when the last checks were up and quick", () => {
    expect(chipState([ago(0), ago(1), ago(2)], NOON)).toBe("up");
  });

  it("is amber for a slow answer or a single miss", () => {
    expect(chipState([ago(0, true, 1_500), ago(1)], NOON)).toBe("warn");
    expect(chipState([ago(0, false), ago(1), ago(2)], NOON)).toBe("warn");
    expect(chipState([ago(0), ago(1, false), ago(2)], NOON)).toBe("warn");
  });

  it("is red when the last three all missed", () => {
    expect(chipState([ago(0, false), ago(1, false), ago(2, false)], NOON)).toBe("down");
  });

  it("is grey with no checks, or none recent", () => {
    expect(chipState([], NOON)).toBe("none");
    expect(chipState([ago(10)], NOON)).toBe("none");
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

  it("are one row per target, bucketed by UTC day across midnight", async () => {
    const db = await database();
    const ok = (async (url: string) => new Response(url.includes("/health/ready") ? '{"status":"ok"}' : "ok", { status: 200 })) as unknown as typeof fetch;
    expect(await passAt(db, "2026-12-05T23:59:00Z", ok)).toHaveLength(4);
    expect(await passAt(db, "2026-12-06T00:00:00Z", ok)).toHaveLength(4);
    const down = answer(503);
    await passAt(db, "2026-12-06T00:01:00Z", down);

    const view = await uptimeView(db, new Date("2026-12-06T00:02:00Z"));
    const api = view.find((row) => row.target.key === "api");
    expect(api?.days.at(-2)).toEqual({ day: "2026-12-05", checks: 1, ups: 1 });
    expect(api?.days.at(-1)).toEqual({ day: "2026-12-06", checks: 2, ups: 1 });
    expect(api?.share).toBeCloseTo(2 / 3);
    expect(api?.chip).toBe("warn");
    expect(api?.latest).toMatchObject({ up: false, status: 503 });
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

  it("says each day's share and checks", () => {
    const target = TARGETS.find((one) => one.key === "landing") as Target;
    const rows = [{ target, chip: "up" as const, latest: null, days: [{ day: "2026-12-04", checks: 1440, ups: 1440 }, { day: "2026-12-05", checks: 0, ups: 0 }], share: 1 }];
    const data = uptimeData(rows, NOON);
    expect(data.rows[0]?.days.map((day) => day.said)).toEqual(["Dec 4: 100% up, 1,440 checks", "Dec 5: no data"]);
    expect(data.rows[0]).toMatchObject({ name: "frapp.live", share: "100%", ms: null });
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
    expect(uptime.rows.find((row) => row.key === "api")).toMatchObject({ symbol: "ok", word: "Up", share: "100%", ms: "140 ms" });
    expect(uptime.rows.find((row) => row.key === "web")).toMatchObject({ symbol: "wt", share: "0.0%" });
    const landing = uptime.rows.find((row) => row.key === "landing");
    expect(landing?.days).toHaveLength(30);
    expect(landing?.days.slice(-2).map((day) => day.said)).toEqual(["Dec 5: no data", "Dec 6: 100% up, 1 check"]);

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
