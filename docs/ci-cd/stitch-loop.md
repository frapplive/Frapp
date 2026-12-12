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
| Reads the workspace skill below when it writes code | Observed 2026-12-12: #7791 and #7793, the first two pull requests opened after the skill was saved, both begin with `Lane: Fast` and carry its self-review section. Stitch's docs don't say how a skill reaches a coding task, so the `Lane:` line stays the check: a body that does not begin with one did not read it |

## The rules Stitch is given

Stitch's workspace has a Skills tab. The skill `frapp-pull-request-rules`, attached to every loop, carries this repo's rules for a pull request. Its text is kept under version control in [`stitch-skill-frapp-pull-request-rules.md`](stitch-skill-frapp-pull-request-rules.md): change the rules there, in a pull request, then paste the file into the skill in Stitch (Skills, the skill, Edit). Nothing syncs the two, so a change made only in Stitch is lost to the repo and one made only here never reaches Stitch.

The skill restates commands and paths that `AGENTS.md` and the skills in `.claude/skills/` own, because Stitch cannot follow a link into a session's context. When one of those changes, the skill file changes in the same pull request.

A loop's goal can't be edited: changing it replaces the loop and discards its open suggestions. So what a loop should weigh also goes in a skill, attached to that loop alone. There is one so far, `feature-adoption-judgment` on the feature adoption loop, kept in [`stitch-skill-feature-adoption-judgment.md`](stitch-skill-feature-adoption-judgment.md) under the same paste-by-hand rule. It has the loop judge whether a feature deserves more use before suggesting ways to promote it (Paul, 2026-12-11: "not every feature needs to be used, so I don't want to promote bad features too much"). Whether a skill changes what a loop suggests, as it does what a coding task writes, is not verified: the check is that loop's next suggestions.

## Lanes

Every Stitch pull request states its lane on the first line of its body. The lane is decided by the paths it touches, and the strictest path wins.

| Lane | Paths | Review before it is queued |
| --- | --- | --- |
| Fast | docs, tests only, workflow pins, a pure function with a before and after proof | One pass by one reviewer |
| Core | `packages/chat-core`, API services, shared packages and hooks, `apps/console`, `apps/landing` | A full review ([`diff-finder`](../../.claude/agents/diff-finder.md)), the main finding checked in the code by whoever posts it |
| Hold | guards and access checks, `supabase/migrations`, database policies, billing, deploy workflows, the new tree (`apps/web/frapp`, `apps/mobile/frapp`) | The Core review, plus a statement of what a member could see change; a fix round is re-read before queueing |

A cache on a permission check, or anything else that changes who may do what, is not taken from Stitch at all: its finding is passed to the issue that owns that area and built by a session there.

## Pace

At most four Stitch pull requests are open at once, one per area (an area is the screen definition in [`AGENTS.md` § Autonomous PR lifecycle](../../AGENTS.md#autonomous-pr-lifecycle-cloud-sessions)). A pull request opens only when the owner presses Start on a suggestion, so the limit is his to keep until the console keeps it ([#7759](https://github.com/frapplive/Frapp/issues/7759)). The reason is the same as for sessions: pull requests on the same files re-conflict after every merge.

## Review, and who queues

A Stitch pull request has no session of its own, so the rule that a session queues only its own pull request cannot apply to it. Instead (Paul, 2026-12-11):

1. A session Paul asked to review Stitch's pull requests reviews each one by its lane, on Opus, and posts one comment with what must change. Stitch answers it with a fix commit.
2. The same session reads the fix, and when the review is clean and the checks are green it adds the pull request to the merge queue.
3. It never queues one whose review is open, never goes around a failing check, and production stays Paul's.

Reviews move to the console's Work page once its Stitch track ships ([#7758](https://github.com/frapplive/Frapp/issues/7758)).

Two things to know before queueing one:

- A queued pull request cannot be fixed. Stitch's push is refused while the branch is in the queue, and a session cannot take a pull request out of the queue; only a person can, from the pull request's merge box. Review before queueing, not after.
- When `main` itself is red, Stitch tends to fix the unrelated failure inside each open pull request, each with different wording, and those copies conflict with each other once the first one merges. The skill tells it to open one separate pull request instead.
