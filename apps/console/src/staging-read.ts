/**
 * Read-only SQL on the staging database for agents (#7764), through the
 * role `console_reader` (supabase/migrations, "console_reader"). That role is
 * the real guard: it may SELECT only the columns
 * `scripts/console-reader-rule.mjs` passes (ids, times, numbers, codes; never
 * a name, an email, a message or anything a member wrote), its sessions are
 * read-only by default, and it cannot see auth, storage or vault. This file
 * adds what a client can: one statement, a read-only transaction, a 5-second
 * limit, 200 rows, and a per-session pace.
 *
 * The connection string is `STAGING_READ_DATABASE_URL`, read from the
 * console's Secret Manager (secrets.ts `loadStagingReadUrl`). Until the owner
 * stores it the tool answers that it is not set up; it never fails silently.
 */

import pg from "pg";
import { bootHint, tlsOptions, withoutTlsSettings } from "./db.js";

export const SQL_MOST = 4_000;
export const ROWS_MOST = 200;
export const TIMEOUT_MS = 5_000;
/** How many calls one session may make in a window, and the window. */
export const PACE_CALLS = 30;
export const PACE_WINDOW_MS = 10 * 60_000;
/** The issue that carries the owner's steps to set it up. */
export const SETUP_ISSUE = 7764;

/** What a read answers. */
export interface StagingAnswer {
  columns: string[];
  rows: unknown[][];
  /** True when there were more than `ROWS_MOST` rows and the rest were left out. */
  cut: boolean;
  ms: number;
}

/** A refusal the database gave (a private column, a write, the time limit), with Postgres's own code. */
export class StagingRefused extends Error {
  constructor(
    message: string,
    readonly code: string | null,
  ) {
    super(message);
  }
}

/** The console could not reach staging or log in: its own trouble, for the owner, not the statement's. */
export class StagingUnreachable extends Error {}

export interface StagingReader {
  read(sql: string): Promise<StagingAnswer>;
  close(): Promise<void>;
}

const FIRST_WORDS = new Set(["select", "with", "table", "values", "explain"]);

/**
 * Why a statement is refused before it reaches the database, or null. Only
 * a guard for a clear answer: the role and the read-only transaction refuse
 * any write that gets past it. One statement (a trailing `;` is let through),
 * starting with a read's first word, and no `explain analyze`, which runs the
 * statement.
 */
export function refusalOf(sql: string): string | null {
  const text = withoutComments(sql).trim().replace(/;\s*$/, "");
  if (!text) return "The statement is empty.";
  if (sql.length > SQL_MOST) return `The statement is longer than ${SQL_MOST.toLocaleString("en-US")} characters.`;
  const first = /^[a-z]+/i.exec(text)?.[0]?.toLowerCase() ?? "";
  if (!FIRST_WORDS.has(first)) return `Only a read is taken: a statement starting with ${[...FIRST_WORDS].join(", ")}.`;
  if (first === "explain" && /\banalyze\b/i.test(text)) return "explain analyze runs the statement; send explain without analyze.";
  const bare = outsideQuotes(text);
  if (bare.includes(";")) return "Send one statement at a time.";
  // pg_net's two tables are granted to PUBLIC by Supabase, so the role's grants cannot keep them out; they hold
  // outgoing requests and their answers, which a later request's headers could make secret.
  if (/\bnet\s*\./i.test(bare) || /"net"\s*\./i.test(text)) return "The net schema holds outgoing requests and is not read here.";
  return null;
}

/** The statement with its `--` and `/* *\/` comments taken out, outside quotes. */
function withoutComments(sql: string): string {
  let out = "";
  for (let at = 0; at < sql.length; ) {
    const here = sql[at];
    if (here === "'" || here === '"') {
      const end = closing(sql, at, here);
      out += sql.slice(at, end);
      at = end;
    } else if (sql.startsWith("--", at)) {
      const end = sql.indexOf("\n", at);
      at = end === -1 ? sql.length : end;
    } else if (sql.startsWith("/*", at)) {
      const end = sql.indexOf("*/", at + 2);
      at = end === -1 ? sql.length : end + 2;
      out += " ";
    } else {
      out += here;
      at += 1;
    }
  }
  return out;
}

/** The text with every quoted part blanked, so a `;` inside a string is not taken for a second statement. */
function outsideQuotes(sql: string): string {
  let out = "";
  for (let at = 0; at < sql.length; ) {
    const here = sql[at];
    if (here === "'" || here === '"') {
      at = closing(sql, at, here);
      out += " ";
    } else {
      out += here;
      at += 1;
    }
  }
  return out;
}

/** Where a quote opened at `start` ends (just past its closing quote; a doubled quote is part of it). */
function closing(sql: string, start: number, quote: string): number {
  for (let at = start + 1; at < sql.length; at++) {
    if (sql[at] !== quote) continue;
    if (sql[at + 1] === quote) {
      at += 1;
      continue;
    }
    return at + 1;
  }
  return sql.length;
}

/** A value as JSON can carry it: a bigint or a numeric as text, a date as ISO text. */
const plain = (value: unknown): unknown => {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "bigint") return value.toString();
  if (Buffer.isBuffer(value)) return `<${value.length} bytes>`;
  return value;
};

/**
 * A reader on its own small pool, apart from the console's own database. Each
 * read: `BEGIN READ ONLY`, a 5-second limit, the statement through the
 * extended protocol (which itself refuses a second statement), at most 201
 * rows fetched, then `ROLLBACK`.
 */
export function createStagingReader(url: string, { ca = null }: { ca?: string | null } = {}): StagingReader {
  const pool = new pg.Pool({
    connectionString: withoutTlsSettings(url),
    ssl: tlsOptions(url, ca),
    max: 2,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    // A backstop on the client side, past the server's own limit.
    query_timeout: TIMEOUT_MS + 2_000,
  });
  pool.on("error", (error) => console.error(JSON.stringify({ event: "staging_read_connection_lost", reason: error.message.slice(0, 200) })));
  return {
    async read(sql) {
      const started = performance.now();
      let client: pg.PoolClient;
      try {
        client = await pool.connect();
      } catch (error) {
        // Not reached, or the login refused: said as the console's own trouble, with the IPv6 hint db.ts gives its own string.
        const reason = (error as Error).message ?? "unknown";
        const hint = bootHint(reason)?.replace("DATABASE_URL", "STAGING_READ_DATABASE_URL");
        throw new StagingUnreachable(`The console could not connect to staging: ${reason.slice(0, 200)}${hint ? ` ${hint}` : ""}`);
      }
      let lost: Error | undefined;
      const heard = (error: Error) => {
        lost = error;
      };
      client.on("error", heard);
      try {
        await client.query("begin read only");
        await client.query(`set local statement_timeout = '${TIMEOUT_MS}ms'`);
        // `rowMode: array` keeps two columns of the same name apart. The extended protocol refuses a second
        // statement. A read is wrapped so the database stops at 201 rows; explain's plan is never that long.
        const statement = sql.trim().replace(/;\s*$/, "");
        const text = /^\s*explain\b/i.test(withoutComments(statement)) ? statement : `select * from (\n${statement}\n) as staging_query limit ${ROWS_MOST + 1}`;
        const result = await client.query<unknown[]>({ text, rowMode: "array", queryMode: "extended" } as pg.QueryArrayConfig);
        await client.query("rollback");
        const rows = result.rows ?? [];
        return {
          columns: (result.fields ?? []).map((field) => field.name),
          rows: rows.slice(0, ROWS_MOST).map((row) => row.map(plain)),
          cut: rows.length > ROWS_MOST,
          ms: Math.round(performance.now() - started),
        };
      } catch (error) {
        await client.query("rollback").catch(() => {});
        const pgError = error as { message?: string; code?: string };
        throw new StagingRefused(pgError.message ?? "The read failed.", typeof pgError.code === "string" ? pgError.code : null);
      } finally {
        client.off("error", heard);
        client.release(lost);
      }
    },
    async close() {
      await pool.end();
    },
  };
}

/**
 * How many reads each session made in the last window, so one session's loop
 * cannot keep the staging database busy. Kept in memory: a restart forgets
 * it, which only ever lets a session read sooner.
 */
export function createPace({ calls = PACE_CALLS, windowMs = PACE_WINDOW_MS }: { calls?: number; windowMs?: number } = {}) {
  const seen = new Map<string, number[]>();
  return {
    /** Counts a read for `who` and answers true, or answers when the next one is taken. */
    take(who: string, now: Date): true | { retryAt: Date } {
      const at = now.getTime();
      const recent = (seen.get(who) ?? []).filter((one) => at - one < windowMs);
      if (recent.length >= calls) {
        seen.set(who, recent);
        return { retryAt: new Date((recent[0] ?? at) + windowMs) };
      }
      recent.push(at);
      seen.set(who, recent);
      // Forget sessions that went quiet, so the map does not grow for ever.
      if (seen.size > 500) for (const [key, times] of seen) if (!times.some((one) => at - one < windowMs)) seen.delete(key);
      return true;
    },
  };
}
