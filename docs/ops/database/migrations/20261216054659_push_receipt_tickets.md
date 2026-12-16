# 20261216054659_push_receipt_tickets.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Adds `push_receipt_tickets` (#1517, #8049), so the API can read Expo's push receipts and see a push Apple or Google refused after Expo accepted it.

## Promotion

- **Purpose**: a new, empty table holding each accepted push's Expo ticket id, the token it went to, its category and when it was sent, with an index on `sent_at`. RLS is on with no policies, and `anon` and `authenticated` have no grants, so only the service role reaches it. The API's 15-minute receipt sweep reads rows 15 minutes to a day old, prunes `DeviceNotRegistered` tokens, reports other receipt errors to Sentry and deletes each row it read; older rows are deleted unread.
- **Checks**: `select relrowsecurity from pg_class where relname = 'push_receipt_tickets';` answers `t`; `select count(*) from public.push_receipt_tickets;` answers 0 right after the push and grows once the new API sends pushes; `select indexname from pg_indexes where indexname = 'idx_push_receipt_tickets_sent_at';` answers one row.
- **Promoter notes**: apply before the API that writes it. The API stores tickets best-effort, so an API that runs before the table exists only logs a warning per send and pushes as before. Writes no data.

## Rollback

Worth reverting only to take the table away; the API that writes and sweeps it must go first. A forward migration:

```sql
drop table if exists public.push_receipt_tickets;
```
