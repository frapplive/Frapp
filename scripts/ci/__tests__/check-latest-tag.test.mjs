import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { latestTagProblem, main } from "../check-latest-tag.mjs";

const SCRIPT = fileURLToPath(new URL("../check-latest-tag.mjs", import.meta.url));

/** A real repository: two commits, the first tagged v0.9.0 and v0.10.0's place taken by `tags`. */
function repo(tags) {
  const dir = mkdtempSync(join(tmpdir(), "latest-tag-"));
  const git = (args) => execFileSync("git", ["-c", "user.email=t@example.com", "-c", "user.name=t", ...args], { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  git(["init", "-q"]);
  git(["commit", "-q", "--allow-empty", "-m", "first"]);
  const first = git(["rev-parse", "HEAD"]).trim();
  git(["commit", "-q", "--allow-empty", "-m", "second"]);
  const second = git(["rev-parse", "HEAD"]).trim();
  for (const [tag, commit] of Object.entries(tags({ first, second }))) git(["tag", "-a", tag, "-m", tag, commit]);
  return { dir, git, first, second };
}

describe("check-latest-tag", () => {
  it("passes only the commit the highest version tag is on", () => {
    const { dir, git, first, second } = repo(({ first, second }) => ({ "v0.9.0": first, "v0.10.0": second }));
    try {
      assert.equal(latestTagProblem({ sha: second, git }), null);
      assert.match(latestTagProblem({ sha: first, git }), new RegExp(`v0\\.10\\.0, is on ${second}, not ${first}: production has shipped another commit`));
      const said = [];
      assert.equal(main({ env: { DEPLOY_SHA: second }, git, log: (l) => said.push(l) }), 0);
      assert.equal(main({ env: { DEPLOY_SHA: first }, git, log: (l) => said.push(l) }), 1);
      assert.match(said[1], /^::error::The latest tag/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("fails the step it runs in, not only its own return value", () => {
    const { dir, first, second } = repo(({ second }) => ({ "v0.10.0": second }));
    const run = (sha) => spawnSync(process.execPath, [SCRIPT], { cwd: dir, encoding: "utf8", env: { ...process.env, DEPLOY_SHA: sha } });
    try {
      assert.equal(run(second).status, 0);
      const refused = run(first);
      assert.equal(refused.status, 1);
      assert.match(refused.stdout, /^::error::The latest tag, v0\.10\.0/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("refuses when it can't tell: no tag, a tag that isn't a release, or git failing", () => {
    const none = repo(() => ({}));
    const rc = repo(({ second }) => ({ "v0.10.0": second, "v1.0.0-rc1": second }));
    try {
      assert.match(latestTagProblem({ sha: none.second, git: none.git }), /holds no v\* tag/);
      assert.match(latestTagProblem({ sha: rc.second, git: rc.git }), /not a vX\.Y\.Z release/);
      const git = (args) => {
        if (args[0] === "tag") return "v0.10.0\n";
        throw new Error("bad object");
      };
      assert.match(latestTagProblem({ sha: rc.second, git }), /Can't tell what production serves: v0\.10\.0 does not name a commit here: bad object/);
    } finally {
      for (const { dir } of [none, rc]) rmSync(dir, { recursive: true, force: true });
    }
  });
});
