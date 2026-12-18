#!/usr/bin/env node
// What `db-restore.sh --data-only` loads from a data dump, and whether the
// dump fits the database it is about to be loaded into.
//
// The restore checks that both sides applied the same repo migrations. That
// covers the schemas the repo owns. It does not cover `auth`, whose tables
// Supabase's auth service creates and alters on its own schedule: two
// projects, or a project and a local stack, can sit at the same repo migration
// and still differ there. The first rehearsal of the chapter move on staging's
// real data stopped on exactly that (2026-12-17: staging's `auth` had a table
// the runner's stack did not, #7334).
//
// So this file decides, before anything is emptied, what happens to each
// table the dump names (`planLoad`), and writes the file that is loaded
// (`filterDump`). It is the one reader of the dump's COPY blocks for the
// restore and for `chapter-move-run.mjs`, which imports it so that `plan`
// judges a dump exactly as the load will.
//
//   - The migration ledger is never loaded: `db push` wrote it.
//   - A kept table (`--keep-table`) is neither emptied nor loaded.
//   - An emptied table (`--empty-table`) is emptied and not loaded, whatever
//     the dump holds for it.
//   - A table the target lacks is left out when the dump holds no rows for
//     it. With rows it is a refusal, because those rows would be dropped.
//   - A table whose rows carry a column the target's table lacks is a
//     refusal, because COPY would stop on it half way through the load. With
//     no rows it is emptied and not loaded.
//   - A sequence the dump sets that the target lacks is not set.
//   - Every other table is emptied and loaded.
//
// It compares names. A column whose type differs, an enum label one side
// lacks, or a column of the target's that is NOT NULL with no default passes
// here and stops the load itself, which runs in one transaction and leaves
// the target as it was.
//
// A refusal names tables and columns, never a row.
//
//   node scripts/lib/dump-fit.mjs --data <data.sql> --target <target-shape.txt>
//       --out <data-only.sql> --truncate <tables.txt>
//       [--keep-table <schema.table>]... [--empty-table <schema.table>]...
//
// <target-shape.txt> is the output of scripts/lib/target-shape.sql. Writes the
// data file to load and the tables to empty first, one a line, and prints what
// it left out. Exits 1 with the refusals on stderr and writes neither file.
// Every line it prints is one `safeLoadLines` (scripts/chapter-move.mjs) lets
// into a public log.
//
// Unit tests: scripts/ci/__tests__/dump-fit.test.mjs.

import { createReadStream, createWriteStream, readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { finished } from "node:stream/promises";

import { isInvokedDirectly } from "../ci/lib/invoked-directly.mjs";

const COPY_HEADER = /^COPY "([a-z_]+)"\."([a-z0-9_]+)" \((.*)\) FROM stdin;$/;
const SETVAL = /^SELECT pg_catalog\.setval\('"([a-z_]+)"\."([a-z0-9_]+)"', /;
// COPY's end-of-data marker. A row whose text is a backslash and a dot is
// written `\\.` by COPY, so this line can only be the marker.
const END_OF_ROWS = "\\.";
const LEDGER_SCHEMA = "supabase_migrations.";

/**
 * One pass over a pg_dump data file, a line at a time, naming what each line
 * belongs to. A line is only read as a COPY header outside a block, so a row
 * whose text looks like one stays a row.
 *
 * @param {AsyncIterable<string> | Iterable<string>} lines
 * @returns {AsyncGenerator<{ line: string, table: string | null, header: string[] | null, row: boolean, sequence: string | null }>}
 */
async function* walkDump(lines) {
  let current = null;
  for await (const line of lines) {
    if (current === null) {
      const copy = COPY_HEADER.exec(line);
      if (copy) {
        current = `${copy[1]}.${copy[2]}`;
        const header = copy[3].split(", ").map((name) => name.replace(/^"|"$/g, ""));
        yield { line, table: current, header, row: false, sequence: null };
        continue;
      }
      // Outside a block, a line that starts a COPY and is not read as one
      // would have its table loaded without being emptied first. Refuse it.
      if (line.startsWith("COPY ")) {
        throw new Error(`The dump has a COPY line this script cannot read: ${line.split(" (")[0]}`);
      }
      const setval = SETVAL.exec(line);
      yield { line, table: null, header: null, row: false, sequence: setval ? `${setval[1]}.${setval[2]}` : null };
      continue;
    }
    const table = current;
    if (line === END_OF_ROWS) current = null;
    yield { line, table, header: null, row: line !== END_OF_ROWS, sequence: null };
  }
  if (current !== null) {
    throw new Error(`The dump ends inside the rows of ${current}: it is cut short.`);
  }
}

/**
 * Every table a data file fills (its row count and the columns its rows
 * carry) and every sequence it sets, without holding the rows. A table the
 * dump names with no rows counts 0, so "the dump has this table and it is
 * empty" differs from "the dump has no such table".
 *
 * @param {AsyncIterable<string> | Iterable<string>} lines
 * @returns {Promise<{ tables: Map<string, { rows: number, columns: string[] }>, sequences: string[] }>}
 */
export async function readDump(lines) {
  const tables = new Map();
  const sequences = [];
  for await (const part of walkDump(lines)) {
    if (part.header) {
      if (!tables.has(part.table)) tables.set(part.table, { rows: 0, columns: part.header });
    } else if (part.row) {
      tables.get(part.table).rows += 1;
    } else if (part.sequence) {
      sequences.push(part.sequence);
    }
  }
  return { tables, sequences };
}

/**
 * scripts/lib/target-shape.sql's lines into each table's columns and the
 * sequences.
 *
 * @param {Iterable<string>} lines
 * @returns {{ tables: Map<string, Set<string>>, sequences: Set<string> }}
 */
export function readTarget(lines) {
  const tables = new Map();
  const sequences = new Set();
  for (const line of lines) {
    const [kind, name] = line.trim().split(" ");
    if (kind === "sequence") {
      sequences.add(name);
    } else if (kind === "column") {
      const at = name.lastIndexOf(".");
      const table = name.slice(0, at);
      if (!tables.has(table)) tables.set(table, new Set());
      tables.get(table).add(name.slice(at + 1));
    }
  }
  return { tables, sequences };
}

const byName = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * What the load does with each table, decided before anything is written.
 *
 * @param {{ tables: Map<string, { rows: number, columns: string[] }>, sequences: string[] }} dump
 * @param {{ tables: Map<string, Set<string>>, sequences: Set<string> }} target
 * @param {{ keep?: string[], empty?: string[] }} [lists]
 * @returns {{ load: string[], truncate: string[], dropSequences: string[], notes: string[], problems: string[] }}
 *   `load`: the tables whose rows are loaded. `truncate`: the tables emptied
 *   first, in the same transaction. `notes`: what was left out and why.
 *   `problems`: why the load must not run at all.
 */
export function planLoad(dump, target, { keep = [], empty = [] } = {}) {
  const kept = new Set(keep);
  const emptied = new Set(empty);
  const load = [];
  const truncate = [];
  const notes = [];
  const problems = [];

  for (const table of keep) {
    notes.push(
      dump.tables.has(table)
        ? `keeping the target's own ${table}`
        : `keeping the target's own ${table} (the dump carries no rows for it)`,
    );
  }
  for (const table of empty) {
    if (target.tables.has(table)) truncate.push(table);
    else notes.push(`not emptying ${table}: the target has no such table`);
  }
  for (const [table, { rows, columns }] of [...dump.tables].sort(([a], [b]) => byName(a, b))) {
    if (table.startsWith(LEDGER_SCHEMA) || kept.has(table) || emptied.has(table)) continue;
    const has = target.tables.get(table);
    if (!has) {
      if (rows === 0) notes.push(`leaving out ${table}: the target has no such table, and the dump holds no rows for it`);
      else problems.push(`${table}: the dump holds ${rows} row(s) for it, and the target has no such table.`);
      continue;
    }
    const missing = columns.filter((column) => !has.has(column));
    if (missing.length === 0) {
      load.push(table);
      truncate.push(table);
    } else if (rows === 0) {
      truncate.push(table);
      notes.push(`emptying ${table} without loading it: its columns differ in the target, and the dump holds no rows for it`);
    } else {
      problems.push(
        `${table}: the dump's ${rows} row(s) carry ${missing.map((c) => `"${c}"`).join(", ")}, which the target's table lacks.`,
      );
    }
  }
  const dropSequences = [...new Set(dump.sequences)].filter((sequence) => !target.sequences.has(sequence)).sort(byName);
  for (const sequence of dropSequences) {
    notes.push(`not setting the sequence ${sequence}: the target has no such sequence`);
  }
  return { load, truncate: [...new Set(truncate)].sort(byName), dropSequences, notes, problems };
}

/**
 * The lines of the data file that is loaded: the dump less every COPY block
 * `plan.load` does not name and every `setval` of a sequence in
 * `plan.dropSequences`.
 *
 * @param {AsyncIterable<string> | Iterable<string>} lines
 * @param {{ load: string[], dropSequences: string[] }} plan
 * @returns {AsyncGenerator<string>}
 */
export async function* filterDump(lines, plan) {
  const load = new Set(plan.load);
  const dropSequences = new Set(plan.dropSequences);
  for await (const part of walkDump(lines)) {
    if (part.table !== null ? load.has(part.table) : !dropSequences.has(part.sequence)) yield part.line;
  }
}

export const FIT_HELP =
  "The repo's migrations match on both sides, so this difference is in tables a Supabase service keeps for " +
  "itself (auth creates and alters its own). A table whose rows mean nothing in the target can be emptied " +
  "instead (--empty-table); otherwise the target has to run the source's version of that service.";

const TABLE_NAME = /^[a-z_]+\.[a-z0-9_]+$/;

function parseArgs(argv) {
  const opts = { keep: [], empty: [] };
  const single = { "--data": "data", "--target": "target", "--out": "out", "--truncate": "truncate" };
  const many = { "--keep-table": "keep", "--empty-table": "empty" };
  for (let i = 0; i < argv.length; i += 2) {
    const [flag, value] = [argv[i], argv[i + 1]];
    if (value === undefined || !(flag in single || flag in many)) return null;
    if (flag in single) opts[single[flag]] = value;
    else if (TABLE_NAME.test(value)) opts[many[flag]].push(value);
    else return null;
  }
  return opts.data && opts.target && opts.out && opts.truncate ? opts : null;
}

const fileLines = (path) => createInterface({ input: createReadStream(path), crlfDelay: Infinity });

if (isInvokedDirectly(import.meta.url)) {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts) {
    console.error(
      "Usage: dump-fit.mjs --data <data.sql> --target <target-shape.txt> --out <data-only.sql> --truncate <tables.txt> " +
        "[--keep-table <schema.table>]... [--empty-table <schema.table>]...",
    );
    process.exit(2);
  }
  let plan;
  try {
    plan = planLoad(await readDump(fileLines(opts.data)), readTarget(readFileSync(opts.target, "utf8").split("\n")), opts);
  } catch (error) {
    console.error(`Error: ${error.message} Nothing was written.`);
    process.exit(1);
  }
  if (plan.problems.length > 0) {
    console.error("Error: the dump does not fit the target, so nothing was written.");
    for (const problem of plan.problems) console.error(`    ${problem}`);
    console.error(`    ${FIT_HELP}`);
    process.exit(1);
  }
  const out = createWriteStream(opts.out);
  for await (const line of filterDump(fileLines(opts.data), plan)) {
    if (!out.write(`${line}\n`)) await new Promise((resolve) => out.once("drain", resolve));
  }
  out.end();
  await finished(out);
  writeFileSync(opts.truncate, plan.truncate.map((table) => `${table}\n`).join(""));
  for (const note of plan.notes) console.log(`    ${note}`);
}
