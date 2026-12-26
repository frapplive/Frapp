-- A Find a time card ends by itself (#9181).
--
-- Whoever posts one now says what happens once answers are in: the event is
-- made at the time that won, or they are asked (`payload.on_end`). The API's
-- five-minute sweep does it (`ScheduledJobsService.sweepFindTimes`) and stamps
-- `payload.ended_at`, so it happens once.
--
-- 1. An index of the cards still to end, which that sweep reads every five
--    minutes and the wake check every minute. It holds a handful of rows: a
--    card leaves it as it ends, and one from an app before the choice, with
--    no `on_end`, is never in it. `findUnendedFindTimes` in
--    `supabase-scheduled-jobs.repository.ts` repeats this predicate; change
--    both together.
-- 2. `api_work_due` (last set in 20261224065903_role_included_in.sql) counts
--    a card whose closing time comes within its window, so a sleeping API is
--    up to end it. A card everyone has answered needs no wake: the last
--    answer came through the API, which stays up about 15 minutes after a
--    request, past the 5 the sweep waits. Everything else in the function is
--    as it was.
--
-- To undo: drop the index, and run the `api_work_due` in
-- 20261224065903_role_included_in.sql again. No row is changed.

create index if not exists idx_chat_messages_unended_find_time
  on public.chat_messages (id)
  where kind = 'find_time'
    and is_deleted = false
    and (payload -> 'on_end') is not null
    and (payload -> 'ended_at') is null
    and (payload -> 'event_id') is null;

create or replace function public.api_work_due(p_now timestamptz)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    exists (
      select 1
        from public.events e
       where e.start_time > p_now
         and e.start_time <= p_now + interval '35 minutes'
         and e.timing = 'timed'
         and e.calendar_only = false
         -- `eventRequiresAnyone`: a required role or person, whoever has no
         -- base role, or mandatory for everyone invited. Editors store a
         -- cleared role list as '{}', not null, so the sweep's own `.or(...)`
         -- prefilter alone matches every event.
         and (
           coalesce(cardinality(e.required_role_ids), 0) > 0
           or coalesce(cardinality(e.required_user_ids), 0) > 0
           or (e.no_base_role = 'required' and coalesce(cardinality(e.base_role_ids), 0) > 0)
           or (
             e.is_mandatory
             and coalesce(e.others_invited, coalesce(cardinality(e.required_role_ids), 0) = 0)
           )
         )
         and not exists (
           select 1
             from public.scheduled_notification_dispatches d
            where d.entity_type = 'EVENT'
              and d.entity_id = e.id
              and d.threshold = 'EVENT_REMINDER'
              and d.due_date = (e.start_time at time zone 'UTC')::date
         )
    )
    or exists (
      select 1
        from public.tasks t
       where t.due_at > p_now
         and t.due_at <= p_now + interval '65 minutes'
         and t.due_date is not null
         and t.status in ('TODO', 'IN_PROGRESS', 'OVERDUE')
         and not exists (
           select 1
             from public.scheduled_notification_dispatches d
            where d.entity_type = 'TASK'
              and d.entity_id = t.id
              and d.threshold = 'DUE_SOON'
              and d.due_date = t.due_date
         )
    )
    or exists (
      select 1
        from public.tasks t
       where t.due_at > p_now - interval '30 minutes'
         and t.due_at <= p_now + interval '5 minutes'
         and t.due_date is not null
         and t.status in ('TODO', 'IN_PROGRESS', 'OVERDUE')
         and not exists (
           select 1
             from public.scheduled_notification_dispatches d
            where d.entity_type = 'TASK'
              and d.entity_id = t.id
              and d.threshold = 'OVERDUE'
              and d.due_date = t.due_date
         )
    )
    or exists (
      select 1
        from public.task_series s
       where s.ended_at is null
         and s.latest_due_at > p_now - interval '30 minutes'
         and s.latest_due_at <= p_now + interval '5 minutes'
    )
    or exists (
      select 1
        from public.chat_message_reminders r
       where r.fired_at is null
         and r.remind_at > p_now - interval '30 minutes'
         and r.remind_at <= p_now + interval '5 minutes'
    )
    or exists (
      select 1
        from public.meeting_date_reminders r
       where r.remind_at > p_now - interval '30 minutes'
         and r.remind_at <= p_now + interval '5 minutes'
    )
    or exists (
      select 1
        from public.chat_scheduled_messages s
       where s.status = 'pending'
         and s.send_at > p_now - interval '30 minutes'
         and s.send_at <= p_now + interval '5 minutes'
    )
    or exists (
      -- `closes_at` is compared as text: the API stores it as a UTC ISO
      -- string (`normalizeClosesAt`), which sorts as its instant does, and a
      -- card no build of ours wrote can't fail a cast here and cost every
      -- other reminder its wake.
      select 1
        from public.chat_messages m
       where m.kind = 'find_time'
         and m.is_deleted = false
         and (m.payload -> 'on_end') is not null
         and (m.payload -> 'ended_at') is null
         and (m.payload -> 'event_id') is null
         and (m.payload -> 'closed_at') is null
         and m.payload ->> 'closes_at' > to_char(
           (p_now - interval '30 minutes') at time zone 'UTC',
           'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'
         )
         and m.payload ->> 'closes_at' <= to_char(
           (p_now + interval '5 minutes') at time zone 'UTC',
           'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'
         )
    );
$$;
