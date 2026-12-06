import { afterEach, describe, expect, it } from "vitest";

import type { Db } from "./db.js";
import { upClass, upShare, uptimeStrip } from "./http/charts.js";
import { OWNER, start, testDatabase, textOf, type Running } from "./testing/harness.js";
import { chipState, dueAt, judged, probe, probePass, pruneUptime, stripDays, TARGETS, uptimeView, type Target } from "./uptime.js";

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

  it("counts Vercel's sign-in wall as up only for a target behind it", () => {
    expect(judged("behind-wall", 401, "")).toBe(true);
    expect(judged("behind-wall", 200, "")).toBe(true);
    expect(judged("behind-wall", 500, "")).toBe(false);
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

describe("which targets are due", () => {
  it("is every one-minute target each minute, and a 15-minute one on the quarter hour", () => {
    expect(dueAt(new Date("2026-12-06T17:00:00Z")).map((one) => one.key)).toEqual(["console", "api", "web", "web-staging"]);
    expect(dueAt(new Date("2026-12-06T17:01:20Z")).map((one) => one.key)).toEqual(["console", "api", "web"]);
    expect(dueAt(new Date("2026-12-06T17:15:00Z")).map((one) => one.key)).toContain("web-staging");
  });

  it("takes the nearest minute, so a timer a little early or late still lands on its quarter hour", () => {
    expect(dueAt(new Date("2026-12-06T17:14:59.900Z")).map((one) => one.key)).toContain("web-staging");
    expect(dueAt(new Date("2026-12-06T17:15:00.400Z")).map((one) => one.key)).toContain("web-staging");
  });

  it("never checks the staging API, which a regular check would keep billed all day", () => {
    expect(TARGETS.map((one) => one.url)).not.toContain("https://api-staging.frapp.live/health/ready");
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
    expect(await passAt(db, "2026-12-05T23:59:00Z", ok)).toHaveLength(3);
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

  it("says each day's share and checks, with a target's note", () => {
    const html = uptimeStrip(
      [
        { day: "2026-12-04", checks: 1440, ups: 1440 },
        { day: "2026-12-05", checks: 0, ups: 0 },
      ],
      { name: "Web staging", note: "Vercel's sign-in wall answering counts as up" },
    );
    expect(html).toContain('aria-label="Dec 4: 100% up, 1,440 checks. Vercel&#39;s sign-in wall answering counts as up"');
    expect(html).toContain("Dec 5: no data");
    expect(html).toContain('aria-label="Web staging, uptime by day over 2 days"');
  });
});

describe("Health", () => {
  it("draws a chip and a strip per service from stored checks, and folds the console's rows into its chip", async () => {
    const db = await database();
    const at = new Date(NOON.getTime() - 60_000);
    for (const one of TARGETS) {
      await db.query("insert into console.uptime_checks (target, at, up, ms, status) values ($1, $2, $3, $4, $5)", [one.key, at, one.key !== "web", 140, one.key === "web" ? 500 : 200]);
    }
    running = await start({ db, now: () => NOON });
    const browser = running.browser();
    await browser.signIn(OWNER);
    const html = await (await browser.get("/health")).text();
    const text = textOf(html);

    expect(html).toContain('<div class="hcs" role="group" aria-label="Status">');
    expect(html).toMatch(/<a class="hc" href="#uptime-api"[^>]*><span class="s ok"/);
    expect(html).toMatch(/<a class="hc" href="#uptime-web"[^>]*><span class="s wt"/);
    // The console's rows are under its chip, not a section of their own.
    expect(html).toMatch(/<details class="hcd" id="console-rows"( open)?><summary class="hc"[^>]*>[\s\S]*Release/);
    expect(text).not.toContain("This console");
    expect(text).toContain("Uptime");
    expect(html).toContain('id="uptime-web-staging"');
    expect(text).toContain("Every 15 min");
    expect(html).toContain("Dec 6: 100% up, 1 check");
    expect(html).toContain("Dec 5: no data");
    // Web staging's cells say the sign-in wall counts as up; the others don't.
    expect(html).toContain("Dec 6: 100% up, 1 check. Vercel&#39;s sign-in wall answering counts as up");
    // 30 cells, each saying it in its label and its title.
    expect(html.match(/sign-in wall answering counts as up/g)?.length).toBe(60);
  });

  it("opens the console's chip and makes it amber when one of its rows is, whatever its check said", async () => {
    const db = await database();
    await db.query("insert into console.uptime_checks (target, at, up, ms, status) values ('console', $1, true, 40, 200)", [new Date(NOON.getTime() - 60_000)]);
    // A machine that keeps backups and has made none yet: "Last backup: None yet", an amber row.
    running = await start({ db, now: () => NOON, backups: true });
    const browser = running.browser();
    await browser.signIn(OWNER);
    const html = await (await browser.get("/health")).text();
    expect(html).toMatch(/<details class="hcd" id="console-rows" open><summary class="hc" title="Console: A row needs a look[^"]*"><span class="s wt"/);
  });

  it("shows every service with no data before the first check", async () => {
    running = await start({ now: () => NOON });
    const browser = running.browser();
    await browser.signIn(OWNER);
    const html = await (await browser.get("/health")).text();
    for (const key of ["api", "web", "web-staging"]) expect(html).toMatch(new RegExp(`<a class="hc" href="#uptime-${key}"[^>]*><span class="s idle"`));
    expect(html).toMatch(/<summary class="hc"[^>]*><span class="s idle"/);
    expect(textOf(html)).toContain("No data");
  });
});
