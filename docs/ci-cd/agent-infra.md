# Agent infrastructure and CI reference

How sessions reach GitHub, which GitHub environment holds which secret, why TypeScript is installed twice, and the rules behind the deploy alerts and the scheduled checks.
The old text is in Git history at `89bcc2a`.

Where to look for the rest:

| For | Go to |
| --- | --- |
| What a workflow does and when it runs | The comment at the top of its file in `.github/workflows/` |
| Required checks | [`required-checks.mjs`](../../scripts/ci/lib/required-checks.mjs) |
| Applying branch protection (a person's job) | [`github-branch-protection-runbook.md`](../ops/github-branch-protection-runbook.md) |
| The order a deploy runs in | [`ci-cd.md` § How Deployments Are Gated](../ops/deployment/ci-cd.md#how-deployments-are-gated) |
| What an open `incident` alert means and when it clears | [`alert-routing.md`](../ops/alert-routing.md#automated-github-issue-alerts) |
| Infisical syncs | [`SECRETS_MANAGEMENT.md` § 5](../internal/environment/SECRETS_MANAGEMENT.md#5-configure-secret-syncs) |
| Provider credentials a session may carry | [`AGENT_CREDENTIALS.md`](../internal/environment/AGENT_CREDENTIALS.md) |
| Reading Vercel, Supabase, Infisical or Google state | [`infrastructure-research`](../../.claude/skills/infrastructure-research/SKILL.md) |
| Wakes, CI triage, base sync | [`pr-babysitting.md`](pr-babysitting.md) |
| Dependabot | [`dependency-updates.md`](dependency-updates.md) |
| `release:*` labels | [`spec/environments/README.md` § Release labels](../../spec/environments/README.md#release-labels-for-version-tags) |

## GitHub access policy

A session reaches GitHub the way the Claude Code harness sets it up, and this repo adds no rule on top (Paul, 2026-11-30).
Use the GitHub MCP tools (`mcp__github__*`) where the session has them, otherwise `gh api`.
A session without the MCP isn't broken and needs no reconnect.
Repo docs, skills and scripts must not narrow, replace or route around that.

- `gh api` works over REST only. `gh pr`, `gh issue`, `gh run` and anything else on GraphQL is refused, and the error names the REST route to use.
- `gh auth status` says the token in `GH_TOKEN` is invalid. That is expected. Sessions carry no GitHub token, and the proxy signs `gh api` itself.
- `search/issues` needs both `repo:frapplive/Frapp` and `is:issue` or `is:pull-request` in the query, or it answers 422.
- To read an issue body you will rewrite, use [the direct REST read](github-pm.md#the-direct-rest-read-ground-truth-for-a-raw-body).
- Judge repo settings (branch protection, rulesets, environments) by what they do. A by-hand production run waiting at its `approve` job shows the reviewer rule on `promote` is on, and a pull request's checks on a `gh-readonly-queue/main/...` ref show the queue is on. When only the setting itself will do, ask Paul, or file it for him per [`file-follow-up`](../../.claude/skills/file-follow-up/SKILL.md).
- A session runs no form of `npm run configure:branch-protection`, `:verify` included. Applying it is a person's step, with their own admin token on a laptop.

A session never:

- changes branch protection, rulesets or environment rules;
- creates or changes a GitHub secret;
- deletes a branch without approval;
- makes a release or tag outside the release workflows.

Merging, queueing and force-pushing are in [`AGENTS.md` § Autonomous PR lifecycle](../../AGENTS.md#autonomous-pr-lifecycle-cloud-sessions).

### The `api.github.com` route rule

An error from `api.github.com` in a session is usually about the route.
It says nothing about the repository's settings or a token's scopes, so don't ask for a new token because of one.

- A 403 "not permitted through this proxy" means the proxy refuses that path. What it lets through differs by path and by session, so build nothing on a settings read that happened to work.
- A 403 "not enabled for this session" means the repository name isn't the one the session was started with. The name is `frapplive/Frapp`. Start sessions from `https://github.com/frapplive/Frapp`, not the old `pdcarlson/Frapp`.
- A 401 means the call skipped the proxy, for example Node's own `fetch`. Use `gh api`.

## CI/CD summary

| Item | What to know |
| --- | --- |
| Composite actions | Read [`.github/actions/README.md`](../../.github/actions/README.md) before you add or move a `uses: ./.github/actions/...` step. A local action loads from whatever commit is checked out at that moment. |
| Release tags | `release.yml` tags the commit after a deploy, so a `vX.Y.Z` tag names something that was live. GitHub refuses the Actions token, or an App without the Workflows permission, a tag or branch whose commit has different `.github/workflows` from `main`. That is why the tag uses `RELEASE_GITHUB_TOKEN`, a person's token with **Contents and Workflows**, read and write. With Contents alone it is refused too. Don't widen the App instead. |
| Deploy on merge | `deploy-on-merge.yml` starts Deploy production for the newest green commit, only while the repository variable `PRODUCTION_AUTO_DEPLOY` is `on`. Any other value pauses it. Set it to `off` before an `api` or `beta` run of Roll back, or the next merge would deploy over it. How it picks, waits and retries is the header of `scripts/ci/deploy-on-merge.mjs`. |
| Promote and Roll back | `promote.yml` and `roll-back.yml`, both by hand. What each moves: [`release-rings.md` § Releasing](../../spec/behavior/release-rings.md#releasing). Both move a ring through `_move-ring.yml`. |
| Tagging failed after a deploy | Production is already updated. Run **Release** again with the same SHA. If that deploy also asked for a store build, use *Re-run failed jobs* on the Deploy production run, which starts the build too. The App Review seed refuses a re-run, so start that workflow by itself. If it stopped on a pull request it couldn't read, pick the `bump` by hand. |
| Vercel | Both projects are unlinked from Git on purpose ([ADR-21](../../spec/architecture/adr/adr-21.md)). A push deploys nothing, and every deployment is built and uploaded by a workflow. Never link one again: `production-guardrails.yml` treats a link as the fault. |

## GitHub environments and bootstrap secrets

Every GitHub secret sits in one of these four environments. They and `promote`, which holds no secret, admit `main` only.

| Environment | Reviewers | Secrets | Read by |
| --- | --- | --- | --- |
| `automation` | **None, on purpose** | `INFISICAL_MACHINE_IDENTITY_ID`, `INFISICAL_CLIENT_SECRET` | `check-migration-drift.yml`, `migration-snapshot.yml`, `production-auth-conformance.yml`, `supabase-quota.yml` |
| | | `VERCEL_API_KEY` | `production-guardrails.yml`, `production-release-pin.yml`, `_plan-move.yml`, `_move-ring.yml` |
| | | `RELEASE_GITHUB_TOKEN` | `release.yml`, `mobile-release-tags.yml`, `_move-ring.yml`, `roll-back.yml` |
| | | `PR_BASE_SYNC_APP_CLIENT_ID`, `PR_BASE_SYNC_APP_PRIVATE_KEY` | `pr-base-sync.yml`, `release-notes-fold.yml`, `_mobile-build.yml` |
| | | `EXPO_TOKEN` | `_mobile-build.yml`, `_mobile-update.yml`, `mobile-retry-upload.yml`, `_move-ring.yml`, `staging-app.yml` |
| | | `SENTRY_AUTH_TOKEN` (optional) | `_mobile-build.yml`, `_mobile-update.yml`. Without it the build still ships, and its Sentry stack traces are unreadable |
| | | The twelve desktop signing secrets, listed in [`desktop-releases.md` § 2](../ops/deployment/desktop-releases.md#2-signing-secrets) | `desktop-release.yml` |
| | | `DEV_LOG_TOKEN` (optional) | `dev-log.yml`. Without it nothing is posted and the run stays green |
| `staging` | None | `INFISICAL_MACHINE_IDENTITY_ID`, `INFISICAL_CLIENT_SECRET` | `_deploy.yml`, `api-watch.yml`, `db-backup.yml`, `staging-app.yml`, `staging-conformance.yml` |
| | | `VERCEL_API_KEY` | `_deploy.yml`, `deploy-staging.yml` |
| | | `STAGING_SMOKE_USER_EMAIL`, `STAGING_SMOKE_USER_PASSWORD` (optional, not set) | `staging-conformance.yml` |
| `production` | **None, on purpose** ([#7341](https://github.com/frapplive/Frapp/issues/7341)) | `INFISICAL_MACHINE_IDENTITY_ID`, `INFISICAL_CLIENT_SECRET` | `_deploy.yml`, `deploy-production.yml`, `app-review-seed.yml` |
| | | `VERCEL_API_KEY` | `_deploy.yml` |
| `production-backup` | **None, on purpose** | `INFISICAL_MACHINE_IDENTITY_ID`, `INFISICAL_CLIENT_SECRET` | `db-backup.yml` |

Everything else a workflow needs, such as `SUPABASE_ACCESS_TOKEN`, comes from Infisical when the job runs, through that pair.
Infisical's slug for production is `prod`, not `production`.
How to set or fix the pair: [`SECRETS_MANAGEMENT.md` § 6](../internal/environment/SECRETS_MANAGEMENT.md#6-configure-github).

**A run a person starts against production waits for the owner's click, in the `promote` environment.** Its required reviewer is the owner. Deploy production, Promote, Roll back, Desktop release and App Review seed each have one small `approve` job there. A deploy that Deploy on merge started asks nobody, because merging was the approval (Paul, 2026-12-21, #7341).

- Never add a reviewer to `production`, because every merge's deploy would then wait for a person. Never add one, or a wait timer, to `automation` or `production-backup` either. On `production-backup` it would stop the nightly backup.
- A new workflow a person can start against production needs the `approve` job before anything that names `production`. `deploy-production-fence.test.mjs` fails without it. The run also stops if `promote` has no reviewer, because GitHub creates a missing environment with no protection.
- Never name `production` in a scheduled job. Use `automation`, or `production-backup` for the backup.
- A production deploy can't be re-run, because re-running one job would skip the click. Dispatch it again with the same commit.
- Don't put an environment on `validate`. A mistyped commit should fail before anyone is asked to approve.
- A job that isn't a deploy sets `deployment: false`, because the console reads deployment records to say what production runs.
- Google Cloud trusts a job by the environment it names, so a job can need one even when it reads no secret. `console-deploy.yml` names a fifth environment, `console`, only for that. It holds no secret, and Google refuses its sign-in from any branch but `main`.

**When a pull request's migration checks fail on a stale snapshot:** those checks hold no credential, so they read a snapshot that `migration-snapshot.yml` publishes from `main`.
Fix whatever stopped that workflow, run Actions → **Migration snapshot** → *Run workflow* on `main`, then re-run the checks.
Do the same after you change a migration ledger by hand ([`drift-and-ordering.md`](../ops/database/drift-and-ordering.md#what-catches-drift-and-what-catches-bad-ordering)).

### No repository secrets (#2518)

Never add a repository secret.
GitHub runs a branch's own workflow files, so anyone who can push a branch can read one, and sessions push branches after reading public issue text.
An environment that admits only `main` is what stops that.

- Nothing a pull request triggers may use a secret, or call a workflow that does.
- A job that uses a secret names its environment as plain text. GitHub creates a missing environment with no rules, so a wrong name is an open door. `_deploy.yml` is the one exception, and its callers pass a plain name.
- A job that calls a workflow with secrets passes `secrets: inherit`. Without it every secret in the called job reads as empty.

[`workflow-secrets-scope.test.mjs`](../../scripts/ci/__tests__/workflow-secrets-scope.test.mjs) checks those three.
It can't see GitHub's settings, and nothing watches them yet ([#2585](https://github.com/frapplive/Frapp/issues/2585)).
Someone with admin access can check them on a laptop. The first must print `0`, and each of the four environments above, and `promote`, must show `true` for custom policies, with `main` as the only branch in Settings → Environments:

```bash
gh api repos/frapplive/Frapp/actions/secrets --jq .total_count
gh api repos/frapplive/Frapp/environments --jq '.environments[] | "\(.name) \(.deployment_branch_policy.custom_branch_policies)"'
```

To add an environment that will hold a secret:

1. Paul creates it in Settings → Environments, with `main` as its only deployment branch.
2. Add its name to `CREDENTIAL_ENVIRONMENTS` in that test, and to the table above.
3. Only then add the secret.

## eslint-plugin-react-hooks 7 compiler rules

[`react-hooks.js`](../../packages/eslint-config/react-hooks.js) lists the rules that are on. Any rule the plugin ships that isn't in that list is off, so a plugin update can't break lint.

- To take up a new rule, fix or disable each finding first, then add the rule to the list. Do it in its own change, not in the Dependabot pull request.
- When an effect sets state on purpose, disable the rule on that line with a reason. Never turn a rule off for everyone.

## TypeScript 7 is native `tsc` plus a TypeScript 6 compiler API

Two packages, on purpose:

- `@typescript/native` is TypeScript 7 and provides `tsc`.
- `typescript` is an alias for `@typescript/typescript6`. It provides the compiler as a library, and `tsc6`.

**Never point `typescript` at 7, or at 6.1.** These import the compiler from it and refuse newer versions, so `nest build`, lint and the API tests would all break:

| Tool | What it accepts |
| --- | --- |
| Nest CLI | `~6.0.2` |
| `typescript-eslint` | below 6.1.0 |
| `ts-jest` | below 7 |

TypeScript 7.1 is out and these three still refused it on 2026-12-22. Check them before you try again:

```bash
npm view @nestjs/cli dependencies.typescript
npm view typescript-eslint peerDependencies.typescript
npm view ts-jest peerDependencies.typescript
```

- The two move separately: 7.x updates on `@typescript/native`, 6.0.x updates on `typescript`.
- The root `overrides` also pin `@typescript/old`, the real compiler inside the alias. Without the pin it could move to 6.1 while the alias still says 6.0.2.
- `npm ls` calls `openapi-typescript`'s peer invalid. Leave it. It works, and going back to TypeScript 5 to quiet it breaks the rest.
- A package whose build is `tsc` sets `"rootDir": "src"` in its own `tsconfig.json`. It can't go in the shared base, because the path is read relative to the file that sets it.
- `baseUrl` is an error in TypeScript 7. Use `paths` alone.
- In `apps/api/tsconfig.json`, `strict: false`, `useDefineForClassFields: false` and the missing `rootDir` look like leftovers and aren't. The comments beside them say why.
- Web and landing set `useTypeScriptCli: false`. Next would otherwise look for `typescript/bin/tsc`, which the alias doesn't have.

**What type-checks what:**

- `ts-jest` checks no types, so a spec that no longer matches its code still runs. `npm run check-types` is what catches it. For the API that runs `tsc` twice: once on what ships, and once with the specs and `test/`.
- Both of those runs need `--incremental false`. TypeScript 7.0.2's cache doesn't notice a change to `types`, so it goes on reporting the old result.
- Web and landing build against `tsconfig.build.json`, which leaves out tests and test config. Vercel's production install has no dev dependencies, so a file in the build that imports one breaks production only. A green preview or local build doesn't show it. The required `web-production-build` job does. To see it yourself, run that job's steps from `ci.yml`: a plain `npx turbo` on a pruned install isn't the same version.
- That build config must extend the app's `tsconfig.json`, and an `exclude` added to the app's file doesn't reach it.

## Claude Code project settings

These are the choices in [`.claude/settings.json`](../../.claude/settings.json) that the file can't explain.

- Don't add a model or an effort level. Whoever starts a chat picks both (Paul, 2026-11-10). Effort set on a subagent or a workflow's `agent()` call is separate and stays.
- A session started with `create_session` doesn't inherit effort. It runs at the default unless you pass one. `echo "$CLAUDE_EFFORT"` shows what a session runs at.
- `merge_pull_request`, `enable_pr_auto_merge`, `push_files`, `create_or_update_file` and `delete_file` are left out of the allow list on purpose. The harness may allow them anyway, so don't count on a prompt to stop you. Don't call them unless a person asks.
- A session never adds to the allow list to get past a prompt. A person merges that change, because an agent must not give itself permissions.
- An allow line only matters for a tool the harness started the session with, and an MCP tool's name must match exactly. If a tool still prompts after it is allowed, don't add more spellings.
- An agent can't see a permission prompt. Never write that something does or doesn't prompt unless the person said so.

## Shared CI script library (`scripts/ci/lib/`)

Look in [`scripts/ci/lib/`](../../scripts/ci/lib/) before you write a helper for a CI script. The top of each file says what it is for.

- `http.mjs` retries reads only. Sending a "start a deploy" call twice can start two deploys. Pass `retryMethods` only when repeating the call is safe.
- `github.mjs` makes one attempt unless you pass `retry: true`. Never pass `resilientFetch` to it as `fetchImpl`, because its own timeout would then cover all the attempts.
- Take network calls and the clock as parameters, so the tests run offline.

## Deploy visibility (`scripts/ci/deploy-alert.mjs`)

A failed deploy after a merge shows on no commit and no pull request, so each deploy workflow ends in a `deploy-outcome` job that opens or closes one alert issue.
What each alert means is in [`alert-routing.md`](../ops/alert-routing.md#automated-github-issue-alerts). Before you change the script or its workflows:

- `ALERT_CONFIG` in the workflow picks the entry in `ALERT_CONFIGS`. There is no default, and a wrong name fails the job on purpose, because guessing would report one workflow's result in another's alert.
- An alert is found by its exact title, here and in every other script that uses `defineAlert`. Two may not share one, and after a rename the open issue is never closed. For a deploy alert, put the old title in `retiredAlerts`.
- The production `deploy` job is still called *Migrate, then ship Render + Vercel*. The deploy alert, the dev log and two other scripts look it up by that name, so renaming it breaks them.
- The script exits 0 even when the deploy failed. The deploy job is already red.
- A run where the deploy job never ran counts as a failure on staging. On production, a deploy job GitHub never started is reported and raises nothing.

## Schema drift detection (`scripts/ci/check-migration-drift.mjs`)

A daily check that each hosted database holds the migrations it should. It only reads.

| Database | Must hold |
| --- | --- |
| Staging | Every migration on `main` |
| Production | Every migration in the newest `vX.Y.Z` tag. One merged since then is reported as unreleased and raises nothing |

- A missing migration gets 24 hours, counted from the timestamp in its file name. A back-dated one alerts at once.
- A migration the database has and `main` doesn't gets no grace, because it blocks the next `supabase db push`. It was either applied by hand or renamed after it ran, and the two need opposite fixes. Read [`drift-and-ordering.md` § Reconciling a foreign migration row](../ops/database/drift-and-ordering.md#reconciling-a-foreign-migration-row) first. The error's own suggestion, `migration repair --status reverted`, can do harm.
- If a database or the tag can't be read, the run goes red and the alert stays as it was.
- This workflow reads the project refs from Infisical on purpose, though `.github/environments.json` has them. `run-migration.mjs` stops when the two disagree, and this keeps that disagreement visible.

## Scheduled conformance (`scripts/ci/staging-conformance.mjs`)

Other checks run when someone pushes. The scheduled ones catch a hosted setting that changed while nobody did. To see them and their times (UTC):

```bash
grep -n "cron:" .github/workflows/*.yml
```

- The daily checks that read Supabase, Vercel or GitHub settings sit 15 minutes apart, from 06:15 to 08:30, around the 06:30 backup. Give a new one its own slot, clear of the backup. Expect GitHub to start it late, sometimes by hours.
- **A quiet watchdog is not proof of health.** GitHub turns off every schedule after 60 days without activity in the repo and tells only the owner by email. Turn them back on from the Actions tab.
- Only the nightly production dump checks in with a monitor outside GitHub. Paul chose on 2026-11-12 not to pay for more. Don't add a workflow to watch the others: it would stop for the same reasons they do.
- One stuck run can block a scheduled workflow for weeks, because each waits for the last to finish. `scheduled-run-sweep.yml` clears that. A new scheduled workflow with `cancel-in-progress: false` goes in its list.

For the two that check live settings, `staging-conformance.yml` and `production-auth-conformance.yml`:

- A green run can still have skipped checks, and it can leave an alert open. An alert closes only when the checks it names pass. A skipped check proves nothing, so read the run's summary.
- The sign-in check is skipped while there is no staging test account. A missing half of `SUPABASE_URL` and `SUPABASE_ANON_KEY`, or a test account with neither, is a failure instead, so a blanked key can't pass as a skip.
- A green secret sync means Infisical reported success. It doesn't prove the destination holds the right value.

## Agent dev stack (cloud sessions)

Most work on the API and the database can be tested in a sandbox with no Docker, no hosted database and no Supabase keys ([ADR-12](../../spec/architecture/adr/adr-12.md)):

```bash
npm run test -w apps/api
npm run check:pglite-migrations
```

- The second applies every migration to a throwaway Postgres and checks the access rules. It reads as a signed-in user on only a few tables, so a rule that lets in too much on any other table passes. [`authorization-model.md` § RLS enforcement](../security/authorization-model.md#rls-enforcement-scriptspglite) has the list.
- It has no real sign-in, Realtime or Presence. For those, use the local stack or staging ([`live-verification`](../../.claude/skills/live-verification/SKILL.md)).
- ADR-12 also allows a Supabase branch per session. The hook that would delete it afterwards doesn't exist yet ([#532](https://github.com/frapplive/Frapp/issues/532)), so don't create one.
- A Supabase project URL is not a secret. The service role key is.

### "Runtime checks BLOCKED" protocol

When a check needs something the sandbox can't reach, such as a push arriving on a phone, production, or a signed-in check on staging without a test account:

1. Don't tick the box. Mark it blocked.
2. Link an issue for the gap, or file one per [`file-follow-up`](../../.claude/skills/file-follow-up/SKILL.md).
3. In the pull request, list each blocked check with its issue and what is still unproven.

What a session can reach: [`CLOUD_SANDBOX.md` § Live staging egress](../internal/environment/CLOUD_SANDBOX.md#live-staging-egress).
Add a newly found limit to [its list](../internal/environment/CLOUD_SANDBOX.md#blocked-tooling--known-list) in the pull request that finds it.
