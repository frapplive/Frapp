# 20261129222114_backwork_course_number_drop_department.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Drops a department code typed into a Backwork course number ("MATH 2010" under MATH becomes "2010"),
so no course line reads "MATH MATH 2010" (#5580).

## Promotion

- **Purpose**: data only, no schema change. `backwork_resources.course_number` loses a leading repeat of
  its department's code, by the rule in the SQL file's header (`backworkCourseNumber` in
  `packages/validation/src/backwork-courses.ts`), and each `backwork_courses` entry with that form folds
  into the entry for the bare number (fill-only, clamped, as a department merge folds one) and is deleted.
- **Checks**: both counts are 0 after `db push`.

  ```sql
  select count(*) from backwork_resources r
    join backwork_departments d on d.id = r.department_id
   where upper(btrim(r.course_number)) ~ ('^' || upper(btrim(d.code)) || '([[:space:]-]+|(?=[0-9]))[^[:space:]-]');
  select count(*) from backwork_courses c
    join backwork_departments d on d.id = c.department_id
   where upper(btrim(c.course_number)) ~ ('^' || upper(btrim(d.code)) || '([[:space:]-]+|(?=[0-9]))[^[:space:]-]');
  ```

  A department code holding a regex character (none expected; codes are course prefixes like "MATH")
  would make this check misread, not the migration.
- **Promoter notes**: no deploy order against the API. The API deployed with it also stores new numbers
  without the code; one uploaded between the migration and that deploy keeps the typed form, still reads
  once on the course line, and a second run of this migration would fix it. Writes data; nothing by hand.

## Rollback

Not worth reverting: the old form is the defect, and the typed spelling isn't kept, so it can't be put
back exactly. A folded course entry's name and nicknames are kept on the entry it folded into. To undo
it in full, restore from backup
([playbook](../../db-rollback-playbook.md#decision-matrix)).

```sql
-- Not reversible: the department code typed into each number was not kept.
select 1;
```
