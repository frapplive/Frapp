-- A council's list of its chapters' officers (#8921, Paul 2026-12-23), on the
-- roles council events already ask for (#8909).
--
-- 1. `chapter_council_roles` keeps the chapter's own roles that do a job the
--    council names (`role_ids`), and that it has nobody for one (`none`),
--    beside the one person chosen for an event (`user_id`, now optional).
--    The match is to the role, so an election changes who the council sees
--    with nothing to update.
--
-- 2. `council_job_roles` is the one answer to "which of a chapter's roles do
--    this job": the chapter's own answer, else the officer role every chapter
--    has, a role of the same name or, for `exec board`, every role in the top
--    tier. `council_role_holders` reads it, so events and the list agree.
--
-- 3. `chapter_council_email_off`: someone who keeps their email from their
--    chapter's council. The API never sends it.
--
-- 4. `council_officers` is what the council reads: only an approved council,
--    only a chapter in it now, only the jobs asked for. Someone chosen only
--    for an event isn't in it.
--
-- Posture: RLS on with no policy and no client grant. The API reaches the
-- tables and functions through the service role.
--
-- Promotion: apply before the API that reads it. The API before it keeps
-- working: `council_role_holders` and `set_chapter_council_role` keep their
-- shapes, and it never reads a row of `chapter_council_roles` itself.
-- Check: select count(*) from chapter_council_email_off;  -- 0
-- Rollback: a forward migration that makes `council_role_holders`,
-- `set_chapter_council_role` and `users_drop_council_event_picks` as
-- 20261224024051 has them, drops the new functions and
-- `chapter_council_email_off`, deletes the rows with no `user_id`, and drops
-- the two columns.

alter table public.chapter_council_roles
  add column if not exists role_ids uuid[] not null default '{}',
  add column if not exists none boolean not null default false;
alter table public.chapter_council_roles alter column user_id drop not null;
alter table public.chapter_council_roles
  drop constraint if exists chapter_council_roles_answer_check;
alter table public.chapter_council_roles
  add constraint chapter_council_roles_answer_check check (
    (user_id is not null or none or cardinality(role_ids) > 0)
    and not (none and cardinality(role_ids) > 0));

comment on table public.chapter_council_roles is
  'Which of a chapter''s roles do a job its council names, or that it has none (#8921), and who it chose for one at an event (#8909).';
comment on column public.chapter_council_roles.role_ids is
  'The chapter''s roles that do the job. One deleted since counts for nothing.';
comment on column public.chapter_council_roles.none is
  'The chapter said it has nobody for the job, which isn''t the same as not having answered.';

create table if not exists public.chapter_council_email_off (
  chapter_id uuid not null references public.chapters(id) on delete cascade,
  user_id    uuid not null references public.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (chapter_id, user_id)
);
create index if not exists idx_chapter_council_email_off_user
  on public.chapter_council_email_off (user_id);
comment on table public.chapter_council_email_off is
  'Someone who keeps their email from their chapter''s council (#8921). API only (RLS on, no policy).';
alter table public.chapter_council_email_off enable row level security;
revoke all on table public.chapter_council_email_off from anon, authenticated;

-- Which roles do a job ---------------------------------------------------------

-- One row per role that does it. A job no role does has one row with no role:
-- `none` when the chapter said so, `open` when nobody has answered.
create or replace function public.council_job_roles(p_chapter_ids uuid[], p_labels text[])
returns table (chapter_id uuid, label text, role_id uuid, state text)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with asked as (
    select c.id as chapter_id, l.label, lower(btrim(l.label)) as key,
           case lower(btrim(l.label))
             when 'president' then 'PRESIDENT'
             when 'vice president' then 'VICE_PRESIDENT'
             when 'treasurer' then 'TREASURER'
             when 'secretary' then 'SECRETARY'
           end as system_key
      from unnest(p_chapter_ids) as c(id)
     cross join unnest(p_labels) as l(label)
  ), matched as (
    select a.chapter_id, a.label, r.id as role_id
      from asked a
      join public.chapter_council_roles h
        on h.chapter_id = a.chapter_id and h.label = a.key
      join public.roles r
        on r.chapter_id = a.chapter_id and r.id = any (h.role_ids)
  ), said_none as (
    select a.chapter_id, a.label
      from asked a
      join public.chapter_council_roles h
        on h.chapter_id = a.chapter_id and h.label = a.key and h.none
  ), answered as (
    select m.chapter_id, m.label from matched m
    union
    select n.chapter_id, n.label from said_none n
  ), own as (
    select a.chapter_id, a.label, r.id as role_id
      from asked a
      join public.roles r
        on r.chapter_id = a.chapter_id
       and (r.system_key = a.system_key
            or lower(btrim(r.name)) = a.key
            or (a.key = 'exec board'
                and coalesce(r.system_key, '') not in ('MEMBER', 'NEW_MEMBER', 'ALUMNI', 'EVERYONE')
                and r.tier_id = (select t.id from public.role_tiers t
                                  where t.chapter_id = a.chapter_id
                                  order by t.position limit 1)))
     where not exists (select 1 from answered d
                        where d.chapter_id = a.chapter_id and d.label = a.label)
  )
  select m.chapter_id, m.label, m.role_id, 'matched' from matched m
  union all
  select n.chapter_id, n.label, null::uuid, 'none' from said_none n
  union all
  select o.chapter_id, o.label, o.role_id, 'own' from own o
  union all
  select a.chapter_id, a.label, null::uuid, 'open' from asked a
   where not exists (select 1 from answered d
                      where d.chapter_id = a.chapter_id and d.label = a.label)
     and not exists (select 1 from own o
                      where o.chapter_id = a.chapter_id and o.label = a.label);
$$;

-- Who fills a role at an event: the person the chapter chose, else whoever
-- holds a role that does the job.
create or replace function public.council_role_holders(p_chapter_id uuid, p_labels text[])
returns table (label text, user_id uuid, chosen boolean)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with chosen as (
    select l.label, h.user_id
      from unnest(p_labels) as l(label)
      join public.chapter_council_roles h
        on h.chapter_id = p_chapter_id and h.label = lower(btrim(l.label))
      join public.members m
        on m.chapter_id = h.chapter_id and m.user_id = h.user_id
  )
  select c.label, c.user_id, true from chosen c
  union all
  select distinct j.label, m.user_id, false
    from public.council_job_roles(array[p_chapter_id], p_labels) j
    join public.members m
      on m.chapter_id = p_chapter_id and j.role_id::text = any (m.role_ids)
   where not exists (select 1 from chosen c where c.label = j.label);
$$;

-- Answering --------------------------------------------------------------------

-- Gives a changed answer to events still going or just over, so naming someone
-- after they scanned counts. `p_keep`: a role someone already filled stays
-- theirs, because matching a role in Settings says nothing about who came.
create or replace function public.council_events_refill_role(
  p_chapter_id uuid,
  p_label      text,
  p_keep       boolean
)
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  update public.council_event_check_ins i
     set roles = array(
           -- Only this role: another they gave on the short form stands.
           select r.label from unnest(i.roles) as r(label)
            where p_keep or lower(btrim(r.label)) <> lower(btrim(p_label))
           union
           select h.label from public.council_role_holders(p_chapter_id, e.need_roles) h
            where h.user_id = i.user_id
           order by 1)
    from public.council_events e
   where e.id = i.event_id
     and i.chapter_id = p_chapter_id
     and i.user_id is not null
     and e.need_kind = 'roles'
     and greatest(e.ends_at, e.check_in_until) > now() - interval '1 day';
$$;

-- Chooses who fills a role at an event, or clears them (`p_user_id` null).
-- The roles the chapter matched stay.
create or replace function public.set_chapter_council_role(
  p_chapter_id uuid,
  p_label      text,
  p_user_id    uuid,
  p_set_by     uuid
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_user_id is null then
    delete from public.chapter_council_roles h
     where h.chapter_id = p_chapter_id and h.label = lower(btrim(p_label))
       and not h.none and cardinality(h.role_ids) = 0;
    update public.chapter_council_roles h
       set user_id = null, set_by = p_set_by, updated_at = now()
     where h.chapter_id = p_chapter_id and h.label = lower(btrim(p_label));
  else
    insert into public.chapter_council_roles (chapter_id, label, user_id, set_by)
    values (p_chapter_id, lower(btrim(p_label)), p_user_id, p_set_by)
    on conflict (chapter_id, label) do update
      set user_id = excluded.user_id, set_by = excluded.set_by, updated_at = now();
  end if;
  perform public.council_events_refill_role(p_chapter_id, p_label, false);
end;
$$;

-- Matches a job to the chapter's roles, says it has none, or with neither
-- clears the answer. Someone chosen for an event gives way to a role, which
-- says who; with no role they are still the one who goes.
create or replace function public.match_chapter_council_role(
  p_chapter_id uuid,
  p_label      text,
  p_role_ids   uuid[],
  p_none       boolean,
  p_set_by     uuid
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not p_none and cardinality(p_role_ids) = 0 then
    delete from public.chapter_council_roles h
     where h.chapter_id = p_chapter_id and h.label = lower(btrim(p_label))
       and h.user_id is null;
    update public.chapter_council_roles h
       set role_ids = '{}', none = false, set_by = p_set_by, updated_at = now()
     where h.chapter_id = p_chapter_id and h.label = lower(btrim(p_label));
  else
    insert into public.chapter_council_roles (chapter_id, label, user_id, role_ids, none, set_by)
    values (p_chapter_id, lower(btrim(p_label)), null, p_role_ids, p_none, p_set_by)
    on conflict (chapter_id, label) do update
      set user_id = case when excluded.none then chapter_council_roles.user_id end,
          role_ids = excluded.role_ids, none = excluded.none,
          set_by = excluded.set_by, updated_at = now();
  end if;
  perform public.council_events_refill_role(p_chapter_id, p_label, true);
end;
$$;

-- What the council reads -------------------------------------------------------

-- Every job in every chapter of an approved council, by chapter: who holds a
-- role that does it, under the chapter's own names for those roles. Whether
-- each keeps their email back comes with them, so the API can leave it out.
create or replace function public.council_officers(p_council_id uuid, p_labels text[])
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with joined as (
    select cc.chapter_id
      from public.council_chapters cc
      join public.chapters c
        on c.id = cc.council_id and c.kind = 'council' and c.council_verified_at is not null
     where cc.council_id = p_council_id and cc.status = 'accepted'
  ), jobs as (
    select * from public.council_job_roles(array(select j.chapter_id from joined j), p_labels)
  ), people as (
    select j.chapter_id, j.label, m.user_id,
           string_agg(r.name, ', ' order by r.display_order, r.name) as title
      from jobs j
      join public.roles r on r.id = j.role_id
      join public.members m
        on m.chapter_id = j.chapter_id and j.role_id::text = any (m.role_ids)
      join public.users u on u.id = m.user_id and u.deleted_at is null
     group by j.chapter_id, j.label, m.user_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'chapter_id', s.chapter_id, 'job', s.label, 'state', s.state,
           'people', (
             select coalesce(jsonb_agg(jsonb_build_object(
                      'user_id', p.user_id, 'title', p.title,
                      'email_off', exists (
                        select 1 from public.chapter_council_email_off o
                         where o.chapter_id = p.chapter_id and o.user_id = p.user_id))
                      order by p.title, p.user_id), '[]'::jsonb)
               from people p
              where p.chapter_id = s.chapter_id and p.label = s.label))), '[]'::jsonb)
    from (select distinct j.chapter_id, j.label, j.state from jobs j) s;
$$;

-- What a chapter answers -------------------------------------------------------

-- Each job as it stands, and the roles it can be matched to with who holds
-- them, in the order Settings lists them. A role everyone holds is no office.
create or replace function public.chapter_council_matches(p_chapter_id uuid, p_labels text[])
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'jobs', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'job', l.label,
               'state', (select min(j.state) from public.council_job_roles(array[p_chapter_id], array[l.label]) j),
               'role_ids', (select coalesce(jsonb_agg(j.role_id) filter (where j.role_id is not null), '[]'::jsonb)
                              from public.council_job_roles(array[p_chapter_id], array[l.label]) j))
               order by l.n), '[]'::jsonb)
        from unnest(p_labels) with ordinality as l(label, n)),
    'roles', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'id', r.id, 'name', r.name,
               'people', (select coalesce(jsonb_agg(u.display_name order by u.display_name), '[]'::jsonb)
                            from public.members m
                            join public.users u on u.id = m.user_id and u.deleted_at is null
                           where m.chapter_id = p_chapter_id and r.id::text = any (m.role_ids)))
               order by t.position nulls last, r.display_order, r.name), '[]'::jsonb)
        from public.roles r
        left join public.role_tiers t on t.id = r.tier_id
       where r.chapter_id = p_chapter_id
         and coalesce(r.system_key, '') not in ('MEMBER', 'NEW_MEMBER', 'ALUMNI', 'EVERYONE')));
$$;

-- Whether someone does any of these jobs, and whether the council gets their
-- email.
create or replace function public.council_officer_self(p_chapter_id uuid, p_user_id uuid, p_labels text[])
returns table (officer boolean, email_shared boolean)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
           select 1
             from public.council_job_roles(array[p_chapter_id], p_labels) j
             join public.members m
               on m.chapter_id = p_chapter_id and m.user_id = p_user_id
              and j.role_id::text = any (m.role_ids)),
         not exists (
           select 1 from public.chapter_council_email_off o
            where o.chapter_id = p_chapter_id and o.user_id = p_user_id);
$$;

-- A deleted account ------------------------------------------------------------

create or replace function public.users_drop_council_event_picks()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  delete from public.council_event_going where user_id = new.id;
  delete from public.chapter_council_email_off where user_id = new.id;
  delete from public.chapter_council_roles h
   where h.user_id = new.id and not h.none and cardinality(h.role_ids) = 0;
  -- The roles the chapter matched aren't the person's.
  update public.chapter_council_roles h set user_id = null where h.user_id = new.id;
  return null;
end;
$$;

do $$
declare
  v_fn text;
begin
  foreach v_fn in array array[
    'council_job_roles(uuid[], text[])',
    'council_role_holders(uuid, text[])',
    'council_events_refill_role(uuid, text, boolean)',
    'set_chapter_council_role(uuid, text, uuid, uuid)',
    'match_chapter_council_role(uuid, text, uuid[], boolean, uuid)',
    'council_officers(uuid, text[])',
    'chapter_council_matches(uuid, text[])',
    'council_officer_self(uuid, uuid, text[])',
    'users_drop_council_event_picks()'
  ] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', v_fn);
    execute format('grant execute on function public.%s to service_role', v_fn);
  end loop;
end $$;
