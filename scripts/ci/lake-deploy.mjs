#!/usr/bin/env node
// Deploy production's lake step (#8969): puts `lake/` of the commit production just
// shipped in use in BigQuery, when it changed and holds on made-up records
// (lake/README.md). When it can't, the hourly job goes on as it was, this fails,
// and Deploy production's `lake-outcome` job tells the owner.
//
// Usage: node scripts/ci/lake-deploy.mjs          the deploy above
//        node scripts/ci/lake-deploy.mjs check    print the check, to run by hand
//
// Env: TREE (a checkout of the shipped commit, read only), GCP_PROJECT_ID,
// CLOUD_RUN_PROVIDER, CLOUD_RUN_DEPLOYER.
//
// Unit tests: scripts/ci/__tests__/lake-deploy.test.mjs.

import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

import { requireEnv } from "./lib/env.mjs";
import { deployerAccessToken, readGoogleJson } from "./lib/gcp.mjs";
import { fetchWithRetry } from "./lib/http.mjs";
import { isInvokedDirectly } from "./lib/invoked-directly.mjs";
import { createClock, pollUntilTerminal } from "./lib/polling.mjs";

/** The check runs the hourly job many times over. The job's own limit is 25 minutes, for the check and the change together. */
const GIVE_UP_AFTER_MS = 20 * 60_000;

const read = (tree, file) => readFileSync(path.join(tree, "lake", file), "utf8");

/** The name of every answer. `pulse` comes last, so the time it gives says that everything before it worked. */
const answers = (tree) =>
  readdirSync(path.join(tree, "lake", "answers"))
    .map((file) => path.basename(file, ".sql"))
    .sort((a, b) => (a === "pulse") - (b === "pulse") || (a < b ? -1 : 1));

/** The hourly procedure: load, forget, find the whole nights and what went wrong, then every answer. */
export const hourly = (tree, version = "") =>
  [
    `CREATE OR REPLACE PROCEDURE lake_sql.hourly() OPTIONS (strict_mode = FALSE, description = '${version}') BEGIN`,
    ...["tables.sql", "load.sql", "forget.sql", "nights.sql", "tries.sql"].map((file) => `BEGIN\n${read(tree, file)}END;`),
    ...answers(tree).map((name) => `CREATE OR REPLACE TABLE answers.${name} AS\n${read(tree, `answers/${name}.sql`)};`),
    "END;",
  ].join("\n");

/** The same SQL on the scratch dataset: `lake.events` becomes `lake_check.lake_events`. */
const onScratch = (sql) =>
  sql
    .replace(/\b(?:lake|lake_raw|answers|lake_sql)\.INFORMATION_SCHEMA\b/g, "lake_check.INFORMATION_SCHEMA")
    .replace(/\b(?:lake_(raw|sql)|(lake|answers))\.(?=\w)/g, (_, short, whole) => `lake_check.${short ?? whole}_`);

/** What leads to a person: a column with such a name, however deep, or a value lake/check/ marks with one of these words. */
const LEADS_TO_A_PERSON = String.raw`"(id|person|visit|request_id|sentry_id)":|\b(line|row|person|visit|request|sentry)-`;
const saysNobody = (name) =>
  `ASSERT (SELECT LOGICAL_AND(NOT REGEXP_CONTAINS(TO_JSON_STRING(t), r'${LEADS_TO_A_PERSON}')) FROM lake_check.answers_${name} AS t)\n` +
  `AS 'answers.${name} has a row, and nothing in it leads to a person';`;

/** lake/check/, after making the procedure it calls. The answers are looked at while the made-up people still have rows. */
export const check = (tree) =>
  [
    onScratch(hourly(tree)),
    "BEGIN",
    read(tree, "check/load.sql"),
    read(tree, "check/answers.sql"),
    read(tree, "check/tries.sql"),
    ...answers(tree).map(saysNobody),
    read(tree, "check/forget.sql"),
    "END;",
  ].join("\n");

/** Checks and replaces the procedure when `lake/` changed. Throws what failed, in Google's own words. */
export async function main({ env = process.env, fetchImpl = fetch, logger = console, signIn = deployerAccessToken, clock = createClock() } = {}) {
  const projectId = requireEnv("GCP_PROJECT_ID", { env });
  const tree = requireEnv("TREE", { env });
  const project = `https://bigquery.googleapis.com/bigquery/v2/projects/${projectId}`;
  const token = await signIn({
    provider: requireEnv("CLOUD_RUN_PROVIDER", { env }),
    serviceAccount: requireEnv("CLOUD_RUN_DEPLOYER", { env }),
  });
  const google = async (path, body) =>
    readGoogleJson(
      await fetchWithRetry(
        `${project}/${path}`,
        { method: body ? "POST" : "GET", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: body && JSON.stringify(body) },
        { fetchImpl },
      ),
      "BigQuery",
    );
  // A job, and not the shorter `queries` call: only a job says for certain whether a script failed.
  const run = async (query) => {
    const { jobReference } = await google("jobs", {
      jobReference: { projectId, location: "US" },
      configuration: { jobTimeoutMs: String(GIVE_UP_AFTER_MS), query: { query, useLegacySql: false } },
    });
    const { failed } = await pollUntilTerminal({
      clock,
      logger,
      pollIntervalMs: 2_000,
      overallTimeoutMs: GIVE_UP_AFTER_MS,
      fetchOne: () => google(`jobs/${jobReference.jobId}?location=US`).catch((error) => ({ unread: error.message })),
      classify: ({ unread, status }) => {
        if (unread) logger.log(`Could not read the job (${unread}); asking again.`);
        return status?.state === "DONE" ? { failed: status.errorResult?.message } : null;
      },
      onTimeout: () => ({ failed: "BigQuery was still working after twenty minutes." }),
    });
    if (failed) throw new Error(failed);
  };

  const { description } = await google("datasets/lake_sql/routines/hourly");
  // The check costs about 3 GB of the month's free reading, so a deploy that didn't change `lake/` skips it.
  const checks = check(tree);
  const version = createHash("sha256").update(checks).digest("hex");
  if (description === version) return logger.log("Nothing in lake/ changed.");
  await run(checks);
  logger.log("lake/check/ holds on the made-up records.");
  await run(hourly(tree, version));
  logger.log("lake_sql.hourly() is replaced. Its next run uses it.");
}

if (isInvokedDirectly(import.meta.url)) {
  if (process.argv[2] === "check") process.stdout.write(check("."));
  else {
    await main().catch((error) => {
      console.log(`::error::${error.message}`);
      process.exitCode = 1;
    });
  }
}
