# 20261202135954_event_attendance_marks.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Events: Take attendance, where the organizer marks each person Here, Late or Excused and a tap on the chosen one clears it ([#6449](https://github.com/frapplive/Frapp/issues/6449), [`spec/behavior/events.md` § Take attendance](../../../../spec/behavior/events.md#take-attendance)).

## Promotion

- **Purpose**: adds the nullable `event_attendance.marked_at` (when a person set the row's current mark) and two service-role functions. `set_event_attendance_mark` sets or clears one mark and, in the same transaction, pays or takes back the event's ATTENDANCE points and approves or reopens the member's excuse. `mark_event_attendance_here` runs it as Here for a list of members, leaving anyone already marked. It also redefines `decide_event_excuse` (same signature and grants) with one change: the attendance row it writes carries `marked_at`.
- **Checks**:

  ```sql
  select column_name from information_schema.columns
   where table_name = 'event_attendance' and column_name = 'marked_at';   -- one row
  select count(*) from public.event_attendance where marked_at is not null; -- 0
  select proname from pg_proc
   where proname in ('set_event_attendance_mark', 'mark_event_attendance_here'); -- two rows
  select has_function_privilege('authenticated',
    'public.set_event_attendance_mark(uuid, uuid, uuid, text, uuid, integer, text, timestamptz, boolean, boolean, boolean)', 'execute'); -- false
  select prosrc like '%marked_at%' from pg_proc where proname = 'decide_event_excuse'; -- true
  ```

- **Promoter notes**: additive, and writes no data: existing rows keep `marked_at` null and are read by when the row was made. Apply before the API that serves `GET /v1/events/:eventId/attendance/roster`, `PUT …/attendance/marks/:userId` and `POST …/attendance/marks/here`. An API on the previous revision never reads the column or calls the two new functions, and calls `decide_event_excuse` exactly as before. The API that ships with it also starts writing `marked_at` on the existing by-hand mark and status change, which needs the column.

## Rollback

Worth reverting only if Take attendance has to come off entirely. First deploy an API without the three routes and without `marked_at` on the by-hand mark and the status change, since it calls the functions and writes the column. Dropping the column loses only when each mark was set; the marks, the points they moved and the excuses they decided all stay ([playbook](../../db-rollback-playbook.md#decision-matrix)).

Before dropping the column, put `decide_event_excuse` back as [`20261113040003_event_excuses.sql`](20261113040003_event_excuses.md) defines it (run that file's `create or replace function public.decide_event_excuse` statement again): the version here writes `marked_at`, and every excuse decision would fail without the column.

```sql
drop function if exists public.mark_event_attendance_here(uuid, uuid[], uuid, uuid, integer, text, timestamptz);
drop function if exists public.set_event_attendance_mark(uuid, uuid, uuid, text, uuid, integer, text, timestamptz, boolean, boolean, boolean);
-- first: re-run decide_event_excuse from 20261113040003_event_excuses.sql
alter table public.event_attendance drop column if exists marked_at;
```
