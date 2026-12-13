import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { dependabotIgnoreEntries, dependabotUpdateEntries } from "../../check-expo-sdk-line.mjs";

// Enforces Dependabot coverage for `github-actions` (workflows + composite
// actions) and every repository `Dockerfile`, digest pinning on
// `node:24-alpine`, and the Node 24 major-only hold.
//
// Zero external dependencies: reuses `dependabotUpdateEntries` and
// `dependabotIgnoreEntries` from `scripts/check-expo-sdk-line.mjs` so there is
// one reader of `.github/dependabot.yml` in the repo.

const REPO_ROOT = fileURLToPath(new URL("../../..", import.meta.url));
const DEPENDABOT_PATH = join(REPO_ROOT, ".github", "dependabot.yml");

const DOCKERFILE_NAME_RE = /^(?:Dockerfile(?:\..+)?|.+\.Dockerfile)$/;
const COMPOSITE_ACTION_RE = /^\.github\/actions\/[^/]+\/action\.ya?ml$/;
const EXTERNAL_USES_RE = /^\s*(?:-\s+)?uses:\s*([^\s#]+)/;
const FROM_LINE_RE = /^\s*FROM\s+(?:--platform=\S+\s+)?(\S+)(?:\s+AS\s+\S+)?\s*$/i;
const NODE_24_PINNED_RE = /^node:24-alpine@sha256:([0-9a-f]{64})$/;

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

/** Find every Dockerfile tracked or untracked-unignored in `rootDir`, returning repo-relative POSIX paths. */
export function findDockerfiles(rootDir) {
  return listRepoFiles(rootDir).filter((filePath) => DOCKERFILE_NAME_RE.test(basename(filePath)));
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
 * Validate `github-actions` and `docker` Dependabot config against repo
 * Dockerfiles and composite actions with external `uses:`.
 */
export function validateDependabotConfig(dependabotText, dockerfilePaths, compositeActionDirs = []) {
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

  const dockerEntries = updates.filter((u) => u.ecosystem === "docker");
  if (dockerEntries.length === 0) {
    errors.push("missing `package-ecosystem: docker` entry in .github/dependabot.yml");
  } else {
    const monitoredDirs = new Set(dockerEntries.flatMap((u) => u.directories));
    const repoDirs = new Set(
      dockerfilePaths.map((filePath) => {
        const dir = dirname(filePath);
        return dir === "." ? "/" : `/${dir}`;
      }),
    );

    for (const dir of [...repoDirs].sort()) {
      if (!monitoredDirs.has(dir)) {
        errors.push(`Dockerfile directory "${dir}" is not monitored by Dependabot docker config`);
      }
    }
    for (const dir of [...monitoredDirs].sort()) {
      if (!repoDirs.has(dir)) {
        errors.push(`Dependabot docker directory "${dir}" has no Dockerfile in the repository`);
      }
    }

    for (const dockerEntry of dockerEntries) {
      if (
        dockerEntry.schedule.interval !== "weekly" ||
        dockerEntry.schedule.day !== "monday" ||
        dockerEntry.schedule.time !== "09:00" ||
        dockerEntry.schedule.timezone !== "Etc/UTC"
      ) {
        errors.push("docker entry must use the weekly Monday 09:00 Etc/UTC schedule");
      }
      if (!dockerEntry.labels.includes("area:deps")) {
        errors.push('docker entry must apply label "area:deps"');
      }
      if (dockerEntry.commitMessage.prefix !== "chore" || dockerEntry.commitMessage.include !== "scope") {
        errors.push('docker entry must set commit-message prefix "chore" and include "scope"');
      }
      const hasAllUpdatesGroup = Object.values(dockerEntry.groups).some(
        (group) => group.patterns.includes("*") && group.updateTypes === null,
      );
      if (!hasAllUpdatesGroup) {
        errors.push("docker entry must group all allowed updates (including digests) for `*` without update-types");
      }

      const firstDir = dockerEntry.directories[0];
      let ignoreRules = [];
      if (firstDir) {
        try {
          ignoreRules = dependabotIgnoreEntries(dependabotText, {
            ecosystem: "docker",
            directory: firstDir,
          });
        } catch {
          ignoreRules = [];
        }
      }
      const holdsNodeMajorOnly = ignoreRules.some(
        (rule) =>
          rule.name === "node" &&
          Array.isArray(rule.updateTypes) &&
          rule.updateTypes.length === 1 &&
          rule.updateTypes[0] === "version-update:semver-major",
      );
      if (!holdsNodeMajorOnly) {
        errors.push('docker entry must ignore `node` with `update-types: ["version-update:semver-major"]`');
      }
    }
  }

  return errors;
}

/** Validate that every `FROM` in the given Dockerfiles pins `node:24-alpine@sha256:...` to the same digest. */
export function validateDockerfilePins(dockerfiles) {
  const errors = [];
  const digests = new Map();

  for (const { path, content } of dockerfiles) {
    const lines = content.split(/\r?\n/);
    let sawFrom = false;
    lines.forEach((line, idx) => {
      const match = FROM_LINE_RE.exec(line);
      if (!match) return;
      sawFrom = true;
      const image = match[1];
      const pinMatch = NODE_24_PINNED_RE.exec(image);
      if (!pinMatch) {
        errors.push(`${path}:${idx + 1}: expected FROM node:24-alpine@sha256:<64-hex>, got "${image}"`);
        return;
      }
      const digest = pinMatch[1];
      if (!digests.has(digest)) digests.set(digest, []);
      digests.get(digest).push(`${path}:${idx + 1}`);
    });
    if (!sawFrom) {
      errors.push(`${path}: contains no FROM instruction`);
    }
  }

  if (digests.size > 1) {
    const summary = [...digests.entries()]
      .map(([digest, sites]) => `sha256:${digest.slice(0, 12)}… (${sites.join(", ")})`)
      .join("; ");
    errors.push(`Dockerfiles pin mismatched node:24-alpine digests: ${summary}`);
  }

  return errors;
}

describe("Dependabot configuration for Actions and Docker", () => {
  const dependabotText = readFileSync(DEPENDABOT_PATH, "utf8");
  const dockerfilePaths = findDockerfiles(REPO_ROOT);
  const compositeActionDirs = findExternalCompositeActionDirs(REPO_ROOT);

  it("discovers the repository Dockerfiles and composite actions with external uses", () => {
    assert.ok(dockerfilePaths.includes("apps/api/Dockerfile"));
    assert.ok(dockerfilePaths.includes("scripts/ci/drill/Dockerfile"));
    assert.ok(compositeActionDirs.includes("/.github/actions/infisical-secrets"));
    assert.ok(compositeActionDirs.includes("/.github/actions/supabase-cli"));
    assert.ok(compositeActionDirs.includes("/.github/actions/node-setup"));
  });

  it("configures github-actions and docker coverage with the Node 24 major-only hold", () => {
    assert.deepEqual(validateDependabotConfig(dependabotText, dockerfilePaths, compositeActionDirs), []);
  });

  it("sets conservative open-pull-requests-limit values for github-actions and docker", () => {
    const updates = parseDependabotUpdates(dependabotText);
    const actions = updates.find((u) => u.ecosystem === "github-actions");
    const docker = updates.find((u) => u.ecosystem === "docker");
    assert.ok(actions && actions.openPullRequestsLimit >= 1 && actions.openPullRequestsLimit <= 5);
    assert.ok(docker && docker.openPullRequestsLimit >= 1 && docker.openPullRequestsLimit <= 3);
  });

  it("pins all repository Dockerfiles to the same node:24-alpine sha256 digest", () => {
    const files = dockerfilePaths.map((rel) => ({
      path: rel,
      content: readFileSync(join(REPO_ROOT, rel), "utf8"),
    }));
    assert.deepEqual(validateDockerfilePins(files), []);
  });

  it("fails when composite actions are omitted from github-actions coverage", () => {
    const rootOnly = dependabotText.replace(
      /directories:\r?\n\s*-\s*"\/"\r?\n\s*-\s*"\/\.github\/actions\/\*"/,
      'directory: "/"',
    );
    const errors = validateDependabotConfig(rootOnly, dockerfilePaths, compositeActionDirs);
    assert.ok(
      errors.some((e) => e.includes("/.github/actions/infisical-secrets")),
      `expected uncovered composite action error, got: ${JSON.stringify(errors)}`,
    );
  });

  it("fails when a repository Dockerfile directory is removed from dependabot.yml", () => {
    const withoutDrill = dependabotText.replace(/^\s*-\s*"\/scripts\/ci\/drill"\r?\n/m, "");
    const errors = validateDependabotConfig(withoutDrill, dockerfilePaths, compositeActionDirs);
    assert.ok(
      errors.some((e) => e.includes("/scripts/ci/drill")),
      `expected missing /scripts/ci/drill error, got: ${JSON.stringify(errors)}`,
    );
  });

  it("fails when a new Dockerfile is added without updating dependabot.yml", () => {
    const errors = validateDependabotConfig(
      dependabotText,
      [...dockerfilePaths, "apps/worker/Dockerfile"],
      compositeActionDirs,
    );
    assert.ok(
      errors.some((e) => e.includes("/apps/worker")),
      `expected missing /apps/worker error, got: ${JSON.stringify(errors)}`,
    );
  });

  it("fails when docker-minor-and-patch restricts update-types and risks splitting digest updates", () => {
    const withUpdateTypes = dependabotText.replace(
      /docker-minor-and-patch:\r?\n(\s*)patterns:\r?\n(\s*)-\s*"\*"/,
      'docker-minor-and-patch:\n$1patterns:\n$2- "*"\n$1update-types:\n$2- minor\n$2- patch',
    );
    const errors = validateDependabotConfig(withUpdateTypes, dockerfilePaths, compositeActionDirs);
    assert.ok(
      errors.some((e) => e.includes("without update-types")),
      `expected docker group update-types error, got: ${JSON.stringify(errors)}`,
    );
  });

  it("fails when the node major ignore is dropped from the docker entry", () => {
    const withoutNodeIgnore = dependabotText.replace(
      /\n\s*ignore:\r?\n\s*-\s*dependency-name:\s*"node"\r?\n\s*update-types:\s*\["version-update:semver-major"\]/,
      "",
    );
    const errors = validateDependabotConfig(withoutNodeIgnore, dockerfilePaths, compositeActionDirs);
    assert.ok(
      errors.some((e) => e.includes("ignore `node`")),
      `expected missing node major ignore error, got: ${JSON.stringify(errors)}`,
    );
  });

  it("fails when the node ignore omits update-types and would block digest rebuilds", () => {
    const bareNodeIgnore = dependabotText.replace(
      /(-\s*dependency-name:\s*"node")\r?\n\s*update-types:\s*\["version-update:semver-major"\]/,
      "$1",
    );
    assert.notEqual(bareNodeIgnore, dependabotText);
    const errors = validateDependabotConfig(bareNodeIgnore, dockerfilePaths, compositeActionDirs);
    assert.ok(
      errors.some((e) => e.includes("ignore `node`")),
      `expected bare node ignore error, got: ${JSON.stringify(errors)}`,
    );
  });

  it("fails when github-actions coverage is missing", () => {
    const withoutActions = dependabotText.replace(/package-ecosystem:\s*github-actions/, "package-ecosystem: pip");
    const errors = validateDependabotConfig(withoutActions, dockerfilePaths, compositeActionDirs);
    assert.ok(
      errors.some((e) => e.includes("github-actions")),
      `expected missing github-actions error, got: ${JSON.stringify(errors)}`,
    );
  });

  it("fails when a Dockerfile omits the sha256 digest or pins a different digest", () => {
    const unpinned = validateDockerfilePins([{ path: "apps/api/Dockerfile", content: "FROM node:24-alpine AS deps\n" }]);
    assert.equal(unpinned.length, 1);

    const mismatched = validateDockerfilePins([
      { path: "apps/api/Dockerfile", content: `FROM node:24-alpine@sha256:${"a".repeat(64)} AS deps\n` },
      { path: "scripts/ci/drill/Dockerfile", content: `FROM node:24-alpine@sha256:${"b".repeat(64)}\n` },
    ]);
    assert.ok(mismatched.some((e) => e.includes("mismatched")));
  });
});
