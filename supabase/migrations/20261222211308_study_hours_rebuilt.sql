-- Study hours, rebuilt (#8758; `spec/behavior/study-hours.md`).
--
-- Two ways to earn an hour: a Calendar event of a type that counts, where the
-- host marks who came and for how long, and a timer a member runs alone. And
-- one private list of who owes hours, set person by person.
--
-- WHAT CHANGES
--
--   event_types.counts_study_hours   Whether being marked at an event of this
--                                    type earns study hours. Every chapter
--                                    there is gets a "Study" type with it on,
--                                    unless it already has one by that name.
--   event_attendance.study_minutes   The study time a host's mark gave.
--   set_event_attendance_mark,       One more argument, `p_study_minutes`,
--   mark_event_attendance_here       with a default, so the API already
--                                    running keeps calling them as it did.
--   study_sessions                   A session no longer needs a zone, and
--                                    can be taken off without deleting it
--                                    (`removed_at`, `removed_by`).
--   study_hour_requirements          New: who owes hours, how many, and
--                                    whether every week or once.
--   set_ and end_study_hour_requirement(s), study_hours_entries,
--   study_hours_totals               New: the writes and reads of the above.
--
-- WHAT STAYS
--
-- Every saved study session and every zone. The zones, the location check and
-- the old timer are out of the apps, but no row is deleted here. A session
-- left running when this lands is closed with the minutes it had, which count
-- as study hours. It earns no points: the old API paid those for a paused
-- session, by its zone's rate, when it settled one, and nothing here does.
--
-- PRIVACY
--
-- Who owes hours is the member's own and that of whoever manages study hours
-- (Paul, 2026-12-22). The table has RLS on, no policy and no client grant, so
-- the API is the only reader, and it asks for the permission.
--
-- Promotion: apply before the API that calls these. Rollback: an API from
-- before this can't settle a timer that has no zone, so close those first,
-- then put it back. The columns and the table can stay, unread.
--
--   update public.study_sessions
--      set status = 'COMPLETED', end_time = now(),
--          total_foreground_minutes =
--            least(180, floor(extract(epoch from now() - start_time) / 60))
--    where status = 'ACTIVE' and geofence_id is null;

-- ---------------------------------------------------------------------------
-- 1. Event types that count

alter table public.event_types
  add column if not exists counts_study_hours boolean not null default false;

comment on column public.event_types.counts_study_hours is
  'Whether a host''s mark at an event of this type earns study hours (#8758).';

update public.event_types
   set counts_study_hours = true
 where lower(btrim(name)) in ('study', 'study hours', 'study hall', 'study session', 'study sessions');

insert into public.event_types (chapter_id, name, position, color_key, counts_study_hours)
select c.id,
       'Study',
       coalesce((select max(t.position) from public.event_types t where t.chapter_id = c.id), 0) + 1,
       coalesce(
         -- The colour the chapter wears least, as a type made in the app gets.
         (select k.key
            from unnest(array['amber', 'coral', 'sky', 'pink', 'sand', 'lime', 'teal', 'green']) with ordinality as k(key, n)
            left join public.event_types t on t.chapter_id = c.id and t.color_key = k.key
           group by k.key, k.n
           order by count(t.id), k.n
           limit 1),
         'amber'),
       true
  from public.chapters c
 where not exists (
   select 1 from public.event_types t
    where t.chapter_id = c.id and t.counts_study_hours
 );

-- ---------------------------------------------------------------------------
-- 2. The hours a host's mark gave

alter table public.event_attendance
  add column if not exists study_minutes integer;

alter table public.event_attendance
  drop constraint if exists event_attendance_study_minutes_range;
alter table public.event_attendance
  add constraint event_attendance_study_minutes_range
  check (study_minutes is null or study_minutes between 1 and 720);

comment on column public.event_attendance.study_minutes is
  'The study time a host''s Here gave (#8758). Null when the event''s type counts none, on a member''s own check-in, and on any other mark.';

create index if not exists idx_event_attendance_study
  on public.event_attendance (user_id, event_id)
  where study_minutes is not null;

-- Dropped and made again rather than replaced: a new argument is a new
-- signature, and two would leave the API's named call ambiguous. Both are as
-- 20261202135954 wrote them but for `p_study_minutes`.
drop function if exists public.set_event_attendance_mark(uuid, uuid, uuid, text, uuid, integer, text, timestamptz, boolean, boolean, boolean);
drop function if exists public.mark_event_attendance_here(uuid, uuid[], uuid, uuid, integer, text, timestamptz);

create or replace function public.set_event_attendance_mark(
  p_event_id uuid,
  p_user_id uuid,
  p_chapter_id uuid,
  p_status text,
  p_marked_by uuid,
  p_point_value integer,
  p_event_name text,
  p_check_in_time timestamptz,
  p_only_unmarked boolean,
  p_absent_when_cleared boolean,
  p_keep_others_absent boolean,
  p_study_minutes integer default null
)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = public, pg_temp
as $$
declare
  v_excuse public.event_excuses;
  v_row public.event_attendance;
  v_changed boolean;
  v_approved boolean := false;
  v_earned integer;
  -- Only someone who was there has hours, whatever was sent.
  v_minutes integer := case when p_status in ('PRESENT', 'LATE') then p_study_minutes end;
begin
  if p_status is not null and p_status not in ('PRESENT', 'LATE', 'EXCUSED') then
    raise exception 'status must be PRESENT, LATE, EXCUSED or null'
      using errcode = '22023';
  end if;

  -- The excuse first (see THE EXCUSE above for the lock order).
  select * into v_excuse
    from public.event_excuses
   where event_id = p_event_id
     and user_id = p_user_id
     and chapter_id = p_chapter_id
     for update;

  if p_status is null then
    -- Clearing removes one of the three marks. An ABSENT row is not one: the
    -- sweep's, or an officer's decision, stays.
    if p_absent_when_cleared
       and (v_excuse.status is null or v_excuse.status = 'DECLINED') then
      -- See CLEARING AFTER THE EVENT above: the row the sweep would have
      -- written, with nothing left of the mark.
      update public.event_attendance
         set status = 'ABSENT',
             check_in_time = null,
             excuse_reason = null,
             marked_by = null,
             marked_at = null,
             checked_in_by = null,
             study_minutes = null
       where event_id = p_event_id
         and user_id = p_user_id
         and status in ('PRESENT', 'LATE', 'EXCUSED')
      returning * into v_row;
    else
      delete from public.event_attendance
       where event_id = p_event_id
         and user_id = p_user_id
         and status in ('PRESENT', 'LATE', 'EXCUSED');
    end if;
    v_changed := found;
  else
    -- A new PRESENT row is written as a roll-call tick writes it
    -- (`roll_call_check_in`): the organizer in checked_in_by, and the time
    -- only while check-in is open (the API passes null after it closes), so
    -- the screens that read those two keep reading it as one. A row that
    -- already exists keeps both.
    insert into public.event_attendance (
      event_id, user_id, status, check_in_time, excuse_reason,
      marked_by, marked_at, checked_in_by, study_minutes
    )
    values (
      p_event_id, p_user_id, p_status,
      case when p_status = 'PRESENT' then p_check_in_time end,
      null,
      p_marked_by, now(),
      case when p_status = 'PRESENT' then p_marked_by end,
      v_minutes
    )
    on conflict (event_id, user_id) do update
      set status = excluded.status,
          excuse_reason = null,
          marked_by = excluded.marked_by,
          marked_at = excluded.marked_at,
          study_minutes = excluded.study_minutes
      -- The same mark with other hours is a change too: 2 hours to 1.
      where (public.event_attendance.status <> excluded.status
             or public.event_attendance.study_minutes is distinct from excluded.study_minutes)
        -- "Mark all here" fills in only: over no row, or over the absence
        -- sweep's ABSENT (marked_by null), never over a mark a person set.
        and (
          not p_only_unmarked
          or (public.event_attendance.status = 'ABSENT'
              and public.event_attendance.marked_by is null)
        )
        -- See AN ABSENT ANOTHER PERSON SET above.
        and not (
          p_keep_others_absent
          and public.event_attendance.status = 'ABSENT'
          and public.event_attendance.marked_by is not null
          and public.event_attendance.marked_by <> p_marked_by
        )
    returning * into v_row;
    v_changed := found;
  end if;

  if not v_changed then
    select * into v_row
      from public.event_attendance
     where event_id = p_event_id and user_id = p_user_id;
    return jsonb_build_object(
      'changed', false,
      'attendance', case when v_row.id is null then null else to_jsonb(v_row) end,
      'excuse_approved', false
    );
  end if;

  -- Keep the excuse in step with the mark.
  if p_status = 'EXCUSED' then
    if v_excuse.status = 'PENDING' then
      update public.event_excuses
         set status = 'APPROVED',
             decided_by = p_marked_by,
             decided_at = now()
       where id = v_excuse.id;
      v_approved := true;
    end if;
    if v_excuse.status in ('PENDING', 'APPROVED') then
      update public.event_attendance
         set excuse_reason = v_excuse.reason
       where id = v_row.id
      returning * into v_row;
    end if;
  elsif v_excuse.status = 'APPROVED' then
    update public.event_excuses
       set status = 'PENDING',
           decided_by = null,
           decided_at = null
     where id = v_excuse.id;
  end if;

  -- The points, from what this member's attendance for the event has earned
  -- so far. Read after the write above, so it runs under the row's lock.
  select coalesce(sum(amount), 0)::integer
    into v_earned
    from public.point_transactions
   where chapter_id = p_chapter_id
     and user_id = p_user_id
     and category = 'ATTENDANCE'
     and metadata ->> 'event_id' = p_event_id::text;

  if p_status in ('PRESENT', 'LATE') then
    if v_earned = 0 and p_point_value <> 0 then
      insert into public.point_transactions (
        chapter_id, user_id, amount, category, description, metadata
      )
      values (
        p_chapter_id,
        p_user_id,
        p_point_value,
        'ATTENDANCE',
        'Attendance for event: ' || coalesce(p_event_name, ''),
        jsonb_build_object('event_id', p_event_id, 'mark', true)
      );
    end if;
  elsif v_earned <> 0 then
    insert into public.point_transactions (
      chapter_id, user_id, amount, category, description, metadata
    )
    values (
      p_chapter_id,
      p_user_id,
      -v_earned,
      'ATTENDANCE',
      'Attendance changed for event: ' || coalesce(p_event_name, ''),
      jsonb_build_object('event_id', p_event_id, 'mark', true, 'undo', true)
    );
  end if;

  return jsonb_build_object(
    'changed', true,
    'attendance', case when v_row.id is null then null else to_jsonb(v_row) end,
    'excuse_approved', v_approved
  );
end;
$$;

create or replace function public.mark_event_attendance_here(
  p_event_id uuid,
  p_user_ids uuid[],
  p_chapter_id uuid,
  p_marked_by uuid,
  p_point_value integer,
  p_event_name text,
  p_check_in_time timestamptz,
  p_study_minutes integer default null
)
returns uuid[]
language plpgsql
volatile
security invoker
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid;
  v_marked uuid[] := '{}';
begin
  for v_user_id in
    select distinct u from unnest(p_user_ids) as u where u is not null order by u
  loop
    if (public.set_event_attendance_mark(
          p_event_id, v_user_id, p_chapter_id, 'PRESENT', p_marked_by,
          p_point_value, p_event_name, p_check_in_time, true, false, false,
          p_study_minutes
        ) ->> 'changed')::boolean then
      v_marked := v_marked || v_user_id;
    end if;
  end loop;
  return v_marked;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Studying alone

alter table public.study_sessions
  alter column geofence_id drop not null;

alter table public.study_sessions
  add column if not exists removed_at timestamptz,
  add column if not exists removed_by uuid references public.users(id) on delete set null;

comment on column public.study_sessions.geofence_id is
  'The study zone an old session ran in. Null on every session since 20261222211308: a member studies anywhere.';
comment on column public.study_sessions.removed_at is
  'When the member, or whoever manages study hours, took this session off. The row stays and counts for nothing.';

-- The old timer needed its app to close a session. No app does any more.
-- A new timer has no zone, so running this again leaves one alone.
update public.study_sessions
   set status = case when paused_at is null then 'EXPIRED' else 'PAUSED_EXPIRED' end,
       end_time = coalesce(end_time, paused_at, last_heartbeat_at)
 where status = 'ACTIVE'
   and geofence_id is not null;

-- ---------------------------------------------------------------------------
-- 4. Who owes hours

create table if not exists public.study_hour_requirements (
  id uuid primary key default gen_random_uuid(),
  chapter_id uuid not null references public.chapters(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  minutes integer not null check (minutes between 1 and 30000),
  kind text not null check (kind in ('weekly', 'once')),
  -- The Sunday of the week it was set in: hours count from there.
  starts_on date not null,
  -- `once`: the last day to get them done.
  due_on date,
  -- The Sunday it stopped holding, or null while it holds. A change ends one
  -- row and starts another, so a past week still reads what was owed then.
  ends_on date,
  set_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint study_hour_requirements_due
    check ((kind = 'once') = (due_on is not null) and (due_on is null or due_on >= starts_on)),
  constraint study_hour_requirements_ends
    check (ends_on is null or ends_on > starts_on)
);

-- One at a time for each member. Also the index the chapter's list reads.
create unique index if not exists idx_study_hour_requirements_current
  on public.study_hour_requirements (chapter_id, user_id)
  where ends_on is null;
create index if not exists idx_study_hour_requirements_member
  on public.study_hour_requirements (chapter_id, user_id, starts_on);

alter table public.study_hour_requirements enable row level security;
revoke all on table public.study_hour_requirements from anon, authenticated;

drop trigger if exists trg_study_hour_requirements_updated_at on public.study_hour_requirements;
create trigger trg_study_hour_requirements_updated_at
  before update on public.study_hour_requirements
  for each row execute function update_updated_at();

comment on table public.study_hour_requirements is
  'Who owes study hours, how many, and whether every week or once (#8758). Private to the member and whoever manages study hours: API only (RLS on, no policy).';

-- A deleted account keeps its users row as a tombstone, so the cascade above
-- never fires for it (as `users_drop_user_release_ring`).
create or replace function public.study_hour_requirements_drop_for_deleted_user()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  delete from public.study_hour_requirements where user_id = new.id;
  return new;
end;
$$;

drop trigger if exists users_drop_study_hour_requirements on public.users;
create trigger users_drop_study_hour_requirements
  after update of deleted_at on public.users
  for each row
  when (new.deleted_at is not null and old.deleted_at is null)
  execute function public.study_hour_requirements_drop_for_deleted_user();

-- Sets the same hours for each listed member, from the week that starts on
-- `p_week`, by someone for whom it is `p_today`. Returns the ids whose hours changed, who are the ones to tell.
--
--   nothing standing                     a new row
--   the same hours already standing      nothing
--   set this same week                   that row, corrected
--   once, and once again before it's due that row, corrected: hours already
--                                        done toward it still count
--   anything else                        the old row ends, a new one starts
create or replace function public.set_study_hour_requirements(
  p_chapter_id uuid,
  p_user_ids uuid[],
  p_minutes integer,
  p_kind text,
  p_due_on date,
  p_week date,
  p_today date,
  p_set_by uuid
)
returns uuid[]
language plpgsql
volatile
security invoker
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid;
  v_now public.study_hour_requirements;
  v_changed uuid[] := '{}';
begin
  -- In id order, so two people saving at once lock the rows in one order.
  for v_user_id in
    select distinct u from unnest(p_user_ids) as u where u is not null order by u
  loop
    select * into v_now
      from public.study_hour_requirements
     where chapter_id = p_chapter_id
       and user_id = v_user_id
       and ends_on is null
       for update;

    if v_now.id is not null
       and v_now.minutes = p_minutes
       and v_now.kind = p_kind
       and v_now.due_on is not distinct from p_due_on then
      continue;
    end if;

    if v_now.id is not null
       and (v_now.starts_on >= p_week
            or (v_now.kind = 'once' and p_kind = 'once' and v_now.due_on >= p_today)) then
      update public.study_hour_requirements
         set minutes = p_minutes,
             kind = p_kind,
             due_on = p_due_on,
             set_by = p_set_by
       where id = v_now.id;
    else
      if v_now.id is not null then
        update public.study_hour_requirements
           set ends_on = p_week
         where id = v_now.id;
      end if;
      -- Two people adding the same member at the same moment: the later wins.
      insert into public.study_hour_requirements (
        chapter_id, user_id, minutes, kind, starts_on, due_on, set_by
      )
      values (p_chapter_id, v_user_id, p_minutes, p_kind, p_week, p_due_on, p_set_by)
      on conflict (chapter_id, user_id) where ends_on is null do update
        set minutes = excluded.minutes,
            kind = excluded.kind,
            due_on = excluded.due_on,
            set_by = excluded.set_by;
    end if;
    v_changed := v_changed || v_user_id;
  end loop;
  return v_changed;
end;
$$;

-- Takes a member off the list from the week that starts on `p_week`. What they
-- owed in earlier weeks stays; one set this week never held, so it goes.
create or replace function public.end_study_hour_requirement(
  p_chapter_id uuid,
  p_user_id uuid,
  p_week date
)
returns boolean
language plpgsql
volatile
security invoker
set search_path = public, pg_temp
as $$
declare
  v_found boolean;
begin
  delete from public.study_hour_requirements
   where chapter_id = p_chapter_id
     and user_id = p_user_id
     and ends_on is null
     and starts_on >= p_week;
  v_found := found;
  update public.study_hour_requirements
     set ends_on = p_week
   where chapter_id = p_chapter_id
     and user_id = p_user_id
     and ends_on is null;
  return v_found or found;
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. What counts, once
--
-- Every reader of study hours (a member's own page, the standing, the chair's
-- week and semester, Ask) goes through this, so no two can disagree on what an
-- hour is. A session counts in the week it started in. A timer still running
-- counts nothing until it is stopped, or until it reaches `p_timer_cap`
-- minutes, which is when it stops itself: nothing sweeps, so the end is worked
-- out here.
--
-- An event set by day has no hour to count from: its `start_time` is midnight
-- where whoever saved it was. It counts from the start of its day where the
-- reader is (`p_time_zone`), so a Sunday reads as that Sunday everywhere.
create or replace function public.study_hours_counted(
  p_chapter_id uuid,
  p_from timestamptz,
  p_to timestamptz,
  p_user_ids uuid[],
  p_timer_cap integer,
  p_time_zone text
)
returns table (
  kind text,
  id uuid,
  user_id uuid,
  event_id uuid,
  name text,
  location text,
  starts_at timestamptz,
  ends_at timestamptz,
  minutes integer,
  marked_by uuid,
  removable boolean
)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select 'hosted', a.id, a.user_id, e.id, e.name, e.location,
         began.at, case when e.timing = 'timed' then e.end_time end,
         a.study_minutes, a.marked_by, false
    from public.event_attendance a
    join public.events e on e.id = a.event_id
   cross join lateral (
      select case when e.timing = 'timed' then e.start_time
                  else e.start_date::timestamp at time zone p_time_zone end as at
   ) began
   where e.chapter_id = p_chapter_id
     and a.study_minutes is not null
     and a.status in ('PRESENT', 'LATE')
     and (p_from is null or began.at >= p_from)
     and (p_to is null or began.at < p_to)
     and (p_user_ids is null or a.user_id = any (p_user_ids))
  union all
  select 'alone', t.id, t.user_id, null, null, null,
         t.start_time, t.ended_at, t.counted, null,
         -- Points the old timer paid would stay behind.
         t.points_awarded is not true
    from (
      select s.id, s.user_id, s.start_time, s.points_awarded,
             case when s.status = 'ACTIVE'
                  then s.start_time + make_interval(mins => p_timer_cap)
                  else coalesce(s.end_time, s.last_heartbeat_at) end as ended_at,
             case when s.status = 'ACTIVE' then p_timer_cap
                  else s.total_foreground_minutes end as counted,
             s.status
        from public.study_sessions s
       where s.chapter_id = p_chapter_id
         and s.removed_at is null
         and (p_from is null or s.start_time >= p_from)
         and (p_to is null or s.start_time < p_to)
         and (p_user_ids is null or s.user_id = any (p_user_ids))
    ) t
   where t.counted > 0
     and (t.status <> 'ACTIVE' or t.ended_at <= now());
$$;

-- The sessions themselves, newest first, as one value: a list of rows would be
-- cut at PostgREST's row cap without saying so.
create or replace function public.study_hours_entries(
  p_chapter_id uuid,
  p_from timestamptz,
  p_to timestamptz,
  p_user_ids uuid[],
  p_timer_cap integer,
  p_time_zone text
)
returns jsonb
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select coalesce(jsonb_agg(to_jsonb(c) order by c.starts_at desc, c.id), '[]'::jsonb)
    from public.study_hours_counted(
           p_chapter_id, p_from, p_to, p_user_ids, p_timer_cap, p_time_zone) c;
$$;

-- Each member's sessions and minutes, and how many sessions were hosted.
create or replace function public.study_hours_totals(
  p_chapter_id uuid,
  p_from timestamptz,
  p_to timestamptz,
  p_timer_cap integer,
  p_time_zone text
)
returns jsonb
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  with counted as materialized (
    select * from public.study_hours_counted(
      p_chapter_id, p_from, p_to, null, p_timer_cap, p_time_zone)
  )
  select jsonb_build_object(
    'hosted_sessions', (select count(distinct event_id) from counted),
    'members', coalesce(
      (select jsonb_agg(jsonb_build_object(
                'user_id', m.user_id, 'sessions', m.sessions, 'minutes', m.minutes))
         from (select user_id, count(*) as sessions, sum(minutes) as minutes
                 from counted group by user_id) m),
      '[]'::jsonb)
  );
$$;

-- ---------------------------------------------------------------------------
-- 6. The API is the only caller of any of these

do $$
declare
  v_fn text;
begin
  foreach v_fn in array array[
    'public.set_event_attendance_mark(uuid, uuid, uuid, text, uuid, integer, text, timestamptz, boolean, boolean, boolean, integer)',
    'public.mark_event_attendance_here(uuid, uuid[], uuid, uuid, integer, text, timestamptz, integer)',
    'public.set_study_hour_requirements(uuid, uuid[], integer, text, date, date, date, uuid)',
    'public.end_study_hour_requirement(uuid, uuid, date)',
    'public.study_hours_counted(uuid, timestamptz, timestamptz, uuid[], integer, text)',
    'public.study_hours_entries(uuid, timestamptz, timestamptz, uuid[], integer, text)',
    'public.study_hours_totals(uuid, timestamptz, timestamptz, integer, text)',
    'public.study_hour_requirements_drop_for_deleted_user()'
  ]
  loop
    execute format('revoke execute on function %s from public', v_fn);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('revoke execute on function %s from anon', v_fn);
    end if;
    if exists (select 1 from pg_roles where rolname = 'authenticated') then
      execute format('revoke execute on function %s from authenticated', v_fn);
    end if;
    if exists (select 1 from pg_roles where rolname = 'service_role') then
      execute format('grant execute on function %s to service_role', v_fn);
    end if;
  end loop;
end $$;
