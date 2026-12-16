# 20261216052332_event_visibility_non_member.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Replaces `documents_list_for` and `document_folders_for` so a minutes row's event read refuses someone who is not a member of the chapter any event that limits its audience, the rule the API's event list and single-event read now share (#7681).

## Promotion

- **Purpose**: the two functions keep 20261214050634's bodies except the event read inside `readable_minutes`: its role and invite-list branch now applies only when the caller has a member row (`v.is_member`). Members see exactly what they saw before; a non-member (no route reaches these without `ChapterGuard` today) sees minutes only of events that invite everyone. Grants are kept by `create or replace`.
- **Checks**: `select pg_get_functiondef('public.documents_list_for(uuid, uuid, boolean, text, text, boolean)'::regprocedure) like '%v.is_member%and case%';` and the same for `public.document_folders_for(uuid, uuid)` both answer `true`.
- **Promoter notes**: no data written, no table locked. Order against the API doesn't matter: the API's Way B statements (`resources-pg-statements.ts`) carry the same change, and either side alone only narrows what a non-member sees.

## Rollback

Worth reverting only if a member's Documents list loses minutes it showed before, which would mean the change reached past non-members. A forward migration that re-runs the two `create or replace function` statements of section 6 of [`20261214050634_minutes_readers_and_closed_folders.sql`](../../../../supabase/migrations/20261214050634_minutes_readers_and_closed_folders.sql) verbatim, with `resources-pg-statements.ts` and its spec pointed back at that migration in the same PR:

```sql
-- Copy section 6 ("One-trip reads") of 20261214050634 here unchanged:
-- create or replace function public.documents_list_for(...) ... $$;
-- create or replace function public.document_folders_for(...) ... $$;
```
