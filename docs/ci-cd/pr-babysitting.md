# PR babysitting: wake signals and CI-failure triage

How a session carries its own pull request to merge, what wakes it, and how the bots that touch open pull requests behave. The old text is in Git history at `89bcc2a`.

The short rules, with the queue commands, are in [`AGENTS.md` § Autonomous PR lifecycle](../../AGENTS.md#autonomous-pr-lifecycle-cloud-sessions). This page adds only what they leave out.

## Queueing your own pull request

- Sessions queue their own pull requests (Paul, 2026-12-05, [#6942](https://github.com/frapplive/Frapp/issues/6942)), and check for `parked` first (Paul, 2026-12-07, [#7035](https://github.com/frapplive/Frapp/issues/7035)). Which holds the required check can see: [`routines.md` § Label roster](routines.md#label-roster).
- If both queue commands are refused, say so and stop. On a console start, call `report_gap` too.

## The pull request lifecycle

Scheduled routines don't subscribe. Before a routine ends, it waits for its pull request's checks and fixes a failure its own change caused. A person merges every routine pull request ([`routines.md`](routines.md)).

1. Before branching, list the open pull requests and look for one that touches your screen: its web page, its phone screen, the DTO and service behind it, or its spec section. Stack on it by default ([§ Stacked pull requests](#stacked-pull-requests)). A barrel `index.ts` or a generated file doesn't count, because `npm run merge:main` settles those. Then open the pull request without being asked.
2. Subscribe with `subscribe_pr_activity`. For a wait that [no wake covers](#wake-coverage), `send_later` is allowed ([what to know first](#send_later)).
3. Triage a CI failure before fixing it. A job that died before its first repo step is Actions infrastructure: re-run it, don't patch. An ordinary red run reaches you through the webhook. A failed merge queue run doesn't: `CI wake` comments on the pull request instead. After a code failure in the queue, adding the pull request again fails the same way, so run `npm run merge:main`, reproduce, and fix.
4. Babysit until green. Fix real failures, and address and resolve review threads. A `PR base sync` comment (`<!-- frapp-base-sync -->`) names what to do, usually `npm run merge:main`. A pull request need not be up to date with `main` to merge (Paul, 2026-11-11), so don't merge `main` only because you are behind: it restarts CI for nothing.
5. Once it is green, review-clean and queued, call `unsubscribe_pr_activity` and end (Paul, 2026-11-09), because each later wake re-reads the whole session. If the queue drops it, a fresh session picks it up from the `CI wake` comment. A worker running a coordinator's chain stays subscribed to the pull requests its next steps wait on ([`coordinator` § Chains](../../.claude/skills/coordinator/SKILL.md#chains)).

A `/next` session may hold up to two open pull requests, and all of this applies to each.

There is no line cap (Paul, 2026-12-08, [#7407](https://github.com/frapplive/Frapp/issues/7407)). Never stop, defer or file a fix to stay under a number.

## Stacked pull requests

Overlapping work stacks by default (Paul, 2026-12-06, [#7032](https://github.com/frapplive/Frapp/issues/7032)).

1. Branch from the open pull request's head, use that branch as your base, and begin the body with `Stacked on #N`.
2. Subscribe to the pull request below as well as your own. Its merge event is your only wake, because GitHub retargeting yours to `main` starts no CI and sends nothing.
3. Expect no CI while the base is another branch. Never queue it, merge it or turn on auto-merge while it is stacked: that merges it into the branch below, not into `main`.
4. When the pull request below merges, GitHub deletes its branch and retargets yours to `main`. Run `npm run merge:main`, push, wait for green, then queue. A plain `git merge` can silently put back a line you removed, because `main` holds the lower pull request only as a squash.
5. When the pull request below changes, merge its branch into yours.
6. When it is closed without merging, nothing turns red until your next push. Cherry-pick your own commits onto current `origin/main` and open a new pull request against `main`.

## CI branch filters: a PR runs CI only against main

`ci.yml`, `docs.yml` and `links.yml` run only on a pull request whose base is `main`. GitHub still lets one with another base merge, and shows MERGED, though nothing reached `main`.

- A base must be `main` or the head branch of the open pull request it is stacked on. `pr-base-guard.yml` fails anything else. It isn't a required check, so it warns and doesn't block.
- If one was merged into another branch by mistake, cherry-pick the work onto current `origin/main`, open a new pull request against `main`, and confirm its required checks really run.
- Don't widen the workflows' branch filter to fix this. CI running would still leave the work off `main`, at the cost of the full matrix on every stacked push.

## Wake coverage

| Signal | Wakes you for | Says nothing about |
| --- | --- | --- |
| Webhook (`subscribe_pr_activity`) | CI failure, a check suite going green, comments, reviews, merge or close | cancelled runs, timed-out jobs, merge conflicts, failed queue runs |
| `CI wake` comment (`ci-wake.yml`) | on a pull request run: a deliberate cancellation, a job that reached its `timeout-minutes`, or an infrastructure failure that three attempts didn't clear. On a queue run of CI or `Migration drift gate`: a failure that dropped the pull request from the queue | green runs, ordinary red runs, infrastructure failures it is re-running, superseded runs |
| `PR base sync` comment (`pr-base-sync.yml`) | a conflict with `main`, or migrations it couldn't renumber | a clean pull request that is only behind, and anything it fixed by pushing to your branch |

Silence doesn't mean green, and a wake comment that has gone was cleared by a later verdict. Read the checks. Nothing in the sandbox runs while the session sleeps, so a background poll of GitHub is no substitute.

A queue run red with "The merge queue threw this group out" says nothing about the pull request. The queue rebuilt its groups, and the pull request's new run is the one to read (#8636).

When you change the watchdog (`scripts/ci/ci-wake.mjs`, `ci-wake.yml`):

- It runs from `workflow_run`, which uses the copy on `main`. A change takes effect only after it merges, and its own pull request can't exercise it.
- It deletes and re-posts its comment instead of editing it, because an edit wakes no one.
- A success, a code failure or a requeued run must still clear the old comment, or a stale "cancelled" sits on a green pull request. A skipped or superseded run must leave it, because it says nothing about the current state.
- Keep the cap of three attempts. A re-run fires the workflow again, and GitHub's recursion guard doesn't stop that loop.
- Keep it to a checkout and plain Node, with no `npm ci` and no extra actions, so the outage it reports can't take it down too.

### `send_later`

Allowed for a timed check-in that no wake covers, such as another pull request merging before your next step (Paul, 2026-11-27).

- It may stop at a prompt to the owner, so an unattended run must not depend on it.
- If the prompt goes unanswered, say so once and don't set it again on every wake.
- An allow-list entry doesn't stop the prompt. Don't spend a pull request on one.

A recurring schedule is a scheduled task made with `create_trigger` ([`routines.md`](routines.md)).

## Merging `main` into a PR (`npm run merge:main`)

Use this and never `git merge origin/main`. It merges a stacked branch against the right history, regenerates the API contract instead of merging two exports line by line, and keeps both sides where both only added lines.

1. Commit or stash your changes to tracked files; it refuses otherwise. Run `npm run merge:main`. Another base is `npm run merge:main -- --base <ref>`.
2. If it stops, it lists the files. Resolve each conflict, and read each file it kept both sides of, because that can be valid and still wrong. `git add` them, then run `npm run merge:main -- --continue`. Don't use `git commit`, or the contract stays `main`'s.
3. It may leave migration renames uncommitted. Read them, fix any old version it lists as not rewritten, and commit.
4. Resolve `package-lock.json` yourself; the script leaves it to you.

A branch cut before the script existed merges `origin/main` by hand once.

## Base-branch sync (`scripts/ci/pr-base-sync.mjs`)

On each push to `main` this sweeps up to 20 open pull requests against `main`, least recently updated first.

| Your pull request | What the sweep does |
| --- | --- |
| conflicts with `main` | comments, unless it can settle it (the next two rows) |
| conflicts only in new `apps/mobile/store/shipped-builds.json` entries | merges it and pushes to your branch |
| conflicts only where both sides added lines | keeps both and pushes, unless auto-merge is on or keeping both could be wrong |
| clean, but its migration no longer sorts after `main`'s | renumbers it and pushes, or comments with the command |
| clean, with a red required check | updates the branch, at most once every 3 hours, because the merge may be its fix ([#6576](https://github.com/frapplive/Frapp/issues/6576)) |
| clean and only behind | nothing |

- If your push is refused as non-fast-forward, the sweep pushed to your branch. Run `git pull`, then push.
- The renumber assumes nobody applied your migration to a hosted database by hand.
- `REQUIRE_UP_TO_DATE` in [`required-checks.mjs`](../../scripts/ci/lib/required-checks.mjs) is off on purpose (Paul, 2026-11-11): with it on, every merge restarted CI on every other open pull request. Turning it on brings back the updating of every behind pull request and the one-at-a-time "update slot", which the script's header describes.
- While that flag is off, the sweep neither opens nor closes its alert issue, "PR base sync cannot auto-update PR branches". Close an open one by hand once a sweep pushes again.

### The token

The sweep pushes as a GitHub App, because a push made with `GITHUB_TOKEN` starts no CI and would strand the required checks at "Expected". The workflow mints the token on each run from two secrets in the `automation` GitHub environment: `PR_BASE_SYNC_APP_CLIENT_ID` and `PR_BASE_SYNC_APP_PRIVATE_KEY`.

- The App has Contents read and write and Pull requests read and write, nothing else, and is installed on this repository only.
- To rotate the key: generate a new private key on the App, update `PR_BASE_SYNC_APP_PRIVATE_KEY` in the `automation` environment, then delete the old key on the App. No pull request is needed.
- `_mobile-build.yml` (the shipped-builds record) and `release-notes-fold.yml` (the What's new pull request) mint from the same pair. Narrowing, uninstalling or replacing the App breaks both.
- The mint step has `continue-on-error: true` on purpose, so a missing secret doesn't turn every push to `main` red. The run stays green, so read its log when the sweep stops pushing.

### Why the App is safe on a public repo

The App can write to this public repository, so its key must never sit in a job that runs a stranger's code. It is safe because only `main`'s code runs with the key, the `automation` environment admits only `main`, and no code path pushes to `main` with the token. Never make any of these changes:

1. Add a `pull_request_target` workflow that checks out pull request code.
2. Add a `workflow_run` workflow that carries the key without the guard `head_repository.full_name == github.repository`. A fork can name its own workflow `CI` and fire the event. Keep that guard in `pr-base-sync.yml`.
3. Put event text (a title, branch name or comment body) inside a `run:` block of a workflow that holds secrets.
4. Give the App another repository or another permission.

Nothing `pr-base-sync.mjs` imports may start a process (`child_process`), so a branch name can never reach a shell. `pr-base-sync-workflow.test.mjs` fails on one.

## Recheck after a deploy (`scripts/ci/pr-recheck-after-deploy.mjs`)

When a deploy fails and later recovers, this re-runs the `Migration drift gate` runs that went red meanwhile, on up to 30 open pull requests. It posts no comment.

- It covers that gate only (Paul, 2026-11-24). A re-run keeps the old test merge with `main`, so it can't pick up a fix that landed since. CI that broke because `main` was broken needs `npm run merge:main`.
- A gate that is red because your base is stale needs `npm run merge:main` too.
- A gate that went red with no failed deploy behind it isn't re-run. Push, or re-run it by hand.
