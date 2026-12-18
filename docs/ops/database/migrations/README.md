# Migration ledger pages

Migrations created from 2026-11-12 to 2026-12-18 have one page here, named
after the migration (`20261113093000_add_polls.sql` is
`20261113093000_add_polls.md`), with its promotion checks and rollback recipe.
They stay as history.

**New migrations have no page** (Paul, 2026-12-18, #8253 item 3). What a
promoter needs goes in the opening comment of the SQL itself, which
`npm run migration:new -- add_polls` writes as a template: what it changes and
the issue, deploy order against the API, data writes or hand steps, a query
that shows it worked, and how to undo it (a later forward migration's
statements, or "restore from backup" per the
[playbook](../../db-rollback-playbook.md#decision-matrix)).
`check:migration-safety` checks only that a new migration opens with a comment.

## When `main` moves past your migration

Usually the base-sync sweep has fixed it already. When `main` moves, it checks
each clean PR from this repository that it reaches, and when the PR's
migrations no longer sort after `main`'s it pushes one commit to the branch that
merges `main` and renumbers them, so `git pull` before doing it yourself. It
leaves it to you, with the command below in a wake comment, when it can't do it
safely (a fork, a branch that changes a workflow, a bare old version left in a
file): [`pr-babysitting.md` § Base-branch
sync](../../../ci-cd/pr-babysitting.md#base-branch-sync-scriptscipr-base-syncmjs).
It can't see a migration you applied by hand, so don't apply a branch's own.

`migration-order` requires every migration a PR adds to sort after everything
on `main`. When another PR merges a newer one first, run:

```bash
npm run merge:main          # merges origin/main, then runs the renumber below
npm run migration:renumber  # on its own, after a merge you made by hand
```

It moves the branch's own migrations (and any page one has) to fresh versions (keeping
their order) and rewrites references in the files the branch changed. A bare
version left in a file the branch only edited (an anchor in a shared doc) is
listed for you to check, because it may be `main`'s migration of the same
version. `--dry-run` shows the plan first. Never renumber a migration that is on
`main`, or one you applied to a hosted database by hand: that database keeps a
ledger row no file explains, and every later `db push` there refuses.
