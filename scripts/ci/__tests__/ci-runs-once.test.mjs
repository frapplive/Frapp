import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";

import { WORKFLOW_DIR, workflowJobs, workflowSteps } from "./helpers/workflow-yaml.mjs";
import { CI_CHECKS } from "../lib/required-checks.mjs";

// GitHub runs 20 of our jobs at once, whatever is waiting. On 2026-12-21 a job
// waited a median 25 to 42 minutes for a machine, and one cause was that lint
// and the type check ran in two required jobs on every run, and a third time
// for the phone app (#8636). So each runs once. It also has to run somewhere:
// with one home left, deleting that step would pass every check there is.

const CI_YML = join(WORKFLOW_DIR, "ci.yml");
const HOME = "clean-checkout-typecheck";

/** Every `run:` in ci.yml that calls this root script, for one workspace or all. */
const runs = (script) =>
  workflowSteps(CI_YML)
    .filter((step) => new RegExp(`\\bnpm run ${script}(?![\\w:-])`).test(step.body.replace(/^\s*#.*$/gm, "")))
    .map((step) => ({ job: step.jobId, if: step.if, body: step.body }));

describe("lint and the type check run in one CI job", () => {
  for (const script of ["lint", "check-types"]) {
    it(`npm run ${script} runs once, over every workspace, and can fail`, () => {
      const found = runs(script);
      assert.deepEqual(found.map((step) => step.job), [HOME]);
      assert.match(found[0].body, new RegExp(`^\\s*run: npm run ${script}$`, "m"), "no -w: every workspace");
      assert.equal(found[0].if, null);
      assert.doesNotMatch(found[0].body, /continue-on-error/);
    });
  }

  it("in a required job that skips only with the whole suite", () => {
    const job = workflowJobs(CI_YML).find((j) => j.jobId === HOME);
    assert.ok(CI_CHECKS.includes(HOME));
    assert.equal(job?.if, "${{ needs.changes.outputs.skip_suite != 'true' }}");
    assert.equal(job.keys.get("continue-on-error"), undefined);
  });
});
