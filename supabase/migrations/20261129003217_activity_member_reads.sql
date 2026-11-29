-- The caller's own Activity rows in one round trip (#6061 step 2, after
-- `activity_task_reads` and `activity_card_reads`).
--
-- `GET /v1/activity` read these as four PostgREST requests: the caller's
-- reminders twice (the due ones and the waiting ones), their snoozes, and
-- when their unread dots began, which was read only after every other
-- section had finished. The database answers each in a few milliseconds;
-- the cost was the round trips. This function returns them at once, each
-- filtered, ordered and capped as the separate reads were, and the API
-- assembles the page from them as before (`ActivityService`).
--
-- Every row is the caller's own (`user_id = p_user_id`) inside
-- `p_chapter_id`. It decides nothing about access: a reminder's message is
-- read as it is now, and the API still redacts one in a channel the caller
-- can't read and masks a blocked author's (`ChatReminderService.listFor`).
-- Service role only, and `security invoker`: it needs no privilege its
-- caller lacks.
--
-- Keys:
--   reminders     a JSON array: the caller's `p_reminder_limit` latest due
--                 reminders (`remind_at <= p_now`), latest first, then their
--                 `p_reminder_limit` soonest waiting ones, soonest first.
--                 Each row has the reminder's columns and its message under
--                 `message`, in a bookmark's columns plus `metadata`, with
--                 the GIF under `gif` as the PostgREST read's
--                 `gif:metadata->gif` put it
--   snoozes       a JSON array: the caller's snoozes that end after
--                 `p_snoozes_ended_after`, every column
--   unread_since  when the caller's unread dots began (a timestamp), or null

create or replace function public.activity_member_reads(
  p_chapter_id           uuid,
  p_user_id              uuid,
  p_now                  timestamptz,
  p_snoozes_ended_after  timestamptz,
  p_reminder_limit       integer
)
returns jsonb
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  with mine as not materialized (
    select r.id, r.user_id, r.message_id, r.chapter_id, r.remind_at,
           r.fired_at, r.created_at, r.updated_at,
           -- `REMINDER_MESSAGE_COLUMNS`: a bookmark's columns plus `metadata`.
           jsonb_build_object(
             'id', m.id,
             'channel_id', m.channel_id,
             'sender_id', m.sender_id,
             'author_name', m.author_name,
             'author_avatar_path', m.author_avatar_path,
             'author_external_id', m.author_external_id,
             'content', m.content,
             'is_deleted', m.is_deleted,
             'created_at', m.created_at,
             'thread_root_id', m.thread_root_id,
             'forwarded_from', m.forwarded_from,
             'gif', m.metadata -> 'gif',
             'metadata', m.metadata
           ) as message
      from chat_message_reminders r
      join chat_messages m on m.id = r.message_id
     where r.user_id = p_user_id
       and r.chapter_id = p_chapter_id
  ),
  -- Due and waiting are each capped on their own, as the two reads were, so
  -- a pile of old due reminders the member never cleared can't crowd a new
  -- one off the list.
  due as (
    select * from mine
     where remind_at <= p_now
     order by remind_at desc
     limit p_reminder_limit
  ),
  waiting as (
    select * from mine
     where remind_at > p_now
     order by remind_at asc
     limit p_reminder_limit
  )
  select jsonb_build_object(
    'reminders',
      coalesce(
        (select jsonb_agg(to_jsonb(d) order by d.remind_at desc) from due d),
        '[]'::jsonb)
      || coalesce(
        (select jsonb_agg(to_jsonb(w) order by w.remind_at asc) from waiting w),
        '[]'::jsonb),
    'snoozes', coalesce(
      (select jsonb_agg(to_jsonb(s))
         from activity_item_snoozes s
        where s.chapter_id = p_chapter_id
          and s.user_id = p_user_id
          and s.until > p_snoozes_ended_after),
      '[]'::jsonb),
    'unread_since', (
      select to_jsonb(u.started_at)
        from activity_unread_starts u
       where u.chapter_id = p_chapter_id
         and u.user_id = p_user_id
    )
  );
$$;

-- The service role only. `public` always exists; the Supabase roles are
-- absent in bare Postgres (PGlite in CI), so each is guarded.
revoke execute on function public.activity_member_reads(uuid, uuid, timestamptz, timestamptz, integer) from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke execute on function public.activity_member_reads(uuid, uuid, timestamptz, timestamptz, integer) from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke execute on function public.activity_member_reads(uuid, uuid, timestamptz, timestamptz, integer) from authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.activity_member_reads(uuid, uuid, timestamptz, timestamptz, integer) to service_role;
  end if;
end
$$;
