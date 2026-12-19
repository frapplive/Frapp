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
- **`CLEARED_TABLES`**: rows that are true only of staging, such as a sign-in session, a push token for the Frapp Staging app, or a Google Calendar grant made to staging's client. They are emptied in the same transaction as the load, and nothing is loaded into them.

Each entry in that file says why it is there. That file is the list; this page does not repeat it.

## What a member has to do again

Read off `CLEARED_TABLES`, not observed on a real phone yet:

- Sign in again, with the same email, Google or Apple account. Sessions do not move, and production signs its tokens with its own key. A six-digit code staging emailed in the hour before the move is the one thing in flight that still works: `auth.users` carries the newest code's hash, and it moves with the member.
- Allow notifications again. A phone registers a new push token when Frapp opens.
- Connect Google Calendar again and add the new calendar feed link, if they used either.

## What the load does

[`scripts/chapter-move-run.mjs`](../../../scripts/chapter-move-run.mjs) is the command. `plan` is read-only: it says whether the target has applied the migrations the dump was taken under, and what the load would keep, empty, replace and leave out. `move` does this:

1. Counts the kept tables in the target.
2. Runs `db-restore.sh --data-only` with one `--keep-table` per kept table and one `--empty-table` per cleared table.
   The restore refuses unless the target's applied migrations are exactly the dump's ([`dump-ledger.mjs`](../../../scripts/lib/dump-ledger.mjs), which `plan` reports from too), empties every table it is about to fill and every cleared table, and loads the dump, all in **one transaction**.
   A fault anywhere leaves the target as it was.
   Triggers and foreign-key actions are off for the load. A cleared table's rows are never loaded: until 2026-12-18 they were loaded and then deleted, which let a difference in a sign-in session table stop a move whose sessions were being thrown away anyway.
   The migrations do not cover `auth`, whose tables Supabase's auth service creates and alters itself, so two databases at the same migrations can still differ there. [`dump-fit.mjs`](../../../scripts/lib/dump-fit.mjs) decides what is loaded, for the restore and for `plan` alike, from the target's actual tables, columns and sequences: rows for a table or a column the target lacks are a refusal before anything is emptied; with no rows, a table the target lacks is left out and one whose columns differ is emptied and not loaded; a sequence the target lacks is not set; and the output names each. Kept and cleared tables are not judged, because they are not loaded.
   It compares names only. A column whose type differs, an enum label one side lacks, or a target column that is `NOT NULL` with no default passes `plan` and stops the load itself, which changes nothing.
3. Checks the result: every moved table has the dump's row count, every cleared table is empty, no kept table lost a row, no table outside the dump still holds rows, and no foreign key in the schemas the dump carries has a row pointing at a row that is not there.
   A kept table may have grown, because production is live while the load runs (a waitlist sign-up, say); the result says so in a note. What keeps a table is the load leaving it out, which the rehearsal proves with a row of the target's own.

It prints table names and counts and never a row.
With `--private-data` it also holds back the lines of a failed load where Postgres quotes the failing row; use it for any dump of real people, because this repository's Actions logs are public.

## The files

Photos, documents and chat attachments live in Storage, which the database dump leaves out. The rows that point at them move with the database, paths unchanged, so the files have to arrive at the same paths.

```bash
node scripts/storage-backup-run.mjs move --from-prefix storage [--sample N] [--dry-run]
```

`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` name the target; `BACKUP_S3_*` name the offsite bucket, as for a backup, and the `aws` CLI it calls needs them as `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` and `AWS_DEFAULT_REGION` (`auto` for R2), as `scripts/chapter-move-rehearsal.sh` sets them.

- **It reads staging's offsite mirror, never staging's Storage.** It needs no staging credential and cannot change staging. What it copies is what the last **Nightly Backup** Storage run for staging wrote, so that run comes first and has to be green.
- **It only adds.** A file already in the target with the mirror's size and etag is left alone, nothing is deleted, and a run that stopped is run again and carries on. So the files can be copied ahead of move day and topped up on the day: a file replaced on staging in between has another etag and is copied again. Where the two etags cannot be compared it copies again too, which costs a transfer and is never wrong.
- **A file deleted on staging stays deleted.** That is the difference from `restore`, which brings deleted files back on purpose.
- **Recordings do not move.** `meeting-audio` is in no mirror ([`NEVER_BACKED_UP_BUCKETS`](../../../scripts/storage-backup.mjs)): it holds a recording only until its minutes are written. A recording still being transcribed when staging is frozen has to be uploaded again on production.
- **Production's own files stay where they are.** The test chapter's rows go with the load, so its files are left with nothing pointing at them. Removing them is a deletion of its own, not part of the move.
- It ends by listing the target and fails unless every file it meant to put there is there at the mirror's size. It also fails on a file the manifest marks lost offsite, since the mirror cannot supply it.
- It prints counts per bucket and never a path, on a runner or a laptop: a path carries a chapter's id and a member's filename.

The target is a local stack, or production with `STORAGE_MOVE_ALLOW_PRODUCTION=true`. Staging and every other hosted project are refused ([`assertStorageMoveTarget`](../../../scripts/storage-backup.mjs)). The target needs the source's buckets, which migrations create, so it has to be at the same migrations first.

Files uploaded by the move carry no owner in `storage.objects`. Nothing reads that column: no migration writes a policy on `storage.objects`, and the apps reach files through the API, not Storage directly.

## Rehearsing

- **Self-test, local stack:** `scripts/chapter-move-rehearsal.sh`. The demo chapter stands in for staging. Run it after changing `db-restore.sh`, `chapter-move.mjs` or `chapter-move-run.mjs`. It replaces the local stack's data.
- **With staging's real data:** the **Move rehearsal** workflow ([`move-rehearsal.yml`](../../../.github/workflows/move-rehearsal.yml)), dispatched from `main`. It dumps staging the way the nightly backup does (a read), starts a disposable stack on the runner with the dump's migrations and staging's version of the auth service (the pinned CLI reads it from `supabase/.temp/gotrue-version`, which linking to staging writes), and runs the same script against the dump. It then copies the first three files of each bucket from staging's offsite Storage mirror into the stack (`--files-sample 3`). No step names production or connects to it. The job does hold staging's offsite backup token, whose bucket also holds production's dumps and mirror until production has its own ([`db-backup.yml`](../../../.github/workflows/db-backup.yml)'s header); the files sample is its only use, and it reads staging's mirror and writes nothing there.

Both end with the count check above, the stand-in production's own waitlist row still present, and one member signing in on the moved data with their chapter in the token. The self-test copies no file: its stand-in staging has no mirror.

### Rehearsal log

| Date | Result | Notes |
| --- | --- | --- |
| 2026-12-17 | **PASS, self-test** | Local stack, `supabase/postgres` 17.6, 389 migrations, the demo chapter (26 members) as staging. 197 tables emptied and loaded, 6 kept, 13 cleared, 479 foreign keys checked, no problems; the sign-in passed. Also run with `--backup-dir` on a dump of the same stack. A load made to fail at its last statement left the target unchanged (`db-restore.sh` exit 3). The cleanup's guard was tried both ways: it stops the load in the session the data file's `RESET ALL` leaves, and passes once `replica` is set again. A six-digit code issued before `auth.one_time_tokens` was emptied still signed its owner in (HTTP 200), which is why [What a member has to do again](#what-a-member-has-to-do-again) says so. The `postgres` role on the local stack is not a superuser, as on a hosted project. Not run against staging's real data or any hosted project. |
| 2026-12-17 | **PASS, files, stand-in mirror** | `move` against the local stack's real Storage, reading a mirror laid out on disk behind a stand-in `aws`: a text file and a 700 KB photo under a path with spaces and brackets. Both arrived with the mirror's bytes (compared after download), size and content type; the file the manifest marked deleted did not; a second run copied nothing; and after the text file was replaced in the mirror by one of the same size, a third run copied that file alone. A copy stopped by a missing mirror object, and one refused by the bucket (a name Storage rejects), failed the run, named only the bucket, and left the other file copied. Not run against the real mirror or any hosted project. |
| 2026-12-17 | **FAIL, staging's real data; the cause fixed** | The first **Move rehearsal** run (389 migrations on both sides). The dump, the plan, the ledger check and the kept tables passed; the load then stopped at its first statement, `relation "auth.mfa_recovery_code_sets" does not exist`, with nothing written: staging's auth service has a table the runner's stack (the pinned CLI's auth version) did not. The plan had not seen it, because it compared counts and not tables. Fixed three ways: the fit check under [What the load does](#what-the-load-does); cleared tables are emptied and never loaded; and the rehearsal stack now runs staging's auth version. Whether that table holds rows on staging is not known yet; the files sample never ran. |
| 2026-12-18 | **PASS, local stack, the fit check** | Stand-in dumps made from a dump of the stack, each differing from it in one way. An empty table the stack lacks, with and without a `setval` of its sequence: left out, the sequence not set, the move passed. The same table with a row, and `auth.users` with a made-up column: `plan` exited 1 naming the table, and the load refused with every count in the stack unchanged. An empty table with a made-up column, after a row was put in the stack's copy: emptied, not loaded. `auth.sessions` (a cleared table) with a made-up column and its row: the move passed and the table ended empty. The self-test and `db-restore-rehearsal.sh` passed. Not run on staging's real data. |
| 2026-12-18 | **PASS, staging's real data** | The second **Move rehearsal** run ([50216843006](https://github.com/frapplive/Frapp/actions/runs/50216843006), about 7 minutes, 390 migrations on both sides). The stack ran staging's auth version, v2.200.0, so no table was left out. 201 tables emptied and loaded or emptied, the stack's own waitlist row kept, 485 foreign keys checked, no problems: 23,313 chat messages, 55 sign-in accounts and 39 memberships arrived at the dump's counts, and the 104 sign-in sessions were emptied. A member of exactly one chapter signed in on the moved data with their chapter in the token. The files sample copied 21 files (41.6 MB, the first three of each of eight buckets) from staging's offsite mirror and found all 21 at the mirror's sizes. Not run against production or any hosted project; production's auth version has not been compared with staging's. |

## Running it for real

Not run yet. Both halves are the **Chapter move** workflow ([`chapter-move.yml`](../../../.github/workflows/chapter-move.yml)), dispatched from `main`; every run waits for the owner's approval of the `production` environment.

- **`plan`** (the default `action`) is read-only. It dumps staging to the runner with three of staging's secrets handed to that one step from a file ([`run-with-env-file.sh`](../../../scripts/ci/run-with-env-file.sh)), so the rest of the job holds production's only, reads production through its session pooler ([`link-db-url.sh`](../../../scripts/ci/link-db-url.sh): [`linked-db-url.mjs`](../../../scripts/ci/linked-db-url.mjs) checks the address `supabase link` resolved is production's, and psql gets the password as `PGPASSWORD`), and writes the plan and both projects' auth service versions to the run's summary. It was the first CI job to connect psql to a hosted database, so its first run also proves that route; that run has not happened yet (2026-12-18).
- **`move`** needs `action: move` and `confirm` typed as `move staging into production`. In one job, each step stopping it on a failure: dump staging and keep the offsite destination ([`chapter-move-stage.sh`](../../../scripts/ci/chapter-move-stage.sh)); back production up to the offsite bucket, read back; plan again, refusing on any problem; load (`chapter-move-run.mjs move --force --private-data` with `DB_RESTORE_ALLOW_PRODUCTION=true`); copy the files (`storage-backup-run.mjs move --from-prefix storage` with `STORAGE_MOVE_ALLOW_PRODUCTION=true`); remove the App Review login the load copied from staging, with its App Review chapter, and seed production's own ([`app-review-seed.sh --remove-copied-login`](../../../scripts/ci/app-review-seed.sh), below).
- **`files`** runs only the last two steps, copying the files and swapping the App Review login, with no dump, backup or load. It is the retry after a `move` whose files or seed step failed. Never use **Re-run failed jobs** on a `move` run: that runs the load again, over whatever members wrote since.

`move` runs only on the owner's go that day: the load replaces production's data, and the files step writes every file staging holds into production's Storage. Before it:

- Production is deployed at the commit staging runs, so both have applied the same migrations. `plan` names the difference when they have not, and the load refuses.
- The **Chapter move** workflow's `plan` has run against production and reports no problems. It is where a table or column that staging's auth service has and production's lacks shows. It does not see a difference in a column's type or an enum's labels ([What the load does](#what-the-load-does)), which is why it prints the two projects' auth versions beside the plan; a hosted project's auth version is Supabase's to set.
- Merges are paused, so staging does not move ahead during the window.
- `move` backs production up itself, first. That backup is the way back.
- The staging dump is fresh and taken after members were told to stop using Frapp Staging, or what they write afterwards stays behind.
- Staging's Storage mirror is fresh too: the **Nightly Backup** workflow's staging Storage job, dispatched after the same stop and green. A photo uploaded after that run has a row on production and no file.

## Locking staging

Once members are told to stop, one staging setting locks the old copy: `MOVED_TO_PRODUCTION` set to `true` in staging's Infisical, then a redeploy of staging's API (**Deploy staging**), because a running API only reads its settings at start. It is the order of the move evening: tell members, lock staging, then dispatch `move`.

- **Frapp Staging** answers its launch check (`GET /v1/client-policy`) with `moved` and the store app's listing, so every build shows "Your chapter has moved" full screen, with the steps to get the real app on each device and this phone's unfolded. A build from before this notice still sends the member to the store app, under its own update screen's words, because `update_required` is set for every version.
- **The staging web and the Frapp Staging desktop app** ask the same route on every page and show the same notice in place of every page, signed in or not. Its Open Frapp goes to the same page on production with its query, so a link sent before the move (an invite, a bid, a withdraw link, a form's QR code) still works there, and it lists the same steps for iPhone, Android, Windows and Mac, this computer's unfolded ([`app-moved.tsx`](../../../apps/web/frapp/root/app-moved.tsx)). The Android steps send a member through the Play closed test's Google Group and opt-in page (`ANDROID_TEST_GROUP_URL`, `ANDROID_TEST_OPT_IN_URL` in `packages/validation/src/app-moved.ts`), so the group and a published closed release must exist before staging is locked.
- **Every scheduled job skips its tick** (`ReportedCron`), so no reminder, sweep or worker runs, and **no push is sent** (`ExpoPushProvider`). The sweeps that only delete data past its retention date keep running (`keepWhenMoved`), because staging still holds a full copy of members' and prospects' data.
- **The database stops waking staging's API**: its address in `api_wake` is cleared at boot, so due reminders nobody claims no longer keep it running.
- **The deploy walk, the API smoke and the emulator proof keep working**: the API still answers, and a store-identity test build talking to staging is never blocked.

Production ignores the setting ([`movedToProduction`](../../../apps/api/src/domain/utils/deployment-environment.ts)), so a copied value can never lock the real app. To undo it, set it to `false` or delete it and redeploy staging's API. The API refuses no request while locked: an open tab that has not asked again yet can still write until it does, which is at the next return to the tab or within five minutes, so take the staging dump after that.

## The way back

- **The load failed:** nothing to undo. It is one transaction.
- **The files step failed part way:** dispatch **Chapter move** again with `action: files`. What it copied stays, and nothing was removed.
- **The load finished and the result is wrong:** load production's own backup from just before, the same way and without the move's two flags: `db-restore.sh --data-only --force` with `DB_RESTORE_ALLOW_PRODUCTION=true` ([`db-rollback-playbook.md` § Restoring from an offsite dump](../db-rollback-playbook.md#restoring-from-an-offsite-dump)).
- **Either way staging's data is untouched.** The move only reads it. If the move is abandoned, unlock staging ([Locking staging](#locking-staging)) and members carry on there.

## What this does not cover

Tracked on [#7334](https://github.com/frapplive/Frapp/issues/7334):

- **Saved Ask history.** It is sealed with staging's `AI_STORED_TEXT_KEY`, and the owner chose on 2026-12-18 not to add staging's key entry to production's key list, so it does not open on production: Ask history starts fresh there.
- **Staging's App Review login.** The load brings staging's reviewer login, which has the App Review address but was made by hand, not by the seed, so the seed refuses it. The owner chose on 2026-12-18 to remove it and let production seed its own, so `move`'s last step first deletes that login and every chapter it is a member of (`seed-demo.mjs sql --copied-login`), then seeds. It refuses, deleting nothing, if the login is a member of any chapter not named exactly "App Review", or if anything outside those chapters still points at it. That chapter's files stay in Storage, unreferenced. Staging keeps its copy.
- **Connections made on staging that the load copies but production can't use** (read from the code on 2026-12-18, not run). Each needs the owner, on the move evening or before:
  - **Stripe.** `chapters.stripe_customer_id` and `subscription_id` are staging's test-mode ids, and production's keys are live, so no live webhook will ever change the chapter's `subscription_status` and the billing portal fails on the test customer. Harmless while dues are off for the beta; clear the ids before production bills anyone.
  - **Google Drive folder sync.** `chapter_drive_connections` is copied, but the folder was shared with staging's Drive account, so production's sync marks it no access. Production's `GOOGLE_DRIVE_SERVICE_ACCOUNT` and `GOOGLE_DRIVE_PROOF_SECRET` have to be set ([`ENV_REFERENCE.md`](../../internal/environment/ENV_REFERENCE.md)), then officers share the folder with production's address. Single files shared only with staging's account (`chapter_drive_links`, proven) lose access the same way.
  - **Production's own keys.** [`ENV_REFERENCE.md`](../../internal/environment/ENV_REFERENCE.md) records production's `AI_STORED_TEXT_KEY` and `CALENDAR_FEED_TOKEN_KEY` as not set: without the first, Ask history saves nothing new on production; without the second, a new calendar feed link fails. The Dev log channel's three `DEV_LOG_*` values are staging-only and the poster defaults to staging's API, so the channel goes quiet until they move to production.
  - **Links already emailed.** A pending invite or rush bid points at staging's web address. Resend them from production.
  - **Discord** keeps working as long as staging and production share one Discord application, as they did when last checked ([`integrations.md`](../../../spec/behavior/chat/integrations.md)); a separate production bot would need the server connected again.
