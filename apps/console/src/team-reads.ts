/**
 * What the daily Beta Watch reads of the app's own databases (#7943), through the console instead of a Supabase
 * connector of its own (Paul, 2026-12-14: the console is the agents' knowledge manager).
 *
 * - The team's Dev Discussion channel on staging: `console_reader.dev_channel_messages(since)`, a function that can
 *   read that one channel of the team's chapter and nothing else (supabase/migrations, 20261214165014).
 * - Database health, staging or production: the slow statements from `console_reader.top_queries` (quoted strings
 *   already blanked, 20261213234541) held to the beta-watch skill's bar, and the big-table scans from
 *   `console_reader.table_scans()`.
 * - Postgres's errors, staging or production: Supabase keeps its logs outside the database, so they are read from
 *   Supabase's Management API with `SUPABASE_LOGS_TOKEN`, one fixed query, at most 24 hours.
 *
 * Each database read logs in as `console_reader` with the strings `staging_query` and the hourly statistics already
 * use (`STAGING_READ_DATABASE_URL`, `PRODUCTION_READ_DATABASE_URL`), in `begin read only` with a 5-second limit, on a
 * connection of its own that is closed after the read. Until the owner stores a string or the token, the read says
 * which one is missing (`TeamNotSetUp`); it never fails silently.
 */

import pg from "pg";

import { tlsOptions, withoutTlsSettings } from "./db.js";
import { withoutSecretShapes } from "./secret-shapes.js";
import type { Env } from "./speed.js";

/** The Supabase project of each environment, as the beta-watch skill names them. */
export const PROJECT_REF: Record<Env, string> = {
  staging: "hnoyzpidbmizhbqaiity",
  production: "unttyvyfezddlyafcydh",
};
/** The secret each environment's database is read with. */
export const READ_URL_SECRET: Record<Env, string> = {
  staging: "STAGING_READ_DATABASE_URL",
  production: "PRODUCTION_READ_DATABASE_URL",
};
export const LOGS_TOKEN_SECRET = "SUPABASE_LOGS_TOKEN";

const TIMEOUT_MS = 5_000;
/** The longest window Supabase's log query takes. */
export const LOG_WINDOW_MOST_MS = 24 * 3_600_000;

/** A read the console cannot make until the owner stores `secret`. */
export class TeamNotSetUp extends Error {
  constructor(readonly secret: string) {
    super(
      `The console holds no ${secret} yet, so this was not read. The owner stores it in the console's Infisical project (developer-console.md § Beta Watch's reads).`,
    );
  }
}

/** A read that was made and failed: the database or Supabase refused it, or did not answer. */
export class TeamReadFailed extends Error {}

export interface DevMessage {
  id: string;
  created_at: string;
  edited_at: string | null;
  /** The author's first name, the part of their display name before its first space. */
  author: string;
  reply_to_id: string | null;
  thread_root_id: string | null;
  content: string;
  attachments: number;
}

export interface SlowStatement {
  queryid: string;
  role: string;
  calls: number;
  total_ms: number;
  mean_ms: number;
  /** The normalized statement, every quoted string blanked, cut to 300 characters. */
  query: string;
}

export interface TableScan {
  relname: string;
  n_live_tup: number;
  seq_scan: number;
  seq_tup_read: number;
  idx_scan: number;
}

export interface PostgresError {
  sev: string;
  code: string | null;
  msg: string;
  n: number;
  first: string | null;
  last: string | null;
}

export interface TeamReads {
  devChannel(since: Date): Promise<DevMessage[]>;
  statements(env: Env): Promise<SlowStatement[]>;
  tableScans(env: Env): Promise<TableScan[]>;
  postgresErrors(env: Env, start: Date, end: Date): Promise<PostgresError[]>;
}

/** Roles whose statements count: the API's and the dashboard's, never Supabase's own services. */
const COUNTED_ROLES = new Set([
  "authenticator",
  "authenticated",
  "service_role",
  "postgres",
]);
/** Supabase's own statements the bar leaves out (the skill's § Database health). */
const LEFT_OUT = [
  /pg_timezone_names/i,
  /realtime\./i,
  /pg_available_extension/i,
];

/** The skill's bar for a slow statement: at least 20 calls, a mean over 150 ms, a counted role, not Supabase's own. The 15 costliest. */
export function slowOnes(rows: readonly SlowStatement[]): SlowStatement[] {
  return rows
    .filter(
      (row) =>
        COUNTED_ROLES.has(row.role) &&
        row.calls >= 20 &&
        row.mean_ms > 150 &&
        !LEFT_OUT.some((pattern) => pattern.test(row.query)),
    )
    .sort((a, b) => b.total_ms - a.total_ms)
    .slice(0, 15);
}

/** The one log query Postgres's errors are read with: counts by severity, code and the message's first 200 characters. */
export const ERROR_LOG_SQL = `select severity_text as sev, log_attributes['parsed.sql_state_code'] as code,
  substring(event_message, 1, 200) as msg, count(*) as n,
  min(timestamp) as first, max(timestamp) as last
from logs
where source = 'postgres_logs' and severity_text in ('ERROR', 'FATAL', 'PANIC')
group by sev, code, msg order by n desc limit 25`;

const num = (value: unknown): number => {
  const n = typeof value === "string" ? Number(value) : value;
  return typeof n === "number" && Number.isFinite(n) ? n : 0;
};
const text = (value: unknown): string | null =>
  typeof value === "string" ? value : value == null ? null : String(value);
const iso = (value: unknown): string | null =>
  value instanceof Date ? value.toISOString() : text(value);
/** A log time: Supabase answers microseconds since the epoch, or an ISO string. */
const logTime = (value: unknown): string | null => {
  if (typeof value === "number" && Number.isFinite(value))
    return new Date(Math.round(value / 1_000)).toISOString();
  return text(value);
};

export interface TeamReadsOptions {
  /** The connection string of an environment's database as `console_reader`, or null while none is stored. */
  url(env: Env): Promise<string | null>;
  /** Supabase's Management API token for the log read, or null while none is stored. */
  logsToken(): Promise<string | null>;
  fetch: typeof fetch;
  ca?: string | null;
}

export function createTeamReads({
  url,
  logsToken,
  fetch: fetchImpl,
  ca = null,
}: TeamReadsOptions): TeamReads {
  /** One read on a connection of its own: read only, 5 seconds, closed after. */
  async function read<T>(
    env: Env,
    run: (client: pg.Client) => Promise<T>,
  ): Promise<T> {
    const found = await url(env);
    if (!found) throw new TeamNotSetUp(READ_URL_SECRET[env]);
    const client = new pg.Client({
      connectionString: withoutTlsSettings(found),
      ssl: tlsOptions(found, ca),
      connectionTimeoutMillis: TIMEOUT_MS,
      query_timeout: TIMEOUT_MS + 2_000,
    });
    // A lost connection after the read is not the read's failure.
    client.on("error", () => {});
    try {
      await client.connect();
      await client.query("begin read only");
      await client.query(`set local statement_timeout = '${TIMEOUT_MS}ms'`);
      const answer = await run(client);
      await client.query("rollback");
      return answer;
    } catch (error) {
      // The message only: a connection error can carry the connection string's host, never its password.
      throw new TeamReadFailed(
        `The ${env} database did not answer the read: ${((error as Error | null)?.message ?? "unknown").slice(0, 200)}`,
      );
    } finally {
      await client.end().catch(() => {});
    }
  }

  return {
    async devChannel(since) {
      return read("staging", async (client) => {
        const result = await client.query<Record<string, unknown>>(
          "select id::text, created_at, edited_at, author, reply_to_id::text, thread_root_id::text, content, attachments from console_reader.dev_channel_messages($1)",
          [since],
        );
        return result.rows.map((row) => ({
          id: text(row.id) ?? "",
          created_at: iso(row.created_at) ?? "",
          edited_at: iso(row.edited_at),
          author: text(row.author) ?? "",
          reply_to_id: text(row.reply_to_id),
          thread_root_id: text(row.thread_root_id),
          content: withoutSecretShapes(text(row.content) ?? "", "[hidden]"),
          attachments: num(row.attachments),
        }));
      });
    },

    async statements(env) {
      return read(env, async (client) => {
        const result = await client.query<Record<string, unknown>>(
          "select queryid::text, role_name, query, calls, total_ms, mean_ms from console_reader.top_queries(100)",
        );
        return slowOnes(
          result.rows.map((row) => ({
            queryid: text(row.queryid) ?? "",
            role: text(row.role_name) ?? "",
            calls: num(row.calls),
            total_ms: Math.round(num(row.total_ms)),
            mean_ms: Math.round(num(row.mean_ms)),
            query: text(row.query) ?? "",
          })),
        );
      });
    },

    async tableScans(env) {
      return read(env, async (client) => {
        const result = await client.query<Record<string, unknown>>(
          "select relname, n_live_tup, seq_scan, seq_tup_read, idx_scan from console_reader.table_scans()",
        );
        return result.rows.map((row) => ({
          relname: text(row.relname) ?? "",
          n_live_tup: num(row.n_live_tup),
          seq_scan: num(row.seq_scan),
          seq_tup_read: num(row.seq_tup_read),
          idx_scan: num(row.idx_scan),
        }));
      });
    },

    async postgresErrors(env, start, end) {
      const token = await logsToken();
      if (!token) throw new TeamNotSetUp(LOGS_TOKEN_SECRET);
      const query = new URLSearchParams({
        sql: ERROR_LOG_SQL,
        iso_timestamp_start: start.toISOString(),
        iso_timestamp_end: end.toISOString(),
      });
      let response: Response;
      try {
        response = await fetchImpl(
          `https://api.supabase.com/v1/projects/${PROJECT_REF[env]}/analytics/endpoints/logs.all?${query}`,
          {
            headers: {
              authorization: `Bearer ${token}`,
              accept: "application/json",
            },
            redirect: "error",
            signal: AbortSignal.timeout(TIMEOUT_MS),
          },
        );
      } catch {
        throw new TeamReadFailed(
          "Supabase's log API did not answer within 5 seconds.",
        );
      }
      if (!response.ok)
        throw new TeamReadFailed(
          `Supabase's log API refused the read (HTTP ${response.status}).${response.status === 401 || response.status === 403 ? ` Check ${LOGS_TOKEN_SECRET} reaches the ${env} project.` : ""}`,
        );
      const body = (await response.json().catch(() => null)) as {
        result?: unknown;
        error?: unknown;
      } | null;
      if (body?.error)
        throw new TeamReadFailed(
          `Supabase's log API answered an error: ${String(typeof body.error === "string" ? body.error : JSON.stringify(body.error)).slice(0, 200)}`,
        );
      const rows = Array.isArray(body?.result)
        ? (body.result as Record<string, unknown>[])
        : [];
      return rows.map((row) => ({
        sev: text(row.sev) ?? "",
        code: text(row.code),
        msg: withoutSecretShapes(text(row.msg) ?? "", "[hidden]"),
        n: num(row.n),
        first: logTime(row.first),
        last: logTime(row.last),
      }));
    },
  };
}
