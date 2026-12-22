# AI Code Review Runbook

How the review before a first push works, and what to do when a push is refused.
The old text is in Git history at `89bcc2a`.

There is no AI review job in CI. The only review gate is a Git hook on the machine that pushes, [`.githooks/pre-push`](../../.githooks/pre-push). Pull requests from Google's Stitch skip it: [`stitch.md`](stitch.md).

## What gates a push

1. Commit your work.
2. Run [`/diff-review`](../../.claude/skills/diff-review/SKILL.md) on the branch.
3. Handle every finding and commit the fixes.
4. Mark the new commit: `node scripts/diff-review-scope.mjs --mark`.
5. Push.

A branch is reviewed once, before its **first** push (Paul, 2026-11-10; [ADR-23](../../spec/architecture/adr/adr-23.md) amendment 2). Later pushes to it need nothing.

`git push --no-verify` skips the gate. When that is right: [`AGENTS.md` § Claude Code web sandbox](../../AGENTS.md#claude-code-web-sandbox).

### Which review skill

Only `/diff-review` writes the marker the hook looks for. `/code-review`, the command built into Claude Code, can add coverage but never replaces it.

### The `/code-review` invocation rule

**Probably out of date.** This was read from Claude Code 2.1.220. On 2.1.354 (2026-12-22) a session, sub-agents included, lists `code-review` as a skill an agent may run. Try the call: if it isn't refused, ignore this section.

On the older build an agent could run `/code-review` only when the person's prompt for that turn contained it with a space, or the start or end of the text, on both sides. The pattern is `(?<!\S)/code-review(?=$|\s)`:

| Written as | Matches? | Why |
| --- | --- | --- |
| `run /code-review now` | ✅ | space both sides |
| ``run `/code-review` now`` | ❌ | backticks are not spaces |
| `run /code-review.` | ❌ | the full stop |
| `run /code-review, then push` | ❌ | the comma |
| `run **/code-review** now` | ❌ | the asterisks |
| `"/code-review"` | ❌ | the quotes |

It didn't count from a sub-agent, from the text a slash command such as `/next` expands to, or from a hook. A refused call returns `disable-model-invocation`, and no `skillOverrides` setting changed that.

## How the gate enforces

- Each new branch or tag in the push is checked at its own commit, not at `HEAD`. Deletions, and branches already on the remote, pass.
- A commit passes when `.cache/diff-review/<commit SHA>` holds a marker, when it is already on `origin/main`, or when it adds only clean merges of `main` to a reviewed commit.
- A merge that conflicted needs a full review.
- If the check can't run (no `node`, no `origin/main`), the push is refused.
- `npm install` turns the hook on, and so does every cloud session start. A laptop that never ran it isn't protected. Nothing on GitHub's side checks for a review.

## Troubleshooting

- **The push wasn't blocked.** Run `git config --get core.hooksPath`. It must name this repo's `.githooks`. If not: `node scripts/setup-git-hooks.mjs`. Also check whether the push used `--no-verify`.
- **Refused again and again.** Retrying never helps. Run `/diff-review`, handle its findings, mark, push.
- **A branch or tag is refused though `HEAD` was reviewed.** The hook checks the commit being pushed. Check that commit out and run `/diff-review` there. If it is already on `main`, run `git fetch origin main` and push again.
- **Refused right after merging `main`.** Your local `origin/main` is older than what you merged. Run `git fetch origin main` and push again. With Git older than 2.38 the check can't run: upgrade Git, or run `/diff-review full`.
- **`/diff-review` isn't available.** Its frontmatter must not contain `disable-model-invocation`. Fix that, then start a new session, because skills load at the start.
- **`/code-review` returns `disable-model-invocation`.** You are on a build that follows the rule above. Use `/diff-review`, which the gate needs anyway.

## Testing the gate

```bash
node --test scripts/ci/__tests__/review-gate.test.mjs scripts/ci/__tests__/review-gate-hooks.test.mjs scripts/ci/__tests__/diff-review-scope.test.mjs scripts/ci/__tests__/code-review-invocation-rule.test.mjs
```

The last file reads this page: the pattern and the table above are its test cases, and the pattern must match the one in the `/diff-review` skill.

## Rationale & history

CodeRabbit, a self-hosted Claude review job and a Codex review job were each tried in CI and removed. If anyone adds another:

- It must only comment. A `CHANGES_REQUESTED` review blocks a merge and no agent can clear it ([#1875](https://github.com/pdcarlson/Frapp/pull/1875)). An `APPROVED` one could stand in for a person's review.
- Keep it out of [`required-checks.mjs`](../../scripts/ci/lib/required-checks.mjs).
- Don't trust "no findings" until you have seen it read the diff. The Codex job reported clean reviews of code it couldn't open.
