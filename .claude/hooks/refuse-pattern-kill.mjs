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
// command substitutions (quoted or not), `sh -c '…'`, `bash -c '…'` and
// `eval '…'`. A command that only mentions the words is not a pkill, and runs:
// a `grep -rn "pkill -f" docs`, an `echo`, a comment, a commit message or a
// file written through a here-document. `killall` is left alone: it matches
// process names, never command lines.
//
// What it does not catch, on purpose: it is a splitter, not a shell. A pkill
// reached through a variable (`$CMD`), a script file, an unquoted here-document
// that runs a substitution, or `ssh host '…'` gets through. It stops the
// spellings a session actually writes; it is not a sandbox.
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
// Words that run the command that follows them, each with its options that take a separate value.
const WRAPPERS = new Map([
  ["sudo", ["-u", "-g", "-h", "-p", "-C", "-D", "-R", "-T", "-r", "-t", "-U", "--user", "--group"]],
  ["doas", ["-u", "-C"]],
  ["env", ["-u", "-C", "-S", "--unset", "--chdir"]],
  ["timeout", ["-s", "-k", "--signal", "--kill-after"]],
  ["nice", ["-n", "--adjustment"]],
  ["xargs", ["-I", "-n", "-P", "-L", "-d", "-s", "-E", "-a", "--max-args", "--max-procs", "--delimiter", "--replace"]],
  ["stdbuf", ["-i", "-o", "-e"]],
  ["exec", ["-a"]],
  ["time", ["-f", "-o"]],
  ["nohup", []],
  ["command", []],
  ["setsid", []],
]);
// Shell words that sit in front of a command without being one: `if pgrep -f x; then`, `{ pkill -f x; }`.
const KEYWORDS = new Set(["if", "then", "elif", "else", "while", "until", "do", "!", "{"]);
// pkill/pgrep short options that take a value, so the rest of the cluster is that value, not more flags.
const VALUE_FLAGS = new Set(["g", "G", "P", "s", "t", "u", "U", "F", "d", "r"]);

/**
 * Split shell text into simple commands, each a list of words.
 *
 * It is not a shell parser. It knows enough to tell a program from text that
 * only mentions one: quotes and backslashes, `#` comments, here-document
 * bodies (a commit message or a file being written is data, not a command),
 * and command substitution, including inside double quotes, where
 * `"$(pgrep -f x)"` runs as surely as the unquoted form.
 */
export function simpleCommands(text) {
  return parse(String(text), 0, false).commands;
}

/** Parse from `start`; with `untilParen`, stop at the `)` that closes the substitution or subshell. */
function parse(text, start, untilParen) {
  const commands = [];
  const heredocs = [];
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
  const nested = (from) => {
    const inner = parse(text, from, true);
    commands.push(...inner.commands);
    return inner.end;
  };

  let i = start;
  for (; i < text.length; i += 1) {
    const c = text[i];
    if (c === "\\") {
      i += 1;
      if (i < text.length && text[i] !== "\n") {
        word += text[i];
        inWord = true;
      }
    } else if (c === "'") {
      const close = text.indexOf("'", i + 1);
      const stop = close === -1 ? text.length : close;
      word += text.slice(i + 1, stop);
      inWord = true;
      i = stop;
    } else if (c === '"') {
      inWord = true;
      i += 1;
      while (i < text.length && text[i] !== '"') {
        if (text[i] === "\\" && i + 1 < text.length) {
          word += text[i + 1];
          i += 2;
        } else if (text[i] === "$" && text[i + 1] === "(") {
          i = nested(i + 2) + 1;
        } else if (text[i] === "`") {
          const close = text.indexOf("`", i + 1);
          const stop = close === -1 ? text.length : close;
          commands.push(...parse(text.slice(i + 1, stop), 0, false).commands);
          i = stop + 1;
        } else {
          word += text[i];
          i += 1;
        }
      }
    } else if (c === "#" && !inWord) {
      const newline = text.indexOf("\n", i);
      i = (newline === -1 ? text.length : newline) - 1;
    } else if (text.startsWith("<<<", i)) {
      word += "<<<";
      inWord = true;
      i += 2;
    } else if (c === "<" && text[i + 1] === "<") {
      let j = i + 2;
      if (text[j] === "-") j += 1;
      while (text[j] === " " || text[j] === "\t") j += 1;
      let delimiter = "";
      if (text[j] === "'" || text[j] === '"') {
        const close = text.indexOf(text[j], j + 1);
        const stop = close === -1 ? text.length : close;
        delimiter = text.slice(j + 1, stop);
        j = stop + 1;
      } else {
        while (j < text.length && !/[\s;&|()<>]/.test(text[j])) {
          if (text[j] === "\\") j += 1;
          delimiter += text[j] ?? "";
          j += 1;
        }
      }
      if (delimiter) heredocs.push(delimiter);
      endWord();
      i = j - 1;
    } else if (c === "\n") {
      endCommand();
      if (heredocs.length > 0) {
        // Skip the body: everything up to the line that is only the delimiter.
        const delimiter = heredocs.shift();
        let lineStart = i + 1;
        i = text.length;
        while (lineStart <= text.length) {
          const newline = text.indexOf("\n", lineStart);
          const lineEnd = newline === -1 ? text.length : newline;
          if (text.slice(lineStart, lineEnd).replace(/^\t+/, "") === delimiter) {
            i = lineEnd - 1;
            break;
          }
          lineStart = lineEnd + 1;
        }
      }
    } else if (c === "$" && text[i + 1] === "(") {
      endCommand();
      i = nested(i + 2);
    } else if (c === "(") {
      endCommand();
      i = nested(i + 1);
    } else if (c === ")") {
      endCommand();
      if (untilParen) return { commands, end: i };
    } else if (";&|`".includes(c)) {
      endCommand();
    } else if (c === " " || c === "\t") {
      endWord();
    } else {
      word += c;
      inWord = true;
    }
  }
  endCommand();
  return { commands, end: i };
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

/**
 * The words of one simple command from its program on: leading redirections,
 * shell keywords, env assignments and wrapper words (with their options) removed.
 */
function withoutWrappers(words) {
  let i = 0;
  const assignment = (w) => /^[A-Za-z_][A-Za-z0-9_]*=/.test(w);
  while (i < words.length) {
    const w = words[i];
    const wrapperValues = WRAPPERS.get(basename(w));
    if (assignment(w) || KEYWORDS.has(w)) i += 1;
    else if (/^\d*[<>]/.test(w)) i += /^\d*[<>]+$/.test(w) ? 2 : 1;
    else if (wrapperValues) {
      i += 1;
      while (i < words.length) {
        const o = words[i];
        if (wrapperValues.includes(o)) i += 2;
        else if (o.startsWith("-") || o === "{}" || assignment(o) || /^\d+(\.\d+)?[smhd]?$/.test(o)) i += 1;
        else break;
      }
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
