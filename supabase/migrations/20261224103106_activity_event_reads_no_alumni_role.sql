-- Activity's event reads stop returning the Alumni role (#8956).
--
-- `activity_event_reads` (20261129193915, whose header describes each key)
-- also returned `alumni_role_id`, from when an event for everyone had to be
-- checked against that role. Since #8816 an event says itself whom it leaves
-- out, and nothing reads the field. It stayed one release for the server that
-- still did. The other keys, their order and their caps are as they were, and
-- so are the grants, which a replaced function keeps.
--
-- Promotion: in any order with an API from #8963 on (live since 2026-12-24),
-- which doesn't read the field. No data is written. To check: `select
-- pg_get_functiondef(p.oid) like '%alumni_role_id%' from pg_proc p where
-- p.proname = 'activity_event_reads';` gives false.
-- Rollback: a forward migration with the function as 20261129193915 has it.

create or replace function public.activity_event_reads(
  p_chapter_id               uuid,
  p_user_id                  uuid,
  p_invited_ends_after       timestamptz,
  p_invited_starts_before    timestamptz,
  p_made_ends_after          timestamptz,
  p_made_limit               integer,
  p_ended_ends_after         timestamptz,
  p_ended_starts_before      timestamptz
)
returns jsonb
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  with invited as (
    select e.*
      from events e
     where p_invited_ends_after is not null
       and e.chapter_id = p_chapter_id
       and e.end_time >= p_invited_ends_after
       and e.start_time <= p_invited_starts_before
  ),
  made as (
    select e.*
      from events e
     where p_made_ends_after is not null
       and e.chapter_id = p_chapter_id
       and e.created_by = p_user_id
       and e.end_time >= p_made_ends_after
     order by e.start_time asc
     limit p_made_limit
  ),
  ended as (
    select e.*
      from events e
     where p_ended_ends_after is not null
       and e.chapter_id = p_chapter_id
       and e.end_time >= p_ended_ends_after
       and e.start_time <= p_ended_starts_before
  ),
  listed as (
    select id from invited
    union
    select id from made
    union
    select id from ended
  )
  select jsonb_build_object(
    'invited', coalesce(
      (select jsonb_agg(to_jsonb(i) order by i.start_time asc) from invited i),
      '[]'::jsonb),
    'made', coalesce(
      (select jsonb_agg(to_jsonb(m) order by m.start_time asc) from made m),
      '[]'::jsonb),
    'ended', coalesce(
      (select jsonb_agg(to_jsonb(d) order by d.start_time asc) from ended d),
      '[]'::jsonb),
    'attendance', coalesce(
      (select jsonb_agg(to_jsonb(a))
         from event_attendance a
        where a.user_id = p_user_id
          and a.event_id in (select id from listed)),
      '[]'::jsonb)
  );
$$;

