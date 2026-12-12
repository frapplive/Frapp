/**
 * Which lane a Stitch pull request is reviewed in (#7758; Paul, 2026-12-11: "by lane, from the paths they touch"). Google's
 * Stitch Loop opens pull requests as `google-labs-stitch[bot]` on `stitch/…` branches, and they skip everything this repo
 * does before a pull request. The lane says what each one needs before it merges:
 *
 * - **Fast**: docs, tests only, and a workflow change that only moves action pins. One review pass, green CI.
 * - **Core**: everything else that is not held, and any path the rules do not name. A full `/diff-review`, an issue filed
 *   for the work, and a staging check when realtime or stored data is involved.
 * - **Hold**: access checks, guards, database rules and migrations, billing, legacy screens (frozen), new-look screens (the
 *   cutover owns them), the landing site (its cutover replaces it) and deploy workflows. Never merged from Stitch: the
 *   suggestion becomes an issue for the team's own agents.
 *
 * Each path takes the first of Hold, Fast and Core whose globs it matches (Core is the rest), so a test beside a guard is
 * held and a test in a package is Fast. The pull request takes the highest lane any of its paths takes. This module owns
 * the globs. Two things import it: the console's lane chip and the Stitch rules check (scripts/ci/stitch-rules.mjs), which
 * fails a Stitch pull request whose stated lane is lower than this module's. Two pages copy the globs, by lane:
 * docs/ci-cd/stitch-review.md and the skill pasted into Stitch (docs/ci-cd/stitch-skill-frapp-pull-request-rules.md);
 * scripts/ci/__tests__/stitch-rules.test.mjs fails until both match, and a changed skill must be pasted into Stitch again.
 */

export const STITCH_LOGIN = "google-labs-stitch[bot]";

export const LANES = ["fast", "core", "hold"] as const;
export type Lane = (typeof LANES)[number];

/** A lane's name as a chip says it. */
export const LANE_WORD: Record<Lane, string> = { fast: "Fast", core: "Core", hold: "Hold" };

/** What a lane needs before a merge, in one line: the chip's title, and the doc's table. */
export const LANE_NEEDS: Record<Lane, string> = {
  fast: "One review pass and green CI.",
  core: "A full /diff-review, an issue for the work, and a staging check when realtime or stored data is involved.",
  hold: "Never merged from Stitch: it becomes an issue for the team's own agents.",
};

/**
 * The paths that are never merged from Stitch, by what they are. A path under docs/ or spec/ is written in backticks: it is
 * a pattern, not a file this code reads, and ci.yml's docs-only skip counts a quoted one as a read (docs-only-skip.test.mjs).
 */
export const HOLD_GLOBS: readonly { group: string; globs: readonly string[] }[] = [
  { group: "database", globs: ["supabase/**", "**/*.sql", `docs/ops/database/migrations/**`, "scripts/pglite/**"] },
  {
    group: "access",
    globs: [
      "apps/api/src/interface/guards/**",
      "apps/api/src/**/*guard*",
      "apps/api/src/**/*access*",
      "apps/api/src/**/*policy*",
      "apps/api/src/**/*rls*",
      "apps/api/src/**/auth/**",
      "apps/api/src/**/*permission*",
      "apps/api/src/**/*role-tier*",
      "apps/api/src/**/*tenant*",
      "apps/api/src/**/*rbac*",
      "apps/api/src/**/*role*",
      "apps/api/src/**/rank-*",
      "apps/api/src/**/*-rank.ts",
      "packages/validation/src/**/rank-*",
      "packages/validation/src/**/*role*",
    ],
  },
  { group: "billing", globs: ["apps/api/src/**/billing/**", "apps/api/src/**/*billing*", "apps/api/src/**/subscription*", "packages/validation/src/**/subscription*", "**/*stripe*"] },
  { group: "legacy screens", globs: ["apps/web/app/**", "apps/web/components/**", "apps/mobile/app/**", "apps/mobile/components/**"] },
  { group: "new-look screens", globs: ["apps/web/frapp/**", "apps/mobile/frapp/**", `spec/ui/**`] },
  { group: "landing", globs: ["apps/landing/**"] },
  {
    group: "deploys",
    globs: [
      ".github/workflows/deploy-*.yml",
      ".github/workflows/_deploy.yml",
      ".github/workflows/console-deploy.yml",
      ".github/workflows/_mobile-*.yml",
      ".github/workflows/mobile-*.yml",
      ".github/workflows/*release*.yml",
      ".github/actions/**",
    ],
  },
];

/** The paths that need only one pass: docs and tests. A workflow change that only moves pins is Fast too (`pinOnly`). */
export const FAST_GLOBS: readonly { group: string; globs: readonly string[] }[] = [
  { group: "docs", globs: [`docs/**`, `spec/**`, "**/*.md"] },
  { group: "tests", globs: ["**/*.spec.ts", "**/*.spec.tsx", "**/*.test.ts", "**/*.test.tsx", "**/*.e2e-spec.ts", "**/__tests__/**", "**/test/**", "**/tests/**"] },
];

/** The workflow files whose change is Fast when every changed line is an action pin. */
const WORKFLOW = /^\.github\/workflows\/[^/]+\.ya?ml$/;

/**
 * A glob as a regular expression: `**` is any number of folders (none included), `*` anything within one name, `?` one
 * character. Every other character is itself. Enough for the globs above; the console carries no glob library.
 */
export function globRegex(glob: string): RegExp {
  let out = "";
  for (let at = 0; at < glob.length; at += 1) {
    const char = glob[at]!;
    if (char === "*" && glob[at + 1] === "*") {
      // "**/" matches no folder or many; a trailing "**" matches the rest.
      if (glob[at + 2] === "/") {
        out += "(?:.*/)?";
        at += 2;
      } else {
        out += ".*";
        at += 1;
      }
    } else if (char === "*") out += "[^/]*";
    else if (char === "?") out += "[^/]";
    else out += char.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${out}$`);
}

const compiled = (groups: readonly { group: string; globs: readonly string[] }[]) => groups.map(({ group, globs }) => ({ group, tests: globs.map(globRegex) }));
const HOLD = compiled(HOLD_GLOBS);
const FAST = compiled(FAST_GLOBS);
const groupOf = (path: string, groups: ReturnType<typeof compiled>) => groups.find((one) => one.tests.some((test) => test.test(path)))?.group ?? null;

/**
 * Whether a workflow file's patch only moves action pins: every added or removed line is a `uses:` line (a trailing
 * `# v4.2.1` comment allowed), and the actions removed are the actions added, each as many times, so only their refs
 * moved. A new step, a dropped one, or one action swapped for another (`someone-else/checkout@main`) is not a pin move.
 * A patch GitHub left out (a file too large to show) is not pin-only.
 */
export function pinOnly(patch: string | null | undefined): boolean {
  if (!patch) return false;
  const moved = new Map<string, number>();
  let changed = 0;
  for (const line of patch.split("\n")) {
    if (line.startsWith("@@") || line.startsWith("+++") || line.startsWith("---") || line.startsWith("\\")) continue;
    if (!line.startsWith("+") && !line.startsWith("-")) continue;
    const found = /^\s*(?:-\s+)?uses:\s*([\w./-]+)@[\w.-]+\s*(?:#.*)?$/.exec(line.slice(1));
    if (!found) return false;
    const action = found[1]!.toLowerCase();
    moved.set(action, (moved.get(action) ?? 0) + (line.startsWith("+") ? 1 : -1));
    changed += 1;
  }
  return changed > 0 && [...moved.values()].every((count) => count === 0);
}

/** One path's lane, and the group of globs that decided it ("unnamed" for a path no rule names, which is Core). */
export function pathLane(path: string, pinOnlyWorkflow = false): { lane: Lane; group: string } {
  const held = groupOf(path, HOLD);
  if (held) return { lane: "hold", group: held };
  const fast = groupOf(path, FAST);
  if (fast) return { lane: "fast", group: fast };
  if (pinOnlyWorkflow && WORKFLOW.test(path)) return { lane: "fast", group: "action pins" };
  if (path.startsWith("packages/")) return { lane: "core", group: "packages" };
  if (path.startsWith("apps/api/")) return { lane: "core", group: "API" };
  if (path.startsWith("apps/console/")) return { lane: "core", group: "console" };
  return { lane: "core", group: "unnamed" };
}

export interface LaneOf {
  lane: Lane;
  /** The paths that put it in its lane: the ones whose own lane is the pull request's. */
  deciding: string[];
  /** The groups of globs those paths matched, in the order first met: "access", "packages". */
  groups: string[];
}

/**
 * The pull request's lane: the highest lane any of its paths takes. `pinOnlyWorkflows` names the workflow files whose
 * patch only moves pins (`pinOnly`). No paths at all (GitHub has not answered) is Core: an unknown never lands in Fast.
 */
export function laneOf(paths: readonly string[], pinOnlyWorkflows: ReadonlySet<string> = new Set()): LaneOf {
  if (!paths.length) return { lane: "core", deciding: [], groups: ["unnamed"] };
  const each = paths.map((path) => ({ path, ...pathLane(path, pinOnlyWorkflows.has(path)) }));
  const lane = LANES[Math.max(...each.map((one) => LANES.indexOf(one.lane)))]!;
  const deciding = each.filter((one) => one.lane === lane);
  return { lane, deciding: deciding.map((one) => one.path), groups: [...new Set(deciding.map((one) => one.group))] };
}

/** Whether a Core pull request touches chat, realtime or stored data: its review loads that skill, and asks for a staging check. */
export const SKILL_FOR: readonly { skill: string; test: RegExp }[] = [
  { skill: "realtime-resilience", test: /^packages\/chat-core\/|\/chat[-/.]|realtime/ },
  { skill: "api-development", test: /^apps\/api\/|^packages\/(?:api-sdk|validation)\// },
  { skill: "ui-development", test: /^apps\/(?:web|mobile|landing)\/|^packages\/(?:theme|hooks)\// },
  { skill: "console", test: /^apps\/console\// },
];

/** The skills a review of these paths loads, in the order above. */
export const skillsFor = (paths: readonly string[]): string[] => SKILL_FOR.filter(({ test }) => paths.some((path) => test.test(path))).map(({ skill }) => skill);
