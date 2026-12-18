# The chapter move

The one-time move of staging's data into production ([#7334](https://github.com/frapplive/Frapp/issues/7334), epic [#7333](https://github.com/frapplive/Frapp/issues/7333)).
The owner's chapter has lived on staging since 2026-11-24 while production held no real chapter.
After the move one copy of Frapp serves everyone, and staging goes back to being a place to test.

This page covers the **database** half: what is loaded, what production keeps, what is emptied, how it is rehearsed, and the way back.
[What it does not cover](#what-this-does-not-cover) lists the rest of move day, which is not built yet.

## Why a whole-database load

The move is a restore of staging's whole dump into production, not a row-by-row copy of one chapter. The owner chose this on 2026-12-17.

- Production has nothing of its own worth merging with: a test chapter, test accounts and the App Review chapter, which is seeded again afterwards.
- Every id has to stay what it is. Storage paths start `chapters/{chapterId}/`, the sealed AI text is bound to its row's ids, and several `uuid[]` and `jsonb` columns hold member, channel and message ids. A copy that issued new ids would have to find and rewrite all of them.
- A row-by-row copy would run every insert trigger and meet the schema's circular foreign keys (`users` and `chapters`, `chat_channels` and `chat_messages`, and others `pg_dump` warns about). A restore turns triggers and foreign-key checks off for the load, which is the recipe [`db-restore.sh`](../../../scripts/db-restore.sh) already carries and [the restore rehearsals](../db-rollback-playbook.md#rehearsal-log) already prove.

So the move is `db-restore.sh --data-only` with two additions, both owned by [`scripts/chapter-move.mjs`](../../../scripts/chapter-move.mjs):

- **`KEPT_TABLES`**: the tables whose rows are production's own. They are left out of the load, so production keeps what it holds. The landing site's waitlist is the one that matters.
- **`CLEARED_TABLES`**: rows that are true only of staging, such as a sign-in session, a push token for the Frapp Staging app, or a Google Calendar grant made to staging's client. They are emptied after the load, in the same transaction.

Each entry in that file says why it is there. That file is the list; this page does not repeat it.

## What a member has to do again

Read off `CLEARED_TABLES`, not observed on a real phone yet:

- Sign in again, with the same email, Google or Apple account. Sessions do not move, and production signs its tokens with its own key. A six-digit code staging emailed in the hour before the move is the one thing in flight that still works: `auth.users` carries the newest code's hash, and it moves with the member.
- Allow notifications again. A phone registers a new push token when Frapp opens.
- Connect Google Calendar again and add the new calendar feed link, if they used either.

## What the load does

[`scripts/chapter-move-run.mjs`](../../../scripts/chapter-move-run.mjs) is the command. `plan` is read-only. `move` does this:

1. Counts the kept tables in the target.
2. Runs `db-restore.sh --data-only` with one `--keep-table` per kept table and the cleared tables' `DELETE`s as `--after-load`.
   The restore refuses unless the target's applied migrations are exactly the dump's, empties every table the dump fills, loads the dump and runs the `DELETE`s, all in **one transaction**.
   A fault anywhere leaves the target as it was.
   Triggers and foreign-key actions are off for all of it, the `DELETE`s included: they refuse to run in a session where a delete would cascade into a table the list never named.
3. Checks the result: every moved table has the dump's row count, every cleared table is empty, no kept table lost a row, no table outside the dump still holds rows, and no foreign key in the schemas the dump carries has a row pointing at a row that is not there.
   A kept table may have grown, because production is live while the load runs (a waitlist sign-up, say); the result says so in a note. What keeps a table is the load leaving it out, which the rehearsal proves with a row of the target's own.

It prints table names and counts and never a row.
With `--private-data` it also holds back the lines of a failed load where Postgres quotes the failing row; use it for any dump of real people, because this repository's Actions logs are public.

## Rehearsing

- **Self-test, local stack:** `scripts/chapter-move-rehearsal.sh`. The demo chapter stands in for staging. Run it after changing `db-restore.sh`, `chapter-move.mjs` or `chapter-move-run.mjs`. It replaces the local stack's data.
- **With staging's real data:** the **Move rehearsal** workflow ([`move-rehearsal.yml`](../../../.github/workflows/move-rehearsal.yml)), dispatched from `main`. It dumps staging the way the nightly backup does (a read), starts a disposable stack on the runner with the dump's migrations, and runs the same script against the dump. No step names production or connects to it. The job does hold staging's offsite backup token, whose bucket also holds production's dumps until production has its own ([`db-backup.yml`](../../../.github/workflows/db-backup.yml)'s header); it checks the token is set and never uses it.

Both end with the count check above, the stand-in production's own waitlist row still present, and one member signing in on the moved data with their chapter in the token.

### Rehearsal log

| Date | Result | Notes |
| --- | --- | --- |
| 2026-12-17 | **PASS, self-test** | Local stack, `supabase/postgres` 17.6, 389 migrations, the demo chapter (26 members) as staging. 197 tables emptied and loaded, 6 kept, 13 cleared, 479 foreign keys checked, no problems; the sign-in passed. Also run with `--backup-dir` on a dump of the same stack. A load made to fail at its last statement left the target unchanged (`db-restore.sh` exit 3). The cleanup's guard was tried both ways: it stops the load in the session the data file's `RESET ALL` leaves, and passes once `replica` is set again. A six-digit code issued before `auth.one_time_tokens` was emptied still signed its owner in (HTTP 200), which is why [What a member has to do again](#what-a-member-has-to-do-again) says so. The `postgres` role on the local stack is not a superuser, as on a hosted project. Not run against staging's real data or any hosted project. |

## Running it for real

Not run yet. The command is the rehearsal's, pointed at production, behind both of `db-restore.sh`'s fences:

```bash
DB_RESTORE_ALLOW_PRODUCTION=true node scripts/chapter-move-run.mjs move \
  --backup-dir <staging dump> --db-url <production database URL> --force --private-data
```

It replaces production's data, so it runs only on the owner's go that day. Before it:

- Production is deployed at the commit staging runs, so both have applied the same migrations. The load refuses otherwise and names the difference.
- Merges are paused, so staging does not move ahead during the window.
- Production has a fresh backup (the **Nightly Backup** workflow, dispatched). That backup is the way back.
- The staging dump is fresh and taken after members were told to stop using Frapp Staging, or what they write afterwards stays behind.

## The way back

- **The load failed:** nothing to undo. It is one transaction.
- **The load finished and the result is wrong:** load production's own backup from just before, the same way and without the move's two flags: `db-restore.sh --data-only --force` with `DB_RESTORE_ALLOW_PRODUCTION=true` ([`db-rollback-playbook.md` § Restoring from an offsite dump](../db-rollback-playbook.md#restoring-from-an-offsite-dump)).
- **Either way staging is untouched.** The move only reads it. Members keep using Frapp Staging until the move is called good.

## What this does not cover

Tracked on [#7334](https://github.com/frapplive/Frapp/issues/7334); none of it is built as of 2026-12-17:

- **Files.** Photos, documents and chat attachments live in Storage, which the database dump leaves out. `storage-backup-run.mjs` ties each offsite copy to its own project and refuses to restore staging's into production, so the move needs its own copy step.
- **A workflow that runs the move against production.** Only the rehearsal is a workflow.
- **Staging after the move.** Its app keeps working on the old copy, so it needs a notice that Frapp moved, and its reminders and scheduled jobs switched off, or members hear everything twice.
- **Saved Ask history.** It is sealed with staging's `AI_STORED_TEXT_KEY`. It opens on production only if staging's key entry is added to production's key list in Infisical.
- **The App Review chapter**, which the load removes and `scripts/demo/seed-demo.mjs --reviewer` seeds again ([`demo-data.md`](../../guides/demo-data.md)).
- **Stripe, Discord and Drive connections** a chapter made on staging: not yet checked.
