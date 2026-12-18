// The chapter move (#7334): staging's data becomes production's.
//
// Paul's chapter has lived on staging since 2026-11-24 while production held no
// real chapter. The move puts it on production once, so one copy of Frapp
// serves everyone (#7333). Production has nothing of its own worth merging
// with, so the move is not a row-by-row copy of one chapter: it is a restore
// of staging's whole dump into production through `db-restore.sh --data-only`,
// the path the restore rehearsals already prove, with two additions that live
// here:
//
//   KEPT_TABLES     the few tables whose rows are production's own and must
//                   survive. They are left out of the load.
//   CLEARED_TABLES  rows that only mean something on staging (a device's push
//                   token for the Staging app, a sign-in session, a Google
//                   Calendar grant made to staging's client). They are emptied
//                   after the load, in the same transaction.
//
// Every id is kept. Storage paths, the sealed AI text's context and several
// uuid[] and jsonb columns hold chapter, member, channel and message ids, so
// a copy that issued new ids would have to rewrite all of them
// (docs/ops/database/chapter-move.md § Why a whole-database load).
//
// This file is the decisions, with no I/O, so they are testable
// (scripts/ci/__tests__/chapter-move.test.mjs). `chapter-move-run.mjs` is the
// I/O around them.

/**
 * The target's own rows. Each is left out of the load, so production keeps
 * what it holds. A table here must not reference a table the load replaces:
 * `db-restore.sh` empties those without CASCADE, and the TRUNCATE refuses.
 *
 * What keeps a table is the load itself: its rows are dropped from the file
 * and it is not in the TRUNCATE. `compareCounts` then checks it did not
 * shrink. It may grow, because production is live while the load runs.
 */
export const KEPT_TABLES = Object.freeze([
  {
    table: "public.waitlist_signups",
    why: "Real sign-ups from frapp.live's waitlist. Staging's are tests.",
  },
  {
    table: "public.api_wake",
    why: "The production API's own address, written by that API when it boots.",
  },
  {
    table: "public.stripe_webhook_events",
    why: "Which Stripe events production has already handled.",
  },
  {
    table: "public.staging_app_builds",
    why: "The Staging app's installable builds. Production never reads it and keeps it empty.",
  },
  {
    table: "public.staging_app_runtime",
    why: "The Staging app's update runtime. Production never reads it and keeps it empty.",
  },
  {
    table: "auth.schema_migrations",
    why: "The auth server's own migration ledger. `db-backup.sh` never dumps it, so every target keeps its own.",
  },
]);

/**
 * Rows that are true only of staging, emptied after the load. In the order
 * they are deleted: a table before the one it references, because the
 * deletes run with `session_replication_role = replica`, where no ON DELETE
 * CASCADE fires and no trigger runs (`cleanupSql` refuses any other session).
 * So a table that references one of these is listed too, or the foreign-key
 * check after the move reports its rows as pointing at nothing.
 */
export const CLEARED_TABLES = Object.freeze([
  {
    table: "public.member_devices",
    why: "Each row names a sign-in session, and no session moves.",
  },
  {
    table: "auth.mfa_amr_claims",
    why: "Belongs to a session.",
  },
  {
    table: "auth.refresh_tokens",
    why: "Belongs to a session.",
  },
  {
    table: "auth.sessions",
    why: "Staging's sessions. Production signs its tokens with another key, so everyone signs in again.",
  },
  {
    table: "auth.saml_relay_states",
    why: "Belongs to a sign-in that was half way through.",
  },
  {
    table: "auth.flow_state",
    why: "Sign-ins that were half way through on staging.",
  },
  {
    // `auth.users` keeps its own copy of the newest code's hash, and that
    // moves with the member: a six-digit code staging emailed in the hour
    // before the move still signs its owner in on production until it expires.
    table: "auth.one_time_tokens",
    why: "Sign-in links staging sent that were never used.",
  },
  {
    table: "public.push_receipt_tickets",
    why: "Belongs to a push token.",
  },
  {
    table: "public.push_tokens",
    why: "Tokens for the Frapp Staging app. A phone registers a new one when Frapp opens.",
  },
  {
    table: "public.google_calendar_oauth_states",
    why: "Google Calendar connections that were half way through on staging.",
  },
  {
    table: "public.google_calendar_connections",
    why: "Grants made to staging's Google client, sealed with staging's key. A member connects again.",
  },
  {
    table: "public.discord_oauth_states",
    why: "Discord connections that were half way through on staging.",
  },
  {
    table: "public.calendar_feeds",
    why: "Feed links that name staging's API address, sealed with staging's key. A member adds the new link.",
  },
]);

const TABLE_NAME = /^[a-z_]+\.[a-z0-9_]+$/;

/** `schema.table` as a quoted SQL identifier. Refuses anything else. */
export function quoteTable(table) {
  if (!TABLE_NAME.test(table)) {
    throw new Error(`Not a schema.table name: ${JSON.stringify(table)}`);
  }
  const [schema, name] = table.split(".");
  return `"${schema}"."${name}"`;
}

/**
 * The SQL `db-restore.sh --after-load` runs once the data is in: one DELETE
 * per cleared table, in order. DELETE, not TRUNCATE: TRUNCATE refuses a table
 * another table references even when that other table is already empty.
 *
 * It first refuses a session that is not in `replica` mode. In any other, a
 * DELETE fires the table's triggers and cascades into tables this list never
 * named, and nothing afterwards would show it happened.
 */
export function cleanupSql(cleared = CLEARED_TABLES) {
  const lines = [
    "-- Written by scripts/chapter-move-run.mjs from CLEARED_TABLES in",
    "-- scripts/chapter-move.mjs. Runs inside db-restore.sh's transaction.",
    "DO $$ BEGIN",
    "  IF current_setting('session_replication_role') <> 'replica' THEN",
    "    RAISE EXCEPTION 'the cleanup after the load must run with session_replication_role = replica, and this session has %', current_setting('session_replication_role');",
    "  END IF;",
    "END $$;",
  ];
  for (const { table, why } of cleared) {
    lines.push(`-- ${why}`);
    lines.push(`DELETE FROM ${quoteTable(table)};`);
  }
  return `${lines.join("\n")}\n`;
}

/**
 * Rows per table in a `supabase db dump --data-only --use-copy` file, read a
 * line at a time. A table the dump names with no rows counts 0, so "the dump
 * has this table and it is empty" differs from "the dump has no such table".
 *
 * @param {AsyncIterable<string> | Iterable<string>} lines
 * @returns {Promise<Map<string, number>>}
 */
export async function copyCounts(lines) {
  const counts = new Map();
  let current = null;
  for await (const line of lines) {
    if (current === null) {
      const match = /^COPY "([a-z_]+)"\."([a-z0-9_]+)" /.exec(line);
      if (match) {
        current = `${match[1]}.${match[2]}`;
        counts.set(current, counts.get(current) ?? 0);
      }
      continue;
    }
    // COPY's end-of-data marker. A row whose text is a backslash and a dot is
    // written `\\.` by COPY, so this line can only be the marker.
    if (line === "\\.") {
      current = null;
      continue;
    }
    counts.set(current, counts.get(current) + 1);
  }
  if (current !== null) {
    throw new Error(
      `The dump ends inside the rows of ${current}: it is cut short.`,
    );
  }
  return counts;
}

/**
 * What every table should hold after the move, against what it holds.
 *
 * @param {Map<string, number>} dumped   rows per table in staging's dump
 * @param {Map<string, number>} actual   rows per table in the target now
 * @param {Map<string, number>} before   rows per kept table before the load
 * @returns {{ problems: string[], notes: string[], rows: Array<{ table: string, kind: string, dumped: number | null, actual: number | null }> }}
 */
export function compareCounts(
  dumped,
  actual,
  before,
  { kept = KEPT_TABLES, cleared = CLEARED_TABLES } = {},
) {
  const keptNames = new Set(kept.map((entry) => entry.table));
  const clearedNames = new Set(cleared.map((entry) => entry.table));
  const problems = [];
  const notes = [];
  const rows = [];
  const tables = [...new Set([...dumped.keys(), ...actual.keys()])].sort();
  for (const table of tables) {
    // The ledger is written by `db push`, never by the load.
    if (table.startsWith("supabase_migrations.")) continue;
    const inDump = dumped.has(table) ? dumped.get(table) : null;
    const now = actual.has(table) ? actual.get(table) : null;
    if (keptNames.has(table)) {
      rows.push({ table, kind: "kept", dumped: inDump, actual: now });
      const was = before.get(table);
      if (was === undefined) {
        problems.push(
          `${table} is kept, but its count before the load was never taken.`,
        );
      } else if (now === null || now < was) {
        problems.push(
          `${table} is kept and had ${was} rows before the load, but has ${now ?? "no table"} now.`,
        );
      } else if (now > was) {
        // Production is live during the load: a waitlist sign-up or a Stripe
        // event can land between the two counts. More rows is the target
        // writing to its own table, which is what keeping it means.
        notes.push(
          `${table} is kept and grew from ${was} to ${now} rows while the load ran: the target's own writes.`,
        );
      }
      continue;
    }
    if (clearedNames.has(table)) {
      rows.push({ table, kind: "cleared", dumped: inDump, actual: now });
      if (now !== 0) {
        problems.push(`${table} should be empty after the move, but has ${now} rows.`);
      }
      continue;
    }
    rows.push({ table, kind: "moved", dumped: inDump, actual: now });
    if (inDump === null) {
      // A table the dump never named was not emptied either, so whatever the
      // target held is still there. Empty is fine; rows are production's own
      // data sitting beside staging's, which nobody decided.
      if (now !== 0) {
        problems.push(
          `${table} is not in staging's dump, and the target still holds ${now} rows of its own. Keep it on purpose (KEPT_TABLES) or find out why the dump lacks it.`,
        );
      }
      continue;
    }
    if (now === null) {
      problems.push(`${table} is in staging's dump but not in the target.`);
    } else if (now !== inDump) {
      problems.push(
        `${table}: the dump has ${inDump} rows, the target has ${now}.`,
      );
    }
  }
  for (const name of [...keptNames, ...clearedNames]) {
    if (!actual.has(name)) {
      problems.push(
        `${name} is listed in scripts/chapter-move.mjs but is not a table in the target.`,
      );
    }
  }
  return { problems, notes, rows };
}

/**
 * The schemas whose tables the checks count: the ones the dump carries rows
 * for, less the migration ledger, which `db push` writes and the load never
 * does. Read from the dump so that a schema `db-backup.sh` starts or stops
 * dumping is counted or left alone without a second list to change here.
 *
 * @param {Map<string, number>} dumped rows per table in the dump
 * @returns {string[]}
 */
export function dumpSchemas(dumped) {
  const schemas = new Set();
  for (const table of dumped.keys()) {
    const schema = table.slice(0, table.indexOf("."));
    if (schema !== "supabase_migrations") schemas.add(schema);
  }
  return [...schemas].sort();
}

/**
 * One query per foreign key that counts the rows pointing at nothing. The
 * load runs with foreign keys off, and the kept and cleared tables are the
 * two places where it does not carry a consistent whole, so this is what
 * catches a table that should have been cleared with its parent.
 *
 * @param {Array<{ name: string, child: string, parent: string, child_columns: string[], parent_columns: string[] }>} keys
 */
export function orphanQueries(keys) {
  return keys.map((key) => {
    if (key.child_columns.length !== key.parent_columns.length || key.child_columns.length === 0) {
      throw new Error(`Foreign key ${key.name} has mismatched columns.`);
    }
    const quote = (column) => `"${column.replaceAll('"', '""')}"`;
    const set = key.child_columns
      .map((column) => `c.${quote(column)} IS NOT NULL`)
      .join(" AND ");
    const join = key.child_columns
      .map((column, index) => `p.${quote(key.parent_columns[index])} = c.${quote(column)}`)
      .join(" AND ");
    return {
      name: key.name,
      child: key.child,
      parent: key.parent,
      // A foreign key with a null in any column is not checked by Postgres
      // (MATCH SIMPLE), so neither is it here.
      sql: `SELECT count(*)::int AS orphans FROM ${quoteTable(key.child)} c WHERE ${set} AND NOT EXISTS (SELECT 1 FROM ${quoteTable(key.parent)} p WHERE ${join})`,
    };
  });
}

/** The flags `db-restore.sh` takes for the kept tables. */
export function keepTableArgs(kept = KEPT_TABLES) {
  return kept.flatMap(({ table }) => {
    quoteTable(table);
    return ["--keep-table", table];
  });
}

/**
 * Which lines of `db-restore.sh`'s output may go to a public log when the dump
 * is of real people. The script's own lines carry no data, and that includes
 * its refusal of a target whose migrations differ from the dump's, which
 * names the versions on each side. A Postgres ERROR line names the constraint
 * or the type that failed; where it goes on to quote the value (`invalid
 * input syntax for type uuid: "..."`), the value is cut. Everything else is
 * held back: DETAIL and CONTEXT quote the failing row.
 *
 * @param {string} output
 * @returns {{ shown: string[], held: number }}
 */
export function safeLoadLines(output) {
  const shown = [];
  let held = 0;
  for (const line of output.split("\n")) {
    if (line.trim() === "") continue;
    if (/^(==> | {4}\S|Error: |::warning::| {2}only in (dump|target): [0-9 ]*$|Run 'supabase db push' )/.test(line)) {
      shown.push(line);
    } else if (/^(psql:[^ ]*:\d+: )?ERROR: /.test(line)) {
      shown.push(line.replace(/: ".*$/, ': "(value not shown)"'));
    } else {
      held += 1;
    }
  }
  return { shown, held };
}
