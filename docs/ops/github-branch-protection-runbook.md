# GitHub Branch Protection Runbook

## Purpose

Configure merge-blocking branch protections for `main`, the repository's only long-lived
branch. This ensures:

- All required CI checks pass before merge
- No force pushes, no direct commits, no bypasses (even for admins)

> **`production` was retired in #1340.** This runbook used to configure two branches with
> asymmetric policy. Production is now deployed from a named commit on `main` by
> `.github/workflows/deploy-production.yml`, and the two things `production`'s protection
> bought have moved:
>
> - the `branch-policy` required check (PR into `production` must come from `main`) is now
>   `git merge-base --is-ancestor` inside `scripts/ci/validate-deploy-sha.mjs`, which also
>   asserts CI was green on the exact commit being deployed;
> - the 1 required approving review is now the `promote` **GitHub Environment**'s
>   Required reviewers, which pause a deploy a person starts.
>
> `configure-branch-protection.mjs` no longer writes a `production` payload, but it does
> **not delete** one that already exists. Removing the orphaned rule is a manual step in
> Settings → Branches. Read 2026-09-02: `GET /repos/pdcarlson/Frapp/branches/production` and
> `.../branches/production/protection` both return **404** — the branch itself is gone, so this
> endpoint can no longer answer whether a pattern rule survives it; check Settings → Branches.

## Prerequisites

1. Your own GitHub token with repository administration permissions (a person's token on a laptop;
   cloud sessions carry none since 2026-11-15):
   - **Fine-grained token:** Repository administration: Read & write
   - **Classic token:** `repo` scope
2. Provide it by exporting it or by putting it in an env file at the repo root. Do not rely on the
   GitHub Actions runtime token unless it has equivalent administration scope.

```bash
export GITHUB_PAT=<token>
```

Or, to avoid re-exporting every shell — both files are gitignored:

```bash
echo 'GITHUB_PAT=<token>' >> .env
```

> **Which env var the script reads.** `scripts/configure-branch-protection.mjs` resolves the token from,
> in order: `GITHUB_PAT` → `GITHUB_TOKEN` → `GH_PAT` → `GH_TOKEN` (or `--token-env <NAME>` to name a
> custom var). The repo slug comes from `--repo owner/repo`, `GITHUB_REPOSITORY`, or the `origin`
> remote.
>
> **The value may come from `.env.local` or `.env` at the repo root**, not just from an exported
> variable — the script loads them through `scripts/lib/env-file.mjs`. Precedence is the one
> `apps/api/src/app.module.ts` already uses for the API: an **exported variable beats both files**,
> and `.env.local` beats `.env`. So a stale `.env` left in a checkout can never shadow a token you
> exported deliberately.
>
> The same files also supply `GITHUB_REPOSITORY`, since they are loaded before the slug is
> resolved — `--repo` still overrides both.

> **`:verify` is a laptop step (2026-11-16).** A cloud session carries no GitHub token that can read
> branch protection, so a session doesn't run `:verify`. Where one did (2026-11-16) it couldn't read live protection and failed rather than
> reporting a match. From a session, judge
> protection by behaviour or ask Paul
> ([`agent-infra.md` § GitHub access policy](../ci-cd/agent-infra.md#github-access-policy), which
> also says why each route fails).

> **Applying branch protection is still a human step with an admin token — by policy, not because it
> is unreachable.** The GitHub MCP server is the sanctioned write path for issues, PRs and comments
> and exposes no branch-protection tool, and REST is a laptop read, never a write fallback. That is why promoting a check to required is filed as a `[human]` issue rather than
> picked up by `/next`. What an agent owns is the preparation: confirm every intended context has
> reported green on the target branch, and confirm the job names match the array strings exactly —
> the preconditions that make an apply safe, both checkable through the MCP server.
>
> **An agent session runs no command in this file, `:verify` included.** On a laptop, never the
> bare command by accident — with no flags it is a live `PUT` of the whole payload. Never `--dry-run` without the `--` separator —
> npm swallows it and the script applies. Both traps are spelled out at the commands themselves in
> Step 1 and Step 2; read them before running anything from this file.

## Step 1: Dry Run (Review Before Applying)

```bash
npm run configure:branch-protection -- --dry-run
```

This prints the exact configuration that will be applied without making any changes. Review the output carefully.

> **The `--` separator is load-bearing: without it, this command APPLIES.**
> `npm run configure:branch-protection --dry-run` — no `--` — passes **zero** arguments through.
> npm consumes `--dry-run` as its own option, so the script sees an empty `argv`: `hasFlag` is false
> for both `--dry-run` and `--verify`, `assertKnownArgs` has nothing to reject, the script prints
> `Mode: LIVE` and PUTs the entire protection payload. Reproduced on npm 10.9.7. The two spellings
> differ by two characters and one is a governance write.
>
> **An agent session runs none of this** (see **Prerequisites**). Applying stays a human step with
> your own admin token.

A dry run also **reads live protection back and prints the difference**, so the output answers
"what would this actually change?" rather than only "what would this write?". That read-back is a
**shipped capability of the script**, not something [#1383](https://github.com/pdcarlson/Frapp/issues/1383)
delivered: that stage-5 issue asked for the read-back, is still open, and its body still describes
the script as PUT-only — so cite the capability rather than the issue. A run that changes nothing
says so explicitly:

```
  No changes — live protection already matches this roster.
```

### Checking without applying (`--verify`)

```bash
npm run configure:branch-protection:verify
```

Reads and diffs but never writes, and **exits non-zero** when live protection differs from the
roster. This is the mode that turns "the rollout step was run" into evidence: it produces an exit
code and a printed delta rather than a checkmark.

> **Run it on a laptop, with a token that can read branch protection.** A session can't read live
> protection ([`agent-infra.md` § GitHub access policy](../ci-cd/agent-infra.md#github-access-policy)).
> The dated `GET` observations in this file were taken from sessions that still carried
> `GITHUB_PAT` (removed 2026-11-15).
>
> `--verify` **fails** rather than passes when the read is refused, so an unreadable answer is
> never mistaken for a matching one, and a refusal is never a licence to reach for the writing
> command instead.
>
> **Verified 2026-09-02 from a cloud sandbox: exit 0.** Live `main` matched the roster on all 21
> contexts — `migration-order` and `web-production-build` required, the demoted `migration-drift`
> absent — with `strict`, `enforce_admins` and `required_linear_history` all `true` and
> `required_pull_request_reviews` `null`. The one divergence was `allow_fork_syncing`: the roster
> said `true`, live was `false`.
>
>
> **The 21 above is the 2026-09-02 read and is left as that record.** The roster has shrunk twice
> since: [#1637](https://github.com/pdcarlson/Frapp/issues/1637) (`bab7200`) dropped
> `docs-spec-sync`, and the docs-gate retirement dropped `doc-paths`. Do not hunt for a context the
> record names but `:verify` does not print, and do not re-add one to make the count match a number
> written here — the roster is `ALL_REQUIRED_CHECKS` in
> [`required-checks.mjs`](../../scripts/ci/lib/required-checks.mjs), and
> `npm run configure:branch-protection:verify` prints what is live.
>
> **The `allow_fork_syncing` divergence is closed as of 2026-09-04** ([#1580](https://github.com/pdcarlson/Frapp/issues/1580)).
> The roster now declares `allow_fork_syncing: false`, matching live, so a hand comparison of the
> two — which is what a branch-protection audit is — finds no difference on any flag and no longer
> has to re-derive the lock-dependence reasoning to conclude it did not matter. It was closed by
> changing the *declared* value, not by applying: GitHub honours fork-syncing only on a locked
> branch and this payload pairs it with `lock_branch: false`, so applying would have written a
> value GitHub ignores and would have needed a human with an admin PAT. `LOCK_DEPENDENT_FLAGS` in
> [`scripts/configure-branch-protection.mjs`](../../scripts/configure-branch-protection.mjs)
> stays in place — it is still the right guard if `lock_branch` is ever turned on. Live `main` was
> re-read on 2026-09-04 (`allow_fork_syncing: false`, `lock_branch: false`) to confirm the value
> the roster now matches. Like every count in this runbook, that is a dated observation, not
> current state; re-run the command rather than citing this paragraph.

## Step 2: Apply

> **Everything in this step is a LIVE write, and it is a human step with an admin PAT** — by
> policy, not because it is unreachable (see **Prerequisites**). With no flags the script prints
> `Mode: LIVE` and PUTs the **whole** protection payload, overwriting anything set by hand outside
> the arrays. **An agent session must not run these commands**, and must not treat `--dry-run` as
> the safe substitute: without the `--` separator npm swallows the flag and this same live apply is
> what runs (Step 1). An agent session runs no command in this runbook
> (see **Prerequisites**).

```bash
npm run configure:branch-protection
```

Or with explicit repo:

```bash
npm run configure:branch-protection -- --repo frapplive/Frapp
```

## What Gets Configured

### `main`

| Setting                     | Value           |
| --------------------------- | --------------- |
| Required status checks      | See table below |
| Require branches up to date | No (`REQUIRE_UP_TO_DATE`, off since 2026-11-11) |
| Enforce admins              | Yes             |
| Linear history              | Yes             |
| Force pushes                | Blocked         |
| Deletions                   | Blocked         |
| Conversation resolution     | Disabled        |
| Required approving reviews  | Disabled        |
| Merge queue                 | Required, squash; set in the `main` ruleset, not here ([§ Merge queue](#merge-queue)) |

Why neither review setting is enabled: [`CONTRIBUTING.md` § PR review requirement policy](../../CONTRIBUTING.md#pr-review-requirement-policy).

### Required Status Checks

**Sources of truth — do not copy step lists here:**

- **Required check names (intended governance roster):** [`scripts/ci/lib/required-checks.mjs`](../../scripts/ci/lib/required-checks.mjs) (`CI_CHECKS`, `DOCS_CHECKS`, `DRIFT_CHECKS`, `ALL_REQUIRED_CHECKS`).
- **Job steps and commands:** [`.github/workflows/ci.yml`](../../.github/workflows/ci.yml) is the executable source of truth for what each CI job runs.

**CI job pointer index (from [`.github/workflows/ci.yml`](../../.github/workflows/ci.yml)):**

| Job ID | Governance posture |
| --- | --- |
| `changes` | Required — computes path filters for the path-gated jobs and steps below, and saves the install and the built packages for every other job (that part can't fail it, because a failed `changes` skips every other check) |
| `lint-and-typecheck` | Required (the install and the shared packages' build, the API and desktop builds, the UI rules, the packages' unit tests, the architectural boundaries, and on `changes.api` the API contract; the Squawk migration lint is an advisory step in it; lint and types moved to the row below in [#8636](https://github.com/frapplive/Frapp/issues/8636)) |
| `clean-checkout-typecheck` | Required (`npm run check-types` and `npm run lint` over every workspace) |
| `web-production-build` | Required (path-gated on web or landing changes, [#8814](https://github.com/frapplive/Frapp/issues/8814)) |
| `api-tests` | Required (path-gated) |
| `web-tests` | Required (path-gated) |
| `api-docker-build` | Required (path-gated) |
| `mobile-validate` | Required (path-gated; the unit tests run in UTC, then in Tokyo) |
| `ci-scripts-tests` | Required (includes the PR/queue `parked` hold guard, the secret scan, migration safety, and on `changes.pglite` the chapter directory seed) |
| `dependency-audit` | Required (path-gated on `changes.deps`, #6571) |
| `pglite-migrations` | Required (path-gated; added by [#2538](https://github.com/pdcarlson/Frapp/issues/2538)) |
| `web-app-walk` | Required (path-gated on web, API or landing changes; the web app walked on a real stack, no baseline, [#8054](https://github.com/frapplive/Frapp/issues/8054); before it, the signed-out 375px floor on web changes and the landing fold on landing changes; the API's live database tests are a step of it on API changes; the request budgets are an advisory step in it) |
| `packages-build`, `secret-scan`, `migration-safety`, `chapter-directory-seed`, `dependency-cruiser`, `api-contract-check`, `mobile-tests-tokyo`, `web-responsive-floor`, `landing-fold` | Required names that always skip. Each check moved into a job above in [#8810](https://github.com/frapplive/Frapp/issues/8810), and the name stays until a roster without it is applied: [below](#dropping-the-nine-moved-names) |
| `console-machine` | Not required (path-gated on `changes.console`, Ubuntu 24.04 machine script check) |
| `main-caches` | Not required (cache-warming on queue-tested `main` pushes only) |

**A path-gated job can still be required.** `pglite-migrations` and the chapter directory seed step of `ci-scripts-tests` (#7326) run only when the `pglite` filter matches (listed in `ci.yml`'s `changes` job: `supabase/migrations/**`, every other file the check reads, and `.github/actions/**`, since it calls a local action). `dependency-audit` runs on a pull request and in the merge queue only when `needs.changes.outputs.deps == 'true'` (#6571: lockfiles, `**/package.json`, the audit script/allowlist, `ci.yml`, and `.github/actions/**`). `api-tests`, `api-docker-build`, the contract steps of `lint-and-typecheck` (#7326), `mobile-validate`, `web-tests`, `web-production-build` (on the web or landing filter) and `web-app-walk` (on the web, API or landing filter, with each of its suites on its own) are gated the other way round: they skip a PR only when every file it changes is in an area they never read (the `apps` step, and the few files they do read from those areas in `mobile_reads` / `api_reads` / `web_reads` / `landing_reads`, pinned by `app-filter-coverage.test.mjs`; web and landing moved there in #5195), and that is compatible with being required: GitHub reports a job skipped by a **job-level** conditional as *Success*, and `success` / `skipped` / `neutral` all satisfy a required check. The blocking case is a whole **workflow** skipped by path or branch filtering, whose checks never report at all — `ci.yml` has no workflow-level `paths:` filter, so it cannot happen here. The same filters gate a merge queue entry, diffed from the entry ahead (#5195), and a push to `main` the queue didn't test runs all of them. A docs-only PR or merge queue entry skips nearly every CI job the same job-level way (#5141; which jobs still run, and why: [`quality-gates.md`](../ci-cd/quality-gates.md)). See [Troubleshooting required status checks](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/collaborating-on-repositories-with-code-quality-features/troubleshooting-required-status-checks).

**Not required on branches (informational / non-gating in `ci.yml`):** `console-machine` (path-gated on `changes.console`, verifying `scripts/gcp/console-machine.sh` on Ubuntu 24.04) and `main-caches` (cache-warming on queue-tested `main` pushes) are non-required jobs in [`.github/workflows/ci.yml`](../../.github/workflows/ci.yml). Both are intentionally omitted from [`scripts/ci/lib/required-checks.mjs`](../../scripts/ci/lib/required-checks.mjs).

> **`web-visual-regression` is gone — don't re-add it to any roster.** It ran Playwright **snapshots** and was advisory, because baselines pinned to CI's Chromium build drift with it. Until #1152 the 375px floor gate ran inside it and inherited that posture by sharing a directory, so a breached floor was a red mark a PR could merge past; #1152 split the floor into its own **required** `web-responsive-floor` job (a step of `web-app-walk` since #8810), and the snapshot job has since been deleted outright along with its spec and baselines ([`quality-gates.md`](../ci-cd/quality-gates.md)). If a stale live branch-protection config still lists it, a `npm run configure:branch-protection` run clears it — the script's arrays are the intent. **That run is a live `PUT` and a human step with an admin PAT; an agent session runs none of these commands** (see **Prerequisites**).

> **Script vs live drift — check before you assume.** The arrays in the script are the *intended* state; the live config is whatever the last manual run applied, and the two drift apart silently because only a human re-run closes the gap. It has happened before: `main` sat at 12 contexts against 17 intended until a run on **2026-08-21** closed the gap. Verified **2026-08-27**: `main` carried all **19** intended contexts with nothing extra — script and live agreed, `web-responsive-floor` and `migration-drift` included. #1374 then added `web-production-build`, and the migration-correctness pass swapped `migration-drift` out for `migration-order`. This paragraph used to say no run had happened since, so live still lacked both new checks; a read on **2026-09-01** found the opposite — every roster context present, `migration-drift` absent — so an apply evidently happened in between. **Do not trust either dated observation as current state.** That is the whole point of this section: the count here is a snapshot, the arrays are the intent, and only a re-run makes intent live. Read it rather than infer it — `npm run configure:branch-protection:verify` exits non-zero on any difference (a later read, **2026-09-02**, exited 0; see the `--verify` section above), or use the `gh api` call below, both from a laptop or Actions; a session asks Paul.
>
> **"Not applied yet" does NOT mean "not enforced anywhere".** `scripts/ci/validate-deploy-sha.mjs` imports `ALL_REQUIRED_CHECKS` from [`scripts/ci/lib/required-checks.mjs`](../../scripts/ci/lib/required-checks.mjs) rather than reading GitHub's live config (until #1383 it imported the same roster from `configure-branch-protection.mjs`, which put a module that writes governance on the deploy path), so a check is **blocking on the production deploy path from the moment it is added to the array** — before any `configure:branch-protection` run, and whether or not branch protection has ever heard of it. The asymmetry is deliberate (a `workflow_dispatch` has no PR and therefore no required checks, so the deploy gate has to ask the checks API against some list) but it is easy to be surprised by: a PR can merge with `migration-order` red and then be undeployable. Read the array as the deploy gate's live config and branch protection's *intended* one. Any count written here is a dated observation, not a source of truth — the arrays are the intent, and only a re-run makes it live. Read live state from the API:
>
> ```sh
> gh api repos/frapplive/Frapp/branches/main/protection/required_status_checks --jq '.contexts'
> ```
>
> Running `npm run configure:branch-protection` applies **everything** in the arrays, not just the entry you added, and PUTs the whole payload — anything set by hand outside the arrays is overwritten. Read the `-- --dry-run` output in full before applying — **the `--` separator is load-bearing**; without it npm swallows the flag and the script applies. An agent session runs none of these (see Prerequisites).

**Docs and links checks — none of these are required:**

| Check name   | Workflow                      | What it validates                                                     |
| ------------ | ----------------------------- | --------------------------------------------------------------------- |
| `env-slugs`  | `.github/workflows/docs.yml`  | An Infisical environment slug is one that exists, wherever [`check-env-slugs.mjs`](../../scripts/check-env-slugs.mjs) looks and in the syntaxes it matches. Not a documentation gate — [`docs-ci.md`](../ci-cd/docs-ci.md) |
| `link-check` | `.github/workflows/links.yml` | lychee, offline: markdown links and heading anchors resolve across the paths that workflow passes it. External URLs are never fetched |

> **Do not promote either of these, and do not re-add a deleted one.** `DOCS_CHECKS` in
> [`required-checks.mjs`](../../scripts/ci/lib/required-checks.mjs) is **empty**, deliberately.
> This table used to list four gates — `doc-paths` (the only one that was ever required),
> `doc-tables`, `docs-structure` and `doc-refs` — and all four scripts have been deleted, so those
> check runs can never report again. A required context that never reports parks every PR on
> "Expected — Waiting for status to be reported" forever; if a stale live config still carries
> `doc-paths`, clear it via **Stale required check reference** under **Troubleshooting** below.
> What replaced the gates is the standard in
> [`DOCUMENTATION_CONVENTIONS.md`](../internal/DOCUMENTATION_CONVENTIONS.md) plus the docs references angle in
> [`diff-review`](../../.claude/skills/diff-review/angles.md) (references a diff breaks; not placement); the reasoning, and what is now
> checked by nothing, are in [`docs-ci.md`](../ci-cd/docs-ci.md).

**Migration checks (from `.github/workflows/migration-drift-gate.yml`):**

| Check name         | What it validates                                                     |
| ------------------ | --------------------------------------------------------------------- |
| `migration-order`  | No migration this change **introduces** sorts before a version staging or production has already applied (`check-migration-order.mjs`). The Supabase CLI refuses that outright — measured against 2.77.0 and again against 2.117.0 (#723): exit 1, nothing applied, "Found local migration files to be inserted before the last migration on remote database". That is #1373, which halted staging's migration deploy |
| `migration-drift`  | Staging holds every migration on `main` (`check-migration-drift-gate.mjs`). **Reports only — deliberately NOT required**, see the note below. Still runs on every PR and every push to `main` |
| `migration-replay` | Pending migrations apply cleanly to a disposable Supabase stack rebuilt at **production's** currently-applied state (`check-migration-replay.mjs`). Rehearses the incremental apply that `deploy-production.yml` is about to perform for real. The check holds no credential: production's applied state comes from the snapshot [`migration-snapshot.yml`](../../.github/workflows/migration-snapshot.yml) publishes from `main` (#2518), and production itself is never touched. The deploy workflow runs the same gate again at deploy time, against production's state as of that moment |

> **`migration-drift` was demoted from the required set — don't put it back without reading this.** It compares `origin/main` against staging, so it asserts something about two things the PR in front of it neither contains nor can change. As a required check that makes it a repo-wide merge-freeze switch rather than a gate, and #1373 used it as one: one back-dated migration filename halted staging's apply and every open PR in the repository became unmergeable until a human intervened. Its own escape hatch — dropping the context by hand for the duration — is an admin edit to branch protection made under outage pressure, which is the worst moment to be making one. Detection is not lost: the scheduled [`check-migration-drift.yml`](../../.github/workflows/check-migration-drift.yml) checks staging and production daily ([what each is judged against](../ci-cd/agent-infra.md#schema-drift-detection-scriptscicheck-migration-driftmjs)) and files a self-closing P1 issue, and the PR job still reports. `migration-order` replaced it as the gate, asking the same failure class scoped to what the change introduces — which a PR can answer, and which a PR that *fixes* an ordering fault turns green.

**`migration-drift` (reporting only).** It compares `origin/main` against staging's applied migration history, **not** the PR head, and tolerates a migration for 30 minutes from the moment it landed on `main` — the window the **Deploy staging** run needs to apply it. It is the check that would have caught two migrations merging to `main` and never reaching staging, and it still detects exactly that; it simply no longer blocks the merge. A red `migration-drift` on your PR means staging is out of sync for everyone and the schema your tests ran against is not the schema on staging. Worth fixing, no longer worth freezing the repository over.

**`migration-order` (required).** It reads only the migrations the change *introduces* (head minus base), so a PR touching no migrations makes zero network calls and cannot be blocked by unrelated state or by the Supabase Management API being unreachable — the two properties that make it requirable where `migration-drift` was not. It has two rules: nothing introduced may sort before a migration already on the base branch (no database consulted, so it holds on forks and during an outage), and nothing introduced may sort before the newest version staging or production has already applied. A PR that *fixes* an ordering fault turns its own check green, because the renamed file is the introduced one.

It holds no credential (#2518). On migration-bearing changes it reads the applied state [`migration-snapshot.yml`](../../.github/workflows/migration-snapshot.yml) publishes from `main`, so what blocks *those* merges is a publisher that is failing or has not caught up with the latest deploy. The check first waits for a lagging publish (it sits "in progress" meanwhile, for the budget set in [`download-migration-snapshot`'s header](../../.github/actions/download-migration-snapshot/action.yml)), then fails and names the publisher. The first move is to re-run **Migration snapshot** on `main` and read its log. Only if it cannot publish (a sustained Supabase outage), and such a merge genuinely cannot wait, drop the `migration-order` context deliberately for the duration. The blast radius of doing so is one class of PR, not the whole repository.

### Vercel policy (not a required check)

Vercel deployments are intentionally limited to the `main` branch via
`git.deploymentEnabled` in each app `vercel.json`. This keeps PR traffic from consuming
Vercel build quota while CI remains the merge gate. Production Vercel deployments are not
branch-driven at all — `deploy-production.yml` creates them through the API for a named
commit.

> **Dated note, 2026-09-02: the Vercel Git integration was retired (a deliberate owner decision),
> so the paragraph above describes a model that no longer holds.** Both projects report
> `link: null`; with no integration left, `git.deploymentEnabled` limits nothing and the `gitSource`
> API path above was replaced by CI-driven `vercel build` + `vercel deploy --prebuilt` in #1578
> (2026-09-04) — but **keep the `git` block and the
> `ignoreCommand` pin in both `vercel.json` files**, they are the versioned form of settings that
> are otherwise dashboard-only and would fall back to unversioned dashboard state if Git is
> re-linked. The canonical record of the unlink, its per-project dates and every live breakage is
> **ADR-21** in [`spec/architecture/adr/adr-21.md`](../../spec/architecture/adr/adr-21.md); the guardrail
> repair is [#1579](https://github.com/pdcarlson/Frapp/issues/1579) and the CI-driven replacement
> [#1578](https://github.com/pdcarlson/Frapp/issues/1578). None of this changes the
> branch-protection policy stated here: Vercel deploys are not required checks either way.

### Deploy verification is no longer a branch-protection question

`verify-deployments.yml` was retired on 2026-09-25 ([#2505](https://github.com/pdcarlson/Frapp/issues/2505)):
each deploy workflow now verifies the deploy it created, and none of them is a pull-request check. Before
that it polled Render after a push to `main` and emitted `verify-render-api`. It used
to emit `verify-vercel-web` and `verify-vercel-landing` too; both were **removed on 2026-09-02** by
[#1579](https://github.com/pdcarlson/Frapp/issues/1579), because ADR-21's Git unlink means no push
produces a Vercel deployment for them to verify. They had failed on every push, and separately
rather than together: `verify-vercel-landing` from run #428 (2026-09-01T20:28Z) onward,
`verify-vercel-web` only from run #437 (2026-09-02T03:04Z), having still gone green on runs
#428–#436 in between. The cause and the per-project boundaries are in **ADR-21**
([`spec/architecture/README.md`](../../spec/architecture/README.md)); Vercel verification
returns with [#1578](https://github.com/pdcarlson/Frapp/issues/1578). This runbook used to
carry a recipe for promoting those three to required checks **on `production`**, once the
workflow had stabilised.

That recipe is gone, and not because it was abandoned: the thing it wanted is now
structural. Production deploy verification happens *inside* `deploy-production.yml`,
synchronously, polling the deployment IDs it was handed — so a failed production deploy
fails the release rather than reporting after the fact on a branch. A required check on a
branch could never have done that.

Do **not** mark these required on `main` — staging deploys are allowed to fail without
blocking `main` churn.

### AI review policy

There is **no AI-review required check.** Code review is a **repository-managed Git pre-push gate**
([`.githooks/pre-push`](../../.githooks/pre-push), installed by the root `prepare` script; requires
exact-pushed-commit evidence from `/diff-review` before it publishes unreviewed work) — the former `claude-review-gate` CI check was removed (2026-06-04). See [`ai-code-review-runbook.md`](../ci-cd/ai-code-review-runbook.md).

## Merge queue

Paul chose the merge queue on 2026-11-14 ([#4795](https://github.com/pdcarlson/Frapp/issues/4795)), to stop two PRs that are each green, but break together, from landing on `main`. With it on, merging a PR (or turning on its auto-merge) adds it to a queue; GitHub builds a commit from `main` plus every PR ahead of it, runs the required checks there, and merges only when they pass. A PR that fails in the queue is removed from it, and the ones behind are rebuilt without it.

**Where it lives.** Not in classic branch protection, whose REST API has no merge queue field, so `npm run configure:branch-protection` can neither write nor erase it. It is a rule in the repository ruleset named `main` (Settings → Rules → Rulesets → `main`), beside that ruleset's deletion and pull request rules. The settings this repo depends on are `MERGE_QUEUE` in [`required-checks.mjs`](../../scripts/ci/lib/required-checks.mjs), and `npm run configure:branch-protection:verify` reads the ruleset back (`GET /repos/{repo}/rules/branches/main`) and fails when the queue is off or differs from them.

**What CI does for it.** Every workflow with a required check listens for `merge_group` (pinned by [`merge-queue-triggers.test.mjs`](../../scripts/ci/__tests__/merge-queue-triggers.test.mjs)), or a queued PR would wait out the timeout on checks nobody reports. A queue run checks what a PR run checks: the path-gated jobs run when the entry's own files match their filters (#5195), and a docs-only entry skips the suite as its PR did (#5141; both in [`quality-gates.md`](../ci-cd/quality-gates.md)). The filters and the diff checks (secrets, migration safety, API contract, `migration-replay`'s did-migrations-change test) measure against `merge_group.base_sha`, the commit the entry was built on (`main` or the entry ahead), where a PR uses its own base. `migration-order` measures against `main`'s tip instead, so its introduced set includes the entries ahead, and it also checks that the entry's own migrations sort after those ahead of it ([`drift-and-ordering.md`](database/drift-and-ordering.md#migration-order--the-required-one)). `migration-drift`, which reports on staging rather than the change, skips there. Each queue entry has its own ref (`gh-readonly-queue/main/pr-<n>-<sha>`), so its runs share no concurrency group with anything. Deploy staging and PR base sync ignore queue runs. CI wake reads them: when a failed CI or `Migration drift gate` queue run has dropped the PR from the queue, it comments on the PR with the failed jobs (#5013; [`pr-babysitting.md` § Wake coverage](../ci-cd/pr-babysitting.md#wake-coverage)).

**Turning it on** (owner only, and only after the PR adding the `merge_group` triggers has merged): open the `main` ruleset, add **Require merge queue**, and set:

| Setting | Value | Why |
| --- | --- | --- |
| Merge method | Squash | Matches how PRs merge today; linear history forbids merge commits |
| Only merge non-failing pull requests | On (`ALLGREEN`) | A red entry never merges on a later entry's green |
| Status check timeout | 60 minutes | Outlasts `migration-replay`, the slowest required job (50-minute timeout). It does not cover a runner backlog: on a day when jobs wait an hour for a runner, entries time out and drop, and need re-queueing |
| Build concurrency, group sizes, wait time | GitHub's defaults | Tuning, not correctness; not checked by `--verify` |

Then run `npm run configure:branch-protection:verify` and confirm the merge queue line reads `Live merge queue matches the roster.`

**Effect on deploys.** A queued PR's `main` commit is the queue's own commit, so it carries the queue run's check runs as well as the push run's. [`validate-deploy-sha.mjs`](../../scripts/ci/validate-deploy-sha.mjs) takes the latest run of each name that actually ran: since #5084 a push run for a commit the queue passed skips its jobs, and a `skipped` run gives way to the queue run's real result (`deployEvidenceByName`), except for a path-gated job the entry's own files didn't reach, which skipped in the queue too (#5195) and is accepted as `skipped`. So a refusal of such a commit names the queue run's failure, not anything on the push run, and re-running the push run tests the commit in full (a re-run never skips). When a burst of merges drops a push run from CI's per-ref group (see `ci.yml`'s concurrency comment), the queue run's green checks still stand for that commit, on the same tree. Deploy production's empty-`sha` pick still skips it, because it also requires a verified staging deploy, which that commit never got. A SHA pasted into Deploy production is checked by `validate-deploy-sha.mjs` only for ancestry and green required checks, so such a commit now passes there where it used to be refused as `missing`: check that its Deploy staging ran before pasting one from a burst of merges.

**Turning it off** is removing the rule from the ruleset; nothing in CI needs to change back, since the `merge_group` triggers are inert without a queue. Do the same in an emergency where the queue itself is broken, and say so in the PR you merge.

## Troubleshooting: checks stuck on "Expected — Waiting for status to be reported"

Use this sequence. From a session, step 1 is a question for Paul and step 2 is the GitHub MCP's
`pull_request_read` with `get_check_runs`; the commands below are for a laptop.

1. Inspect what branch protection currently requires:

```bash
gh api repos/frapplive/Frapp/branches/main/protection
```

1. Inspect what the PR actually reported:

```bash
gh pr checks <PR_NUMBER>
```

1. Compare names exactly (including capitalization and punctuation):
   - Required checks use emitted check-run names (`api-tests`, `migration-order`)

Common causes and fixes:

- **Workflow path filters + required checks:** if a required workflow is skipped by `paths`, GitHub waits forever for a check that never runs.  
  **Fix:** required workflows must run on every PR to protected branches.
- **Job/workflow renames:** required check name no longer matches emitted name.  
  **Fix:** update `scripts/ci/lib/required-checks.mjs` and re-run `npm run configure:branch-protection`.
- **Stale required check reference:** a required context name no longer exists because the underlying workflow was removed.  
  **Fix:** remove the orphan context from the arrays in `scripts/ci/lib/required-checks.mjs`, then `gh api -X DELETE repos/<owner>/<repo>/branches/main/protection/required_status_checks/contexts -f 'contexts[]=<orphan>'`, and re-run the branch-protection script.

> **Both fixes above are human steps.** The bare `npm run configure:branch-protection` is a live
> `PUT`, and `gh` is a laptop/Actions tool that fails from a cloud session
> ([`agent-infra.md` § GitHub access policy](../ci-cd/agent-infra.md#github-access-policy)). An
> agent diagnosing a stuck check compares the PR's check runs (`pull_request_read`) with the roster,
> edits the roster array in the same PR, and leaves the read of live protection and the apply to a
> human with an admin PAT.

## Verification Checklist

The script now re-reads protection after the PUT and reports whether the result actually matches
what it wrote, so a 2xx that silently dropped a context no longer reads as success. Run
`npm run configure:branch-protection:verify` for the same check at any time.

The manual pass below is still worth doing for the things the API does not answer — but it is no
longer the only way to know. In the GitHub UI (Settings → Branches):

- [ ] A branch protection rule exists for `main`
- [ ] All required status checks are listed
- [ ] "Include administrators" is checked
- [ ] "Require linear history" is checked
- [ ] No leftover rule for `production` (the script stopped writing one in #1340 but cannot delete an existing rule — remove it by hand; the branch itself was already gone when read on 2026-09-02, which the API reports as 404 either way)
- [ ] Test: create a PR with a deliberate lint failure → verify merge is blocked

Separately, in Settings → **Environments** ([#7341](https://github.com/frapplive/Frapp/issues/7341)):

- [ ] `promote` has **Required reviewers** set to the owner, and deployment branches `main` only.
      It is the owner's click on what a person starts against production: Deploy production, a
      production Desktop release, App Review seed. Those runs fail when no reviewer is set.
- [ ] `production` has deployment branches `main` only and **no** required reviewer. With one, every
      merge's own deploy waits for a click. Remove it only once `promote` has its reviewer.

A re-run uses the workflow as it was at the run's own commit, so a run from before #7341 asks
nobody once `production` has no reviewer. GitHub allows a re-run for 30 days: delete those runs of
the workflows above, or leave the reviewer until they have aged out.

## Emergency Override

If you need to merge urgently and a check is broken:

1. Go to GitHub → Settings → Branches → Edit protection rule
2. Temporarily remove the broken check from the required list
3. Merge the PR
4. **Immediately re-add the check** (run `npm run configure:branch-protection` again) — a human
   step with an admin PAT; the bare command is a live `PUT`, and an agent must not run it even
   under outage pressure
5. Document the override in the PR description

## Updating Check Names

If CI job names change (e.g., renaming a workflow job), update:

1. `scripts/ci/lib/required-checks.mjs` — `CI_CHECKS`, `DOCS_CHECKS`, `DRIFT_CHECKS` arrays (moved
   out of `configure-branch-protection.mjs` in #1383)
2. This runbook — update the job-ID governance pointer index and path-gating notes in
   **Required Status Checks** above **only** when a job ID, path-gating rule, or required/non-required
   posture changes (never copy workflow steps into prose; `.github/workflows/ci.yml` owns steps)
3. Re-run `npm run configure:branch-protection` to apply the new names — **human step, admin PAT**;
   the bare command is a live `PUT`, so an agent making the roster change in steps 1–2 opens the PR
   and stops here
4. Confirm with `npm run configure:branch-protection:verify` — it exits non-zero if anything was
   missed and writes nothing; it is a laptop step too, so the agent asks Paul to run it

That is the whole list, and it is short on purpose. Hand-copied step tables used to live here and
in other docs, and because no CI gate asserts markdown tables after `check:doc-tables` was deleted,
those copies drifted from `.github/workflows/ci.yml` and `scripts/ci/lib/required-checks.mjs`.
Prefer pointing directly to [`scripts/ci/lib/required-checks.mjs`](../../scripts/ci/lib/required-checks.mjs)
for required check names and [`.github/workflows/ci.yml`](../../.github/workflows/ci.yml) for job
steps, and state posture as *intended* (what the arrays say) rather than *live* (what an admin last
applied), which no doc can keep true.

### Dropping the nine moved names

`packages-build`, `secret-scan`, `migration-safety`, `chapter-directory-seed`, `dependency-cruiser`,
`api-contract-check`, `mobile-tests-tokyo`, `web-responsive-floor` and `landing-fold` are steps of
other required jobs since [#8810](https://github.com/frapplive/Frapp/issues/8810) (`MOVED_CHECKS` in
[`scripts/ci/lib/required-checks.mjs`](../../scripts/ci/lib/required-checks.mjs) says which). `ci.yml`
keeps each name as a job that always skips, which counts as passed. They cost no machine, so there is
no hurry. To drop them, in this order, because a required name that nothing reports holds every pull
request:

1. A PR that takes `MOVED_CHECKS` out of `CI_CHECKS` and leaves the jobs. It merges.
2. The apply ([Step 2](#step-2-apply)): a human step with an admin PAT.
3. Once `npm run configure:branch-protection:verify` shows live and roster agree, a PR that deletes the
   nine jobs, `MOVED_CHECKS` and `moved-checks.test.mjs`. What that test holds about the steps
   themselves (they run, and they can fail) moves to the tests that stay.
