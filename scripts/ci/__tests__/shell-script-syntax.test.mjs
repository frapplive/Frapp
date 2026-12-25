import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * A shell script that doesn't parse runs none of its commands, its own error
 * handling included, so nothing it says can report the problem. One apostrophe
 * inside a single-quoted `python3 -c '…'` once took a bringup script out for
 * four days with no trace (#2205).
 */

const repoRoot = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..", "..");

// ── Discovery ────────────────────────────────────────────────────────────────────────
// By SHEBANG, not by `*.sh`. The repo's most security-relevant shell script is
// the extensionless `.githooks/pre-commit` and `.githooks/pre-push` gates — the secret scan that `scripts/setup-git-hooks.mjs` wires into
// `core.hooksPath` on every install — and it has no extension. A glob-based sweep would
// report "every tracked shell script parses" while never opening it, and the vacuity guard
// below would not notice because the glob still matches two dozen other files.
function trackedShellScripts() {
  const files = execFileSync("git", ["ls-files", "-z"], { cwd: repoRoot, encoding: "utf8" })
    .split("\0")
    .filter(Boolean);
  return files.filter((rel) => {
    // Read first, extension second: a tracked .sh that is missing from the worktree (renamed
    // or removed without staging, a dangling symlink) would otherwise reach `bash -n` and be
    // reported as a syntax error, which reads as a regression rather than a dirty checkout.
    let head = "";
    try {
      head = readFileSync(join(repoRoot, rel), "utf8").slice(0, 200).split("\n", 1)[0];
    } catch {
      return false;
    }
    return rel.endsWith(".sh") || /^#!.*\b(ba)?sh\b/.test(head);
  });
}

test("every tracked shell script parses", () => {
  const scripts = trackedShellScripts();
  assert.ok(scripts.length > 5, `expected to find shell scripts, found ${scripts.length}`);
  assert.ok(
    scripts.includes(".githooks/pre-commit"),
    "discovery must reach extensionless scripts — .githooks/pre-commit is the gitleaks gate",
  );

  assert.ok(scripts.includes(".githooks/pre-push"), "discovery must reach the extensionless review gate");

  const broken = [];
  for (const rel of scripts) {
    const result = spawnSync("bash", ["-n", rel], { cwd: repoRoot, encoding: "utf8" });
    if (result.status !== 0) broken.push(`${rel}: ${(result.stderr || "").trim()}`);
  }
  assert.deepEqual(broken, [], `shell scripts failed \`bash -n\`:\n${broken.join("\n")}`);
});
