import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { WORKFLOW_DIR, evaluate, workflowJobs, workflowSteps } from "./helpers/workflow-yaml.mjs";
import { CI_CHECKS } from "../lib/required-checks.mjs";

// Pins `web-app-walk` (#8054): the one check that runs the web app for real
// before a change merges. It is worth nothing the day it can't go red, and
// there are three quiet ways to get there: the job made advisory, the walk
// skipped (its spec runs only when APP_WALK is set), or the walk no longer run
// on the changes that can break it. The floor and the landing fold share its
// machine (#8810); moved-checks.test.mjs holds those.

const CI_YML = join(WORKFLOW_DIR, "ci.yml");
const WALK = fileURLToPath(new URL("../web-walk.sh", import.meta.url));
const JOB = "web-app-walk";

/** A step's one-line `run:` command, or "" when it has none. */
const command = (step) => /^\s*(?:- )?run:\s*(\S.*)$/m.exec(step.body)?.[1].trim() ?? "";

describe(`${JOB}: the app walked on a real stack`, () => {
  const job = workflowJobs(CI_YML).find((j) => j.jobId === JOB);
  const steps = workflowSteps(CI_YML).filter((step) => step.jobId === JOB);
  const running = (line) => steps.filter((step) => command(step) === line);
  const stack = running("bash scripts/ci/web-walk-stack.sh");
  const walk = running("bash scripts/ci/web-walk.sh app-walk");
  const budget = running("bash scripts/ci/web-walk.sh request-budget");

  it("is a required check that can fail", () => {
    assert.ok(job, `${JOB} job not found`);
    assert.ok(CI_CHECKS.includes(JOB), `${JOB} is a required check`);
    assert.doesNotMatch(String(job.keys.get("continue-on-error") ?? ""), /true/);
    for (const [step, name] of [[stack, "brings up the stack"], [walk, "runs the walk"]]) {
      assert.equal(step.length, 1, `one step ${name}`);
      assert.doesNotMatch(step[0].body, /continue-on-error/);
    }
    assert.ok(steps.indexOf(stack[0]) < steps.indexOf(walk[0]), "the stack comes first");
  });

  it("walks on a push, a web change and an API change, whatever ran before it on the machine", () => {
    assert.equal(
      job.if,
      "${{ needs.changes.outputs.skip_suite != 'true' && (github.event_name == 'push' || needs.changes.outputs.web == 'true' || needs.changes.outputs.api == 'true' || needs.changes.outputs.landing == 'true') }}",
    );
    const brings = (event, changed) =>
      evaluate(stack[0].if, {
        cancelled: false,
        github: { event_name: event },
        needs: { changes: { outputs: Object.fromEntries(["web", "api", "landing"].map((path) => [path, String(changed === path)])) } },
        steps: { ready: { outcome: "success" } },
      });
    for (const event of ["pull_request", "merge_group"]) {
      assert.equal(brings(event, "web"), true, event);
      assert.equal(brings(event, "api"), true, event);
      assert.equal(brings(event, "landing"), false, `${event}: the landing site isn't on the stack`);
    }
    assert.equal(brings("push", null), true);
    // A stack that failed is already red; the floor or the fold failing doesn't stop the walk.
    assert.equal(walk[0].if, "${{ !cancelled() && steps.stack.outcome == 'success' }}");
    assert.match(stack[0].body, /^\s*id: stack$/m);
  });

  // The counts still differ by one between runs (#7901), so they never
  // decide this required job. After the walk, so a count is read only on an app
  // that works, and nothing the budget walk does can reach the walk that blocks.
  it("leaves the counts to an advisory step after the walk, on web changes, and bounds it", () => {
    assert.equal(budget.length, 1);
    assert.ok(steps.indexOf(walk[0]) < steps.indexOf(budget[0]), "the walk that blocks comes first");
    assert.match(budget[0].body, /^\s+continue-on-error: true$/m);
    assert.match(budget[0].body, /^\s+timeout-minutes: \d+$/m, "a hang must not run out the job's own timeout");
    assert.equal(
      budget[0].if,
      "${{ !cancelled() && steps.walk.outcome == 'success' && (github.event_name == 'push' || needs.changes.outputs.web == 'true') }}",
    );
    assert.match(walk[0].body, /^\s*id: walk$/m);
    // A step's `continue-on-error` leaves the job green, so the miss is said out loud.
    const said = steps.find((step) => /::warning /.test(step.body));
    assert.equal(said?.if, "${{ !cancelled() && steps.budget.outcome == 'failure' }}");
    assert.match(budget[0].body, /^\s+id: budget$/m);
  });
});

describe("web-walk.sh", () => {
  const text = readFileSync(WALK, "utf8");

  it("sets the variable each walk's spec waits for", () => {
    assert.match(text, /^\s*app-walk\) gate=APP_WALK ;;$/m);
    assert.match(text, /^\s*request-budget\) gate=REQUEST_BUDGET ;;$/m);
    assert.match(text, /"\$\{gate\}=1"/);
    const spec = (name) =>
      readFileSync(join(WORKFLOW_DIR, "..", "..", "apps", "web", "tests", "visual", `${name}.spec.ts`), "utf8");
    assert.match(spec("app-walk"), /process\.env\.APP_WALK === "1"/);
    assert.match(spec("request-budget"), /process\.env\.REQUEST_BUDGET/);
  });

  it("gives the budget walk an API whose rate limit the app walk has not used up", () => {
    const restart = text.indexOf('if [ "$walk" = request-budget ]; then bash scripts/ci/demo-api.sh; fi');
    assert.ok(restart > 0 && restart < text.indexOf("npx playwright test"));
    const stack = readFileSync(WALK.replace("web-walk.sh", "demo-stack.sh"), "utf8");
    assert.match(stack, /^bash scripts\/ci\/demo-api\.sh$/m, "the API it stops is the one demo-api.sh started");
  });

  it("has a stack script that refuses a walk's name, rather than walk nothing and pass", () => {
    const res = spawnSync("bash", [WALK.replace("web-walk.sh", "web-walk-stack.sh"), "app-walk"], { encoding: "utf8" });
    assert.equal(res.status, 2, res.stdout + res.stderr);
  });

  it("refuses a walk it does not know", () => {
    for (const args of [[], ["floor"]]) {
      const res = spawnSync("bash", [WALK, ...args], { encoding: "utf8" });
      assert.equal(res.status, 2, res.stdout + res.stderr);
      assert.match(res.stdout, /::error::usage: web-walk\.sh <app-walk\|request-budget>/);
    }
  });

  it("fails a walk that skipped, which Playwright itself passes", (t) => {
    // The guard is the script's last command: run it alone on a report.
    const guard = /\nnode -e '\n([\s\S]+?)\n' "\$report" "\$walk"\n/.exec(text);
    assert.ok(guard, "the skipped-walk guard is the script's last command");
    const dir = mkdtempSync(join(tmpdir(), "web-walk-"));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const judge = (stats) => {
      const report = join(dir, "report.json");
      writeFileSync(report, JSON.stringify({ stats }));
      return spawnSync("node", ["-e", guard[1], report, "app-walk"], { encoding: "utf8" });
    };
    assert.equal(judge({ expected: 2, flaky: 0, skipped: 0, unexpected: 0 }).status, 0);
    // Passed on its retry: it ran.
    assert.equal(judge({ expected: 1, flaky: 1, skipped: 0, unexpected: 0 }).status, 0);
    const skipped = judge({ expected: 0, flaky: 0, skipped: 2, unexpected: 0 });
    assert.equal(skipped.status, 1);
    assert.match(skipped.stderr, /::error::app-walk ran 0 test\(s\) and skipped 2/);
    assert.equal(judge({ expected: 1, flaky: 0, skipped: 1, unexpected: 0 }).status, 1, "half a walk");
    // The screens showed and the message was lost: red whatever ran before it.
    const failed = judge({ expected: 1, flaky: 0, skipped: 0, unexpected: 1 });
    assert.equal(failed.status, 1);
    assert.match(failed.stderr, /::error::app-walk: 1 test\(s\) failed/);
  });

  // Since the flip (#6460) the layout floors run signed in, on this stack
  // only: in `npm run test:floor` they skip (`tests/visual/signed-in.ts`).
  it("runs the layout floors with the app walk", () => {
    assert.match(
      text,
      /^if \[ "\$walk" = app-walk \]; then specs\+=\(responsive-floor document-fit nav-fit composer-width menu-floor holds-still settings-fit\); fi$/m,
    );
    assert.match(text, /npx playwright test "\$\{specs\[@\]\}"/);
  });

  it("stops at a failed walk: nothing swallows Playwright's exit", () => {
    assert.match(text, /^set -euo pipefail$/m);
    const run = /\n(env PLAYWRIGHT_BASE_URL[\s\S]+?npx playwright test [^\n]+)\n/.exec(text);
    assert.ok(run, "the script runs Playwright");
    assert.doesNotMatch(run[1], /\|\||;\s*(true|exit\s+0)\b|set\s+\+e/);
  });
});
