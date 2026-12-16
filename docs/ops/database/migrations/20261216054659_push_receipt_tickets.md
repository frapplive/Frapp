# 20261216054659_push_receipt_tickets.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Adds `push_receipt_tickets` (#1517, #8049), so the API can read Expo's push receipts and see a push Apple or Google refused after Expo accepted it.

## Promotion

- **Purpose**: a new, empty table holding each accepted push's Expo ticket id, the `push_tokens` row it went to (a foreign key with `on delete cascade`, so no token is copied and deleting a token, by prune, sign-out or account deletion, deletes its tickets), its category and when it was sent, with indexes on `(sent_at, ticket_id)` and `push_token_id`. RLS is on with no policies, and `anon` and `authenticated` have no grants, so only the service role reaches it. The API's 15-minute receipt sweep reads rows 15 minutes to a day old, prunes a `DeviceNotRegistered` device whose row wasn't registered again since the push, reports other receipt errors to Sentry and deletes each row it read; older rows are deleted unread and reported.
- **Checks**: `select relrowsecurity from pg_class where relname = 'push_receipt_tickets';` answers `t`; `select count(*) from public.push_receipt_tickets;` answers 0 right after the push and grows once the new API sends pushes; `select indexname from pg_indexes where tablename = 'push_receipt_tickets';` answers the primary key and the two indexes.
- **Promoter notes**: apply before the API that writes it. An API that runs before the table exists still pushes as before (a ticket write is best-effort and reports a `push-receipt-ticket-write` warning per send), but its receipt sweep fails every 15 minutes and `@ReportedCron` reports `handlePushReceiptSweep` to Sentry at error until the table is there. Writes no data.

## Rollback

Worth reverting only to take the table away; the API that writes and sweeps it must go first, or its receipt sweep fails every tick and each send reports a ticket-write warning. A forward migration:

```sql
drop table if exists public.push_receipt_tickets;
```
