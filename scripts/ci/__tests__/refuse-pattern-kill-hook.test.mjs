import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { accessSync, constants, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { REFUSAL, runsPatternKill } from "../../../.claude/hooks/refuse-pattern-kill.mjs";

// The hook exists because `pkill -f <pattern>` from the Bash tool kills the
// shell running it (#8512). Two ways it could stop being a guard: it stops
// refusing, or it starts refusing ordinary commands and someone unhooks it.
// Both are pinned here, and so is the wiring, because a hook nothing calls
// passes every one of its own tests.

const REPO_ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const HOOK = path.join(REPO_ROOT, ".claude/hooks/refuse-pattern-kill.mjs");

const REFUSED = [
  "pkill -f vite",
  "pkill -9 -f 'nest start'",
  "pkill -fi vite",
  "pkill --full vite",
  "pgrep -f vite",
  "pgrep -af vite",
  "kill $(pgrep -f 'npm run dev')",
  "kill `pgrep -f vite`",
  "pgrep -f vite | xargs kill",
  "sudo pkill -f vite",
  "timeout 5 pkill -f vite",
  "/usr/bin/pkill -f vite",
  "cd apps/api && pkill -f nest; npm run start:dev",
  "bash -c 'pkill -f vite'",
  "sh -lc \"pkill -f vite\"",
  "eval 'pkill -f vite'",
  "echo done\npkill -f vite",
  "FOO=1 pkill -f vite",
  "if pgrep -f vite; then echo up; fi",
  "for p in vite nest; do pkill -f $p; done",
  "{ pkill -f vite; }",
  "! pgrep -f vite",
  "echo vite | xargs -I {} pkill -f {}",
  // Double quotes do not stop a substitution from running.
  'kill "$(pgrep -f vite)"',
  'PID="$(pgrep -f vite)"; kill $PID',
  'if [ -n "$(pgrep -f vite)" ]; then echo up; fi',
  'echo "up: `pgrep -f vite`"',
  // An apostrophe in a comment or a here-document must not swallow what follows.
  "# don't leave it running\npkill -f vite",
  "cat <<EOF\nit's\nEOF\npkill -f vite",
  // Wrapper options that take a value, and a leading redirection.
  "sudo -u postgres pkill -f vite",
  "timeout -s KILL 5 pkill -f vite",
  ">/dev/null pkill -f vite",
  "2> /dev/null pkill -f vite",
  "(cd apps/api && pkill -f nest)",
];

const ALLOWED = [
  "pkill vite",
  "pkill -x node",
  "pgrep -x node",
  "pgrep -u root node",
  "pkill -F /tmp/api.pid",
  "pkill -u frapp node",
  "pkill -HUP nginx",
  "kill 12345",
  "kill $(lsof -ti :3001)",
  "killall node",
  'grep -rn "pkill -f" AGENTS.md docs',
  "echo 'never run pkill -f here'",
  "git commit -m 'refuse pkill -f and pgrep -f'",
  "rg 'pgrep -f' .claude",
  "npm run test -- -f pkill",
  "cat notes-pkill.md | head -f",
  "echo ${NOTE} pkill -f vite",
  // Text being written, not run: here-document bodies and comments.
  "cat > /tmp/body.md <<'EOF'\n- Never `pkill -f` a pattern.\nEOF",
  "git commit -F - <<'EOF'\nRefuse `pkill -f`\n\nIt's the shell that dies.\nEOF",
  "cat > stop.sh <<EOF\npkill -f vite\nEOF\nls",
  "cat <<-'EOF'\n\tpkill -f vite\n\tEOF",
  'git commit -m "$(cat <<\'EOF\'\nRefuse `pkill -f` (and pgrep -f)\nEOF\n)"',
  "ls # first; pkill -f vite",
  "# pkill -f vite\nls",
  "grep -c pkill <<< 'pkill -f vite'",
  "sudo -u postgres psql -c 'select 1'",
  "ls",
  "",
];

for (const command of REFUSED) {
  test(`refuses: ${JSON.stringify(command)}`, () => {
    assert.equal(runsPatternKill(command), true);
  });
}

for (const command of ALLOWED) {
  test(`allows: ${JSON.stringify(command)}`, () => {
    assert.equal(runsPatternKill(command), false);
  });
}

function runHook(stdin) {
  return spawnSync(process.execPath, [HOOK], { input: stdin, encoding: "utf8" });
}

test("the hook blocks with exit 2 and puts the fix on stderr", () => {
  const r = runHook(JSON.stringify({ tool_name: "Bash", tool_input: { command: "pkill -f vite" } }));
  assert.equal(r.status, 2, "exit 2 is what makes Claude Code block the call");
  assert.equal(r.stderr.trim(), REFUSAL);
  assert.match(r.stderr, /pgrep -x/, "the refusal must say what to run instead");
  assert.match(r.stderr, /kill <pid>/);
});

test("the hook lets an ordinary command through, silently", () => {
  const r = runHook(JSON.stringify({ tool_name: "Bash", tool_input: { command: "npm run lint" } }));
  assert.equal(r.status, 0);
  assert.equal(r.stderr, "");
  assert.equal(r.stdout, "");
});

test("the hook never blocks on its own failure", () => {
  for (const stdin of ["", "not json", "{}", JSON.stringify({ tool_name: "Bash" }), JSON.stringify({ tool_name: "Bash", tool_input: { command: 7 } })]) {
    assert.equal(runHook(stdin).status, 0, `stdin ${JSON.stringify(stdin)} must exit 0`);
  }
});

test("the hook ignores other tools", () => {
  const r = runHook(JSON.stringify({ tool_name: "Write", tool_input: { command: "pkill -f vite" } }));
  assert.equal(r.status, 0);
});

test(".claude/settings.json runs the hook before every Bash call", () => {
  const settings = JSON.parse(readFileSync(path.join(REPO_ROOT, ".claude/settings.json"), "utf8"));
  const commands = (settings.hooks?.PreToolUse ?? [])
    .filter((entry) => entry.matcher === "Bash")
    .flatMap((entry) => entry.hooks ?? [])
    .filter((hook) => hook.type === "command")
    .map((hook) => hook.command);
  assert.ok(
    commands.includes("$CLAUDE_PROJECT_DIR/.claude/hooks/refuse-pattern-kill.mjs"),
    "the PreToolUse Bash entry for refuse-pattern-kill.mjs is gone, so nothing refuses `pkill -f` any more. Put it back in .claude/settings.json.",
  );
  // Claude Code runs the command as written, so the file must be executable.
  accessSync(HOOK, constants.X_OK);
});
