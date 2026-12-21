# AGENTS.md

Operating guide for agents and developers in this repo. Machines, Infisical and ports: [`LOCAL_DEV.md`](docs/internal/environment/LOCAL_DEV.md). CI, deploys, GitHub access policy and Infisical syncs: [`agent-infra.md`](docs/ci-cd/agent-infra.md). Task playbooks: [Skills and subagents](#skills-and-subagents).

This file loads into every session, so every line is paid for every time. A line belongs here only when a session would act wrongly without it and a person said it or a real failure taught it. What the code or a tool's own output shows is left out; what must never bend belongs in a check whose failure says the fix; what one kind of work needs lives in that work's skill or doc. Who decided each rule, when, and in their own words: [`docs/internal/decisions.md`](docs/internal/decisions.md). Read it before you change a rule here.
Judgment over rules: the principles are [`spec/engineering.md`](spec/engineering.md) and [`ui-development` § Heuristics](.claude/skills/ui-development/SKILL.md#heuristics). Where a case isn't covered, follow them.

## What matters here

- Baseline first: bugs and polish on what already exists come before new features, and a new-feature idea is filed and left in the Backlog unless Paul asks for it to be built. A guide for picking and prioritizing, not a gate.
- A failure that matches one seen before: say so at once and fix its cause. Never wait and retry.
- Every user interaction is recorded in PostHog with its context. A flow that can fail without leaving a trace is a defect.
- Before building on a third party's service, prove the path works end to end, its limits included. Reading about it is not proof.

## Operating mindset

- Be proactive on internal repo work. Confirm before external or public actions.
- Four people run chats here, each in their own chat under their own GitHub account: Paul (owner, `pdcarlson`), Shawn, Winston and Evan. "The user" is whoever runs this chat. Evan's domain is the user experience: hands-on testing, real use and real-world feedback.
- Paul merges everything, and reviews every PR before it merges, except two bot PRs that merge themselves (the What's new fold and Deploy production's shipped-builds record). A session queues its own PR: [§ Autonomous PR lifecycle](#autonomous-pr-lifecycle-cloud-sessions).
- Only Paul decides production, a credential, a provider dashboard, and shipping around an unmet acceptance criterion. Another user's answer never settles one: in their chat it is filed per [`file-follow-up`](.claude/skills/file-follow-up/SKILL.md) for Paul.
- Anyone's own ideas, UI changes above all, need no sign-off before building; Paul reviews the PR. What goes to him first: [§ ADR discipline](#adr-discipline).
- A UI change starts from how comparable apps people already use handle the same thing, names them in its PR, and follows [`ui-development`](.claude/skills/ui-development/SKILL.md) (the rulebook, the self-review, and [§ Proposing a UI change](.claude/skills/ui-development/SKILL.md#proposing-a-ui-change)).
- A UI change lands on web and phone in the same change, sized for a chapter of about 50: staging's data is a small sample. Its copy shows state; it does not narrate directions or show internal rules.
- A phone screen is looked at rendered, against its concept, by someone other than its author before it merges ([`picture-reviewer`](.claude/agents/picture-reviewer.md)). A test its author wrote and graded is not that look.
- When the user has steps to carry out by hand, give the exact command, the exact setting or secret name (never its value), and what they'll see when it worked, one step at a time when the sequence is long. A delivery with no next turn (an end-of-run report, a `[human]` issue body) carries every step.
- Verify a command against the tool (its `--help`, or the installed version's manifest), not against this repo's docs: nothing in CI runs a documented command, so a stale one stays stale. Say which claims you verified and which you derived.
- To ask Paul to decide something with moving parts, or walk him through one, publish a page with real diagrams as a private Claude artifact and link it in chat and the PR. A plain pick between options needs none; an unattended run publishes none. Another user's UI PR links a before/after page of the real screens that they have shared with Paul, and carries its substance in the body.
- Size fan-outs and set subagent effort yourself, by what the work needs; costs and mechanics: [`multi-agent`](.claude/skills/multi-agent/SKILL.md).
- Follow-ups, walkthroughs and research go to the user as suggested-task cards where the session has that tool; how, and what to do without it: [`handoff`](.claude/skills/handoff/SKILL.md). A card never replaces filing ([§ Work tracking](#work-tracking)), and an owner-only action is filed for Paul, not carded to someone who can't do it.
- If the cloud-sandbox stack fails to come up, stop and tell the user exactly what to change in this session's Claude Code web environment settings: it can't be fixed from inside, and a workaround hides it. Trust the sentinel over the log ([`CLOUD_SANDBOX.md` § When bringup fails](docs/internal/environment/CLOUD_SANDBOX.md#when-bringup-fails--stop-and-report)). The one exception: a sentinel reading `(dependencies)` means only `node_modules` is unusable, so run `npm ci`, then `npx turbo run build --filter='./packages/*'`.

## Credentials and secrets

- Never print a secret value. The Infisical names are `INFISICAL_SERVICE_TOKEN` / `INFISICAL_PROJECT_ID` (not `INFISICAL_API_KEY`).
- This repo is public: no real member names in code, tests, issues or pull requests.
- When a session carries provider credentials ([`AGENT_CREDENTIALS.md`](docs/internal/environment/AGENT_CREDENTIALS.md)), gather runtime truth (CI, deploys, schema, secret presence) before proposing a change. How each provider is read: [`infrastructure-research`](.claude/skills/infrastructure-research/SKILL.md).
- App secrets live in Infisical (project ID in `.infisical.json`), listed in [`ENV_REFERENCE.md`](docs/internal/environment/ENV_REFERENCE.md) (there is no `.env.example`) and [`SECRETS_MANAGEMENT.md`](docs/internal/environment/SECRETS_MANAGEMENT.md). Names carry no `_STAGING` / `_PRODUCTION` suffix; values differ per environment. GitHub environment secrets and mobile EAS values don't live in Infisical at all.
- **An app secret that reaches Google Cloud or Vercel is changed in Infisical, never on the platform:** Infisical's syncs push it there ([§ 5](docs/internal/environment/SECRETS_MANAGEMENT.md#5-configure-secret-syncs)). Never tell anyone to edit such a value in Secret Manager or Vercel. A wrong or rejected value there is fixed at its source (Infisical, or the provider when it revoked the credential), then the sync is checked, then a redeploy: [`SECRETS_MANAGEMENT.md`](docs/internal/environment/SECRETS_MANAGEMENT.md) has the cases.
- No placeholder secrets in CI. Local runs use the `dev` environment, with real Stripe test-mode keys and the real Sentry DSN.
- Config follows one rule for every environment: no per-environment special case.

## Spec vs code

`spec/` owns intended behavior; code owns current behavior. A disagreement between them is a tracked bug, not a tie to break by whichever you read first: file it, or fix the stale side in the same PR when it's in scope. Don't change a spec to match a bug, or working code to match a superseded spec, without an explicit decision. Before acting on what a doc says, check it against what owns the fact, and fix the doc in the same pass. How: [`DOCUMENTATION_CONVENTIONS.md`](docs/internal/DOCUMENTATION_CONVENTIONS.md).

## ADR discipline

- ADRs, and decisions Paul recorded elsewhere, are Paul's. Shawn, Winston and Evan may build against the product ones (how the app looks, reads and behaves, and trying something new), not this file's process rules (the review gate, who merges, secrets).
- Such a PR names the decision it changes in its issue and body, changes the spec, and leaves Paul's note in place with a line under it: "Changed in #N by <login>, <date>"; on an ADR, "Overridden in #N by <login>, <date>; pending Paul". Paul's merge accepts it; only Paul rewrites an ADR's decision.
- Raise it with Paul first, and build only once he says go, for: pricing and billing; legal or App Store copy; the product name and emblem (ADR-25); security and data deletion; production changes; removing a feature. Raising means filing it per [`file-follow-up`](.claude/skills/file-follow-up/SKILL.md), where it holds in `triage`, and asking the user to pass it to Paul.
- An ADR in [`spec/architecture/adr/`](spec/architecture/adr/README.md) is an ordinary doc: fix a statement that's no longer true in place and date the correction, keeping the decision and its reasons. Never fix one an override note marks.
- ADR numbers and headings are cited from CI, product code, tests and migrations with nothing validating them: sweep for citations before renaming one ([§ When a doc turns out to be wrong](docs/internal/DOCUMENTATION_CONVENTIONS.md#when-a-doc-turns-out-to-be-wrong)).
- A rule enters this file only by the test at its top. Incident narration stays in the ADR; the dated ruling behind a line here goes to [`decisions.md`](docs/internal/decisions.md).

## Documentation discipline

No gate, sweep or expiry date makes anyone touch a doc. Judge instead:

- Don't force a doc update that doesn't need to exist, and never write text to make a change look documented. An unowned claim in a canonical doc is worse than none, because the next reader believes it.
- A documented fact has one home (the placement map in [`DOCUMENTATION_CONVENTIONS.md`](docs/internal/DOCUMENTATION_CONVENTIONS.md) says where). Change it there, and fix or delete a line when you read it and find it wrong.

The doc CI checks block no merge, and nothing checks that a claim is true: [`docs-ci.md` § What runs](docs/ci-cd/docs-ci.md#what-runs).

## Work tracking

- Work lives in GitHub Issues on this repo, never in a scratch file or a debt list. Work someone asks for in a chat gets an issue naming who asked, filed with or before its PR, under its epic ([`file-follow-up`](.claude/skills/file-follow-up/SKILL.md), which also owns the `triage` label and who skips it). Linear is retired: don't write to it or restore `LINEAR_API_KEY`.
- `incident` issues are the watchdogs' live alerts, assigned to Paul: an agent triages and reports on one but never acts on its suggested fix or closes it by hand ([`alert-routing.md` § Escalation](docs/ops/alert-routing.md#escalation)). `/next` never claims one, nor a `[human]` item.
- Setting labels replaces the whole set, so read-modify-write it.
- Where the session has the Frapp console's tools, use them for the tracker, and call `check_in` when you start, move, are blocked or waiting for review, and stop ([`console`](.claude/skills/console/SKILL.md); what stays with the GitHub tools: [`developer-console.md` § The agent door](docs/guides/developer-console.md#the-agent-door)).
- Board states, epics and policy: [`github-pm.md`](docs/ci-cd/github-pm.md). Start work with `/next` ([`.claude/commands/next.md`](.claude/commands/next.md)).
- A human-only blocker is filed and also asked ([§ Filing is necessary but not sufficient](.claude/skills/file-follow-up/SKILL.md#filing-is-necessary-but-not-sufficient--end-the-run-by-asking)), because an issue alone reaches no one.

## Tech debt protocol

The whole UI was rebuilt in a new look in a fenced new tree and switched over on 2026-12-17 (the cutover, epic [#6440](https://github.com/frapplive/Frapp/issues/6440); [`spec/ui/cutover.md`](spec/ui/cutover.md)); legacy code stays in the repo until the sweep, so treat existing code as possibly dead until checked, not as precedent. Standard: [`spec/engineering.md` § Changing existing code](spec/engineering.md#changing-existing-code).

- Legacy UI is frozen: it gets bug fixes only, and new UI goes into the new tree, which never imports legacy UI (the boundaries check holds that: [`spec/ui/cutover.md` § The fence](spec/ui/cutover.md#the-fence)). The roots still run some legacy code ([§ The new tree's own root](spec/ui/cutover.md#the-new-trees-own-root) lists what); never extend, copy or cite the rest.
- Before extending code, confirm it has real consumers. A definition or an `index.ts` re-export is not a caller, and building on an orphan doubles the debt.
- Never silently work around orphaned, superseded, or contradictory code. Fix it inline when it's inside your change's blast radius, otherwise file it per `file-follow-up`; either way, flag it in the response and PR body. Blast radius decides, not diff radius: "out of scope" and "pre-existing" are not verdicts on a defect.
- A small copy of a helper, rule or constant on your change's surfaces (roughly under 100 changed lines to consolidate) is consolidated in that PR, not filed. File it instead when it's large, sits outside those surfaces, would edit a screen another open PR is changing heavily, or is an auth, RLS or billing rule, which is never a drive-by.
- When the existing shape is wrong, rebuild rather than patch around it: a much larger diff is an acceptable price, and age is not evidence of correctness. Say so when you think a shape is wrong, even one you were asked for, because slop nobody challenges becomes the standard. A rebuild too large for one reviewable change becomes an ordered series, each step independently valuable and revertable.
- A replacement deletes what it replaces in the same change: no old path kept behind a switch or a flag, no "kept until cutover" copy, because git has the history. A one-off job's workflow, scripts and runbook go once it has run. Only a documented migration window justifies keeping both, and "we might need it later" is not one.
- When an audit or implementation turns up debt, name it in the response and the PR body, one line per item with its issue number.

## Project overview

Turborepo + npm workspaces: 5 apps, 13 shared packages. Product and architecture: `spec/`. Developer guides: [`docs/guides/`](docs/guides/README.md). Documentation map: [`docs/README.md`](docs/README.md).

## Branch model

`main` is the only long-lived branch and the base of every PR that isn't stacked on another open one ([§ Stacked pull requests](#stacked-pull-requests)). Every merge deploys to staging; direct pushes are blocked. Production deploys by dispatching the **Deploy production** workflow with a commit SHA, which refuses any commit that isn't an ancestor of `main` with green CI. There is no `production` branch. Details: `CONTRIBUTING.md`; deploy architecture: [`docs/ops/deployment/`](docs/ops/deployment/).

## Starting the dev environment

- **Cloud (Claude Code web):** the session-start hook starts Docker, local Supabase and the package build in the background and says which marker to wait for (`.cloud-sandbox-up.done`, or stop on `.cloud-sandbox-up.failed`). Then boot the API with `npm run start:dev -w apps/api`. Troubleshooting: [`CLOUD_SANDBOX.md`](docs/internal/environment/CLOUD_SANDBOX.md).
- **Laptop / WSL / Linux:** [`LOCAL_DEV.md`](docs/internal/environment/LOCAL_DEV.md) ([§ Ports and URLs](docs/internal/environment/LOCAL_DEV.md#ports-and-urls)).

## Lint, test, build, type-check

| Step | Command |
| ---- | ------- |
| Lint | `npm run lint` / `npm run lint:api` (read-only); `npm run check:ui-rules` proves the UI rules in `packages/eslint-config/ui-rules.js` still fire, and checks the new tree's CSS |
| Lint autofix | `npm run lint:api:fix`, the only lint script that writes; see [`CONTRIBUTING.md` § Linting, types, and tests](CONTRIBUTING.md#linting-types-and-tests) |
| Tests | `npm run test -w apps/api` |
| Build | `npm run build` |
| Types | `npm run check-types` (for the API, specs included: [what it runs](docs/ci-cd/agent-infra.md#typescript-7-is-native-tsc-plus-a-typescript-6-compiler-api)) |
| API compile | `npm run build -w apps/api` (matches the API image's `Dockerfile` builder) |
| API image | `docker build -f apps/api/Dockerfile .` (CI job `api-docker-build`) |
| API contract | `npm run check:api-contract` |
| Doc links | `npm run check:links` (links and heading anchors); run `npm run install:lychee` first |
| Migrations | `npm run check:migration-safety` |
| Boundaries | `npm run check:dep-cruiser`, a required gate; `npm run check:dep-cruiser:rules` proves its rules still fire. `scripts/dependency-cruiser-known-violations.json` grandfathers pre-existing violations and only shrinks: read it to tell whether a violation is yours, and don't re-record it to pass ([why](docs/ci-cd/quality-gates.md#the-baseline)) |
| Duplication | `npm run check:duplication`, a local report, not a gate ([why](docs/ci-cd/quality-gates.md#jscpd--duplicate-detection)) |
| Dead code | `npm run check:knip`, advisory: unused files, exports and dependencies. Every exception in [`knip.jsonc`](knip.jsonc) carries its reason |
| API breaking changes | `npm run check:api-breaking:shipped` blocks against every shipped mobile build; `npm run check:api-breaking -- --base origin/main` is advisory. Run `bash scripts/install-oasdiff.sh` first |
| Coverage | `npm run test:cov`, a measurement, not a gate |

Gate postures: [`quality-gates.md`](docs/ci-cd/quality-gates.md). Testing detail: the `testing` skill.

## Skills and subagents

Read the matching skill before deep work. The session lists every skill in [`.claude/skills/`](.claude/skills/) and every role in [`.claude/agents/`](.claude/agents/) with its trigger, so they are not listed here. Where an agent type isn't available, run a general-purpose agent with the agent file's body as its prompt.

Long sessions degrade. Offer `/handoff` when context is filling or a task is ending, written as orientation for the next session, not instructions.

## Gotchas

When the user gives you a durable environment hint or tool workaround not documented elsewhere, add a bullet here.

- The API loads `.env.local`, then `.env`. Prefer `npm run dev:api`, which injects Infisical.
- Local Supabase keys: `npm run -s supabase -- status -o env`. Without a linked project ref, `npm run supabase -- db push --local` (idempotent). `npm run supabase --` is the repo's pinned CLI; bare `npx supabase` is whatever `latest` is that day.
- Create a migration with `npm run migration:new -- <name>`. Never hand-pick a version, and never add to the shared promotion log or rollback playbook. When `main` gets a newer migration first, the order check says how to renumber.
- After a controller or DTO change, regenerate the contract: `npm run openapi:export -w apps/api && npm run generate -w packages/api-sdk`. Merge `main` with `npm run merge:main`, never `git merge` ([how](docs/ci-cd/pr-babysitting.md#merging-main-into-a-pr-npm-run-mergemain)).
- Mobile runs in Expo Go, which a headless VM can't host.
- React is pinned to exactly `19.2.3` at six sites: `apps/console`, `apps/landing`, `apps/mobile`, `apps/web`, `packages/hooks`, and the root `overrides`. Never widen it to a caret. React Native 0.86.2 bundles `react-native-renderer` 19.2.3, which requires exact equality with `react` at runtime, but its caret peer range lets npm hoist a newer React silently; `apps/mobile` then dies on first render ("Invalid hook call" / "Incompatible React versions"), and CI doesn't catch it. Move the pin in lockstep across all six sites with each Expo SDK bump (target in `expo/bundledNativeModules.json`).
- TypeScript 7 is two packages. `@typescript/native` is `npm:typescript@7.0.2` and provides `tsc`. `typescript` is `npm:@typescript/typescript6@6.0.2`, a wrapper whose compiler API (`tsc6`, `createProgram`) reports 6.0.3 via `@typescript/old`, pinned in root `overrides`. Flattening `typescript` to 7 breaks `nest build`, `typescript-eslint` (peer `<6.1.0`), and `ts-jest` (peer `<7`). Details: [`agent-infra.md`](docs/ci-cd/agent-infra.md) § TypeScript 7.
- An Expo SDK bump re-resolves only the Expo, React and Metro lockfile entries. Never `rm -rf node_modules package-lock.json && npm install`: it breaks every other platform's install while CI stays green ([`security-fixes.md` § Do not "fix" this with a full lockfile rebuild](docs/security/security-fixes.md#do-not-fix-this-with-a-full-lockfile-rebuild), [§ Expo SDK 57 upgrade](docs/security/security-fixes.md#expo-sdk-57-upgrade-289)).
- `jsdom` lives in the root `devDependencies`: Vitest resolves its `jsdom` environment from its own hoisted root install, so a workspace-level copy is invisible to it. Likewise, a workspace declares what it imports, because a package found only through hoisting gets nested by the next re-resolution.
- Never `pkill -f` or `pgrep -f` a pattern from Bash: it also matches the calling shell's own command line, so the kill takes out the shell running it. Kill by explicit PID.

## Claude Code web sandbox

Claude Code (web and CLI) is the agent harness this repo configures. Bringup is under [Starting the dev environment](#starting-the-dev-environment); sandbox detail: [`CLOUD_SANDBOX.md`](docs/internal/environment/CLOUD_SANDBOX.md); local-only `.env.local` and SWC notes: [`LOCAL_DEV.md`](docs/internal/environment/LOCAL_DEV.md).

- **Review gate:** `/diff-review` runs once, before the PR opens; [`.githooks/pre-push`](.githooks/pre-push) enforces it on a branch's **first** push only, so don't run one for a later push. `git push --no-verify` is the bypass, a judgment call: use it when a review would buy nothing (a WIP or parking push with no PR, a first push of only a merge of `main` or an already-reviewed branch, a docs-only or trivial change Paul asked to skip), never for the first push of real work about to become a PR. Say in chat, and in the PR, that the gate was bypassed and why. A branch whose first push bypassed the gate still owes its one review before its PR opens. An unattended routine never bypasses.
- Pull requests on `stitch/…` branches belong to Paul's Stitch review project in Claude, which reviews, fixes and queues each one; no other session touches them ([`stitch.md`](docs/ci-cd/stitch.md), [`stitch-loop`](.claude/skills/stitch-loop/SKILL.md)).
- **Branch protection:** a session neither reads nor applies it, and admin credentials don't bypass it. Judge it by behaviour (a queued PR's checks on `gh-readonly-queue/main/...`, a deploy waiting for approval) or ask Paul; `npm run configure:branch-protection:verify` is laptop-only ([GitHub access policy](docs/ci-cd/agent-infra.md#github-access-policy)).

## Autonomous PR lifecycle (cloud sessions)

A task is done when its PR is green and review-clean, not when the code is pushed. The full steps, CI triage and wakes: [`pr-babysitting.md` § The pull request lifecycle](docs/ci-cd/pr-babysitting.md#the-pull-request-lifecycle).

- Open a PR against `main` (or the PR you stack on) without being asked, subscribe with `subscribe_pr_activity`, and babysit it until green and review-clean.
- Stop when it is green and review-clean and queued (then unsubscribe), when what's left is out of scope (file an issue, report, stop), or when the user says stop. Queued is not merged: a failed queue run drops it, and `CI wake` says so on the PR.
- A PR that changes what members see or can do carries its What's new line as its own file in [`packages/validation/release-notes/`](packages/validation/release-notes/README.md), never an edit to the notes list.
- A PR that changes `apps/web/frapp/**` or `apps/mobile/frapp/**` fills the "How it ran" section of [`.github/pull_request_template.md`](.github/pull_request_template.md).
- Triage a CI failure before fixing it: a job that died before its first repo step is Actions infra, so re-run it, don't patch. `CI wake` silence doesn't mean green.
- A clean PR that is only behind `main` is left as it is. Merge `main` (with `npm run merge:main`) when a `PR base sync` comment or a conflict asks.
- Queue your own PR once its checks are green, its review threads are settled, it has no conflict and its base is `main`: `gh api -X PUT repos/frapplive/Frapp/pulls/<n>/ccr/auto_merge -f merge_method=squash`, or `gh api -X PUT repos/frapplive/Frapp/pulls/<n>/merge-async` if that is refused. If both are refused, say so and stop.
- Never queue a PR that, or whose issue, carries `parked` (the owner's hold): check the labels yourself, because the required check refuses only a held PR whose hold it can see ([`routines.md` § Label roster](docs/ci-cd/routines.md#label-roster)).
- Never queue or merge anyone else's PR (Stitch's are the one exception: [`stitch.md` § Rules for sessions](docs/ci-cd/stitch.md#rules-for-sessions)), never go around the queue or a failing check, and never merge by hand. Deploying to production stays Paul's.
- Two tries, then eyes: when two shipped fixes for the same bug haven't fixed it, stop, say so, and wait until someone has watched it happen on a real phone or the emulator run before a third. A web bug you can watch yourself: reproduce it in a browser first.
- No PR size cap: a PR is as big as the whole job, including the debt in its blast radius. Split only when part collides with a different open PR or must merge first. Give a size estimate in the plan or body.
- Before branching, list the open PRs and check whether any touches your screen: its page, its DTO and service, or its spec section. When one does, stack on it, or add to it if it's yours; go parallel only when the overlap is small. Say which in chat.

### Stacked pull requests

Base the PR on the open PR's branch and begin its body with `Stacked on #N`. Only the PR whose base is `main` is queued. When the PR below merges, run `npm run merge:main`, push, let CI go green, then queue. Never force-push a branch that isn't yours. The full steps: [`pr-babysitting.md` § Stacked pull requests](docs/ci-cd/pr-babysitting.md#stacked-pull-requests).
