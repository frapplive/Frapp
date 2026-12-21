import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { WORKFLOW_DIR, workflowJobs, workflowSteps } from "./helpers/workflow-yaml.mjs";
import { CI_CHECKS } from "../lib/required-checks.mjs";

// Pins `api-integration-tests` (#1568): runs the API's live-PostgREST
// integration specs against the disposable Supabase stack as an advisory check
// until Paul promotes it to `CI_CHECKS`.

const CI_YML = join(WORKFLOW_DIR, "ci.yml");
const STACK = fileURLToPath(new URL("../api-integration-stack.sh", import.meta.url));
const DEMO_STACK = fileURLToPath(new URL("../demo-stack.sh", import.meta.url));
const JOB = "api-integration-tests";

/** A step's one-line `run:` command, or "" when it has none. */
const command = (step) => /^\s*(?:- )?run:\s*(\S.*)$/m.exec(step.body)?.[1].trim() ?? "";

describe(`${JOB}: live-PostgREST API integration suite`, () => {
  const job = workflowJobs(CI_YML).find((j) => j.jobId === JOB);
  const steps = workflowSteps(CI_YML).filter((step) => step.jobId === JOB);
  const runSteps = steps.filter((step) => /api-integration-stack\.sh/.test(command(step)));

  it("exists, is advisory with job-level continue-on-error, and runs the stack script unconditionally", () => {
    assert.ok(job, `${JOB} job not found`);
    assert.ok(!CI_CHECKS.includes(JOB), `${JOB} is advisory until promoted`);
    assert.equal(String(job.keys.get("continue-on-error") ?? "").trim(), "true");
    assert.equal(runSteps.length, 1, "one step runs the integration stack");
    assert.equal(command(runSteps[0]), "bash scripts/ci/api-integration-stack.sh");
    assert.equal(runSteps[0].if, null, "the suite runs whenever the job does");
    assert.doesNotMatch(runSteps[0].body, /continue-on-error/);
  });

  it("uses the exact same path-gated condition as api-tests", () => {
    assert.equal(
      job.if,
      "${{ needs.changes.outputs.skip_suite != 'true' && (github.event_name == 'push' || needs.changes.outputs.api == 'true') }}",
    );
  });
});

describe("api-integration-stack.sh and shared disposable-stack-env.sh", () => {
  const text = readFileSync(STACK, "utf8");
  const demoText = readFileSync(DEMO_STACK, "utf8");
  const stripComments = (src) => src.replace(/^\s*#.*$/gm, "");

  it("requires the stack, counts specs from disk, requests Jest JSON output, and sources disposable-stack-env.sh", () => {
    const code = stripComments(text);
    assert.match(code, /^set -euo pipefail$/m);
    assert.match(code, /^specs=\(apps\/api\/test\/integration\/\*\.integration-spec\.ts\)$/m);
    assert.match(code, /^expected_suites="\$\{#specs\[@\]\}"$/m);
    assert.match(code, /^source scripts\/ci\/disposable-stack-env\.sh$/m);
    assert.match(
      code,
      /^INTEGRATION_REQUIRE_STACK=1 \\\n\s+npm run test:integration -w apps\/api -- --json --outputFile="\$report"/m,
    );
    assert.doesNotMatch(code, /\bsupabase\s+start\b/);
    assert.doesNotMatch(code, /\bsupabase\s+status\b/);
  });

  it("shares disposable-stack-env.sh with demo-stack.sh without duplicating supabase status", () => {
    assert.match(demoText, /^source scripts\/ci\/disposable-stack-env\.sh$/m);
    assert.doesNotMatch(stripComments(demoText), /\bsupabase\s+status\b/);
  });

  it("fails on failed, pending, todo, or missing suites in the Jest report", (t) => {
    const guard = /\nnode -e '\n([\s\S]+?)\n' "\$report" "\$expected_suites" "\$jest_status"\n/.exec(text);
    assert.ok(guard, "the Jest report guard is the script's last command");
    const dir = mkdtempSync(join(tmpdir(), "api-int-"));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const judge = (reportData, expectedSuites = 34, jestStatus = 0) => {
      const report = join(dir, "report.json");
      if (reportData === null) {
        writeFileSync(report, "");
      } else {
        writeFileSync(report, JSON.stringify(reportData));
      }
      return spawnSync("node", ["-e", guard[1], report, String(expectedSuites), String(jestStatus)], {
        encoding: "utf8",
      });
    };

    assert.equal(
      judge({
        numFailedTests: 0,
        numFailedTestSuites: 0,
        numPendingTests: 0,
        numTodoTests: 0,
        numTotalTestSuites: 34,
      }).status,
      0,
    );

    const failed = judge({
      numFailedTests: 1,
      numFailedTestSuites: 1,
      numPendingTests: 0,
      numTodoTests: 0,
      numTotalTestSuites: 34,
    });
    assert.equal(failed.status, 1);
    assert.match(failed.stderr, /::error::api-integration-tests: 1 test\(s\) and 1 suite\(s\) failed/);

    const pending = judge({
      numFailedTests: 0,
      numFailedTestSuites: 0,
      numPendingTests: 2,
      numTodoTests: 0,
      numTotalTestSuites: 34,
    });
    assert.equal(pending.status, 1);
    assert.match(pending.stderr, /::error::api-integration-tests: 2 pending and 0 todo/);

    const todo = judge({
      numFailedTests: 0,
      numFailedTestSuites: 0,
      numPendingTests: 0,
      numTodoTests: 1,
      numTotalTestSuites: 34,
    });
    assert.equal(todo.status, 1);
    assert.match(todo.stderr, /::error::api-integration-tests: 0 pending and 1 todo/);

    const missingSuite = judge({
      numFailedTests: 0,
      numFailedTestSuites: 0,
      numPendingTests: 0,
      numTodoTests: 0,
      numTotalTestSuites: 33,
    });
    assert.equal(missingSuite.status, 1);
    assert.match(missingSuite.stderr, /::error::api-integration-tests ran 33 suite\(s\), expected at least 34/);

    const emptyReport = judge(null, 34, 1);
    assert.equal(emptyReport.status, 1);
    assert.match(emptyReport.stderr, /::error::api-integration-tests: Jest exited 1 without writing a JSON report/);

    const nonZeroExit = judge(
      {
        numFailedTests: 0,
        numFailedTestSuites: 0,
        numPendingTests: 0,
        numTodoTests: 0,
        numTotalTestSuites: 34,
      },
      34,
      2,
    );
    assert.equal(nonZeroExit.status, 2);
    assert.match(nonZeroExit.stderr, /::error::api-integration-tests: Jest exited 2/);
  });
});
