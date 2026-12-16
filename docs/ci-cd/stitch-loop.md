# Stitch Loop: how its pull requests reach `main`

Facts and rules for the pull requests Google's Stitch Loop opens on this repo. The short rule is in [`AGENTS.md` § Pull requests from Stitch Loop](../../AGENTS.md#pull-requests-from-stitch-loop). The trial started 2026-12-11 (Paul); the product is labelled an experiment, so re-check a fact here against Stitch's own docs before relying on it.

## What Stitch Loop is here

Stitch Loop is a hosted agent that reads the repo, lists suggestions under "loops" (a loop is a standing goal such as code health or performance), and turns a suggestion into a pull request when the owner presses Start on it. Its pull requests come from `google-labs-stitch[bot]` on `stitch/…` branches, with no issue, no `Asked by:` line and no `/diff-review` behind them.

It is not one of this repo's sessions: it has no console check-in, reads none of the tracker, and nothing in [`AGENTS.md`](../../AGENTS.md) reaches it unless its own configuration carries it. The console's agent door stays closed to it; the console calls Stitch, never the reverse ([#7759](https://github.com/frapplive/Frapp/issues/7759)).

What it does by itself, and how we know:

| Fact | Source |
| --- | --- |
| Runs tests, lint and a build in its own machine before opening a pull request, and lists them in the body | Stitch's "Run tasks" doc; its pull request bodies, 2026-12-11 |
| Pushes a fix when a check on its pull request fails, up to three tries | Stitch's "Run tasks" doc |
| Answers a pull request comment only when the commenter has write access to the repo | Stitch's docs; observed on every review comment, 2026-12-11 |
| Cannot push to a branch while its pull request is in the merge queue | Observed on #7745, 2026-12-11 |
| Loops run independently of each other, so two loops can open pull requests on the same files | Stitch's "How loops run" doc; 15 pull requests in 41 minutes on 2026-12-11, several on the same files |
| Reads the workspace skill below when it writes code | Observed 2026-12-12: #7791 and #7793, the first two pull requests opened after the skill was saved, both begin with `Lane: Fast` and carry its self-review section. Stitch's docs don't say how a skill reaches a coding task, so the `Lane:` line stays the check: a body that does not begin with one did not read it, and the [Stitch rules check](#the-stitch-rules-check) fails it |
| Closing a queued pull request removes it from the merge queue, and reopening restores the pull request without its queue entry; converting it to draft alone did not remove it (still queued 58 seconds later). A session can therefore take a pull request out of the queue by closing and reopening it, and does so only on the owner's word | Observed on #7816 and #7832, 2026-12-13 |

## Working with Stitch pull requests

The short rule is in [`AGENTS.md` § Pull requests from Stitch Loop](../../AGENTS.md#pull-requests-from-stitch-loop). This is its full text and history, moved word for word from `AGENTS.md` (#8125).

Since 2026-12-11 Paul is trying Google's Stitch Loop, a hosted agent that opens pull requests from `google-labs-stitch[bot]` on `stitch/…` branches when he presses Start on one of its suggestions. It is not a session: it reads no issue, runs no `/diff-review`, and follows only the rules pasted into its own workspace. Lanes by path and the console review workflow live in [`stitch-review.md`](stitch-review.md); how its rules are kept, its pace and what is known about how it behaves live in [`stitch-loop.md`](stitch-loop.md).

- Never push to a `stitch/…` branch. Ask for a change in a comment on its pull request; it answers a commenter who has write access with a fix commit.
- A Stitch pull request has no session to queue it. The review runs from the console's Work page ([`stitch-review.md`](stitch-review.md)); the session Paul asks to look after Stitch's pull requests reads each verdict and queues a pull request once the console's review is `clean` at its current head, or once that review asked for changes and the session has read that the later pushes make only those changes; a push that does more gets a new console review. Either way its checks are green and it carries no `parked` label (Paul, 2026-12-11: "start merging whichever PRs look good"). No other session queues one.
  - Confirmed 2026-12-13 by Paul: the console's review counts as the review; the reviewing session still queues. A fix round that only makes the changes the review asked for is read by that session and needs no second console review.
- Review before queueing: a queued pull request can't be fixed while in the queue, because Stitch can't push to a queued branch, and taking one out of the queue (by closing and reopening it) happens only on the owner's word ([`stitch-loop.md`](stitch-loop.md)).
- A Stitch change that alters who may do what (a guard, a role check, a cache on either) is not merged from Stitch whatever its lane. Pass its finding to the issue that owns the area ([`stitch-review.md` § The lanes](stitch-review.md#the-lanes)).

## The rules Stitch is given

Stitch's workspace has a Skills tab. The skill `frapp-pull-request-rules`, attached to every loop, carries this repo's rules for a pull request. Its text is kept under version control in [`stitch-skill-frapp-pull-request-rules.md`](stitch-skill-frapp-pull-request-rules.md): change the rules there, in a pull request, then paste the file into the skill in Stitch (Skills, the skill, Edit). Nothing syncs the two, so a change made only in Stitch is lost to the repo and one made only here never reaches Stitch.

The skill restates commands and paths that `AGENTS.md` and the skills in `.claude/skills/` own, because Stitch cannot follow a link into a session's context. When one of those changes, the skill file changes in the same pull request.

A loop's goal can't be edited: changing it replaces the loop and discards its open suggestions. So what a loop should weigh also goes in a skill, attached to that loop alone. There is one so far, `feature-adoption-judgment` on the feature adoption loop, kept in [`stitch-skill-feature-adoption-judgment.md`](stitch-skill-feature-adoption-judgment.md) under the same paste-by-hand rule. It has the loop judge whether a feature deserves more use before suggesting ways to promote it (Paul, 2026-12-11: "not every feature needs to be used, so I don't want to promote bad features too much"). Whether a skill changes what a loop suggests, as it does what a coding task writes, is not verified: the check is that loop's next suggestions.

## Lanes

Every Stitch pull request states its lane on the first line of its body. The lane is decided by the paths it touches, and the strictest path wins. [`apps/console/src/stitch-lanes.ts`](../../apps/console/src/stitch-lanes.ts) owns which path takes which lane: the console's lane chip and the [Stitch rules check](#the-stitch-rules-check) both import it, and [`stitch-review.md` § The lanes](stitch-review.md#the-lanes) lists its globs.

| Lane | Paths | Review before it is queued |
| --- | --- | --- |
| Fast | docs, tests only, workflow pins | One pass by one reviewer |
| Core | everything the other two don't name: shared packages and hooks (`packages/chat-core` among them), API services, `apps/console` | A full review ([`diff-finder`](../../.claude/agents/diff-finder.md)), the main finding checked in the code by whoever posts it |
| Hold | guards, access, role and rank checks, the database (`supabase/`, SQL, the migration ledger), billing and subscriptions, deploy and release workflows and the shared actions, legacy screens, the new tree (`apps/web/frapp`, `apps/mobile/frapp`, `spec/ui`) and the landing site | The Core review, plus a statement of what a member could see change; a fix round is re-read before queueing |

A cache on a permission check, or anything else that changes who may do what, is not taken from Stitch at all: its finding is passed to the issue that owns that area and built by a session there. [`stitch-review.md` § The lanes](stitch-review.md#the-lanes) and the console still describe Hold as never merged, and [#7789](https://github.com/frapplive/Frapp/issues/7789) tracks bringing them in line.

## The Stitch rules check

A rule Stitch is only told in its skill is one it may skip; a rule written as a failing check with one sentence saying what to change is one it can repair by itself, since it pushes a fix when a check on its pull request fails. So three of the skill's rules are also a check, `Stitch rules` ([#7774](https://github.com/frapplive/Frapp/issues/7774)). The rules themselves, in code: [`scripts/ci/stitch-rules.mjs`](../../scripts/ci/stitch-rules.mjs), whose header owns them.

1. **Lane.** The body's first line is `Lane: Fast`, `Lane: Core` or `Lane: Hold` (its second line, when the first is `Stacked on #N`), or a commit message of the pull request has a `Lane:` line, for when Stitch can't edit a body. The strictest lane stated counts, and it is not lower than the lane its paths take.
2. **Overlap.** No file it changes is also changed by an open pull request opened before it (one from this repository's own branches, not a draft), unless that one is in the stack it sits on: its base is that pull request's branch, or the branch of one further down the same stack, and its body begins `Stacked on #N` naming the nearest. The earlier pull request wins: only the later one goes red, and it clears itself by waiting for the earlier one to merge, then `npm run merge:main` and a push. Files `npm run merge:main` settles by itself don't count: the generated contract, `index.ts` barrels and What's new lines. The lockfile counts, because merge:main stops on a lockfile conflict.
3. **Spec.** When it changes non-test code under `apps/api/src` or `packages/` and its body says `Spec impact: None` or `Docs impact: None`, every page under `spec/` or `docs/` that mentions a name it changes (a function or method on a changed line or in a hunk's header, a type or class declared on a changed line, or the file's stem) is changed by it or named in its body (or on a `Spec checked: <path>` line in one of its commit messages). Every such page is named in one run. Only names that point at code count: camelCase, or a stem joined by a hyphen or a dot (`request-reads`), never a plain word. ADRs and the histories (`docs/ops/database/`, the rollback playbook, the performance reports) are not read: a change never makes a record stale. Naming a page is a one-line fix that says "I read it and it still holds".

How it runs. [`stitch-rules.yml`](../../.github/workflows/stitch-rules.yml) follows PR base guard (`workflow_run`), which runs on every pull request for opened, reopened, synchronize and edited, so a push or a body edit re-runs it. It runs only for a head branch under `stitch/` in this repository, checks out `main` (never the pull request's code), installs nothing, and posts its verdict as a check run named `Stitch rules` on the pull request's head, every failure at once, each one sentence. A pull request that isn't Stitch's shows no row for it at all. It always runs from `main`'s copy, so a Stitch branch can't change its own rules, and a change to the check takes effect only once it merges.

Posture: **advisory** ([`quality-gates.md`](quality-gates.md)). It is not in the required roster and never runs in the merge queue. Whether Stitch fixes a red check that isn't required, or one posted through the Checks API rather than as a workflow job, is still to be proven on a live pull request ([#7774](https://github.com/frapplive/Frapp/issues/7774)). If it doesn't, making the check required is Paul's call, and it then needs a `merge_group` pass first.

Changing a rule. Change `stitch-rules.mjs` and its tests, and the skill file's wording of the rule and its fix, in one pull request; then paste the skill into Stitch. A lane glob changes in `stitch-lanes.ts`, and a test fails until the skill file and `stitch-review.md` list it under the same lane, and list no glob the module doesn't have.

To see what it would say on any pull request without posting anything: `STITCH_RULES_DRY_RUN=1 PULL_NUMBER=<n> GITHUB_REPOSITORY=frapplive/Frapp GITHUB_TOKEN=$(gh auth token) node scripts/ci/stitch-rules.mjs`.

## Pace

At most four Stitch pull requests are open at once, one per area (an area is the screen definition in [`AGENTS.md` § Autonomous PR lifecycle](../../AGENTS.md#autonomous-pr-lifecycle-cloud-sessions)). A pull request opens only when the owner presses Start on a suggestion, so the limit is his to keep until the console keeps it ([#7759](https://github.com/frapplive/Frapp/issues/7759)). The reason is the same as for sessions: pull requests on the same files re-conflict after every merge.

## Review

Console reviews run from the Work page's Stitch section ([#7758](https://github.com/frapplive/Frapp/issues/7758)): [`stitch-review.md` § How it runs: the Stitch section of Work](stitch-review.md#how-it-runs-the-stitch-section-of-work) owns the review workflow and the console's current Hold flow ([#7789](https://github.com/frapplive/Frapp/issues/7789)), and [`AGENTS.md` § Pull requests from Stitch Loop](../../AGENTS.md#pull-requests-from-stitch-loop) owns who queues a cleared pull request (the review session itself never queues or merges; the session Paul asks to look after Stitch's pull requests queues it once cleared, or Paul merges it from the Work page). Review before queueing: Stitch cannot push to a queued branch, and taking a pull request out of the queue (by closing and reopening it, per the facts table above) happens only on the owner's word. When `main` itself is red, Stitch tends to fix the unrelated failure inside each open pull request with different wording, causing conflicts once the first merges; the workspace skill tells it to open one separate pull request instead.
