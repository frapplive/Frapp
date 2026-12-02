# 20261202205044_staging_app_builds.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Adds `staging_app_builds`, the Frapp Staging binaries a tester can install, and `staging_app_runtime`, the runtime staging last published an update for, so the staging API can send a phone stranded on a retired runtime to the current build (#6487).

## Promotion

- **Purpose**: `public.staging_app_builds` (`platform`, `build`, `version`, `runtime`, `sha`, `installable_at`; primary key `platform, build`), and `public.staging_app_runtime` (one row: `runtime`, `sha`, `updated_at`). Both RLS on with no policies and no `anon` / `authenticated` grants. The Staging app workflow writes them with the service role; on staging, `GET /v1/client-policy` reads them. Production never reads or writes them.
- **Checks**: `select relrowsecurity from pg_class where relname = 'staging_app_builds';` returns `t`, as does the same query for `staging_app_runtime`, and `select count(*) from staging_app_builds;` runs (0 in production).
- **Promoter notes**: Additive, so either order against the API works: an API without #6487 never reads them, and one with it treats a missing or unreadable table as "no floor". Writes no data.

## Rollback

Rarely worth it. To remove it, revert the API's floor first, then drop the tables with a forward migration; staging then falls back to its hand-set minimum ([playbook](../../db-rollback-playbook.md#decision-matrix)).

```sql
drop table if exists public.staging_app_runtime;
drop table if exists public.staging_app_builds;
```
