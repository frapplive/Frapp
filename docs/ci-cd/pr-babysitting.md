# PR babysitting: wake signals and CI-failure triage

The rules for a session's own pull request (queueing it, its lifecycle, stacking) in full, then facts for wake signals, CI-failure triage, CI branch filters, the CI-wake watchdog, and base-branch sync. Router: [`agent-infra.md`](agent-infra.md). Cite this file and a heading, never `§N`.

Why the babysit loop needs more than `subscribe_pr_activity`, and what each layer covers. Root
cause on record: during the 2026-08-06 GitHub Actions outage, PR #659's `secret-scan` job died in
runner setup ("Failed to resolve action download info. Error: Service Unavailable" — the job's only
step was "Set up job"), six sibling jobs were cancelled without ever getting a runner, and the
watching session was never woken — the PR sat silent for ~2h until a human noticed.

## Queueing your own pull request

The short rule is in [`AGENTS.md` § Autonomous PR lifecycle](../../AGENTS.md#autonomous-pr-lifecycle-cloud-sessions). This is its full text and history, moved word for word from `AGENTS.md` (#8125); in it, a section it names (such as Operating mindset) or a step number is `AGENTS.md` as it then stood.

- Since 2026-12-05 a session queues its own PR (Paul: agents "can feel free to queue their pull requests"; [#6942](https://github.com/frapplive/Frapp/issues/6942)): once its checks are green, its review threads are settled, it has no conflict and its base is `main` (a stacked PR waits until GitHub retargets it: [§ Stacked pull requests](#stacked-pull-requests)), it adds the PR to the merge queue with `gh api -X PUT repos/frapplive/Frapp/pulls/<n>/ccr/auto_merge -f merge_method=squash`, or `gh api -X PUT repos/frapplive/Frapp/pulls/<n>/merge-async` if that route is refused. Before queueing it checks that neither the PR nor its issue carries `parked`, the owner's hold, and stops if one does (Paul, 2026-12-07, [#7035](https://github.com/frapplive/Frapp/issues/7035)); a required check refuses a held PR whose hold it can see ([`routines.md` § Label roster](routines.md#label-roster)). It never queues or merges anyone else's PR, never goes around the queue or a failing check, and deploying to production stays Paul's. The one exception to "anyone else's" is a Stitch Loop pull request, which a Stitch review thread queues ([`stitch.md` § Rules for sessions](stitch.md#rules-for-sessions); Paul, 2026-12-11 and 2026-12-19). If both commands are refused, it says so and stops (on a console start, `report_gap` too).

## The pull request lifecycle

The short rule is in [`AGENTS.md` § Autonomous PR lifecycle](../../AGENTS.md#autonomous-pr-lifecycle-cloud-sessions). This is its full text and history, moved word for word from `AGENTS.md` (#8125); in it, a section it names (such as Operating mindset) or a step number is `AGENTS.md` as it then stood.

A task is done when its PR is green and review-clean, not when the code is pushed. Wake-path facts: [`pr-babysitting.md`](pr-babysitting.md).

Scheduled routines are exempt and follow their own skill's PR rules ([`routines.md`](routines.md)): they don't subscribe, because a run ends when its report is written and a human merges every routine PR. Before ending, a routine waits for its PR's checks to finish and fixes a failure its own change caused; steps 3–4 below still describe how to handle a PR it services.

1. Open a PR against `main` without being asked, or against the branch of the open PR it is stacked on ([§ Stacked pull requests](#stacked-pull-requests)). A PR that changes what members see or can do carries its What's new line as its own file in [`packages/validation/release-notes/`](../../packages/validation/release-notes/README.md), never an edit to the notes list; a bot PR folds the waiting lines in, so nobody writes them at deploy time (Shawn, 2026-11-11). A PR that changes `apps/web/frapp/**` or `apps/mobile/frapp/**` fills the "How it ran" section of [`.github/pull_request_template.md`](../../.github/pull_request_template.md) (Paul, 2026-12-16, #8124).
2. Subscribe with `subscribe_pr_activity`. The PR-activity webhook plus the repo's `CI wake` and `PR base sync` comments cover wakes ([wake coverage](pr-babysitting.md#wake-coverage)). For a wait none of them covers, `send_later` is yours to use when it helps (Paul, 2026-11-27; [what to know first](pr-babysitting.md#send_later)).
3. Triage a CI failure before fixing it. A job that died before its first repo step is Actions infra: re-run it, don't patch. `CI wake` comments on a PR run only for a deliberate cancellation, a job that ran to its `timeout-minutes`, or an infra failure its auto-requeue couldn't absorb, so its silence doesn't mean green; an ordinary red run arrives through the webhook for you to diagnose. A failed merge queue run is the exception: it reaches no webhook, so `CI wake` comments on it, naming the failed jobs.
4. Babysit until green: fix real CI failures, and address and resolve review threads. A `PR base sync` comment (`<!-- frapp-base-sync -->`) means merge `origin/main` (`npm run merge:main`), or do what it says. A PR need not be up to date with `main` to merge (Paul, 2026-11-11), so a clean behind-PR gets no comment and is left as it is: don't merge `main` into it only because it is behind, which restarts its CI for nothing. Judge by the PR's mergeability ([base-branch sync](pr-babysitting.md#base-branch-sync-scriptscipr-base-syncmjs)).
5. Stop when the PR is green and review-clean, when what's left is out of scope (file an issue, report, stop), or when the user says to stop. Once it is green and review-clean with auto-merge on, call `unsubscribe_pr_activity` and end there (Paul, 2026-11-09): each later wake re-reads the whole session, which cost more than the work itself, and a PR that goes red after that gets a fresh session. Queued is not merged: a failed merge queue run drops the PR from the queue, and `CI wake` says so on the PR (step 3). A worker running an epic's chain for the coordinator stays subscribed to the PRs its next steps wait on ([`coordinator` § Chains](../../.claude/skills/coordinator/SKILL.md#chains), Paul 2026-11-27).

Two tries, then eyes (Paul, 2026-12-15, [#8054](https://github.com/frapplive/Frapp/issues/8054)). When two fixes for the same bug have shipped and it still isn't fixed, don't send a third reasoned from the code. Stop, say so in chat, and wait until someone has watched the bug happen on a real phone, or on the emulator run once #8054 has built one, so the next fix starts from what was seen. A web bug the session can watch itself: reproduce it in a browser before the third fix. The chat composer took five fixes (#7839 to #8038) and the meeting recorder five and then a rebuild (#7962 to #8045), each "derived, not proven on a device".

Merge conflicts are what slow development most (Paul, 2026-11-10). Before starting a branch, list the open PRs (`list_pull_requests`) and check whether any touches the screen you're about to change (`pull_request_read` `get_files`). A screen here means its web page, its phone screen, the DTO and service behind it, and its spec section. When one does, stack on it by default ([§ Stacked pull requests](#stacked-pull-requests)), or add the work to it if it's yours; go ahead in parallel against `main` only when the overlap is small enough to settle at merge. Say which in chat. Heavy overlap is costly: on 2026-11-14 four Activity PRs were open at once on the same 11 files, and each merge re-conflicted the rest. This was a hard rule from then until Paul made it a judgment call on 2026-11-27.

- Keep each PR small enough that Paul can merge it the day it goes green (he merges; a session never does).
  - Changed 2026-12-05 by Paul: a session adds its own green, review-clean, conflict-free PR to the merge queue itself ([Operating mindset](../../AGENTS.md#operating-mindset) has the rule and the commands); it still never merges one by hand.
  - Changed 2026-12-08 by Paul ([#7407](https://github.com/frapplive/Frapp/issues/7407)): "can we just take limits off of PR size? … I don't want to leave scraps behind or technical debt because an agent said to itself 'oh im at 2450 lines, im not gonna fix this bc then id be over the limit'". There is no line cap. A PR is as big as the whole job needs, including the debt and leftovers in its blast radius ([§ Tech debt protocol](../../AGENTS.md#tech-debt-protocol)). Never stop, defer or file a fix to stay under a number. Split only when part of the work collides with a different open PR, or when one part must merge before the next can start. A plan or PR body still gives a size estimate so Paul sees it coming, never as a stop line.

A barrel `index.ts` or a generated file doesn't count as a shared screen: `npm run merge:main` settles those.

A `/next` session may hold up to two open PRs ([`next.md`](../../.claude/commands/next.md) Phase 4 pipelining); every obligation above applies to each.

## Stacked pull requests

The short rule is in [`AGENTS.md` § Stacked pull requests](../../AGENTS.md#stacked-pull-requests). This is its full text and history, moved word for word from `AGENTS.md` (#8125); in it, a section it names (such as Operating mindset) or a step number is `AGENTS.md` as it then stood.

Work that overlaps an open PR's screen stacks on it by default, so the PRs in one area stop re-conflicting after every merge (Paul, 2026-12-06, [#7032](https://github.com/frapplive/Frapp/issues/7032): "Go with stacks more"; "I'm tired of the merging process"). What GitHub actually does at each step was observed on a throwaway stack and is recorded in that issue's PR.

1. Before branching, list the open PRs. When one touches the same screen (definition above), branch from its head, open your PR with that branch as its base, not `main`, and begin the body with `Stacked on #N`. `pr-base-guard.yml` passes a PR whose base is an open PR's branch, with a notice; any other base that isn't `main` stays red.
2. A PR in a stack has no line cap either; each link is one coherent part, split only for the reasons in [§ Autonomous PR lifecycle](#the-pull-request-lifecycle) (Paul, 2026-12-08, [#7407](https://github.com/frapplive/Frapp/issues/7407); the cap was 800 lines before).
3. Queue bottom-up: only the PR whose base is `main` is queued. A stacked PR runs no CI, because `ci.yml`, `docs.yml` and `links.yml` run only on a PR whose base is `main` ([why](pr-babysitting.md#ci-branch-filters-a-pr-runs-ci-only-against-main)), and auto-merge on it would merge it into the branch below, never reaching `main`. So never queue or merge a PR while its base is another branch.
4. When the bottom PR merges, the repo deletes its branch (`delete_branch_on_merge` is on) and GitHub retargets the next PR to `main` within a second, by itself. Retargeting starts no CI, so that PR's session then runs `npm run merge:main` from its own checkout, pushes, lets CI go green, and queues it. Repeat up the stack. Use `merge:main`, never a plain `git merge`: `main` holds the lower PR only as a squash, and a plain merge can silently put back a line the upper PR removed, where `merge:main` grafts the lower PR's history on first. Retargeting wakes no one: no CI starts, and the PR's own subscription delivered no event for it on #7048. So a stacked PR's session also subscribes to the PR below (`subscribe_pr_activity`), whose merge event is its wake, and stays subscribed until its own PR targets `main` and is queued.
5. When a lower PR changes, each PR above it merges that branch in. Never force-push a branch that isn't yours. When a lower PR is closed without merging, the guard on the PR above it stays green until its next push, so nothing turns red: the session above cherry-picks its own commits onto current `origin/main` and reopens against `main` (the branch still holds the closed PR's commits).
6. The standing rules hold: a session queues only its own green, conflict-free PR, and production stays Paul's.

## CI branch filters: a PR runs CI only against main

`on.pull_request.branches` on `ci.yml`, `docs.yml`, and `links.yml` is `[main]`.
GitHub matches that list against the PR **base**, not the head. A PR whose base is another
feature branch therefore never runs CI, Docs checks, or Links. GitHub still allows a
squash-merge; the UI shows MERGED; the commits exist only on the base feature branch.
`origin/main` is unchanged. `pr-base-sync.yml` only sweeps PRs targeting `main`, and
`ci-wake.yml` never fires because CI never ran — the babysit loop is blind.

Incidents: #1120 and #1123–#1125 were squash-merged into stacked feature branches. GitHub
marked each MERGED; none reached `main`; CI never ran. Recovery is cherry-pick onto current
`origin/main` and a new PR whose base **is** `main` (the #1122 / #1127 / #1128 pattern).

Since #7032 stacking is the default for overlapping work, and the rule that makes it safe is
that a stacked PR waits, without CI, until the PR below it merges and GitHub retargets it to
`main`: [`AGENTS.md` § Stacked pull requests](../../AGENTS.md#stacked-pull-requests).

**Playbook** (GitHub MCP down, opening area PRs, or any PR-opening path):

1. **A PR's base is `main`, or the head branch of the open PR it is stacked on.** Nothing
   else: there is no promotion PR and no second long-lived branch. Production is reached by
   dispatching **Deploy production** with a SHA, not by opening a PR.
2. **Never merge, queue, or turn on auto-merge for a PR whose base is not `main`.** GitHub's
   MERGED badge is not evidence the work is on `main`.
3. **If it already happened:** cherry-pick the slice onto current `origin/main` and open a
   new PR targeting `main`. Confirm the new PR actually runs CI (required checks present,
   not all skipped or missing).

**The mechanism (2026-08-20): `pr-base-guard.yml`.** The playbook above is a rule agents
must remember, and #1124 and #1125 landed the same way #1120 and #1123 did *after* the
first two were noticed — so the rule alone demonstrably does not hold. The guard is a
single job on `on: pull_request` with **no** `branches:` filter, which is what lets it see
the PRs every other workflow is blind to. It passes on `main`; on the head branch of an open
PR (a stacked PR, since #7032) it passes with a notice that the PR runs no CI and must not be
queued; and it fails otherwise, with the retarget instructions in the log.

Why this and not the alternatives:

- **Widening `ci.yml`'s filter to all branches** would make CI *run* on a stacked PR, but
  running CI was never the actual protection — GitHub would still show MERGED, and the
  commits would still not be on `main`. It also re-runs the full matrix (Docker build
  included) on every stacked push, for PRs that must not be merged until they retarget to
  `main`, when the filter picks them up anyway. Wrong lever,
  real cost.
- **A scheduled sweep for "MERGED but not an ancestor of `main`"** detects the damage after
  it is done and needs its own alert-issue plumbing and a window to be wrong about. The
  guard marks a mistargeted PR before anyone can press the button.

Known limit, deliberately not papered over: a red check does not *block* a merge unless it
is a required check, and branch protection on `main` cannot make a check required on a PR
whose base is a feature branch. So the guard converts a **silent** failure into a **loud**
one — a PR that used to carry zero checks now carries one red X — but a determined merge
can still override it. Since #7032 a stacked PR (base = an open PR's head) carries one
**green** check with a "Stacked on #N" notice instead, so for that case the protection is the
rule (never merge or queue a PR whose base is not `main`) and the console, which never lists
such a PR as ready to merge. If the PR below is closed unmerged, the stacked PR's green check
stays until its next push. Making `PR base guard / base-branch` required on `main` is a
branch-protection change and is tracked separately; it is not what closes this gap.

**There used to be a sibling check here, and it is worth knowing why it is gone.**
`ci.yml`'s `branch-policy` job guarded the *head* of a `production` PR
(`base_ref == 'production'` → head must be `main`), where `pr-base-guard` guards the *base*
of every PR. The two composed, and this section used to warn against merging them as
"duplicates". #1340 deleted `branch-policy` along with the branch it policed — not as a
tidy-up, but because the assertion moved: `scripts/ci/validate-deploy-sha.mjs` now runs
`git merge-base --is-ancestor <sha> origin/main` before any production deploy, which
enforces the same "only main-derived code reaches production" rule at the point where it
actually matters. `pr-base-guard` is unaffected and still the only workflow that sees a
feature-base PR.

Verifying the guard: `scripts/ci/__tests__/pr-base-guard.test.mjs` runs its step under bash
with a stub `gh`. `main` exits 0 without calling `gh`; a base that is an open PR's head exits 0
with the "Stacked on #N" notice; a base no open PR has (`main-ish`, `release/1.0`, an empty
ref, or the incidents' `cursor/...` bases once nothing stacks on them) exits 1, and so does a
failed `gh` read, whatever it printed (fails closed). `production` now exits 1 too,
which is correct: since #1340 a PR targeting it is a mistake. It also passed on its own PR
(#1132, check run `base-branch`), which is the end-to-end proof that a no-`branches`
workflow does fire.

#962 is adjacent and **not** this bug:
GitHub honours `Fixes #N` only on merge into the **default** branch, so a stacked PR can
ship via its parent and still leave issues open. This section is the worse case — the work
never reaches `main` and CI never ran.

## Wake coverage

| Signal | Fires on | Misses |
| ------ | -------- | ------ |
| PR-activity webhook (`subscribe_pr_activity`) | CI **failure**, **successful check-suite rollups** (observed 2026-08-21 — see below), comments, reviews, and the PR's **merge or close** (the subscription's own notice says so, read 2026-11-27; it also names merge-queue branches and a lost delivery as possible misses) | cancelled, timed-out, merge-conflict — all silent |
| `CI wake` watchdog comment (`ci-wake.yml`), PR runs | exactly three things, and it is worth being precise because most of this list is *silent* on attempts 1-2: (a) a **deliberate** cancellation — a run cancelled after some job had started, or with the jobs/runs/annotations API down so it cannot be told from an infra one or a timeout; (b) a **job that ran to its `timeout-minutes`** (verdict `timed-out`, naming the job and its limit), which GitHub concludes `cancelled` and only the job's check-run annotation tells apart (#3162), never requeued because it is usually a hang a re-run meets again, even beside an infra failure that would otherwise be; (c) an **infra failure the auto-requeue did not absorb**, i.e. the re-queue call failed or the 3-attempt cap is spent. A run-level `timed_out`, `startup_failure`, `stale`, and a cancel where no job ever started all classify as infra-failure and are requeued first, so they say nothing until that runs out | outages that kill the watchdog run itself; a wake comment that fails to post (a `::warning::` on the run with GitHub's status and message); merge-conflict; review-state changes. **Deliberately silent:** success and real failures (the webhook carries both), any infra failure that WAS requeued (the fresh attempt's own completion is the wake), `skipped`/`neutral`/`action_required`, and superseded runs |
| `CI wake` merge queue comment (`ci-wake.yml`, #5013) | a **failed merge queue run of CI or `Migration drift gate`** that dropped the PR from the queue: a code failure (naming each failed job and step), an Actions infra failure, or a job that ran to its timeout, and a cancelled run whose jobs or annotations couldn't be read. The comment goes on the PR the queue branch names (`gh-readonly-queue/main/pr-<N>-…`), only once GraphQL's `isInMergeQueue` says the PR is open and no longer queued (re-read once after 20 s; an unreadable answer still posts). Never auto-requeued: the PR has already left the queue, and re-adding it with `GITHUB_TOKEN` would make an entry whose checks never start | deliberately silent: a queue run cancelled without a timeout (by hand, or someone dequeuing), a job that stopped itself because the queue had thrown its group out (below), and a failed run while the PR is still queued (a job outside the required set, or a group the queue has since rebuilt) or already merged. A session that unsubscribed at queue time ([§ The pull request lifecycle](#the-pull-request-lifecycle) step 5) still gets no wake from it; the comment is for whoever looks at the PR next |
| `PR base sync` wake comment (`pr-base-sync.yml`) | `main` moving while this PR is conflicted with it (since 2026-11-11, while `REQUIRE_UP_TO_DATE` is off, only that and the next case), or while its migrations no longer sort after `main`'s and the sweep can't renumber them itself (#4558), or behind it and un-updateable for a reason specific to this PR (a fork head, a one-off API error) — the comment says which and what to do | base moves while the sweep run itself dies; PRs past the sweep's 20-PR cap this round (logged; the sweep processes least-recently-updated first, so deferred PRs rotate to the front of a later sweep); unknown mergeability (skipped fail-safe, deliberately silent); an auto-merge PR held behind while another holds the update slot (deliberately silent, so its session doesn't merge `main` and restart the race; #3599); a conflict only in the shipped-builds registry, which the sweep merges itself (#3783: the merge commit is the signal, and the CI it starts wakes the session); a conflict where both sides only added lines, which it merges keep-both (2026-11-14, the same way); migrations that no longer sort after `main`'s on a clean PR, which the sweep renumbers itself (#4558, the same way); a wake comment that fails to post (a `::warning::` on the run with GitHub's status and message, and the run stays green; the next push to `main` retries it, #3019) |
| `PR base sync` alert issue | a missing or rejected app token — the one cause that is repo-wide rather than per-PR | anything per-PR (those comment); a sweep where nothing was behind, which proves nothing either way and deliberately leaves an open alert open |
| `send_later` (self-wake) | the time the session set | Anything while the owner hasn't answered its prompt (observed 2026-08-08), so every unattended run. See [§ `send_later`](#send_later). |

Layered conclusion: the webhook is the fast path for CI outcomes and human comments, the watchdog
comment covers the terminal states the webhook has no event for once a re-queue has stopped being an
option, and the base-sync comment is the fast path for base moves and merge conflicts. **Arm those
three; they never prompt.**

> **The success half of that webhook row was OBSERVED on 2026-08-21, on PR
> #1171 itself.** It began as a docs-verified claim
> about the Claude Code harness's `subscribe_pr_activity` contract, and it is load-bearing — the sole
> justification for `shouldComment: false` on the `success` verdict in `scripts/ci/ci-wake.mjs` — so
> it was written down with a confirmation trigger rather than asserted. The trigger fired on the
> first push:
>
> - The session watching #1171 received **four** `check_suite.completed` envelopes for head
>   `29b5a45`, each carrying `"conclusion":"success"` — one per workflow suite. Green CI does wake a
>   subscribed session.
> - Those arrived as their own events, distinct from the `issue_comment.created` envelopes carrying
>   the three `CI wake` comments on the same head, so the success delivery does **not** depend on
>   this watchdog's comments. That independence is the part that matters, because it is what survives
>   this change removing them.
>
> **The silent half was confirmed on the first push after the merge**, PR
> #1172, 2026-08-21. Three `CI wake` runs fired for
> that push — one per watched workflow — and all three completed `success` while the PR ended with
> **zero comments**. The watchdog did not fail to run; it ran and chose silence, in its own words
> (run 1934, Actions run `32506252734`):
>
> ```
> [ci-wake] CI #32505950228 attempt 1: success → success (All jobs green.)
> [ci-wake] no wake needed on #1172
> ```
>
> Same repo, hours apart, the comparison is clean: on #1171 the old build put a comment on the
> thread within ~10s of each of those same suites reporting green, three per push. The three
> comments still on #1171 are the last ones this watchdog will ever post for a green run.
>
> Rollback, should the webhook's success coverage ever regress: restore `shouldComment: true` for
> the `success` verdict in `classifyRun`. Keep the clear-stale path either way — it is what stops a
> red wake outliving the failure it described.

The webhook's success coverage is the reason the watchdog stopped commenting on green runs. Before
that, every push put three fresh comments on the PR (CI, Docs checks, Links) restating what the
checks UI and the webhook had both already said, and the delete-then-create cadence re-notified on
each one — so the wake that *was* worth reading arrived indistinguishable from two that were not.
A watchdog whose output gets skimmed is not a watchdog. Silence is now the signal that nothing
needs a human or an agent.

One consequence to keep in mind when reading a thread: a wake comment that is *gone* does not mean
nobody looked. Success and real failures both clear this workflow's wake, so an empty thread is the
normal state of a healthy PR — check the checks UI, not the comment history, for what CI did. The self-wake would be the only *complete*
net — it is the one layer that misses nothing — but it prompts the owner on every call, so on the
cloud surface it can't be counted on unattended, and it isn't part of the standard arming
([§ `send_later`](#send_later)). The coverage it would add is a known, accepted gap, not an oversight.
An awake session reads GitHub through the harness's GitHub tools
([`agent-infra.md` § GitHub access policy](agent-infra.md#github-access-policy)). That is what is
*readable*, not what is *polled*: nothing in this sandbox runs while the session is asleep, so
background polling of GitHub still cannot be relied on and the coverage gap argument is unchanged.
Treat GitHub as reachable only while awake.

### `send_later`

This is the one home for `send_later` policy; other docs link here.

**Allowed again (Paul, 2026-11-27)** for a timed check-in no wake layer covers, such as waiting for
another PR to merge before a chain's next step. It was retired on 2026-08-08 because it **prompted
the owner** through every allow-list spelling then present; on approval it succeeded and returned a
live trigger id. What that record means for a session now:

- It may stop at the owner's prompt, so a run nobody is watching (a routine, an unattended `/next`)
  shouldn't depend on it.
- If it prompts and goes unanswered, say so once and don't re-arm it on every wake: each call asks
  again.
- Allow-list entries don't stop the prompt (three attempts; the likely mechanism is the ceiling rule
  in [`agent-infra.md` → Applied permission allows](agent-infra.md#applied-permission-allows)), so
  don't spend a PR on that.

A recurring schedule is a scheduled task made with `create_trigger`, as the routines are
([`routines.md`](routines.md)).

## What the watchdog does (`scripts/ci/ci-wake.mjs`)

- **Classifies** the completed run. *Infra failure*: every failed job died before its first
  repo-defined step (runner-phase steps only — the outage signature); a `cancelled` run counts
  only when **no job ever started a step** (never got a runner), so a deliberate human/agent
  cancellation of a running job is commented but never resurrected; a run-level `timed_out` /
  `startup_failure` / `stale` counts too. *Timed out*: a started job that was cancelled for
  running to its `timeout-minutes`. GitHub has no `timed_out` job conclusion, so the watchdog
  reads each started, cancelled job's check-run annotations for "The job has exceeded the
  maximum execution time of …" (hence `checks: read`). It is commented with the job and its
  limit and never requeued, including when it sits beside an infra failure that would otherwise
  be (a re-run re-runs the hung job too); an annotation it can't read falls back to the
  deliberate-cancel wake, or to an un-requeued one for that infra failure, saying a timeout
  can't be ruled out. *Code failure*: any job failed in a real step —
  classified, logged, and then deliberately **not** commented on, because `failure` is the one
  conclusion the PR-activity webhook has always delivered.
  *Superseded*: a newer run of the same workflow exists for the branch (repush; `ci.yml`'s
  `cancel-in-progress` cancels the old run on every push) — stays fully silent, no re-run, no
  comment. Classification **fails closed**: if the jobs or runs API errors mid-classification,
  the run is reported as unclassified and never called "infra", never requeued — an API blip
  must not relabel a real code failure as infrastructure.
- **Auto-requeues infra failures** via `rerun-failed-jobs` (falling back to plain `rerun` for
  cancelled-only runs), capped at **3 total attempts** per run id. The cap is mandatory: per
  GitHub's documented `workflow_run` semantics, a re-run creates a new attempt of the same run
  and fires `workflow_run: completed` again when it finishes, and GITHUB_TOKEN's recursion guard
  does **not** stop this loop (it only blocks *creating* new runs) — so an uncapped loop would
  retry to GitHub's 50-attempt ceiling. Prior art: vercel/next.js `retry_test.yml` uses exactly
  this trigger + `run_attempt` guard. These are docs-verified claims (2026-08-06), not yet
  observed in this repo — confirm on the first post-merge firing.
- **Upserts one wake comment per workflow** on the open PR — for a PR run, only for a deliberate cancellation,
  a job timeout, or for an infra failure (from any of `failure` / `cancelled` / `timed_out` / `startup_failure` /
  `stale`) that the auto-requeue did **not** absorb. Note the `failure`-conclusion infra case is in
  that set: the webhook did fire, but only this watchdog knows the failure was the 2026-08-06
  "Failed to resolve action download info" shape and that the automatic retry is not coming. It deletes that workflow's previous marker comments
  (`<!-- frapp-ci-wake:<workflow name> -->`) and posts a fresh one, so a green `Links` wake can
  never erase a red `CI` wake. Open-state is checked via the pulls API (a merged/closed PR gets no
  wake), and the head-owner comes from the run's head repo so fork PRs resolve. Delete-then-create,
  never edit-in-place — comment edits deliver webhook `action=edited`, which created-only listeners
  (the agent wake path) never see.
- **Clears its own wake on every other informative verdict** of a PR run. Success, a code failure, an
  unclassified failure and a requeued infra failure all delete this workflow's marker comment
  without posting anything. This half is load-bearing and easy to lose: while success always
  commented, the fresh success comment is what *overwrote* the previous red one. Take the comment
  away without taking the delete with it and a "cancelled" wake sits on a PR that has been green
  for a week. `ignored` conclusions (`skipped` / `neutral` / `action_required`) and superseded runs
  clear nothing — they carry no verdict, so erasing a live wake on their say-so would be a guess.
- **Merge queue runs** (`merge_group`, #5013) take their own path, for CI and `Migration drift
  gate` (whose `migration-order` is a required queue check; its PR runs stay unwatched). The PR is
  the one the queue branch names, since a queue run's payload lists no PR. A failed run comments
  only when the PR really left the queue: a failed run alone doesn't prove it, because a job
  outside the required set can fail while the PR stays queued, and a run for a group the queue
  has since rebuilt can still finish. So it asks GraphQL's `isInMergeQueue` (REST has no queue
  field), re-reads once after 20 s when the PR still shows queued, and posts when the answer is
  open-and-unqueued or unreadable. The comment names each failed job and step and says whether
  re-adding the PR can help: after a code failure it can't, because the queue tests the PR on
  top of `main` and the entries ahead of it, so the same check fails the same way (#6076 failed
  three entries in a row on one test before anyone looked). It uses the workflow's PR-run marker,
  so the next verdict clears it: a green PR run after a fix push, or a green queue run after a
  re-add. Nothing is requeued, and a cancel without a timeout stays silent.
  When an entry drops, the queue rebuilds every entry behind it, and GitHub lets the old groups' runs
  finish. So the first step of every job that calls `node-setup` runs
  [`queue-group-live.sh`](../../scripts/ci/queue-group-live.sh), which fails a job whose group is gone
  and gives its machine back ([#8636](https://github.com/frapplive/Frapp/issues/8636)). A queue run red
  with "The merge queue threw this group out" says nothing about the PR; its new run does.
- Runs with minimal action surface (checkout only, preinstalled runner Node, no `npm ci`) so the
  watchdog itself has the least possible exposure to the action-download infra failures it absorbs.
  It is best-effort by design. Nothing now covers the case where the watchdog run itself dies —
  the self-wake can't backstop it, because it waits on the owner's prompt ([§ `send_later`](#send_later)),
  so that gap is accepted and a human notices instead. Keeping this workflow's surface minimal is
  therefore load-bearing, not just tidy.
- Scope note vs. AI review: there is no CI-side AI reviewer at all any more — the advisory
  `codex-review.yml` was removed 2026-09-21 (see `ai-code-review-runbook.md`), so nothing posts
  review findings on a PR. That never changed THIS watchdog in any case: the wake comment is machine
  signaling about CI state, and a healthy PR still carries no wake comment at all.

Because `workflow_run` executes the **default branch's** copy of the workflow and script, changes
to either take effect only after merging to `main` — they cannot be exercised from the PR that
introduces them (unit tests + this doc are the pre-merge verification).

## Merging `main` into a PR (`npm run merge:main`)

When a PR needs `main` (a base-sync conflict wake, or a fix that landed there), its session runs
`npm run merge:main` ([`scripts/merge-main.mjs`](../../scripts/merge-main.mjs)) instead of
`git fetch origin main && git merge origin/main`. Nearly every API PR conflicts in
`apps/api/openapi.json` and `packages/api-sdk/src/types.ts` when it merges `main`, because both are
regenerated whole, and neither side of that conflict is right: the answer is a fresh export of the
merged source. The script:

1. refuses on uncommitted changes to tracked files, fetches `origin/main` (`--base <ref>` for
   another), and merges it without committing. A branch built on another PR's branch (part 3
   merged part 2) holds part 2's own commits while `main` holds only its squash, so a plain merge
   finds no shared history for that work and conflicts on every line both touched, whole files
   when both added them (#3926 step 4, 2026-11-13: eight files on one PR). For each squash commit
   on `main` whose PR the branch already holds, the script fetches `refs/pull/<n>/head` and, for
   the `git merge` call only, grafts it on as the squash's second parent, so the merge runs
   against the branch's own copy of that PR. The grafts are deleted when the merge returns
   (the next run also deletes any an interrupted one left), and while any is in place the merge
   never fast-forwards, so the commit has its real parents and the push stays a fast-forward;
2. takes `main`'s side of a conflict in those two files;
3. settles, file by file, every other conflicted file whose conflicts are all ones where both
   sides only added lines: it keeps both, `main`'s first, with the
   [sweep's keep-both](#base-branch-sync-scriptscipr-base-syncmjs) merge (`mergeFile`), and stages
   the file. A file with any other kind of conflict, a lockfile, a migration, a file that isn't
   UTF-8, or one whose mode differs between the three versions is left as git left them. The sweep
   decides per PR and pushes; this decides per file and commits nothing. Replayed on the 43 merges
   of `main` into PR branches from 2026-11-13 to 11-15 (all made by sessions, none by the sweep;
   27 had a conflict outside the contract), it settled 16 of those 59 conflicted files, and 5 of
   the 27 merges had nothing else left;
4. stops if any file still conflicts or was kept-both, and lists each. The sweep leaves an
   auto-merge PR's keep-both to a person, so the session reads every kept-both file too. Resolve each, `git add` it, then run
   `npm run merge:main -- --continue`, not `git commit`, or the contract stays `main`'s;
5. regenerates the contract when both sides changed the API or the contract since they split
   (`isApiRelated` in `check-api-contract-drift.mjs` decides), conflict or not: two exports merged
   line by line are not an export, and a value `main` moved can change what the branch's DTO
   emits. It uses the same commands as `check:api-contract`, after `npm ci` when the merge changed
   `package-lock.json` (a generator bump changes the output), then commits the merge. A compile
   error, or a commit the pre-commit secret scan refuses, leaves the merge in progress for
   `--continue`;
6. runs `npm run migration:renumber` against the commit it merged, which does nothing unless that
   commit has a migration that sorts after one of the branch's. Its renames are left uncommitted
   for the session to read (it lists any bare old version it could not safely rewrite) and commit.

A branch cut before the script existed doesn't have it yet: merge `origin/main` by hand that once.
Other generated or shared files (`package-lock.json`, the shipped-builds registry) are left to the
session or the sweep below. CI's `check:api-contract` still checks the merged contract against the
source. Tests: `scripts/ci/__tests__/merge-main.test.mjs`, against a throwaway repository.

## Base-branch sync (`scripts/ci/pr-base-sync.mjs`)

**Since 2026-11-11 a PR need not be up to date to merge** (Paul). Branch protection's "Require
branches to be up to date before merging" is off, written by `REQUIRE_UP_TO_DATE` in
[`required-checks.mjs`](../../scripts/ci/lib/required-checks.mjs), because with it on every merge
restarted CI on every other open PR and PRs merged no faster than one CI run each. A PR now merges on
the checks of its own test merge; a break that only two PRs cause together shows up on `main`'s push
run. While the flag is off the sweep below handles **conflicts only** (the wake comment, the
registry merge, or the keep-both merge), and migrations that no longer sort after `main`'s (the renumber, or its wake), brings a clean PR whose required checks are red
up to date through update-branch, because the merge may be its fix and a red PR cannot enter the merge
queue (#6576, Paul 2026-12-02; not again within 3 hours of its own refresh, `RED_REFRESH_COOLDOWN_MS`),
leaves any other clean PR alone whether or not it is behind, deletes base-sync comments that
no longer apply, and runs no auto-merge slot: a slot run (`mode: "checks"`) exits at once. A push
sweep first waits 60 seconds (`MERGEABLE_SETTLE_MS`), because no failed update-branch is left to
catch a stale `mergeable: true` read just after the push. The token alert below is neither raised nor
closed, since only the red refresh calls update-branch, and it is not counted as proof; close an open one by hand. The rest of this section, and
the base-sync rows of the wake table above, describe the sweep with the flag on, which is what turning
it back on restores.

Branch protection on `main` sets `strict: true`, so every merge to `main` outdates every other
open PR. `pr-base-sync.yml` fires on each push to `main` (and, for the auto-merge slot below, on
each of this repo's PR CI completions and on a 15-minute schedule) and sweeps open PRs targeting it —
sequentially, capped at 20 per sweep with the remainder logged (never silently truncated), and
listed **least-recently-updated first**: acting on a PR bumps its `updated_at` to the back of the
next sweep's order, so a deferred PR rotates to the front instead of being starved behind the same
busy twenty. Per PR, after bounded polling of GitHub's lazily-computed `mergeable` flag:

- **Conflicted** → one `<!-- frapp-base-sync -->` wake comment telling the watching agent session
  to run `npm run merge:main` (the [section above](#merging-main-into-a-pr-npm-run-mergemain); a branch
  that predates it runs `git fetch origin main && git merge origin/main`), resolve, and push. There are two exceptions. The first is a
  conflict whose resolution is mechanical (#3783): a PR whose only change is new
  `apps/mobile/store/shipped-builds.json` entries, as every Deploy production record PR is. With
  the app token minted, the sweep pushes that merge itself (`main`'s registry plus the branch's new
  entries, as a two-parent merge commit through the git data API, never forced) and posts no
  comment (`scripts/ci/resolve-registry-conflict.mjs`). It is **not** held behind the auto-merge
  update slot: a conflicted PR is outside the slot's queue and no slot sweep reaches it, so a hold
  would leave a record PR conflicted, its builds unprotected, until some unrelated push to `main`.
  The cost is at most one CI run racing the slot holder; after that the PR is clean and queues for
  the slot like any other. Anything else the registry merge refuses goes on to the second exception
  below, and failing that the PR gets the comment; so does a merge GitHub refuses (the App has no Workflows permission, and a ref whose workflows differ from
  `main`'s is refused it, which the merge's tree, being `main`'s, should avoid).

  The second exception (2026-11-14) is a conflict where **every** conflicted hunk is one where both
  sides only added lines at the same place: two exports appended to one barrel, two rows added to one
  spec list. With the app token minted, the sweep merges the PR itself, keeping both blocks, `main`'s
  lines first, and posts no comment (`scripts/ci/resolve-added-lines-conflict.mjs`). GitHub runs no
  merge for a conflicted PR, so the sweep does it over the API: three recursive tree reads say which
  files each side changed, a file only the branch changed takes the branch's blob, and a file both
  changed gets a line-level three-way merge of its three blobs. It diffs with Myers' algorithm
  (`git diff`'s default) where git's merge uses histogram, which can place an insertion next to
  equal lines (a blank line, a closing brace) a line higher or lower, so each such file is merged
  twice, every insertion slid up and then down, and refused unless both agree. Replayed on the 42
  merges of `main` into PR branches from 2026-11-11 to 11-14, it matched git on all 200 files both
  sides changed that git merged cleanly, and settled 18 of the 57 conflicted files (4 of the 24
  conflicted merges whole). The push is the registry merge's (one tree, one two-parent commit, a
  non-forced ref update), after reading the head again, as the migration renumber does. It is all
  or nothing, and it refuses, leaving the PR the usual comment, whenever keep-both could be wrong:
  a hunk where a side changed or removed existing lines; an insertion whose place is ambiguous, as
  above; both sides adding the same line (lines shared at the blocks' edges are kept once) or,
  outside prose, the same name, in one hunk or across the file (an import, a declaration, an object,
  JSON or YAML key, an enum member); a branch block indented deeper than `main`'s, which would nest
  under it; an added block of code whose brackets don't balance on their own; a Markdown block that
  opens or closes a code fence; a conflict in a lockfile or a generated contract file, which
  `merge:main` regenerates; a merged JSON file that no longer parses; a file both sides changed
  that one side added or deleted, or that is binary, not UTF-8, or changed mode; a PR with
  auto-merge on, whose resolution would otherwise merge with no one reading it; a PR that changes
  `.github/workflows` or adds a migration that now sorts before `main`'s; and a merge that finds no
  conflict where GitHub found one. CI then checks the pushed merge like any other, so a keep-both that is valid
  but wrong in meaning is caught where any merge's would be. The session's local branch is then
  behind its remote, so its next push needs a `git pull` first.
- **Clean, but its migrations no longer sort after `main`'s** (#4558) → `main` took a later
  migration version first, which git doesn't see as a conflict and which staging's `db push` would
  refuse once this PR merged. For every clean PR it reaches, the sweep reads the files it changes
  (one compare call), and when it adds a migration it reads `main`'s list once per sweep and plans the same
  renames as `npm run migration:renumber`, with the same code
  ([`lib/migration-versions.mjs`](../../scripts/ci/lib/migration-versions.mjs)). With the app token
  minted it then pushes one two-parent merge commit (the PR head, then `main`) whose tree is
  GitHub's test merge of the PR with the branch's migrations (and any ledger page) moved and the
  references rewritten in the files the branch changed, never forced, and posts no comment
  (`scripts/ci/resolve-migration-order.mjs`). It is the merge plus the command the session would
  have run, so it brings the PR up to date too, and with the up-to-date rule on it takes the update
  slot like an update. Whether a PR moves is judged against `main` alone; versions already handed
  out in the same sweep only keep two PRs off the same new one. It pushes nothing, and posts a wake
  with the exact command instead, when that can't be done safely: a fork head, a branch that
  changes `.github/workflows` (the App has no Workflows permission), a changed file that still
  names an old version on its own (it may be `main`'s migration of the same version, which a person
  judges), more than 60 changed files (each costs a read of the shared `GITHUB_TOKEN` budget, again
  on every push while it stays refused), a tree listing GitHub cut short, no app token, a branch
  that moved since it was read, or a push GitHub refuses. It does nothing, and the next push to
  `main` looks again, when it can't tell yet: GitHub's test merge not yet of this head and the new
  base, or a PR of 300 or more changed files, whose compare list may be cut and hide the migration.
  Before the ref update it reads the head again, because a non-forced update still fast-forwards
  over a branch force-pushed back to an older commit and would restore what that push dropped; the
  read narrows that window without closing it (#4589). A session whose next push is refused as
  non-fast-forward should pull: the sweep's commit is on its branch. Like the command, it assumes
  nobody applied the branch's own migration to a hosted database by hand, which it can't see. With
  the up-to-date rule on, an auto-merge PR held behind the slot isn't checked until it takes the
  slot, and one the slot sweep already updated (update-branch merges `main` but renumbers nothing)
  reads as in sync and isn't checked until `main` moves again; its `migration-order` check goes red
  in between.
- **Behind and clean** (measured with the compare API's `behind_by`, not `mergeable_state`, which
  reports `blocked` over `behind`) → auto-updated via `PUT …/update-branch` with
  `expected_head_sha`, **only when the base-sync app token minted**. Pushes made with the default
  `GITHUB_TOKEN` do not create workflow runs (GitHub's recursion guard), so an update through it
  would strand required checks at "Expected" with no CI ever running — strictly worse than not
  updating. On a fork head, or when the update call fails for a reason specific to that PR, the
  wake comment asks the agent to merge `main` itself — the agent's own push triggers CI normally.
  GitHub invalidates `mergeable` lazily, so a sweep racing the base push can read a stale `true`
  for a freshly-conflicted PR; when the update-branch call then fails with a conflict message, the
  sweep posts the **conflict** wake (not the behind one), so the agent always gets resolution
  guidance when it will need it.
- **Behind, and auto-update is off repo-wide** (no token minted, the API rejects it with 401/403, or
  update-branch is 5xx-ing / unreachable) → the PR **still gets its wake**, and the *diagnosis* goes
  to one `incident` alert issue instead. The distinction is the whole point: the wake carries
  "merge `origin/main` yourself", which is what unblocks that PR and is its session's only signal
  that the base moved; the diagnosis ("no app token was minted") is a repo-level fact its reader
  cannot act on, and repeating it on twenty threads is the noise. So the per-PR reason for these
  cases just points at the issue. The alert is **P2, not P1**: PRs still merge, they just need
  `Update branch` pressed by hand — where the repo was before this sweep existed.
  - **Stalled** stops the sweep calling update-branch. A call that never answers costs the full
    two-minute write ceiling, and the alert is written after the loop, inside the job's 10-minute
    timeout, so a stalled endpoint used to run the job out before the alert. After
    `UPDATE_BRANCH_STALLS_BEFORE_STOP` (two) calls in a row run to that ceiling, every later behind
    PR gets the same wake without a call. Only a stall counts: a reset or a DNS failure answers at
    once and costs nothing, and any other outcome restarts the count, so an isolated stall doesn't
    stop the updates that would otherwise outrank it (#2973).
  - A **secondary rate limit** is deliberately not in that set. GitHub answers it with 403, the same
    status as a dead token, and a sequential twenty-push sweep is exactly the shape to trip one — so
    a rate-limited 403 skips fail-safe rather than filing a P2 accusing a working credential.
  - The alert is written **only on a state change**: an already-open one is left alone. `raiseAlert`
    comments on every raise, which suits `deploy-alert.mjs` (it fires per failed deploy) and not this
    sweep (it fires per merge to `main`), so raising unconditionally would relocate the fan-out from
    N PRs to one issue rather than remove it.
  - It closes on a real `update-branch` success (a registry merge, a migration renumber or a keep-both merge is not
    one, and a sweep whose registry merge, renumber or keep-both merge GitHub refused proves nothing either way), or on a sweep that held a token and blocked on
    nothing. That second condition is deliberate: this repo merges about one PR at a time, so the
    usual sweep has no *other* open PR to update, and an alert gated on a same-sweep success would
    stay open for weeks after the fix. A sweep with **no** token and nothing behind proves nothing
    and never closes it (the "a no-op run never closes an open alert" rule under
    [`agent-infra.md` → Deploy visibility](agent-infra.md#deploy-visibility-scriptscideploy-alertmjs)).
- **Behind, clean, auto-merge on, and another PR holds the update slot** → **held**: no update and
  no wake comment, only a log line, and any stale base-sync wake from an earlier sweep is deleted
  (#3599). Updating a PR cancels the CI running on its old head, and under `strict: true` only an
  up-to-date green PR can merge. When the sweep updated every auto-merge PR on every push, they
  raced: the fastest CI merged and restarted the rest, so on a busy afternoon a PR whose CI outlasted
  the gap between merges (`mobile-validate` finishes about nine minutes after a sync) never merged.
  Now one auto-merge PR at a time holds the slot (`pickSlotOrder`), and only it is updated. Its
  merge is a push to `main`, which passes the slot on. A held PR's session should leave it alone:
  merging `main` into it starts the race again. It can tell it is held because auto-merge is on, the
  PR stays behind, and it has no base-sync comment. A held PR's stale comment is deleted, and
  anything the session must act on (a conflict, an update that failed) gets a fresh one from the
  next push sweep.
  - **Who holds it.** An up-to-date PR in flight keeps it, meaning one of three things. Its required
    checks ([`required-checks.mjs`](../../scripts/ci/lib/required-checks.mjs)) are running. Or they
    haven't reported yet and its head was pushed under 15 minutes ago, going by its earliest check
    suite: right after an update, the new head has no check runs while CI cancels the old run, and
    that cancelled run's completion fires a slot sweep. Or they all passed under 5 minutes ago, so
    auto-merge is about to act. This check fails safe: a same-repo auto-merge PR whose compare fails
    even after a retry, or an up-to-date one whose checks, or (with checks not yet reported) whose
    push time, can't be read, also counts as in flight, and an unresolved mergeability doesn't
    exclude it, because right after an update all of these often can't be read yet. Otherwise the sweep tries the behind PRs in turn until one updates.
    First come those whose checks are still running, which is almost always the holder knocked
    behind by a merge the queue didn't cause, so it keeps the slot. Then the rest, lowest number
    first.
  - **Who is queued.** A clean, same-repo auto-merge PR whose required checks haven't failed. A red PR
    (a failed or cancelled required check) isn't queued and is updated as before, so a fix on `main`
    still reaches it. A behind PR whose checks can't be read, even after a retry, waits behind a
    holder and is tried only after every PR whose checks could be read. A PR whose compare call failed
    is skipped for that sweep. Without `checks: read` every read fails, so up-to-date auto-merge PRs
    hold the slot and behind ones are tried in number order. `pr-base-sync-workflow.test.mjs` pins
    the permission. The slot governs up to 10 auto-merge PRs, lowest numbers first, assessed from every
    open PR, not only the 20-PR slice, because updating the holder moves it to the back of the list.
    Queued PRs count against the 20 (the job's ten minutes don't grow) but take no place in the
    least-recently-updated rotation, so at least 10 other PRs are processed each sweep.
  - **When a PR can't take the slot**, it gets the per-PR treatment above (a wake, or alert evidence),
    and the sweep tries the next. So a holder nobody is watching can't block the queue. When none can
    be updated, nothing is held: every behind PR gets its wake, as before #3599. The push sweep fills
    the slot before its pass over the other PRs, because that pass can take minutes. A 422 whose message
    says the head moved (`expected_head_sha` lost to a concurrent sweep or a push) keeps the slot and
    posts no wake. Any other 422 is a failure like the rest.
  - **The slot-only sweep.** A holder that goes red, or turns green without merging, never pushes. So
    the workflow also runs on `workflow_run: completed` of `CI` and `Migration drift gate` (together
    they emit every required check), for this repository's PRs only, and on a 15-minute
    schedule. The schedule exists because the completion fires inside the grace that keeps a holder
    in flight, and no event marks the end of that grace. It's a backstop, not a bound: ADR-24
    measured a `*/15` schedule in this repo running at a median gap of 3.1 h. In this mode
    (`mode: "checks"`) the sweep fills the slot the same way, with two differences. It reads
    lazily: it compares each auto-merge PR first, reads checks only for up-to-date ones (plus the
    push time for those whose checks haven't reported), and stops at the first one in flight. With a
    holder running it costs a list call, a compare per auto-merge PR up to the holder, and those
    reads for the up-to-date ones among them, all on the repository's shared `GITHUB_TOKEN`
    budget. And its writes are few. It deletes the updated PR's stale wake. It wakes a PR it
    couldn't update for a reason specific to that PR (a 4xx other than those below), if the PR has
    no base-sync comment yet, so a failure that repeats on every completion wakes the session once.
    It closes an open token alert when an update goes through. A rejected token (401/403), a rate
    limit or a stall stops the sweep with no wake; a 5xx, no answer or a conflict gets no wake and
    the sweep tries the next PR. The push sweep diagnoses all of these. It never raises the alert:
    the base did not move, and that job belongs to the push sweep. Push sweeps and slot sweeps run in separate concurrency
    groups, so a slot sweep never cancels a push sweep midway through its wakes. Completions the job
    skips (`main`'s own CI, a fork's) go to a third group. The two kinds can still overlap. When both
    pick the same PR, the head-moved rule absorbs it. When they pick different PRs at the same
    moment, two run CI at once, which is the narrow residue of the original race.
  - **The alert** isn't closed by a push sweep that updated nothing and held (or lost a head-moved
    race on) any PR, because "hit no failure" would prove nothing about the PRs it didn't try. A
    sweep that updates a branch, push or slot-only, still closes it.
  - **Known gaps.** A PR made conflicted by a merge the sweep raced (the stale-`mergeable` read above)
    is held rather than tried, so its conflict wake comes from the next push sweep, not this one. And
    a green auto-merge PR that never merges (waiting on something outside the required-check roster)
    takes the slot again whenever it is first in line, holding the queue for a CI run plus the merge
    grace plus the wait for the next scheduled sweep, each time. A red auto-merge PR is updated by
    the per-PR pass, as before #3599, and while its new CI runs it counts as in flight, so a PR that
    stays red costs the queue about one CI run per merge.
  - Merge queue is the platform version of this (option 3 in #3599). Paul chose it on 2026-11-14
    (#4795); CI runs every required check on `merge_group`, and turning it on is a rule in the
    `main` ruleset ([runbook § Merge queue](../ops/github-branch-protection-runbook.md#merge-queue)).
- **Already in sync** → any stale base-sync wake comment is deleted and the sweep stays silent.
  Unknown mergeability (API error, `mergeable` never resolves) is skipped fail-safe: never
  blind-updated, never falsely accused of conflicts; the next base move re-sweeps.

Comment mechanics match `ci-wake.mjs` (shared helpers): delete-then-create so created-only webhook
listeners fire on every base move, one live comment per PR. Like the CI wake watchdog it is
best-effort and **not** a required check; a successful auto-update posts no comment at all — CI
runs on the updated head, and a failure there reaches the watching session through the webhook.

### The token

`PR_BASE_SYNC_TOKEN` is a **GitHub App installation token**, minted per run by
`actions/create-github-app-token@v3` in `pr-base-sync.yml` from two secrets that belong in the
`automation` environment: `PR_BASE_SYNC_APP_CLIENT_ID` and `PR_BASE_SYNC_APP_PRIVATE_KEY` (#2518,
#2583; [`agent-infra.md` § GitHub environments and bootstrap secrets](agent-infra.md#github-environments-and-bootstrap-secrets)). An App was chosen over the
fine-grained PAT this originally specified for two reasons: an installation token has no expiry
for a human to renew on a calendar reminder (it is minted fresh each run and expires in an hour),
and it is not tied to one person's account, so it survives that person's PAT policy, their token
cleanup, and their leaving. The cost is one more action download on a workflow whose header
otherwise claims a checkout-only surface — an accepted, deliberate widening, kept as small as it
can be.

Setup was human-only and is closed as #689: the
App is created under the owner's GitHub account with repository permissions **Contents: Read and
write** and **Pull requests: Read and write** (nothing else), installed on this repository only,
with its client ID and a generated private key stored as the two secrets above. To rotate the key:
generate a new one on the App, update `PR_BASE_SYNC_APP_PRIVATE_KEY`, delete the old key — no PR,
and nothing tied to a personal account changes. The mint step carries `continue-on-error: true` on
purpose — with the secrets absent it fails, and a red workflow would be exactly the noise this sweep
exists to remove; instead the token comes out empty and the alert issue explains why.

The App has a second consumer: `_mobile-build.yml`'s `record` job mints a token from the same pair,
with the same two permissions, to open the `shipped-builds.json` PR after a store build (#3111;
[`mobile.md` § 6.6](../ops/deployment/mobile.md#66-store-submission)). Rotating the key changes
nothing there. Narrowing the App's permissions, uninstalling it or replacing it breaks that job's
mint too: its summary then lists the uploads to record by hand.

A third consumer is the What's new fold, `.github/workflows/release-notes-fold.yml`, with the same
two permissions: it force-pushes the one branch `bot/whats-new`, which only it writes, and opens or
closes that branch's PR, looked up as `<owner>:bot/whats-new` so a fork's same-named branch is never
touched. It never pushes to `main` itself; its `AUTO_MERGE` switch, on since 2026-11-12, turns on
squash auto-merge for that PR, so it lands once its required checks pass
([`packages/validation/release-notes/README.md`](../../packages/validation/release-notes/README.md)).
Narrowing or replacing the App stops the fold PR too.

**Confirmed end to end on 2026-08-21T17:28Z**, on the first behind PR the sweep ever encountered.
This closes the one claim the design rested on and could not check from a session: that an App
installation token's pushes **create workflow runs**, where `GITHUB_TOKEN`'s do not (GitHub's
documented recursion guard). `docs.github.com` is blocked by the cloud sandbox's egress proxy, so
that half stayed docs-verified until a real sweep exercised it. It has now been observed directly:

```
17:27:53  #1174 merges to main → PR base sync run 157 fires
17:28:02  Mint base-sync app token — success
17:28:09  [pr-base-sync] #1172: behind by 1 — auto-updated via update-branch
17:28:10  Token revoked
17:28:15  CI run 32508320750 starts on the new head          ← the load-bearing observation
17:28:24  check suites begin reporting success on 2fb22e4
```

The resulting head commit `2fb22e4` is authored by `frapp-base-sync[bot]` ("Merge branch 'main'
into …") with no human, no agent and no comment on the thread, and CI ran on it. Under
`GITHUB_TOKEN` those required checks would have sat at "Expected" indefinitely — strictly worse than
not updating, which is why the pre-App code refused to try. An earlier sweep
(run 156, Actions run `32504830354`) had already shown the mint
half: `PR_BASE_SYNC_TOKEN: ***`, `(auto-update enabled)`, and `Token revoked` at cleanup.

**If this ever regresses** — a sweep reports `auto-updated via update-branch` and the PR's required
checks then sit at "Expected" with no run — the fallback is a fine-grained PAT (contents +
pull-requests write) stored directly as `PR_BASE_SYNC_TOKEN`, replacing the mint step. Nothing else
in the sweep changes; the script reads one env var either way.

### Why the App is safe on a public repo

Reviewed 2026-08-21, because this repo is public and the App holds `contents: write`. No finding;
the App is a net improvement on the PAT route it replaced — a one-hour token, revoked at job end and
scoped to one repository, against a credential bound to a person's account at the 90-day expiry
#689 specified. (That PAT was never created, so
this compares against a design, not against something that ran.) What makes it safe:

- **`pr-base-sync.yml` triggers only on `push` to `main`**, so it runs only on commits that already
  reached the default branch. A fork PR cannot trigger it, and untrusted code never executes in a
  job holding the App credentials. _Amended 2026-11-08 (#3599), outside this review:_ it now also
  triggers every 15 minutes on `schedule` (which, like `push`, runs on `main`), and on
  `workflow_run: completed` of `CI` and `Migration drift gate`. `workflow_run` executes
  the **default branch's** copy of the workflow and the script, checks out `main`, and reads no
  artifact or event payload (the script sees only `GITHUB_EVENT_NAME`), so the "only `main`'s code
  runs with the key" property holds. A fork PR can still fire the event (and could name a workflow
  of its own `CI`), so the job `if:` skips any completion whose head repository isn't this one; see
  item 2 of the list below.
- **No `pull_request_target` exists anywhere in `.github/`** — the trigger that would hand full
  secrets to a job running untrusted PR code.
- **No script-injection surface.** The workflow had exactly four `${{ }}` interpolations: three
  secrets and `steps.app-token.outputs.token`. None is event data. _Amended 2026-11-08 (#3599):_ the
  concurrency group and the job `if:` now also read `github.event_name`,
  `github.event.workflow_run.event` and `head_repository.full_name`. The first two are values
  GitHub sets, and the repository name is only compared, so the group never contains PR-authored
  text and none of it reaches a shell. `run:` is a fixed command with no interpolation at all, and no workflow in this repo puts `github.event.*` inside a `run:`.
  Neither `pr-base-sync.mjs` nor `ci-wake.mjs` shells out (no `exec`, `spawn`, or `child_process`,
  transitively through their only imports; `pr-base-sync-workflow.test.mjs` walks the import graph
  and fails on one); all network I/O is `fetch`, and the sole other host call is `readFileSync` on
  `GITHUB_EVENT_PATH`.
- **In these watchdogs the token reaches four code paths, and each merges a PR's base into that PR's head.**
  `PUT /repos/{repo}/pulls/{n}/update-branch` (`updatePrBranch` in `scripts/ci/pr-base-sync.mjs`),
  and, for a conflicted PR whose only change is new shipped-builds entries, the git data API
  writes in `pushRegistryMerge` (`scripts/ci/resolve-registry-conflict.mjs`, #3783): one tree
  (the base tip's tree with the merged registry blob), one commit whose parents are the PR head
  and the base tip, and a **non-forced** update of `refs/heads/<that PR's head branch>`. The
  migration renumber (`pushMigrationRenumber` in `scripts/ci/resolve-migration-order.mjs`, #4558)
  makes the same three writes for a clean PR whose migrations sort before `main`'s, on GitHub's
  test merge of that PR, with only the branch's own new migrations moved and its own changed files
  rewritten. The keep-both merge (`pushAddedLinesMerge` in
  `scripts/ci/resolve-added-lines-conflict.mjs`, 2026-11-14) makes the same three writes for a
  conflicted PR, on the base tip's tree with the branch's changed files and the files both sides
  changed merged in JavaScript; no git runs on PR content. Every read
  and every other write in these watchdogs (wake comments, the alert issue) goes through the job's
  own `GITHUB_TOKEN`, not the App. So the credential's blast radius is "merge a PR's base into that
  PR's head"; **no code path writes to `main`**, and that is a property of the code, checkable by
  grepping for `updateToken` and `pushToken`, rather than a property of live settings. The only
  content a PR author can steer into the registry merge is registry entries that pass
  `parseRegistry`, which their own branch already holds, and into the renumber only their own
  branch's files, renamed and with migration names replaced, and into the keep-both merge only
  lines from their own branch and `main`. Fork heads are skipped explicitly in
  every path, and the token is scoped to this repository, so it could not push to a fork either way.
- Branch protection is a second layer, deliberately **not** the argument — and as of 2026-09-02 the
  reason is narrower than it was. `scripts/configure-branch-protection.mjs` declares `enforce_admins:
  true` and `restrictions: null`, and: (a) that script now reads live protection back and diffs it (`npm run
  configure:branch-protection:verify` exits non-zero on any difference) — a **shipped capability of
  the script**, not something #1383 delivered: that stage-5 issue asked for the read-back, is still
  open, and its body still describes the script as PUT-only, so cite the capability rather than the
  issue. **That read was available to a session from 2026-09-02 until 2026-11-16; since then it is a laptop step by policy** (corrected 2026-11-16, [`agent-infra.md` § GitHub access policy](agent-infra.md#github-access-policy); the 2026-09-02 measurements below are in ADR-20's amendment of that date, (b)). A version before 2026-09-02 called the read "session-dependent" and
  therefore treated the whole layer as not-verifiable-from-a-session, which ADR-20's 2026-09-02 amendment corrected — `GET /repos/{owner}/Frapp/branches/main/protection` returns 200 direct
  (21 required contexts as the roster stood at that read, since reduced by #1637 and by the
  docs-gate retirement; read `ALL_REQUIRED_CHECKS` rather than any count quoted here. Plus
  `strict: true`, `enforce_admins: true`, `required_linear_history: true`,
  `required_pull_request_reviews: null`, measured 2026-09-02) and the verify script exits 0 from
  this sandbox, printing "No changes — live protection already matches this roster." So live `main`
  matches every field that diff compares as of 2026-09-02 — the drift
  `docs/ops/github-branch-protection-runbook.md` records (12 contexts against 17 intended)
  was closed by a run on 2026-08-21. Exit 0 is still not "live matches the roster in full":
  `LOCK_DEPENDENT_FLAGS` excludes `allow_fork_syncing` from the diff while `lock_branch` is
  `false`, so a divergence on that one key stays invisible to a green `:verify`
  (#1580 closed the divergence that existed;
  the exclusion remains). Canonical state, including the roster's current context count:
  [`github-branch-protection-runbook.md`](../ops/github-branch-protection-runbook.md) § Step 1 —
  read it rather than the dated counts above, and do not add new ones here. What survives is
  that a read is a **dated snapshot**, not a standing guarantee: nothing stops `main` drifting again
  between applies, so re-run the verify rather than trusting this date; (b) `restrictions: null` means the push-restriction
  allowlist is **disabled**, which is not the same as "nothing can bypass"; and (c) `bypass_actors`
  live in repository **rulesets**, a layer nothing in this repo configures — `GET
  /repos/{owner}/Frapp/rulesets` returns 200 and reports **one** ruleset (2026-09-02), whose
  contents nobody has read, so a ruleset naming this App would still defeat the claim and nothing
  here rules that out. Treat "the App cannot reach `main`" as resting on the bullet above, which is
  a property of the code.

The residual risk is the private key. One protection is GitHub not passing secrets to
fork-triggered `pull_request` runs. The other is the `automation`
environment's `main`-only branch rule (#2583, set 2026-09-23): a workflow added on a branch to echo
the key is refused the environment. Before that the key was a repository secret, which any such
workflow could read. **Four
changes would break the first, and none should ever be made:**

1. Adding a `pull_request_target` workflow that checks out PR-head code.
2. Adding a `workflow_run` workflow that carries the App key **without a fork guard**.
   `workflow_run` also runs base-repo code with secrets off a fork-PR-derived event; today
   `ci-wake.yml` uses it with no fork guard, which is safe only because it carries `GITHUB_TOKEN` and
   never the key (`deploy-staging.yml` does guard, on `head_repository.full_name`). _Amended
   2026-11-08 (#3599):_ `pr-base-sync.yml` itself now runs on `workflow_run`, guarded the
   `deploy-staging.yml` way. Its job `if:` requires `head_repository.full_name == github.repository`,
   and its concurrency group keeps fork and `main` completions out of the slot group. Keep that
   guard: without it, a fork could add its own workflow named `CI` and fire the App-token job at
   will.
3. Interpolating untrusted event data (a PR title, branch name, or comment body) into a `run:`
   block in any workflow that holds secrets.
4. Widening the App beyond this repository or beyond its two permissions.

One exposure this review does not eliminate: `pr-base-sync.yml` pins `actions/checkout` and
`actions/create-github-app-token` by **mutable major tag**, and the second is the action that
receives the private key. A compromised tag executes in exactly the job that holds it. Both are
`actions/*`, and mutable major tags are this repo's prevailing convention (a handful of third-party
actions aside — `docker/*`, `dorny/paths-filter`, `lycheeverse/lychee-action`), so this is not a
deviation — but it is the shortest path to the key, and SHA-pinning at least the token minter is
the cheapest hardening available if that trade is ever revisited. Count the workflows with
`ls .github/workflows/*.yml` rather than trusting a number written here.

One pre-existing property this rests on: `main` requires **zero** approving reviews — and since
#1340 it is the only branch, so there is no branch anywhere that requires one ([`CONTRIBUTING.md` § PR review requirement policy](../../CONTRIBUTING.md#pr-review-requirement-policy)).
So "only reviewed code runs with the App token" is really "only code merged by someone with
write access" — fine for a single-maintainer repo, and the thing to revisit first if
collaborators are ever added. Note this is about the App token, not about what ships: the
production deploy still requires a human to approve the `production` environment.

## Recheck after a deploy (`scripts/ci/pr-recheck-after-deploy.mjs`)

The base-sync bot's second half (Paul, 2026-11-24). When a deploy gets stuck, for example on a
migration-order race (#4795, #5958), the Migration drift gate goes red on every open PR, and before
this nothing turned it green again after the deploy recovered except each PR's next push.
`pr-recheck-after-deploy.yml` re-runs those gate runs once the recovered state is published.

- **Only the Migration drift gate.** A re-run keeps its run's commit, which for a pull request is
  GitHub's test merge with `main` as `main` stood when the run started. So re-running CI can't pick
  up a fix that has since landed on `main`; a PR whose CI broke because `main` was broken still needs
  `npm run merge:main` from its session. The gate's three jobs read the published migration snapshot
  (staging's and production's applied migrations) when they run, and `migration-drift` also reads
  live `origin/main`. `migration-order` and `migration-replay` still measure the PR against its
  frozen base, so a red that comes from a stale base needs `merge:main` too. Paul chose this scope
  over also merging `main` into red PRs, or re-running failed CI jobs once (2026-11-24).
- **When.** On each successful Migration snapshot run that a deploy started (staging or production).
  The gate reads the databases through that snapshot, so a re-run fired by the deploy itself would
  read the state from before it.
- **Which runs.** Open, non-draft PRs from this repo, most recently updated first, at most 30 a sweep
  (the rest are logged). For each, the newest `pull_request` run of the gate on its head (this
  repo's run, never a fork's at the same SHA) gets `rerun-failed-jobs` when all of these hold:
  - it concluded `failure` and is below attempt 3;
  - when its attempt started, the newest deploy of staging or production had failed, judged by the
    `deploy` job and not the run (a red prune or alert job after a good deploy says nothing about the
    database; a skipped Deploy staging run changed nothing and doesn't count);
  - a deploy of that same environment has succeeded since, and finished before the snapshot that
    fired the sweep started;
  - the PR's head is still the run's head, because a re-run joins the gate's per-PR concurrency group
    and would cancel a newer head's run.
- **Bounds.** A gate that is red for the PR's own reason while every deploy is green is never re-run.
  A run gets one re-run per recovery, because its new attempt starts after it. The attempt cap is a
  backstop. A re-run starts nothing that triggers this workflow again, and merge queue runs are never
  touched. A sweep stops starting PRs after 9 minutes, inside the job's 15.
- **Not covered.** A gate that went red with no failed deploy behind it, such as a snapshot that
  lagged a slow deploy, isn't re-run; push, or re-run it by hand.
- **Signals.** It posts no comment. The re-run's completion reaches a subscribed session through the
  PR-activity webhook like any other run, and the run's summary lists each PR and why it was or wasn't
  re-run.
- **Token.** `GITHUB_TOKEN` with `actions: write`. It holds neither the base-sync App token nor the
  `automation` environment, which is why it is its own workflow beside `pr-base-sync.yml`.
