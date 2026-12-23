-- Everyone in a beta chapter is on beta, alumni included (#8813).
--
-- `release_ring_of` gave stable to whoever holds the chapter's Alumni role
-- (Paul, 2026-12-07). He dropped that exception on 2026-12-22, so belonging to
-- a beta chapter is now enough. The rest of the function is as
-- `20261222134832_release_rings.sql` left it: same signature, same grants, same
-- one row. No table or row changes.
--
-- Promotion: either side of the API, which reads the same two columns. An
-- alumnus of a beta chapter moves to beta the next time they open the app.
-- Check: select pg_get_functiondef('public.release_ring_of(uuid)'::regprocedure)
-- like '%ALUMNI%';  -- false
-- Rollback: a forward migration with that file's body of release_ring_of.

create or replace function public.release_ring_of(p_user_id uuid)
returns table (own_ring text, default_ring text)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select
    (select r.ring
       from public.user_release_rings r
      where r.user_id = p_user_id),
    case when exists (
      select 1
        from public.members m
        join public.users u
          on u.id = m.user_id
         and u.deleted_at is null
        join public.chapter_release_rings c
          on c.chapter_id = m.chapter_id
         and c.ring = 'beta'
       where m.user_id = p_user_id
    ) then 'beta' else 'stable' end;
$$;
