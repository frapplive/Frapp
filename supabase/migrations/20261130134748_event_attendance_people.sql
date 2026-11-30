-- Who's coming, one person at a time (#6304).
--
-- Until now an event's audience was set only by role and tier
-- (`required_role_ids` / `optional_role_ids` / `excluded_role_ids`, plus
-- `others_invited` and `is_mandatory` for everyone else). An officer could not
-- invite one member outside the invited roles, leave out one member of an
-- invited role, or require three members of a role that is otherwise optional.
--
-- 1. Three columns beside the role lists, each a list of `users.id`:
--    `required_user_ids`, `optional_user_ids`, `excluded_user_ids`. A
--    person's own answer beats every role's (Paul, 2026-11-30). The rule that
--    reads them is `eventAttendanceFor` in @repo/validation, which the API
--    applies everywhere (read gate, check-in, roll call, the sweeps, pushes,
--    the calendar feed). Not null with an empty default, so a row written by
--    an API or client that predates them names nobody.
-- 2. `api_work_due` counts a required person as someone required, as
--    `eventRequiresAnyone` now does, so a reminder for an event that requires
--    only named people still wakes the API. Otherwise unchanged from
--    20261127210946; `create or replace` keeps its grants.

alter table public.events
  add column if not exists required_user_ids uuid[] not null default '{}',
  add column if not exists optional_user_ids uuid[] not null default '{}',
  add column if not exists excluded_user_ids uuid[] not null default '{}';

comment on column public.events.required_user_ids is
  'Members required one by one (#6304), users.id. Beats every role list; read through eventAttendanceFor in @repo/validation.';
comment on column public.events.optional_user_ids is
  'Members invited, not required, one by one (#6304), users.id. Beats every role list.';
comment on column public.events.excluded_user_ids is
  'Members left out one by one (#6304), users.id. Beats every role list, so one member of an invited role can be left out.';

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
         -- `eventRequiresAnyone`: a required role or person, or mandatory
         -- for everyone invited. Editors store a cleared role list as '{}', not null, so
         -- the sweep's own `.or(...)` prefilter alone matches every event.
         and (
           coalesce(cardinality(e.required_role_ids), 0) > 0
           or coalesce(cardinality(e.required_user_ids), 0) > 0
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
    );
$$;

