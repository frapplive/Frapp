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
-- THE RULE, the same as `backworkCourseNumber` (keep the two in step): under
-- a department whose code is K once trimmed and upper-cased
-- (`departmentCodeKey`), while the trimmed number starts with K in any case
-- and something is left after it, K and the separators after it (anything but
-- a letter or digit) are dropped, provided K ends there: after a K that ends
-- in a letter, a digit ends it too ("math2010"); after a K that ends in a
-- digit, only a separator does, so a real number is never cut short ("151"
-- under department 15 stays "151"; "15-151" becomes "151"). "MATH 2010",
-- "math2010", "MATH.2010" and "MATH MATH 2010" under MATH become "2010";
-- "MATHS 101" and a number that is only "MATH" are left alone. Trimming uses
-- JS `trim()`'s characters (as 20261112154000 does). JS's `\p{L}` / `\p{N}`
-- and Postgres's `[[:alpha:]]` / `[[:alnum:]]` can differ on some non-ASCII
-- characters, which a department code or course number isn't expected to hold.
--
-- WHAT CHANGES
--
-- - `backwork_resources.course_number` is rewritten in place for each file the
--   rule changes. Nothing else on the file changes. No trigger fires on the
--   table.
-- - Each `backwork_courses` entry the rule changes folds into the entry for
--   the rewritten number through `backwork_course_write`, with the department
--   merge's arguments (BackworkService.mergeDepartments; fill-only, clamped):
--   an existing "2010" entry keeps its name (the folded entry's fills one it
--   lacks) and gains the folded entry's nicknames and name as nicknames; with
--   no "2010" entry, one is made from the folded entry. The folded entry is
--   then deleted.
--
-- The rule applied to its own output changes nothing, so a second run of this
-- file changes nothing. Readers apply the rule too (every course lookup and
-- course line goes through `backworkCourseNumber`), so a number stored in the
-- typed form after this ran (an upload between this migration and the API
-- deploy) still joins its course and reads once. Tested against seeded rows by
-- scripts/pglite/tiers/backwork-course-number-drop-department.mjs.

create function pg_temp.backwork_course_number(p_code text, p_number text)
returns text
language plpgsql
immutable
as $$
declare
  -- JS trim(): WhiteSpace (incl. every Zs space) and LineTerminator.
  ws constant text := E' \t\n\x0B\f\r\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF';
  k text := upper(btrim(coalesce(p_code, ''), ws));
  n text := btrim(p_number, ws);
  rest text;
  stripped text;
begin
  if n is null or k = '' then
    return n;
  end if;
  loop
    if upper(left(n, char_length(k))) <> k then
      return n;
    end if;
    rest := substr(n, char_length(k) + 1);
    if rest = ''
       or (k ~ '[[:alpha:]]$' and rest ~ '^[[:alpha:]]')
       or (k !~ '[[:alpha:]]$' and rest ~ '^[[:alnum:]]') then
      return n;
    end if;
    stripped := regexp_replace(rest, '^[^[:alnum:]]+', '');
    if stripped = '' then
      return n;
    end if;
    n := stripped;
  end loop;
end
$$;

do $$
declare
  ws constant text := E' \t\n\x0B\f\r\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF';
  c record;
begin
  update public.backwork_resources r
     set course_number = pg_temp.backwork_course_number(d.code, r.course_number)
    from public.backwork_departments d
   where d.id = r.department_id
     and r.course_number is not null
     and pg_temp.backwork_course_number(d.code, r.course_number)
         <> btrim(r.course_number, ws);

  for c in
    select bc.id, bc.chapter_id, bc.department_id, bc.name, bc.nicknames,
           pg_temp.backwork_course_number(d.code, bc.course_number) as number
      from public.backwork_courses bc
      join public.backwork_departments d on d.id = bc.department_id
     where pg_temp.backwork_course_number(d.code, bc.course_number)
           <> btrim(bc.course_number, ws)
     order by bc.chapter_id, bc.department_id, bc.course_key, bc.id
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

drop function pg_temp.backwork_course_number(text, text);
