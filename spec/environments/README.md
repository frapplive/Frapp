# Environments & CI/CD Specification: Frapp

Where Frapp runs, what puts a change there, and the rules for environments, releases and secrets that no single workflow shows.
The old text is in Git history at `89bcc2a`.

How each platform is run: [`docs/ops/deployment/`](../../docs/ops/deployment/). Which checks block: [`quality-gates.md`](../../docs/ci-cd/quality-gates.md).

## 1. Environment Matrix

| | Local | Staging | Production |
| --- | --- | --- | --- |
| Landing | `localhost:3002` | `staging.frapp.live` | `frapp.live` |
| Web app | `localhost:3000` | `app.staging.frapp.live` | `app.frapp.live` |
| API (Cloud Run) | `localhost:3001` | `api-staging.frapp.live` | `api.frapp.live` |
| Phone app | Expo Go | Frapp Staging and EAS internal builds | App Store and Google Play |
| Stripe | test mode | test mode | live |

Each environment has its own Supabase project, and nothing is shared between them. Never copy production members' data into staging.

- Staging: a green CI run on `main` starts `deploy-staging.yml`.
- Production: `deploy-production.yml` ships one commit, and refuses one that isn't on `main` with green CI. While the repository variable `PRODUCTION_AUTO_DEPLOY` is `on`, each merge starts it and merging is the approval. A person can also start it by typing `DEPLOY TO PRODUCTION`, and that run waits for the owner's click in the `promote` environment (Paul, 2026-12-21, #7341).

There is no `production` branch.

## 2. Local Development

Start with [`LOCAL_DEV.md`](../../docs/internal/environment/LOCAL_DEV.md). Three things to know:

- `npm run dev:*` puts the Infisical `dev` environment's values into each app.
- Without Infisical, copy the local Supabase keys from `npm run -s supabase -- status -o env` into `.env.local` ([how](../../docs/internal/environment/LOCAL_DEV.md#fallback-without-infisical)).
- The phone app is the exception: no `EXPO_PUBLIC_*` value is in Infisical. Put them in `apps/mobile/.env.local` ([how](../../docs/internal/environment/LOCAL_DEV.md#mobile)).

## 5. Continuous Integration (CI)

Required checks are the arrays in [`required-checks.mjs`](../../scripts/ci/lib/required-checks.mjs). No doc says check by check whether one is live today, because what GitHub enforces is what was last applied.

### Environment identity

[`.github/environments.json`](../../.github/environments.json) is the one place that says which Supabase, Vercel and Google Cloud projects are staging and which are production. Workflows read it through `scripts/ci/provider-ids.mjs`. The ids aren't secrets.

- Never write one of those ids into a workflow or an action. A test fails on it.
- `scripts/run-migration.mjs` refuses to run when the project it was handed isn't the one this file names for that environment.
- `check-migration-drift.yml` reads its project refs from Infisical on purpose. Don't move it to this file.
- When a project is replaced, change its id here first. A new Supabase project also changes every other file that names the old ref ([`db-rollback-playbook.md` § Backup reality](../../docs/ops/db-rollback-playbook.md#backup-reality)).

### Key Design Decisions

- CI reads no real app secret. Builds use fake stand-in values that ship nowhere.
- Mobile CI stops short of a native build: lint, types, tests and a JS export run on a pull request, and EAS makes the app. A change that only breaks the native build shows up there first.

## 6. Continuous Deployment (CD)

Both deploys run `_deploy.yml`. The order of the steps: [`ci-cd.md` § How Deployments Are Gated](../../docs/ops/deployment/ci-cd.md#how-deployments-are-gated). How to check one: [§ Deploy verification](../../docs/ops/deployment/ci-cd.md#deploy-verification).

- To rehearse a production deploy, dispatch it with `dry_run_only`. `scope: migrations-only` applies the migrations and stops.
- The Vercel projects are not linked to Git, so only a workflow deploys the web app and landing (ADR-21). Keep `git.deploymentEnabled` and `ignoreCommand` in both `vercel.json` files. They do nothing while the projects are unlinked, but without them a relinked project follows dashboard settings nobody reviews.
- Production is built again, not promoted from staging, because `NEXT_PUBLIC_*` values are baked in when it builds.
- A build reads its values from Infisical, never from Vercel's own environment variables.
- `ring-proof.yml` is a temporary, hand-started exception behind the same approval ([#7638](https://github.com/frapplive/Frapp/issues/7638)).

### Mobile (EAS)

Steps for building, submitting and updating: [`mobile.md`](../../docs/ops/deployment/mobile.md). The rules:

- Run EAS only as `npm run eas -- <command>`, which pins its version.
- Build one platform per command. With `--platform all`, a failed iOS build hides the Android one.
- Build a store version only from the commit production serves, which is the latest `v*` tag. A newer commit can call an API that isn't live yet.
- **Native changes:** raise `expo.version` in `apps/mobile/app.json` in the same change when you touch `app.json`, `app.config.js`, `apps/mobile/targets/`, `apps/mobile/modules/` or a native package's version, and a store build of the current version already exists. Over-the-air updates go to every build with the same version, so an update made for new native code would crash an older build. `npm run check:mobile-native-version` holds this, but it knows only the builds in `apps/mobile/store/shipped-builds.json`, so merge the pull request that records a build before a native change.
- Don't switch `runtimeVersion` to `fingerprint`. The app's config carries values that differ in every build, so updates would silently match nothing.
- Publish an update only with `npm run eas -- update --channel <channel>`, never a bare `eas update`, which skips our guard. If two builds of one version differ natively, raise `MOBILE_MIN_VERSION_*` first. Undo one with `mobile-rollback.yml`.
- To put staging on a phone, use the `staging` profile. It installs Frapp Staging beside the real app. The `preview` profile replaces the store app.
- Every profile names an exact iOS build image, never an alias like `latest`. An app built with Xcode 27 crashes when it opens unless it supports scenes, which ours doesn't yet ([#2477](https://github.com/frapplive/Frapp/issues/2477)). Move the image only together with that support, and before Apple requires Xcode 27.
- An upload releases nothing. It goes to TestFlight or Google Play's internal track, and a person sends it to review and releases it.
- The EAS project id is permanent, and so are the bundle ids. Never run `eas init`: a new project cuts off updates and push for every installed app.

### Deploy Ordering

Migrations go first, then the API, then a check that it serves, then the web app and landing.

Old web tabs and installed phone apps keep calling the new API. So for a breaking API change, ship an API that serves both the old and new callers, then the frontends, and remove the old path later.

### Release labels for version tags

Every pull request carries one of `release:major`, `release:minor` or `release:patch`.

- A production deploy takes the highest label among all pull requests merged since the last `v*` tag. With no label it is a patch.
- While we are on 0.x, a `major` label ships as a minor version. Leaving 0.x takes a dispatch with `bump=major`. Read [#3015](https://github.com/frapplive/Frapp/issues/3015) first, because GitHub may refuse the name `v1.0.0`.
- The `bump` input is ignored when the commit already has the newest release.
- The tag is made only after the API and both sites are verified, so a failed deploy leaves no tag.
- Store versions have their own tags, `mobile-vX.Y.Z`.

## 7. Secret Management

Steps: [`SECRETS_MANAGEMENT.md`](../../docs/internal/environment/SECRETS_MANAGEMENT.md). Every name: [`ENV_REFERENCE.md`](../../docs/internal/environment/ENV_REFERENCE.md).

- A secret has one name everywhere, with no `_STAGING` or `_PRODUCTION` ending.
- A GitHub secret goes in a GitHub environment limited to `main`, never in the repository's own secrets, which any branch's workflow could read. The two that let a deploy reach Infisical are `INFISICAL_MACHINE_IDENTITY_ID` and `INFISICAL_CLIENT_SECRET` ([`agent-infra.md`](../../docs/ci-cd/agent-infra.md#github-environments-and-bootstrap-secrets)).

## 8. Database Migrations

How to write one: [`CONTRIBUTING.md` § Database Migrations](../../CONTRIBUTING.md#database-migrations).

- Never push a migration to staging or production by hand. Staging's run with the merge, production's with Deploy production. `scripts/run-migration.mjs` by hand is for recovery only ([`drift-and-ordering.md`](../../docs/ops/database/drift-and-ordering.md#--include-all-recovery-only)).
- Migrations have no approval of their own (Paul, 2026-12-10). They go with the deploy.
- The migrated database serves the old API until the new one is live, so a migration must work with both. The deploy stops if the running API can't start on it.
- Before any migration, the deploy takes a fresh offsite dump, and stops if the dump fails (#8663).
