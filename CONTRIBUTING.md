# Contributing to Frapp

How to get a change into Frapp: branches, commits, pull requests, and the checks to run first.
The old text is in Git history at `89bcc2a`.

Set up your machine with [`docs/guides/getting-started.md`](docs/guides/getting-started.md). Frapp is under the [MIT license](LICENSE).

## Branch Model

`main` is the only long-lived branch. Every merge to it deploys to staging. Production deploys one green commit on `main`: by itself after a merge while `PRODUCTION_AUTO_DEPLOY` is `on`, or when the owner starts and approves it ([`ci-cd.md`](docs/ops/deployment/ci-cd.md#how-deployments-are-gated)).

- Nobody pushes to `main`. Every change, hotfixes included, is a branch and a pull request.
- A pull request's base is `main`, or the branch of the open pull request it builds on. One that isn't based on `main` runs no CI until GitHub moves it there ([`AGENTS.md` § Stacked pull requests](AGENTS.md#stacked-pull-requests)).

## Required Status Checks

Every required check must pass before a merge, for admins too. The list is in [`required-checks.mjs`](scripts/ci/lib/required-checks.mjs), and why some checks don't block is in [`quality-gates.md`](docs/ci-cd/quality-gates.md).

No doc says check by check whether one is live today, because what GitHub enforces is what an admin last applied ([runbook](docs/ops/github-branch-protection-runbook.md#required-status-checks)).

### PR review requirement policy

The owner reviews and merges every pull request. GitHub itself doesn't require an approving review or resolved conversations, so a green merge button doesn't mean it was reviewed.

## PR Workflow

### 1. Create a feature branch

```bash
git checkout main
git pull origin main
git checkout -b feature/123-my-feature
```

### 2. Make changes and commit

Write commit messages as `type(scope): description`, such as `feat(api): add service hours endpoints`. The types are `feat`, `fix`, `refactor`, `docs`, `test`, `ci`, `style` and `chore`.

### 3. Open a PR targeting `main`

1. Run `npm run ci:local-gate`. It runs the secret scan, lint, types, API tests, contract, migration and npm audit checks. If your pull request builds on another, add `-- --base-ref <ref>`.
2. Before a branch's first push, a Git hook asks for a review of your commit. In Claude Code, run `/diff-review`. Without it, follow [`ai-code-review-runbook.md`](docs/ci-cd/ai-code-review-runbook.md). `git push --no-verify` skips the hook; say in the pull request that you did, and why.
3. Fill in the pull request template: what changes for people, how you tested it, and what is left to do.
4. Add one release label: `release:patch`, `release:minor` or `release:major` ([Version Tagging](#version-tagging)).
5. If members will see or do something new, add a file to [`packages/validation/release-notes/`](packages/validation/release-notes/README.md).

### 4. Address feedback

Push more commits to the same branch. The hook asks for a review only on the first push.

### 5. Merge via squash merge

A pull request goes through the merge queue, which tests it on top of `main` and squashes it into one commit.

## Spec-first development

`spec/` says what Frapp should do. When your change alters that, update the spec first: [`spec/product/`](spec/product/README.md) for the product, [`spec/behavior/`](spec/behavior/README.md) for how features behave, [`spec/architecture/`](spec/architecture/README.md) for the system. If the code and the spec disagree, see [`AGENTS.md` § Spec vs code](AGENTS.md#spec-vs-code).

## Linting, types, and tests

```bash
npm run lint
npm run check-types
npm run test -w apps/api
```

- In a fresh clone, run these from the root as written. `npm run check-types -w apps/api` fails with `Cannot find module '@repo/...'` until the shared packages are built: `npx turbo run build --filter='./packages/*'`.
- In `turbo.json`, `lint` and `check-types` depend on `^build`. Don't change that to `^lint` or `^check-types`: a fresh clone would then fail, while yours keeps working.
- Lint never changes a file. To fix the API's lint errors, run `npm run lint:api:fix`. Never put `--fix` in a `lint` script: CI would repair the error, throw the repair away and pass.
- `npm run format` formats the TypeScript files your branch changed, and `npm run format:check` checks them.
- `ci:local-gate` holds only checks that CI also runs. Don't add one that CI doesn't.
- `typescript` in `package.json` is an alias for TypeScript 6 on purpose. Don't replace it with version 7 ([why](docs/ci-cd/agent-infra.md)).

How to write API tests: [`docs/guides/testing.md`](docs/guides/testing.md).

## Documentation

When a change needs a doc edit: [`AGENTS.md` § Documentation discipline](AGENTS.md#documentation-discipline). Which page owns a fact: [`DOCUMENTATION_CONVENTIONS.md`](docs/internal/DOCUMENTATION_CONVENTIONS.md#where-things-go).

## API Contract Changes

After you change an endpoint or its types:

```bash
npm run openapi:export -w apps/api
npm run generate -w packages/api-sdk
```

Commit both results. CI fails if they are stale, or if the change breaks a phone app that is already in the stores ([why](docs/ci-cd/quality-gates.md#two-comparisons-two-postures)).

## Database Migrations

1. `npm run migration:new -- my_change_name`. Don't pick the version number yourself.
2. Write the SQL, and fill in the opening comment: what it changes, how to promote it, how to undo it. CI fails without the comment.
3. Apply it to your local database: `npm run supabase -- db push --local`.
4. If `main` gets a newer migration first, run `npm run migration:renumber`.

Never edit a migration that is already on `main`. Write a new one. Hosted databases already ran the old one and will skip your edit.

## Secrets & Environment Variables

Never commit a secret, print one, or put a made-up one in a workflow. App secrets live in Infisical ([`SECRETS_MANAGEMENT.md`](docs/internal/environment/SECRETS_MANAGEMENT.md)). Every variable is listed in [`ENV_REFERENCE.md`](docs/internal/environment/ENV_REFERENCE.md). The phone app's `EXPO_PUBLIC_*` values are the exception: they are set in EAS, not Infisical.

## Version Tagging

A production deploy makes the `vX.Y.Z` tag from the release labels of the pull requests in it: [`spec/environments/README.md`](spec/environments/README.md#release-labels-for-version-tags).
