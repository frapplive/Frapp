import { strict as assert } from "node:assert";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { getEnvironment } from "../lib/environments.mjs";
import { linkedDbUrl } from "../linked-db-url.mjs";

/**
 * The address the chapter move's job gives psql for a hosted database (#7334).
 * It is the only thing that decides WHICH database a load reaches, in a job
 * that has injected two environments' secrets, so every refusal is pinned.
 */

const REF = "abcdefghijklmnopqrst";
const OTHER = "zyxwvutsrqponmlkjihg";
const written = (ref = REF, port = 5432) => `postgresql://postgres.${ref}@aws-0-us-east-2.pooler.supabase.com:${port}/postgres`;

test("the address the pinned CLI writes comes back unchanged", () => {
  assert.equal(linkedDbUrl(`${written()}\n`, REF), written());
});

test("the port is always the session pooler's", () => {
  assert.equal(linkedDbUrl(written(REF, 6543), REF), written());
  assert.equal(linkedDbUrl(`postgres://postgres.${REF}@aws-1-eu-west-1.pooler.supabase.com/postgres`, REF),
    `postgresql://postgres.${REF}@aws-1-eu-west-1.pooler.supabase.com:5432/postgres`);
});

test("a link that points at another project is refused, and the message quotes no address", () => {
  assert.throws(
    () => linkedDbUrl(written(OTHER), REF),
    (error) => /not the one asked for/.test(error.message) && !error.message.includes(OTHER) && !error.message.includes("pooler.supabase.com"),
  );
});

test("a user with no project ref in it is refused", () => {
  assert.throws(() => linkedDbUrl("postgresql://postgres@aws-0-us-east-2.pooler.supabase.com:5432/postgres?options=reference%3Dx", REF), /not the one asked for/);
});

test("an address that carries a password is refused, and the password is not repeated", () => {
  for (const password of ["hunter2", "%5BYOUR-PASSWORD%5D"]) {
    assert.throws(
      () => linkedDbUrl(`postgresql://postgres.${REF}:${password}@aws-0-us-east-2.pooler.supabase.com:5432/postgres`, REF),
      (error) => /carries a password/.test(error.message) && !error.message.includes("hunter2"),
    );
  }
});

test("a host that is not a Supabase pooler is refused", () => {
  for (const host of ["db.example.com", "pooler.supabase.com.example.com", "127.0.0.1", `db.${REF}.supabase.co`]) {
    assert.throws(() => linkedDbUrl(`postgresql://postgres.${REF}@${host}:5432/postgres`, REF), /not a Supabase pooler/);
  }
});

test("an empty file, a non-URL and another scheme are refused", () => {
  assert.throws(() => linkedDbUrl("  \n", REF), /is empty/);
  assert.throws(() => linkedDbUrl("not a url", REF), /not a URL/);
  assert.throws(() => linkedDbUrl(`https://postgres.${REF}@aws-0-us-east-2.pooler.supabase.com/postgres`, REF), /not a Postgres address/);
});

test("the command checks the address against the environment it is given, not the job's variables", () => {
  const dir = mkdtempSync(join(tmpdir(), "linked-db-url-"));
  try {
    const file = join(dir, "pooler-url");
    const script = join(import.meta.dirname, "..", "linked-db-url.mjs");
    const run = (environment) =>
      spawnSync(process.execPath, [script, environment, "--file", file], {
        encoding: "utf8",
        // Whatever the job's variables say, the named environment decides.
        env: { ...process.env, SUPABASE_PROJECT_REF: getEnvironment("staging").supabaseProjectRef },
      });

    writeFileSync(file, written(getEnvironment("production").supabaseProjectRef, 6543));
    const production = run("production");
    assert.equal(production.status, 0, production.stderr);
    assert.equal(production.stdout.trim(), written(getEnvironment("production").supabaseProjectRef));

    const staging = run("staging");
    assert.equal(staging.status, 1);
    assert.equal(staging.stdout, "");
    assert.match(staging.stderr, /not the one asked for/);

    const unknown = run("preview");
    assert.equal(unknown.status, 1);
    assert.match(unknown.stderr, /usage:/);

    rmSync(file);
    const missing = run("production");
    assert.equal(missing.status, 1);
    assert.match(missing.stderr, /run `supabase link` first/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
