import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { WORKFLOW_DIR, workflowSteps } from "./helpers/workflow-yaml.mjs";

// `web-app-walk` is a required check that starts its database and builds its
// API through background.sh, so a failure in either must reach the step that
// waits for it. Losing one would walk a stack that isn't there, or an old build.

const SCRIPT = fileURLToPath(new URL("../background.sh", import.meta.url));

describe("background.sh", () => {
  const inFreshDir = (t) => {
    const dir = mkdtempSync(join(tmpdir(), "background-"));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    return (...args) =>
      spawnSync("bash", [SCRIPT, ...args], { encoding: "utf8", timeout: 20_000, env: { ...process.env, RUNNER_TEMP: dir } });
  };

  it("returns at once, and hands over what the command wrote when it is finished", (t) => {
    const run = inFreshDir(t);
    const before = Date.now();
    assert.equal(run("start", "slow", "bash", "-c", "sleep 2; echo ready; echo warned >&2").status, 0);
    assert.ok(Date.now() - before < 1500, "start doesn't wait");
    const finished = run("finish", "slow", "echo", "run again");
    assert.equal(finished.status, 0, finished.stderr);
    assert.match(finished.stdout, /^ready$/m);
    assert.match(finished.stdout, /^warned$/m);
    assert.doesNotMatch(finished.stdout, /run again/, "it isn't run a second time");
  });

  it("fails as the command failed", (t) => {
    const run = inFreshDir(t);
    run("start", "broken", "bash", "-c", "echo why; exit 7");
    const finished = run("finish", "broken", "true");
    assert.equal(finished.status, 7);
    assert.match(finished.stdout, /^why$/m);
  });

  it("fails when the command was stopped before it could say how it ended", (t) => {
    const run = inFreshDir(t);
    run("start", "stopped", "bash", "-c", "echo begun; kill -9 $PPID");
    const finished = run("finish", "stopped", "true");
    assert.equal(finished.status, 1);
    assert.match(finished.stdout, /::error::'stopped' was stopped before it finished/);
  });

  it("runs the command itself when nothing was started", (t) => {
    const run = inFreshDir(t);
    assert.equal(run("finish", "never", "bash", "-c", "exit 3").status, 3);
  });

  // Two of the walk's steps need its database; a second `supabase start` on a
  // running stack is not something to find out about in the merge queue.
  it("gives a second step that needs it the same result, and runs nothing again", (t) => {
    const run = inFreshDir(t);
    for (const [name, status] of [["fine", 0], ["broken", 7]]) {
      run("start", name, "bash", "-c", `echo first; exit ${status}`);
      const first = run("finish", name, "echo", "again");
      const second = run("finish", name, "echo", "again");
      assert.deepEqual([first.status, second.status], [status, status], name);
      assert.match(first.stdout, /^first$/m);
      assert.doesNotMatch(second.stdout, /^(first|again)$/m);
      assert.match(second.stdout, new RegExp(`'${name}' already finished with status ${status}`));
    }
    run("start", "fine", "echo", "newer");
    assert.match(run("finish", "fine", "true").stdout, /^newer$/m, "a new start is waited for");
  });

  it("keeps each argument whole", (t) => {
    const run = inFreshDir(t);
    run("start", "args", "printf", "[%s]\\n", "two words", "$HOME");
    assert.match(run("finish", "args", "true").stdout, /\[two words\]\n\[\$HOME\]/);
  });

  it("refuses a call it doesn't understand", (t) => {
    const run = inFreshDir(t);
    for (const args of [[], ["start", "name"], ["wait", "name", "true"]]) assert.equal(run(...args).status, 2, args.join(" "));
  });
});

describe("what ci.yml starts in the background", () => {
  const started = workflowSteps(join(WORKFLOW_DIR, "ci.yml")).flatMap((step) => {
    const call = /background\.sh start (\S+) (.+)$/m.exec(step.body);
    return call ? [{ job: step.jobId, name: call[1], command: call[2].trim(), if: step.if }] : [];
  });

  it("is Supabase and the API's build, for the walk, whenever the walk brings up its stack", () => {
    assert.deepEqual(started.map(({ job, name }) => `${job}: ${name}`), ["web-app-walk: supabase", "web-app-walk: api-build"]);
    const stack = workflowSteps(join(WORKFLOW_DIR, "ci.yml")).find((step) => /web-walk-stack\.sh$/m.test(step.body));
    for (const { name, if: runs } of started) {
      const when = /\(github\.event_name .*\)/.exec(stack.if)[0].slice(1, -1);
      assert.equal(runs, `\${{ ${when} }}`, name);
    }
  });

  it("starts after node-setup, which gives a queue job nobody is waiting for its machine back", () => {
    const steps = workflowSteps(join(WORKFLOW_DIR, "ci.yml")).filter((step) => step.jobId === "web-app-walk");
    const setup = steps.findIndex((step) => /uses: \.\/\.github\/actions\/node-setup$/m.test(step.body));
    const start = steps.findIndex((step) => /background\.sh start /.test(step.body));
    assert.ok(setup !== -1 && setup < start, `node-setup is step ${setup}, the first start is step ${start}`);
  });

  it("is waited for by the stack's scripts, under the same name and with the same command", () => {
    const scripts = ["demo-stack.sh", "disposable-stack-env.sh"]
      .map((file) => readFileSync(join(WORKFLOW_DIR, "..", "..", "scripts", "ci", file), "utf8"))
      .join("\n");
    for (const { name, command } of started) {
      assert.ok(scripts.includes(`\nbash scripts/ci/background.sh finish ${name} ${command}\n`), `${name}: ${command}`);
    }
  });
});
