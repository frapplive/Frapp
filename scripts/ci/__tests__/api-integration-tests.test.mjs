import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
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
const REPO = fileURLToPath(new URL("../../..", import.meta.url));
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

  it("leave the walk its turn when they hang", () => {
    const limit = Number(/^\s*timeout-minutes: (\d+)$/m.exec(step[0].body)?.[1]);
    const job = Number(workflowJobs(CI_YML).find((j) => j.jobId === HOME).keys.get("timeout-minutes"));
    // The rest of the job takes 5 to 7 minutes.
    assert.ok(limit && job - limit >= 8, `the step may take ${limit} of the job's ${job} minutes`);
  });

  // Their rows are gone when they finish; the demo's rows aren't theirs to see.
  it("run before the walk's demo data goes in", () => {
    const own = steps.filter((s) => s.jobId === HOME);
    const demo = own.findIndex((s) => /web-walk-stack\.sh$/m.test(s.body));
    assert.ok(demo !== -1 && own.indexOf(step[0]) < demo);
  });
});

describe("api-integration-stack.sh", () => {
  const specs = readdirSync(join(REPO, "apps/api/test/integration")).filter((f) => f.endsWith(".integration-spec.ts")).length;
  const CLEAN = { numFailedTests: 0, numFailedTestSuites: 0, numPendingTests: 0, numTodoTests: 0, numTotalTestSuites: specs };

  /**
   * Runs the real script with stand-ins for what needs Docker: `supabase`, and
   * `npm`, which leaves `report` where Jest would and exits `jest`.
   */
  const run = (t, { report = CLEAN, jest = 0, start = 0 } = {}) => {
    const dir = mkdtempSync(join(tmpdir(), "api-int-"));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const stub = (name, body) => writeFileSync(join(dir, name), `#!/usr/bin/env bash\n${body}\n`, { mode: 0o755 });
    stub(
      "supabase",
      `[ "$1" = start ] && exit ${start}
printf 'SUPABASE_URL="http://stack"\nSUPABASE_ANON_KEY="anon"\nSUPABASE_SERVICE_ROLE_KEY="service"\n'`,
    );
    writeFileSync(join(dir, "report.json"), report === null ? "" : JSON.stringify(report));
    stub(
      "npm",
      `echo "$* | $SUPABASE_URL $SUPABASE_SERVICE_ROLE_KEY $INTEGRATION_REQUIRE_STACK" > "${dir}/called"
for arg in "$@"; do case "$arg" in --outputFile=*) cp "${dir}/report.json" "\${arg#--outputFile=}" ;; esac; done
exit ${jest}`,
    );
    const res = spawnSync("bash", [STACK], {
      encoding: "utf8",
      env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, RUNNER_TEMP: dir, SUPABASE_START_RESERVED_PORTS_FILE: join(dir, "none") },
    });
    const called = join(dir, "called");
    return { ...res, called: existsSync(called) ? readFileSync(called, "utf8").trim() : null };
  };

  it("runs the whole suite on the stack it started, and passes when every spec did", (t) => {
    const res = run(t);
    assert.equal(res.status, 0, res.stderr);
    assert.match(res.called, /^run test:integration -w apps\/api -- .*\| http:\/\/stack service 1$/, "INTEGRATION_REQUIRE_STACK: no stack is a failure, not a skip");
    // A spec's open connection must not hold the job once the tests reported.
    assert.match(res.called, / --forceExit /);
  });

  it("fails on a failed, skipped, todo or uncollected spec, and on a Jest that broke", (t) => {
    const spec = { name: join(REPO, "apps/api/test/integration/x.integration-spec.ts"), status: "failed", assertionResults: [{ status: "failed", failureMessages: ["42703: no such column"] }] };
    for (const [what, given, says] of [
      ["failed", { report: { ...CLEAN, numFailedTests: 1, numFailedTestSuites: 1, testResults: [spec] }, jest: 1 }, /x\.integration-spec\.ts: 42703: no such column\n.*1 test\(s\) and 1 suite\(s\) failed/],
      ["skipped", { report: { ...CLEAN, numPendingTests: 2 } }, /2 pending and 0 todo/],
      ["todo", { report: { ...CLEAN, numTodoTests: 1 } }, /0 pending and 1 todo/],
      ["uncollected", { report: { ...CLEAN, numTotalTestSuites: specs - 1 } }, new RegExp(`ran ${specs - 1} suite\\(s\\), expected at least ${specs}`)],
      ["no report", { report: null, jest: 1 }, /Jest exited 1 without writing a JSON report/],
      ["another exit", { jest: 2 }, /Jest exited 2/],
    ]) {
      const res = run(t, given);
      assert.equal(res.status, given.jest || 1, what);
      assert.match(res.stderr, /::error::live database tests: /, what);
      assert.match(res.stderr, says, what);
    }
  });

  it("runs nothing on a stack that didn't start", (t) => {
    const res = run(t, { start: 1 });
    assert.notEqual(res.status, 0);
    assert.equal(res.called, null);
  });
});
