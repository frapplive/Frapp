#!/usr/bin/env node
// Deploy production's App Review step (#8243): decides whether this run makes
// an iPhone store build, the build that goes to App Review, and so whether the
// App Review chapter on production is seeded again.
//
// The owner, 2026-12-17: re-seed "as part of prod deploy", and only on a run
// that makes an iPhone store build. A web, API or OTA-only run leaves the
// chapter alone, so a review already in progress keeps the chapter it signed
// in to.
//
// The `app-review-seed` job names the `production` environment (it writes
// production's database and Storage) and needs only `validate`, as `deploy`
// and `desktop` do, so all three wait at the reviewer gate together and one
// approval covers them. It can't `needs` the release plan without asking for
// a second approval later, so it reads this run's jobs instead:
//
//   1. waits for the plan job (`PLAN_JOB`). Skipped or failed means nothing
//      shipped, or `mobile_build` was `none`: no seed.
//   2. then waits for the store build's iPhone job (`IOS_JOB`, named as a
//      called workflow's job is, `<caller> / <job>`) to appear. Queued,
//      running or finished means a build is on its way: seed. Skipped, or the
//      whole store-build call skipped (one job named `MOBILE_JOB`): no seed.
//
// Prints `seed=true|false` to GITHUB_OUTPUT. It fails only when it can't
// tell, so a red job means "dispatch App Review seed by hand", never a
// guess.
//
// Env: GITHUB_TOKEN (`actions: read`), GITHUB_REPOSITORY, RUN_ID, RUN_ATTEMPT,
// PLAN_JOB, MOBILE_JOB, IOS_JOB, GITHUB_OUTPUT.
//
// Unit tests: scripts/ci/__tests__/app-review-seed-gate.test.mjs.

import { appendFileSync } from "node:fs";

import { requireEnv } from "./lib/env.mjs";
import { ghRequest } from "./lib/github.mjs";
import { isInvokedDirectly } from "./lib/invoked-directly.mjs";
import { createClock, pollUntilTerminal } from "./lib/polling.mjs";

/** This run attempt's jobs, or null when GitHub didn't answer. */
export function jobsReader({ token, repo, runId, attempt, fetchImpl = fetch }) {
  return async () => {
    const { ok, data } = await ghRequest({
      token,
      fetchImpl,
      path: `/repos/${repo}/actions/runs/${runId}/attempts/${attempt || 1}/jobs?per_page=100`,
      retry: true,
    });
    return ok && Array.isArray(data?.jobs) ? data.jobs : null;
  };
}

/**
 * Resolves `{ seed: boolean, message }`, or `{ seed: null, message }` when it
 * couldn't tell before its deadline.
 */
export async function decide({
  readJobs,
  planJob,
  mobileJob,
  iosJob,
  clock = createClock(),
  pollIntervalMs = 30_000,
  // The deploy job's limit (160, _deploy.yml), its queue, the tag and the plan.
  planTimeoutMs = 200 * 60_000,
  // The store-build call's jobs appear moments after the plan finishes.
  buildTimeoutMs = 10 * 60_000,
  logger = console,
}) {
  const plan = await pollUntilTerminal({
    clock,
    pollIntervalMs,
    overallTimeoutMs: planTimeoutMs,
    logger,
    fetchOne: readJobs,
    classify: (jobs) => {
      const job = jobs?.find((j) => j?.name === planJob);
      if (!job || job.status !== "completed") return null;
      return job.conclusion === "success"
        ? { status: "planned" }
        : { status: "none", message: `"${planJob}" ended ${job.conclusion}: no store build in this run.` };
    },
    onTimeout: () => ({ status: "unknown", message: `"${planJob}" hadn't finished after ${planTimeoutMs / 60_000} minutes.` }),
  });
  if (plan.status === "none") return { seed: false, message: plan.message };
  if (plan.status === "unknown") return { seed: null, message: plan.message };

  return pollUntilTerminal({
    clock,
    pollIntervalMs: Math.min(pollIntervalMs, 15_000),
    overallTimeoutMs: buildTimeoutMs,
    logger,
    fetchOne: readJobs,
    classify: (jobs) => {
      if (!jobs) return null;
      const ios = jobs.find((j) => j?.name === iosJob);
      if (ios) {
        return ios.conclusion === "skipped"
          ? { seed: false, message: "This run's store build has no iPhone build." }
          : { seed: true, message: "This run makes an iPhone store build." };
      }
      const caller = jobs.find((j) => j?.name === mobileJob);
      if (caller && caller.conclusion === "skipped") {
        return { seed: false, message: "This run makes no store build." };
      }
      return null;
    },
    onTimeout: () => ({
      seed: null,
      message: `Neither "${iosJob}" nor a skipped "${mobileJob}" appeared within ${buildTimeoutMs / 60_000} minutes of the plan.`,
    }),
  });
}

export async function main({ env = process.env, fetchImpl = fetch, log = console.log, clock } = {}) {
  const readJobs = jobsReader({
    token: requireEnv("GITHUB_TOKEN", { env }),
    repo: requireEnv("GITHUB_REPOSITORY", { env }),
    runId: requireEnv("RUN_ID", { env }),
    attempt: env.RUN_ATTEMPT,
    fetchImpl,
  });
  const result = await decide({
    readJobs,
    planJob: requireEnv("PLAN_JOB", { env }),
    mobileJob: requireEnv("MOBILE_JOB", { env }),
    iosJob: requireEnv("IOS_JOB", { env }),
    ...(clock ? { clock } : {}),
    logger: { log: () => {} },
  });
  if (result.seed === null) {
    log(`::error::Couldn't tell whether this run makes an iPhone store build, so the App Review chapter was not seeded: ${result.message} Run the "App Review seed" workflow by hand if one is going to App Review.`);
    return 1;
  }
  log(result.seed ? `${result.message} Seeding the App Review chapter.` : `${result.message} The App Review chapter is left as it is.`);
  appendFileSync(requireEnv("GITHUB_OUTPUT", { env }), `seed=${result.seed}\n`);
  return 0;
}

if (isInvokedDirectly(import.meta.url)) {
  main().then(
    (code) => process.exit(code),
    (error) => {
      console.log(`::error::${error.message}`);
      process.exit(1);
    },
  );
}
