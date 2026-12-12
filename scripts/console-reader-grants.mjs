#!/usr/bin/env node
// Prints the `grant select (...)` list for the role `console_reader` (#7764)
// from a database's live schema, by the rule in `console-reader-rule.mjs`.
//
//   node scripts/console-reader-grants.mjs            # SQL, for a migration
//   node scripts/console-reader-grants.mjs --markdown # per table: granted and left out, for a PR body
//
// Reads DATABASE_URL, or the local stack's (`npm run -s supabase -- status
// -o env`, DB_URL) when it is unset. Reads only the catalog. A migration that
// adds a table grants its columns by running this against a database with the
// table in it and copying that table's line; a column the rule refuses stays
// unreadable, which is the point.

import { execFileSync } from "node:child_process";
import pg from "pg";
import { COLUMNS_SQL, mayRead } from "./console-reader-rule.mjs";

function databaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const env = execFileSync(
    "npm",
    ["run", "-s", "supabase", "--", "status", "-o", "env"],
    { encoding: "utf8" },
  );
  const found = /^DB_URL="?([^"\n]+)"?$/m.exec(env);
  if (!found)
    throw new Error(
      "No DATABASE_URL, and the local stack's status names no DB_URL. Is it running?",
    );
  return found[1];
}

const quote = (name) =>
  /^[a-z_][a-z0-9_]*$/.test(name) ? name : `"${name.replace(/"/g, '""')}"`;

async function main() {
  const markdown = process.argv.includes("--markdown");
  const client = new pg.Client({ connectionString: databaseUrl() });
  await client.connect();
  try {
    const { rows } = await client.query(COLUMNS_SQL);
    /** @type {Map<string, { granted: string[], left: string[] }>} */
    const tables = new Map();
    for (const row of rows) {
      const table = tables.get(row.table_name) ?? { granted: [], left: [] };
      (mayRead(row) ? table.granted : table.left).push(row.column_name);
      tables.set(row.table_name, table);
    }
    if (markdown) {
      console.log("| Table | Granted | Left out |\n|---|---|---|");
      for (const [name, { granted, left }] of tables)
        console.log(
          `| \`${name}\` | ${granted.join(", ") || "none"} | ${left.join(", ") || "none"} |`,
        );
      return;
    }
    for (const [name, { granted }] of tables) {
      if (granted.length)
        console.log(
          `grant select (${granted.map(quote).join(", ")}) on public.${quote(name)} to console_reader;`,
        );
      else console.log(`-- public.${quote(name)}: no column passes the rule.`);
    }
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
