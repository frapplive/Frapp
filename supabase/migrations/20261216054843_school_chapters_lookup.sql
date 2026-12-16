-- The no-chapter page's school lookups (#7767).
--
-- 1. `school_ids_for_email`: the schools whose verified domain covers an
--    address, for `GET /v1/schools/mine/chapters` when the caller has no
--    school membership. Built on `school_email_domain` and
--    `school_accepts_email_domain` (20261124182353), the rule the school-email
--    code already uses, so the API holds no second copy of it. Suspended
--    schools are not left out here: the API drops them with the schools it
--    finds through a membership, in one place.
-- 2. An index on `chapter_directory (university)`: the same route reads the
--    directory rows of a school's `directory_university`, which nothing
--    indexed.
--
-- Locks: one function created; the index build takes a SHARE lock on
-- `chapter_directory`, which only migrations write, so it blocks nobody
-- (13,327 rows).

set local lock_timeout = '5s';

-- 1. school_ids_for_email ------------------------------------------------------

create or replace function public.school_ids_for_email(p_email text)
returns setof uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select distinct d.school_id
    from public.school_email_domains d
   where d.status = 'verified'
     and public.school_accepts_email_domain(
           d.school_id,
           public.school_email_domain(p_email)
         );
$$;

revoke all on function public.school_ids_for_email(text)
  from public, anon, authenticated;
grant execute on function public.school_ids_for_email(text)
  to service_role;

-- 2. chapter_directory (university) --------------------------------------------

create index if not exists idx_chapter_directory_university
  on public.chapter_directory (university);
