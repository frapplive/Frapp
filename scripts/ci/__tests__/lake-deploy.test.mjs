import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { check, hourly, main } from "../lake-deploy.mjs";

// The SQL itself is tested by lake/check/, which only BigQuery can run.
const ROOT = fileURLToPath(new URL("../../..", import.meta.url));
const read = (file) => readFileSync(path.join(ROOT, "lake", file), "utf8");
const DONE = { status: { state: "DONE" } };

/** Deploys against a made-up BigQuery. `inUse` is how it answers for the procedure, and `check` each time it is asked how the check goes. */
async function deploy({ inUse = Response.json({ description: "older" }), check: answers = [DONE] } = {}) {
  const [ran, logged] = [[], []];
  let asked = 0;
  const fetchImpl = async (url, { method, body }) => {
    if (url.endsWith("/projects/prod/datasets/lake_sql/routines/hourly")) return inUse;
    if (method === "POST") {
      ran.push(JSON.parse(body).configuration.query.query);
      return Response.json({ jobReference: { jobId: `job-${ran.length}` } });
    }
    assert.match(url, new RegExp(`/projects/prod/jobs/job-${ran.length}\\?location=US$`));
    const answer = ran.length === 1 ? answers[Math.min(asked++, answers.length - 1)] : DONE;
    return answer instanceof Response ? answer : Response.json(answer);
  };
  let slept = 0;
  const clock = { now: () => slept, sleep: async (ms) => void (slept += ms) };
  const env = { TREE: ROOT, GCP_PROJECT_ID: "prod", CLOUD_RUN_PROVIDER: "p", CLOUD_RUN_DEPLOYER: "d" };
  const failed = await main({ env, fetchImpl, signIn: async () => "token", clock, logger: { log: (line) => logged.push(line) } }).then(
    () => null,
    (error) => error.message,
  );
  return { failed, ran, slept, logged: logged.join("\n") };
}

test("the check runs first, then the procedure is replaced", async () => {
  const { failed, ran } = await deploy({ check: [{ status: { state: "RUNNING" } }, DONE] });
  assert.equal(failed, null);
  assert.equal(ran.length, 2);
  assert.equal(ran[0], check(ROOT));
  assert.match(ran[1], /^CREATE OR REPLACE PROCEDURE lake_sql\.hourly\(\) OPTIONS \(strict_mode = FALSE, /);
});

test("a check that fails leaves the procedure in use as it is, and says what failed", async () => {
  const { failed, ran } = await deploy({ check: [{ status: { state: "DONE", errorResult: { message: "Assertion failed: every good row is there once" } } }] });
  assert.equal(failed, "Assertion failed: every good row is there once");
  assert.deepEqual(ran, [check(ROOT)]);
});

test("a check that never ends is given up on before GitHub ends the job", async () => {
  const { failed, ran, slept } = await deploy({ check: [{ status: { state: "RUNNING" } }] });
  assert.match(failed, /still working after twenty minutes/);
  assert.equal(ran.length, 1);
  assert.ok(slept < 21 * 60_000, `${slept} ms`);
});

test("one answer that can't be read doesn't end a check that is still running", async () => {
  const { failed, ran, logged } = await deploy({ check: [new Response("<html>", { status: 403 }), DONE] });
  assert.deepEqual([failed, ran.length], [null, 2]);
  assert.match(logged, /Could not read the job .* asking again/);
});

test("a lake that isn't there, or that this account may not change, is a failure", async () => {
  for (const status of [403, 404]) {
    const { failed, ran } = await deploy({ inUse: Response.json({}, { status }) });
    assert.match(failed, new RegExp(`^BigQuery answered HTTP ${status}`));
    assert.deepEqual(ran, []);
  }
});

test("a deploy that changed nothing in lake/ runs nothing", async () => {
  const [, procedure] = (await deploy()).ran;
  const [, description] = procedure.match(/description = '(\w{64})'/);
  const { failed, ran } = await deploy({ inUse: Response.json({ description }) });
  assert.deepEqual([failed, ran], [null, []]);
});

test("the check is every file in lake/check/, and looks for a person before anyone is forgotten", () => {
  const sql = check(ROOT);
  for (const file of readdirSync(path.join(ROOT, "lake", "check"))) assert.ok(sql.includes(read(`check/${file}`)), file);
  assert.ok(sql.indexOf("nothing in it leads to a person") < sql.indexOf(read("check/forget.sql")));
});

test("an answer with anything that leads to a person is refused", () => {
  const [, pattern] = check(ROOT).match(/REGEXP_CONTAINS\(TO_JSON_STRING\(t\), r'(.+?)'\)/);
  const refused = (answer) => new RegExp(pattern).test(JSON.stringify(answer));
  for (const column of ["id", "person", "request_id", "sentry_id"]) {
    assert.ok(refused({ [column]: null }), column);
    assert.ok(refused({ weeks: [{ [column]: 1 }] }), `${column}, further in`);
  }
  // The first word of every such value in lake/check/load.sql, whatever its column is called.
  for (const value of ["person-a", "row-save", "request-1", "sentry-1", "line-2/0"]) assert.ok(refused({ example: value }), value);
  assert.ok(!refused({ chapter: "chapter-1", people: 4, name: "POST /v1/things", updated_at: "2027-01-11T17:07:00Z" }));
});

// `CREATE TABLE IF NOT EXISTS` does nothing to a table that is there, and lake/check/ always starts without one.
test("a table in the lake changes through an ALTER TABLE", () => {
  const made = [...read("tables.sql").matchAll(/^CREATE TABLE IF NOT EXISTS (\S+) \([^;]*;/gm)];
  assert.deepEqual(
    Object.fromEntries(made.map(([sql, name]) => [name, createHash("sha256").update(sql).digest("hex").slice(0, 12)])),
    { "lake.events": "62192ce4b267", "lake.forgotten": "9badd7c7c21e" },
    "An edited CREATE TABLE never reaches the table that is there. Put it back as it was, and add an ALTER TABLE below it. A new table gets its line here.",
  );
});

test("the check touches only the scratch dataset", () => {
  const sql = check(ROOT).replace(/--.*/g, "").replace(/'[^']*'/g, "''");
  assert.deepEqual([...sql.matchAll(/\b(lake|lake_\w+|answers)\.\w/g)].filter(([, dataset]) => dataset !== "lake_check"), []);
});

// lake/check/ runs the job once at a time, so it can't notice a missing lock.
test("every transaction locks the records first, because Google can start the hourly job twice at once", () => {
  const [, ...transactions] = hourly(ROOT).replace(/--.*/g, "").split("BEGIN TRANSACTION;");
  assert.equal(transactions.length, 2);
  for (const sql of transactions) assert.match(sql, /^\s*DELETE FROM lake\.events WHERE FALSE;/);
});

test("a new answer is one new file, looked at for a person, and pulse stays last", () => {
  const tree = mkdtempSync(path.join(tmpdir(), "lake-"));
  try {
    cpSync(path.join(ROOT, "lake"), path.join(tree, "lake"), { recursive: true });
    writeFileSync(path.join(tree, "lake", "answers", "zebra.sql"), "-- How many?\nSELECT 1 AS n\n");
    const made = [...hourly(tree).matchAll(/^CREATE OR REPLACE TABLE (answers\.\w+)/gm)].map(([, table]) => table);
    assert.deepEqual(made.slice(-2), ["answers.zebra", "answers.pulse"]);
    assert.match(check(tree), /^ASSERT .* FROM lake_check\.answers_zebra AS t\)$/m);
  } finally {
    rmSync(tree, { recursive: true });
  }
});

test("an answer's file name can be a table's name", () => {
  for (const file of readdirSync(path.join(ROOT, "lake", "answers"))) {
    assert.match(file, /^[a-z][a-z0-9_]*\.sql$/, `lake/answers/${file}: small letters, digits and _ only, then .sql, because the name becomes the table's`);
  }
});
