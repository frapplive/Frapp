-- Activity's event reads in one round trip (#6061 step 2, after
-- `activity_task_reads`, `activity_card_reads` and `activity_member_reads`).
--
-- `GET /v1/activity` read these as five PostgREST requests or more: the
-- events that may invite the caller (Coming up and the week), the events the
-- caller made, the meetings that ended in Minutes' window (To write), the
-- chapter's Alumni role, and the caller's attendance on the week's events,
-- then one more per event whose check-in was open. The database answers each
-- in a few milliseconds; the cost was the round trips. This function returns
-- them at once, each filtered, ordered and capped as the separate reads were,
-- and the API assembles the page from them as before (`ActivityService`).
--
-- It decides nothing about access. Every event in the chapter inside a window
-- comes back, as the separate reads returned them, and the API narrows each
-- list to the events the caller may see (`filterVisibleEvents`) before any of
-- it is served. The attendance rows are the caller's own. Service role only,
-- and `security invoker`: it needs no privilege its caller lacks.
--
-- Keys:
--   invited         a JSON array: the chapter's events that end at or after
--                   `p_invited_ends_after` and start at or before
--                   `p_invited_starts_before`, earliest start first, every
--                   column; empty when `p_invited_ends_after` is null (the
--                   chapter has Events off)
--   made            a JSON array: the events `p_user_id` made that end at or
--                   after `p_made_ends_after`, earliest start first, at most
--                   `p_made_limit`, every column; empty when
--                   `p_made_ends_after` is null (Events off)
--   ended           a JSON array: the chapter's events that end at or after
--                   `p_ended_ends_after` and start at or before
--                   `p_ended_starts_before`, earliest start first, every
--                   column; empty when `p_ended_ends_after` is null (the
--                   caller writes no minutes)
--   alumni_role_id  the chapter's Alumni system role id, or null
--   attendance      a JSON array: the caller's `event_attendance` rows on the
--                   events in the three lists, every column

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
    'alumni_role_id', (
      select to_jsonb(r.id)
        from roles r
       where r.chapter_id = p_chapter_id
         and r.system_key = 'ALUMNI'
    ),
    'attendance', coalesce(
      (select jsonb_agg(to_jsonb(a))
         from event_attendance a
        where a.user_id = p_user_id
          and a.event_id in (select id from listed)),
      '[]'::jsonb)
  );
$$;

-- The service role only. `public` always exists; the Supabase roles are
-- absent in bare Postgres (PGlite in CI), so each is guarded.
revoke execute on function public.activity_event_reads(uuid, uuid, timestamptz, timestamptz, timestamptz, integer, timestamptz, timestamptz) from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke execute on function public.activity_event_reads(uuid, uuid, timestamptz, timestamptz, timestamptz, integer, timestamptz, timestamptz) from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke execute on function public.activity_event_reads(uuid, uuid, timestamptz, timestamptz, timestamptz, integer, timestamptz, timestamptz) from authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.activity_event_reads(uuid, uuid, timestamptz, timestamptz, timestamptz, integer, timestamptz, timestamptz) to service_role;
  end if;
end
$$;
