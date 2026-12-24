# Quality gates

What to know before you add, change or unblock a CI check: which ones block a merge, why the others don't, and the settings that quietly switch one off.
The old text is in Git history at `89bcc2a`.

The required checks are the arrays in [`required-checks.mjs`](../../scripts/ci/lib/required-checks.mjs); what each job runs is in [`ci.yml`](../../.github/workflows/ci.yml). Applying the roster: `frapp-internal/releases/branch-protection.mdx`. The doc checks: [`docs-ci.md`](docs-ci.md).

## The gates, and why each has the posture it does

A new check reports only until its backlog is zero or recorded in a baseline, then it blocks. Making it block first turns every pull request red.

Advisory today, and what each waits for:

| Check | Why it doesn't block |
| --- | --- |
| Request budgets (a step of `web-app-walk`) | Paul decides when it becomes required. |
| The phone app's walk | It gates phone updates instead ([§ The emulator walk](#the-emulator-walk)). |
| Android Kotlin compile ([`mobile-native-compile.yml`](../../.github/workflows/mobile-native-compile.yml)) | It has to move into `ci.yml` first (below). |
| Squawk over changed migrations (a step of `lint-and-typecheck`) | Its findings need a baseline. |
| oasdiff against the pull request's base | The newest web app ships with the API change. |
| `nestjs-typed` | It has a backlog and is set to `warn`. |
| knip (`npm run check:knip`) | Local only until its backlog is cleared ([#4544](https://github.com/frapplive/Frapp/issues/4544)). |
| Web and phone pairs, one side changed | Flagged, not blocked: a fix to one app is real, and the pair's own specs catch drift (Paul, 2026-12-13). |

Before you add or change a required check:

- `CI_CHECKS` is also what Deploy production judges a commit by, so a check added there blocks production from that merge on.
- A command runs in one job and not in two, because GitHub gives a free account 20 machines at once and each extra job waits for one. `ci-runs-once.test.mjs` holds it (#8636).
- Add a short check as a step of a job that is already set up, not as a job of its own: setup costs a machine about 35 seconds. Give the step `if: ${{ !cancelled() && steps.ready.outcome == 'success' }}`, so a check that failed before it doesn't hide its result. Nine checks moved that way in #8810, and their old names still report, always skipped, until Paul applies a roster without them (how: `frapp-internal/releases/branch-protection-override.mdx` § Dropping the nine moved names). `moved-checks.test.mjs` holds each to its new job.
- A job skipped by its own `if:` counts as passed. A workflow skipped by `paths:` never reports, so a required check inside one waits forever. Put it in `ci.yml` behind the `changes` job.
- A job that a required job `needs:` must be required too, or its failure skips the required one, which then passes.
- Its workflow has to run on `merge_group`, or the queue waits forever.
- A file a gated job reads from outside its own folders goes in that job's list in the `changes` job (`web_reads`, `api_reads`, `mobile_reads`, `landing_reads`, `docs_reads`). Without it, a change to that file skips the job. `app-filter-coverage.test.mjs` fails and names the file when an app's job runs, imports or reads one that no list has. It reads paths from the source, so it can't see one put together from variables.
- What no app's jobs read (docs, `.github/`, the console, CI's own scripts, What's new text) is the `app` list in the same job, and each area's list starts from it. Add a folder there only when nothing in the apps uses it, and prove that by running the suites under `strace -f -e trace=openat`: the first try missed three files that way (#8814). A spec that needs What's new notes writes its own, so a new note can't break it (#8814).
- A change that touches only `docs/`, `spec/` or `help/` skips every suite except `ci-scripts-tests`, which holds the checks that read docs.
- A push to `main` that the queue already tested skips the suites too, so read the queue run's results, not the skips. Re-running that push run tests in full.

Traps in single checks:

- `ci-scripts-tests` red with "On hold" is the owner's hold, not a test failure. Only the owner lifts it, by removing `parked`; then re-run the job. It doesn't run on a label change, so a green pull request can still be on hold ([`routines.md` § Label roster](routines.md#label-roster)).
- Never edit a migration that is on `main`: hosted databases already ran it and will skip your edit. The reviewed exception is an `EDITED_MIGRATION_EXCEPTIONS` entry in `scripts/check-migration-safety.mjs`, with its reason.
- `npm run test:floor -w apps/web` runs the whole `apps/web/tests/visual/` folder on purpose, so a new spec there joins the required job. Don't narrow it with `--grep`. `pre-auth-floor.spec.ts` checks that the floor spec still exists; nothing checks `pre-auth-floor.spec.ts`. Two things stop an empty pass: `forbidOnly` in CI, and Playwright exiting 1 when it finds no tests.
- Don't bring back committed screenshots to compare against. They drift with every Chromium update and block nothing. Pixel checks belong in a hosted service.

## The app walk

`web-app-walk` opens the web app's screens on a real local stack and fails on a screen that doesn't show its content, an API 5xx, or a sent message that a second browser can't see. It is required.

On an API change it first runs the API's live database tests (`scripts/ci/api-integration-stack.sh`) on that same stack, and a failure there blocks the merge too.

To run it, start the API on the demo seed (CI uses `scripts/ci/demo-stack.sh`) and a production build of `apps/web`, then from `apps/web`:

```bash
PLAYWRIGHT_BASE_URL=http://localhost:3000 APP_WALK=1 npx playwright test app-walk
PLAYWRIGHT_BASE_URL=http://localhost:3000 FLOOR_SIGN_IN=1 npx playwright test responsive-floor document-fit nav-fit composer-width menu-floor holds-still
```

`holds-still` opens twelve pages with their API reads landing apart and fails when something already drawn moves (#7607). It names what moved. To fix it, hold the place of what landed above.

A new screen is walked only once you add it to the lists in `tests/visual/app-walk.spec.ts`. A green walk says nothing about the phone app, wrong content on a screen that loads, a break that needs several steps, or a fault that a retry hides.

## The emulator walk

[`mobile-emulator-proof.yml`](../../.github/workflows/mobile-emulator-proof.yml) signs in, opens channels and sends a message and two photos in the phone app on an Android emulator, then checks the server has them. Deploy production runs it for the commit it ships, and no phone update goes out unless it passed: `frapp-internal/releases/phone-updates.mdx` says what to do when it didn't.

It doesn't run on phone pull requests (Paul, 2026-12-22, #8687). There it was advisory, on its way to becoming a required check. From 2026-12-18 to 2026-12-22 it made 177 walks in 98 machine-hours; 18 were red, none for a bug that nothing else saw. Its one real catch, [#8168](https://github.com/frapplive/Frapp/issues/8168), merged anyway. So a phone change that moves what the walk taps is found only at the next update, unless its author walks the branch by hand (`frapp-internal/phone/automated-flows.mdx` § The emulator proof on GitHub's runners (#8066)).

A pull request that changes the walk's own files still runs it, four times over. To check that it still catches a bug, dispatch the workflow with a commit in `revert` and `expect: fail`.

## Request budgets

[`scripts/request-budgets.json`](../../scripts/request-budgets.json) holds how many requests each move between screens may make. Going over the file fails the check. A move over the target needs an issue number in its entry.

Against the same stack as the app walk, from `apps/web`:

```bash
PLAYWRIGHT_BASE_URL=http://localhost:3000 REQUEST_BUDGET=1 npx playwright test request-budget
```

- Use `localhost`, not `127.0.0.1`: the API's CORS list refuses the second.
- `REQUEST_BUDGET_RECORD=1` keeps the higher of the file and the run. `REQUEST_BUDGET_RECORD=lower` writes the run's own numbers; use it after a change that removes requests.
- Counts can differ by one between runs, because a background read lands in one move's window or the next ([#7901](https://github.com/frapplive/Frapp/issues/7901)). That is why it doesn't block.

## dependency-cruiser — architectural boundaries

`npm run check:dep-cruiser` holds the import rules in [`dependency-cruiser.cjs`](../../scripts/dependency-cruiser.cjs). `npm run check:dep-cruiser:rules` proves that rules still fire. The fence around the new UI tree stays until legacy is swept ([`cutover.md` § The fence](../../spec/ui/cutover.md#the-fence)).

- It runs once per workspace, because `@/*` means something different in each app. A single run from the root reports hundreds of false unresolved imports. Every path in the config is relative to the workspace.
- `scripts/check-dep-cruiser.mjs` walks import chains itself. dependency-cruiser's own `reachable` rule took 87.6 s on web and 58.8 s on the phone app with 600 extra files, against about 4 s for the walk (2026-12-02).

### `exclude` vs `doNotFollow` — the setting that silently disarms this gate

`node_modules` belongs in `doNotFollow`, never in `exclude`. An excluded module is dropped from the graph, so `not-to-dev-dep`, `packages-not-to-apps` and `no-cross-app-imports` never fire and the check stays green.

After changing either setting, add one violation per rule by hand and watch it fail. `check:dep-cruiser:rules` covers only the module, provider SDK and fence rules.

### The baseline

`scripts/dependency-cruiser-known-violations.json` is empty, so any violation is new. Fix it; don't record it to get past the check. `npm run check:dep-cruiser -- --update-baseline` is for removing entries you fixed.

### On 18.x — check `engines` before bumping

npm installs a package whose `engines` refuses our Node version, and only warns. Before a major bump of any tool, compare its `engines.node` with the three places the Node version lives:

- `node-version` in `.github/actions/node-setup/action.yml`
- `FROM node:` in `apps/api/Dockerfile`
- `engines.node` in the root `package.json`

A green image build doesn't prove a major works, because it never loads the package. `api-tests` does.

## oasdiff — breaking API changes

Install the pinned binary first: `bash scripts/install-oasdiff.sh`.

`npm run check:api-contract` is a different check. It proves that the committed contract matches the code, not that old apps can still use it.

### Two comparisons, two postures

- `npm run check:api-breaking:shipped` compares with every build in `apps/mobile/store/shipped-builds.json`, with the release stable runs and with the one Roll back would put it on (`stable/v*` tags), and blocks. An installed phone app keeps the calls it was built with, and stable's web app keeps them until the next Promote. A waiver goes in `apps/mobile/store/api-breaking-ignore.txt`, by the rules in [the store README](../../apps/mobile/store/README.md#shipped-builds-and-the-api-contract).
- `npm run check:api-breaking -- --base origin/main` compares with the pull request's base, and only reports.

The first can't see a route that goes before stable has a release that calls it. So Promote and Roll back make the same comparison for the release they would give out, with the live API and with `main` (`scripts/ci/plan-release-move.mjs`). Promote stops on a break; Roll back only says so. No waiver counts there, because each was written after looking at other builds.

If you call `oasdiff breaking` yourself, pass `--fail-on ERR`. Without it, it exits 0 on a break.

## nestjs-typed — the response-schema rule

`nestjs-typed/api-method-should-specify-api-response` warns for each controller method with no declared response. Count what is left:

```bash
cd apps/api && npx eslint "src/**/*.controller.ts" --format json \
  | python3 -c "import json,sys; print(sum(1 for f in json.load(sys.stdin) for m in f['messages'] if m.get('ruleId')=='nestjs-typed/api-method-should-specify-api-response'))"
```

At zero, set it to `error` in `apps/api/eslint.config.mjs`. Don't switch on the plugin's `flatRecommended` set: it brings in rules nobody has cleared.

## jscpd — duplicate detection

Local only: `npm run check:duplication`. Paul took it out of CI on 2026-12-16, because one repo-wide percentage went red on every pull request whatever it changed. Duplicates are caught in `/diff-review` and the hygiene scan. To list the clones: `npx jscpd --config .jscpd.json --reporters consoleFull`.

## Coverage

`npm run test:cov`, or with `-w apps/api` or `-w packages/hooks` for one workspace.

- There is no threshold, on purpose. If one is ever added, first settle whether `*.module.ts` files count, then set the floor below what is measured.
- `@vitest/coverage-v8` is pinned to the exact `vitest` version. Move both together.
- Keep the `coverage/**` ignore in `packages/eslint-config/base.js`, or a coverage run breaks the next lint.
