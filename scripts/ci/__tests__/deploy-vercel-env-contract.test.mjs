// Every workflow step that runs `scripts/ci/deploy-vercel.mjs` must supply the
// environment that script's phase requires.
//
// ── Why this file exists rather than one more assertion in the fence test ───
// `deploy-vercel.mjs` is invoked twice from one workflow, `_deploy.yml`: a
// `build` phase and an `upload` phase. The guard that came out of #2265 lived in
// `deploy-production-fence.test.mjs` and covered `DEPLOY_SHA` only.
//
// ── The bug class ──────────────────────────────────────────────────────────
// Run 34892839657: the Vercel BUILD step had never carried `DEPLOY_SHA`, and
// `requireEnv("DEPLOY_SHA")` killed the run AFTER the reviewer approval, the
// `npm ci` and the Vercel CLI install. Three things had to line up for that to
// stay invisible for the step's whole life, and this file closes all three:
//
//   1. The guard matched the token ANYWHERE in the workflow file, so the upload
//      step's copy kept it green. #2265 fixed that one by scoping to the call
//      site. Here every assertion is scoped to a call site by construction.
//   2. The guard named ONE variable. The other five were unguarded, and
//      `VERCEL_BUILD_STASH_DIR` — required by both phases — was never asserted
//      anywhere. The required set is now read from
//      `requiredEnvFor`, the same table `main()` reads, so a `requireEnv`
//      added to the script tightens this guard in the same commit. Since #2673
//      every call site also needs `VERCEL_BUILD_ENV_BASELINE`.
//   3. No rehearsal reached the step, because the dry run skipped it by `if:`.
//      That half is fixed in the workflow, not here.
//
// ── Why the env lookup walks three scopes ──────────────────────────────────
// A per-step guard that only reads the step's own `env:` block would be wrong,
// not merely strict. `deploy-production.yml` declared `VERCEL_TEAM_ID` and the
// project ids at WORKFLOW level until #2805. That is how Actions resolves `env`:
// workflow, then job, then step, innermost
// winning. A guard that
// ignored the outer two would fail a caller for a bug it does not have, and
// the fix for a false failure is usually to delete the guard.

import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { stepsRunning } from "./helpers/workflow-yaml.mjs";

import {
  DEPLOY_PHASE_BUILD,
  DEPLOY_PHASE_UPLOAD,
  REQUIRED_ENV_ALWAYS,
  parseDeployPhase,
  requiredEnvFor,
} from "../deploy-vercel.mjs";

const SCRIPT = "scripts/ci/deploy-vercel.mjs";

/**
 * Every step across every workflow whose `run:` invokes `script`, with the env
 * Actions would give it and the DEPLOY_PHASE it runs with.
 */
function allCallSites(script) {
  return stepsRunning(script).map((step) => ({
    ...step,
    phase: parseDeployPhase(step.env.get("DEPLOY_PHASE")),
  }));
}

describe("every deploy-vercel.mjs call site satisfies the script's env contract", () => {
  // Called inside each `it`, never in the describe body. `parseDeployPhase`
  // throws by design on an unset or unrecognised DEPLOY_PHASE (unset since
  // #2803, which deleted the single-phase path), and a throw during suite
  // CONSTRUCTION prints `not ok` but exits 0 on Node 22 — so the one edit this
  // file exists to catch would instead delete every assertion in it and leave
  // `ci-scripts-tests` green. Inside an `it`, the same throw fails the run.
  const sites = () => allCallSites(SCRIPT);

  // The negative control. Every assertion below is a loop over `sites`, and a
  // loop over an empty list passes — so a reader-side regression (a rename, an
  // indentation change this parser does not understand) would turn the whole
  // file green rather than red. That is the same fail-open shape #2265 was
  // about, one level up, so it gets an explicit floor.
  it("finds the call sites it is supposed to be guarding", () => {
    // A deploy missing its build ships whatever `.vercel` holds; one missing its
    // upload builds and ships nothing.
    assert.deepEqual(
      sites().map((s) => `${s.workflowFile} ${s.phase}`),
      [`_deploy.yml ${DEPLOY_PHASE_BUILD}`, `_deploy.yml ${DEPLOY_PHASE_UPLOAD}`],
    );
  });

  // The generalisation of the #2265 guard: not `DEPLOY_SHA` alone.
  it("supplies every variable the call site's phase requires", () => {
    for (const site of sites()) {
      for (const name of requiredEnvFor(site)) {
        assert.ok(
          site.env.has(name),
          `${site.workflowFile} step "${site.name}" (job ${site.jobId}) runs ${SCRIPT} in ` +
            `phase '${site.phase}' without ${name}. requireEnv("${name}") would kill the run.`,
        );
      }
    }
  });

  // `requireEnv` returns the value only `if (value)`, so an empty string is
  // missing. A step that declares `DEPLOY_SHA:` with nothing after it reads as
  // present to the assertion above and fails identically at runtime.
  it("declares no required variable as an empty value", () => {
    for (const site of sites()) {
      for (const name of requiredEnvFor(site)) {
        assert.notEqual(
          site.env.get(name),
          "",
          `${site.workflowFile} step "${site.name}" sets ${name} to an empty value; ` +
            `requireEnv treats that as missing.`,
        );
      }
    }
  });

  // The specific regression #2265 fixed, pinned by name so a future refactor of
  // the loops above cannot quietly stop covering it.
  it("still covers the exact #2265 case: the production build step passes DEPLOY_SHA", () => {
    const build = sites().find((s) => s.phase === DEPLOY_PHASE_BUILD);
    assert.ok(build, "no production build-phase call site found");
    assert.equal(build.env.get("DEPLOY_SHA"), "${{ inputs.sha }}");
  });

  // Some values are `${{ steps.* }}` references (production's DEPLOY_SHA was
  // one until #2805), and the `steps` context does NOT exist in a job-level
  // `env:`. So such a value is only correct at STEP
  // level — and because the reader merges three scopes, a well-meant "stop
  // repeating it" refactor that hoists one to the job would satisfy every
  // other assertion here while making the workflow fail at dispatch. The
  // merged map is right for everything else; this is the exception it cannot
  // express.
  it("declares steps.* values on the step itself, where that context exists", () => {
    for (const site of sites()) {
      for (const [name, value] of site.env) {
        if (!/\bsteps\./.test(value)) continue;
        assert.ok(
          site.stepEnv.has(name),
          `${site.workflowFile} step "${site.name}" inherits ${name}="${value}" from a job- or ` +
            `workflow-level env:, but the \`steps\` context is not available there. GitHub would ` +
            `refuse the workflow at dispatch.`,
        );
      }
    }
  });
});


describe("the env contract table", () => {
  const forPhase = (phase) => requiredEnvFor({ phase });

  it("covers every phase parseDeployPhase can return", () => {
    for (const phase of [DEPLOY_PHASE_BUILD, DEPLOY_PHASE_UPLOAD]) {
      assert.doesNotThrow(() => forPhase(phase));
    }
  });

  it("refuses an unrecorded phase rather than requiring nothing", () => {
    assert.throws(() => forPhase("rehearse"), /No environment contract recorded/);
  });

  it("requires the stash directory in both phases", () => {
    assert.ok(forPhase(DEPLOY_PHASE_BUILD).includes("VERCEL_BUILD_STASH_DIR"));
    assert.ok(forPhase(DEPLOY_PHASE_UPLOAD).includes("VERCEL_BUILD_STASH_DIR"));
  });

  // The single-phase `all`, the one phase that needed no stash, went with
  // #2803. A call site still naming it must fail the contract, not pass it
  // with nothing required.
  it("has no contract for the retired single phase", () => {
    assert.throws(() => forPhase("all"), /No environment contract recorded/);
  });

  it("requires DEPLOY_SHA in every phase, the build included", () => {
    assert.ok(REQUIRED_ENV_ALWAYS.includes("DEPLOY_SHA"));
    for (const phase of [DEPLOY_PHASE_BUILD, DEPLOY_PHASE_UPLOAD]) {
      assert.ok(forPhase(phase).includes("DEPLOY_SHA"));
    }
  });

  // Without the baseline a run would have no way to keep the rest of the
  // injected Infisical store out of the CLI processes, so its absence must stop
  // the run, not fall back to the ambient environment (#2673).
  it("requires the env baseline in every phase", () => {
    assert.ok(REQUIRED_ENV_ALWAYS.includes("VERCEL_BUILD_ENV_BASELINE"));
    for (const phase of [DEPLOY_PHASE_BUILD, DEPLOY_PHASE_UPLOAD]) {
      assert.ok(forPhase(phase).includes("VERCEL_BUILD_ENV_BASELINE"));
    }
  });
});
