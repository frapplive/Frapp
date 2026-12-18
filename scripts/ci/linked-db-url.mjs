#!/usr/bin/env node
//
// The psql address of the Supabase project `supabase link` is pointed at, with
// no password in it, for the one CI job that has to run psql against a hosted
// database: the chapter move (#7334, `.github/workflows/chapter-move.yml`).
//
//   node scripts/ci/linked-db-url.mjs <staging|production> [--file <pooler-url>]
//
// Prints the address on stdout and nothing else. The caller gives psql the
// password as PGPASSWORD (from SUPABASE_DB_PASSWORD), so the password is never
// part of an argument, and never percent-encoded by hand.
//
// Where the address comes from: `supabase link` asks the Management API for
// the project's pooler and writes it to `supabase/.temp/pooler-url` with the
// `[YOUR-PASSWORD]` placeholder taken out and the port set to the session
// pooler's (read from the pinned CLI, 2.117.0, on 2026-12-18). A hosted
// project's direct address is IPv6-only, which a GitHub runner cannot reach,
// and `db-backup.sh --linked` goes through the same pooler for the same
// reason. Letting the CLI resolve the host means nothing here names a region.
//
// What it refuses, and why. The file is whatever the last `link` wrote, and
// the job that reads it has injected two environments' secrets, so the address
// is checked against the environment the caller NAMES, not the one in the job's
// variables:
//   - a user that is not `postgres.<that environment's project ref>`
//     (`.github/environments.json`): the link points at another project;
//   - a host that is not a Supabase pooler;
//   - an address that carries a password, which would reach psql's argument
//     list and any error that echoes it.
// The port is always the session pooler's, 5432: the transaction pooler (6543)
// cannot hold the single transaction and the session settings the load needs.
//
// Unit tests: scripts/ci/__tests__/linked-db-url.test.mjs.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { ENVIRONMENTS, getEnvironment } from "./lib/environments.mjs";
import { isInvokedDirectly } from "./lib/invoked-directly.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const DEFAULT_FILE = join(ROOT, "supabase", ".temp", "pooler-url");
const POOLER_HOST = /^[a-z0-9-]+\.pooler\.supabase\.com$/;
const SESSION_PORT = "5432";

/**
 * The password-less session-pooler address for `projectRef`, from the text
 * `supabase link` wrote. Throws with a message that names what is wrong and
 * never quotes the address.
 *
 * @param {string} text the content of `supabase/.temp/pooler-url`
 * @param {string} projectRef the project the caller means to reach
 * @returns {string}
 */
export function linkedDbUrl(text, projectRef) {
  const raw = text.trim();
  if (raw === "") throw new Error("the pooler address file is empty: `supabase link` wrote no pooler for this project.");
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("the pooler address `supabase link` wrote is not a URL.");
  }
  if (url.protocol !== "postgresql:" && url.protocol !== "postgres:") {
    throw new Error(`the pooler address is not a Postgres address (scheme ${url.protocol}).`);
  }
  if (url.password !== "") {
    throw new Error("the pooler address carries a password. The pinned CLI writes none; refusing to pass one to psql as an argument.");
  }
  const user = decodeURIComponent(url.username);
  if (user !== `postgres.${projectRef}`) {
    throw new Error(
      `the linked project is not the one asked for: the pooler user is not postgres.${projectRef.slice(0, 8)}… (.github/environments.json).`,
    );
  }
  if (!POOLER_HOST.test(url.hostname)) {
    throw new Error("the pooler address's host is not a Supabase pooler (*.pooler.supabase.com).");
  }
  const database = url.pathname.replace(/^\//, "") || "postgres";
  if (!/^[a-z_]+$/.test(database)) throw new Error("the pooler address names a database this script will not pass on.");
  return `postgresql://${user}@${url.hostname}:${SESSION_PORT}/${database}`;
}

function main(argv) {
  const [environment, ...rest] = argv;
  let file = DEFAULT_FILE;
  for (let i = 0; i < rest.length; i += 1) {
    if (rest[i] === "--file" && rest[i + 1]) file = rest[(i += 1)];
    else throw new Error(`unknown argument: ${rest[i]}`);
  }
  if (!ENVIRONMENTS.includes(environment)) {
    throw new Error(`usage: linked-db-url.mjs <${ENVIRONMENTS.join("|")}> [--file <pooler-url>]`);
  }
  let text;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    throw new Error("there is no pooler address file: run `supabase link` first.");
  }
  process.stdout.write(`${linkedDbUrl(text, getEnvironment(environment).supabaseProjectRef)}\n`);
}

if (isInvokedDirectly(import.meta.url)) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(`Error: ${error.message}`);
    process.exit(1);
  }
}
