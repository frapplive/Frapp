-- Activity's Minutes reads in one round trip (#6061 step 2, after
-- `activity_event_reads`).
--
-- `GET /v1/activity` read Minutes (#5949) from the meetings tables in one to
-- seven PostgREST requests, by role and by what the member had waiting: which of the meetings that ended in To write's window have
-- minutes, which are marked "No minutes", the caller's own drafts, and, when
-- there were drafts, which of them have a recording, which have notes and who
-- is recording each right now; on a server with AI on, the caller's own
-- note-taker rows as well. The database answers each in a few milliseconds;
-- the cost was the round trips. This function returns them at once, each
-- filtered, ordered and capped as the separate reads were, and the API
-- assembles the section from them as before (`ActivityMinutesService`).
--
-- It decides nothing about access. The ended events are handed in by the API,
-- which already narrowed them to the events the caller may see; the drafts
-- and note rows are the caller's own, and the API still applies the minutes
-- read rule (`MeetingService.readable`) to the drafts before any of it is
-- served. Service role only, and `security invoker`: it needs no privilege
-- its caller lacks.
--
-- Each fact restates a repository read's rule, which the Minutes list still
-- uses, and changes with it: `recorded` is `findRecordedIds`, `with_notes`
-- `findWithNotesIds`, `live_recorders` `findLiveRecorders`
-- (`SupabaseMeetingRepository`), and `notes` is
-- `SupabaseMeetingNotesRepository.findByUser`.
--
-- Keys:
--   with_minutes    a JSON array of the ids in `p_ended_event_ids` that have
--                   minutes of any status, whoever's
--   no_minutes      a JSON array of the ids in `p_ended_event_ids` marked
--                   "No minutes"
--   drafts          a JSON array: the unposted minutes `p_user_id` started,
--                   newest meeting first, at most `p_draft_limit`, every
--                   column; empty when `p_draft_limit` is 0
--   recorded        a JSON array of the draft ids a recording that hasn't
--                   failed was made for
--   with_notes      a JSON array of the draft ids someone has written notes on
--   live_recorders  a JSON array of `{meeting_id, user_id}`: who is recording
--                   each draft, heard from at or after `p_live_since`
--   notes           a JSON array: `p_user_id`'s own `meeting_notes` rows,
--                   every column; empty unless `p_notes`

create or replace function public.activity_minutes_reads(
  p_chapter_id       uuid,
  p_user_id          uuid,
  p_ended_event_ids  uuid[],
  p_draft_limit      integer,
  p_live_since       timestamptz,
  p_notes            boolean
)
returns jsonb
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  with drafts as (
    select m.*
      from meetings m
     where m.chapter_id = p_chapter_id
       and m.created_by = p_user_id
       and m.status = 'draft'
     order by m.event_start_time desc, m.created_at desc
     limit greatest(p_draft_limit, 0)
  )
  select jsonb_build_object(
    'with_minutes', coalesce(
      (select jsonb_agg(distinct m.event_id)
         from meetings m
        where m.chapter_id = p_chapter_id
          and m.event_id = any (coalesce(p_ended_event_ids, '{}'))),
      '[]'::jsonb),
    'no_minutes', coalesce(
      (select jsonb_agg(n.event_id)
         from meeting_no_minutes n
        where n.chapter_id = p_chapter_id
          and n.event_id = any (coalesce(p_ended_event_ids, '{}'))),
      '[]'::jsonb),
    'drafts', coalesce(
      (select jsonb_agg(to_jsonb(d)
                        order by d.event_start_time desc, d.created_at desc)
         from drafts d),
      '[]'::jsonb),
    'recorded', coalesce(
      (select jsonb_agg(distinct r.meeting_id)
         from meeting_recordings r
        where r.chapter_id = p_chapter_id
          and r.meeting_id in (select id from drafts)
          and r.status <> 'failed'),
      '[]'::jsonb),
    'with_notes', coalesce(
      (select jsonb_agg(distinct n.meeting_id)
         from meeting_notes n
        where n.chapter_id = p_chapter_id
          and n.meeting_id in (select id from drafts)
          and n.notes <> ''),
      '[]'::jsonb),
    'live_recorders', coalesce(
      (select jsonb_agg(jsonb_build_object(
                'meeting_id', l.meeting_id, 'user_id', l.user_id))
         from meeting_live_recordings l
        where l.chapter_id = p_chapter_id
          and l.meeting_id in (select id from drafts)
          and l.seen_at >= p_live_since),
      '[]'::jsonb),
    'notes', coalesce(
      (select jsonb_agg(to_jsonb(n))
         from meeting_notes n
        where p_notes
          and n.chapter_id = p_chapter_id
          and n.user_id = p_user_id),
      '[]'::jsonb)
  );
$$;

-- The service role only. `public` always exists; the Supabase roles are
-- absent in bare Postgres (PGlite in CI), so each is guarded.
revoke execute on function public.activity_minutes_reads(uuid, uuid, uuid[], integer, timestamptz, boolean) from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke execute on function public.activity_minutes_reads(uuid, uuid, uuid[], integer, timestamptz, boolean) from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke execute on function public.activity_minutes_reads(uuid, uuid, uuid[], integer, timestamptz, boolean) from authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.activity_minutes_reads(uuid, uuid, uuid[], integer, timestamptz, boolean) to service_role;
  end if;
end
$$;
