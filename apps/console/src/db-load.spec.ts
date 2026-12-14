import { afterEach, describe, expect, it } from "vitest";

import { LoadRefused, readApiLoad } from "./api-load.js";
import type { Db } from "./db.js";
import { databasePass, storeDbSnapshot, type DbSnapshot, type DbStatsReader } from "./db-load.js";
import { testDatabase } from "./testing/harness.js";

/** The database beside the API's load (#7513): hourly snapshots of the costliest statements, told apart by difference. */

const open: Db[] = [];
afterEach(async () => {
  await Promise.all(open.splice(0).map((db) => db.close()));
});
const database = async () => {
  const db = await testDatabase();
  open.push(db);
  return db;
};

const RESET = new Date("2026-12-01T00:00:00Z");
const hour = (h: number) => new Date(Date.UTC(2026, 11, 13, h, 5));
const snapshot = (totalMs: number, calls: number, realtimeMs: number, queries: [string, number, number][], resetAt: Date | null = RESET): DbSnapshot => ({
  queries: queries.map(([queryid, qCalls, ms]) => ({ queryid, role: "authenticator", query: `select * from t${queryid} where id = $1`, calls: qCalls, totalMs: ms })),
  totals: { totalMs, calls, realtimeMs, resetAt },
});

describe("the database's snapshots", () => {
  it("add nothing the first hour, then what each hour added; a statement new to the list adds nothing its first hour", async () => {
    const db = await database();
    expect(await storeDbSnapshot(db, "staging", hour(10), snapshot(1_000, 100, 700, [["1", 10, 600], ["2", 50, 300]]))).toBe(false);
    expect(await storeDbSnapshot(db, "staging", hour(11), snapshot(1_600, 160, 1_100, [["1", 14, 1_000], ["2", 60, 350], ["3", 5, 100]]))).toBe(true);
    const { rows } = await db.query<{ queryid: string; calls_delta: string | number | null; ms_delta: number | null }>(
      "select queryid::text, calls_delta, ms_delta from console.db_top_queries where env = 'staging' and at = '2026-12-13T11:00:00Z' order by queryid",
    );
    expect(rows.map((row) => [row.queryid, row.calls_delta === null ? null : Number(row.calls_delta), row.ms_delta])).toEqual([
      ["1", 4, 400],
      ["2", 10, 50],
      ["3", null, null],
    ]);
    const load = await readApiLoad(db, "staging", "24h", new Date("2026-12-13T00:00:00Z"));
    expect(load.dbTotal).toEqual({ ms: 600, realtimeMs: 400, calls: 60 });
    expect(load.queries.map((one) => [one.queryid, one.ms, one.calls])).toEqual([
      ["1", 400, 4],
      ["2", 50, 10],
    ]);
  });

  it("start again after a reset: the reset hour adds nothing, the one after counts from it", async () => {
    const db = await database();
    await storeDbSnapshot(db, "staging", hour(10), snapshot(5_000, 500, 1_000, [["1", 100, 4_000]]));
    const later = new Date("2026-12-13T10:30:00Z");
    expect(await storeDbSnapshot(db, "staging", hour(11), snapshot(200, 20, 50, [["1", 3, 150]], later))).toBe(false);
    expect(await storeDbSnapshot(db, "staging", hour(12), snapshot(500, 50, 100, [["1", 8, 400]], later))).toBe(true);
    const { rows } = await db.query<{ at: Date | string; ms_delta: number | null }>("select at, ms_delta from console.db_query_totals where env = 'staging' order by at");
    expect(rows.map((row) => row.ms_delta)).toEqual([null, null, 300]);
  });

  it("treat a moved reset time as a reset even when the totals rose past the hour before's", async () => {
    const db = await database();
    await storeDbSnapshot(db, "staging", hour(10), snapshot(1_000, 100, 0, [["1", 10, 600]]));
    expect(await storeDbSnapshot(db, "staging", hour(11), snapshot(5_000, 900, 0, [["1", 90, 4_000]], new Date("2026-12-13T10:20:00Z")))).toBe(false);
    const { rows } = await db.query<{ ms_delta: number | null }>("select ms_delta from console.db_top_queries where env = 'staging' and at = '2026-12-13T11:00:00Z'");
    expect(rows.map((row) => row.ms_delta)).toEqual([null]);
  });

  it("treat totals that went down as a reset even when the reset time did not move", async () => {
    const db = await database();
    await storeDbSnapshot(db, "staging", hour(10), snapshot(5_000, 500, 0, []));
    expect(await storeDbSnapshot(db, "staging", hour(11), snapshot(100, 10, 0, []))).toBe(false);
  });

  it("write an hour read twice once, against the hour before it", async () => {
    const db = await database();
    await storeDbSnapshot(db, "staging", hour(10), snapshot(1_000, 100, 0, [["1", 10, 600]]));
    await storeDbSnapshot(db, "staging", hour(11), snapshot(1_200, 120, 0, [["1", 12, 700]]));
    await storeDbSnapshot(db, "staging", new Date("2026-12-13T11:40:00Z"), snapshot(1_300, 130, 0, [["1", 13, 760]]));
    const { rows } = await db.query<{ ms_delta: number }>("select ms_delta from console.db_top_queries where env = 'staging' and at = '2026-12-13T11:00:00Z'");
    expect(rows.map((row) => row.ms_delta)).toEqual([160]);
  });
});

describe("the database pass", () => {
  it("says an environment with no reader needs its owner's step, and reads the other", async () => {
    const db = await database();
    const staging: DbStatsReader = { snapshot: async () => snapshot(10, 1, 0, []), close: async () => {} };
    await databasePass(db, { staging, production: null }, { now: hour(10) });
    const { rows } = await db.query<{ env: string; ok: boolean; refused: boolean; reason: string | null }>("select env, ok, refused, reason from console.api_load_reads where source = 'database' order by env");
    expect(rows).toEqual([
      { env: "production", ok: false, refused: true, reason: "No PRODUCTION_READ_DATABASE_URL is stored." },
      { env: "staging", ok: true, refused: false, reason: null },
    ]);
  });

  it("says a connection string that could not be looked up is a failure, not a string never stored", async () => {
    const db = await database();
    await databasePass(db, { staging: null, production: new Error("Secret Manager could not be read for PRODUCTION_READ_DATABASE_URL: HTTP 403") }, { now: hour(10) });
    const { rows } = await db.query<{ refused: boolean; reason: string }>("select refused, reason from console.api_load_reads where env = 'production'");
    expect(rows[0]).toEqual({ refused: false, reason: "Secret Manager could not be read for PRODUCTION_READ_DATABASE_URL: HTTP 403" });
  });

  it("records a refused read as refused, and any other failure as failed, never throwing", async () => {
    const db = await database();
    const refused: DbStatsReader = { snapshot: async () => Promise.reject(new LoadRefused("The database refused console_reader's statistics (42501).")), close: async () => {} };
    const broken: DbStatsReader = { snapshot: async () => Promise.reject(new Error("connect ETIMEDOUT")), close: async () => {} };
    await databasePass(db, { staging: refused, production: broken }, { now: hour(10) });
    const { rows } = await db.query<{ env: string; refused: boolean }>("select env, refused from console.api_load_reads order by env");
    expect(rows).toEqual([
      { env: "production", refused: false },
      { env: "staging", refused: true },
    ]);
  });
});
