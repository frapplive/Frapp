#!/usr/bin/env node
// Does a data dump fit the database it is about to be loaded into?
//
// `db-restore.sh --data-only` checks that both sides applied the same repo
// migrations. That covers the schemas the repo owns. It does not cover `auth`,
// whose tables Supabase's auth service creates and alters on its own schedule:
// two projects, or a project and a local stack, can sit at the same repo
// migration and still differ there. The first rehearsal of the chapter move on
// staging's real data stopped on exactly that (2026-12-17: staging's `auth` had
// a table the runner's stack did not, #7334).
//
// So, before anything is emptied:
//   - a table the dump names that the target lacks, with no rows in the dump,
//     is left out of the load and said so (`skip`);
//   - the same with rows is a refusal, because those rows would be dropped;
//   - a column the dump's rows carry that the target's table lacks is a
//     refusal, because COPY would stop on it half way through the load;
//   - the same with no rows in the dump is emptied and not loaded (`empty`):
//     the target's table ends as the dump has it, with nothing in it, and the
//     COPY line that names the missing column never runs.
// A refusal names tables and columns, never a row.
//
//   node scripts/lib/dump-fit.mjs <data.sql> <target-columns.txt>
//
// <target-columns.txt> is one `schema.table.column` a line
// (scripts/lib/table-columns.sql). Prints one line per table to treat
// differently, `skip schema.table` or `empty schema.table`. Exits 1 with the
// refusals on stderr, each on a line `db-restore.sh`'s public-log filter
// shows (scripts/chapter-move.mjs `safeLoadLines`).
//
// Unit tests: scripts/ci/__tests__/dump-fit.test.mjs.

import { createReadStream, readFileSync } from "node:fs";
import { createInterface } from "node:readline";

import { isInvokedDirectly } from "../ci/lib/invoked-directly.mjs";

const COPY_HEADER = /^COPY "([a-z_]+)"\."([a-z0-9_]+)" \((.*)\) FROM stdin;$/;

/**
 * Every table a pg_dump data file fills: its row count and the columns its
 * rows carry, read from the `COPY` blocks without holding the rows.
 *
 * @param {AsyncIterable<string> | Iterable<string>} lines
 * @returns {Promise<Map<string, { rows: number, columns: string[] }>>}
 */
export async function copyShapes(lines) {
  const shapes = new Map();
  let current = null;
  for await (const line of lines) {
    if (current === null) {
      const match = COPY_HEADER.exec(line);
      if (match) {
        current = `${match[1]}.${match[2]}`;
        const columns = match[3].split(", ").map((name) => name.replace(/^"|"$/g, ""));
        const seen = shapes.get(current);
        shapes.set(current, { rows: seen?.rows ?? 0, columns: seen?.columns ?? columns });
      }
      continue;
    }
    // COPY's end-of-data marker. A row whose text is a backslash and a dot is
    // written `\\.` by COPY, so this line can only be the marker.
    if (line === "\\.") {
      current = null;
      continue;
    }
    shapes.get(current).rows += 1;
  }
  if (current !== null) {
    throw new Error(`The dump ends inside the rows of ${current}: it is cut short.`);
  }
  return shapes;
}

/**
 * `schema.table.column` lines into a map of each table's columns.
 *
 * @param {Iterable<string>} lines
 * @returns {Map<string, Set<string>>}
 */
export function targetColumns(lines) {
  const tables = new Map();
  for (const line of lines) {
    const text = line.trim();
    if (!text) continue;
    const at = text.lastIndexOf(".");
    const table = text.slice(0, at);
    if (!tables.has(table)) tables.set(table, new Set());
    tables.get(table).add(text.slice(at + 1));
  }
  return tables;
}

/**
 * What to leave out of the load, and why it must not run at all.
 *
 * @param {Map<string, { rows: number, columns: string[] }>} shapes
 * @param {Map<string, Set<string>>} target
 * @returns {{ skip: string[], empty: string[], problems: string[] }}
 */
export function fitDump(shapes, target) {
  const skip = [];
  const empty = [];
  const problems = [];
  for (const [table, { rows, columns }] of [...shapes].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const has = target.get(table);
    if (!has) {
      if (rows === 0) skip.push(table);
      else problems.push(`${table}: the dump holds ${rows} row(s) for it, and the target has no such table.`);
      continue;
    }
    const missing = columns.filter((column) => !has.has(column));
    if (missing.length > 0 && rows > 0) {
      problems.push(`${table}: the dump's ${rows} row(s) carry ${missing.map((c) => `"${c}"`).join(", ")}, which the target's table lacks.`);
    } else if (missing.length > 0) {
      // No rows to lose, and a COPY naming a column that is not there would
      // still stop the load.
      empty.push(table);
    }
  }
  return { skip, empty, problems };
}

export const FIT_HELP =
  "The repo's migrations match on both sides, so this difference is in tables a Supabase service keeps for " +
  "itself (auth creates and alters its own). Bring the target's services to the source's versions, or load " +
  "into a target that runs them.";

if (isInvokedDirectly(import.meta.url)) {
  const [dataFile, columnsFile] = process.argv.slice(2);
  if (!dataFile || !columnsFile) {
    console.error("Usage: dump-fit.mjs <data.sql> <target-columns.txt>");
    process.exit(2);
  }
  const shapes = await copyShapes(createInterface({ input: createReadStream(dataFile), crlfDelay: Infinity }));
  const { skip, empty, problems } = fitDump(shapes, targetColumns(readFileSync(columnsFile, "utf8").split("\n")));
  if (problems.length > 0) {
    console.error("Error: the dump does not fit the target, so nothing was written.");
    for (const problem of problems) console.error(`    ${problem}`);
    console.error(`    ${FIT_HELP}`);
    process.exit(1);
  }
  for (const table of skip) console.log(`skip ${table}`);
  for (const table of empty) console.log(`empty ${table}`);
}
