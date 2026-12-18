# Database runbooks

How a schema change reaches the hosted databases, the checks that guard the
order it lands in, and the record of every promotion. **Routers link; leaves
assert.** Cite a leaf and a heading anchor, never `§N`.

| Leaf | Read it when |
| ---- | ------------ |
| [`promotion.md`](promotion.md) | You are shipping a migration: how it reaches each environment, the preflight checklist, verifying a staging apply, and dispatching `Deploy production` |
| [`drift-and-ordering.md`](drift-and-ordering.md) | `migration-order` or `migration-drift` is red, `db push` refuses, or a hosted ledger needs a hand repair (`--include-all`, a foreign row) |
| [`migrations/`](migrations/README.md) | You need the checks and promoter notes of a migration from 2026-11-12 to 2026-12-18 (newer ones carry them in their SQL's opening comment), or your branch's migration fell behind `main` |
| [`chapter-move.md`](chapter-move.md) | You are rehearsing or running the one-time move of staging's data into production (#7334): what moves, what production keeps, what is emptied, and the way back |
| [`promotion-log.md`](promotion-log.md) | You need what an earlier promotion did and how it was checked (migrations before 2026-11-12) |

Undoing a migration and recovering from a backup are
[`../db-rollback-playbook.md`](../db-rollback-playbook.md).
