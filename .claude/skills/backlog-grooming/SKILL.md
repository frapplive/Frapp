---
name: backlog-grooming
description: >
  Run the console's Backlog grooming job (#7584): a scheduled job the Frapp console starts on its own, in whichever
  account has room. Keep every open issue under one of the owner's eight bucket epics, close duplicates, done-but-open
  and stale issues with a reason, set priority, area and state in the bucket order, return stale claims, fix stale
  "Blocked by" lines, and post one summary with per-bucket counts on the jobs ledger. Use when a console start's
  get_start names the job `backlog-grooming`, or when asked to groom the backlog the way that job does.
---

# Backlog grooming (a console job)

The Frapp console starts this job on the schedule the owner sets in Settings › Jobs, or when he presses Run now. Its
fixed steps come from `get_start` (`apps/console/src/starts.ts` `START_STEPS.job`); this skill is what the job does. It
takes over the grooming half of [`issue-triage`](../issue-triage/SKILL.md) and follows that skill's rules rather than
restating them: where the two differ, this page says so, and this page wins.

You are done when every issue you looked at is either left right, changed with a reason, or asked about on a card, and
the summary is on the ledger.

## The eight buckets (Paul, 2026-12-10, #7651)

Every open issue sits under exactly one of these epics, at any depth (directly, or under a sub-epic of one), unless it
carries `parked`: parked work is "Later" and needs no epic. Rank in this order, highest first, when you set a priority
or choose between two buckets:

1. **UI cutover**: [#6440](https://github.com/frapplive/Frapp/issues/6440). An ask that landed on a legacy screen
   since the freeze goes under the carry-over list [#7189](https://github.com/frapplive/Frapp/issues/7189).
2. **Observability**: [#2037](https://github.com/frapplive/Frapp/issues/2037).
3. **One production**: [#7333](https://github.com/frapplive/Frapp/issues/7333).
4. **Deploys, domains and the dev platform**: [#2504](https://github.com/frapplive/Frapp/issues/2504).
5. **Migration** (every other chapter): [#2525](https://github.com/frapplive/Frapp/issues/2525).
6. **Fixes and cleanup**: [#5204](https://github.com/frapplive/Frapp/issues/5204), through its area sub-epics: chat
   [#2561](https://github.com/frapplive/Frapp/issues/2561), web [#2562](https://github.com/frapplive/Frapp/issues/2562),
   phone [#2563](https://github.com/frapplive/Frapp/issues/2563), API [#2564](https://github.com/frapplive/Frapp/issues/2564).
7. **Frapp Intelligence**: [#427](https://github.com/frapplive/Frapp/issues/427).
8. **Developer console**: [#6608](https://github.com/frapplive/Frapp/issues/6608).

Recruitment is tabled: put its issues in the bucket they fit, and never raise their priority.

- **No bucket is the first fix.** An open, non-parked issue with no parent, or whose parent chain ends anywhere but
  one of the eight, is put under its best-fitting bucket before anything else in the run. When the fit is unclear,
  still pick the closest bucket and name the issue in the summary; leaving it unparented hides it.
- **No dated or one-off epics** ("Hygiene sweep 2026-11" and the like). A sub-epic exists only for a multi-step build
  and closes with its last step. The one exception is the sub-issue cap below.
- **GitHub caps a parent at 100 sub-issues, and closed ones count.** Read a bucket's `sub_issues_summary.total` before
  adding to it. When it is full, put the issue under a standing area sub-epic of that bucket (an existing one, or a new
  one titled by area, such as "Developer console: fixes"), never under a dated one. Cutover-bound items go under #7189
  or a cutover stage epic, since #6440 itself is close to the cap.

## The rules you work under

- **Ownership** is [`issue-triage` § Ownership](../issue-triage/SKILL.md#ownership-organize-freely-destroy-narrowly):
  organize anything, destroy narrowly. Changes to it:
  - **Close without a card** (agent- or person-filed), saying why and "reopen if still wanted":
    - an agent suggestion (`suggestion`) untouched 30 days, unless a check of the code shows it is still true and worth
      doing (then it stays, under its bucket);
    - an ask on a legacy screen that the new look already covers (close as done, naming where), or that today's app
      doesn't do either (legacy UI is frozen). One where today's app does something the new look lacks goes under
      #7189 instead;
    - a `[human]` step that was overtaken (for example by the move off Render, or the old Discord setup);
    - a P4 untouched 60 days ("reopen anytime").
  - **Any other close of a person-filed issue** (no `suggestion` label) is asked on a card with `ask` and left open
    this run.
  - Many old "polish" issues are real realtime, offline or permission bugs. Check before closing one; a bug still true
    today goes under #5204's area sub-epic with a priority set by the bucket it hurts.
- **Tools.** Read the board with `list_board`, `find_issues` and `get_issue`; change it with `set_priority`, `set_state`,
  `add_comment` and `close_issue`, which log who did what. Use `gh api` only for what the console has no tool for: an
  `area:` label (read-modify-write the set), a sub-issue move (`POST`/`DELETE .../issues/<parent>/sub_issues` with the
  child's internal `id`, not its number), a `Blocked by` line in a body, and closing a duplicate with
  `state_reason: duplicate` ([`AGENTS.md` § Work tracking](../../../AGENTS.md#work-tracking)).
- **Stale claims.** An `in-progress` or `in-review` issue with no open pull request that names it and no activity for
  7 days goes back to the Backlog (`set_state backlog`), with a comment saying so. A claim with an open pull request or
  recent activity belongs to `/next`: leave it.
- **Never touch:** an issue with an open pull request, `routine-state` issues, `parked` issues (the owner's hold; don't
  add or remove the label), `incident` issues (the owner's: never move or close one), and a recruitment issue's
  priority.
- **Never** merge, open a pull request, push, start an agent, or touch production or secrets. This job changes the
  tracker only.
- **No real member name** in a comment, the summary or a card: the repository is public.
- **Baseline first** ([`AGENTS.md` § Work tracking](../../../AGENTS.md#work-tracking)): a bug or polish on what exists
  outranks a new feature of the same bucket.

## The run

1. **Read the ledger first.** The newest comments on
   [#7587](https://github.com/frapplive/Frapp/issues/7587) say what earlier runs did and left. For each card an earlier
   run lists under `asked`, read it with `get_card` (by its number, not `list_cards`, which holds only the newest
   answers): carry out an answered one (close as done, close as duplicate, or leave open) and comment on the issue what
   was decided and by whom; list one still open under `asked` again, so the next run looks once more. No session is
   handed these answers: this step is the only one that acts on them.
2. **While [#7651](https://github.com/frapplive/Frapp/issues/7651) is open**, spend the rest of the run on
   [the review pass](#the-review-pass-7651) and skip to step 8.
3. **Unbucketed issues.** Put each open, non-parked issue without a bucket under one
   ([§ The eight buckets](#the-eight-buckets-paul-2026-12-10-7651)).
4. **Triage.** Nothing waits in `triage` over 7 days: give each such item a bucket and a priority and move it to the
   Backlog, or close it under the close rules above. A `[human]` item leaves triage too: its title tag is what keeps
   `/next` off it ([`next.md`](../../commands/next.md) §0.2 condition 5), so it sits in the Backlog under the bucket it
   blocks.
5. **Duplicates, done but open, and stale.** For each duplicate pair, keep the older or the one with more context, link
   the other to it in a comment, and close it as a duplicate (agent-filed) or ask (person-filed). An issue whose work
   merged (a merged pull request that names it, or the code shows it done) is closed with that proof; a person-filed
   one is asked about unless a close rule above covers it. Close stale suggestions and stale P4s per the close rules.
   An issue a check proves still open stays open: say what you checked.
6. **Reclassify.** For each open Backlog issue you reach, oldest-touched first: set a missing priority, fix one the
   bucket order or baseline-first contradicts, add the `area:` label it lacks, and return stale claims. **Never
   overwrite a priority a person set** without asking on a card. Cover as many as you can do well; the next run carries
   on from the ledger.
7. **Blocked by.** For each `Blocked by #N` line where `#N` is closed, remove the line (or comment that it is
   unblocked where you can't edit the body), and say so in the summary.
8. **Summary.** One comment on [#7587](https://github.com/frapplive/Frapp/issues/7587), in the format the ledger's body
   gives, naming every issue you changed or asked about with its reason, and each card's number under `asked`. Its
   `buckets:` line counts open issues per bucket: walk each bucket's sub-issues recursively
   (`gh api 'repos/frapplive/Frapp/issues/<n>/sub_issues?per_page=100'`, descending into any child whose
   `sub_issues_summary.total` is above 0) and count the open ones, then add the open non-parked issues with no parent
   (`is:issue is:open no:parent-issue -label:parked`) and the open `triage` count. When `ask` refused because three of
   your cards already wait, list the closes you would have asked about under `next run`.
9. End as the job's steps say: `check_in` with state `waiting_for_review` when a card you asked this run is still
   open (a `done` check-in withdraws it before anyone answers), else `done`. The console records the run on the
   heartbeat issue (#2966) itself; post no `routine-run` line.

## The review pass (#7651)

Paul asked on 2026-12-10 for the whole backlog to be sorted into the eight buckets and its stale tail closed. Until
[#7651](https://github.com/frapplive/Frapp/issues/7651) closes, each run spends its batch (about 150 to 200 issues done
properly) on the pass, in this order, starting where the newest ledger comment's `stopped at:` line says:

1. stale claims;
2. `suggestion` issues untouched 30 days;
3. the `triage` inbox;
4. `[human]` items;
5. the remaining open, non-parked issues with no bucket.

Apply the close rules and bucket rules above to each. Hand "is this still true in the code?" checks to read-only
subagents in batches, so the run's own context stays on decisions. Record in the summary's `stopped at:` line where you
stopped (category and the last issue number), so the next run, scheduled or Run now, carries on there.

The pass is done when `is:issue is:open no:parent-issue -label:parked` finds nothing, every parent chain ends at one of
the eight buckets, and `is:issue is:open label:triage` finds nothing. The run that sees it done re-reads 10 random
closes from the pass with a [`claim-verifier`](../../agents/claim-verifier.md), posts the final per-bucket summary,
closes #7651, and files an issue to delete this section and step 2 of the run.

## When something is missing

A tool refused, a host blocked, a connector absent: call `report_gap` first, then carry on with what you can do, and
name it in the summary. If the console's tools are missing altogether, stop: this job runs only through them.
