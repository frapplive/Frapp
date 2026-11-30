# 20261129193915_activity_event_reads.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Adds `activity_event_reads`, one function that returns the event lists `GET /v1/activity` reads (the events that may invite the member, the events they made, and the meetings that ended in Minutes' window), the chapter's Alumni role, and the member's own attendance on those events. They were five requests or more and are now one (#6061 step 2, after [`activity_member_reads`](20261129003217_activity_member_reads.md)).

## Promotion

- **Purpose**: a new `stable`, `security invoker` SQL function, `public.activity_event_reads(p_chapter_id uuid, p_user_id uuid, p_invited_ends_after timestamptz, p_invited_starts_before timestamptz, p_made_ends_after timestamptz, p_made_limit integer, p_ended_ends_after timestamptz, p_ended_starts_before timestamptz) returns jsonb`, reading `events`, `roles` and `event_attendance` inside the chapter. It decides nothing about access: the API narrows each list to the events the caller may see. Execute is granted to `service_role` only. No table changes, and no rows written.
- **Checks**: `select has_function_privilege('service_role', 'public.activity_event_reads(uuid,uuid,timestamptz,timestamptz,timestamptz,integer,timestamptz,timestamptz)', 'execute'), has_function_privilege('authenticated', 'public.activity_event_reads(uuid,uuid,timestamptz,timestamptz,timestamptz,integer,timestamptz,timestamptz)', 'execute');` is `t, f`; `select jsonb_object_keys(public.activity_event_reads(gen_random_uuid(), gen_random_uuid(), now(), now(), now(), 200, null, null));` lists `alumni_role_id`, `attendance`, `ended`, `invited` and `made`; Activity opens with Coming up and the week's events.
- **Promoter notes**: apply before the API that calls it. The API before it doesn't call it, so applying early is harmless; an API that calls it against a database without it fails Coming up, Events you made, the week's events and, for an officer who records minutes, the whole Minutes section, while the rest of the page draws.

## Rollback

Revert the API first (it calls the function on every Activity load while Events is on, and for an officer who records minutes), then drop the function with a forward migration ([playbook](../../db-rollback-playbook.md#3-undo-one-migration)). Nothing else depends on it, and it holds no data.

```sql
drop function if exists public.activity_event_reads(uuid, uuid, timestamptz, timestamptz, timestamptz, integer, timestamptz, timestamptz);
```
