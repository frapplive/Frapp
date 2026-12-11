// api-watch.yml (#7641): staging's watch runs after every Deploy staging that
// may have moved the API, failed ones included (a build that fails the
// deploy's own client check after its traffic moved is the one to roll back),
// reads the commit from the run title, and hands its one-word verdict to the
// alert job, which holds no secret.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { MAX_WATCH_MINUTES } from "../lib/environments.mjs";
import { stagingRunSha } from "../resolve-deploy-sha.mjs";
import { workflowSteps } from "./helpers/workflow-yaml.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const FILE = join(ROOT, ".github", "workflows", "api-watch.yml");
const text = readFileSync(FILE, "utf8");
const steps = workflowSteps(FILE);
const deployStaging = readFileSync(join(ROOT, ".github", "workflows", "deploy-staging.yml"), "utf8");

describe("api-watch.yml", () => {
  it("runs after Deploy staging, by that workflow's name, on main", () => {
    assert.match(text, /workflow_run:\n\s+workflows: \["Deploy staging"\]\n\s+types: \[completed\]\n\s+branches: \[main\]/);
    assert.match(deployStaging, /^name: Deploy staging$/m);
  });

  it("watches failed deploys too, never cancelled or skipped ones", () => {
    const job = text.slice(text.indexOf("  watch:"), text.indexOf("  watch-outcome:"));
    assert.match(job, /github\.event\.workflow_run\.conclusion == 'success' \|\| github\.event\.workflow_run\.conclusion == 'failure'/);
    assert.match(job, /environment: staging/);
    assert.match(job, /id-token: write/);
  });

  it("reads the commit from the run title Deploy staging writes, with the resolver's own parser", () => {
    assert.match(text, /startsWith\(github\.event\.workflow_run\.display_title, 'staging '\)/);
    const runName = /^run-name: "(.*)"$/m.exec(deployStaging)?.[1];
    assert.equal(runName, "staging ${{ github.event.workflow_run.head_sha }}");
    const sha = "a".repeat(40);
    assert.equal(stagingRunSha({ display_title: runName.replace("${{ github.event.workflow_run.head_sha }}", sha) }), sha);
    const watch = steps.find((s) => s.jobId === "watch" && /api-watch\.mjs/.test(s.body));
    assert.equal(watch.env.get("DEPLOY_TITLE"), "${{ github.event.workflow_run.display_title }}");
    assert.equal(watch.env.get("API_WATCH_MINUTES"), "${{ steps.ids.outputs.api_watch_minutes }}");
  });

  it("gives the job time for the longest watch the config allows, a settling round and the tag wait", () => {
    const minutes = Number(/  watch:[\s\S]*?timeout-minutes: (\d+)/.exec(text)[1]);
    assert.ok(minutes >= MAX_WATCH_MINUTES + 1 + 5 + 2, `timeout-minutes ${minutes}`);
  });

  it("raises or closes the alert from a job with the write scope and no environment", () => {
    const outcome = text.slice(text.indexOf("  watch-outcome:"));
    assert.match(outcome, /if: always\(\) && needs\.watch\.result != 'skipped'/);
    assert.match(outcome, /issues: write/);
    assert.doesNotMatch(outcome, /environment:/);
    const step = steps.find((s) => s.jobId === "watch-outcome" && /api-watch-alert\.mjs/.test(s.body));
    assert.equal(step.env.get("VERDICT"), "${{ needs.watch.outputs.verdict }}");
    assert.equal(step.env.get("WATCH_RESULT"), "${{ needs.watch.result }}");
  });
});
