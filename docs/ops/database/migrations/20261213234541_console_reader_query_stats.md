# 20261213234541_console_reader_query_stats.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Gives `console_reader` (#7764) two read-only functions over `pg_stat_statements`, so the developer console's Speed › API page can show which queries take the most database time (#7513).

## Promotion

- **Purpose**: a schema `console_reader` holding `top_queries(n)` (the costliest statements: id, role, calls, total and mean time, normalized text cut to 300 characters with quoted strings blanked, reads and row writes only) and `statement_totals()` (all statements' time and calls, Realtime polling's part, the last reset). Both are `security definer`; only `console_reader` may run them. The role gets nothing else.
- **Checks**: as an admin, `begin; set local role console_reader; select count(*) from console_reader.top_queries(15); select * from console_reader.statement_totals(); rollback;` answers rows, and `begin; set local role anon; select * from console_reader.statement_totals(); rollback;` is refused.
- **Promoter notes**: no table is touched and no row written; it can land before or after any API deploy. On production `console_reader` stays unable to log in until the owner gives it a login (#7513's production reader step).

## Rollback

Rarely worth it: the functions only read statistics. To undo, a forward migration drops the schema ([playbook](../../db-rollback-playbook.md#decision-matrix)).

```sql
drop schema if exists console_reader cascade;
```
