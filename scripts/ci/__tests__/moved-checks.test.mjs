import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";

import { WORKFLOW_DIR, evaluate, workflowJobs, workflowSteps } from "./helpers/workflow-yaml.mjs";
import { CI_CHECKS, MOVED_CHECKS } from "../lib/required-checks.mjs";

// Nine required checks share another required job's machine (#8810). Their names
// stay as jobs that always skip, which GitHub reports as Success, so a check
// that quietly left its new job would still read green on every pull request.
// These hold each one to its new home: the job is required, it runs the same
// commands whenever the old job would have, a failure before it doesn't hide it,
// and its own failure is red.

const CI = join(WORKFLOW_DIR, "ci.yml");
const jobs = new Map(workflowJobs(CI).map((job) => [job.jobId, job]));
const steps = workflowSteps(CI);

/**
 * What each check runs, as the start of a step's `run:` line, and the path
 * filter it is gated on, if any. A docs-only change skips it unless `readsDocs`.
 */
const CHECKS = {
  "secret-scan": { runs: ["node scripts/scan-secrets.mjs"], path: null, readsDocs: true },
  "migration-safety": { runs: ["npm run check:migration-safety"], path: null, readsDocs: true },
  "chapter-directory-seed": { runs: ["npm run check:chapter-directory-seed"], path: "pglite" },
  "dependency-cruiser": { runs: ["npm run check:dep-cruiser", "npm run check:dep-cruiser:rules"], path: null },
  "api-contract-check": { runs: ["npm run check:api-contract", "npm run check:api-breaking:shipped"], path: "api" },
  "mobile-tests-tokyo": { runs: ["npm run test -w apps/mobile"], path: "mobile", env: ["TZ", "Asia/Tokyo"] },
  "web-responsive-floor": { runs: ["npm run test:floor -w apps/web"], path: "web" },
  "landing-fold": { runs: ["npm run test:fold -w apps/landing"], path: "landing" },
};

/** The steps whose `run:` is this command, alone or with arguments after `--`. */
const running = (command, [name, value] = []) =>
  steps.filter((step) => {
    const run = /^\s*(?:- )?run:\s*(\S.*)$/m.exec(step.body)?.[1].trim() ?? "";
    // The scan is a script, not an npm script: its arguments follow directly.
    const same = run === command || run.startsWith(`${command} --`);
    return same && (name === undefined || step.stepEnv.get(name) === value);
  });

const PATHS = ["pglite", "console", "deps", "web", "landing", "mobile", "api"];
const context = (event, matching, { failed = false, docsOnly = false } = {}) => ({
  cancelled: false,
  github: { event_name: event },
  needs: {
    changes: {
      outputs: {
        queue_tested: "false",
        skip_suite: String(docsOnly),
        ...Object.fromEntries(PATHS.map((path) => [path, String(matching.includes(path))])),
      },
    },
  },
  steps: { ready: { outcome: failed ? "failure" : "success" } },
});
const runs = (condition, ctx) => condition === null || evaluate(condition, ctx);

describe("required checks that moved into another job (#8810)", () => {
  it("covers every moved name", () => {
    assert.deepEqual(
      Object.keys(MOVED_CHECKS).sort(),
      [...Object.keys(CHECKS), "packages-build"].sort(),
      "say what a moved check runs, so its new home is held to it",
    );
  });

  it("only the moved names always skip, and each says so to nobody but GitHub", () => {
    const never = [...jobs.values()].filter((job) => job.if === "false").map((job) => job.jobId);
    assert.deepEqual(never.sort(), Object.keys(MOVED_CHECKS).sort());
    for (const id of never) {
      assert.equal(jobs.get(id).keys.has("needs"), false, `${id} waits for nothing`);
      const own = steps.filter((step) => step.jobId === id);
      assert.deepEqual(own.map((step) => step.body.trim()), ["- run: exit 1"], `${id} is red if it ever runs`);
    }
  });

  for (const [name, host] of Object.entries(MOVED_CHECKS)) {
    it(`${name} lives in ${host}, a required job that can fail`, () => {
      assert.ok(CI_CHECKS.includes(host), `${host} is required`);
      assert.ok(!(host in MOVED_CHECKS), `${host} runs`);
      assert.doesNotMatch(String(jobs.get(host).keys.get("continue-on-error") ?? ""), /true/);
    });
  }

  // No command of its own: the step that installs and builds is the check.
  it("packages-build: a lockfile that won't install or a package that won't build is red", () => {
    const own = steps.filter((step) => step.jobId === MOVED_CHECKS["packages-build"]);
    for (const [action, input] of [["node-setup", /^\s*install: ci$/m], ["turbo-packages-build", null]]) {
      const [step] = own.filter((s) => s.body.includes(`uses: ./.github/actions/${action}`));
      assert.ok(step, `${MOVED_CHECKS["packages-build"]} runs ${action}`);
      if (input) assert.match(step.body, input);
      assert.equal(step.if, null, `${step.name} always runs`);
      assert.doesNotMatch(step.body, /continue-on-error/, step.name);
    }
    // It runs on every change that can break one: all but docs, and a push the queue tested.
    assert.equal(jobs.get(MOVED_CHECKS["packages-build"]).if, "${{ needs.changes.outputs.skip_suite != 'true' }}");
  });

  // The rule for a job that holds several checks: each reports, whatever came before.
  it("no later check in a shared job is hidden by one before it", () => {
    for (const host of new Set(Object.values(MOVED_CHECKS))) {
      const own = steps.filter((step) => step.jobId === host);
      const first = Math.min(...own.flatMap((step, i) => (Object.values(CHECKS).some(({ runs: c, env }) => c.some((x) => running(x, env).includes(step))) ? [i] : [])));
      for (const step of own.slice(first)) {
        assert.match(step.if ?? "", /!cancelled\(\)|failure\(\)/, `${host}: "${step.name}" is skipped when a check before it fails`);
      }
    }
  });

  for (const [name, { runs: commands, path, env, readsDocs = false }] of Object.entries(CHECKS)) {
    const host = MOVED_CHECKS[name];
    for (const command of commands) {
      const found = running(command, env);

      it(`${name}: ${host} runs \`${command}\`, and its failure is red`, () => {
        assert.ok(found.length > 0, "the step is there");
        assert.deepEqual([...new Set(found.map((step) => step.jobId))], [host]);
        for (const step of found) assert.doesNotMatch(step.body, /continue-on-error/, step.name);
      });

      it(`${name}: \`${command}\` runs on every event the check ran on`, () => {
        const job = jobs.get(host);
        const active = (event, matching, options) => {
          const ctx = context(event, matching, options);
          return runs(job.if, ctx) ? found.filter((step) => runs(step.if, ctx)).length : 0;
        };
        // A push runs everything: its filters don't run, so no output reads 'true'.
        assert.equal(active("push", []), 1, "once on a push");
        for (const event of ["pull_request", "merge_group"]) {
          assert.equal(active(event, path ? [path] : []), 1, `once on ${event}`);
          if (path) assert.equal(active(event, PATHS.filter((p) => p !== path)), 0, `not on ${event} outside ${path}`);
          assert.equal(active(event, PATHS, { docsOnly: true }), readsDocs ? 1 : 0, `a docs-only ${event}`);
        }
        // Set up or not at all: a check that starts on a half-built job fails for the wrong reason.
        assert.equal(active("push", [], { failed: true }), 0, "not without the job's setup");
      });

      it(`${name}: \`${command}\` still runs when a check before it failed`, () => {
        for (const step of found) {
          assert.match(step.if ?? "", /^\$\{\{ !cancelled\(\) && steps\.ready\.outcome == 'success'/, step.name);
        }
        const own = steps.filter((step) => step.jobId === host);
        const ready = own.findIndex((step) => /^\s*(?:- )?id: ready$/m.test(step.body));
        assert.ok(ready >= 0, `${host} marks the end of its setup`);
        for (const step of found) assert.ok(own.indexOf(step) > ready, `${step.name} comes after it`);
      });
    }
  }
});
