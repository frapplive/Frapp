-- What a role's holders are included in (#8816; `spec/behavior/rbac.md`
-- § Included in).
--
-- Until now four limits hung on one hard-coded role: whoever held Alumni
-- wasn't held to events, got no tasks, logged no study hours and wasn't on the
-- points board. They become four switches on every role, so a chapter sees and
-- changes them. A switch says what "everyone" means: an event or task for
-- everyone leaves out whoever holds a role with that switch off, and whoever
-- has no base role yet (New Member, Actives or Alumni).
--
-- WHAT CHANGES
--
-- 1. `roles.included_in_events`, `_tasks`, `_study_hours` and `_points`, on for
--    every role except Alumni, where all four are off: what each role's
--    holders had yesterday. A role members give themselves keeps all four on
--    (`roles_self_assignable_included`), so nobody picks their way out of a
--    task or a required event.
--
-- 2. `self_assign_role` refuses a join by whoever is left out of events, where
--    it refused one by an Alumni holder. Its outcome is `left_out`; the API
--    before this one answers that as "this role changed, reload".
--
-- 3. `events.no_base_role` and `events.base_role_ids`: what an event asks of a
--    member who holds none of the chapter's base roles, and which roles those
--    were. Null on every event already made, which asks nothing new of anyone.
--
-- 4. `events.unheld_role_ids`: roles whose holders see an event for everyone
--    but aren't held to it: not required, can't check in, never marked absent.
--    It is how an event made before the switches keeps treating Alumni as it
--    did, whatever their switch says later. Every event already made gets its
--    chapter's Alumni role; a new event lists none, since the API leaves a
--    switched-off role out of the event itself (`excluded_role_ids`). A write
--    that leaves it null, which only the API before this one makes, is filled
--    in by `events_fill_unheld_roles` with the roles whose Events switch is
--    off, so an event made during the deploy, or after a rollback, is kept as
--    an older one is.
--
-- 5. `open_tasks.also_role_ids` and `also_no_base_role`: roles, and people with
--    no base role, a task up for grabs for the chapter also takes, though a
--    switch leaves them out. `open_tasks.skips_role_ids`: roles whose holders
--    can't claim it, whatever names them. Every posting already made keeps who
--    could claim it, a claimed one included, since it goes back up when its
--    holder gives it back: one for the chapter still takes people with no base
--    role, and one for a role or listed people still skips Alumni.
--
-- 6. `api_work_due` counts an event that requires members with no base role as
--    one that requires someone, as `eventRequiresAnyone` does, so its reminder
--    still wakes a sleeping API. Otherwise unchanged from 20261130134748;
--    `create or replace` keeps its grants.
--
-- No event, task, study hour or point changes hands: 4 and 5 write only the
-- new columns. Study hours and points read the switches live, so a member with
-- no base role logs no more hours, and is on the points board only while they
-- have points, until an officer gives them one. What they have is kept. Setting 4 on every event re-reads each chapter's open calendars
-- once and asks Google Calendar to sync once.
--
-- The counts of what is about to change are printed first, for the deploy log.
--
-- Promotion: apply before the API that reads the columns; the API before it
-- keeps working. Afterwards, no chapter's Alumni role has a switch on and no
-- event has a null list:
--   select count(*) from roles where system_key = 'ALUMNI' and
--     (included_in_events or included_in_tasks or included_in_study_hours or included_in_points);
--   select count(*) from events where unheld_role_ids is null;
-- Rollback: the API before this one keeps Alumni out of an event made since
-- through `excluded_role_ids`, but never reads `no_base_role`, so an event that
-- leaves out members with no base role would open to them, and mark them absent
-- if it is required. So before that API serves, name them on each such event:
--   update events e
--      set excluded_user_ids = e.excluded_user_ids || array(
--        select m.user_id from members m
--         where m.chapter_id = e.chapter_id
--           and not m.role_ids && (e.base_role_ids
--             || coalesce(e.required_role_ids, '{}')
--             || coalesce(e.optional_role_ids, '{}'))
--           and m.user_id <> all (e.required_user_ids || e.optional_user_ids
--             || e.excluded_user_ids))
--    where e.no_base_role = 'not_invited' and e.others_invited is not false;
-- Then a forward migration restores `self_assign_role` from
-- 20261119183931_leave_only_pickable_roles.sql and `api_work_due` from
-- 20261130134748_event_attendance_people.sql, and drops
-- `events_fill_unheld_roles` and its trigger, the
-- `roles_self_assignable_included` check and the columns.

do $$
declare
  v_alumni bigint;
  v_events bigint;
  v_chapter_postings bigint;
  v_named_postings bigint;
begin
  select count(*) into v_alumni from public.roles where system_key = 'ALUMNI';
  select count(*) into v_events
    from public.events e
   where exists (
     select 1 from public.roles r
      where r.chapter_id = e.chapter_id and r.system_key = 'ALUMNI');
  select count(*) filter (where scope = 'chapter'),
         count(*) filter (where scope in ('role', 'people'))
    into v_chapter_postings, v_named_postings
    from public.open_tasks;
  raise notice 'alumni roles to switch off: %', v_alumni;
  raise notice 'events that keep treating alumni as they did: %', v_events;
  raise notice 'postings for the chapter that keep people with no base role: %', v_chapter_postings;
  raise notice 'postings for a role or people that keep skipping alumni: %', v_named_postings;
end $$;

-- 1. The switches ------------------------------------------------------------

alter table public.roles
  add column if not exists included_in_events boolean not null default true,
  add column if not exists included_in_tasks boolean not null default true,
  add column if not exists included_in_study_hours boolean not null default true,
  add column if not exists included_in_points boolean not null default true;

comment on column public.roles.included_in_events is
  'Whether a new event for everyone includes this role''s holders (#8816). Off leaves them out unless the event names a role of theirs or them.';
comment on column public.roles.included_in_tasks is
  'Whether a new task for everyone, or up for grabs for anyone, includes this role''s holders (#8816).';
comment on column public.roles.included_in_study_hours is
  'Whether this role''s holders log study hours and are held to a goal (#8816).';
comment on column public.roles.included_in_points is
  'Whether this role''s holders are on the points board before they have points (#8816). What they earn counts either way.';

update public.roles
   set included_in_events = false,
       included_in_tasks = false,
       included_in_study_hours = false,
       included_in_points = false
 where system_key = 'ALUMNI';

alter table public.roles
  drop constraint if exists roles_self_assignable_included;
alter table public.roles
  add constraint roles_self_assignable_included check (
    not self_assignable
    or (included_in_events
        and included_in_tasks
        and included_in_study_hours
        and included_in_points)
  ) not valid;
alter table public.roles
  validate constraint roles_self_assignable_included;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'console_reader') then
    grant select (included_in_events, included_in_tasks, included_in_study_hours, included_in_points)
      on public.roles to console_reader;
  end if;
end $$;

-- 2. Picking a role yourself ---------------------------------------------------

create or replace function public.self_assign_role(p_chapter_id uuid, p_member_id uuid, p_role_id uuid, p_join boolean)
returns table(outcome text, role_ids text[])
language plpgsql
set search_path = public, pg_temp
as $$
#variable_conflict use_column
declare
  v_role public.roles%rowtype;
  v_current text[];
  v_next text[];
begin
  select * into v_role
    from public.roles r
   where r.id = p_role_id
     and r.chapter_id = p_chapter_id
     for share;
  if not found
     or v_role.system_key is not null
     or v_role.tier_id is not null
     or not v_role.self_assignable then
    return query select 'not_assignable'::text, null::text[];
    return;
  end if;

  select m.role_ids into v_current
    from public.members m
   where m.id = p_member_id
     and m.chapter_id = p_chapter_id
     for update;
  if not found then
    return query select 'no_member'::text, null::text[];
    return;
  end if;

  if p_join and exists (
    select 1
      from unnest(coalesce(v_current, array[]::text[])) as x
      join public.roles a
        on a.id::text = lower(x)
       and a.chapter_id = p_chapter_id
       and not a.included_in_events
  ) then
    return query select 'left_out'::text, null::text[];
    return;
  end if;

  v_current := coalesce(v_current, array[]::text[]);
  if p_join then
    -- Already held (in any letter case): nothing to write.
    if exists (
      select 1 from unnest(v_current) as x where lower(x) = p_role_id::text
    ) then
      v_next := v_current;
    else
      v_next := v_current || p_role_id::text;
    end if;
  else
    v_next := array(
      select x
        from unnest(v_current) with ordinality as t(x, n)
       where lower(x) <> p_role_id::text
       order by n
    );
  end if;

  if v_next is distinct from v_current then
    update public.members m
       set role_ids = v_next
     where m.id = p_member_id;
  end if;

  return query select 'ok'::text, v_next;
end;
$$;

comment on function public.self_assign_role(uuid, uuid, uuid, boolean) is
  'Adds (p_join, not to a holder of a role left out of events) or removes a role marked self-assignable on a member, under locks ordered role then member as delete_role takes them (#4958; leaving needs the mark since #5650; #8816). See 20261114171856_self_assignable_roles.sql.';

-- 3 and 4. Who an event for everyone leaves out ------------------------------

alter table public.events
  add column if not exists no_base_role text,
  add column if not exists base_role_ids text[],
  add column if not exists unheld_role_ids text[];

alter table public.events
  drop constraint if exists events_no_base_role_answer;
alter table public.events
  add constraint events_no_base_role_answer check (
    no_base_role is null
    or no_base_role in ('required', 'optional', 'not_invited')
  ) not valid;
alter table public.events
  validate constraint events_no_base_role_answer;

comment on column public.events.no_base_role is
  'What the event asks of a member holding none of base_role_ids (#8816): required, optional or not_invited. Null (events made before the switches, and ones not for everyone) asks what it asks of everyone else.';
comment on column public.events.base_role_ids is
  'The chapter''s New Member, Actives and Alumni role ids when no_base_role was set, so the rule reads off the event alone (#8816).';
comment on column public.events.unheld_role_ids is
  'Roles whose holders see an event for everyone but aren''t held to it: not required, no check-in, never absent (#8816). The Alumni role on events made before the switches; empty on later ones.';

update public.events e
   set unheld_role_ids = coalesce(
     (select array_agg(r.id::text)
        from public.roles r
       where r.chapter_id = e.chapter_id
         and r.system_key = 'ALUMNI'),
     '{}'::text[])
 where e.unheld_role_ids is null;

create or replace function public.events_fill_unheld_roles()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.unheld_role_ids is null then
    new.unheld_role_ids := coalesce(
      (select array_agg(r.id::text)
         from public.roles r
        where r.chapter_id = new.chapter_id
          and not r.included_in_events),
      '{}'::text[]);
  end if;
  return new;
end;
$$;

comment on function public.events_fill_unheld_roles() is
  'Fills events.unheld_role_ids for a write that leaves it null: only the API before #8816 does.';

drop trigger if exists trg_events_fill_unheld_roles on public.events;
create trigger trg_events_fill_unheld_roles
  before insert on public.events
  for each row execute function public.events_fill_unheld_roles();

-- A trigger function is the database's own: never an RPC.
revoke all on function public.events_fill_unheld_roles() from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on function public.events_fill_unheld_roles() from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on function public.events_fill_unheld_roles() from authenticated;
  end if;
end $$;

-- 5. Tasks up for grabs --------------------------------------------------------

alter table public.open_tasks
  add column if not exists also_role_ids uuid[] not null default '{}'::uuid[],
  add column if not exists also_no_base_role boolean not null default false,
  add column if not exists skips_role_ids uuid[] not null default '{}'::uuid[];

comment on column public.open_tasks.also_role_ids is
  'Roles whose holders may claim a task for the whole chapter though their Tasks switch is off (#8816).';
comment on column public.open_tasks.also_no_base_role is
  'Whether members with no base role may claim a task for the whole chapter (#8816).';
comment on column public.open_tasks.skips_role_ids is
  'Roles whose holders can''t claim it, whatever names them: Alumni on postings made before the switches (#8816).';

update public.open_tasks
   set also_no_base_role = true
 where scope = 'chapter';

update public.open_tasks t
   set skips_role_ids = array(
     select r.id
       from public.roles r
      where r.chapter_id = t.chapter_id
        and r.system_key = 'ALUMNI')
 where t.scope in ('role', 'people');

-- 6. Who wakes the API ---------------------------------------------------------

create or replace function public.api_work_due(p_now timestamptz)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    exists (
      select 1
        from public.events e
       where e.start_time > p_now
         and e.start_time <= p_now + interval '35 minutes'
         and e.timing = 'timed'
         and e.calendar_only = false
         -- `eventRequiresAnyone`: a required role or person, whoever has no
         -- base role, or mandatory for everyone invited. Editors store a
         -- cleared role list as '{}', not null, so the sweep's own `.or(...)`
         -- prefilter alone matches every event.
         and (
           coalesce(cardinality(e.required_role_ids), 0) > 0
           or coalesce(cardinality(e.required_user_ids), 0) > 0
           or (e.no_base_role = 'required' and coalesce(cardinality(e.base_role_ids), 0) > 0)
           or (
             e.is_mandatory
             and coalesce(e.others_invited, coalesce(cardinality(e.required_role_ids), 0) = 0)
           )
         )
         and not exists (
           select 1
             from public.scheduled_notification_dispatches d
            where d.entity_type = 'EVENT'
              and d.entity_id = e.id
              and d.threshold = 'EVENT_REMINDER'
              and d.due_date = (e.start_time at time zone 'UTC')::date
         )
    )
    or exists (
      select 1
        from public.tasks t
       where t.due_at > p_now
         and t.due_at <= p_now + interval '65 minutes'
         and t.due_date is not null
         and t.status in ('TODO', 'IN_PROGRESS', 'OVERDUE')
         and not exists (
           select 1
             from public.scheduled_notification_dispatches d
            where d.entity_type = 'TASK'
              and d.entity_id = t.id
              and d.threshold = 'DUE_SOON'
              and d.due_date = t.due_date
         )
    )
    or exists (
      select 1
        from public.tasks t
       where t.due_at > p_now - interval '30 minutes'
         and t.due_at <= p_now + interval '5 minutes'
         and t.due_date is not null
         and t.status in ('TODO', 'IN_PROGRESS', 'OVERDUE')
         and not exists (
           select 1
             from public.scheduled_notification_dispatches d
            where d.entity_type = 'TASK'
              and d.entity_id = t.id
              and d.threshold = 'OVERDUE'
              and d.due_date = t.due_date
         )
    )
    or exists (
      select 1
        from public.task_series s
       where s.ended_at is null
         and s.latest_due_at > p_now - interval '30 minutes'
         and s.latest_due_at <= p_now + interval '5 minutes'
    )
    or exists (
      select 1
        from public.chat_message_reminders r
       where r.fired_at is null
         and r.remind_at > p_now - interval '30 minutes'
         and r.remind_at <= p_now + interval '5 minutes'
    )
    or exists (
      select 1
        from public.meeting_date_reminders r
       where r.remind_at > p_now - interval '30 minutes'
         and r.remind_at <= p_now + interval '5 minutes'
    )
    or exists (
      select 1
        from public.chat_scheduled_messages s
       where s.status = 'pending'
         and s.send_at > p_now - interval '30 minutes'
         and s.send_at <= p_now + interval '5 minutes'
    );
$$;
