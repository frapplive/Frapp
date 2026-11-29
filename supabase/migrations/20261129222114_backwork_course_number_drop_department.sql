-- Drop a department code typed into a Backwork course number (#5580).
--
-- A backwork file stores its department (`department_id`, whose
-- `backwork_departments.code` is "MATH") and its number (`course_number`,
-- "2010") separately, and every form asks for them in separate fields. The
-- number field is free text, though, so an uploader could type "MATH 2010"
-- beside the MATH department. That file read "MATH MATH 2010" on every course
-- line, and filed as a different course from the "2010" beside it: it missed
-- that course's name and nicknames and showed as its own entry in the course
-- filter. From this change the API stores the number without the code
-- (`backworkCourseNumber` in packages/validation/src/backwork-courses.ts);
-- this applies the same rule to what was filed before.
--
-- THE RULE, the same as `backworkCourseNumber`: under a department whose code
-- is K once trimmed and upper-cased (`departmentCodeKey`), a number that,
-- trimmed, starts with K in any case, followed by whitespace, a hyphen or a
-- digit, loses K and the whitespace and hyphens after it, as long as
-- something is left. "MATH 2010", "math2010" and "MATH-2010" under MATH
-- become "2010"; "MATHS 101", "MA101" under MATH, and a number that is only
-- "MATH" are left alone. Trimming uses JS `trim()`'s characters (as
-- 20261112154000 does); `[[:space:]]` after the code and JS's `\s` can differ
-- on some Unicode spaces, which a typed course number isn't expected to hold.
--
-- WHAT CHANGES
--
-- - `backwork_resources.course_number` is rewritten in place for each file it
--   matches. Nothing else on the file changes. No trigger fires on the table.
-- - Each `backwork_courses` entry it matches folds into the entry for the
--   bare number through `backwork_course_write`, with the department merge's
--   arguments (BackworkService.mergeDepartments; fill-only, clamped): an
--   existing "2010" entry keeps its name (the folded entry's fills one it
--   lacks) and gains the folded entry's nicknames and name as nicknames; with
--   no "2010" entry, one is made from the folded entry. The folded entry is
--   then deleted.
--
-- Idempotent: once rewritten, no number starts with its code that way, so a
-- second run changes nothing. Tested against seeded rows by
-- scripts/pglite/tiers/backwork-course-number-drop-department.mjs.

do $$
declare
  -- JS trim(): WhiteSpace (incl. every Zs space) and LineTerminator.
  ws constant text := E' \t\n\x0B\f\r                 　﻿';
  c record;
begin
  with keyed as (
    select r.id,
           btrim(r.course_number, ws) as number,
           upper(btrim(d.code, ws)) as key
      from public.backwork_resources r
      join public.backwork_departments d on d.id = r.department_id
     where r.course_number is not null
  ),
  split as (
    select k.id, substr(k.number, char_length(k.key) + 1) as rest
      from keyed k
     where k.key <> ''
       and upper(left(k.number, char_length(k.key))) = k.key
  ),
  fixed as (
    select s.id, regexp_replace(s.rest, '^[[:space:]-]+', '') as number
      from split s
     where s.rest ~ '^[[:space:]0-9-]'
  )
  update public.backwork_resources r
     set course_number = f.number
    from fixed f
   where r.id = f.id
     and f.number <> '';

  for c in
    with keyed as (
      select bc.id, bc.chapter_id, bc.department_id, bc.name, bc.nicknames,
             btrim(bc.course_number, ws) as number,
             upper(btrim(d.code, ws)) as key
        from public.backwork_courses bc
        join public.backwork_departments d on d.id = bc.department_id
    ),
    split as (
      select k.*, substr(k.number, char_length(k.key) + 1) as rest
        from keyed k
       where k.key <> ''
         and upper(left(k.number, char_length(k.key))) = k.key
    )
    select s.id, s.chapter_id, s.department_id, s.name, s.nicknames,
           regexp_replace(s.rest, '^[[:space:]-]+', '') as number
      from split s
     where s.rest ~ '^[[:space:]0-9-]'
       and regexp_replace(s.rest, '^[[:space:]-]+', '') <> ''
     order by s.chapter_id, s.department_id, s.number, s.id
  loop
    perform public.backwork_course_write(
      c.chapter_id,
      c.department_id,
      c.number,
      c.name is not null,
      c.name,
      false,
      c.nicknames || case when c.name is not null then array[c.name] else '{}'::text[] end,
      '{}'::text[],
      true
    );
    delete from public.backwork_courses where id = c.id;
  end loop;
end
$$;
