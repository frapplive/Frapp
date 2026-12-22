# GitHub Issues as the canonical PM system

The rules for the tracker: what an issue's state, labels and text mean, how to file one, and what a routine may change. The old text is in Git history at `89bcc2a`.

## The model

- GitHub Issues on `frapplive/Frapp` is the only tracker ([ADR-16](../../spec/architecture/adr/adr-16.md)). If no GitHub route works, `/next` and the routines stop and report. There is no fallback. Before anyone cleans up the old Linear workspace, disconnect its GitHub integration, because closing an issue there can close the real one here.
- New work is filed with `triage`, and `/next` won't start it until someone accepts it into the Backlog. Three exceptions:
  - What a person asked for in their own chat goes straight to the Backlog with a priority: Paul's always, anyone else's when it is ready to build and needs no decision only Paul can make (Paul, 2026-11-09).
  - A `/next` run may file and claim a defect it found on its own branch.
  - `/next <N>` on a `triage` issue is the triage decision, so that run promotes the issue as it claims it.
- `routine-state` issues are the routines' memory and `incident` issues are live alerts. Neither is ever claimed as work. An incident closes itself when the fault is fixed ([`alert-routing.md` § Escalation](../ops/alert-routing.md#escalation)).
- The pull request that does the work closes the issue, with `Fixes #N` in its body, one line per issue. GitHub ignores the title.
- Never write a closing verb (`close`, `fix`, `resolve` and their forms) next to an issue number you don't mean to close. "Does not close #N" closes it. Write "Leaves the store name on its own issue (N)" instead.
- GitHub closes the issue only on a merge into `main`. A pull request merged into another branch closes nothing and ships nothing ([why](pr-babysitting.md#ci-branch-filters-a-pr-runs-ci-only-against-main)).

## States (labels + native issue state)

| State | How it looks |
| --- | --- |
| Triage | open, `triage` |
| Backlog | open, no state label. One without a priority is ranked last; give it a priority, don't put `triage` back |
| In Progress | open, `in-progress`. The live `AGENT-CLAIM` comment is the real claim, and the label only shows it |
| In Review | open, `in-review`, with an open pull request that closes it. A parent whose pull request only says `Part of #N` stays in the Backlog |
| Done | closed as `completed` |
| Canceled | closed as `not_planned` |
| Duplicate | closed as `duplicate`, naming the original in `duplicate_of` |

- Leaving Triage takes a priority: remove `triage` and add exactly one of `P1` to `P4` in the same update.
- `issue-closed-labels.yml` removes `in-progress` and `in-review` when an issue closes. It misses a close made by a workflow's own `GITHUB_TOKEN`.
- `parked` is a hold on top of a state, not a state ([`routines.md` § Label roster](routines.md#label-roster)).

## Labels and priority (lean taxonomy)

The labels are listed in [`routines.md` § Label roster](routines.md#label-roster). These are the rules built on them.

- **Blockers.** Write `Blocked by #N` as a line in the issue body. `/next` doesn't read it from a comment.
- **Human holds.** A `[human]` tag anywhere in the title's leading run of brackets holds an issue from `/next`, in any letter case (`[pr-followup][human]` counts). So does a body that opens with `**Human action required — hold in triage`. The `human` label holds nothing.
- **Epics can be claimed**, on purpose: shipping one slice of an epic is good work. Don't add an epic filter to `/next`.
- **Don't close an epic early.** Before writing `Fixes #N`, read the issue. If `has_children` is true and a child is still open, write `Part of #N`, unless this pull request closes every open child. Check `has_children`, not `sub_issues_summary`, which can be missing and then looks like "no children".
- Attach an epic's slices as native sub-issues when you file them, or that check can't see them.
- `Estimate: <n>` in the body (0, 1, 2, 3, 5, 8, 13 or 21) is optional sizing for `/next`'s batches, never a filter.

## Agent briefs (depth / model / ultracode)

An issue body may carry this section, in exactly this form:

```markdown
### Agent brief
`depth:<skim|standard|deep>` · `model:<fable|any>` · `ultracode:<yes|no>`
<optional one line on where the depth should go>
```

- `depth` is how far past the literal ask to look: `skim` for mechanical work, `standard` for one bounded surface, `deep` for reading the whole subsystem and checking it against the spec and the running app. A missing brief or field means `deep`. It is a floor: `skim` and `standard` never excuse skipping a step or shrinking `/diff-review`.
- `model` is advice: `fable` for cross-cutting, security-sensitive or subtle work, `any` for no preference. The repo sets no default model (Paul, 2026-11-10).
- `ultracode` says whether a multi-agent run is likely to pay for itself.

The curator writes a brief on every suggestion, and the triage phase fixes briefs on `suggestion` issues only. A brief for an agent in another Claude account is a comment instead ([`agent-handoff.md`](../guides/agent-handoff.md#what-a-brief-holds)).

## `/next` (the work-selection command)

[`next.md`](../../.claude/commands/next.md) is the procedure: how work is picked, claimed, renewed and released. Where it and this page disagree, this page wins and `next.md` gets fixed.

An assignee tells you nothing about live work. Only a live claim comment, a branch named in one, or a linked pull request does.

## Filing an issue (agents)

[`file-follow-up`](../../.claude/skills/file-follow-up/SKILL.md) is the procedure. The rules that several filers share:

- Search open and closed issues first, `[human]` titles included, and refresh a near match instead of filing a twin.
- An issue has a proposed priority, one `area:*` label, and `suggestion` when a routine owns it.
- A routine's issue carries a visible marker line, so the next run finds it. Never put it in an HTML comment. Older issues have it in one, and that still counts. A missing marker means "unknown", not "not filed".

| Marker | Owner |
| --- | --- |
| `` `agent-suggestion: v1 fp=<area>/<slug> file=<path>` `` | issue-curator |
| `` `agent-suggestion: v1 fp=pr-followup/<slug> pr=#<N>` `` | pr-followups |
| `` `agent-suggestion: v1 fp=human/<slug> source=<...>` `` | pr-followups, whoever filed it |
| `` `agent-suggestion: v1 fp=beta-watch/<source>/<id>` `` | beta-watch, except `beta-watch/dev-channel/`, a teammate's own ask that no routine rewrites or closes |
| `fp=ai-edits/...` | nobody, since that review was retired; a person closes these |

- GitHub's search is fuzzy. A hit counts only if its body contains the exact `fp=` string. Skipping on a near match loses the new issue without a trace. Use two or three distinctive words in a new slug.
- Search lags writes. An empty result for an issue you just filed isn't a failed write, so look again shortly.

### Clearing human-action items (the owner's side)

[`/needs-me`](../../.claude/skills/needs-me/SKILL.md) walks Paul through one waiting item at a time. Never edit the "PR Follow-ups — Human Action List" issue by hand: the follow-ups phase rebuilds it on every run, and its state marker is in the body.

## Reading a body you intend to rewrite (MCP read fidelity)

The GitHub MCP has several times returned issue text with HTML comments and JSX tags missing, or with quotes and brackets escaped. A rewrite built on such a read stores the damage for good.

- Take the text from [the raw read](#the-direct-rest-read-ground-truth-for-a-raw-body), never from an MCP read. Text you wrote yourself this run is safe.
- If the raw read isn't available, comment instead of rewriting. When you are only adding news, comment anyway.
- To test the MCP reads (the skills call this the probe), read issue #1736 through the MCP and raw, and compare: they must be identical. Read its comments too. Never edit #1736, because its body is the expected answer.
- Never "fix" a pull request body because an MCP read looks mangled. Check the raw text first.

### The direct REST read (ground truth for a raw body)

```bash
gh api repos/frapplive/Frapp/issues/<n> --jq .body
```

This works from a session and on a laptop, and returns the text as GitHub stores it. A web page fetch doesn't: it drops HTML comments.

### Marker-count guard (so the next regression surfaces in one run)

A routine runs this once, before its first body write. It proves that search still finds markers and that bodies come back whole.

```bash
export F='fp=docs/search-issues-marker-roundtrip-regression'
gh api -X GET search/issues -f q="repo:frapplive/Frapp is:issue \"$F\"" \
  --jq '.items[] | select((.body // "") | contains(env.F)) | .number'
```

1. The numbers printed must include 1086. Others may appear, because some issues quote the marker.
2. Run it again with `F` set to a marker you make up on the spot. It must print nothing. Search returning loose matches is normal; only a body that contains the string counts.
3. If either check fails, write no bodies this run, and report it.

## Ownership boundary (organize broadly, destroy narrowly)

- **Destructive writes** are closing, marking as a duplicate, and rewriting a body, which includes adding an Agent brief. A routine does these only on an issue that carries `suggestion`, and reads the labels just before each one. The exceptions are an epic's body (below) and the close rules of the console's [`backlog-grooming`](../../.claude/skills/backlog-grooming/SKILL.md) job (Paul, 2026-12-10, [#7651](https://github.com/frapplive/Frapp/issues/7651)).
- **Organizing writes** are priority, `area:*`, `Blocked by #N` lines and promotion out of Triage. The triage phase does these on any `triage` item, `/next` on an issue a person named, and a chat session on what its own person asked for.
- A human hold gets only a priority, an estimate and a parent. It leaves Triage for the Backlog under the bucket epic it blocks, with `[human]` added to its title first if that is missing (Paul, 2026-12-10, #7651).
- Never overwrite a priority a person set. Routines correct a wrong priority only on `suggestion` issues.

### Epics are open to routines

Paul, 2026-11-26 ([#3789](https://github.com/frapplive/Frapp/issues/3789)). A routine may create an epic, attach, detach or re-parent issues, and edit an epic's body, whoever filed it.

- It may not close one a person filed. It says in its report that the epic looks finished.
- A decision of Paul's written in an epic stays as written. A change only he can decide goes to him through `file-follow-up`.
