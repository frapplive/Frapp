# 20261130231253_activity_minutes_reads.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Adds `activity_minutes_reads`, one function that returns most of what Activity's Minutes section reads from the meetings tables: which of the meetings that ended in To write's window have minutes or are marked "No minutes", the member's own drafts with whether each was recorded, has notes or is being recorded now, and the member's own note-taker rows. Those were one to seven requests, by role and by what the member has waiting, and are now one (#6061 step 2, after [`activity_event_reads`](20261129193915_activity_event_reads.md)). The API still reads the drafts' events to apply the minutes read rule, and Taking notes still reads the chapter's drafts when the member has note rows.

## Promotion

- **Purpose**: a new `stable`, `security invoker` SQL function, `public.activity_minutes_reads(p_chapter_id uuid, p_user_id uuid, p_ended_event_ids uuid[], p_draft_limit integer, p_live_since timestamptz, p_notes boolean) returns jsonb`, reading `meetings`, `meeting_no_minutes`, `meeting_recordings`, `meeting_notes` and `meeting_live_recordings` inside the chapter. It decides nothing about access: the ended events are ones the API already narrowed to the caller, the drafts and note rows are the caller's own, and the API still applies the minutes read rule to the drafts. Execute is granted to `service_role` only. No table changes, and no rows written.
- **Checks**: `select has_function_privilege('service_role', 'public.activity_minutes_reads(uuid,uuid,uuid[],integer,timestamptz,boolean)', 'execute'), has_function_privilege('authenticated', 'public.activity_minutes_reads(uuid,uuid,uuid[],integer,timestamptz,boolean)', 'execute');` is `t, f`; `select jsonb_object_keys(public.activity_minutes_reads(gen_random_uuid(), gen_random_uuid(), '{}', 50, now(), true));` lists `drafts`, `live_recorders`, `no_minutes`, `notes`, `recorded`, `with_minutes` and `with_notes`; Activity opens with its Minutes rows for an officer who records minutes.
- **Promoter notes**: apply before the API that calls it. The API before it doesn't call it, so applying early is harmless; an API that calls it against a database without it serves the Minutes section empty and named unavailable, while the rest of the page draws.

## Rollback

Revert the API first (it calls the function on every Activity load while Meetings is on, for a client that draws Minutes), then drop the function with a forward migration ([playbook](../../db-rollback-playbook.md#3-undo-one-migration)). Nothing else depends on it, and it holds no data.

```sql
drop function if exists public.activity_minutes_reads(uuid, uuid, uuid[], integer, timestamptz, boolean);
```
