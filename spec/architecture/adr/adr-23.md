### ADR-23: Multi-agent budget — one big review, everything else small, explicit effort (2026-09-23)

**Decision:** Keep the discover-or-code, then verify-independently loop, but spend agents in one place.

- **`/diff-review` is the only fan-out allowed to be big.** It is the review gate on every push, so
  it runs through the saved workflow [`frapp-review`](../../../.claude/workflows/frapp-review.js),
  whose shape is fixed in code. No other review (a `/next` lens pass, an ad-hoc adversarial
  re-review of a fix) is layered on top of it. **Corrected 2026-11-27:** a layered review is now the
  session's call ([amendment 3](#amendment-3-2026-11-27-the-caps-outside-the-review-become-judgment)).
  **Corrected 2026-09-24:** only a branch's first
  review, and a re-review large enough to count as new work, runs the workflow now; see
  [amendment 1](#adr-23-amendment-1--the-first-round-is-the-thorough-one-2026-09-24).
- **Finders bundle angles.** One `diff-finder` holds two or more angles: 4 finders at `high` instead
  of one per angle, 2 on a small diff or a re-review of fix commits. **Corrected 2026-09-24:** every
  workflow round adds the acceptance-and-tests finder, and a fix-round re-review has no finders
  (amendment 1).
  **Corrected 2026-12-16:** 2 correctness finders (1 under 150 lines) plus the criteria finder, and
  the invariants finder unless the diff is only screens, prose and tests
  ([amendment 5](#amendment-5-2026-12-16-review-against-the-brief-skip-style)).
- **One verifier per deduped candidate, a second only on REFUTED.** The first `claim-verifier`
  checks whether the failure scenario reproduces. Only if it says `REFUTED` does a second one, on a
  materiality lens, look independently. The candidate is kept unless both say `REFUTED`.
  **Corrected 2026-09-24:** candidates at the same line go to one verifier together, with a verdict
  for each (amendment 1).
- **A re-review covers only what changed.** After a fix commit, the gate reviews the commits since
  the last reviewed one, with two finders. `scripts/diff-review-scope.mjs` decides, trusting only
  markers the gate wrote with a kind (`full` or `delta`) on commits of this branch. A merge since
  the last review means a full review again, because a merge can hide a change from any diff.
  **Corrected 2026-09-24:** a small re-review is now inline, with no finders; a clean merge of
  `main` no longer forces a full review, and a marker records only that a review ran (amendment 1).
- **Everything else stays small.** `workflowSizeGuideline: "medium"` in `.claude/settings.json`
  tells the model to keep workflows under 10 agents; it is advisory text, not a cap. The repo adds
  at most 5 agents per fan-out step, which nothing enforces. Verification outside the gate is one
  opinion per claim, with up to 5 claims batched into one `claim-verifier`. Ultracode doesn't lift
  either limit. **Corrected 2026-11-27:** all of this bullet is removed; sizing is the session's call
  ([amendment 3](#amendment-3-2026-11-27-the-caps-outside-the-review-become-judgment)).
- **Every workflow agent sets its effort:** `medium` by default, `high` for finders and hard
  judgment, never `xhigh`. **Corrected 2026-11-27:** removed outside `frapp-review.js`, which still
  sets effort on every agent ([amendment 3](#amendment-3-2026-11-27-the-caps-outside-the-review-become-judgment)). Procedure: [`multi-agent` skill](../../../.claude/skills/multi-agent/SKILL.md).

**Rationale:** One ultracode session on 2026-09-22 spent far more than its outputs needed, mostly
on verification. Per-workflow totals from the harness task notifications:

| Run | Agents | Subagent tokens |
|---|---|---|
| Implement 2 tracks, then review | 75 | ~5.6M |
| Review of a 35-file mobile diff | 79 | ~5.4M |
| Review of a 5-file API fix | 36 | ~1.9M |
| Each fix-and-re-review round | ~18 | ~1.2M |
| One fix round with "adversarial" re-review (6 finders, 2 verifiers per candidate) | 51 | ~2.5M |

The 79-agent review was 8 finders (one per angle, up to 6 candidates each), 2 verifiers per
candidate on different lenses, and a gap sweep: 8 + 35 × 2 + 1. All 35 candidates survived, so the
second verifier changed no outcome there. The verifiers did split on roughly 2 to 4 real low or
medium findings per review, and the keep-if-either rule saved them. A single verifier that drops on
REFUTED would have lost about half of those.

Escalating only on REFUTED keeps them. Under keep-if-either, the second vote can change the outcome
only when the first is REFUTED, so running it only then makes the same keep-or-drop call on every
candidate, provided the same two verifiers vote and the second doesn't see the first verdict. The
cost is about 1 + (refute rate) verifiers per candidate instead of 2; on the 79-agent review, about
39 instead of 70. The verifiers are not quite the same: they now run at `medium` and `high` effort
where the 2026-09-22 pair inherited `xhigh`, so per-vote recall is unmeasured. That is the first
thing to check if the trigger below fires.

Two facts about the harness (Claude Code 2.1.280, read from the CLI bundle and its docs) shaped
the rest:

- *The harness's own review is leaner.* Its bundled `/code-review` never uses more than one
  verifier per deduped candidate. For Opus-family models it now runs medium and high as a single
  inline pass with no verifiers at all (its 2.1.274 changelog: "leaner inline review prompts …
  instead of spawning many review subagents"). What pushed counts up was the harness's ultracode
  guidance ("token cost is not a constraint", a "3–5 vote adversarial pass" for thorough asks),
  which this repo's instructions outrank.
- *Ultracode pins the session to `xhigh`, and subagents inherit it.* Opus 5.5 defaults to `medium`.
  Measured 2026-09-23 from the `"effort"` field in subagent transcripts: a workflow `agent()` with
  `effort: 'medium'` ran at medium, and a `claim-verifier` launched with `effort: 'high'` ran at
  high. Without it, every workflow agent and every Agent-tool launch ran at xhigh. Agent files can
  declare `effort` too, but they load at session start, so whether that field beats ultracode's
  xhigh was not measured.
  *Corrected 2026-09-30:* since Claude Code 2.1.284, ultracode is its own `/effort` toggle and
  leaves the effort level alone (only `ultracode` given as the level itself means `xhigh`), so a
  session runs at `xhigh` because that level was set, not because ultracode is on. The open question
  is answered too: in a session at `xhigh`, `diff-finder` ran at `high` and `claim-verifier` at
  `medium`, so agent-file `effort` wins. Current facts:
  [`multi-agent` § Effort](../../../.claude/skills/multi-agent/SKILL.md#effort).

**Alternatives rejected:**

- *Two verifiers per candidate, always.* It makes the same decisions as escalation at about twice
  the verifier cost.
- *A strict single vote (REFUTED drops it).* It is the cheapest, but it loses real split-verdict
  findings.
- *`workflowSizeGuideline: "large"` (under 50).* It would loosen every workflow to fit the one
  review that legitimately needs more. The gate's size is fixed by `frapp-review.js` instead.
- *A PreToolUse hook on `Workflow`.* A hook can't count the agents a script will spawn, and a named
  workflow call doesn't expose its script to the hook.
- *`CLAUDE_WORKFLOW_NAME_ONLY`.* It limits the tool to bundled workflows, which would drop
  `frapp-review`, and a settings file can't set it.
- *The `+500k` turn budget.* Nothing in 2.1.280 sets it, so its ceiling never triggers.
- *The "Large workflow" warning.* It fires at 25 agents or 1.5M projected tokens, but it only shows
  in the UI, never reaches the model, and is hidden under ultracode.

**Consequences:**

- A second copy of the review shape is a defect. `frapp-review.js` owns the bundles, caps and
  verify rule; the [`diff-review` skill](../../../.claude/skills/diff-review/SKILL.md) owns the
  angle definitions and reporting. **Corrected 2026-09-24:** the angle definitions moved to
  [`angles.md`](../../../.claude/skills/diff-review/angles.md) beside the skill, so finders read
  them without the procedure.
- `/next` under ultracode drops its separate five-lens pass. Acceptance criteria and test adequacy
  became one extra finder inside the gate, run in its own worktree so it can mutate source to prove
  a test bites (#2414). **Corrected 2026-09-24:** that finder now runs in every workflow round, not
  only under ultracode (amendment 1).
- `skipWorkflowUsageWarning` was removed from `.claude/settings.json`. The CLI reads it only from
  user, local, flag and policy settings, so the project value never did anything.

**Trigger to revisit:** A review that follows these rules misses a defect that the old shape would
have caught, or a Claude Code release changes how effort, the size guideline or saved workflows
behave. Tracking: #2482.

#### ADR-23 amendment 1 — the first round is the thorough one (2026-09-24)

**Decision:** A branch gets one thorough review. Every later round reviews only what changed, and a
small round is reviewed inline.

- **First round (`mode: full`):** one shape, with no effort levels, no ultracode variant and no cap
  on reported findings. It runs 4 bundled finders (2 under 150 changed lines) and the
  acceptance-and-tests finder in its own worktree. **Corrected 2026-12-16:** 2 correctness finders
  (1 under 150), the criteria finder, and the invariants finder unless the diff is only screens,
  prose and tests ([amendment 5](#amendment-5-2026-12-16-review-against-the-brief-skip-style)). Each flagged line then gets one `claim-verifier`,
  and a second lens only on REFUTED. The gap sweep, which ran only at `xhigh`, is gone.
- **Later rounds (`mode: delta`):** under 300 changed lines since the last reviewed commit, the agent
  reviews the delta inline against the same angles, with no subagents. At 300 lines or more it is new
  work, and it gets the workflow with 2 finders plus the acceptance-and-tests finder. **Corrected
  2026-12-16:** 1 correctness finder plus the criteria finder, and the invariants finder as above
  (amendment 5).
  `package-lock.json` and `openapi.json` don't count toward the 300. The number lives in
  `INLINE_MAX_LINES` in `scripts/diff-review-scope.mjs`.
- **Clean merges of `main` carry the review.** The delta is HEAD against the last reviewed commit
  with the current `main` merged in cleanly (`git merge-tree --write-tree`). It holds fix commits and
  any hand edit inside a merge commit, and none of `main`'s own changes. If the reviewed commit
  conflicts with `main`, the branch gets a full review, as before.
- **The hook accepts a commit that adds nothing unreviewed.** `.githooks/pre-push` asks
  `scripts/diff-review-scope.mjs --check` about every pushed tip, which passes a marked commit, one
  already on `origin/main`, or one whose delta is empty. A clean base sync then needs no review at
  all. That replaces the `merged` marker kind; a marker now records only that a review ran. The
  script trusts a marker as a review base only on the branch's own first-parent line, and never an
  empty one: those predate kinds and were written by `touch` after reviews that could cover part of
  the branch.
- **Candidates at one line are verified together**, by one verifier returning a verdict per finding.
  That replaces the streaming dedup chain and the workflow's verify-only mode.

**Rationale:** On 2026-09-24 Paul reported that the gate burned usage before every PR and re-ran
when it didn't need to. The marker is per commit, so every fix commit launched a workflow re-review:
by the 2026-09-23 shape, 2 finders plus a verifier for each of up to 12 candidates. Every merge of
`main` reset the branch to a full review: 4 to 6 finders (under ultracode, the acceptance finder
and the gap sweep) plus a verifier for each of up to 46 candidates. Those counts are derived from the shape, not measured on a run; the only measured
re-review cost is the pre-ADR ~18 agents and ~1.2M tokens in the table above. Babysitting one PR
through CI fixes, review comments and base syncs could run the workflow half a dozen times. Most of those runs reviewed code that had
already passed a review, or a few lines written to answer one. #2490 also recorded that #2487's own
review rounds went mostly to the machinery it added (marker kinds, merge semantics, dedup edge
cases), so this amendment removes more machinery than it adds.

**What it gives up:**

- A fix round loses its independent verifier. The agent reviews its own fix. That is acceptable
  because the fix answers a finding that was already verified, is under 300 lines by construction,
  and still has to pass CI. The independent pass stays where it decides the most, on the first round.
- A clean merge of `main` is trusted. A semantic break between `main` and a branch that merges
  cleanly as text is left to CI (types and tests), as it already was for any PR that `main` moved
  under.
- Sessions without ultracode now run the acceptance-and-tests finder in every workflow round (one
  more finder). Ultracode sessions lose the gap sweep (one fewer finder, plus its verifiers).
- `/next` no longer runs a batch of issues at `xhigh`. That rule existed because a full review
  reported at most a fixed number of findings, so several issues would share one cap. The cap is
  gone, so every surviving finding is reported however many issues the batch holds. One
  acceptance-and-tests finder still covers every member's criteria, with 6 candidates.

**Alternatives rejected:**

- *#2490 option 2: delete the workflow and keep a one-line heuristic.* Paul asked to keep a thorough
  first round.
- *Cheaper workflow re-reviews (one finder per fix round).* Every push would still launch an agent
  fan-out. The cost lay in how many rounds ran, not how big each one was.
- *Reviewing a conflicted merge as its resolution*, diffed against the tree `merge-tree` writes with
  conflict markers in it. A modify/delete conflict leaves no markers: the tree already holds the
  modified file, so a resolution that restores a file the reviewed branch deleted shows up in no
  diff. Reproduced 2026-09-24 in this amendment's own review, so a conflict still means a full
  review.
- *Comparing the branch's patch-id before and after a merge.* It says only whether the branch's net
  change moved, not what moved, so a merge with any fix on top would fall back to a full review.
  `merge-tree` gives the diff to review.

**Trigger to revisit:** a defect that reaches `main` through a commit reviewed inline, and that a
workflow round would plausibly have caught, or a break that hid in a clean merge of `main` and that
CI missed. Tracking: #2490.

## Amendment 2 (2026-11-10): one review, before the first push

Paul, 2026-11-10: `/diff-review` runs once per branch, before its first push, which is when its
pull request is opened. Nothing pushed after that is reviewed again: not a fix commit, not a merge
of `main`, not a resolved conflict. Those are checked by the tests and by CI.

- **The hook asks for evidence only on a ref the remote doesn't have yet.** `.githooks/pre-push`
  passes any update to a ref that already exists on the remote without looking for a marker. The
  first push of a branch still needs `.cache/diff-review/<sha>` on its tip, as before.
- **Findings from that review are fixed and the branch is marked.** There is no second round over
  the fixes. `node scripts/diff-review-scope.mjs --mark` after the fix commits is the whole step.
- **The delta and merge rules above still describe the scope script**, which a session may run by
  choice on a branch it wants a second look at. Nothing requires it.

**Why.** Amendment 1 made a fix round inline and a clean merge free, and left one case whole: a
merge that conflicted with the reviewed work got a full workflow round, on the argument that a
resolution can leave no trace in a diff. With `strict: true` and several PRs open, every merge to
`main` conflicts some other PR, so already-reviewed PRs were reviewed in full again and again
(#3884's fourth full round was for one conflicted merge: 5 finders, 17 verifiers). The marker is
also a file in one container's `.cache/`, so a session that picks up someone else's PR holds no
marker for it and the script scopes the whole branch as never reviewed. On 2026-11-10 a
PR-monitoring session started a fifth full round on #3884 for a six-file conflict resolution whose
tests, types and lint already passed, and the account's weekly usage ran out during it.

**What this gives up.** A fix or a conflict resolution pushed after the PR opens has no reviewer
but its author, the test suites and CI. That is the cost Paul chose. The trigger to revisit is the
one above: a defect that reaches `main` through such a push and that a review round would plausibly
have caught.

## Amendment 3 (2026-11-27): the caps outside the review become judgment

Paul, 2026-11-27: the hard limits on everything except `/diff-review` come out, because fixed rules
now cost more than they save. A session sizes its own fan-outs and sets its own subagent effort.

- **Removed:** `workflowSizeGuideline: "medium"` from `.claude/settings.json` (each user's `/config`
  setting now applies), the 5-agents-per-step rule, the rule that verification outside the gate is
  one opinion (with its 5-claim batches), the rule that no other review is layered on the gate, and
  the rule that every workflow `agent()` passes `effort` and never `xhigh`.
- **Kept:** `/diff-review` and its `frapp-review` workflow, and the effort pinned in `diff-finder`'s
  and `claim-verifier`'s frontmatter, which belongs to that review. The measurements above (what
  effort an agent actually runs at, and what each launch costs) still stand and are what a session
  weighs.


## Amendment 4 (2026-12-14): a UI and UX finder when the diff touches a screen

Paul, 2026-12-14, picked on a card in his project chat: reviews kept returning niche logic paths
while missing what a member hits on the first tap, such as a composer button that changed sides
while typing and a menu that dropped the keyboard and floated over the gap.

- **Added:** a `UI and UX` angle in
  [`angles.md`](../../../.claude/skills/diff-review/angles.md#ui-and-ux), held by its own finder at
  `high` in every workflow round whose diff touches a screen (`ui: true` from
  `scripts/diff-review-scope.mjs`), and checked inline in a fix round that does. It judges against
  the heuristics in the `ui-development` skill rather than a list of its own, and walks state
  changes (keyboard, typing, long text, empty, many items) and taps, not a still screen.
- **Verify rule:** unchanged, except that a UI finding the code neither proves nor rules out,
  because it depends on how a device renders, is `PLAUSIBLE`, not `REFUTED`.
- **Cost:** one more finder, on UI diffs only. A diff that touches no screen runs as before.

## Amendment 5 (2026-12-16): review against the brief, skip style

Paul, 2026-12-16, picked "All four, in order" in the project thread "Rethink the duplication gate
and agent guardrails"; this is step 4 (#8126). Anthropic's Claude Code best practices warn that "a
reviewer that's asked to find problems will always find something", and that fixing every finding
adds layers and tests for cases that can't happen; they recommend reviewing against the written
spec and skipping style. The bugs that hurt Frapp in the 48 hours before were missing or broken
behaviour against what the issue asked, not style.

- **Starts from the brief.** The session reads the issue the branch closes, and its console plan,
  and passes the "Done when" lines word for word as `acceptance`, with `howItRan`, the draft of the
  pull request's "How it ran" section.
- **Three outputs, in order:** criteria not met or not shown to be met (the UI and UX finder reports
  here); correctness bugs with a concrete failure scenario (the sensitive invariants report here);
  logic that already has a home, or is written twice for web and phone. Every finder is told to skip
  style, naming, wording and taste. Dropped as angles: the docs angle's placement and rewrite checks
  (no failure scenario), simplification and efficiency (an N+1 that fails at real size stays, under
  language pitfalls), and Tracker as its own angle (one line under secrets).
- **Fan-out.** At 150 changed lines or more: 2 correctness finders and the criteria finder, 3 where
  there were 5. Under 150, and in a delta round: 1 correctness finder and the criteria finder, 2
  where there were 3. The invariants finder (tenant isolation, permissions, migrations, secrets) is
  left out only when `scripts/diff-review-scope.mjs` says `sensitive: false`, which it does for a diff
  of screens, prose and tests alone. An allowlist of sensitive paths was tried first and dropped in
  this PR's own review: it missed `.github/actions/`, hooks, deploy scripts and service-role
  backfills. The UI finder still runs only on `ui: true`. Candidate caps drop from 8 to 6. The verify rule, efforts, the `model: 'opus'` pin on
  Fable, `INLINE_MAX_LINES` and the hook are unchanged.
- **Report.** `kept` comes back sorted by group, each finding carrying `group`, and an empty group is
  said in one line.

**Cost.** Derived from the shape, not measured: Paul chose to skip the before-and-after rerun on 12-16
under his rule to ask before multi-agent reviews. The counts below are of finders and candidates;
each candidate gets one verifier, and a second only when the first refutes it, so the hard ceiling
on agents is finders + 2 × candidates.

| Diff | Before: finders, most candidates | After | Agents, one verifier each (ceiling) |
|---|---|---|---|
| ≥150 lines, code | 5, 38 | 4, 24 | 43 → 28 (81 → 52) |
| ≥150 lines, screens, prose and tests only | 5, 38 | 3, 18 | 43 → 21 (81 → 39) |
| <150 lines or delta, code | 3, 22 | 3, 18 | 25 → 21 (47 → 39) |
| <150 lines or delta, screens, prose and tests only | 3, 22 | 2, 12 | 25 → 14 (47 → 26) |
| + touches a screen | +1, +8 | +1, +6 | |

At the per-agent cost in the table above (the 36-agent review averaged about 53k tokens an agent at
`xhigh`, so a high estimate for agents at `high` and `medium`), a large code review falls from about
2.3M tokens to about 1.5M with one verifier per candidate. Most reviews return fewer candidates than
the caps; this PR's own review (3 finders) returned 15 and cost about 250k finder tokens.

**What this gives up.** A screen-only diff gets no tenant-isolation or permission reviewer, so a
query or a guard written inside a screen file is reviewed only for correctness. A doc
placed in the wrong home, or a rewrite that loses a dated stamp, is no longer flagged. The trigger
to revisit is the one above: a defect the old shape would have caught.
