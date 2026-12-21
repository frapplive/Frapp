#!/usr/bin/env node

// PreToolUse hook (Bash): refuse a command that runs `pkill` or `pgrep` with
// `-f` / `--full` (#8512).
//
// Why. `-f` matches the pattern against every process's full command line. The
// Bash tool runs a command as `bash -c '<the whole command>'`, so that shell's
// own command line contains the pattern. `pkill -f <pattern>` therefore kills
// the shell running it, and `kill $(pgrep -f <pattern>)` does the same, because
// pgrep leaves out only itself, not its parent. The session loses its shell
// mid-command. Until this hook, one sentence in AGENTS.md was the only guard.
//
// What it refuses: a simple command whose program is `pkill` or `pgrep` (by
// basename, after `sudo`, `env`, `timeout`, `nohup`, `xargs` and the like) with
// a lowercase `f` in a short-flag cluster or the long `--full`. It looks inside
// `sh -c '…'`, `bash -c '…'` and `eval '…'` too. A command that only mentions
// the words (`grep -rn "pkill -f" docs`, an `echo`) is not a pkill, and runs.
// `killall` is left alone: it matches process names, never command lines.
//
// Contract (code.claude.com/docs/en/hooks, read 2026-12-21): the hook gets JSON
// on stdin with `tool_input.command`; exit 2 blocks the call and stderr goes to
// Claude; any other exit lets the call run. So every failure of the hook itself
// (no stdin, bad JSON, a parse this splitter can't follow) exits 0: a broken
// guard must not take the Bash tool with it.

import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { isInvokedDirectly } from "../../scripts/ci/lib/invoked-directly.mjs";

export const REFUSAL = [
  "Refused: `pkill -f` and `pgrep -f` match full command lines, and this shell's own command line",
  "contains the pattern, so the kill takes out the shell running it.",
  "Kill by PID instead:",
  "  - start the process with `<command> & echo $!` and keep the PID, or",
  "  - find it by exact process name (`pgrep -x node`) or by port (`lsof -ti :3001`),",
  "then `kill <pid>`.",
].join("\n");

const PATTERN_KILLERS = new Set(["pkill", "pgrep"]);
const SHELLS = new Set(["sh", "bash", "zsh", "dash", "ksh"]);
// Words that run the command that follows them.
const WRAPPERS = new Set(["sudo", "doas", "env", "timeout", "nohup", "xargs", "command", "exec", "time", "nice", "setsid", "stdbuf"]);
// Shell words that sit in front of a command without being one: `if pgrep -f x; then`, `{ pkill -f x; }`.
const KEYWORDS = new Set(["if", "then", "elif", "else", "while", "until", "do", "!", "{"]);
// pkill/pgrep short options that take a value, so the rest of the cluster is that value, not more flags.
const VALUE_FLAGS = new Set(["g", "G", "P", "s", "t", "u", "U", "F", "d", "r"]);

/**
 * Split shell text into simple commands, each a list of words, honouring
 * quotes and backslashes. Command substitutions (`$(…)`, backticks) and
 * subshells open a new simple command, so `kill $(pgrep -f x)` yields `pgrep`
 * as a program of its own. This is not a shell parser: it is enough to tell a
 * program from a quoted mention of one.
 */
export function simpleCommands(text) {
  const commands = [];
  let words = [];
  let word = "";
  let inWord = false;
  const endWord = () => {
    if (inWord) words.push(word);
    word = "";
    inWord = false;
  };
  const endCommand = () => {
    endWord();
    if (words.length > 0) commands.push(words);
    words = [];
  };

  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (c === "\\") {
      i += 1;
      if (i < text.length && text[i] !== "\n") {
        word += text[i];
        inWord = true;
      }
    } else if (c === "'") {
      const close = text.indexOf("'", i + 1);
      const end = close === -1 ? text.length : close;
      word += text.slice(i + 1, end);
      inWord = true;
      i = end;
    } else if (c === '"') {
      inWord = true;
      i += 1;
      while (i < text.length && text[i] !== '"') {
        if (text[i] === "\\" && i + 1 < text.length) i += 1;
        word += text[i];
        i += 1;
      }
    } else if (c === "$" && text[i + 1] === "(") {
      endCommand();
      i += 1;
    } else if (";&|()`\n".includes(c)) {
      endCommand();
    } else if (c === " " || c === "\t") {
      endWord();
    } else {
      word += c;
      inWord = true;
    }
  }
  endCommand();
  return commands;
}

/** Whether `args` ask pkill/pgrep to match full command lines. */
function asksForFullMatch(args) {
  for (const arg of args) {
    if (arg === "--") return false;
    if (arg === "--full") return true;
    if (!arg.startsWith("-") || arg.startsWith("--")) continue;
    for (const flag of arg.slice(1)) {
      if (flag === "f") return true;
      if (VALUE_FLAGS.has(flag)) break;
    }
  }
  return false;
}

/** The words of one simple command with shell keywords, env assignments and wrapper words (and their options) removed. */
function withoutWrappers(words) {
  let i = 0;
  const assignment = (w) => /^[A-Za-z_][A-Za-z0-9_]*=/.test(w);
  const skippable = (w) => w.startsWith("-") || w === "{}" || assignment(w) || /^\d+(\.\d+)?[smhd]?$/.test(w);
  while (i < words.length) {
    if (assignment(words[i]) || KEYWORDS.has(words[i])) i += 1;
    else if (WRAPPERS.has(basename(words[i]))) {
      i += 1;
      while (i < words.length && skippable(words[i])) i += 1;
    } else break;
  }
  return words.slice(i);
}

/** True when running `command` would run pkill or pgrep with `-f` / `--full`. */
export function runsPatternKill(command, depth = 0) {
  if (typeof command !== "string" || depth > 4) return false;
  for (const raw of simpleCommands(command)) {
    const [program, ...args] = withoutWrappers(raw);
    if (!program) continue;
    const name = basename(program);
    if (PATTERN_KILLERS.has(name) && asksForFullMatch(args)) return true;
    if (name === "eval" && runsPatternKill(args.join(" "), depth + 1)) return true;
    if (SHELLS.has(name)) {
      const c = args.findIndex((a) => /^-[A-Za-z]*c[A-Za-z]*$/.test(a));
      if (c !== -1 && runsPatternKill(args[c + 1], depth + 1)) return true;
    }
  }
  return false;
}

if (isInvokedDirectly(import.meta.url)) {
  let refuse = false;
  try {
    const input = JSON.parse(readFileSync(0, "utf8"));
    refuse = input?.tool_name === "Bash" && runsPatternKill(input?.tool_input?.command);
  } catch {
    refuse = false;
  }
  if (refuse) {
    console.error(REFUSAL);
    process.exit(2);
  }
  process.exit(0);
}
