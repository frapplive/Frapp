# AGENTS.md

Operating guide for agents and developers in this repo. Machines, Infisical and ports: [`LOCAL_DEV.md`](docs/internal/environment/LOCAL_DEV.md). CI, deploys, GitHub access policy and Infisical syncs: [`agent-infra.md`](docs/ci-cd/agent-infra.md). Task playbooks: [Skills and subagents](#skills-and-subagents).

This file loads into every session, so it keeps only what the code can't tell you, each rule in one short line, and points to the doc that owns the detail. Who decided each rule, when, and in their own words: [`docs/internal/decisions.md`](docs/internal/decisions.md). Read it before you change a rule here.
Judgment over rules: the principles are [`spec/engineering.md`](spec/engineering.md) and [`ui-development` § Heuristics](.claude/skills/ui-development/SKILL.md#heuristics). Where a case isn't covered, follow them.

## Operating mindset

- Be proactive on internal repo work. Confirm before external or public actions.
- Four people run chats here, each under their own GitHub account: Paul (owner, `pdcarlson`), Shawn, Winston and Evan. "The user" is whoever runs this chat; `get_me` tells you. Shawn, Winston and Evan work in their own chats, not through the coordinator's board. Evan's domain is the user experience: hands-on testing, real use and real-world feedback.
- Paul merges everything, and reviews every PR before it merges, except two bot PRs that merge themselves (the What's new fold and Deploy production's shipped-builds record). A session queues its own PR: [§ Autonomous PR lifecycle](#autonomous-pr-lifecycle-cloud-sessions).
- Only Paul decides production, a credential, a provider dashboard, and shipping around an unmet acceptance criterion. Another user's answer never settles one: in their chat it is filed per [`file-follow-up`](.claude/skills/file-follow-up/SKILL.md) for Paul.
- Anyone's own ideas, UI changes above all, need no sign-off before building; Paul reviews the PR. What goes to him first: [§ ADR discipline](#adr-discipline).
- A UI change starts from how comparable apps people already use handle the same thing, names them in its PR, and follows [`ui-development`](.claude/skills/ui-development/SKILL.md) (the rulebook, the self-review, and [§ Proposing a UI change](.claude/skills/ui-development/SKILL.md#proposing-a-ui-change)).
- When the user has steps to carry out by hand, give the exact command, the exact setting or secret name (never its value), and what they'll see when it worked. A long sequence tends to get half-done, so walking it one step at a time is often better; judge by its length and the user. A one-shot delivery with no next turn (an end-of-run report, a `[human]` issue body) carries every step; [`file-follow-up`](.claude/skills/file-follow-up/SKILL.md) governs that case.
- Verify a command against the tool (its `--help`, or the installed version's manifest), not against this repo's docs: nothing in CI runs a documented command, so a stale one stays stale. Say which claims you verified and which you derived.
- To ask Paul to decide something with moving parts, or walk him through one, publish a page with real diagrams as a private Claude artifact and link it in chat and the PR. A plain pick between options needs none; an unattended run publishes none. Paul can't open a page from another user's chat unless they share it with him, so their UI PRs link a shared before/after page of the real screens and carry its substance in the body.
- A question for the user usually reads best last, with your recommendation; AskUserQuestion suits a pick between options. An unattended run carries it to its end-of-run report instead of blocking.
- Delegate sizeable, independent, reading-heavy work (a broad search, a separate research thread, a self-contained chunk) to parallel subagents, which keeps it out of your context. Do small lookups, and checks of your own work, yourself. The exception is an independent role from `.claude/agents/` where a procedure calls for one (see [Skills and subagents](#skills-and-subagents)).
- Size fan-outs and set subagent effort yourself, by what the work needs; costs and mechanics: [`multi-agent`](.claude/skills/multi-agent/SKILL.md).
- Where the session has the suggested-task tool, follow-ups, walkthroughs and research go to the user as cards; without it, a session with `create_session` starts the chat once the user says go; without either, offer `/handoff`. An unattended run starts none. How, and how to keep a chain moving: [`handoff`](.claude/skills/handoff/SKILL.md). A card never replaces filing ([§ Work tracking](#work-tracking)), except that a research card files its own issue once the work is defined. A walkthrough goes only to a user who can do its steps; an owner-only action is filed for Paul.
- Whether, when and how many cards to queue is your call: weigh what this chat is for (one supervising a track delegates the doing; one building a change stays on it), how much context it has left, whether the work is separable from this branch and actionable yet, and whether it's small enough to just do here.
- If the cloud-sandbox stack fails to come up, stop and tell the user exactly what to change in this session's Claude Code web environment settings: it can't be fixed from inside, and a workaround hides it. Trust the sentinel over the log ([`CLOUD_SANDBOX.md` § When bringup fails](docs/internal/environment/CLOUD_SANDBOX.md#when-bringup-fails--stop-and-report)). The one exception: a sentinel reading `(dependencies)` means only `node_modules` is unusable, so run `npm ci`, then `npx turbo run build --filter='./packages/*'`, and report only if `npm ci` can't reach the registry.

## Credentials and secrets

- Never print a secret value. The Infisical names are `INFISICAL_SERVICE_TOKEN` / `INFISICAL_PROJECT_ID` (not `INFISICAL_API_KEY`).
- Hosted sessions may carry provider credentials and sandbox vars ([`AGENT_CREDENTIALS.md`](docs/internal/environment/AGENT_CREDENTIALS.md)); a laptop needs none. When they exist, gather runtime truth (CI, deploys, schema, secret presence) before proposing a change.
- GitHub goes through whatever the harness gives the session, with no repo rule on top; a setting it can't read is judged by behaviour or asked of Paul ([GitHub access policy](docs/ci-cd/agent-infra.md#github-access-policy)).
- Vercel and Supabase are read through their MCP connectors, not a key. Google Cloud has neither: the API's revisions and logs are read in a deploy's Actions run or by Paul ([`infrastructure-research`](.claude/skills/infrastructure-research/SKILL.md)). A sandbox reaches Infisical only with `app.infisical.com` on its allowlist; without it, use the generated `.env.local` and `npm run -s supabase -- status -o env`.
- App secrets live in Infisical (project ID in `.infisical.json`), listed in [`ENV_REFERENCE.md`](docs/internal/environment/ENV_REFERENCE.md) (there is no `.env.example`) and [`SECRETS_MANAGEMENT.md`](docs/internal/environment/SECRETS_MANAGEMENT.md). Names carry no `_STAGING` / `_PRODUCTION` suffix; values differ per environment.
- **An app secret that reaches Google Cloud or Vercel is changed in Infisical, never on the platform:** Infisical's syncs push it there ([§ 5](docs/internal/environment/SECRETS_MANAGEMENT.md#5-configure-secret-syncs)). Never tell anyone to edit such a value in Secret Manager or Vercel.
- A wrong or rejected value there means Infisical holds a wrong value, the provider revoked the credential (a rotation starts at the provider, then Infisical), or the sync failed. Fix it at that source, check the sync, then redeploy: a running service and any inlined `NEXT_PUBLIC_*` value keep the old value until the next deploy. Exceptions: deleting Vercel rows a deleted sync left behind ([§ 5](docs/internal/environment/SECRETS_MANAGEMENT.md#5-configure-secret-syncs)), and [§ Infisical Down](docs/internal/environment/SECRETS_MANAGEMENT.md#infisical-down).
- GitHub environment secrets and mobile EAS values don't live in Infisical at all ([`ENV_REFERENCE.md`](docs/internal/environment/ENV_REFERENCE.md)).
- No placeholder secrets in CI. Local runs use the `dev` environment, with real Stripe test-mode keys and the real Sentry DSN.

## Spec vs code

`spec/` owns intended behavior; code owns current behavior. A disagreement between them is a tracked bug, not a tie to break by whichever you read first: file it, or fix the stale side in the same PR when it's in scope. Don't change a spec to match a bug, or working code to match a superseded spec, without an explicit decision. Before acting on what a doc says, check it against what owns the fact, and fix the doc in the same pass. How: [`DOCUMENTATION_CONVENTIONS.md`](docs/internal/DOCUMENTATION_CONVENTIONS.md).

## ADR discipline

- ADRs, and decisions Paul recorded elsewhere, are Paul's. Shawn, Winston and Evan may build against the product ones (how the app looks, reads and behaves, and trying something new), not this file's process rules (the review gate, who merges, secrets).
- Such a PR names the decision it changes in its issue and body, changes the spec, and leaves Paul's note in place with a line under it: "Changed in #N by <login>, <date>"; on an ADR, "Overridden in #N by <login>, <date>; pending Paul". Paul's merge accepts it; only Paul rewrites an ADR's decision.
- Raise it with Paul first, and build only once he says go, for: pricing and billing; legal or App Store copy; the product name and emblem (ADR-25); security and data deletion; production changes; removing a feature. Raising means filing it per [`file-follow-up`](.claude/skills/file-follow-up/SKILL.md), where it holds in `triage`, and asking the user to pass it to Paul.
- ADRs in [`spec/architecture/adr/`](spec/architecture/adr/README.md) are ordinary docs: fix a statement that's no longer true in place and date the correction; keep the decision and its reasons, including rejected alternatives ([§ What a doc owes a reader](docs/internal/DOCUMENTATION_CONVENTIONS.md#what-a-doc-owes-a-reader)). Never fix one an override note marks.
- ADR numbers and headings are cited from CI, product code, tests and migrations with nothing validating them: sweep for citations before renaming one ([§ When a doc turns out to be wrong](docs/internal/DOCUMENTATION_CONVENTIONS.md#when-a-doc-turns-out-to-be-wrong)).
- A rule graduates into this file only when it is recurring, still true, and not derivable from the code. Incident narration stays in the ADR; the dated ruling behind a line here goes to [`decisions.md`](docs/internal/decisions.md).

## Documentation discipline

No gate requires a doc edit. The one that used to could only see that some doc moved, so it rewarded parking an unowned paragraph in the nearest file. Judge instead:

- Change a documented fact where it lives. The placement map in [`DOCUMENTATION_CONVENTIONS.md`](docs/internal/DOCUMENTATION_CONVENTIONS.md) says where; developer guides live in [`docs/guides/`](docs/guides/README.md).
- One canonical place per fact; everywhere else links to it, because a second statement drifts.
- Most changes touch no documented fact and need no doc edit.
- Never add a stray file, or a section to a doc whose subject it doesn't match, to make a change look documented. An unowned claim in a canonical doc is worse than none, because the next reader believes it.

The doc CI checks block no merge, and nothing checks that a claim is true: [`docs-ci.md` § What runs](docs/ci-cd/docs-ci.md#what-runs).

## Work tracking

- Work lives in GitHub Issues on this repo, never in a scratch file. Work someone asks for in a chat gets an issue naming who asked, filed with or before its PR, under its epic ([`file-follow-up`](.claude/skills/file-follow-up/SKILL.md)). Linear is retired: don't write to it or restore `LINEAR_API_KEY`.
- Open every issue with `triage`, except one filed for what a person asked for in their own chat: Paul's always, and anyone else's when the session judges it ready to build and it needs no decision only Paul can make. That ask is the triage decision, so it goes straight to the Backlog with its priority, and its `Asked by:` line records whose decision it was.
- A `[human]` item is held from `/next` by its title tag, not by `triage`, and sits in the Backlog under the bucket it blocks. `routine-state` issues are infrastructure, not work. `incident` issues are the watchdogs' live alerts, assigned to Paul: `/next` never claims one, and an agent triages and reports on it but never acts on its suggested fix or closes it by hand ([`alert-routing.md` § Escalation](docs/ops/alert-routing.md#escalation)).
- Reach the tracker with the GitHub tools the harness gives the session ([policy](docs/ci-cd/agent-infra.md#github-access-policy)). Setting labels replaces the whole set, so read-modify-write it.
- Where the session has the Frapp console's tools, use them to read the board, file, comment, set a priority, move and close, and call `check_in` when you start, move, are blocked or waiting for review, and stop ([`console`](.claude/skills/console/SKILL.md)). The console files as the person its connection acts for (`whoami`), so file through it when that person is who asked. The GitHub tools stay for what the console has no tool for (pull requests, `/next`'s claims and labels, a `[human]` item's `suggestion` label, sub-issue moves, a duplicate close, and filing work someone else asked for or nobody did) and for when it can't be reached ([`developer-console.md` § The agent door](docs/guides/developer-console.md#the-agent-door)).
- Baseline first: bugs and polish on what already exists come before new features, and a new-feature idea is filed and left in the Backlog unless Paul asks for it to be built. A guide for picking and prioritizing, not a gate.
- Close through the PR that does the work (`Fixes #N`), or directly when an issue is done or obsolete (the console's `close_issue` where the session has it, else `issue_write` with `state_reason`) or a duplicate (`issue_write` with `state_reason: duplicate`, which the console cannot record).
- Board: `triage` → Backlog (no state label; priority expected) → `in-progress` → `in-review` → closed. Epics are parent issues with native sub-issues. Start work with `/next` ([`.claude/commands/next.md`](.claude/commands/next.md)). Policy: [`github-pm.md`](docs/ci-cd/github-pm.md).
- Follow-up outside the current PR is filed per [`file-follow-up`](.claude/skills/file-follow-up/SKILL.md). A human-only blocker is filed and also asked ([§ Filing is necessary but not sufficient](.claude/skills/file-follow-up/SKILL.md#filing-is-necessary-but-not-sufficient--end-the-run-by-asking)), because an issue alone reaches no one.

## Tech debt protocol

The whole UI was rebuilt in a new look in a fenced new tree and switched over on 2026-12-17 (the cutover, epic [#6440](https://github.com/frapplive/Frapp/issues/6440); [`ui-cutover`](.claude/skills/ui-cutover/SKILL.md)); legacy code stays in the repo until the sweep, so treat existing code as possibly dead until checked, not as precedent. Standard: [`spec/engineering.md` § Changing existing code](spec/engineering.md#changing-existing-code).

- Legacy UI is frozen: it gets bug fixes only, and new UI goes into the new tree, which never imports legacy UI ([`ui-cutover` § The fence](.claude/skills/ui-cutover/SKILL.md#the-fence)). Since the flip (#6460) no page routes to legacy, but the roots still run some of it; [`spec/ui/cutover.md` § The new tree's own root](spec/ui/cutover.md#the-new-trees-own-root) lists what. Never extend, copy or cite the rest.
- Before extending code, confirm it has real consumers. A definition or an `index.ts` re-export is not a caller, and building on an orphan doubles the debt.
- Never silently work around orphaned, superseded, or contradictory code. Fix it inline when it's inside your change's blast radius, otherwise file it per `file-follow-up`; either way, flag it in the response and PR body. Blast radius decides, not diff radius: "out of scope" and "pre-existing" are not verdicts on a defect.
- A small copy of a helper, rule or constant on your change's surfaces (roughly under 100 changed lines to consolidate) is consolidated in that PR, not filed. File it instead when it's large, sits outside those surfaces, would edit a screen another open PR is changing heavily, or is an auth, RLS or billing rule, which is never a drive-by.
- When the existing shape is wrong, rebuild rather than patch around it. A much larger diff is an acceptable price for a more correct, consistent system, and the typecheck, test, CI and review gates exist so a change that size can be trusted. Age is not evidence of correctness. A rebuild too large for one reviewable change becomes an ordered series, each step independently valuable and revertable, scoped before you start.
- A cutover deletes what it replaces in the same change, unless there's an explicit reason to keep both (a flag, a documented migration window); "we might need it later" is not one. How: [`ui-cutover` § Cutover deletes what it replaces](.claude/skills/ui-cutover/SKILL.md#cutover-deletes-what-it-replaces).
- The tracker is the only debt list. No `TECH-DEBT.md`: issues already carry status, owner, priority, and close-on-merge.
- When an audit or implementation turns up debt, name it in the response and the PR body, one line per item with its issue number. There's no need to report that none was found.

## Project overview

Turborepo + npm workspaces: 5 apps, 13 shared packages. Product and architecture: `spec/`. Developer guides: [`docs/guides/`](docs/guides/README.md). Documentation map: [`docs/README.md`](docs/README.md).

## Branch model

`main` is the only long-lived branch and the base of every PR that isn't stacked on another open one ([§ Stacked pull requests](#stacked-pull-requests)). Every merge deploys to staging; direct pushes are blocked. Production deploys by dispatching the **Deploy production** workflow with a commit SHA, which refuses any commit that isn't an ancestor of `main` with green CI. There is no `production` branch. Details: `CONTRIBUTING.md`; deploy architecture: [`docs/ops/deployment/`](docs/ops/deployment/).

## Starting the dev environment

- **Cloud (Claude Code web):** `.claude/hooks/session-start.sh` launches `scripts/cloud-sandbox-up.sh` in the background at session start, gated on `/etc/frapp-cloud-sandbox` or `FRAPP_CLOUD_SANDBOX=1`. It starts Docker and local Supabase, writes `apps/api/.env.local` and `apps/web/.env.local`, and builds the workspace packages, so the API boots and `npm run build -w apps/web` works without Infisical. Before using the database or API, wait for `.cloud-sandbox-up.done`, or stop on `.cloud-sandbox-up.failed` (log: `/tmp/cloud-sandbox-up.log`); then boot the API with `npm run start:dev -w apps/api`. Troubleshooting: [`CLOUD_SANDBOX.md`](docs/internal/environment/CLOUD_SANDBOX.md).
- **Laptop / WSL / Linux:** with Docker reachable, `bash scripts/local-dev-setup.sh`, then `npm run infisical -- login` once and `npm run dev:stack` (API + web + landing). Ports and per-app `dev:*` commands: [`LOCAL_DEV.md` § Ports and URLs](docs/internal/environment/LOCAL_DEV.md#ports-and-urls).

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

Read the matching skill before deep work. Skills live in [`.claude/skills/`](.claude/skills/), each at `<name>/SKILL.md` with its own trigger description.

- Building: `api-development`, `ui-development`, `ui-cutover` (the UI cutover: where the new look is defined, the fence, the stages; deleted at its Stage 5), `realtime-resilience`, `testing`.
- Reviewing and verifying: `diff-review` (the pre-push gate; [runbook](docs/ci-cd/ai-code-review-runbook.md)), `audit`, `infrastructure-research`, `live-verification` (deployed staging only, never production). Pull requests Google's Stitch opens skip that gate and are reviewed by lane from the console's Work page: [`stitch-review.md`](docs/ci-cd/stitch-review.md).
- Tracker and sessions: `file-follow-up`, `needs-me`, `handoff`, `coordinator` (a standing chat that routes Paul's input to worker sessions and keeps the shared board), `console` (for a session that has the Frapp console's tools: checking in, the board, and the playbook of lessons agents leave each other), `backlog-grooming` (the console's scheduled grooming job, [`routines.md` § Console jobs](docs/ci-cd/routines.md#console-jobs-moving-the-routines-over)).
- Multi-agent work: `multi-agent` (costs, effort and mechanics for any Workflow or subagent fan-out).
- The three scheduled routines, 1 to 3: `beta-watch`, `board-sweep` (runs `pr-followups`, `issue-curator`, `issue-triage` as phases), `weekly-upkeep` (`hygiene-scan` weekly, `docs-upkeep` on the month's first Wednesday) ([`routines.md`](docs/ci-cd/routines.md)).

Long sessions degrade. Offer `/handoff` when context is filling or a task is ending, written as orientation for the next session, not instructions. Where the session has the suggested-task tool, the offer can be a card ([Operating mindset](#operating-mindset)); where it has `create_session` instead, the handoff starts its own session once the user says go.

Subagent roles in [`.claude/agents/`](.claude/agents/), both read-only, each with its effort pinned in frontmatter. Where the agent type isn't available, run a general-purpose agent with the agent file's body as its prompt.

- [`diff-finder`](.claude/agents/diff-finder.md): reviews a diff from its assigned angles (usually a bundle of two or more) and returns candidate findings with failure scenarios. `/diff-review` launches them through the `frapp-review` workflow, which owns the bundles.
- [`claim-verifier`](.claude/agents/claim-verifier.md): tries to disprove a claim, or a small batch with one verdict each (a review finding, an issue's "already done" or "still blocked", a doc statement, a close-on-proof call) and returns CONFIRMED, PLAUSIBLE, or REFUTED with evidence. Use it where a verdict should come from someone other than the claim's author.

## Gotchas

When the user gives you a durable environment hint or tool workaround not documented elsewhere, add a bullet here.

- The API loads `.env.local`, then `.env`. Prefer `npm run dev:api`, which injects Infisical.
- Local Supabase keys: `npm run -s supabase -- status -o env`. Without a linked project ref, `npm run supabase -- db push --local` (idempotent). `npm run supabase --` is the repo's pinned CLI; bare `npx supabase` is whatever `latest` is that day.
- Create a migration with `npm run migration:new -- <name>`: it writes the SQL, opening with a comment to fill in (what it changes, how to promote and undo it), versioned after everything on `main`. Never hand-pick a version, and never add to the shared promotion log or rollback playbook. When `main` gets a newer migration first (`migration-order` or a duplicate version fails), `npm run migration:renumber` after merging `origin/main` (`npm run merge:main` runs it for you).
- After a controller or DTO change, regenerate the contract: `npm run openapi:export -w apps/api && npm run generate -w packages/api-sdk`. Merge `main` with `npm run merge:main`, not `git merge`: it regenerates a conflicted `openapi.json` or SDK types from the merged source instead of leaving them to you, stages both sides of a conflict where each only added lines for you to read, stops for those and any other conflict until `npm run merge:main -- --continue`, and renumbers your migrations ([how](docs/ci-cd/pr-babysitting.md#merging-main-into-a-pr-npm-run-mergemain)).
- Mobile runs in Expo Go, which a headless VM can't host.
- React is pinned to exactly `19.2.3` at six sites: `apps/console`, `apps/landing`, `apps/mobile`, `apps/web`, `packages/hooks`, and the root `overrides`. Never widen it to a caret. React Native 0.86.2 bundles `react-native-renderer` 19.2.3, which requires exact equality with `react` at runtime, but its caret peer range lets npm hoist a newer React silently; `apps/mobile` then dies on first render ("Invalid hook call" / "Incompatible React versions"), and CI doesn't catch it. Move the pin in lockstep across all six sites with each Expo SDK bump (target in `expo/bundledNativeModules.json`).
- TypeScript 7 is two packages. `@typescript/native` is `npm:typescript@7.0.2` and provides `tsc`. `typescript` is `npm:@typescript/typescript6@6.0.2`, a wrapper whose compiler API (`tsc6`, `createProgram`) reports 6.0.3 via `@typescript/old`, pinned in root `overrides`. Flattening `typescript` to 7 breaks `nest build`, `typescript-eslint` (peer `<6.1.0`), and `ts-jest` (peer `<7`). Details: [`agent-infra.md`](docs/ci-cd/agent-infra.md) § TypeScript 7.
- An Expo SDK bump needs the lockfile re-resolved narrowly. Peer-only deps like `@expo/vector-icons` (`expo-font: ">=14.0.4"`) stay satisfied by the old versions, so a plain `npm install` leaves the previous SDK chain hoisted beside the new one. Prune and re-resolve just the Expo, React and Metro entries, then confirm `node_modules/expo` is the only copy and is the new version. Never `rm -rf node_modules package-lock.json && npm install`: it breaks every other platform's install while CI stays green. Mechanism: [`security-fixes.md` § Do not "fix" this with a full lockfile rebuild](docs/security/security-fixes.md#do-not-fix-this-with-a-full-lockfile-rebuild), and [§ Expo SDK 57 upgrade](docs/security/security-fixes.md#expo-sdk-57-upgrade-289).
- `jsdom` lives in the root `devDependencies`. Vitest resolves its `jsdom` environment from its own hoisted root install, so a workspace-level `jsdom` is invisible to it, and vitest marks the peer optional, so npm never installs it for you. Without the root copy, every `environment: "jsdom"` config and `@vitest-environment jsdom` spec fails with `Cannot find package 'jsdom' imported from .../node_modules/vitest/...`. Likewise, a workspace declares what it imports (renderers declare `@testing-library/react` and `react-dom`), because a package found only through hoisting gets nested by the next re-resolution.
- `Skill(skill: "code-review")` is invocable only when this turn's prompt carries `/code-review` as a whitespace-delimited token; backticks, quotes and trailing punctuation defeat it. `/diff-review` is always invocable and is the pre-push gate. Mechanics: [`ai-code-review-runbook.md`](docs/ci-cd/ai-code-review-runbook.md).
- Branch protection sets `enforce_admins: true`, so admin credentials don't bypass it.
- Never `pkill -f` or `pgrep -f` a pattern from Bash: it also matches the calling shell's own command line, so the kill takes out the shell running it. Kill by explicit PID.

## Claude Code web sandbox

Claude Code (web and CLI) is the agent harness this repo configures. Bringup is under [Starting the dev environment](#starting-the-dev-environment); sandbox detail: [`CLOUD_SANDBOX.md`](docs/internal/environment/CLOUD_SANDBOX.md); local-only `.env.local` and SWC notes: [`LOCAL_DEV.md`](docs/internal/environment/LOCAL_DEV.md).

- **Review gate:** `/diff-review` runs once, before the PR opens. [`.githooks/pre-push`](.githooks/pre-push), installed by the root `prepare` script, requires `.cache/diff-review/<PUSHED_COMMIT_SHA>` on the tip of a branch's **first** push, whoever pushes it; retrying doesn't release it. A later push to a branch the remote already has (a fix, a merge of `main`, a resolved conflict) needs no review and no marker, so don't run `/diff-review` for one. `git push --no-verify` is the gate's bypass, a judgment call: use it when a review would buy nothing (a WIP or parking push with no PR, a first push of only a merge of `main` or an already-reviewed branch, a docs-only or trivial change Paul asked to skip), never for the first push of real work about to become a PR. Say in chat, and in the PR, that the gate was bypassed and why: the hook is local and nothing else records it. A branch whose first push bypassed the gate still owes its one review before its PR opens: the hook won't ask again, so run `/diff-review` on it then, whatever the sentence above says about pushed branches. An unattended routine never bypasses.
- Google's Stitch opens pull requests that never pass through the gate; those are reviewed by lane from the console ([`stitch-review.md`](docs/ci-cd/stitch-review.md)).
- **Tracker and PRs:** GitHub Issues and PRs through the harness's GitHub tools ([Work tracking](#work-tracking)). PRs go against `main`. `.claude/settings.json` sets `doneMeansMerged: true`.
- **Scheduled agents:** Claude scheduled tasks bound to the *Frapp scheduled tasks* session ([`routines.md`](docs/ci-cd/routines.md)).
- **Branch protection:** a session neither reads nor applies it. Judge it by behaviour (a queued PR's checks on `gh-readonly-queue/main/...`, a deploy waiting for approval) or ask Paul; `npm run configure:branch-protection:verify` is laptop-only ([GitHub access policy](docs/ci-cd/agent-infra.md#github-access-policy)).

## Autonomous PR lifecycle (cloud sessions)

A task is done when its PR is green and review-clean, not when the code is pushed. The full steps, CI triage and wakes: [`pr-babysitting.md` § The pull request lifecycle](docs/ci-cd/pr-babysitting.md#the-pull-request-lifecycle).

- Open a PR against `main` (or the PR you stack on) without being asked, subscribe with `subscribe_pr_activity`, and babysit it until green and review-clean.
- Stop when it is green and review-clean and queued (then unsubscribe), when what's left is out of scope (file an issue, report, stop), or when the user says stop. Queued is not merged: a failed queue run drops it, and `CI wake` says so on the PR. A worker running an epic's chain for the coordinator stays subscribed to the PRs its next steps wait on.
- A PR that changes what members see or can do carries its What's new line as its own file in [`packages/validation/release-notes/`](packages/validation/release-notes/README.md), never an edit to the notes list.
- A PR that changes `apps/web/frapp/**` or `apps/mobile/frapp/**` fills the "How it ran" section of [`.github/pull_request_template.md`](.github/pull_request_template.md).
- Triage a CI failure before fixing it: a job that died before its first repo step is Actions infra, so re-run it, don't patch. `CI wake` silence doesn't mean green.
- A clean PR that is only behind `main` is left as it is. Merge `main` (with `npm run merge:main`) when a `PR base sync` comment or a conflict asks.
- Queue your own PR once its checks are green, its review threads are settled, it has no conflict and its base is `main`: `gh api -X PUT repos/frapplive/Frapp/pulls/<n>/ccr/auto_merge -f merge_method=squash`, or `gh api -X PUT repos/frapplive/Frapp/pulls/<n>/merge-async` if that is refused. If both are refused, say so and stop.
- Never queue a PR that, or whose issue, carries `parked` (the owner's hold): check the labels yourself, because the required check refuses only a held PR whose hold it can see ([`routines.md` § Label roster](docs/ci-cd/routines.md#label-roster)).
- Never queue or merge anyone else's PR (Stitch's are the one exception: [§ Pull requests from Stitch Loop](#pull-requests-from-stitch-loop)), never go around the queue or a failing check, and never merge by hand. Deploying to production stays Paul's.
- Scheduled routines follow their own skill's PR rules and don't subscribe ([`routines.md`](docs/ci-cd/routines.md)).
- Two tries, then eyes: when two shipped fixes for the same bug haven't fixed it, stop, say so, and wait until someone has watched it happen on a real phone or the emulator run before a third. A web bug you can watch yourself: reproduce it in a browser first.
- No PR size cap: a PR is as big as the whole job, including the debt in its blast radius. Split only when part collides with a different open PR or must merge first. Give a size estimate in the plan or body.
- Before branching, list the open PRs and check whether any touches your screen: its web page, phone screen, DTO and service, and spec section (a barrel `index.ts` or a generated file doesn't count). When one does, stack on it, or add to it if it's yours; go parallel only when the overlap is small. Say which in chat.
- A `/next` session may hold up to two open PRs ([`next.md`](.claude/commands/next.md) Phase 4 pipelining); every obligation above applies to each.

### Stacked pull requests

- Branch from the open PR's head, base your PR on its branch, and begin the body with `Stacked on #N`; `pr-base-guard.yml` passes that base.
- Only the PR whose base is `main` is queued: a stacked PR runs no CI, and auto-merge would merge it into the branch below.
- When the PR below merges, GitHub retargets yours to `main` without starting CI: run `npm run merge:main` (never a plain `git merge`), push, let CI go green, then queue. Subscribe to the PR below, since its merge is your only wake.
- Never force-push a branch that isn't yours. The full steps, including a lower PR that changes or closes: [`pr-babysitting.md` § Stacked pull requests](docs/ci-cd/pr-babysitting.md#stacked-pull-requests).

### Pull requests from Stitch Loop

- Google's Stitch Loop opens pull requests from `google-labs-stitch[bot]` on `stitch/…` branches. It is not a session and follows only the rules in its own workspace. Lanes and the console review: [`stitch-review.md`](docs/ci-cd/stitch-review.md); the rest: [`stitch-loop.md`](docs/ci-cd/stitch-loop.md).
- Never push to a `stitch/…` branch. Ask for a change in a comment on its pull request; it answers a commenter who has write access with a fix commit.
- Only the session Paul asks to look after Stitch's pull requests queues one: once the console's review is `clean` at its head, or that review asked for changes and the session has read that the later pushes make only those changes (a push that does more gets a new console review); its checks are green; and it carries no `parked` label. Review before queueing.
- A Stitch change that alters who may do what (a guard, a role check, a cache on either) is not merged from Stitch whatever its lane. Pass its finding to the issue that owns the area ([`stitch-review.md` § The lanes](docs/ci-cd/stitch-review.md#the-lanes)).
