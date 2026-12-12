# 20261212010159_deploy_walk_chapter.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Makes the deploy walk's made-up chapter and the two functions the walk calls, so each new API build is signed into and used before members reach it (asked by Paul, #7640, epic #7333).

## Promotion

- **Purpose**: adds `chapters.synthetic` (`not null default false`) and the check `chapters_synthetic_fenced` (a synthetic chapter is opted out of analytics, has no Stripe customer or subscription, and is of kind `chapter`). Inserts one synthetic chapter, "Deploy walk (not a real chapter)" (`d0e9a1c0-0000-4000-8000-000000000001`), with an Everyone role, a "Walk officer" role, a `walk` channel and a `walk-officers` channel the officer role alone sees, all with fixed ids and `on conflict do nothing`, and turns every AI switch off in its `chapter_ai_settings`. Adds the table `deploy_walk_accounts` (the ids of the two sign-in accounts the walk made itself; RLS on, no policies) and three functions, `security definer` and executable by `service_role` only: `deploy_walk_accounts()` reads that table; `deploy_walk_enroll(p_officer, p_member)` records the two accounts and gives each its profile and one membership, refusing an account that already has someone else's profile; `deploy_walk_reset()`, which takes no argument, hard-deletes the walk chapter's rows in every table keyed by chapter, its two channels' rows in every table keyed by channel, the walk people's push tokens, and any channel or role beside the fixture's. Nothing here reads or writes the `auth` schema. What uses them: [`ci-cd.md` § Deploy verification](../../deployment/ci-cd.md#deploy-verification).
- **Checks**: after `db push`:

  ```sql
  select synthetic, analytics_opt_out from public.chapters
   where id = 'd0e9a1c0-0000-4000-8000-000000000001';           -- true, true
  select count(*) from public.chapters where synthetic;         -- 1
  select has_function_privilege('authenticated', 'public.deploy_walk_reset()', 'execute'); -- false
  select public.deploy_walk_reset();                            -- {"deleted": 0, "refused": []} on a fresh database
  ```

  Then the next API deploy's "Deploy the API to Cloud Run" step logs lines starting `[frapp-api-staging (Cloud Run) walk]`, ending with `Removed the N rows this run wrote.`, before `takes all traffic`.
- **Promoter notes**: writes data (one chapter, two roles, two channels, and the rows a chapter's insert seeds: its AI settings, document types and slug). The walk runs from the trusted ref, so it reaches databases this migration hasn't: there it skips with a warning until a commit carrying the migration deploys ([`ci-cd.md` § Deploy verification](../../deployment/ci-cd.md#deploy-verification)). The deploy job applies migrations before the Cloud Run step, so the run that brings the migration also walks. The `alter table` takes a brief lock on `chapters` (a few hundred rows) and adds a column with a constant default, which doesn't rewrite the table.

## Rollback

Revert only if the walk itself must go. Dropping the functions makes the walk skip, not fail, but remove it from `deploy-cloud-run.mjs` in the same change. Then a forward migration. The chapter's rows cascade from it; the two auth accounts are removed through GoTrue's admin API or the dashboard, not SQL.

```sql
select public.deploy_walk_reset();
delete from public.members where chapter_id = 'd0e9a1c0-0000-4000-8000-000000000001';
delete from public.chapters where id = 'd0e9a1c0-0000-4000-8000-000000000001';
drop function if exists public.deploy_walk_reset();
drop function if exists public.deploy_walk_enroll(uuid, uuid);
drop function if exists public.deploy_walk_accounts();
drop table if exists public.deploy_walk_accounts;
alter table public.chapters drop constraint if exists chapters_synthetic_fenced;
alter table public.chapters drop column if exists synthetic;
```

The API's `.eq('synthetic', false)` filters need the column: revert those with it, in the same deploy.
