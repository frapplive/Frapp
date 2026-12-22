import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { THROWN_OUT_ANNOTATION } from "../ci-wake.mjs";

const ROOT = fileURLToPath(new URL("../../..", import.meta.url));
const SCRIPT = join(ROOT, "scripts/ci/queue-group-live.sh");

/** Runs the script with a stand-in git (one exit code for each look) and gh (the compare status), and says what each was asked. */
function run({ event = "merge_group", looks = [2, 2], compare = "ahead" }) {
  const dir = mkdtempSync(join(tmpdir(), "queue-group-"));
  const tool = (name, body) => {
    writeFileSync(join(dir, name), `#!/usr/bin/env bash\n${body}\n`);
    chmodSync(join(dir, name), 0o755);
  };
  tool(
    "git",
    `echo "$*" >> "${dir}/git.log"; codes=(${looks.join(" ")}); exit "\${codes[$(( $(wc -l < "${dir}/git.log") - 1 ))]}"`,
  );
  tool("gh", `echo "$*" >> "${dir}/gh.log"; ${compare === null ? "echo 'HTTP 502' >&2; exit 1" : `echo ${compare}`}`);
  const { status, stdout } = spawnSync("bash", [SCRIPT], {
    encoding: "utf8",
    env: {
      PATH: `${dir}:${process.env.PATH}`,
      GITHUB_EVENT_NAME: event,
      GITHUB_SERVER_URL: "https://github.com",
      GITHUB_REPOSITORY: "o/r",
      GITHUB_REF: "refs/heads/gh-readonly-queue/main/pr-7-abc",
      GITHUB_SHA: "abc",
      QUEUE_GROUP_RECHECK_S: "0",
    },
  });
  const asked = (name) => (existsSync(join(dir, name)) ? readFileSync(join(dir, name), "utf8").trim().split("\n") : []);
  return { status, stdout, git: asked("git.log"), gh: asked("gh.log") };
}

describe("queue-group-live.sh", () => {
  it("stops a job whose group the queue threw out, in the words ci-wake.mjs knows", () => {
    for (const compare of ["ahead", "diverged"]) {
      const { status, stdout } = run({ compare });
      assert.equal(status, 1, compare);
      assert.match(stdout.replace(/^::error::/, ""), THROWN_OUT_ANNOTATION);
    }
  });

  // A wrong ref would read as gone for every live group and stop all merging.
  it("asks for this run's own branch, twice, and whether main holds its commit", () => {
    const { git, gh } = run({});
    const look = "ls-remote --exit-code --heads https://github.com/o/r refs/heads/gh-readonly-queue/main/pr-7-abc";
    assert.deepEqual(git, [look, look]);
    assert.deepEqual(gh, ["api repos/o/r/compare/main...abc --jq .status"]);
  });

  it("gives each call a time limit, so a hang can't use up the job's own", () => {
    const calls = readFileSync(SCRIPT, "utf8").split("\n").filter((line) => !line.startsWith("#") && /git ls-remote|gh api/.test(line));
    assert.equal(calls.length, 2);
    for (const line of calls) assert.match(line, /timeout \d+ (git|gh) /);
  });

  it("lets every other job run, and any it can't be sure of", () => {
    const cases = {
      "the group is there": { looks: [0] },
      "it was only slow to show": { looks: [2, 0] },
      "the network failed": { looks: [128] },
      "the network hung": { looks: [124] },
      "the network failed on the second look": { looks: [2, 128] },
      "the group merged": { compare: "behind" },
      "the group merged last": { compare: "identical" },
      "GitHub's API is down": { compare: null },
      "a pull request run": { event: "pull_request" },
    };
    for (const [name, input] of Object.entries(cases)) assert.equal(run(input).status, 0, name);
  });

  it("runs first in node-setup, before anything is restored or installed", () => {
    const action = readFileSync(join(ROOT, ".github/actions/node-setup/action.yml"), "utf8");
    const steps = action.slice(action.indexOf("\n  steps:\n")).split(/\n {4}- /);
    assert.match(steps[1], /\n {6}if: github\.event_name == 'merge_group'\n/);
    assert.match(steps[1], /\n {8}GH_TOKEN: \$\{\{ github\.token \}\}\n {6}run: bash scripts\/ci\/queue-group-live\.sh\n/);
  });
});
