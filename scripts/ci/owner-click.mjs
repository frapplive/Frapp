#!/usr/bin/env node

// Who has to say yes to a run that reaches production (#7341). Two commands:
//
//   origin  Deploy production's `validate`. Writes `automatic=true` only for a run Deploy on
//           merge dispatched, which asks nobody. The Actions bot as the starter isn't enough:
//           a workflow on any branch can dispatch with its own token. So the run names the
//           Deploy on merge run that started it (`merge_run`), and that must be this
//           repository's deploy-on-merge.yml on `main`, running when this run was created.
//           Anything else, an unreadable answer included, is a person's run.
//   check   Every `approve` job, once the owner has let it start. Fails when neither `promote`
//           nor `production` has a required reviewer: GitHub creates a missing environment by
//           itself with no protection, and then the click asked nobody.
//
// Env: GITHUB_TOKEN (actions: read), GITHUB_REPOSITORY. `origin` also reads GITHUB_RUN_ID,
// TRIGGERING_ACTOR, MERGE_RUN and GITHUB_OUTPUT.
//
// Unit tests: scripts/ci/__tests__/owner-click.test.mjs.

import { appendFileSync } from "node:fs";

import { requireEnv } from "./lib/env.mjs";
import { ghRequest } from "./lib/github.mjs";
import { isInvokedDirectly } from "./lib/invoked-directly.mjs";

const MERGE_WORKFLOW = ".github/workflows/deploy-on-merge.yml";

/** A finished run's `updated_at` can land a little before the dispatch it made is listed. */
const SLACK_MS = 60_000;

/** `{ automatic, reason }` for a run. `read(path)` answers `{ status, data }`. */
export async function origin({ repo, runId, actor, mergeRun, read }) {
  const person = (reason) => ({ automatic: false, reason });
  if (actor !== "github-actions[bot]") return person(`${actor} started this run`);
  if (!/^[0-9]+$/.test(mergeRun ?? "")) return person("it names no Deploy on merge run");
  const [starter, self] = await Promise.all([mergeRun, runId].map((id) => read(`/repos/${repo}/actions/runs/${id}`)));
  if (starter.status !== 200 || self.status !== 200) return person(`GitHub answered HTTP ${starter.status} and ${self.status} for the two runs`);
  const run = starter.data;
  if (run.path !== MERGE_WORKFLOW || run.head_branch !== "main" || run.head_repository?.full_name !== repo) {
    return person(`run ${mergeRun} is not Deploy on merge on main`);
  }
  const at = Date.parse(self.data.created_at);
  const during = at >= Date.parse(run.run_started_at) && (run.status !== "completed" || at <= Date.parse(run.updated_at) + SLACK_MS);
  return during ? { automatic: true, reason: `Deploy on merge run ${mergeRun} started it` } : person(`Deploy on merge run ${mergeRun} was not running then`);
}

/** Whether an environment asks someone; the list of who can be left out of the answer. An unreadable one counts as asking nobody. */
async function asksSomeone({ repo, name, read }) {
  const { status, data } = await read(`/repos/${repo}/environments/${name}`);
  return status === 200 && (data?.protection_rules ?? []).some((rule) => rule.type === "required_reviewers" && rule.reviewers?.length !== 0);
}

export async function someoneIsAsked({ repo, read }) {
  return (await asksSomeone({ repo, name: "promote", read })) || (await asksSomeone({ repo, name: "production", read }));
}

export async function main({ env = process.env, command = process.argv[2], fetchImpl = fetch, retryOptions } = {}) {
  const token = requireEnv("GITHUB_TOKEN", { env });
  const repo = requireEnv("GITHUB_REPOSITORY", { env });
  const read = (path) => ghRequest({ token, fetchImpl, path, retry: true, retryOptions });
  if (command === "origin") {
    const { automatic, reason } = await origin({
      repo, read, runId: requireEnv("GITHUB_RUN_ID", { env }), actor: env.TRIGGERING_ACTOR, mergeRun: env.MERGE_RUN,
    });
    appendFileSync(requireEnv("GITHUB_OUTPUT", { env }), `automatic=${automatic}\n`);
    console.log(automatic ? `No approval needed: ${reason}.` : `The owner approves this run: ${reason}.`);
    return 0;
  }
  if (command === "check") {
    if (await someoneIsAsked({ repo, read })) return 0;
    console.error(
      "::error::Nobody was asked to approve this run: neither the `promote` nor the `production` environment has a readable required reviewer. " +
        "Add the owner under Settings, Environments, promote, Required reviewers, then start it again.",
    );
    return 1;
  }
  throw new Error(`Usage: owner-click.mjs origin|check, got ${command}`);
}

if (isInvokedDirectly(import.meta.url)) {
  main()
    .then((code) => process.exit(code))
    .catch((error) => {
      console.error(`::error::${error.stack ?? error.message}`);
      process.exit(1);
    });
}
