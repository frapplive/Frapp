---
name: backlog-grooming
description: >
  Run the console's Backlog grooming job (#7584): a scheduled job the Frapp console starts on its own, in whichever
  account has room. Close duplicates and done-but-open issues with proof, set priority, area, epic and state in the
  owner's epic order, fix stale "Blocked by" lines, and post one summary on the jobs ledger. Use when a console start's
  get_start names the job `backlog-grooming`, or when asked to groom the backlog the way that job does.
---

# Backlog grooming (a console job)

The Frapp console starts this job on the schedule the owner sets in Settings › Jobs, or when he presses Run now. Its
fixed steps come from `get_start` (`apps/console/src/starts.ts` `START_STEPS.job`); this skill is what the job does. It
takes over the grooming half of [`issue-triage`](../issue-triage/SKILL.md) and follows that skill's rules rather than
restating them: where the two differ, this page says so.

You are done when every issue you looked at is either left right, changed with a reason, or asked about on a card, and
the summary is on the ledger.

## The rules you work under

- **Ownership** is [`issue-triage` § Ownership](../issue-triage/SKILL.md#ownership-organize-freely-destroy-narrowly):
  organize anything, destroy narrowly. One change to it: **before closing anything a person filed** (no `suggestion`
  label), ask on a card with `ask` and leave it open this run. An agent-filed (`suggestion`) issue you may close yourself
  with proof.
- **Tools.** Read the board with `list_board`, `find_issues` and `get_issue`; change it with `set_priority`, `set_state`,
  `add_comment` and `close_issue`, which log who did what. Use `gh api` only for what the console has no tool for: an
  `area:` label (read-modify-write the set), a sub-issue move under an epic, a `Blocked by` line in a body, and closing a
  duplicate with `state_reason: duplicate` ([`AGENTS.md` § Work tracking](../../../AGENTS.md#work-tracking)).
- **Leave alone:** `in-progress` and `in-review` issues (claims belong to `/next`), `routine-state` issues, `parked`
  issues (the owner's hold), and `incident` issues (the owner's: never move or close one).
- **Never** merge, open a pull request, push, start an agent, or touch production or secrets. This job changes the
  tracker only.
- **Baseline first** ([`AGENTS.md` § Work tracking](../../../AGENTS.md#work-tracking)): a bug or polish on what exists
  outranks a new feature of the same epic.

## The owner's epic order (Paul, 2026-12-10)

Rank work in this order, highest first, when you set a priority or choose between two epics:

1. **UI cutover**: [#6440](https://github.com/frapplive/Frapp/issues/6440).
2. **Our chapter to production**: the release-rings epic, [#7333](https://github.com/frapplive/Frapp/issues/7333).
3. **Domains and deploys.**
4. **Migration.**
5. **Recruitment** is tabled: leave its issues where they are, and don't raise their priority.

For 3 and 4, find the open epic by its title on the board. When you can't tell which epic an issue belongs to, leave
its epic as it is and name it in the summary.

## The run

1. **Read the ledger first.** The newest comments on
   [#7587](https://github.com/frapplive/Frapp/issues/7587) say what earlier runs did and left. For each card an earlier
   run lists under `asked`, read it with `get_card` (by its number, not `list_cards`, which holds only the newest
   answers): carry out an answered one (close as done, close as duplicate, or leave open) and comment on the issue what
   was decided and by whom; list one still open under `asked` again, so the next run looks once more. No session is
   handed these answers: this step is the only one that acts on them.
2. **Duplicates.** For each pair you find, keep the older or the one with more context, link the other to it in a
   comment, and close it as a duplicate (agent-filed) or ask (person-filed).
3. **Done but open.** An issue whose work merged (a merged pull request that names it, or the code shows it done)
   is closed with that proof in the comment (agent-filed) or asked about (person-filed). An issue a check proves still
   open stays open: say what you checked.
4. **Reclassify.** For each open Backlog issue you reach, oldest-touched first: set a missing priority, fix one the epic
   order or baseline-first contradicts, add the `area:` label it lacks, put it under its epic when it clearly belongs,
   and move a `triage` item that is ready to the Backlog. **Never overwrite a priority a person set** without asking on
   a card. Cover as many as you can do well; the next run carries on from the ledger.
5. **Blocked by.** For each `Blocked by #N` line where `#N` is closed, remove the line (or comment that it is
   unblocked where you can't edit the body), and say so in the summary.
6. **Summary.** One comment on [#7587](https://github.com/frapplive/Frapp/issues/7587), in the format the ledger's body
   gives, naming every issue you changed or asked about, with each card's number under `asked`. When `ask` refused because three of your cards already wait,
   list the closes you would have asked about under `next run`.
7. End as the job's steps say: `check_in` with state `waiting_for_review` when a card you asked this run is still
   open (a `done` check-in withdraws it before anyone answers), else `done`. The console records the run on the
   heartbeat issue (#2966) itself; post no `routine-run` line.

## When something is missing

A tool refused, a host blocked, a connector absent: call `report_gap` first, then carry on with what you can do, and
name it in the summary. If the console's tools are missing altogether, stop: this job runs only through them.
