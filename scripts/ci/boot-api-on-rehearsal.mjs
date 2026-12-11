#!/usr/bin/env node

// Boot one API image on the deploy's rehearsed database and ask it what a
// deployed API is asked, before anything is applied for real (#7639).
//
// ── Why ─────────────────────────────────────────────────────────────────────
// The deploy rehearses the pending migrations on a disposable Supabase stack
// rebuilt to the environment's applied state (check-migration-replay.mjs).
// That proves the SQL applies. It doesn't prove the API runs on the result,
// and two builds have to:
//
//   new       the build this run deploys. If it can't become ready on the
//             migrated schema, the deploy would apply a migration and then
//             fail to ship the API that needs it.
//   previous  the build serving today (live-api-image.mjs). It keeps serving
//             while the new revision starts, and it is what a rollback moves
//             traffic back to (#7641). If it can't run on the migrated schema,
//             the migration is not rollback-safe.
//
// Either failing stops the deploy before production, or staging, is touched.
//
// ── What it runs, and what it never touches ─────────────────────────────────
// `docker run --network host` with only the disposable stack's URL and service
// key (`supabase status -o env`), the Stripe placeholders that make the API
// skip its Stripe call at boot (stripe-price-consistency.ts, as ci.yml's boot
// check does), NODE_ENV for the environment (so CORS answers as it would
// there), and the commit. Never the job's Infisical values: no real Stripe,
// Sentry, push or mail, and no staging or production rows. Variables are
// passed by name (`-e NAME`), so no value is on the command line.
//
// ── The checks ──────────────────────────────────────────────────────────────
// 1. Ready: `/health/ready` answers 2xx with the commit, polled until the
//    deadline (verify-served-commit.mjs's reading). It reads `chapters` and
//    lists Storage buckets. A container that exits first fails at once.
// 2. The deployed-API smoke (smoke-deployed-api.mjs): CORS for both
//    dashboards and the client policy per platform. The copy-function check
//    is reported not run: the stack starts no edge runtime.
//
// This is a floor, not a walk: a migration that renames a column only some
// other endpoint selects passes here. The made-up chapter walk (#7640) is what
// catches that.
//
// On failure it prints the container's last log lines and names the build,
// the commit and the pending migrations. It always removes the container.
//
// Env inputs:
//   IMAGE              — required; the image to boot (a tag or a digest ref)
//   BOOT_LABEL         — required; `new` or `previous`
//   EXPECTED_COMMIT    — required; the full SHA the build reports
//   PENDING_FILES      — required; the pending migrations, space separated
//   TARGET_ENVIRONMENT — required; staging or production
//   TRUSTED_SHA        — required; for the smoke's trusted-ref reads
//   REVISION           — optional; the Cloud Run revision, for the messages
//   SUPABASE_CLI       — optional; the CLI to ask for the stack (default `supabase`)
//
// Exits 0 when the build was ready and the smoke passed, 1 otherwise.
// Unit tests: `scripts/ci/__tests__/boot-api-on-rehearsal.test.mjs`.

import { spawnSync } from "node:child_process";
import { appendFileSync } from "node:fs";

import { requireEnv } from "./lib/env.mjs";
import { isInvokedDirectly } from "./lib/invoked-directly.mjs";
import { createClock, pollUntilTerminal } from "./lib/polling.mjs";
import { report, runSmokeChecks } from "./smoke-deployed-api.mjs";
import { isSameCommit, readyUrlFor } from "./verify-served-commit.mjs";

/** One port per build, clear of the stack's own (5432x). */
export const BOOT_PORTS = Object.freeze({ new: 3911, previous: 3912 });
export const READY_TIMEOUT_MS = 3 * 60 * 1000;
export const READY_POLL_INTERVAL_MS = 3 * 1000;
const LOG_LINES = 120;

/** `KEY="value"` lines (`supabase status -o env`) as a Map. */
export function parseStatusEnv(text) {
  const out = new Map();
  for (const line of String(text).split("\n")) {
    const m = /^([A-Z][A-Z0-9_]*)=(?:"(.*)"|(.*))$/.exec(line.trim());
    if (m) out.set(m[1], m[2] ?? m[3]);
  }
  return out;
}

/**
 * The commit an image bakes in (`DEPLOYED_GIT_COMMIT`, apps/api/Dockerfile,
 * since #5203), from `docker image inspect`'s `.Config.Env`, or null.
 */
export function bakedCommit(inspectJson) {
  let env;
  try {
    env = JSON.parse(inspectJson);
  } catch {
    return null;
  }
  const line = (Array.isArray(env) ? env : []).find((v) => typeof v === "string" && v.startsWith("DEPLOYED_GIT_COMMIT="));
  const value = line?.slice("DEPLOYED_GIT_COMMIT=".length).trim().toLowerCase();
  return value || null;
}

/**
 * The container's variables. Only the disposable stack's, placeholders, and,
 * for an image that bakes no commit (from before #5203), the commit: see the
 * header. Under its old name too, the only one an image from before #5378
 * reads (deploy-cloud-run.mjs does the same). An image that bakes its commit
 * is given none, so its readiness answer says which build it is.
 */
export function containerEnv({ status, environment, commit, port }) {
  const url = status.get("API_URL");
  const key = status.get("SERVICE_ROLE_KEY") || status.get("SECRET_KEY");
  if (!url || !key) {
    throw new Error(
      "`supabase status -o env` gave no API_URL or service key: the disposable stack isn't up, so there is no rehearsed database to boot on.",
    );
  }
  if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(url)) {
    throw new Error(`The stack's API_URL is ${url}, not a local address; refusing to boot an API against it.`);
  }
  return {
    NODE_ENV: environment,
    PORT: String(port),
    SUPABASE_URL: url,
    SUPABASE_SERVICE_ROLE_KEY: key,
    // Older builds required it (env.validation.ts no longer does).
    SUPABASE_ANON_KEY: status.get("ANON_KEY") || status.get("PUBLISHABLE_KEY") || "",
    STRIPE_SECRET_KEY: "sk_test_ci_not_real",
    STRIPE_WEBHOOK_SECRET: "whsec_ci_not_real",
    STRIPE_PRICE_ID: "price_ci_not_real",
    ...(commit ? { DEPLOYED_GIT_COMMIT: commit, RENDER_GIT_COMMIT: commit } : {}),
  };
}

/** `docker run` for one build: host network, each variable by name only. */
export function dockerRunArgs({ name, image, env }) {
  const args = ["run", "-d", "--name", name, "--network", "host"];
  for (const key of Object.keys(env)) args.push("-e", key);
  args.push(image);
  return args;
}

/** Who the build is, in a sentence's subject. */
export function describeBuild({ label, commit, revision }) {
  const short = commit.slice(0, 12);
  if (label === "new") return `The new build (${short})`;
  return `The build serving today (${short}${revision ? `, revision ${revision}` : ""})`;
}

/** The failure, naming the build, why, and what was pending. */
export function failureMessage({ label, commit, revision, reason, pending }) {
  const what = pending.length > 0 ? pending.join(", ") : "(none listed)";
  const consequence =
    label === "previous"
      ? "The migration is not rollback-safe: the build serving today keeps serving while the new one starts, and a rollback moves traffic back to it, so it has to run on the migrated database."
      : "Applying the migration and then shipping this build would leave the API down.";
  return (
    `${describeBuild({ label, commit, revision })} does not run on the migrated database: ${reason} ` +
    `${consequence} Pending: ${what}. Nothing has been applied.`
  );
}

/** One poll of the container: has it exited, and if not, what does /health/ready say. */
async function observe({ name, url, run, fetchImpl }) {
  const inspect = run("docker", ["inspect", "-f", "{{.State.Running}}", name]);
  if (inspect.status !== 0 || inspect.stdout.trim() !== "true") return { exited: true };
  try {
    const response = await fetchImpl(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(10_000) });
    const body = await response.json().catch(() => null);
    return { httpStatus: response.status, ok: response.ok, commit: body?.commit ?? null, message: body?.message ?? null };
  } catch (error) {
    return { error: error?.cause?.code ?? error?.message ?? String(error) };
  }
}

function describeObservation(state) {
  if (!state) return "nothing";
  if (state.error) return `no answer (${state.error})`;
  const detail = state.message ? `, "${String(state.message).slice(0, 200)}"` : "";
  return `HTTP ${state.httpStatus}, ${state.commit ? `commit ${state.commit}` : "no commit field"}${detail}`;
}

/** Wait for `/health/ready` to answer for `commit`, or for the container to die. */
export async function waitReady({ name, port, commit, run, fetchImpl, clock, timeoutMs = READY_TIMEOUT_MS, intervalMs = READY_POLL_INTERVAL_MS }) {
  const url = readyUrlFor(`http://127.0.0.1:${port}/health`);
  return pollUntilTerminal({
    clock,
    pollIntervalMs: intervalMs,
    overallTimeoutMs: timeoutMs,
    logger: { log: () => {} },
    fetchOne: () => observe({ name, url, run, fetchImpl }),
    classify: (state) => {
      if (state.exited) return { status: "failure", message: "the container exited before it was ready (its log is below)." };
      if (state.ok && isSameCommit(state.commit, commit)) return { status: "success", message: `${url} answered ready for ${commit}.` };
      return null;
    },
    onTimeout: (last) => ({
      status: "failure",
      message: `${url} was not ready for ${commit} within ${Math.round(timeoutMs / 1000)}s; last answer: ${describeObservation(last)}.`,
    }),
  });
}

/** `spawnSync`, as `{ status, stdout, stderr }`, with the given variables added. */
export function spawnRun(command, args, { env } = {}) {
  const result = spawnSync(command, args, {
    encoding: "utf8",
    env: env ? { ...process.env, ...env } : process.env,
    maxBuffer: 16 * 1024 * 1024,
  });
  return {
    status: result.status ?? 1,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? (result.error ? String(result.error.message) : ""),
  };
}

/**
 * Boot one build and check it. Returns `{ ok, message, lines, seconds }`;
 * `lines` are the smoke's report and, on a failure, the container's log tail.
 */
export async function bootOnRehearsal({
  image,
  label,
  commit,
  revision = null,
  pending,
  environment,
  trustedSha,
  supabaseCli = "supabase",
  run = spawnRun,
  fetchImpl = fetch,
  clock = createClock(),
  smoke = runSmokeChecks,
  timeoutMs,
  intervalMs,
}) {
  if (!(label in BOOT_PORTS)) throw new Error(`BOOT_LABEL must be new or previous; got ${label}.`);
  const port = BOOT_PORTS[label];
  const name = `frapp-api-rehearsal-${label}`;
  const startedAt = clock.now();
  const lines = [];
  const done = (ok, reason) => ({
    ok,
    message: ok ? `${describeBuild({ label, commit, revision })} ran on the migrated database: ready, and its client checks passed.` : failureMessage({ label, commit, revision, reason, pending }),
    lines,
    seconds: Math.round((clock.now() - startedAt) / 1000),
  });

  const status = run(supabaseCli, ["status", "-o", "env"]);
  if (status.status !== 0) return done(false, `\`supabase status\` failed, so the disposable stack isn't up: ${status.stderr.trim().slice(0, 300)}`);
  const inspected = run("docker", ["image", "inspect", "-f", "{{json .Config.Env}}", image]);
  if (inspected.status !== 0) return done(false, `docker can't inspect ${image}: ${inspected.stderr.trim().slice(0, 300)}`);
  const baked = bakedCommit(inspected.stdout);
  if (baked && baked !== commit) {
    return done(false, `the image bakes commit ${baked}, not ${commit}, so it isn't this build.`);
  }
  if (!baked) lines.push(`::notice::${image} bakes no commit (built before #5203); it is given ${commit} to report.`);
  let env;
  try {
    env = containerEnv({ status: parseStatusEnv(status.stdout), environment, commit: baked ? null : commit, port });
  } catch (error) {
    return done(false, error.message);
  }

  run("docker", ["rm", "-f", name]);
  let ok = false;
  let reason = "";
  try {
    const started = run("docker", dockerRunArgs({ name, image, env }), { env });
    if (started.status !== 0) {
      reason = `docker could not start ${image}: ${started.stderr.trim().slice(0, 500)}`;
      return done(false, reason);
    }
    const ready = await waitReady({ name, port, commit, run, fetchImpl, clock, timeoutMs, intervalMs });
    if (ready.status !== "success") {
      reason = `it never became ready: ${ready.message}`;
      return done(false, reason);
    }
    const results = await smoke({
      env: { TARGET_ENVIRONMENT: environment, API_HEALTHCHECK_URL: `http://127.0.0.1:${port}/health`, TRUSTED_SHA: trustedSha },
      copyFunction: false,
    });
    const { lines: smokeLines, failed } = report(results, `${label} build on the rehearsal`);
    lines.push(...smokeLines);
    if (failed > 0) {
      reason = `it became ready, but ${failed} of its client checks failed (named above).`;
      return done(false, reason);
    }
    ok = true;
    return done(true);
  } finally {
    if (!ok) {
      const logs = run("docker", ["logs", "--tail", String(LOG_LINES), name]);
      const text = `${logs.stdout}${logs.stderr}`.trim();
      if (text) lines.push(`── Last ${LOG_LINES} lines of the ${label} build's log ──`, ...text.split("\n"));
    }
    run("docker", ["rm", "-f", name]);
  }
}

function writeSummary(text) {
  if (!process.env.GITHUB_STEP_SUMMARY) return;
  try {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`);
  } catch {
    /* a summary that can't be written doesn't change the verdict */
  }
}

async function main() {
  const label = requireEnv("BOOT_LABEL");
  const pending = requireEnv("PENDING_FILES").split(/\s+/).filter(Boolean);
  const result = await bootOnRehearsal({
    image: requireEnv("IMAGE"),
    label,
    commit: requireEnv("EXPECTED_COMMIT").toLowerCase(),
    revision: process.env.REVISION || null,
    pending,
    environment: requireEnv("TARGET_ENVIRONMENT"),
    trustedSha: requireEnv("TRUSTED_SHA"),
    supabaseCli: process.env.SUPABASE_CLI || "supabase",
  });
  for (const line of result.lines) console.log(line);
  // The copy-function check never runs here (no edge runtime), so a pass says so.
  const heading = `### Rehearsal boot, ${label} build: ${result.ok ? "PASS, with the copy-function check not run" : "FAIL"} in ${result.seconds}s`;
  writeSummary(
    `${heading}\n\n${result.message}\n\nPending: ${pending.map((f) => `\`${f}\``).join(", ")}\n\n` +
      "Checks `/health/ready` (one read of `chapters`, a Storage listing) and the client checks. " +
      "A migration that breaks some other endpoint's query passes here; the chapter walk (#7640) is what catches that.\n",
  );
  if (!result.ok) {
    console.error(`::error::${result.message}`);
    process.exit(1);
  }
  console.log(`✅ ${result.message} (${result.seconds}s)`);
}

if (isInvokedDirectly(import.meta.url)) {
  main().catch((error) => {
    console.error(`::error::${error.stack ?? error.message}`);
    process.exit(1);
  });
}
