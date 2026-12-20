import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..");

/** Every `Dockerfile` git can see (tracked or untracked-not-ignored), repo-relative and sorted. */
export function listTrackedDockerfiles(repoRoot = REPO_ROOT) {
  const listed = spawnSync(
    "git",
    [
      "ls-files",
      "--cached",
      "--others",
      "--exclude-standard",
      "-z",
      "--",
      "Dockerfile",
      "*/Dockerfile",
    ],
    { cwd: repoRoot, encoding: "utf8" },
  );
  assert.equal(listed.status, 0, `git ls-files failed: ${listed.stderr}`);
  return [...new Set(listed.stdout.split("\0").filter(Boolean))]
    .filter((relPath) => existsSync(join(repoRoot, relPath)))
    .sort();
}
