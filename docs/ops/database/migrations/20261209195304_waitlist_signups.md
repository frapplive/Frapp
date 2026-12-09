# 20261209195304_waitlist_signups.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Adds the marketing site's chapter waitlist: one row per address that joined on frapp.live, with the optional school and organization and the site version it came from (#7520).

## Promotion

- **Purpose**: one new table, `public.waitlist_signups` (email, unique and stored lower case; optional school and organization; `site_version`; the SHA-256 of the first join's token, which sets the details, and of the latest rejoin's token, which only fills empty ones; when the confirmation mail went). RLS on, no policies: API only. No rows written.
- **Checks**: `select count(*) from pg_policies where tablename = 'waitlist_signups';` is `0`; `select relrowsecurity from pg_class where relname = 'waitlist_signups';` is `t`. On staging, `POST /v1/waitlist` with `{"email":"delivered@resend.dev","siteVersion":"check"}` answers `200` with a `token`, the row appears with `confirmation_sent_at` set, and Resend's log shows the mail. Delete that row afterwards (`delete from waitlist_signups where email = 'delivered@resend.dev';`).
- **Promoter notes**: apply before the API that writes to it (the pipelines run migrations first). The previous API never reads it, so it can land early. An API on this change against a database without it answers 500 on `POST /v1/waitlist`.

## Rollback

Dropping the table deletes every chapter on the waitlist, and the founding order with it. Export the rows first if any are real. Roll the API back first, then drop it in a forward migration ([playbook](../../db-rollback-playbook.md#3-undo-one-migration)).

```sql
drop table if exists public.waitlist_signups;
```
