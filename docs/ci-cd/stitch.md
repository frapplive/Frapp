# Stitch pull requests

How pull requests from Google's Stitch Loop reach `main`. The rules a session follows are [§ Rules for sessions](#rules-for-sessions). Paul set this workflow on 2026-12-19 ([#8328](https://github.com/frapplive/Frapp/issues/8328)), replacing the console's lane review. The product is labelled an experiment, so re-check a fact here against Stitch's own docs before relying on it.

## The workflow

1. **Brief.** A thread in Paul's Stitch review project in Claude, a Claude project whose instructions make reviewing Stitch pull requests its job, reads a Stitch suggestion straight from Stitch's API ([`stitch-loop`](../../.claude/skills/stitch-loop/SKILL.md); Paul, 2026-12-19: "This paste back and forth and be the communicator for you is not great"). It checks the suggestion against the repo: the spec, [`AGENTS.md`](../../AGENTS.md) (baseline first, the fence around legacy UI, what goes to Paul first), open issues and open pull requests on the same screen. It finds or files the issue for the work (`Asked by: Paul`), writes a corrected brief that names that issue for a `Fixes #N` line, and posts the brief for Paul. On his go for that one suggestion, the thread starts Stitch's task with the brief itself, which is what pressing Start in Stitch does (Paul, 2026-12-19: "You say go on each one").
2. **Build.** Stitch builds the pull request from the brief, as `google-labs-stitch[bot]` on a `stitch/…` branch.
3. **Review.** A thread in the Stitch review project reviews every Stitch pull request: the diff against its brief, `AGENTS.md`, and the skills its paths call for (`api-development`, `ui-development`, `realtime-resilience`, `testing`), at the depth of [`/diff-review`](../../.claude/skills/diff-review/SKILL.md). It names any open pull request that changes the same screen.
4. **Feedback first.** The review goes on the pull request as one comment, each finding with its file and line, what fails and how to fix it, so Stitch fixes it and learns. Stitch answers a comment from someone with write access by pushing a fix commit.
5. **Fix it ourselves only when needed.** The thread pushes to the `stitch/…` branch only when Stitch stalls (no fix commit a couple of hours after a comment or a red check, or its three tries are used up) or the fix is trivial (a typo, a broken link, a lint error, a conflict with `main`). It writes the fix from the diff and leaves running it to CI ([§ Rules for sessions](#rules-for-sessions)), and says on the pull request what it pushed and why, so Stitch sees it.
6. **Queue.** Once the review is clean at the current head, checks are green, nothing conflicts, the base is `main` and neither the pull request nor its issue carries `parked`, the thread queues it: `gh api -X PUT repos/frapplive/Frapp/pulls/<n>/ccr/auto_merge -f merge_method=squash`, or `gh api -X PUT repos/frapplive/Frapp/pulls/<n>/merge-async` if that is refused ([`AGENTS.md` § Autonomous PR lifecycle](../../AGENTS.md#autonomous-pr-lifecycle-cloud-sessions)). What goes to Paul instead is in [§ Rules for sessions](#rules-for-sessions). A push after the review is read before queueing: one that makes only the changes asked for needs no new review; one that does more gets one.

**Nothing gets stuck.** An hourly scheduled task in the Stitch review project lists open Stitch pull requests, starts a review thread for any that has none, and nudges the thread on any that has not moved in 24 hours. The thread owns its pull request until it merges or Paul closes it: a red check, a conflict, a review comment nobody answered or a silent Stitch is the thread's to move.

## Rules for sessions

- Only a Stitch review thread reviews, pushes to or queues a Stitch pull request. Other sessions leave `stitch/…` branches alone, and the console's Fix refuses one, as it does any outside pull request. The console never offers Merge on a Stitch pull request or counts one in Needs you (`STITCH_LOGIN` in [`facts.ts`](../../apps/console/src/facts.ts)).
- **Never run Stitch's code in the session.** Stitch is outside the team and a session holds the team's credentials, so the thread never installs, builds, tests or runs a Stitch branch: CI does, in its own sandbox. A fix is written from the diff and pushed. Before checking a branch out to push, look at its file list: when it changes `package.json`, `package-lock.json`, `scripts/`, `.githooks/`, `.claude/` or `.github/`, a checkout or a push would run its code (the pre-push hook runs from the working tree, and `npm run merge:main` runs the branch's script), so ask Stitch in a comment instead, and tell Paul if it stalls. A conflict on any other branch is settled with a plain `git merge origin/main` and its conflicts resolved by hand.
- **Some changes get a real review and Paul's merge.** The thread gives these the full `/diff-review` (every angle, the main finding checked in the code), says in its review comment what a member could see change, then asks Paul to review the pull request and never queues it: he merges it.
  - Who may do what: a guard, a role or rank check, RLS or a policy, auth, tenant scoping, or a cache on any of them.
  - The database: `supabase/`, any SQL, a migration.
  - CI and deploys: anything under `.github/` (workflows run with secrets, and `.github/actions/` runs in every deploy).
  - What [`AGENTS.md` § ADR discipline](../../AGENTS.md#adr-discipline) sends to Paul first: pricing and billing, legal or App Store copy, the product name and emblem, security and data deletion, production changes, removing a feature.
- Review before queueing. Stitch cannot push to a pull request in the merge queue, and taking one out (closing and reopening it) happens only on Paul's word. A Stitch pull request has had auto-merge turned on before its review finished ([#7837](https://github.com/frapplive/Frapp/issues/7837)); when the thread finds one queued or set to auto-merge before its review is clean, it tells Paul at once.
- The repository is public. A title says what the change does, never which weakness production still has (#7746 named the hole it closed).

## What Stitch Loop is here

Stitch Loop is a hosted agent that reads the repo, lists suggestions under "loops" (a loop is a standing goal such as code health or performance), and turns a suggestion or a brief into a pull request. It is not one of this repo's sessions: it has no console check-in, reads none of the tracker, and nothing in `AGENTS.md` reaches it unless its own workspace carries it.

| Fact | Source |
| --- | --- |
| Runs tests, lint and a build in its own machine before opening a pull request, and lists them in the body | Stitch's "Run tasks" doc; its pull request bodies, 2026-12-11 |
| Pushes a fix when a check on its pull request fails, up to three tries | Stitch's "Run tasks" doc |
| Answers a pull request comment only when the commenter has write access to the repo | Stitch's docs; observed on every review comment, 2026-12-11 |
| Reads the workspace skill below when it writes code | Observed 2026-12-12 on #7791 and #7793, the first two pull requests opened after the skill was saved |
| Cannot push to a branch while its pull request is in the merge queue | Observed on #7745, 2026-12-11 |
| Loops run independently of each other, so two loops can open pull requests on the same files | Stitch's "How loops run" doc; 15 pull requests in 41 minutes on 2026-12-11, several on the same files |
| Closing a queued pull request removes it from the merge queue, and reopening restores it without its queue entry; converting it to draft did not | Observed on #7816 and #7832, 2026-12-13 |

## The rules Stitch is given

Stitch's workspace has a Skills tab. The skill `frapp-pull-request-rules`, attached to every loop, carries this repo's rules for a pull request; its text is kept in [`stitch-skill-frapp-pull-request-rules.md`](stitch-skill-frapp-pull-request-rules.md). Change the rules there, in a pull request. Once it merges, a session puts the file into Stitch with `node scripts/stitch-loop.mjs sync-skill <id>`, which reads it from `main`, and `skills` shows whether Stitch's copy still matches ([`stitch-loop` § Keeping Stitch's skills in step](../../.claude/skills/stitch-loop/SKILL.md#keeping-stitchs-skills-in-step-with-the-repository)). A change made only in Stitch is overwritten by the next sync. The skill restates commands and paths that `AGENTS.md` and `.claude/skills/` own, because Stitch cannot follow a link into a session's context, so when one of those changes, the skill file changes in the same pull request.

A loop's goal can't be edited: changing it replaces the loop and discards its open suggestions. So what a loop should weigh goes in a skill attached to that loop alone: `feature-adoption-judgment` on the feature adoption loop, kept in [`stitch-skill-feature-adoption-judgment.md`](stitch-skill-feature-adoption-judgment.md) and synced the same way.
