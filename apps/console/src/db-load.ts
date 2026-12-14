import pg from "pg";

import { hourOf } from "./api-speed.js";
import { failureOf, LoadRefused, storeLoadRead } from "./api-load.js";
import { tlsOptions, withoutTlsSettings, type Db } from "./db.js";
import type { Env } from "./speed.js";

/**
 * The database beside the API's load (#7513): which statements take the most of each environment's database time, and
 * how much of it is Realtime's polling. Read hourly through `console_reader`'s two functions (supabase/migrations,
 * 20261213234541), never `pg_stat_statements` itself: the functions return normalized statements with quoted strings
 * blanked, calls and times, and nothing a member wrote. Staging reads with `STAGING_READ_DATABASE_URL` (#7764),
 * production with `PRODUCTION_READ_DATABASE_URL` once the owner stores it (#7867).
 *
 * pg_stat_statements counts from its last reset, so each hour keeps its running totals and what the hour added: the
 * difference from the hour before. A reset (the reset time moved, or the totals went down) starts the series again,
 * and that hour adds nothing. A statement that only now entered the costliest `SNAPSHOT_QUERIES` has nothing to be
 * subtracted from, so its first hour adds nothing either.
 */

/** Statements kept each hour: more than the page lists, so one that drops a few places is still followed. */
export const SNAPSHOT_QUERIES = 50;

export interface DbQuery {
  queryid: string;
  role: string;
  query: string;
  calls: number;
  totalMs: number;
}

export interface DbSnapshot {
  queries: DbQuery[];
  totals: { totalMs: number; calls: number; realtimeMs: number; resetAt: Date | null } | null;
}

export interface DbStatsReader {
  snapshot(): Promise<DbSnapshot>;
  close(): Promise<void>;
}

/**
 * Postgres's refusals that are the owner's step, not a fault: 28000 and 28P01 (the role may not log in, or the password
 * is wrong), 42501 (permission denied), 42883 and 3F000 (the function or its schema is not there: the migration has not
 * reached that database).
 */
const REFUSALS = new Set(["28000", "28P01", "42501", "42883", "3F000"]);
function refusedOr(error: unknown): unknown {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === "string" && REFUSALS.has(code) ? new LoadRefused(`The database refused console_reader's statistics (${code}).`) : error;
}

/** A reader on a pool of one, apart from the console's own database and from `staging_query`'s pool. */
export function createDbStatsReader(url: string, { ca = null }: { ca?: string | null } = {}): DbStatsReader {
  const pool = new pg.Pool({
    connectionString: withoutTlsSettings(url),
    ssl: tlsOptions(url, ca),
    max: 1,
    // Read once an hour: the connection is let go soon after, so it holds none of console_reader's three between reads.
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 5_000,
    query_timeout: 10_000,
  });
  pool.on("error", (error) => console.error(JSON.stringify({ event: "db_stats_connection_lost", reason: error.message.slice(0, 200) })));
  return {
    async snapshot() {
      let client: pg.PoolClient;
      try {
        client = await pool.connect();
      } catch (error) {
        throw refusedOr(error);
      }
      let broken: Error | undefined;
      try {
        await client.query("begin read only");
        await client.query("set local statement_timeout = '5s'");
        const queries = await client.query<{ queryid: string; role_name: string; query: string; calls: string; total_ms: number }>(
          "select queryid::text, role_name, query, calls::text, total_ms from console_reader.top_queries($1)",
          [SNAPSHOT_QUERIES],
        );
        const totals = await client.query<{ total_ms: number; calls: string; realtime_ms: number; reset_at: Date | null }>("select total_ms, calls::text, realtime_ms, reset_at from console_reader.statement_totals()");
        await client.query("rollback");
        const total = totals.rows[0];
        return {
          queries: queries.rows.map((row) => ({ queryid: row.queryid, role: row.role_name, query: row.query, calls: Number(row.calls), totalMs: Number(row.total_ms) })),
          totals: total ? { totalMs: Number(total.total_ms), calls: Number(total.calls), realtimeMs: Number(total.realtime_ms), resetAt: total.reset_at ? new Date(total.reset_at) : null } : null,
        };
      } catch (error) {
        await client.query("rollback").catch((failed: Error) => (broken = failed));
        throw refusedOr(error);
      } finally {
        client.release(broken);
      }
    },
    async close() {
      await pool.end();
    },
  };
}

/**
 * Stores this hour's snapshot, and what it added since the hour before (read again within an hour, the hour is written
 * again). Returns whether the hour's additions could be told.
 */
export async function storeDbSnapshot(db: Db, env: Env, now: Date, snapshot: DbSnapshot): Promise<boolean> {
  const at = hourOf(now);
  return db.transaction(async (tx) => {
    const before = await tx.query<{ at: Date | string; total_ms: number; calls: string | number; realtime_ms: number; reset_at: Date | string | null }>(
      "select at, total_ms, calls, realtime_ms, reset_at from console.db_query_totals where env = $1 and at < $2 order by at desc limit 1",
      [env, at],
    );
    const last = before.rows[0];
    const totals = snapshot.totals;
    const resetAt = (value: Date | string | null | undefined) => (value ? new Date(value).getTime() : null);
    const continues =
      Boolean(last && totals) &&
      resetAt(last?.reset_at) === (totals?.resetAt?.getTime() ?? null) &&
      (totals?.totalMs ?? 0) >= Number(last?.total_ms ?? 0) &&
      (totals?.calls ?? 0) >= Number(last?.calls ?? 0);
    const earlier = new Map<string, { calls: number; ms: number }>();
    if (continues && last) {
      const rows = await tx.query<{ queryid: string; role_name: string; calls: string | number; total_ms: number }>(
        "select queryid::text, role_name, calls, total_ms from console.db_top_queries where env = $1 and at = $2",
        [env, new Date(last.at)],
      );
      for (const row of rows.rows) earlier.set(`${row.queryid}\n${row.role_name}`, { calls: Number(row.calls), ms: Number(row.total_ms) });
    }
    await tx.query("delete from console.db_top_queries where env = $1 and at = $2", [env, at]);
    await tx.query("delete from console.db_query_totals where env = $1 and at = $2", [env, at]);
    if (totals) {
      await tx.query(
        "insert into console.db_query_totals (env, at, total_ms, calls, realtime_ms, reset_at, ms_delta, calls_delta, realtime_delta) values ($1, $2, $3, $4, $5, $6, $7, $8, $9)",
        [
          env,
          at,
          totals.totalMs,
          totals.calls,
          totals.realtimeMs,
          totals.resetAt,
          continues ? totals.totalMs - Number(last?.total_ms) : null,
          continues ? totals.calls - Number(last?.calls) : null,
          continues ? Math.max(0, totals.realtimeMs - Number(last?.realtime_ms)) : null,
        ],
      );
    }
    const rows = snapshot.queries.map((one) => {
      const was = earlier.get(`${one.queryid}\n${one.role}`);
      const told = was && one.calls >= was.calls && one.totalMs >= was.ms;
      return { queryid: one.queryid, role: one.role.slice(0, 63), query: one.query.slice(0, 300), calls: one.calls, ms: one.totalMs, dc: told ? one.calls - was.calls : null, dm: told ? one.totalMs - was.ms : null };
    });
    if (rows.length) {
      await tx.query(
        `insert into console.db_top_queries (env, at, queryid, role_name, query, calls, total_ms, calls_delta, ms_delta)
         select $1, $2, r.queryid, r.role, r.query, r.calls, r.ms, r.dc, r.dm
         from jsonb_to_recordset($3::jsonb) as r(queryid bigint, role text, query text, calls bigint, ms float8, dc bigint, dm float8)
         on conflict do nothing`,
        [env, at, JSON.stringify(rows)],
      );
    }
    return continues;
  });
}

/**
 * The database pass: each environment with a reader is read; one without says it needs its owner's step, and one whose
 * connection string could not be looked up says why. Never throws.
 */
export async function databasePass(db: Db, readers: Readonly<Record<Env, DbStatsReader | Error | null>>, { now = new Date(), log }: { now?: Date; log?: (line: string) => void } = {}): Promise<void> {
  for (const env of ["staging", "production"] as const) {
    try {
      const reader = readers[env];
      // The secret could not be read (Secret Manager refused or failed): a fault, not a string never stored.
      if (reader instanceof Error) throw reader;
      if (!reader) throw new LoadRefused(`No ${env === "staging" ? "STAGING" : "PRODUCTION"}_READ_DATABASE_URL is stored.`);
      await storeDbSnapshot(db, env, now, await reader.snapshot());
      await storeLoadRead(db, "database", env, now, null);
    } catch (error) {
      log?.(JSON.stringify({ event: "api_load_failed", source: "database", env, reason: (error instanceof Error ? error.message : String(error)).slice(0, 300) }));
      await storeLoadRead(db, "database", env, now, failureOf(error)).catch(() => {});
    }
  }
}
