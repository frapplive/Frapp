import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { accessSync, constants, existsSync, readFileSync } from "node:fs";
import path from "node:path";

const ROOT = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim();
const readJson = (rel) => JSON.parse(readFileSync(path.join(ROOT, rel), "utf8"));

test("Claude has no provider-specific review interception", () => {
  const config = readJson(".claude/settings.json");
  // The review gate is the Git pre-push hook, the same for every agent, so Claude gets no
  // PreToolUse interception of its own. The one PreToolUse hook is refuse-pattern-kill.mjs
  // (#8512), which refuses `pkill -f`; a second one fails here and has to say why it isn't a gate.
  const preToolUse = (config.hooks.PreToolUse ?? []).flatMap((entry) => entry.hooks ?? []).map((hook) => hook.command);
  assert.deepEqual(preToolUse, ["$CLAUDE_PROJECT_DIR/.claude/hooks/refuse-pattern-kill.mjs"]);
  assert.equal(existsSync(path.join(ROOT, ".claude/hooks/pre-push-review-gate.sh")), false);
  assert.ok(config.hooks.SessionStart, "unrelated sandbox hook must remain installed");
});

test("the checked-in Git pre-push hook is executable", () => {
  accessSync(path.join(ROOT, ".githooks/pre-push"), constants.X_OK);
});

test("the installer activates and chmods the pre-push hook", () => {
  const installer = readFileSync(path.join(ROOT, "scripts/setup-git-hooks.mjs"), "utf8");
  assert.match(installer, /core\.hooksPath \.githooks/);
  assert.match(installer, /\.githooks\/pre-push/);
});
