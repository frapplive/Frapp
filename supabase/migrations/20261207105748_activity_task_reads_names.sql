-- `activity_task_reads` also returns the names of the people on its rows
-- (#6061 step 2).
--
-- Activity named every task's assignee and creator with a second request
-- (`users` by id) once this function had answered, a serial round trip on
-- every load. One change from 20261129185300_activity_task_reads_items_total.sql,
-- nothing else:
--
--   names  a new key: `{ id, display_name }` for every assignee and creator
--          of `own`, `waiting`, `made` and `singles`, by id. An id with no
--          user row is absent, as the by-id read left it.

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
  ),
  -- Everyone Activity names on a row it draws from these lists.
  named_ids as (
    select r.assignee_id as named_id from own r
    union select r.created_by from own r
    union select r.assignee_id from waiting r
    union select r.created_by from waiting r
    union select r.assignee_id from made r
    union select r.created_by from made r
    union select r.assignee_id from singles r
    union select r.created_by from singles r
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
      '[]'::jsonb),
    'names', coalesce(
      (select jsonb_agg(jsonb_build_object('id', u.id, 'display_name', u.display_name)
                        order by u.id)
         from users u
        where u.id in (select named_id from named_ids)),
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
