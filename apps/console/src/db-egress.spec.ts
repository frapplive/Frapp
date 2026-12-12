import pg from "pg";
import { afterEach, describe, expect, it } from "vitest";

import { socketOf, type Db } from "./db.js";
import { sidebarCeiling } from "./http/server.js";
import { bytesWords, createEgressMeter, EGRESS_LIMIT_BYTES, EGRESS_WARN_BYTES, egressDays, egressSummary, pruneEgress, statementLabel } from "./db-egress.js";
import { egressLine } from "./http/health-lines.js";
import { testDatabase } from "./testing/harness.js";

/** The console's own count of what it reads from its database (#7776). */

const open: Db[] = [];
afterEach(async () => {
  await Promise.all(open.splice(0).map((db) => db.close()));
});
const NOON = new Date("2026-12-12T12:00:00Z");
const MB = 1024 * 1024;

describe("the egress meter", () => {
  it("adds what was received into the day's row each flush, and keeps a failed flush's bytes for the next", async () => {
    const db = await testDatabase();
    open.push(db);
    const meter = createEgressMeter();
    meter.received(40 * MB, statementLabel("select   *\n from console.github_items i"));
    meter.received(2 * MB, null);
    await meter.flush(db, NOON);
    meter.received(8 * MB, "select * from console.github_items i");
    await meter.flush(db, new Date(NOON.getTime() + 60_000));
    // Nothing new: nothing is written.
    await meter.flush(db, new Date(NOON.getTime() + 120_000));
    expect(await egressDays(db, NOON)).toEqual([{ day: "2026-12-12", bytes: 50 * MB }]);
    // The same statement with other spacing is one name.
    expect(meter.top()).toEqual([
      { label: "select * from console.github_items i", bytes: 48 * MB },
      { label: "(between statements)", bytes: 2 * MB },
    ]);

    const failing: Db = { ...db, query: () => Promise.reject(new Error("down")) };
    meter.received(MB, "select 1");
    await expect(meter.flush(failing, NOON)).rejects.toThrow("down");
    await meter.flush(db, NOON);
    expect((await egressDays(db, NOON))[0]?.bytes).toBe(51 * MB);

    // The next day is a row of its own, and a day past ninety is forgotten.
    meter.received(MB, "select 1");
    await meter.flush(db, new Date("2026-12-13T00:00:01Z"));
    expect(await egressDays(db, new Date("2026-12-13T01:00:00Z"))).toEqual([
      { day: "2026-12-13", bytes: MB },
      { day: "2026-12-12", bytes: 51 * MB },
    ]);
    expect(await pruneEgress(db, new Date("2027-03-13T00:00:00Z"))).toBe(1);
  });

  it("names a statement by its first words, spaces folded", () => {
    expect(statementLabel("select a,\n   b from x where y = $1")).toBe("select a, b from x where y = $1");
    expect(statementLabel(`select ${"x".repeat(200)}`)).toHaveLength(80);
  });
});

describe("Health's Database egress line", () => {
  const day = (offset: number) => new Date(NOON.getTime() - offset * 86_400_000).toISOString().slice(0, 10);
  it("is grey before anything is counted, green under 150 MB a day, amber over it and red past the free plan's share", () => {
    expect(egressLine([], [], NOON)).toMatchObject({ symbol: "idle", value: "Not counted yet" });
    const under = egressLine([{ day: day(0), bytes: 20 * MB }, { day: day(1), bytes: 100 * MB }, { day: day(2), bytes: 140 * MB }], [{ label: "select 1", bytes: 3 * MB }], NOON);
    expect(under.symbol).toBe("ok");
    expect(under.value).toContain("Today 20 MB so far · yesterday 100 MB · 2-day average 120 MB a day");
    expect(under.value).toContain("Most since the console started: select 1 (3 MB)");
    expect(egressLine([{ day: day(1), bytes: EGRESS_WARN_BYTES }], [], NOON).symbol).toBe("wt");
    expect(egressLine([{ day: day(0), bytes: EGRESS_LIMIT_BYTES }], [], NOON).symbol).toBe("bad");
    expect(egressSummary([{ day: day(0), bytes: 1 }], [], NOON).state).toBe("ok");
  });

  it("says sizes as people do", () => {
    expect(bytesWords(800 * 1024)).toBe("800 KB");
    expect(bytesWords(42 * MB)).toBe("42 MB");
    expect(bytesWords(5.5 * 1024 * MB)).toBe("5.5 GB");
  });
});

describe("what the meter listens to", () => {
  it("is the socket pg keeps on a client, so a pg upgrade that moves it fails here, not silently on Health", () => {
    expect(socketOf(new pg.Client())).not.toBeNull();
  });
});

describe("how long the sidebar is kept (#7776)", () => {
  it("lasts until the soonest agent's symbol lapses, at least a second, at most its ceiling", () => {
    const at = (ms: number) => ({ until: new Date(ms) });
    expect(sidebarCeiling([], 0, 30_000)).toBe(30_000);
    expect(sidebarCeiling([{ until: null }, at(12_000), at(8_000)], 0, 30_000)).toBe(8_000);
    expect(sidebarCeiling([at(90_000)], 0, 30_000)).toBe(30_000);
    expect(sidebarCeiling([at(500)], 1_000, 30_000)).toBe(1_000);
  });
});
