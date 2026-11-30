# 20261129222114_backwork_course_number_drop_department.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Drops a department code typed into a Backwork course number ("MATH 2010" under MATH becomes "2010"),
so no course line reads "MATH MATH 2010" (#5580).

## Promotion

- **Purpose**: data only, no schema change. `backwork_resources.course_number` loses its department's
  code typed in again, by the rule in the SQL file's header (`backworkCourseNumber` in
  `packages/validation/src/backwork-courses.ts`), and each `backwork_courses` entry stored under the
  typed form folds into the entry for the bare number (fill-only, clamped, as a department merge folds
  one) and is deleted.
- **Checks**: both counts are 0 after `db push`. They count numbers that still start with their
  department's code followed by a separator and something more, the commonest typed form; the code is
  compared with `left()`, never as a pattern, so any code is safe to check.

  ```sql
  select count(*) from backwork_resources r
    join backwork_departments d on d.id = r.department_id
   where btrim(d.code) <> ''
     and upper(left(btrim(r.course_number), char_length(btrim(d.code)))) = upper(btrim(d.code))
     and substr(btrim(r.course_number), char_length(btrim(d.code)) + 1) ~ '^[^[:alnum:]]+[[:alnum:]]';
  select count(*) from backwork_courses c
    join backwork_departments d on d.id = c.department_id
   where btrim(d.code) <> ''
     and upper(left(btrim(c.course_number), char_length(btrim(d.code)))) = upper(btrim(d.code))
     and substr(btrim(c.course_number), char_length(btrim(d.code)) + 1) ~ '^[^[:alnum:]]+[[:alnum:]]';
  ```

- **Promoter notes**: no deploy order against the API. A file uploaded between this migration and the
  API deploy that ships beside it keeps the typed form in the database, and needs nothing done: every
  reader (the course line, the web library and course dialog, Frapp Intelligence's sources, the AI fill,
  Find) applies the same rule, so it reads once and joins its course. Writes data; nothing by hand.

## Rollback

Not worth reverting: the old form is the defect, and the typed spelling isn't kept, so it can't be put
back exactly. A folded course entry's name and nicknames are kept on the entry it folded into. To undo
it in full, restore from backup
([playbook](../../db-rollback-playbook.md#decision-matrix)).

```sql
-- Not reversible: the department code typed into each number was not kept.
select 1;
```
