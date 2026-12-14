# 20261214194340_console_reader_beta_watch_drop.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Drops the two `console_reader` functions [`20261214165014_console_reader_beta_watch`](20261214165014_console_reader_beta_watch.md) added for Beta Watch (#7943). Paul pulled the console's database reads back on 2026-12-14: no console login reads staging or production, and the Dev channel's text is no longer readable through `console_reader`.

## Promotion

- **Purpose**: `console_reader.dev_channel_messages(timestamptz)` and `console_reader.table_scans()` are gone; the two statistics functions of `20261213234541_console_reader_query_stats` stay.
- **Checks**: `select p.oid::regprocedure from pg_proc p where p.pronamespace = 'console_reader'::regnamespace order by 1;` lists two functions, `top_queries(integer)` and `statement_totals()`.
- **Promoter notes**: no table touched, no data written. Order against the API does not matter: only the console called these functions, and the same change removes its tools.

## Rollback

Not worth reverting: putting the functions back means putting back the access Paul removed. If he asks for it again, re-run the `create function` statements of `20261214165014_console_reader_beta_watch.sql` in a new forward migration.

```sql
-- See 20261214165014_console_reader_beta_watch.sql for the create statements.
select 1;
```
