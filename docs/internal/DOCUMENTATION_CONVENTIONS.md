# Documentation conventions

Where a fact lives and what to do when a doc is wrong. No check enforces this page, and nothing makes you touch a doc: write one only when a reader needs it. What CI does check: [`docs-ci.md`](../ci-cd/docs-ci.md).

Cite a rule here by its section, never by a number.

## Where a fact lives

- **In the doc that owns the thing that would make it false.** Everywhere else, link to that section. Most changes make nothing false and need no doc edit.
- **One home per fact.** Two copies are a defect even while they agree. Delete one and link to the other.
- **No status, plan, audit or notes files.** Those are GitHub issues ([`github-pm.md`](../ci-cd/github-pm.md)), and Git history is the archive. Don't bring back `docs/archive/`, `docs/backlog/` or `spec/**/chunks/`.
- **No new top-level file or folder.** A new topic folder under `spec/` needs a `README.md` that routes to its files.

## Where things go

Take the most specific row that matches. Inside its folder a topic is one file, `<topic>.md`. It gets its own folder with a `README.md` once it has two or more files.

| Kind of change | Canonical home |
| -------------- | -------------- |
| Product behavior, rules, flows, invariants (what a member can do, not how a screen draws it: [`spec/behavior/README.md` § Behavior, not layout](../../spec/behavior/README.md#behavior-not-layout)) | `spec/behavior/<topic>.md` (or `<topic>/README.md` once it has 2+ files) |
| Chat behavior (a topic with 2+ files) | `spec/behavior/chat/` |
| Settings behavior (a topic with 2+ files) | `spec/behavior/settings/` |
| Product features, surfaces, positioning, module catalog | `spec/product/` |
| Architecture, data model, API patterns | `spec/architecture/README.md` |
| What was picked in the past, by whom and why | The page for its subject in `frapp-internal/decisions/`, in the private repository. A past pick is not a limit. A doc or spec here states the rule as it is today with its reason in words, and never cites a record number |
| Engineering principles | `spec/engineering.md` |
| Environments, CI/CD model | `spec/environments/README.md` |
| UI requirements (brand, assets, resilience) | `spec/ui/` |
| Resilience (connection, delivery, retry, Realtime, uploads, cache, budgets) | `spec/ui/resilience/` — folder-as-index; cite a named leaf and heading, never `§N` |
| Web-dashboard UI requirements | `spec/ui/web-dashboard/` |
| Mobile UI requirements | `spec/ui/mobile/` |
| Landing-site UI requirements | `spec/ui/landing/` |
| Design-system (tokens, typography, icons, microcopy, accent engine) | `spec/ui/design-system/` |
| Visual design reference (committed design exports) | `spec/ui/reference/` for every app surface (web, phone, desktop, onboarding): the boards in `app/` and `onboarding/`, and `MANIFEST.md`, which records each board's status and Paul's later rulings. The marketing site is built from approved drawings that are not committed ([`spec/ui/landing/README.md`](../../spec/ui/landing/README.md)). How they rank against written docs: [`spec/ui/README.md` § Precedence](../../spec/ui/README.md#precedence). `spec/ui/design-system/reference/` is gone and `spec/ui/web-dashboard/reference/` holds only a retired note (both 2026-12-01, #6441): add no board to either |
| How to run locally / test, including the UI accessibility protocol | `docs/guides/` |
| How to contribute: branches, commits, pull requests, merge checks | root `CONTRIBUTING.md` |
| Documentation conventions and internal reference that is not a runbook | `docs/internal/` |
| CI / agent infra / automations | `docs/ci-cd/` — wake/babysit facts: [`pr-babysitting.md`](../ci-cd/pr-babysitting.md); Dependabot facts: [`dependency-updates.md`](../ci-cd/dependency-updates.md) |
| Runbooks (deploys, database, backups, incidents, branch protection), security notes, phone testing, the console's guide, research and plans that aren't built | The private repository `frapplive/frapp-internal`. Name a page there as `frapp-internal/<page>.mdx`, as a plain path and not a link. Never copy its text here |
| Env reference / secrets / local-dev / cloud sandbox / agent credentials | `docs/internal/environment/` |
| Performance measurements the code cannot carry (benchmarks, ceilings and why), one file per service; an optimization the code and its specs already show gets a code comment, not a note | `docs/performance/` |
| Data-layer hook conventions (query keys, chapter scope, optimistic mutations) | `docs/hooks/` |
| Work status / planning | **GitHub Issues** — not a doc; see [`../ci-cd/github-pm.md`](../ci-cd/github-pm.md) |

## What a doc owes a reader

- **No hand-kept totals.** Delete the number, or name the command that prints it.
- **Say whether a line is intent or an observation.** An observation of live state carries a date and how it was checked.
- **Don't correct intent to match the code** ([`AGENTS.md` § Spec vs code](../../AGENTS.md#spec-vs-code)). Correct a dated note only when the note itself is wrong, and date the correction.
- **Don't claim more than was checked,** and say what the page leaves out.

## When a doc turns out to be wrong

1. Check the claim against what owns it before you act on it: the file, the generator, or the provider. Read the whole declaration, not the first search hit.
2. Correct it in its home, or delete it if nobody needs it. Delete a duplicate rather than syncing it. File an issue only when the fix is out of scope, and say what you checked.
3. When you delete or rename something, search for its name, not only its path, and fix every doc and code comment that cites it in the same change.
4. Leave shipped migrations alone. A comment in `supabase/migrations/` keeps the old path or old record number, because editing one is a migration change. `frapp-internal/decisions/old-numbers.mdx` says which page each number is on now. To find where a file went, run `git log -1 --format=%h -- <old path>`, then `git show -M --name-status <that commit>`. If the first prints nothing, run `git fetch --unshallow`.

## Naming and formatting

- New files are kebab-case `.md`, or `README.md`. Rename an old one only when you are changing it anyway. `.dc.html` design exports keep their names.
- Never run prettier over markdown. It rewrites most files and buries your change. `npm run format` covers `ts` and `tsx` only.
- In the busy spec files, write one sentence per line, so two pull requests clash only when they change the same sentence (Paul, 2026-11-13): [`mobile/screens.md`](../../spec/ui/mobile/screens.md), [`web-dashboard/README.md`](../../spec/ui/web-dashboard/README.md), [`design-system/writing.md`](../../spec/ui/design-system/writing.md), [`ai.md`](../../spec/behavior/ai.md), [`chat/README.md`](../../spec/behavior/chat/README.md) and [`chat/integrations.md`](../../spec/behavior/chat/integrations.md).
