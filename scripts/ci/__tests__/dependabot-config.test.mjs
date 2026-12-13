import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { dependabotUpdateEntries } from "../../check-expo-sdk-line.mjs";

// Enforces Dependabot coverage for `github-actions` (workflows + composite
// actions with external `uses:` references).
//
// Zero external dependencies: reuses `dependabotUpdateEntries` from
// `scripts/check-expo-sdk-line.mjs` so there is one reader of
// `.github/dependabot.yml` in the repo.

const REPO_ROOT = fileURLToPath(new URL("../../..", import.meta.url));
const DEPENDABOT_PATH = join(REPO_ROOT, ".github", "dependabot.yml");

const COMPOSITE_ACTION_RE = /^\.github\/actions\/[^/]+\/action\.ya?ml$/;
const EXTERNAL_USES_RE = /^\s*(?:-\s+)?uses:\s*([^\s#]+)/;

const indentOf = (line) => line.length - line.trimStart().length;
const isContent = (line) => line.trim() !== "" && !line.trim().startsWith("#");
const unquote = (value) => value.trim().replace(/^(["'])(.*)\1$/, "$2");
const stripComment = (raw) => raw.trim().replace(/(^|\s+)#.*$/, "").trim();

/**
 * List tracked and untracked-but-not-ignored files on disk via `git ls-files`,
 * so `.gitignore`d directories such as `.claude/worktrees/` and `node_modules/`
 * are never walked.
 */
function listRepoFiles(rootDir) {
  const listed = spawnSync(
    "git",
    ["ls-files", "--cached", "--others", "--exclude-standard", "-z"],
    { cwd: rootDir, encoding: "utf8" },
  );
  assert.equal(listed.status, 0, `git ls-files failed: ${listed.stderr}`);
  return [...new Set(listed.stdout.split("\0").filter(Boolean))]
    .filter((filePath) => existsSync(join(rootDir, filePath)))
    .sort();
}

/**
 * Parse a block list (or inline `[a, b]` list) under `keyLineIndex` inside
 * `lines` (bounded by `endIndex`).
 */
function readList(lines, keyLineIndex, endIndex, inlineValue) {
  const inline = /^\[(.*)\]$/.exec(inlineValue);
  if (inline) {
    return inline[1].split(",").map(unquote).filter(Boolean);
  }
  const keyIndent = indentOf(lines[keyLineIndex]);
  const items = [];
  for (let i = keyLineIndex + 1; i < endIndex; i++) {
    const line = lines[i];
    if (!isContent(line)) continue;
    if (indentOf(line) <= keyIndent) break;
    const item = /^\s*-\s+(.+?)\s*(#.*)?$/.exec(line);
    if (item) items.push(unquote(stripComment(item[1])));
  }
  return items;
}

/**
 * Parse a flat scalar mapping (e.g. `schedule:` or `commit-message:`) under
 * `keyLineIndex`.
 */
function readMap(lines, keyLineIndex, endIndex) {
  const keyIndent = indentOf(lines[keyLineIndex]);
  const result = {};
  for (let i = keyLineIndex + 1; i < endIndex; i++) {
    const line = lines[i];
    if (!isContent(line)) continue;
    if (indentOf(line) <= keyIndent) break;
    const kv = /^\s*([A-Za-z0-9_-]+):\s*(.*?)\s*$/.exec(line);
    if (kv) result[kv[1]] = unquote(stripComment(kv[2]));
  }
  return result;
}

/**
 * Parse `groups:` under `keyLineIndex` into `{ [groupName]: { patterns, updateTypes } }`.
 */
function readGroups(lines, keyLineIndex, endIndex) {
  const groupsIndent = indentOf(lines[keyLineIndex]);
  const groups = {};
  let currentName = null;
  let currentIndent = -1;

  for (let i = keyLineIndex + 1; i < endIndex; i++) {
    const line = lines[i];
    if (!isContent(line)) continue;
    const indent = indentOf(line);
    if (indent <= groupsIndent) break;

    if (currentName === null || indent <= currentIndent) {
      const groupHeader = /^\s*([A-Za-z0-9_.-]+):\s*(#.*)?$/.exec(line);
      if (groupHeader) {
        currentName = groupHeader[1];
        currentIndent = indent;
        groups[currentName] = { patterns: [], updateTypes: null };
      }
      continue;
    }

    const kv = /^\s*([A-Za-z0-9_-]+):\s*(.*?)\s*$/.exec(line);
    if (!kv) continue;
    const key = kv[1];
    const value = stripComment(kv[2]);
    if (key === "patterns") {
      groups[currentName].patterns = readList(lines, i, endIndex, value);
    } else if (key === "update-types") {
      groups[currentName].updateTypes = readList(lines, i, endIndex, value);
    }
  }
  return groups;
}

/**
 * Parse top-level `updates:` entries in `.github/dependabot.yml` on top of
 * `dependabotUpdateEntries` from `scripts/check-expo-sdk-line.mjs`.
 */
export function parseDependabotUpdates(text) {
  return dependabotUpdateEntries(text).map((entry) => {
    const { lines, start, end, indent: entryIndent, ecosystem, directories } = entry;
    const parsed = {
      ecosystem,
      directories,
      schedule: {},
      openPullRequestsLimit: null,
      labels: [],
      commitMessage: {},
      groups: {},
    };

    let propIndent = null;
    for (let i = start + 1; i < end; i++) {
      const line = lines[i];
      if (!isContent(line)) continue;
      const indent = indentOf(line);
      if (indent <= entryIndent) break;
      if (propIndent === null) propIndent = indent;
      if (indent !== propIndent) continue;

      const kv = /^\s*([A-Za-z0-9_-]+):\s*(.*?)\s*$/.exec(line);
      if (!kv) continue;
      const key = kv[1];
      const value = stripComment(kv[2]);

      if (key === "schedule") {
        parsed.schedule = readMap(lines, i, end);
      } else if (key === "open-pull-requests-limit") {
        parsed.openPullRequestsLimit = Number(unquote(value));
      } else if (key === "labels") {
        parsed.labels = readList(lines, i, end, value);
      } else if (key === "commit-message") {
        parsed.commitMessage = readMap(lines, i, end);
      } else if (key === "groups") {
        parsed.groups = readGroups(lines, i, end);
      }
    }

    return parsed;
  });
}

/** Match a Dependabot directory pattern (e.g. `"/.github/actions/*"`) against a normalized directory path. */
function directoryPatternMatches(pattern, dir) {
  if (pattern === dir) return true;
  if (!pattern.includes("*")) return false;
  const regex = new RegExp(
    `^${pattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, "[^/]+")}$`,
  );
  return regex.test(dir);
}

/**
 * Find every `.github/actions/<name>` directory whose `action.yml`/`action.yaml`
 * references at least one external action (`uses: owner/repo@...`), returning
 * Dependabot-style leading-slash directory paths.
 */
export function findExternalCompositeActionDirs(rootDir) {
  const dirs = [];
  for (const filePath of listRepoFiles(rootDir)) {
    if (!COMPOSITE_ACTION_RE.test(filePath)) continue;
    const content = readFileSync(join(rootDir, filePath), "utf8");
    const hasExternalUses = content.split(/\r?\n/).some((line) => {
      if (!isContent(line)) return false;
      const match = EXTERNAL_USES_RE.exec(line);
      if (!match) return false;
      const ref = unquote(match[1]);
      return !ref.startsWith("./") && !ref.startsWith("docker://");
    });
    if (hasExternalUses) {
      dirs.push(`/${dirname(filePath)}`);
    }
  }
  return dirs.sort();
}

/**
 * Validate `github-actions` Dependabot config against repo composite actions
 * with external `uses:`.
 */
export function validateDependabotConfig(dependabotText, compositeActionDirs = []) {
  const errors = [];
  const updates = parseDependabotUpdates(dependabotText);

  const actionsEntries = updates.filter((u) => u.ecosystem === "github-actions");
  if (actionsEntries.length === 0) {
    errors.push("missing `package-ecosystem: github-actions` entry in .github/dependabot.yml");
  } else {
    const monitoredActionPatterns = actionsEntries.flatMap((u) => u.directories);
    if (!monitoredActionPatterns.includes("/")) {
      errors.push('github-actions entry must monitor directory "/"');
    }
    for (const actionDir of compositeActionDirs) {
      if (!monitoredActionPatterns.some((pattern) => directoryPatternMatches(pattern, actionDir))) {
        errors.push(`composite action directory "${actionDir}" is not monitored by Dependabot github-actions config`);
      }
    }

    for (const actionsEntry of actionsEntries) {
      if (
        actionsEntry.schedule.interval !== "weekly" ||
        actionsEntry.schedule.day !== "monday" ||
        actionsEntry.schedule.time !== "09:00" ||
        actionsEntry.schedule.timezone !== "Etc/UTC"
      ) {
        errors.push("github-actions entry must use the weekly Monday 09:00 Etc/UTC schedule");
      }
      if (!actionsEntry.labels.includes("area:deps")) {
        errors.push('github-actions entry must apply label "area:deps"');
      }
      if (actionsEntry.commitMessage.prefix !== "chore" || actionsEntry.commitMessage.include !== "scope") {
        errors.push('github-actions entry must set commit-message prefix "chore" and include "scope"');
      }
      const group = actionsEntry.groups["github-actions-minor-and-patch"];
      if (!group) {
        errors.push("github-actions entry must define group `github-actions-minor-and-patch`");
      } else {
        const types = [...(group.updateTypes ?? [])].sort();
        if (types.join(",") !== "minor,patch") {
          errors.push(`github-actions-minor-and-patch must group only minor and patch (got: ${types.join(",")})`);
        }
      }
    }
  }

  return errors;
}

describe("Dependabot configuration for GitHub Actions", () => {
  const dependabotText = readFileSync(DEPENDABOT_PATH, "utf8");
  const compositeActionDirs = findExternalCompositeActionDirs(REPO_ROOT);

  it("discovers composite actions with external uses", () => {
    assert.ok(compositeActionDirs.includes("/.github/actions/infisical-secrets"));
    assert.ok(compositeActionDirs.includes("/.github/actions/supabase-cli"));
    assert.ok(compositeActionDirs.includes("/.github/actions/node-setup"));
  });

  it("configures github-actions coverage for workflows and composite actions", () => {
    assert.deepEqual(validateDependabotConfig(dependabotText, compositeActionDirs), []);
  });

  it("sets a conservative open-pull-requests-limit for github-actions", () => {
    const updates = parseDependabotUpdates(dependabotText);
    const actions = updates.find((u) => u.ecosystem === "github-actions");
    assert.ok(actions && actions.openPullRequestsLimit >= 1 && actions.openPullRequestsLimit <= 5);
  });

  it("fails when composite actions are omitted from github-actions coverage", () => {
    const rootOnly = dependabotText.replace(
      /directories:\r?\n\s*-\s*"\/"\r?\n\s*-\s*"\/\.github\/actions\/\*"/,
      'directory: "/"',
    );
    const errors = validateDependabotConfig(rootOnly, compositeActionDirs);
    assert.ok(
      errors.some((e) => e.includes("/.github/actions/infisical-secrets")),
      `expected uncovered composite action error, got: ${JSON.stringify(errors)}`,
    );
  });

  it("fails when github-actions coverage is missing", () => {
    const withoutActions = dependabotText.replace(/package-ecosystem:\s*github-actions/, "package-ecosystem: pip");
    const errors = validateDependabotConfig(withoutActions, compositeActionDirs);
    assert.ok(
      errors.some((e) => e.includes("github-actions")),
      `expected missing github-actions error, got: ${JSON.stringify(errors)}`,
    );
  });
});
