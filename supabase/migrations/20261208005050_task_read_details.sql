-- `task_read_details`: everything a task read attaches to its rows, in one
-- call (#5746).
--
-- Every task read (`GET /v1/tasks`, one task, a write's answer) built its
-- views from up to 13 more PostgREST requests: subtasks, photos, series,
-- groups, the groups' copies, the open tasks they were claimed from, the
-- latest request for more time, and two reads of up to three each for the
-- live names of the tiers, roles and groups they come from or went to. The
-- subtask, photo, series, group and claimed-from reads ran in batches of 100
-- ids, so a board of 300 tasks multiplied them. Staging's PostgREST has about ten
-- connections, so one board load queued behind itself.
--
-- Keys, each read in the chapter alone, for the tasks in `p_task_ids`:
--
--   subtasks       task_subtasks rows, by task, position, then created_at
--   photos         task_photos rows, by task, kind (reference first),
--                  position, then created_at
--   series         task_series rows the tasks repeat in
--   groups         task_groups rows the tasks are copies of
--   copy_states    every copy of those groups (`id, group_id, assignee_id,
--                  status, points_awarded, due_date, due_at`), by id
--   claimed_from   `{ id, claimed_task_id }` of each open task a task was
--                  claimed from
--   extensions     the newest request for more time on each task
--   names          `{ id, name }` of each tier, role and chapter group a task
--                  follows (`followed_by`) or a group went to (`target_id`).
--                  One since deleted is absent.

create or replace function public.task_read_details(
  p_chapter_id uuid,
  p_task_ids   uuid[]
)
returns jsonb
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  with read as (
    select t.id, t.series_id, t.group_id, t.followed_by
      from tasks t
     where t.chapter_id = p_chapter_id
       and t.id = any(p_task_ids)
  ),
  group_ids as (
    select distinct group_id from read where group_id is not null
  ),
  groups as (
    select g.*
      from task_groups g
     where g.chapter_id = p_chapter_id
       and g.id in (select group_id from group_ids)
  ),
  -- The ids whose live name a read shows: what a task follows
  -- (`role:<id>`, `tier:<id>`, `group:<id>`) and where a group went.
  named_ids as (
    select split_part(r.followed_by, ':', 2) as named_id
      from read r
     where r.followed_by ~ '^(role|tier|group):'
    union
    select g.target_id::text
      from groups g
     where g.audience in ('role', 'group', 'tier')
       and g.target_id is not null
  ),
  names as (
    select ro.id, ro.name
      from roles ro
     where ro.chapter_id = p_chapter_id
       and ro.id::text in (select named_id from named_ids)
    union all
    select cg.id, cg.name
      from chapter_groups cg
     where cg.chapter_id = p_chapter_id
       and cg.id::text in (select named_id from named_ids)
    union all
    select rt.id, rt.name
      from role_tiers rt
     where rt.chapter_id = p_chapter_id
       and rt.id::text in (select named_id from named_ids)
  )
  select jsonb_build_object(
    'subtasks', coalesce(
      (select jsonb_agg(to_jsonb(s) order by s.task_id, s.position, s.created_at)
         from task_subtasks s
        where s.chapter_id = p_chapter_id
          and s.task_id in (select id from read)),
      '[]'::jsonb),
    'photos', coalesce(
      (select jsonb_agg(to_jsonb(p)
                        order by p.task_id, p.kind desc, p.position, p.created_at)
         from task_photos p
        where p.chapter_id = p_chapter_id
          and p.task_id in (select id from read)),
      '[]'::jsonb),
    'series', coalesce(
      (select jsonb_agg(to_jsonb(s) order by s.id)
         from task_series s
        where s.chapter_id = p_chapter_id
          and s.id in (select series_id from read where series_id is not null)),
      '[]'::jsonb),
    'groups', coalesce(
      (select jsonb_agg(to_jsonb(g) order by g.id) from groups g),
      '[]'::jsonb),
    'copy_states', coalesce(
      (select jsonb_agg(jsonb_build_object(
                'id', c.id,
                'group_id', c.group_id,
                'assignee_id', c.assignee_id,
                'status', c.status,
                'points_awarded', c.points_awarded,
                'due_date', c.due_date,
                'due_at', c.due_at)
              order by c.id)
         from tasks c
        where c.chapter_id = p_chapter_id
          and c.group_id in (select group_id from group_ids)),
      '[]'::jsonb),
    'claimed_from', coalesce(
      (select jsonb_agg(jsonb_build_object(
                'id', o.id, 'claimed_task_id', o.claimed_task_id)
              order by o.id)
         from open_tasks o
        where o.chapter_id = p_chapter_id
          and o.claimed_task_id in (select id from read)),
      '[]'::jsonb),
    'extensions', coalesce(
      (select jsonb_agg(to_jsonb(e) order by e.task_id)
         from (
           select distinct on (x.task_id) x.*
             from task_extension_requests x
            where x.chapter_id = p_chapter_id
              and x.task_id in (select id from read)
            order by x.task_id, x.created_at desc, x.id desc
         ) e),
      '[]'::jsonb),
    'names', coalesce(
      (select jsonb_agg(jsonb_build_object('id', n.id, 'name', n.name)
                        order by n.id)
         from names n),
      '[]'::jsonb)
  );
$$;

-- The service role only. `public` always exists; the Supabase roles are
-- absent in bare Postgres (PGlite in CI), so each is guarded.
revoke execute on function public.task_read_details(uuid, uuid[]) from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke execute on function public.task_read_details(uuid, uuid[]) from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke execute on function public.task_read_details(uuid, uuid[]) from authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.task_read_details(uuid, uuid[]) to service_role;
  end if;
end
$$;
