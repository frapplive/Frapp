/**
 * The console's nightly backup, and the restore that proves it.
 *
 * The console's Supabase project is on the free plan, which keeps no backup
 * of its own, so once a day the console writes a copy of its own tables to
 * the console project's backups bucket (30 days kept; console-bootstrap.sh
 * owns the bucket and its rules). A copy is named for the moment it was made
 * and is never written over: a console pointed at a new, empty database
 * would otherwise replace that day's good copy with an empty one.
 *
 * What a copy holds is the rows of every table in the `console` schema, one
 * JSON line each, gzipped. Not the schema: the migrations in this repository
 * are the schema, and a restore runs them first. Not `console.sessions`: a
 * session ends within twelve hours, and a copy of that table should not be
 * something that could sign anyone in. Not Supabase's own `auth` tables: a
 * person's row there is made again by their next sign-in.
 *
 * Postgres does both conversions (`row_to_json` out, `json_populate_record`
 * in), so a column's type needs no code here. The copy is made in the server
 * rather than with `pg_dump` on the machine so that it needs no second
 * Postgres client held at the database's version, no second read of the
 * connection string, and so the restore runs in the test suite on every
 * change (backup.spec.ts) instead of on a calendar.
 *
 * The copy is built in memory. That is right for the tens of megabytes a
 * free project can hold of the console's own rows; tables that outgrow it
 * need a streamed copy, and MAX_TABLE_BYTES makes that failure loud: the
 * tables' size is asked of Postgres first, so nothing is read when they are
 * past it.
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";

import { audit } from "./audit.js";
import type { Db } from "./db.js";
import { metadataToken } from "./secrets.js";

const SCHEMA = "console";
/**
 * Tables a copy leaves out. `sessions` for the reason in the header. The
 * four `github_` tables are the console's copy of GitHub (src/github-copy.ts,
 * src/github-pulls.ts):
 * all of it is read from GitHub again by a restored console, and it would be
 * most of every backup. Of the agent door's tables (src/agent-door.ts) only
 * the connections (`agent_connections`) are copied: a token is not something a copy should hold,
 * a restored connection gets new ones when its person connects again, and
 * the call log and its sessions are too large to build in memory (keeping
 * them longer, and outside the database, is #6820). Of starting agents'
 * tables (src/starts.ts) the starts, the plans and the start queue (src/queue.ts)
 * are copied, and the start addresses are not: each holds a token, sealed, and its person stores it
 * again in a restored console. Provider keys connected from the console
 * (src/connections.ts) are left out for the same reason. Decision cards (src/cards.ts) are copied
 * with the plans they ask about, and so are epics' goes (src/goes.ts), a person's yes that nothing
 * can work out again, and the plans' journeys (src/journeys.ts): they are
 * worked out from the sessions as well, which a copy leaves out, so a restored console
 * keeps what a build's session showed. The console's settings (src/settings.ts),
 * the owner's holds (src/holds.ts: who held an issue and why, which nothing else
 * records) and its scheduled jobs' (src/jobs.ts) are copied; its stalled claims (src/stalls.ts) are not, since they are
 * worked out again from the copy of GitHub and the sessions by the next
 * hourly pass. When each account last hit its usage limit
 * (src/usage.ts) is copied: a person's mark is not worked out again. The
 * merges swept for the pull requests they included (src/close-included.ts)
 * are not: a restored console at worst sweeps the last day's merges once
 * more, and closes nothing twice. The manager's calls (src/manager/spend.ts)
 * are copied: they are small, hold counts and money only, and are the record
 * the monthly cap is summed from, so a restored console must not start the
 * month at $0.
 * Nor are the keys that make a write safe to send again (src/tool-keys.ts):
 * each lives a day, and only matters to a call still being retried.
 */
const LEFT_OUT: ReadonlySet<string> = new Set([
  "sessions",
  "github_items",
  "github_pulls",
  "github_sync",
  "github_deliveries",
  "agent_tokens",
  "agent_sessions",
  "agent_calls",
  "agent_call_details",
  "agent_start_addresses",
  "stalls",
  "included_sweeps",
  // Read from Sentry again within minutes (sentry.ts); a link to an issue is found again in the GitHub copy.
  "sentry_errors",
  "sentry_sync",
  "tool_keys",
  // Ten minutes of one-time values for forms (once.ts): nothing to bring back.
  "form_once",
  // How far each person had read the Hub, written by its page until that went (#7179): nothing reads it now.
  "hub_reads",
  // Up to 31 days of uptime checks, about 140,000 rows (uptime.ts): a restored console starts its strips again.
  "uptime_checks",
  // Provider keys connected from the console (connections.ts), sealed like start addresses: a restored console asks for them again.
  "provider_keys",
  // Speed data (speed.ts): read again from Sentry and Vercel every five minutes.
  "speed_windows",
  "speed_summaries",
  "speed_reads",
  // The API's own speed record (api-speed.ts): copying every row each night would cost more egress than the free plan
  // allows a day at 50 chapters; a restored console's record starts again from the API's next minute.
  "api_speed_minutes",
  "api_speed_hours",
  "api_speed_callers",
  // Load beside speed (api-load.ts): read again from Cloud Monitoring and PostHog.
  "api_load_minutes",
  "api_load_hours",
  "api_load_reads",
  // Saved state (item-now.ts): worked out again in full when the console boots.
  "item_now",
  // Each account's last usage meter reading (meter.ts): read again within a minute, and trusted only while fresh.
  "account_meters",
  // Two weeks of those readings for the Usage chart (meter.ts): the chart starts again from the next reading.
  "account_meter_readings",
  // The console's own count of its database egress (db-egress.ts, #7776): a restored console counts again from its first minute.
  "db_egress_days",
]);
/**
 * What a migration since dropped on purpose, so an older copy that still holds it restores into a newer release: those
 * tables, and those rows, are left out. Any other table a copy names that this release lacks is still refused, since a
 * newer copy restored into an older release would lose it.
 */
const DROPPED_TABLES: ReadonlySet<string> = new Set([
  // 0059 (#8328): the Stitch track's tables.
  "stitch_pulls",
  "stitch_reviews",
  "repo_writers",
]);
const DROPPED_ROWS: Readonly<Record<string, (row: Record<string, unknown>) => boolean>> = {
  // 0059 (#8328): the Stitch review starts, and their rows in line.
  agent_starts: (row) => row.kind === "review",
  agent_queue: (row) => row.kind === "review",
};
const FORMAT = 1;
/** The most the backed-up tables may take on disk (rows, indexes and all) for a copy to be built in memory. */
const MAX_TABLE_BYTES = 100 * 1024 * 1024;
/** A backup older than this is shown as late on the Health page. */
export const BACKUP_LATE_HOURS = 36;

const quoted = (name: string) => `"${name.replace(/"/g, '""')}"`;
const tableRef = (table: string) => `${quoted(SCHEMA)}.${quoted(table)}`;

/** Every table of the console's schema, whether or not a copy takes it. */
async function allTables(db: Db): Promise<string[]> {
  const { rows } = await db.query<{ table_name: string }>(
    "select table_name from information_schema.tables where table_schema = $1 and table_type = 'BASE TABLE' order by table_name",
    [SCHEMA],
  );
  return rows.map((row) => row.table_name);
}

/** The tables a copy holds. */
export async function tablesBackedUp(db: Db): Promise<string[]> {
  return (await allTables(db)).filter((table) => !LEFT_OUT.has(table));
}

export interface Archive {
  body: Buffer;
  tables: number;
  rows: number;
}

/** Copies every backed-up table as it stood at one moment. */
export async function exportDatabase(db: Db, now = new Date(), maxTableBytes = MAX_TABLE_BYTES): Promise<Archive> {
  return db.transaction(async (tx) => {
    // One snapshot for the whole copy, so two tables cannot disagree.
    await tx.exec("set transaction isolation level repeatable read read only");
    const tables = await tablesBackedUp(tx);
    // Asked before a row is read: a process that ran out of memory building
    // the copy would be restarted and try again, and say nothing.
    let bytes = 0;
    for (const table of tables) {
      const size = await tx.query<{ n: string | number }>("select pg_total_relation_size($1::regclass) as n", [tableRef(table)]);
      bytes += Number(size.rows[0]?.n ?? 0);
    }
    if (bytes > maxTableBytes) {
      throw new Error(`The console's tables take ${bytes} bytes, more than a copy built in memory allows (${maxTableBytes}). The backup needs a streamed copy.`);
    }
    const lines = [JSON.stringify({ format: FORMAT, schema: SCHEMA, at: now.toISOString(), tables })];
    let rows = 0;
    for (const table of tables) {
      const result = await tx.query<{ row: string }>(`select row_to_json(t)::text as row from ${tableRef(table)} t`);
      for (const { row } of result.rows) lines.push(`{"table":${JSON.stringify(table)},"row":${row}}`);
      rows += result.rows.length;
    }
    const body = gzipSync(Buffer.from(lines.join("\n") + "\n", "utf8"));
    return { body, tables: tables.length, rows };
  });
}

/**
 * Puts a copy's rows back. Only into empty tables, so it can never mix a
 * copy into live rows, and all or nothing: a row that will not go in leaves
 * the database as it was.
 */
export async function restoreDatabase(db: Db, body: Buffer): Promise<{ tables: number; rows: number }> {
  const [first, ...rest] = gunzipSync(body).toString("utf8").split("\n").filter(Boolean);
  const header = JSON.parse(first ?? "{}") as { format?: unknown; schema?: unknown; tables?: unknown };
  if (header.format !== FORMAT || header.schema !== SCHEMA || !Array.isArray(header.tables)) {
    throw new Error("This is not a console backup this version can read.");
  }
  const named = (header.tables as string[]).filter((table) => !DROPPED_TABLES.has(table));
  return db.transaction(async (tx) => {
    const present = new Set(await tablesBackedUp(tx));
    for (const table of named) {
      if (!present.has(table)) throw new Error(`The backup holds ${SCHEMA}.${table}, which this version of the console does not have.`);
      const { rows } = await tx.query<{ n: string | number }>(`select count(*) as n from ${tableRef(table)}`);
      if (Number(rows[0]?.n ?? 0) > 0) throw new Error(`${SCHEMA}.${table} already holds rows. A restore only fills an empty database.`);
    }
    // The columns a row may fill: those the table has today, less any
    // Postgres computes itself.
    const { rows: columns } = await tx.query<{ table_name: string; column_name: string }>(
      "select table_name, column_name from information_schema.columns where table_schema = $1 and is_generated = 'NEVER'",
      [SCHEMA],
    );
    const fillable = new Map<string, Set<string>>();
    for (const { table_name: table, column_name: column } of columns) {
      fillable.set(table, (fillable.get(table) ?? new Set()).add(column));
    }
    let count = 0;
    for (const line of rest) {
      const { table, row } = JSON.parse(line) as { table: string; row: Record<string, unknown> | null };
      if (DROPPED_TABLES.has(table) || (row && DROPPED_ROWS[table]?.(row))) continue;
      if (!named.includes(table)) throw new Error(`The backup has a row for ${table}, which its own header does not list.`);
      // Only the columns the copy has are named, so a column a later
      // migration added takes its default instead of a null, and one it
      // dropped is left behind.
      const names = Object.keys(row ?? {}).filter((column) => fillable.get(table)?.has(column));
      if (names.length === 0) throw new Error(`A row of ${table} in the backup has no column this version of the console has.`);
      const list = names.map(quoted).join(", ");
      // A copied id is kept as it was, also where the column numbers itself.
      await tx.query(
        `insert into ${tableRef(table)} (${list}) overriding system value select ${list} from json_populate_record(null::${tableRef(table)}, $1::json)`,
        [JSON.stringify(row)],
      );
      count += 1;
    }
    // A column that numbers itself carries on after the highest id restored.
    const { rows: identities } = await tx.query<{ table_name: string; column_name: string }>(
      "select table_name, column_name from information_schema.columns where table_schema = $1 and is_identity = 'YES'",
      [SCHEMA],
    );
    for (const { table_name: table, column_name: column } of identities) {
      if (!named.includes(table)) continue;
      await tx.query(
        `select setval(pg_get_serial_sequence($1, $2), greatest((select max(${quoted(column)}) from ${tableRef(table)}), 1), ` +
          `(select count(*) > 0 from ${tableRef(table)}))`,
        [`${SCHEMA}.${table}`, column],
      );
    }
    return { tables: named.length, rows: count };
  });
}

/** Where copies are kept. `put` refuses a name that is already there. */
export interface BackupStore {
  put(name: string, body: Buffer): Promise<void>;
  get(name: string): Promise<Buffer>;
}

/** The console project's backups bucket, written with the machine's own identity. */
export function bucketStore(bucket: string, fetchImpl: typeof fetch = fetch): BackupStore {
  const base = "https://storage.googleapis.com";
  const authorized = async () => ({ Authorization: `Bearer ${await metadataToken(fetchImpl)}` });
  return {
    async put(name, body) {
      // ifGenerationMatch=0: only when the bucket has no object of this name.
      const url = `${base}/upload/storage/v1/b/${encodeURIComponent(bucket)}/o?uploadType=media&ifGenerationMatch=0&name=${encodeURIComponent(name)}`;
      const response = await fetchImpl(url, {
        method: "POST",
        headers: { ...(await authorized()), "Content-Type": "application/gzip" },
        body: new Uint8Array(body),
        signal: AbortSignal.timeout(120_000),
      });
      if (response.status === 412) throw new Error(`The backups bucket already holds ${name}, and a backup is never written over.`);
      if (!response.ok) throw new Error(`The backups bucket answered HTTP ${response.status} for ${name}.`);
    },
    async get(name) {
      const url = `${base}/storage/v1/b/${encodeURIComponent(bucket)}/o/${encodeURIComponent(name)}?alt=media`;
      const response = await fetchImpl(url, { headers: await authorized(), signal: AbortSignal.timeout(120_000) });
      if (!response.ok) throw new Error(`The backups bucket answered HTTP ${response.status} for ${name}.`);
      return Buffer.from(await response.arrayBuffer());
    },
  };
}

/** A directory, for a developer's machine and the tests. */
export function directoryStore(directory: string): BackupStore {
  return {
    // async, so a refused write is a rejected promise as the bucket's is.
    async put(name, body) {
      const path = join(directory, name);
      mkdirSync(dirname(path), { recursive: true });
      // "wx": fail when the file is already there, as the bucket does.
      writeFileSync(path, body, { flag: "wx" });
    },
    get: (name) => Promise.resolve(readFileSync(join(directory, name))),
  };
}

/** The store this run uses, or null when it keeps no backups (a developer's machine by default). */
export function storeFor({ bucket, directory }: { bucket: string | null; directory?: string | undefined }): BackupStore | null {
  if (directory) return directoryStore(directory);
  return bucket ? bucketStore(bucket) : null;
}

/** When the newest backup was made, from the audit log, which is where a backup is recorded. */
export async function lastBackupAt(db: Db): Promise<Date | null> {
  const { rows } = await db.query<{ at: Date | string }>("select at from console.audit_log where action = 'backup' order by at desc limit 1");
  return rows[0] ? new Date(rows[0].at) : null;
}

const day = (date: Date) => date.toISOString().slice(0, 10);
/** `database/2026-12-05T00-20-00Z.ndjson.gz`: the moment in UTC, with no character a shell or a URL minds. */
export const backupName = (at: Date) => `database/${at.toISOString().slice(0, 19).replace(/:/g, "-")}Z.ndjson.gz`;

/**
 * Makes today's backup if there is none yet. Called every hour, so a failed
 * one is tried again within the hour, and a restart never makes a second.
 * "Today" is the day in UTC, and whether there is one is read from this
 * database's own audit log, so a new, empty database makes a first copy of
 * its own beside the old ones. Returns the object's name when it made one.
 */
export async function backUpIfDue(db: Db, store: BackupStore, now = new Date()): Promise<string | null> {
  const last = await lastBackupAt(db);
  if (last && day(last) === day(now)) return null;
  const archive = await exportDatabase(db, now);
  const name = backupName(now);
  await store.put(name, archive.body);
  await audit(db, "backup", null, { object: name, bytes: archive.body.length, tables: archive.tables, rows: archive.rows });
  return name;
}
