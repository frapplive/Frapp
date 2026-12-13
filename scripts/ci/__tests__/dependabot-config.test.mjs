import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

// Enforces Dependabot coverage for `github-actions` and every repository
// `Dockerfile`, digest pinning on `node:24-alpine`, and the Node 24 major hold.
//
// Zero external dependencies: reads `.github/dependabot.yml` with a strict
// block-style indentation reader (same reason as `workflow-yaml.mjs` and
// `check-expo-sdk-line.mjs` — `yaml` is not a declared root dependency).

const REPO_ROOT = fileURLToPath(new URL("../../..", import.meta.url));
const DEPENDABOT_PATH = join(REPO_ROOT, ".github", "dependabot.yml");

const SKIP_DIRS = new Set([".git", "node_modules", ".next", "dist", ".turbo", ".cache"]);
const DOCKERFILE_NAME_RE = /^(?:Dockerfile(?:\..+)?|.+\.Dockerfile)$/;
const FROM_LINE_RE = /^\s*FROM\s+(?:--platform=\S+\s+)?(\S+)(?:\s+AS\s+\S+)?\s*$/i;
const NODE_24_PINNED_RE = /^node:24-alpine@sha256:([0-9a-f]{64})$/;

const indentOf = (line) => line.length - line.trimStart().length;
const isContent = (line) => line.trim() !== "" && !line.trim().startsWith("#");
const unquote = (value) => value.trim().replace(/^(["'])(.*)\1$/, "$2");
const stripComment = (raw) => raw.trim().replace(/(^|\s+)#.*$/, "").trim();

function normalizeDir(dir) {
  const cleaned = unquote(dir).replace(/\/+$/, "");
  return cleaned === "" ? "/" : cleaned.startsWith("/") ? cleaned : `/${cleaned}`;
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
 * Parse `ignore:` under `keyLineIndex` into `[{ dependencyName, updateTypes }]`.
 */
function readIgnore(lines, keyLineIndex, endIndex) {
  const listIndent = indentOf(lines[keyLineIndex]);
  const ignored = [];
  let current = null;
  let inUpdateTypes = false;

  for (let i = keyLineIndex + 1; i < endIndex; i++) {
    const line = lines[i];
    if (!isContent(line)) continue;
    const indent = indentOf(line);
    if (indent <= listIndent) break;

    const depMatch = /^\s*-\s+dependency-name:\s*(.+?)\s*(#.*)?$/.exec(line);
    if (depMatch) {
      current = { dependencyName: unquote(stripComment(depMatch[1])), updateTypes: null, indent };
      ignored.push(current);
      inUpdateTypes = false;
      continue;
    }
    if (!current || indent <= current.indent) {
      current = null;
      inUpdateTypes = false;
      continue;
    }
    const utMatch = /^\s*update-types:\s*(.*?)\s*(#.*)?$/.exec(line);
    if (utMatch) {
      const val = stripComment(utMatch[1]);
      const inline = /^\[(.*)\]$/.exec(val);
      if (inline) {
        current.updateTypes = inline[1].split(",").map(unquote).filter(Boolean);
        inUpdateTypes = false;
      } else {
        current.updateTypes = [];
        inUpdateTypes = true;
      }
      continue;
    }
    const item = /^\s*-\s+(.+?)\s*(#.*)?$/.exec(line);
    if (inUpdateTypes && item) current.updateTypes.push(unquote(stripComment(item[1])));
    else inUpdateTypes = false;
  }

  return ignored.map(({ dependencyName, updateTypes }) => ({ dependencyName, updateTypes }));
}

/**
 * Parse top-level `updates:` entries in `.github/dependabot.yml`.
 */
export function parseDependabotUpdates(text) {
  const lines = text.split(/\r?\n/);
  const starts = [];
  lines.forEach((line, i) => {
    if (/^\s*-\s+package-ecosystem:/.test(line)) {
      starts.push({ start: i, indent: indentOf(line) });
    }
  });

  return starts.map((entry, idx) => {
    const end = idx + 1 < starts.length ? starts[idx + 1].start : lines.length;
    const ecosystemMatch = /package-ecosystem:\s*(.+?)\s*(#.*)?$/.exec(lines[entry.start]);
    const ecosystem = unquote(stripComment(ecosystemMatch?.[1] ?? ""));

    // Direct property keys of this update entry sit at `entry.indent + 2` (or deeper than `-`).
    const parsed = {
      ecosystem,
      directories: [],
      schedule: {},
      openPullRequestsLimit: null,
      labels: [],
      commitMessage: {},
      groups: {},
      ignore: [],
    };

    let propIndent = null;
    for (let i = entry.start + 1; i < end; i++) {
      const line = lines[i];
      if (!isContent(line)) continue;
      const indent = indentOf(line);
      if (indent <= entry.indent) break;
      if (propIndent === null) propIndent = indent;
      if (indent !== propIndent) continue;

      const kv = /^\s*([A-Za-z0-9_-]+):\s*(.*?)\s*$/.exec(line);
      if (!kv) continue;
      const key = kv[1];
      const value = stripComment(kv[2]);

      if (key === "directory") {
        parsed.directories = [normalizeDir(value)];
      } else if (key === "directories") {
        parsed.directories = readList(lines, i, end, value).map(normalizeDir);
      } else if (key === "schedule") {
        parsed.schedule = readMap(lines, i, end);
      } else if (key === "open-pull-requests-limit") {
        parsed.openPullRequestsLimit = Number(unquote(value));
      } else if (key === "labels") {
        parsed.labels = readList(lines, i, end, value);
      } else if (key === "commit-message") {
        parsed.commitMessage = readMap(lines, i, end);
      } else if (key === "groups") {
        parsed.groups = readGroups(lines, i, end);
      } else if (key === "ignore") {
        parsed.ignore = readIgnore(lines, i, end);
      }
    }

    return parsed;
  });
}

/** Find every Dockerfile in `rootDir`, returning repo-relative POSIX paths. */
export function findDockerfiles(rootDir) {
  const found = [];
  function walk(dir) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) walk(join(dir, entry.name));
      } else if (entry.isFile() && DOCKERFILE_NAME_RE.test(entry.name)) {
        found.push(relative(rootDir, join(dir, entry.name)).replace(/\\/g, "/"));
      }
    }
  }
  walk(rootDir);
  return found.sort();
}

/** Validate `github-actions` and `docker` Dependabot config against repo Dockerfiles. */
export function validateDependabotConfig(dependabotText, dockerfilePaths) {
  const errors = [];
  const updates = parseDependabotUpdates(dependabotText);

  const actionsEntry = updates.find((u) => u.ecosystem === "github-actions");
  if (!actionsEntry) {
    errors.push("missing `package-ecosystem: github-actions` entry in .github/dependabot.yml");
  } else {
    if (!actionsEntry.directories.includes("/")) {
      errors.push('github-actions entry must monitor directory "/"');
    }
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
      const hasMinorPatchGroup = Object.values(dockerEntry.groups).some((group) => {
        const types = [...(group.updateTypes ?? [])].sort();
        return group.patterns.includes("*") && types.join(",") === "minor,patch";
      });
      if (!hasMinorPatchGroup) {
        errors.push("docker entry must group minor and patch updates for `*`");
      }
      const holdsNodeMajor = dockerEntry.ignore.some(
        (rule) =>
          rule.dependencyName === "node" &&
          (rule.updateTypes === null || rule.updateTypes.includes("version-update:semver-major")),
      );
      if (!holdsNodeMajor) {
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

  it("discovers the repository Dockerfiles", () => {
    assert.ok(dockerfilePaths.includes("apps/api/Dockerfile"));
    assert.ok(dockerfilePaths.includes("scripts/ci/drill/Dockerfile"));
  });

  it("configures github-actions and docker coverage with the Node 24 major hold", () => {
    assert.deepEqual(validateDependabotConfig(dependabotText, dockerfilePaths), []);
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

  it("fails when a repository Dockerfile directory is removed from dependabot.yml", () => {
    const withoutDrill = dependabotText.replace(/^\s*-\s*"\/scripts\/ci\/drill"\r?\n/m, "");
    const errors = validateDependabotConfig(withoutDrill, dockerfilePaths);
    assert.ok(
      errors.some((e) => e.includes("/scripts/ci/drill")),
      `expected missing /scripts/ci/drill error, got: ${JSON.stringify(errors)}`,
    );
  });

  it("fails when a new Dockerfile is added without updating dependabot.yml", () => {
    const errors = validateDependabotConfig(dependabotText, [...dockerfilePaths, "apps/worker/Dockerfile"]);
    assert.ok(
      errors.some((e) => e.includes("/apps/worker")),
      `expected missing /apps/worker error, got: ${JSON.stringify(errors)}`,
    );
  });

  it("fails when the node major ignore is dropped from the docker entry", () => {
    const withoutNodeIgnore = dependabotText.replace(
      /\n\s*ignore:\r?\n\s*-\s*dependency-name:\s*"node"\r?\n\s*update-types:\s*\["version-update:semver-major"\]/,
      "",
    );
    const errors = validateDependabotConfig(withoutNodeIgnore, dockerfilePaths);
    assert.ok(
      errors.some((e) => e.includes("ignore `node`")),
      `expected missing node major ignore error, got: ${JSON.stringify(errors)}`,
    );
  });

  it("fails when github-actions coverage is missing", () => {
    const withoutActions = dependabotText.replace(/package-ecosystem:\s*github-actions/, "package-ecosystem: pip");
    const errors = validateDependabotConfig(withoutActions, dockerfilePaths);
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
