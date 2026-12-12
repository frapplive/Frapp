/**
 * Read-only SQL on the staging database for agents (#7764), through the
 * role `console_reader` (supabase/migrations, "console_reader"). The role
 * may SELECT only the columns `scripts/console-reader-rule.mjs` passes (ids,
 * times, numbers, codes; never a name, an email, a message or anything a
 * member wrote), and has nothing in auth, storage or vault.
 *
 * What the role's grants cannot do: Supabase grants PUBLIC every right on
 * pg_net's two tables (`net.http_request_queue`, `net._http_response`), and
 * the grant is `supabase_admin`'s, so no migration run as `postgres` can take
 * it back (checked on the local stack: "no privileges could be revoked"). So
 * every read here is checked twice before it runs, on what Postgres itself
 * planned, not on the text an agent sent:
 *
 * 1. `refusalOf`, on the text, for a clear answer: one statement starting
 *    with select, with, table or values, and no block comment.
 * 2. `planRefusal`, on `explain (verbose, format json)` of the exact
 *    statement that will run, inside the same read-only transaction: every
 *    relation and function it reaches must be in public, pg_catalog or
 *    information_schema, and it calls none of the functions that run SQL
 *    given as text (`query_to_xml` and its kin) or change settings
 *    (`set_config`). Escapes, quoting and comments cannot hide a schema from
 *    the planner.
 *
 * Then it runs in `begin read only` with a 5-second limit, and the console
 * fetches at most 201 rows of at most 64 KB each. One session makes 30 reads
 * in 10 minutes.
 *
 * The connection string is `STAGING_READ_DATABASE_URL`, read from the
 * console's Secret Manager (secrets.ts `loadStagingReadUrl`). Until the owner
 * stores it the tool answers that it is not set up; it never fails silently.
 */

import pg from "pg";
import { bootHint, tlsOptions, withoutTlsSettings } from "./db.js";

export const SQL_MOST = 4_000;
export const ROWS_MOST = 200;
/** The most one row may weigh (Postgres's `pg_column_size` of the whole row); a heavier row is left out. */
export const ROW_BYTES_MOST = 65_536;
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

/** A refusal the database gave (a private column, the time limit), or the console's own check of the plan, with Postgres's code when it has one. */
export class StagingRefused extends Error {
  constructor(
    message: string,
    readonly code: string | null,
  ) {
    super(message);
  }
}

/** The console could not reach staging, log in, or hear back: its own trouble, for the owner, not the statement's. */
export class StagingUnreachable extends Error {}

export interface StagingReader {
  read(sql: string): Promise<StagingAnswer>;
  close(): Promise<void>;
}

const FIRST_WORDS = new Set(["select", "with", "table", "values"]);

/**
 * Why a statement is refused before it reaches the database, or null. A
 * guard for a clear answer only: `planRefusal`, the role and the read-only
 * transaction stand behind it. One statement (a trailing `;` is let
 * through), starting with a read's first word, and no `/* *\/` comment, whose
 * nesting rules would let it disagree with Postgres about what comes first.
 */
export function refusalOf(sql: string): string | null {
  if (sql.length > SQL_MOST) return `The statement is longer than ${SQL_MOST.toLocaleString("en-US")} characters.`;
  if (sql.includes("/*")) return "Leave out /* */ comments; -- comments are fine.";
  const text = statementOf(sql);
  if (!text) return "The statement is empty.";
  const first = /^[a-z]+/i.exec(text)?.[0]?.toLowerCase() ?? "";
  if (first === "explain") return "explain is not taken: send the select itself.";
  if (!FIRST_WORDS.has(first)) return `Only a read is taken: a statement starting with ${[...FIRST_WORDS].join(", ")}.`;
  if (outsideQuotes(text).includes(";")) return "Send one statement at a time.";
  return null;
}

/** The statement as it is sent: its `--` comments taken out (outside quotes), trimmed, without a trailing `;`. */
export function statementOf(sql: string): string {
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
    } else {
      out += here;
      at += 1;
    }
  }
  return out.trim().replace(/;\s*$/, "").trim();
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

/** What actually runs: the statement inside a wrapper that stops at 201 rows and leaves out rows over 64 KB. */
export const wrapped = (statement: string) =>
  `select * from (\n${statement}\n) as staging_query where pg_column_size(staging_query.*) <= ${ROW_BYTES_MOST} limit ${ROWS_MOST + 1}`;

/** The schemas a read may reach. information_schema's views are made of pg_catalog's tables. */
const SCHEMAS = new Set(["public", "pg_catalog", "information_schema"]);
/**
 * Functions a read may not call, as Postgres prints them in a plan: the ones
 * that run SQL given as text (`query_to_xml`, `table_to_xml`, ... take a
 * query or a table name in a string, so the planner never sees what they
 * read), and `set_config`, which changes a setting mid-statement.
 */
const BANNED_CALL = /\b(\w*_to_xml\w*|set_config|dblink\w*)\s*\(/i;
/** A call qualified with a schema, as a plan prints one outside the search path: `net.http_get(`, `"net"."x"(`. */
const QUALIFIED_CALL = /(?:\b([a-z_][a-z0-9_$]*)|"((?:[^"]|"")+)")\s*\.\s*(?:[a-z_][a-z0-9_$]*|"(?:[^"]|"")+")\s*\(/gi;

/**
 * Why a planned statement is refused, or null. `plan` is the JSON
 * `explain (verbose, format json)` answers. Every node's `Schema` (a scanned
 * relation or a function scan) must be one of `SCHEMAS`, and no text in the
 * plan (its outputs, filters, conditions) may call a banned function or a
 * function qualified with another schema.
 */
export function planRefusal(plan: unknown): string | null {
  const schemas = new Set<string>();
  const texts: string[] = [];
  const walk = (value: unknown, key: string | null) => {
    if (typeof value === "string") {
      if (key === "Schema") schemas.add(value);
      else texts.push(value);
    } else if (Array.isArray(value)) for (const one of value) walk(one, key);
    else if (value && typeof value === "object") for (const [name, one] of Object.entries(value)) walk(one, name);
  };
  walk(plan, null);
  const outside = [...schemas].filter((name) => !SCHEMAS.has(name));
  if (outside.length) return `It reads the ${outside.join(", ")} schema${outside.length > 1 ? "s" : ""}; only public is read here.`;
  for (const text of texts) {
    const banned = BANNED_CALL.exec(text)?.[1];
    if (banned) return `It calls ${banned}, which is not taken here: it runs SQL given as text or changes a setting.`;
    for (const found of text.matchAll(QUALIFIED_CALL)) {
      const schema = found[1] ?? found[2]?.replace(/""/g, '"') ?? "";
      if (!SCHEMAS.has(schema.toLowerCase())) return `It calls a function in the ${schema} schema; only public is read here.`;
    }
  }
  return null;
}

/** A value as JSON can carry it: a bigint or a numeric as text, a date as ISO text. */
const plain = (value: unknown): unknown => {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "bigint") return value.toString();
  if (Buffer.isBuffer(value)) return `<${value.length} bytes>`;
  return value;
};

/** True for an error Postgres sent, which carries a five-character SQLSTATE; the client's own (a timeout, a lost connection) carries none. */
const fromPostgres = (error: unknown): error is { message: string; code: string } =>
  typeof (error as { code?: unknown } | null)?.code === "string" && /^[0-9A-Z]{5}$/.test((error as { code: string }).code);

/** The console's own trouble reaching staging, with the IPv6 hint db.ts gives its own string. */
function unreachable(error: unknown): StagingUnreachable {
  const reason = (error as Error | null)?.message ?? "unknown";
  const hint = bootHint(reason)?.replace("DATABASE_URL", "STAGING_READ_DATABASE_URL");
  return new StagingUnreachable(`The console could not read staging: ${reason.slice(0, 200)}${hint ? ` ${hint}` : ""}`);
}

/**
 * A reader on its own small pool, apart from the console's own database. Each
 * read: `BEGIN READ ONLY`, a 5-second limit, the plan checked, the wrapped
 * statement through the extended protocol (which itself refuses a second
 * statement), then `ROLLBACK`. A connection whose read failed on the client's
 * side is let go, never handed out again, as db.ts does.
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
        throw unreachable(error);
      }
      let lost: Error | undefined;
      const heard = (error: Error) => {
        lost = error;
      };
      client.on("error", heard);
      // Released with an error, the connection is closed instead of going back to the pool.
      let broken: Error | undefined;
      try {
        await client.query("begin read only");
        await client.query(`set local statement_timeout = '${TIMEOUT_MS}ms'`);
        const text = wrapped(statementOf(sql));
        // The extended protocol refuses a second statement, so nothing can ride along after the explain.
        const planned = await client.query<{ "QUERY PLAN": unknown }>({ text: `explain (verbose, format json) ${text}`, queryMode: "extended" } as pg.QueryConfig);
        const refused = planRefusal(planned.rows[0]?.["QUERY PLAN"]);
        if (refused) throw new StagingRefused(refused, null);
        // `rowMode: array` keeps two columns of the same name apart.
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
        if (error instanceof StagingRefused) {
          await client.query("rollback").catch((failed: Error) => (broken = failed));
          throw error;
        }
        if (!fromPostgres(error)) {
          broken = error as Error;
          throw unreachable(error);
        }
        await client.query("rollback").catch((failed: Error) => (broken = failed));
        throw new StagingRefused(error.message, error.code);
      } finally {
        client.off("error", heard);
        client.release(lost ?? broken);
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
