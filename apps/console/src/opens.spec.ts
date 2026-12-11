import { afterEach, describe, expect, it } from "vitest";

import { OPENS_PATH, type SpeedData } from "../web/routes.js";
import { opensBars } from "./http/speed-data.js";
import { createOpens, parseOpens, OPENS_PER_REPORT, type Open } from "./opens.js";
import { OWNER, start, type Running } from "./testing/harness.js";

let running: Running | undefined;
afterEach(async () => {
  await running?.stop();
  running = undefined;
});

const one = (over: Record<string, unknown> = {}) => ({ route: "work", kind: "first", ms: 240, reads: 1, bytes: 3_000, ...over }) as Open;

describe("what a browser reports of an open (#7665)", () => {
  it("keeps only well-formed opens of a page the console has, as numbers and a fixed id", () => {
    const report = JSON.stringify([
      one(),
      one({ route: "/issues/12" }),
      one({ kind: "later" }),
      one({ ms: -1 }),
      one({ ms: "fast" }),
      one({ reads: 1_000 }),
      one({ route: "agent", kind: "load", ms: 812.6 }),
      "no",
      null,
    ]);
    expect(parseOpens(report)).toEqual([
      { route: "work", kind: "first", ms: 240, reads: 1, bytes: 3_000 },
      { route: "agent", kind: "load", ms: 813, reads: 1, bytes: 3_000 },
    ]);
    expect(parseOpens("not json")).toEqual([]);
    expect(parseOpens(JSON.stringify({ route: "work" }))).toEqual([]);
    expect(parseOpens(null)).toEqual([]);
    expect(parseOpens(JSON.stringify(Array.from({ length: 50 }, () => one())))).toHaveLength(OPENS_PER_REPORT);
  });

  it("sums each page and kind of open up, slowest first, and forgets the oldest past what it keeps", () => {
    const opens = createOpens({ most: 6 });
    opens.record([one({ ms: 100 }), one({ ms: 300 }), one({ ms: 200 })]);
    opens.record([one({ route: "agent", kind: "repeat", ms: 20, reads: 0, bytes: 0 })]);
    expect(opens.read()).toEqual([
      { route: "work", path: "/work", kind: "first", opens: 3, medianMs: 200, p95Ms: 300, reads: 1, bytes: 3_000 },
      { route: "agent", path: "/agents/:id", kind: "repeat", opens: 1, medianMs: 20, p95Ms: 20, reads: 0, bytes: 0 },
    ]);
    opens.record([one({ ms: 900 }), one({ ms: 900 }), one({ ms: 900 })]);
    // Six kept: the first open of /work (100 ms) went.
    expect(opens.read()[0]).toMatchObject({ route: "work", opens: 5, medianMs: 900 });
  });

  it("draws one bar a page and kind, its median with its slowest 5% behind it, and says so when there are none", () => {
    expect(opensBars([])).toMatchObject({ bars: [], empty: "No opens measured since the console last started." });
    const bars = opensBars([{ route: "work", path: "/work", kind: "load", opens: 4, medianMs: 1_480, p95Ms: 2_300, reads: 2, bytes: 151_000 }]);
    expect(bars.empty).toBeNull();
    expect(bars.bars).toEqual([{ key: "work/load", label: "/work · full load", ms: 1_480, said: "1.5 s · 2.3 s", bad: true, tip: "4 opens · 2 reads · 147.5 KB", slowMs: 2_300 }]);
  });
});

describe(`POST ${OPENS_PATH}`, () => {
  it("takes a signed-in browser's report with its token, and shows it on Speed", async () => {
    running = await start();
    const browser = running.browser();
    await browser.signIn(OWNER);
    const csrf = await browser.csrf();
    const sent = await browser.post(OPENS_PATH, { csrf, opens: JSON.stringify([one({ ms: 410 }), one({ ms: 190 })]) });
    expect(sent.status).toBe(204);
    const speed = (await (await browser.get("/health/speed.json?source=console")).json()) as SpeedData;
    expect(speed.opens?.bars.map((bar) => [bar.label, bar.said])).toEqual([["/work · first open", "300 ms · 410 ms"]]);
  });

  it("refuses a report without the session's token, or from another site, and keeps nothing of it", async () => {
    running = await start();
    const browser = running.browser();
    await browser.signIn(OWNER);
    const csrf = await browser.csrf();
    expect((await browser.post(OPENS_PATH, { csrf: "wrong", opens: JSON.stringify([one()]) })).status).toBe(403);
    expect((await browser.post(OPENS_PATH, { csrf, opens: JSON.stringify([one()]) }, { Origin: "https://elsewhere.example" })).status).toBe(403);
    const stranger = running.browser();
    expect((await stranger.post(OPENS_PATH, { csrf, opens: JSON.stringify([one()]) })).status).toBe(401);
    const speed = (await (await browser.get("/health/speed.json?source=console")).json()) as SpeedData;
    expect(speed.opens?.bars).toEqual([]);
  });
});
