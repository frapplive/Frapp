import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { WORKFLOW_DIR, stepRunScript, workflowSteps } from "./helpers/workflow-yaml.mjs";

// .github/workflows/pr-base-guard.yml: green on a PR whose base is `main`,
// green with a notice on a stacked PR (base = an open PR's head branch, #7032),
// red on any other base. The step is inline shell, so this runs that exact
// script under bash with a stub `gh` first on PATH and reads back what it did.

const WORKFLOW = join(WORKFLOW_DIR, "pr-base-guard.yml");
const text = readFileSync(WORKFLOW, "utf8");
const [step] = workflowSteps(WORKFLOW);

/** Runs the step with `base` as the PR's base. The stub `gh` prints `ghOut` and exits `ghExit`. */
function run(base, { ghExit = 0, ghOut = "" } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "pr-base-guard-"));
  try {
    const log = join(dir, "gh.log");
    const gh = join(dir, "gh");
    writeFileSync(
      gh,
      `#!/usr/bin/env bash\nprintf '%s\\n' "$*" >> ${JSON.stringify(log)}\nprintf '%s\\n' ${JSON.stringify(ghOut)}\nexit ${ghExit}\n`,
    );
    chmodSync(gh, 0o755);
    const result = spawnSync("bash", ["-c", stepRunScript(step)], {
      encoding: "utf8",
      env: {
        PATH: `${dir}:${process.env.PATH}`,
        BASE_REF: base,
        REPO: "frapplive/Frapp",
        OWNER: "frapplive",
        GH_TOKEN: "test-token",
      },
    });
    let calls = [];
    try {
      calls = readFileSync(log, "utf8").trim().split("\n").filter(Boolean);
    } catch {
      // No log file: gh was never called.
    }
    return { status: result.status, out: result.stdout + result.stderr, calls };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe("pr-base-guard.yml", () => {
  it("holds only read permissions", () => {
    assert.match(text, /^permissions:\n {2}contents: read\n(?: {2}#.*\n)* {2}pull-requests: read\n/m);
  });

  it("passes a PR against main without asking GitHub anything", () => {
    const r = run("main");
    assert.equal(r.status, 0);
    assert.deepEqual(r.calls, []);
  });

  it("passes a stacked PR, with the notice, after one read of the open PRs with that head", () => {
    const r = run("claude/below", { ghOut: "7047" });
    assert.equal(r.status, 0);
    assert.match(r.out, /::notice title=Stacked on #7047::Stacked on #7047: no CI until it retargets to main; never queue it\./);
    assert.equal(r.calls.length, 1);
    assert.match(r.calls[0], /^api -X GET repos\/frapplive\/Frapp\/pulls -f state=open -f head=frapplive:claude\/below /);
  });

  for (const base of ["claude/no-pr", "main-ish", "release/1.0", "production", ""]) {
    it(`fails a base no open PR has: ${JSON.stringify(base)}`, () => {
      const r = run(base);
      assert.equal(r.status, 1);
      assert.match(r.out, /::error title=PR targets the wrong base::/);
    });
  }

  it("fails closed when the read fails, even though gh printed an error body", () => {
    const r = run("claude/below", { ghExit: 1, ghOut: '{"message":"API rate limit exceeded","status":"403"}' });
    assert.equal(r.status, 1);
    assert.doesNotMatch(r.out, /::notice/);
  });
});
