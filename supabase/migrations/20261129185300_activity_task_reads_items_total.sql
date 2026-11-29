-- `activity_task_reads` also counts what the caller assigned that isn't
-- finished, past the cap (#6253, part of #5520).
--
-- Activity serves `made_by_you.task_items` capped at `p_limit` (25), so a
-- member who had assigned 30 unfinished tasks saw Running and "Tasks you
-- assigned" read 25. Two changes from 20261128043840_activity_task_reads.sql,
-- nothing else:
--
--   items_total  a new key: the one-person tasks and groups below, counted
--                before the cap, as `waiting_total` is (manage only).
--   singles      leaves out the tasks the caller gave themselves. Those are
--                theirs to do (To do), and every client dropped them from
--                what they assigned after the read, so they used up slots
--                the list's other tasks needed, and the count would have
--                claimed tasks the list could never show.
--
-- `singles` and `made_groups` are now cut from uncapped `_all` sets, the way
-- `waiting` is from `waiting_all`, so each list and its count share one rule
-- and one scan.

create or replace function public.activity_task_reads(
  p_chapter_id uuid,
  p_user_id    uuid,
  p_can_manage boolean,
  p_week_start timestamptz,
  p_limit      integer
)
returns jsonb
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  with own as (
    select t.*
      from tasks t
     where t.chapter_id = p_chapter_id
       and t.assignee_id = p_user_id
       -- Not yet confirmed, or marked done since the week began: marking it
       -- done was the member's part, confirmed or not.
       and (t.confirmed_at is null or t.completed_at >= p_week_start)
  ),
  waiting_all as (
    select t.*
      from tasks t
     where p_can_manage
       and t.chapter_id = p_chapter_id
       and t.status = 'COMPLETED'
       and t.confirmed_at is null
       -- Confirming your own completion is refused (the no-self-award rule).
       -- `<>` leaves out an unassigned row too, as PostgREST's `neq` did.
       and t.assignee_id <> p_user_id
  ),
  waiting as (
    select w.*
      from waiting_all w
     order by w.completed_at asc nulls last, w.created_at asc, w.id asc
     limit p_limit
  ),
  made as (
    select t.*
      from tasks t
     where p_can_manage
       and t.chapter_id = p_chapter_id
       and t.created_by = p_user_id
     order by t.created_at desc, t.id desc
     limit p_limit
  ),
  singles_all as (
    select t.*
      from tasks t
     where p_can_manage
       and t.chapter_id = p_chapter_id
       and t.created_by = p_user_id
       and t.group_id is null
       and t.confirmed_at is null
       -- A task the caller gave themselves is theirs to do (To do), and
       -- clients leave it out of what they assigned; here it took one of
       -- the `p_limit` slots from a task someone else holds (#6253).
       and t.assignee_id is distinct from p_user_id
  ),
  singles as (
    select s.*
      from singles_all s
     order by s.created_at desc, s.id desc
     limit p_limit
  ),
  made_groups_all as (
    select g.*
      from task_groups g
     where p_can_manage
       and g.chapter_id = p_chapter_id
       and g.created_by = p_user_id
       -- Unfinished: one copy not yet confirmed is all it takes.
       and exists (
         select 1
           from tasks c
          where c.chapter_id = p_chapter_id
            and c.group_id = g.id
            and c.points_awarded = false
       )
  ),
  made_groups as (
    select g.*
      from made_groups_all g
     order by g.created_at desc, g.id desc
     limit p_limit
  ),
  row_group_ids as (
    select group_id from own where group_id is not null
    union
    select group_id from waiting where group_id is not null
    union
    select group_id from made where group_id is not null
  ),
  row_groups as (
    select g.*
      from task_groups g
     where g.chapter_id = p_chapter_id
       and g.id in (select group_id from row_group_ids)
  ),
  copy_states as (
    select c.id, c.group_id, c.assignee_id, c.status, c.points_awarded,
           c.due_date, c.due_at
      from tasks c
     where c.chapter_id = p_chapter_id
       and c.group_id in (
         select group_id from row_group_ids
         union
         select id from made_groups
       )
  ),
  shared as (
    select distinct on (c.group_id) c.*
      from tasks c
     where c.chapter_id = p_chapter_id
       and c.group_id in (select id from made_groups)
       and c.points_awarded = false
     order by c.group_id, c.id
  )
  select jsonb_build_object(
    'own', coalesce(
      (select jsonb_agg(to_jsonb(r) order by r.created_at desc, r.id desc) from own r),
      '[]'::jsonb),
    'waiting', coalesce(
      (select jsonb_agg(to_jsonb(r)
                        order by r.completed_at asc nulls last, r.created_at asc, r.id asc)
         from waiting r),
      '[]'::jsonb),
    'waiting_total', (select count(*) from waiting_all),
    'items_total', (select count(*) from singles_all)
                 + (select count(*) from made_groups_all),
    'made', coalesce(
      (select jsonb_agg(to_jsonb(r) order by r.created_at desc, r.id desc) from made r),
      '[]'::jsonb),
    'singles', coalesce(
      (select jsonb_agg(to_jsonb(r) order by r.created_at desc, r.id desc) from singles r),
      '[]'::jsonb),
    'made_groups', coalesce(
      (select jsonb_agg(to_jsonb(r) order by r.created_at desc, r.id desc) from made_groups r),
      '[]'::jsonb),
    'row_groups', coalesce(
      (select jsonb_agg(to_jsonb(r) order by r.id) from row_groups r),
      '[]'::jsonb),
    'copy_states', coalesce(
      (select jsonb_agg(to_jsonb(r) order by r.id) from copy_states r),
      '[]'::jsonb),
    'shared', coalesce(
      (select jsonb_agg(to_jsonb(r) order by r.group_id) from shared r),
      '[]'::jsonb)
  );
$$;

-- The service role only. `public` always exists; the Supabase roles are
-- absent in bare Postgres (PGlite in CI), so each is guarded.
revoke execute on function public.activity_task_reads(uuid, uuid, boolean, timestamptz, integer) from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke execute on function public.activity_task_reads(uuid, uuid, boolean, timestamptz, integer) from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke execute on function public.activity_task_reads(uuid, uuid, boolean, timestamptz, integer) from authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.activity_task_reads(uuid, uuid, boolean, timestamptz, integer) to service_role;
  end if;
end
$$;
