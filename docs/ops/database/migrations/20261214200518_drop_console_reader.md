# 20261214200518_drop_console_reader.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Drops the developer console's read role `console_reader`, its schema and the two statistics functions left in it (the two Beta Watch functions went with [`20261214194340_console_reader_beta_watch_drop`](20261214194340_console_reader_beta_watch_drop.md)) (#7943). Paul, 2026-12-14: no console login reads the app's databases.

## Promotion

- **Purpose**: the role [`20261212003802_console_reader`](20261212003802_console_reader.md) made, with its column grants, and the `console_reader` schema with `top_queries` and `statement_totals` from [`20261213234541_console_reader_query_stats`](20261213234541_console_reader_query_stats.md), are gone. Nothing in the app used them; only the console's `staging_query` tool and Speed's database panel did, and the same change removes both.
- **Checks**: `select count(*) from pg_roles where rolname = 'console_reader';` answers `0`, and `select count(*) from pg_namespace where nspname = 'console_reader';` answers `0`.
- **Promoter notes**: no table rewritten, no data written. Order against the API does not matter. On staging the owner took the role's login away by hand first (`alter role console_reader with nologin password null;`); the migration drops it either way. If `drop role` fails because a session is still connected as the role, end that session (`select pg_terminate_backend(pid) from pg_stat_activity where usename = 'console_reader';`) and run it again.

## Rollback

Not worth reverting: putting the role back puts back the access Paul removed. If he asks for it again, a new forward migration re-runs `20261212003802_console_reader.sql` and `20261213234541_console_reader_query_stats.sql`, regenerating the grant list for the schema of that day with the script those migrations used (restored from git history).

```sql
-- Re-run 20261212003802_console_reader.sql and 20261213234541_console_reader_query_stats.sql as a new migration.
select 1;
```
