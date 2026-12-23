-- A chapter's school counts for its interest form only once Frapp can check
-- an address against it (#8875, spec/behavior/ifc-recruitment.md § Chapters
-- with no school).
--
-- A school with no verified email domain made `start_interest_form_code`
-- refuse every address (`school_not_verifiable`), so confirming such a school
-- closed the chapter's form, where a chapter with no school takes any email.
-- Setting a chapter up now confirms its school, and most seeded schools have
-- no domain yet. Both now behave alike until the domain is added.
--
-- A council's own school is left as it was: its form is for one school's
-- students, and it can't be started before the school has a domain.
--
-- Rollback: recreate interest_form_schools from 20261223045600.

create or replace function public.interest_form_schools(p_chapter_id uuid)
returns table (school_id uuid, since timestamptz)
language sql
stable
set search_path = public, pg_temp
as $$
  select sc.school_id, sc.created_at
    from public.school_chapters sc
    join public.schools s on s.id = sc.school_id and s.status = 'verified'
   where sc.chapter_id = p_chapter_id and sc.status = 'active'
     and exists (
       select 1 from public.school_email_domains d
        where d.school_id = sc.school_id and d.status = 'verified'
     )
  union all
  select c.council_school_id, c.created_at
    from public.chapters c
   where c.id = p_chapter_id and c.kind = 'council' and c.council_school_id is not null;
$$;

revoke all on function public.interest_form_schools(uuid) from public, anon, authenticated;
