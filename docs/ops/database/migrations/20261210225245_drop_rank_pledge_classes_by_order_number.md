# 20261210225245_drop_rank_pledge_classes_by_order_number.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Drops the function that let a typed order number move a member inside their class, now that the legacy order editors are deleted (#6529).

## Promotion

- **Purpose**: drops `rank_pledge_classes_by_order_number(uuid, uuid[], uuid[])`, added by [`20261210191314_fraternal_order.sql`](20261210191314_fraternal_order.md). The API in the same change no longer calls it: `PUT /v1/pledge-classes/assignments` ignores a sent `order_number`, and the fraternal order is set only by drag (`set_fraternal_order`). `members.order_number` and its values are untouched.
- **Checks**: `select count(*) from pg_proc where proname = 'rank_pledge_classes_by_order_number';` is 0.
- **Promoter notes**: run after the API deploy. An API older than this change calls the function only when a legacy editor changes a member's number, and that write would fail with 500 between this migration and the deploy. Writes no data; nothing by hand.

## Rollback

Not worth reverting: no API from this change on calls the function. If an older API has to run again, recreate the function with a forward migration by copying its `create or replace function public.rank_pledge_classes_by_order_number(...)` block, the comment and the grants from section 3 of `supabase/migrations/20261210191314_fraternal_order.sql` ([playbook](../../db-rollback-playbook.md#decision-matrix)).

```sql
-- Section 3 of 20261210191314_fraternal_order.sql, verbatim: the function,
-- its comment, the revokes from public, anon and authenticated, and the grant
-- to service_role.
```
