#!/usr/bin/env node

/**
 * The required-check rosters: data only, with no side effects, network calls or
 * entry point.
 *
 * `scripts/configure-branch-protection.mjs` asks "must these pass before a PR
 * merges?"; `scripts/ci/validate-deploy-sha.mjs` and
 * `scripts/ci/resolve-deploy-sha.mjs` ask "did these pass on the commit being
 * deployed?". Keeping the list here keeps a governance writer off the production
 * deploy path, and one roster read both ways stands in for the deploy-specific
 * roster #1375 considered and rejected (ADR-20 amendment 2026-09-01, #1383).
 *
 * This file is the one home for these names and for what each check validates:
 * keep each description beside its entry and point docs here.
 */

// ── Required status checks ──────────────────────────────────────────────────
// These must match check-run names exactly as reported on PRs.

const RUNNING_CHECKS = [
  // `npm run check:ui-rules`. ESLint and TypeScript are not here, whatever the
  // name says: `clean-checkout-typecheck` runs both, once (#8636);
  // `npm run build -w apps/api` (`nest build`, as the API image runs it);
  // `npm run build -w apps/desktop` and `npm run build:staging -w apps/desktop`
  // (Frapp and Frapp Staging shell builds); landing, `apps/desktop`,
  // `frapp-console` (when `changes.console` matches), plus `@repo/validation`, `@repo/color`,
  // `@repo/formatting`, `@repo/org-archetypes`, `@repo/observability`,
  // `@repo/chapter-theme`, `@repo/theme` and `@repo/api-sdk` unit tests;
  // plus `npm run check:brand-assets`.
  // Architectural boundaries (dependency-cruiser) against the shrink-only
  // baseline in scripts/dependency-cruiser-known-violations.json
  // (docs/ci-cd/quality-gates.md § dependency-cruiser). When `changes.api`
  // matches, whose `api_reads` lists the registry (#7326): openapi.json +
  // api-sdk freshness, and oasdiff compatibility with every shipped mobile build
  // in apps/mobile/store/shipped-builds.json. Squawk over changed migrations is
  // an advisory step in it.
  "lint-and-typecheck",
  // `docker build -f apps/api/Dockerfile .` — the API image compile path.
  // Skipped on a PR whose every file is outside what it reads (`changes.api`, #7326).
  "api-docker-build",
  // API Jest suites: `test`, `test:e2e` and `test:ai-evals`, all three run
  // whenever the job does (`.github/workflows/ci.yml`). Not unit tests alone.
  // Skipped on a PR whose every file is outside what it reads (`changes.api`).
  "api-tests",
  // `check:expo-sdk-line` + mobile iOS production bundle (`expo export`, before
  // any package build) + Vitest unit tests, then the same tests with
  // TZ=Asia/Tokyo (#1058) + `check:mobile-native-version` + `check:mobile-native-declarations` +
  // `expo prebuild`. Skipped on a PR whose every file is outside what it reads
  // (`changes.mobile`).
  "mobile-validate",
  // `node --test` over `scripts/ci/__tests__/` (`npm run test:ci-scripts`),
  // covering the gate and deploy scripts under both `scripts/` and
  // `scripts/ci/`, plus every `*.test.sh` shell suite (#802). On a pull
  // request and in the merge queue its first step is the hold guard
  // (`scripts/ci/pr-hold-guard.mjs`, #7035): red while the pull request or an
  // issue its body names carries `parked`. Then the checks that install nothing:
  // secret scanning (gitleaks; ADR-17), migration filenames and edits
  // (`check:migration-safety`), and, when `changes.pglite` matches (its filter
  // lists the seed, #7326), supabase/seed/chapter_directory.csv: canonical
  // #RRGGBB colors, real archetypes, no duplicate natural keys (#840). The seed
  // blocks because the accent engine turns a malformed hex into a plausible
  // wrong color, not an error.
  // ROLLOUT: list a check in the PR that adds its job; listing writes nothing to
  // GitHub. Apply branch protection only after that PR merges and the job has run
  // green, or every open PR blocks on a context nobody reports. Applying is a
  // human step with an admin PAT, and a live PUT of the whole roster; the
  // read-only `npm run configure:branch-protection:verify` is a laptop step too,
  // and an agent session runs neither (docs/ops/github-branch-protection-runbook.md
  // § Prerequisites, which also covers the `--dry-run` separator trap). The notes below that say "same
  // caveat as ci-scripts-tests" inherit this one.
  "ci-scripts-tests",
  // ESLint + TypeScript over every workspace, the one job that runs them:
  // `npm ci && check-types && lint` with no prebuilt packages, so a regression
  // in turbo.json's `^build` dependency fails here. ROLLOUT: same caveat as
  // ci-scripts-tests.
  "clean-checkout-typecheck",
  // npm audit gate (#618): any high/critical advisory not allowlisted in
  // scripts/npm-audit-allowlist.json fails. Path-gated on PRs and in the merge
  // queue by `changes.deps` (#6571). ROLLOUT: same caveat as ci-scripts-tests.
  "dependency-audit",
  // apps/web + packages/hooks and chat-core, the only suite covering
  // packages/hooks. Path-gated by a job-level `if:`, which reports
  // Success when skipped, so it can still be required (ADR-15 amendment
  // 2026-08-19). ROLLOUT: same caveat as ci-scripts-tests.
  "web-tests",
  // Required only because the path-gated jobs need it: a job skipped for a
  // failed `needs:` parent reports `skipped`, which satisfies a required check,
  // so every parent of a required check must be required too (ADR-15 amendment
  // 2026-08-19). It always runs: its condition is on the filter step, not the job.
  // It also warms the module and package caches for every other job; that part
  // can't fail it.
  "changes",
  // The web app walked signed in on a real stack (a disposable Supabase, the
  // API, a production build): the sidebar's three pages, three channels, the
  // three pages under More and nine Settings pages show their content with
  // no error and inside the app's own 5 s stall line, the page throws
  // nothing, the API answers no 5xx, and a sent message is there for a
  // second, fresh browser. Those screens and no others: the lists are in
  // apps/web/tests/visual/app-walk.spec.ts (#8054). It counts nothing, so it
  // has no baseline; the counts are `request-budget.spec.ts`'s, an advisory step
  // on the same stack.
  // Before the stack, on a web change: the signed-out pages (`/` and sign-in)
  // render without horizontal scroll at 375px (#1152); since the flip (#6460) the
  // app's own pages are held to it signed in, by the walk. On a landing change:
  // the landing fold holds the reskin boards' geometry and reveal behaviour
  // (#2368), measured against a production build because `next dev` never arms
  // the reveals (apps/landing/playwright.config.ts). No baseline and no pixels in
  // either, so nothing to flake on (docs/ci-cd/quality-gates.md).
  // Path-gated on `changes.web`, `changes.api` or `changes.landing`. ROLLOUT: same caveat as
  // ci-scripts-tests.
  "web-app-walk",
  // Builds apps/web and apps/landing on a `npm ci --omit=dev` tree, the shape of
  // Vercel's production install; #1331 and #1372 reached production through
  // that gap (#1371). Path-gated on `changes.web` or `changes.landing` (#8814).
  // ROLLOUT: same caveat as ci-scripts-tests. Applying is a human step
  // with an admin PAT; so is the read-only
  // `npm run configure:branch-protection:verify`.
  "web-production-build",
  // Every migration applied from empty to PGlite, asserting RLS on every
  // `public` table, the chat hot-path policies, an append-only
  // `chapter_audit_log` and `pg_temp` pinned last in `SECURITY DEFINER`
  // functions (`scripts/pglite/`), followed by `check:role-lock-race -- --apply-migrations`
  // against two real Postgres connections (#4862) and `apps/web/lib/realtime/change-topics.spec.ts`
  // (#2593). Required since #2538.
  // Its `changes.pglite` filter must list every file the check reads, or a
  // missed input merges green. ROLLOUT: same caveat as ci-scripts-tests.
  "pglite-migrations",
  // NOT here on purpose: `api-integration-tests` (advisory, path-gated on `changes.api`, until Paul
  // promotes it, #1568), `console-machine` (path-gated on `changes.console`,
  // Ubuntu 24.04 machine script check, #6610), and `main-caches` (cache-warming
  // on queue-tested `main` pushes only).
];

/**
 * Checks that were a job of their own until #8810, and the job that runs their
 * steps now. Each took a machine for less than a minute of work, and GitHub runs
 * 20 of our jobs at once. Branch protection still asks for these names, so
 * ci.yml keeps each as a job that always skips, which reports Success. That is
 * honest only while the job named here is required and runs the steps:
 * moved-checks.test.mjs holds both.
 *
 * How to drop them, and in what order:
 * docs/ops/github-branch-protection-runbook.md § Dropping the nine moved names.
 */
export const MOVED_CHECKS = {
  "packages-build": "lint-and-typecheck",
  "secret-scan": "ci-scripts-tests",
  "migration-safety": "ci-scripts-tests",
  "chapter-directory-seed": "ci-scripts-tests",
  "dependency-cruiser": "lint-and-typecheck",
  "api-contract-check": "lint-and-typecheck",
  "mobile-tests-tokyo": "mobile-validate",
  "web-responsive-floor": "web-app-walk",
  "landing-fold": "web-app-walk",
};

export const CI_CHECKS = [...RUNNING_CHECKS, ...Object.keys(MOVED_CHECKS)];

// Empty on purpose: no docs check is required, and a gate that only demands a
// doc write must not come back (docs/ci-cd/docs-ci.md, #1597). Kept exported
// because it feeds `ALL_REQUIRED_CHECKS`.
export const DOCS_CHECKS = [];

// Checks emitted by .github/workflows/migration-drift-gate.yml. `migration-drift`
// is NOT here on purpose: it judges staging against `main`, which a PR cannot
// change, so requiring it froze the repo in #1373
// (docs/ops/github-branch-protection-runbook.md § Required Status Checks).
export const DRIFT_CHECKS = [
  // No migration this change introduces sorts before a version staging or
  // production has already applied; the Supabase CLI refuses that outright
  // (#1373). It reads only introduced migrations, so a PR can always answer it
  // (docs/ops/database/drift-and-ordering.md). ROLLOUT: same caveat as
  // ci-scripts-tests; a green run on a migration-free change proves only that the job
  // starts, and the evidence both projects are readable is the
  // `migration-snapshot.yml` publish summary (#2518).
  "migration-order",
  // The migrations a PR adds apply to a disposable stack rebuilt at production's
  // applied state, through the same CLI path as `run-migration.mjs`; production
  // is never contacted (#2518). Does real work only when the PR touches
  // `supabase/migrations/**`. ROLLOUT: same caveat as ci-scripts-tests.
  "migration-replay",
];

export const ALL_REQUIRED_CHECKS = [...CI_CHECKS, ...DOCS_CHECKS, ...DRIFT_CHECKS];

// Branch protection's "Require branches to be up to date before merging"
// (`required_status_checks.strict`). Off since 2026-11-11 (Paul): with it on,
// every merge to `main` restarted CI on every other open PR, so PRs merged no
// faster than one CI run each. A PR now merges on the checks of its own test
// merge; a break that only two PRs together cause is caught by the merge queue
// below, which tests each entry on top of the ones ahead of it. (`main`'s push
// run no longer repeats that suite for a commit the queue passed, #5084.)
// `configure-branch-protection.mjs` writes it, and `pr-base-sync.mjs` stops
// updating clean behind PRs and holding the auto-merge slot (#3599)
// while it is off. Turn it back on here, and both follow.
export const REQUIRE_UP_TO_DATE = false;

// The merge queue on `main` (#4795, Paul 2026-11-14): a queued PR merges only
// after the required checks pass on a commit built from `main` plus every PR
// ahead of it in the queue, so two PRs that are each green but break together
// stop at the queue instead of landing on `main`. Its settings live in the
// repository ruleset named `main`, not in classic branch protection, whose REST
// API has no merge queue field; a classic PUT therefore cannot erase it.
// `configure-branch-protection.mjs` reads it back through the rules API and
// `--verify` fails when it is off or differs from this, but it never writes it:
// turning it on is Paul's step in the ruleset UI
// (docs/ops/github-branch-protection-runbook.md § Merge queue).
//
// ROLLOUT: every workflow emitting a required check listens for `merge_group`
// (merge-queue-triggers.test.mjs). Turn the queue on only after the PR adding
// those triggers merges, or every queued PR waits out the timeout below on
// checks nobody reports. Until it is on, `--verify` fails with "merge queue is
// OFF": that red is the pending human step, not drift to file.
//
// Only the settings this repo depends on are declared; the rest (group sizes,
// build concurrency) are tuning, left to whoever turns it on.
export const MERGE_QUEUE = {
  // Paul squash-merges, and `required_linear_history` forbids merge commits.
  merge_method: "SQUASH",
  // A failing entry is dropped and the ones behind it rebuilt without it, so one
  // red PR never merges on the strength of a later entry's green.
  grouping_strategy: "ALLGREEN",
  // Longer than the slowest required job's own timeout: `migration-replay`
  // (migration-drift-gate.yml, 50 minutes). A runner backlog longer than this
  // still drops entries from the queue; they are re-queued by hand.
  check_response_timeout_minutes: 60,
};
