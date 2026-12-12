---
name: board-sweep
description: >
  Run the Board Sweep routine (2 of 3): once a week, in one session, harvest what last week's PRs
  left for a human (pr-followups), maintain the agent-owned suggestions and file a few new ones
  (issue-curator), find what Frapp Intelligence's suggestions keep getting wrong from people's edits
  (ai-edits-review), then prioritize the triage inbox (issue-triage), and tell the owner only about
  decisions waiting on him. Runs as a Frapp console job (get_start answers a job start for
  board-sweep) and, until it is switched off, as the scheduled "Board Sweep" Claude task. Use when
  either fires, or when asked for the weekly tracker pass.
---

# Board Sweep (routine 2 of 3)

Until 2026-11-06 three routines did this on their own schedules: PR Follow-ups (weekly), the Issue
Curator (weekly) and Issue Triage (daily). Triage had made no writes for weeks, because the inbox
is almost all the owner's own holds, so the three now run once a week as phases of one session
([ADR-16](../../../spec/architecture/adr/adr-16.md) amendment 11). Each phase's skill still owns
how that job is done. This skill owns the order, the one run record, and what reaches the owner.

## Two ways this runs (#7584)

- **As a console job** (Paul, 2026-12-10): the Frapp console starts it on the schedule the owner
  set in its Settings › Jobs, or on Run now, in whichever account has room. You are this one when
  your session began with `get_start` answering a job start whose `scheduled_job` is
  `board-sweep`. Its fixed steps come from that answer; this page is what the job does.
- **As the Claude scheduled task** in the *Frapp scheduled tasks* session, until the owner
  switches it off ([`routines.md` § Console jobs](../../../docs/ci-cd/routines.md#console-jobs-moving-the-routines-over)).
  Each section below says where the two differ, under "When the Claude task runs this".

## The phases, in order

The order matters: each phase files what the next one sorts.

1. **PR follow-ups**: follow [`pr-followups`](../pr-followups/SKILL.md) (audit, harvest, publish
   the Human Action List).
2. **Curate**: follow [`issue-curator`](../issue-curator/SKILL.md).
3. **AI edits review**: follow [`ai-edits-review`](../ai-edits-review/SKILL.md) (added
   2026-12-01, Paul: learn from what people change in Frapp Intelligence's suggestions).
4. **Triage**: follow [`issue-triage`](../issue-triage/SKILL.md), Pass A (the inbox, including
   what phases 1 to 3 just filed), and Pass B (its Backlog batch) only when the console's
   [`backlog-grooming`](../backlog-grooming/SKILL.md) job is off. It is on when the newest
   `routine-schedule: v1 job=backlog-grooming …` line that `frapp-console[bot]` posted on
   [#2966](https://github.com/frapplive/Frapp/issues/2966) (its own comment ending
   `Recorded by the Frapp console (#7584).`) says `on=yes`; then the job grooms the Backlog after
   this run and you skip Pass B. With no such line, or `on=no`, run Pass B. This is the one home of
   that rule, for the console job and the Claude task alike, so the Backlog is never left
   ungroomed while grooming is off.

Inside a phase, its skill wins, with the exceptions below, which this skill owns (Pass B's, above,
is one too):

- **A curator maintenance cap.** The curator's maintenance pass takes one slice of the open
  `suggestion` issues per run, about 30 of them, chosen without state: sort the in-scope issues
  by number, split them into `n = ceil(count / 30)` consecutive groups, and take group
  `$(( $(date -u +%s) / 604800 % n ))`. Weeks walk every group, including issues the curator
  leaves untouched, which an oldest-touched order would revisit forever. Discovery keeps its own
  budget. Without the cap, maintenance alone can use up the run (the
  2026-10-23 Curator run stopped part way through about 213), and triage never runs.

- **One run record.** A phase posts no run record of its own; the record at the end of this run
  covers every phase. As a console job there is none to post: the console records the run itself.
- **One self-maintenance PR.** Collect mechanical drift from every phase and open at most one
  docs-only PR for the whole run, on the
  [self-maintenance allowlist](../../../docs/ci-cd/routines.md#self-maintenance-the-update-themselves-contract).
  Its first push passes the pre-push review gate: run `/diff-review` first, and never bypass it
  with `--no-verify` (nobody is there to make that call). It is never queued or merged by the run.
- **Tracker writes through the console.** As a console job, every change the phases make goes
  through the console's tools where one exists, so it is logged: `create_issue`, `add_comment`,
  `set_priority`, `set_state`, `close_issue`, `reopen_issue`. Use `gh api` only for what they have
  no tool for (a label other than priority and state, a body edit such as an Agent brief or the
  Human Action List, a sub-issue move, a `duplicate` close), as
  [`AGENTS.md` § Work tracking](../../../AGENTS.md#work-tracking) says. A phase skill that names
  `issue_write` or `add_issue_comment` means the console tool for that write.
- **One report.** Each phase's report becomes a section of the run report below.

The marker-count guard and the fidelity probe are run once, before the first body write, and bind
every phase. A guard failure turns body writes off for the whole run. As a console job they guard
only the body writes left to `gh api` (the REST round-trip #7271 found mangling bodies); a write
through a console tool needs neither.

When the run is running out of budget, finish the phase you're in and skip the rest: a skipped
phase is named in the report and the record's second line, and next week's run starts with it.

## Telling the owner

The owner wants a ping only for a real decision. As a console job, nobody reads the session's
final message: the run report goes on the jobs ledger
[#7587](https://github.com/frapplive/Frapp/issues/7587) as one comment, and each **Needs you** item
goes to the owner as a card with `ask` (2 to 4 options, your recommendation first). `ask` allows
three waiting cards: ask the three most urgent, and list the rest under `needs you` on the ledger.
The cards' numbers go under `asked`, and the next run reads each back with `get_card` by its number
(not `list_cards`, which holds only the newest answers), acts on an answered one, and lists one
still open again. *When the Claude task runs this:* the owner reads the run's final message in the
*Frapp scheduled tasks* session, so the ping is the report's **Needs you** line, and no card is
asked.

Either way, the **Needs you** list holds items only when the run found at least one of:

- a new `[human]` or `[pr-followup][human]` item filed this run;
- an owner decision a phase can't make (a spec-vs-code contradiction, a priority he set that looks
  wrong, a blocked epic).

List each one with its issue link and the one-line question, at most about eight lines, with the
most urgent first. Don't list PRs waiting to merge: he merges everything anyway. When nothing needs
him, the line reads "Needs you: nothing."

**Connectors.** The session holds every connector the owner has, write tools included. Use Sentry,
Supabase, Vercel and PostHog for reads only, and never call Stripe, Gmail, Resend or any
messaging connector. A console job lands in whichever account has room, which may lack one a phase
reads (ai-edits-review needs Supabase staging and production): call `report_gap`, skip that phase,
and name it under `phases` on the ledger, as for a phase skipped for budget.

## How the run ends

Work through the phases without stopping to summarize; put any status note in the same message as
your next tool call.

**As a console job**, the last thing you write is the ledger comment on
[#7587](https://github.com/frapplive/Frapp/issues/7587) (`add_comment`), in this format:

```text
board-sweep run: v1 date=YYYY-MM-DD start=<console start number>
phases:    pr-followups done · curator done · ai-edits done · triage A done (or "skipped: <why>")
filed:     #a, #b | none
closed:    #c (reason) | none
moved:     #d triage→backlog P2 | none
asked:     #e (card N: <question>) | none
needs you: #f <one-line question> | nothing
pr:        #g (self-maintenance) | none
next run:  <what the next run should look at first, or "nothing">
```

then one section per phase in the shape its skill specifies. On the first run, if the ledger's body
has no "Board Sweep" format section, append this format to the body under a dated heading (the
body is append-only: add, never rewrite). Post no run record: the console comments it on #2966
when the run ends, and the heartbeat reads it there. Then end as the job's steps say:
`check_in` with state `waiting_for_review` when a card you asked is still open (a `done` check-in
withdraws it before anyone answers), else `done`. When the marker-count guard failed or nothing
could run, say so on the ledger and check in `blocked` with a one-line note instead: the console
then records the run `stopped`, which is what the heartbeat should see.

*When the Claude task runs this:* your last tracker write is the
[run record](../../../docs/ci-cd/routines.md#run-record-all-routines), `routine=board-sweep`:
`done` when every phase ran, or a phase was skipped for budget (name it on the second line);
`stopped` when the marker-count guard failed or nothing could run. Post the record through whichever
GitHub route the session has
([`agent-infra.md` § GitHub access policy](../../../docs/ci-cd/agent-infra.md#github-access-policy));
when no GitHub route works there is no record to post, and never post one for a run you didn't make
or from outside a routine session. The final message is the run
report: a **Needs you** line first (count and the top three), then one section per phase in the
shape its skill specifies, then the self-maintenance PR if any.
