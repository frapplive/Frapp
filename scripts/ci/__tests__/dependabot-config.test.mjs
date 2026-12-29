import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { dependabotIgnoreEntries, dependabotUpdateEntries } from "../../check-expo-sdk-line.mjs";
import { listTrackedDockerfiles } from "./helpers/dockerfiles.mjs";
import { ACTION_DIR, actionFiles, externalUses, WORKFLOW_DIR, workflowFiles } from "./helpers/workflow-yaml.mjs";

// Enforces Dependabot coverage and grouping for `github-actions` (workflows +
// composite actions with external `uses:` references).
//
// Zero external dependencies: reuses `dependabotUpdateEntries` from
// `scripts/check-expo-sdk-line.mjs` and `actionFiles`/`externalUses` from
// `scripts/ci/__tests__/helpers/workflow-yaml.mjs` so there is one reader of
// `.github/dependabot.yml` and one external-`uses:` composite-action scanner in
// the repo.

const REPO_ROOT = fileURLToPath(new URL("../../..", import.meta.url));
const DEPENDABOT_PATH = join(REPO_ROOT, ".github", "dependabot.yml");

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
export function findExternalCompositeActionDirs(actionsDir = ACTION_DIR) {
  const dirs = new Set();
  for (const { name, text } of actionFiles(actionsDir)) {
    if (externalUses(text).length > 0) {
      dirs.add(`/.github/actions/${name}`);
    }
  }
  return [...dirs].sort();
}

/** Every `owner/repo` whose actions the repo uses by more than one path (`actions/cache`, `actions/cache/restore`). */
export function findMultiPathActionRepos(
  texts = [
    ...workflowFiles().map((name) => readFileSync(join(WORKFLOW_DIR, name), "utf8")),
    ...actionFiles().map((a) => a.text),
  ],
) {
  const pathsByRepo = new Map();
  for (const { ref } of texts.flatMap((text) => externalUses(text))) {
    const path = ref.split("@")[0];
    const repo = path.split("/").slice(0, 2).join("/");
    pathsByRepo.set(repo, (pathsByRepo.get(repo) ?? new Set()).add(path));
  }
  return [...pathsByRepo].filter(([, paths]) => paths.size > 1).map(([repo]) => repo).sort();
}

/**
 * Validate `github-actions` Dependabot config against repo composite actions
 * with external `uses:`, and against the action repos used by several paths.
 */
export function validateDependabotConfig(dependabotText, compositeActionDirs = [], multiPathRepos = []) {
  const errors = [];
  const updates = dependabotUpdateEntries(dependabotText);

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
      const cooldownDays = Number(actionsEntry.cooldown["default-days"]);
      if (!Number.isInteger(cooldownDays) || cooldownDays < 1) {
        errors.push("github-actions entry must set a positive integer cooldown.default-days");
      }
      if (!actionsEntry.labels.includes("area:deps")) {
        errors.push('github-actions entry must apply label "area:deps"');
      }
      if (actionsEntry.commitMessage.prefix !== "chore" || actionsEntry.commitMessage.include !== "scope") {
        errors.push('github-actions entry must set commit-message prefix "chore" and include "scope"');
      }

      const minorPatchGroup = actionsEntry.groups["github-actions-minor-and-patch"];
      if (!minorPatchGroup) {
        errors.push("github-actions entry must define group `github-actions-minor-and-patch`");
      } else {
        if (!minorPatchGroup.patterns.includes("*")) {
          errors.push('github-actions-minor-and-patch must include pattern "*"');
        }
        if (!minorPatchGroup.excludePatterns.includes("Infisical/secrets-action")) {
          errors.push('github-actions-minor-and-patch must exclude "Infisical/secrets-action"');
        }
        const types = [...(minorPatchGroup.updateTypes ?? [])].sort();
        if (types.join(",") !== "minor,patch") {
          errors.push(`github-actions-minor-and-patch must group only minor and patch (got: ${types.join(",")})`);
        }
      }

      const majorGroup = actionsEntry.groups["github-actions-major"];
      if (!majorGroup) {
        errors.push("github-actions entry must define group `github-actions-major`");
      } else {
        if (majorGroup.groupBy !== "dependency-name") {
          errors.push(`github-actions-major must set group-by: dependency-name (got: ${majorGroup.groupBy})`);
        }
        if (!majorGroup.patterns.includes("*")) {
          errors.push('github-actions-major must include pattern "*"');
        }
        const types = [...(majorGroup.updateTypes ?? [])].sort();
        if (types.join(",") !== "major") {
          errors.push(`github-actions-major must group only major (got: ${types.join(",")})`);
        }
        // Dependabot counts each SHA-pinned path into one action repo as its own
        // dependency, so the by-name group would send that repo's major as one
        // PR per path, each failing action-runtime-floor.test.mjs's
        // one-commit-per-action check.
        for (const repo of multiPathRepos) {
          const pattern = `${repo}*`;
          const together = Object.values(actionsEntry.groups).some(
            (g) => !g.groupBy && g.patterns.includes(pattern) && g.updateTypes?.join(",") === "major",
          );
          if (!together || !majorGroup.excludePatterns.includes(pattern)) {
            errors.push(
              `${repo} is used by more than one path: give it a major group of its own with pattern "${pattern}", ` +
                "and exclude that pattern from github-actions-major",
            );
          }
        }
      }
    }
  }

  return errors;
}

/** Convert repo-relative Dockerfile paths into sorted Dependabot leading-slash directory paths. */
export function dockerfileDirectories(dockerfiles = listTrackedDockerfiles()) {
  const dirs = new Set(
    dockerfiles.map((relPath) => {
      const dir = dirname(relPath);
      return dir === "." ? "/" : `/${dir.replace(/\\/g, "/")}`;
    }),
  );
  return [...dirs].sort();
}

/**
 * Validate the `docker` Dependabot config against the exact set of directories
 * containing git-tracked Dockerfiles.
 */
export function validateDockerDependabotConfig(dependabotText, expectedDirs = []) {
  const errors = [];
  const updates = dependabotUpdateEntries(dependabotText);
  const dockerEntries = updates.filter((u) => u.ecosystem === "docker");

  if (dockerEntries.length === 0) {
    errors.push("missing `package-ecosystem: docker` entry in .github/dependabot.yml");
    return errors;
  }
  if (dockerEntries.length > 1) {
    errors.push(`expected a single docker entry in .github/dependabot.yml (found ${dockerEntries.length})`);
  }

  const dockerEntry = dockerEntries[0];
  const actualDirs = [...new Set(dockerEntry.directories)].sort();
  const wantedDirs = [...new Set(expectedDirs)].sort();
  if (actualDirs.join(",") !== wantedDirs.join(",")) {
    errors.push(
      `docker entry directories [${actualDirs.join(", ")}] must match tracked Dockerfile directories [${wantedDirs.join(", ")}]`,
    );
  }

  if (
    dockerEntry.schedule.interval !== "weekly" ||
    dockerEntry.schedule.day !== "monday" ||
    dockerEntry.schedule.time !== "09:00" ||
    dockerEntry.schedule.timezone !== "Etc/UTC"
  ) {
    errors.push("docker entry must use the weekly Monday 09:00 Etc/UTC schedule");
  }

  const cooldownDays = Number(dockerEntry.cooldown["default-days"]);
  if (!Number.isInteger(cooldownDays) || cooldownDays < 1) {
    errors.push("docker entry must set a positive integer cooldown.default-days");
  }

  if (
    !Number.isInteger(dockerEntry.openPullRequestsLimit) ||
    dockerEntry.openPullRequestsLimit < 1 ||
    dockerEntry.openPullRequestsLimit > 5
  ) {
    errors.push("docker entry must set open-pull-requests-limit between 1 and 5");
  }

  if (!dockerEntry.labels.includes("area:deps")) {
    errors.push('docker entry must apply label "area:deps"');
  }

  if (dockerEntry.commitMessage.prefix !== "chore" || dockerEntry.commitMessage.include !== "scope") {
    errors.push('docker entry must set commit-message prefix "chore" and include "scope"');
  }

  const groupEntries = Object.entries(dockerEntry.groups);
  if (groupEntries.length === 0) {
    errors.push("docker entry must define a group for node updates");
  } else {
    const [groupName, group] = groupEntries[0];
    if (group.groupBy !== "dependency-name") {
      errors.push(`docker group "${groupName}" must set group-by: dependency-name (got: ${group.groupBy})`);
    }
    if (!group.patterns.includes("node")) {
      errors.push(`docker group "${groupName}" must include pattern "node"`);
    }
    if (group.updateTypes !== null) {
      errors.push(
        `docker group "${groupName}" must not set update-types (got: ${JSON.stringify(group.updateTypes)})`,
      );
    }
  }

  if (dockerEntry.directories.length > 0) {
    let ignores;
    try {
      ignores = dependabotIgnoreEntries(dependabotText, {
        ecosystem: "docker",
        directory: dockerEntry.directories[0],
      });
    } catch (err) {
      errors.push(`docker entry ignore list error: ${err.message}`);
      ignores = [];
    }
    const nodeIgnores = ignores.filter((entry) => entry.name === "node");
    if (nodeIgnores.length !== 1) {
      errors.push(`docker entry must ignore "node" majors once (found ${nodeIgnores.length})`);
    } else {
      const types = nodeIgnores[0].updateTypes;
      if (!Array.isArray(types) || types.length !== 1 || types[0] !== "version-update:semver-major") {
        errors.push(
          `docker "node" ignore must carry only ["version-update:semver-major"] (got: ${JSON.stringify(types)})`,
        );
      }
    }
  }

  return errors;
}

describe("Dependabot configuration for GitHub Actions", () => {
  const dependabotText = readFileSync(DEPENDABOT_PATH, "utf8");
  const compositeActionDirs = findExternalCompositeActionDirs();
  const multiPathRepos = findMultiPathActionRepos();

  it("discovers composite actions with external uses", () => {
    assert.ok(compositeActionDirs.includes("/.github/actions/infisical-secrets"));
    assert.ok(compositeActionDirs.includes("/.github/actions/supabase-cli"));
    assert.ok(compositeActionDirs.includes("/.github/actions/node-setup"));
  });

  it("configures github-actions coverage, cooldown, and grouping for workflows and composite actions", () => {
    assert.deepEqual(validateDependabotConfig(dependabotText, compositeActionDirs, multiPathRepos), []);
  });

  it("finds the action repos used by more than one path", () => {
    assert.ok(multiPathRepos.includes("actions/cache"));
    const sha = "a".repeat(40);
    assert.deepEqual(findMultiPathActionRepos([`- uses: o/a@${sha}\n- uses: o/b@${sha}`, `- uses: o/a/sub@${sha}`]), ["o/a"]);
  });

  it("fails when a multi-path action's majors would split into one PR per path", () => {
    const failing = (text) =>
      validateDependabotConfig(text, compositeActionDirs, multiPathRepos).filter((e) => e.includes("actions/cache"));
    const claimedTwice = dependabotText.replace(/\r?\n\s*exclude-patterns:\r?\n\s*-\s*"actions\/cache\*"/, "");
    const noGroup = dependabotText.replace(/(patterns:\r?\n\s*-\s*)"actions\/cache\*"/, '$1"actions/cache"');
    for (const text of [claimedTwice, noGroup]) {
      assert.notEqual(text, dependabotText);
      assert.equal(failing(text).length, 1);
    }
  });

  it("sets a conservative open-pull-requests-limit for github-actions", () => {
    const updates = dependabotUpdateEntries(dependabotText);
    const actions = updates.find((u) => u.ecosystem === "github-actions");
    assert.ok(actions && actions.openPullRequestsLimit >= 1 && actions.openPullRequestsLimit <= 5);
  });

  it("fails when composite actions are omitted from github-actions coverage", () => {
    const rootOnly = dependabotText.replace(
      /directories:(?:\s*\[[^\]]*\]|(?:\r?\n\s*-\s*[^\r\n]+)+)/,
      'directory: "/"',
    );
    assert.notEqual(rootOnly, dependabotText, "expected directories: block or inline list to be replaced");
    const errors = validateDependabotConfig(rootOnly, compositeActionDirs);
    assert.ok(
      errors.some((e) => e.includes("/.github/actions/infisical-secrets")),
      `expected uncovered composite action error, got: ${JSON.stringify(errors)}`,
    );
  });

  it("fails when github-actions coverage is missing", () => {
    const withoutActions = dependabotText.replace(/package-ecosystem:\s*github-actions/, "package-ecosystem: pip");
    assert.notEqual(withoutActions, dependabotText);
    const errors = validateDependabotConfig(withoutActions, compositeActionDirs);
    assert.ok(
      errors.some((e) => e.includes("github-actions")),
      `expected missing github-actions error, got: ${JSON.stringify(errors)}`,
    );
  });

  it("fails when Infisical/secrets-action is not excluded from the weekly minor/patch group", () => {
    const withoutExclude = dependabotText.replace(/\r?\n\s*-\s*"Infisical\/secrets-action"/, "");
    assert.notEqual(withoutExclude, dependabotText);
    const errors = validateDependabotConfig(withoutExclude, compositeActionDirs);
    assert.ok(
      errors.some((e) => e.includes("Infisical/secrets-action")),
      `expected Infisical/secrets-action exclusion error, got: ${JSON.stringify(errors)}`,
    );
  });

  it("fails when github-actions-minor-and-patch narrows its wildcard pattern", () => {
    const narrowed = dependabotText.replace(
      /(github-actions-minor-and-patch:\r?\n\s*patterns:\r?\n\s*-\s*)"\*"/,
      '$1"actions/*"',
    );
    assert.notEqual(narrowed, dependabotText);
    const errors = validateDependabotConfig(narrowed, compositeActionDirs);
    assert.ok(
      errors.some((e) => e.includes('github-actions-minor-and-patch must include pattern "*"')),
      `expected wildcard pattern error, got: ${JSON.stringify(errors)}`,
    );
  });

  it("fails when github-actions-major drops group-by: dependency-name", () => {
    const withoutGroupBy = dependabotText.replace(/\r?\n\s*group-by:\s*dependency-name/, "");
    assert.notEqual(withoutGroupBy, dependabotText);
    const errors = validateDependabotConfig(withoutGroupBy, compositeActionDirs);
    assert.ok(
      errors.some((e) => e.includes("group-by: dependency-name")),
      `expected group-by error, got: ${JSON.stringify(errors)}`,
    );
  });

  it("fails when github-actions drops cooldown.default-days", () => {
    const withoutCooldown = dependabotText.replace(/\r?\n\s*cooldown:\r?\n\s*default-days:\s*\d+/, "");
    assert.notEqual(withoutCooldown, dependabotText);
    const errors = validateDependabotConfig(withoutCooldown, compositeActionDirs);
    assert.ok(
      errors.some((e) => e.includes("cooldown.default-days")),
      `expected cooldown.default-days error, got: ${JSON.stringify(errors)}`,
    );
  });
});

describe("Dependabot configuration for Docker", () => {
  const dependabotText = readFileSync(DEPENDABOT_PATH, "utf8");
  const expectedDirs = dockerfileDirectories();

  it("discovers every tracked Dockerfile directory via git ls-files", () => {
    assert.deepEqual(expectedDirs, ["/apps/api", "/services/office-converter"]);
  });

  it("configures docker coverage, cooldown, grouping, and major-only ignore", () => {
    assert.deepEqual(validateDockerDependabotConfig(dependabotText, expectedDirs), []);
  });

  it("fails when the docker entry is missing", () => {
    const withoutDocker = dependabotText.replace(/package-ecosystem:\s*docker/, "package-ecosystem: gomod");
    assert.notEqual(withoutDocker, dependabotText);
    const errors = validateDockerDependabotConfig(withoutDocker, expectedDirs);
    assert.ok(
      errors.some((e) => e.includes("package-ecosystem: docker")),
      `expected missing docker error, got: ${JSON.stringify(errors)}`,
    );
  });

  it("fails when a tracked Dockerfile directory is omitted from docker coverage", () => {
    const errors = validateDockerDependabotConfig(dependabotText, [
      ...expectedDirs,
      "/apps/worker",
    ]);
    assert.ok(
      errors.some((e) => e.includes("/apps/worker")),
      `expected uncovered Dockerfile directory error, got: ${JSON.stringify(errors)}`,
    );
  });

  it("fails when the docker group drops group-by: dependency-name", () => {
    const dockerStart = dependabotText.indexOf("package-ecosystem: docker");
    assert.notEqual(dockerStart, -1);
    const mutated =
      dependabotText.slice(0, dockerStart) +
      dependabotText.slice(dockerStart).replace(/\r?\n\s*group-by:\s*dependency-name/, "");
    assert.notEqual(mutated, dependabotText);
    const errors = validateDockerDependabotConfig(mutated, expectedDirs);
    assert.ok(
      errors.some((e) => e.includes("group-by: dependency-name")),
      `expected docker group-by error, got: ${JSON.stringify(errors)}`,
    );
  });

  it("fails when the docker group adds update-types", () => {
    const dockerStart = dependabotText.indexOf("package-ecosystem: docker");
    assert.notEqual(dockerStart, -1);
    const mutated =
      dependabotText.slice(0, dockerStart) +
      dependabotText
        .slice(dockerStart)
        .replace(
          /(patterns:\r?\n\s*-\s*"node")/,
          '$1\n        update-types:\n          - minor\n          - patch',
        );
    assert.notEqual(mutated, dependabotText);
    const errors = validateDockerDependabotConfig(mutated, expectedDirs);
    assert.ok(
      errors.some((e) => e.includes("must not set update-types")),
      `expected docker group update-types error, got: ${JSON.stringify(errors)}`,
    );
  });

  it("fails when the docker node ignore drops update-types (freezes digest refreshes)", () => {
    const dockerStart = dependabotText.indexOf("package-ecosystem: docker");
    assert.notEqual(dockerStart, -1);
    const mutated =
      dependabotText.slice(0, dockerStart) +
      dependabotText
        .slice(dockerStart)
        .replace(/\r?\n\s*update-types:\r?\n\s*-\s*"version-update:semver-major"/, "");
    assert.notEqual(mutated, dependabotText);
    const errors = validateDockerDependabotConfig(mutated, expectedDirs);
    assert.ok(
      errors.some((e) => e.includes("version-update:semver-major")),
      `expected bare node ignore error, got: ${JSON.stringify(errors)}`,
    );
  });

  it("fails when the docker node ignore widens beyond version-update:semver-major", () => {
    const dockerStart = dependabotText.indexOf("package-ecosystem: docker");
    assert.notEqual(dockerStart, -1);
    const mutated =
      dependabotText.slice(0, dockerStart) +
      dependabotText
        .slice(dockerStart)
        .replace(
          /("version-update:semver-major")/,
          '$1\n          - "version-update:semver-minor"',
        );
    assert.notEqual(mutated, dependabotText);
    const errors = validateDockerDependabotConfig(mutated, expectedDirs);
    assert.ok(
      errors.some((e) => e.includes("version-update:semver-major")),
      `expected widened node ignore error, got: ${JSON.stringify(errors)}`,
    );
  });
});
