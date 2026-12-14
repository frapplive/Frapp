# 20261214165014_console_reader_beta_watch.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Gives `console_reader` two more functions for the Beta Watch routine's reads through the developer console (#7943): the team's Dev Discussion channel and the big-table scan counts.

## Promotion

- **Purpose**: `console_reader.dev_channel_messages(since)` returns the team chapter's Dev Discussion messages on staging (members only, live only, first names, at most 300); the chapter and channel are fixed inside it. `console_reader.table_scans()` returns public tables over 5,000 rows read whole, numbers and names only. Both are security definer, EXECUTE for `console_reader` alone, beside the two statistics functions of `20261213234541_console_reader_query_stats`.
- **Checks**: `select p.oid::regprocedure from pg_proc p where p.pronamespace = 'console_reader'::regnamespace order by 1;` lists four functions, and `select has_function_privilege('anon', 'console_reader.dev_channel_messages(timestamptz)', 'execute');` answers `false`.
- **Promoter notes**: no table touched, no data written; it takes no lock a read or write waits on. Order against the API does not matter: only the console calls these functions. On production the channel read returns no rows (the channel lives on staging).

## Rollback

Not worth reverting on its own: nothing calls the functions but the console's `dev_channel` and `db_health`. To take them away, a forward migration:

```sql
drop function if exists console_reader.dev_channel_messages(timestamptz);
drop function if exists console_reader.table_scans();
```
