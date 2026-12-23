import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { WORKFLOW_DIR, workflowJobs, workflowSteps } from "./helpers/workflow-yaml.mjs";
import { CI_CHECKS } from "../lib/required-checks.mjs";

// The API's live database tests (#1568): its own queries against a real
// PostgREST, which the unit suites fake. A step of the required `web-app-walk`,
// on the stack that job already starts.

const CI_YML = join(WORKFLOW_DIR, "ci.yml");
const STACK = fileURLToPath(new URL("../api-integration-stack.sh", import.meta.url));
const DEMO_STACK = fileURLToPath(new URL("../demo-stack.sh", import.meta.url));
const HOME = "web-app-walk";

describe("the API's live database tests in ci.yml", () => {
  const steps = workflowSteps(CI_YML);
  const step = steps.filter((s) => /^\s*(?:- )?run: bash scripts\/ci\/api-integration-stack\.sh$/m.test(s.body));

  it("run once, in a required job, and can fail it", () => {
    assert.deepEqual(step.map((s) => s.jobId), [HOME]);
    assert.ok(CI_CHECKS.includes(HOME));
    assert.equal(workflowJobs(CI_YML).find((j) => j.jobId === HOME).keys.get("continue-on-error"), undefined);
    assert.doesNotMatch(step[0].body.replace(/^\s*#.*$/gm, ""), /continue-on-error/);
  });

  it("run on every push and API change, whether or not a check before them passed", () => {
    assert.equal(
      step[0].if,
      "${{ !cancelled() && steps.ready.outcome == 'success' && (github.event_name == 'push' || needs.changes.outputs.api == 'true') }}",
    );
  });

  // Their rows are gone when they finish; the demo's rows aren't theirs to see.
  it("run before the walk's demo data goes in", () => {
    const own = steps.filter((s) => s.jobId === HOME);
    const demo = own.findIndex((s) => /web-walk-stack\.sh$/m.test(s.body));
    assert.ok(demo !== -1 && own.indexOf(step[0]) < demo);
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
    assert.match(failed.stderr, /::error::live database tests: 1 test\(s\) and 1 suite\(s\) failed/);

    const pending = judge({
      numFailedTests: 0,
      numFailedTestSuites: 0,
      numPendingTests: 2,
      numTodoTests: 0,
      numTotalTestSuites: 34,
    });
    assert.equal(pending.status, 1);
    assert.match(pending.stderr, /::error::live database tests: 2 pending and 0 todo/);

    const todo = judge({
      numFailedTests: 0,
      numFailedTestSuites: 0,
      numPendingTests: 0,
      numTodoTests: 1,
      numTotalTestSuites: 34,
    });
    assert.equal(todo.status, 1);
    assert.match(todo.stderr, /::error::live database tests: 0 pending and 1 todo/);

    const missingSuite = judge({
      numFailedTests: 0,
      numFailedTestSuites: 0,
      numPendingTests: 0,
      numTodoTests: 0,
      numTotalTestSuites: 33,
    });
    assert.equal(missingSuite.status, 1);
    assert.match(missingSuite.stderr, /::error::live database tests: ran 33 suite\(s\), expected at least 34/);

    const emptyReport = judge(null, 34, 1);
    assert.equal(emptyReport.status, 1);
    assert.match(emptyReport.stderr, /::error::live database tests: Jest exited 1 without writing a JSON report/);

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
    assert.match(nonZeroExit.stderr, /::error::live database tests: Jest exited 2/);
  });
});
