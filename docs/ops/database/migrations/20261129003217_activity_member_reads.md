# 20261129003217_activity_member_reads.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Adds `activity_member_reads`, one function that returns the caller's own rows `GET /v1/activity` reads: their reminders (the due ones and the waiting ones, each capped on its own), their snoozes and when their unread dots began. They were four requests and are now one (#6061 step 2, after [`activity_card_reads`](20261128174419_activity_card_reads.md)).

## Promotion

- **Purpose**: a new `stable`, `security invoker` SQL function, `public.activity_member_reads(p_chapter_id uuid, p_user_id uuid, p_now timestamptz, p_snoozes_ended_after timestamptz, p_reminder_limit integer) returns jsonb`, reading `chat_message_reminders` (joined to `chat_messages`), `activity_item_snoozes` and `activity_unread_starts`, each filtered to the caller inside the chapter. Execute is granted to `service_role` only. No table changes, and no rows written.
- **Checks**: `select has_function_privilege('service_role', 'public.activity_member_reads(uuid,uuid,timestamptz,timestamptz,integer)', 'execute'), has_function_privilege('authenticated', 'public.activity_member_reads(uuid,uuid,timestamptz,timestamptz,integer)', 'execute');` is `t, f`; `select jsonb_object_keys(public.activity_member_reads(gen_random_uuid(), gen_random_uuid(), now(), now(), 50));` lists `reminders`, `snoozes` and `unread_since`; Activity opens with a member's reminders and snoozes.
- **Promoter notes**: apply before the API that calls it. The API before it doesn't call it, so applying early is harmless; an API that calls it against a database without it fails Activity's reminders section, serves nothing as snoozed and draws no unread dots, while the rest of the page draws.

## Rollback

Revert the API first (it calls the function on every Activity load), then drop the function with a forward migration ([playbook](../../db-rollback-playbook.md#3-undo-one-migration)). Nothing else depends on it, and it holds no data.

```sql
drop function if exists public.activity_member_reads(uuid, uuid, timestamptz, timestamptz, integer);
```
