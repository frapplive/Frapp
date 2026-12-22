---
name: weekly-upkeep
description: >
  Run the Weekly Upkeep routine (3 of 3): once a week, fix one hygiene theme in the code
  (hygiene-scan); open at most one PR and never a second while one is open. Use when the
  scheduled "Weekly Upkeep" routine fires.
---

# Weekly Upkeep (routine 3 of 3)

Every week runs [`hygiene-scan`](../hygiene-scan/SKILL.md). That skill owns the work. This one owns
the slice it reads, the open-PR rule and the record. There is no docs sweep: a doc is fixed when
someone reads it and finds it wrong ([ADR-16](../../../spec/architecture/adr/adr-16.md) amendment
11 has the history).

## This week's slice

```bash
echo "hygiene group=$(( $(date -u +%s) / 604800 % 5 ))"   # weeks since the epoch; each starts Thursday 00:00 UTC
```

The Wednesday 23:07 ET fire is already Thursday in UTC, so a run that starts hours late, or a
manual re-run any time before the next Wednesday evening, gets the same group. A manual run on a
Wednesday before 00:00 UTC gets the previous week's. Each group comes round every fifth week.

## One upkeep PR at a time

Before starting, list open PRs from `claude/hygiene-scan-*` branches. If one is open, don't open
another: service it instead (merge `main` if it is behind and conflicts, fix a failure your earlier
run's change caused, answer review threads), then run the lenses read-only, write the ledger and
end.

Inside the phase its skill wins, except for that rule, the group printed above, and the run record,
which this skill posts.

## Telling the owner

The owner reads the run's final message in the *Frapp scheduled tasks* session, so the ping is
its first line. When the run opens a PR, that line is the PR link and its one-sentence theme. He
merges it without being asked, so don't phrase it as an ask. A **Needs you** item from the phase's
report goes right under it. With neither, the first line is "Nothing needs you this run."

**Connectors.** The session holds every connector the owner has, write tools included. Use Sentry,
Vercel and PostHog for reads only, and never call Supabase, Stripe, Gmail, Resend or any messaging
connector.

## How the run ends

The phase's own ending rules apply. Your last tracker write is the
[run record](../../../docs/ci-cd/routines.md#run-record-all-routines), `routine=weekly-upkeep`,
with the outcome the phase's skill would have given its own record (`stopped` when a push, the
pre-push hook or the sandbox bringup ended it early). Append ` sandbox=<state>` to the record
line, copied verbatim from what `node scripts/ci/sandbox-state.mjs` prints just before you post it,
never written by hand, whatever the outcome ([rule 4](../../../docs/ci-cd/routines.md#run-record-all-routines)). Its second line is `hygiene-scan:`, then what
happened. The final message is the phase's run report, under the first line above.
