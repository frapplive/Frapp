import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { dependabotUpdateEntries } from "../../check-expo-sdk-line.mjs";
import { ACTION_DIR, actionFiles, externalUses } from "./helpers/workflow-yaml.mjs";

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

/**
 * Validate `github-actions` Dependabot config against repo composite actions
 * with external `uses:`.
 */
export function validateDependabotConfig(dependabotText, compositeActionDirs = []) {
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
      }
    }
  }

  return errors;
}

describe("Dependabot configuration for GitHub Actions", () => {
  const dependabotText = readFileSync(DEPENDABOT_PATH, "utf8");
  const compositeActionDirs = findExternalCompositeActionDirs();

  it("discovers composite actions with external uses", () => {
    assert.ok(compositeActionDirs.includes("/.github/actions/infisical-secrets"));
    assert.ok(compositeActionDirs.includes("/.github/actions/supabase-cli"));
    assert.ok(compositeActionDirs.includes("/.github/actions/node-setup"));
  });

  it("configures github-actions coverage, cooldown, and grouping for workflows and composite actions", () => {
    assert.deepEqual(validateDependabotConfig(dependabotText, compositeActionDirs), []);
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
