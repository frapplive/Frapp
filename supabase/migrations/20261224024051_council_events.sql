-- Council events: a council's calendar, what each chapter sends, and scan
-- check-in (#8909, epic #5833; `spec/behavior/council-events.md`).
--
-- Not `events` rows: a chapter's event carries points, required roles, a
-- series and minutes, and belongs to one chapter. This one belongs to a
-- council, is counted per chapter, and people check themselves in to it.
--
-- * `council_events`: the event, what each chapter sends, and until when
--   check-in is open.
-- * `council_event_chapters`: how many each chapter had to send, kept from
--   the moment check-in first opens, so a percentage doesn't drift with a
--   roster afterwards.
-- * `council_event_check_ins`: the sign-in sheet. A person on Frapp, or a
--   name typed on the short form.
-- * `council_event_going`: who a chapter picked to go. The chapter's own; no
--   function a council's route calls reads it.
-- * `chapter_council_roles`: who holds a role a council asks for, where the
--   chapter has no role of that name.
--
-- Posture: RLS on with no policy and no client grant. The API reaches the
-- tables and functions through the service role.
--
-- Promotion: apply before the API that reads it. Nothing is backfilled.
-- Check: select count(*) from council_events;  -- 0
-- Rollback: a forward migration that drops trigger users_drop_council_event_picks
-- on public.users and the functions below, then
-- chapter_council_roles, council_event_going, council_event_check_ins,
-- council_event_chapters and council_events, once no deployed API reads them.

create table if not exists public.council_events (
  id                  uuid primary key default gen_random_uuid(),
  council_id          uuid not null references public.chapters(id) on delete cascade,
  name                text not null
                      constraint council_events_name_check
                      check (char_length(btrim(name)) between 1 and 120),
  description         text
                      constraint council_events_description_check
                      check (char_length(description) <= 2000),
  location            text
                      constraint council_events_location_check
                      check (char_length(location) <= 200),
  starts_at           timestamptz not null,
  ends_at             timestamptz not null,
  chapter_ids         uuid[],
  need_kind           text not null default 'anyone',
  need_value          integer,
  need_roles          text[] not null default '{}',
  check_in_until      timestamptz,
  check_in_opened_at  timestamptz,
  screen_key          uuid not null default gen_random_uuid(),
  created_by          uuid references public.users(id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint council_events_times_check check (ends_at > starts_at),
  constraint council_events_need_check check (
    case need_kind
      when 'anyone'  then need_value is null and cardinality(need_roles) = 0
      when 'number'  then need_value is not null and need_value between 1 and 500 and cardinality(need_roles) = 0
      when 'percent' then need_value is not null and need_value between 1 and 100 and cardinality(need_roles) = 0
      when 'roles'   then need_value is null and cardinality(need_roles) between 1 and 12
      else false
    end),
  constraint council_events_screen_key_key unique (screen_key)
);

create index if not exists idx_council_events_council_starts
  on public.council_events (council_id, starts_at);
create index if not exists idx_council_events_created_by
  on public.council_events (created_by) where created_by is not null;

comment on table public.council_events is
  'An event a council runs for its chapters (#8909). API only (RLS on, no policy).';
comment on column public.council_events.chapter_ids is
  'The chapters it is for. Null: every chapter in the council. Empty: the council''s own people only.';
comment on column public.council_events.need_value is
  'With need_kind `number`, how many people; with `percent`, the percentage of a chapter''s active members.';
comment on column public.council_events.check_in_until is
  'Check-in is open while this is in the future. Closing sets it to now.';
comment on column public.council_events.screen_key is
  'The slide link''s key. Never sent to anyone who only scanned: the link shows the code, so it is what proves a person is in the room.';

create table if not exists public.council_event_chapters (
  event_id   uuid not null references public.council_events(id) on delete cascade,
  chapter_id uuid not null references public.chapters(id) on delete cascade,
  needed     integer not null,
  primary key (event_id, chapter_id)
);
create index if not exists idx_council_event_chapters_chapter
  on public.council_event_chapters (chapter_id);
comment on table public.council_event_chapters is
  'How many each chapter had to send, kept when check-in first opens and again when an officer changes what is asked (#8909).';

create table if not exists public.council_event_check_ins (
  id            uuid primary key default gen_random_uuid(),
  event_id      uuid not null references public.council_events(id) on delete cascade,
  chapter_id    uuid not null references public.chapters(id) on delete cascade,
  user_id       uuid references public.users(id) on delete cascade,
  typed_name    text
                constraint council_event_check_ins_name_check
                check (char_length(btrim(typed_name)) between 1 and 80),
  roles         text[] not null default '{}',
  checked_in_at timestamptz not null default now(),
  constraint council_event_check_ins_who_check check ((user_id is null) <> (typed_name is null))
);
create unique index if not exists council_event_check_ins_person
  on public.council_event_check_ins (event_id, user_id) where user_id is not null;
create unique index if not exists council_event_check_ins_typed
  on public.council_event_check_ins (event_id, chapter_id, lower(typed_name)) where typed_name is not null;
create index if not exists idx_council_event_check_ins_chapter
  on public.council_event_check_ins (chapter_id, event_id);
create index if not exists idx_council_event_check_ins_user
  on public.council_event_check_ins (user_id) where user_id is not null;
comment on table public.council_event_check_ins is
  'The sign-in sheet of a council event: one row per person, counted for one chapter (#8909).';
comment on column public.council_event_check_ins.typed_name is
  'What someone not on Frapp typed on the short form. Null for a person on Frapp.';
comment on column public.council_event_check_ins.roles is
  'The roles the event asks for that this person fills for their chapter.';

create table if not exists public.council_event_going (
  event_id   uuid not null references public.council_events(id) on delete cascade,
  chapter_id uuid not null references public.chapters(id) on delete cascade,
  user_id    uuid not null references public.users(id) on delete cascade,
  picked_by  uuid references public.users(id) on delete set null,
  cant       boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (event_id, chapter_id, user_id)
);
create index if not exists idx_council_event_going_chapter
  on public.council_event_going (chapter_id);
create index if not exists idx_council_event_going_user
  on public.council_event_going (user_id);
create index if not exists idx_council_event_going_picked_by
  on public.council_event_going (picked_by) where picked_by is not null;
comment on table public.council_event_going is
  'Who a chapter picked to go to a council event (#8909). The chapter''s own planning: never shown to the council.';
comment on column public.council_event_going.cant is
  'The person said they can''t make it.';

create table if not exists public.chapter_council_roles (
  chapter_id uuid not null references public.chapters(id) on delete cascade,
  label      text not null
             constraint chapter_council_roles_label_check
             check (label = lower(btrim(label)) and char_length(label) between 1 and 60),
  user_id    uuid not null references public.users(id) on delete cascade,
  set_by     uuid references public.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (chapter_id, label)
);
create index if not exists idx_chapter_council_roles_user
  on public.chapter_council_roles (user_id);
create index if not exists idx_chapter_council_roles_set_by
  on public.chapter_council_roles (set_by) where set_by is not null;
comment on table public.chapter_council_roles is
  'Who fills a role a council asks for, as the chapter chose it (#8909). Kept, so the next event asking for it has its answer.';

alter table public.council_events enable row level security;
alter table public.council_event_chapters enable row level security;
alter table public.council_event_check_ins enable row level security;
alter table public.council_event_going enable row level security;
alter table public.chapter_council_roles enable row level security;
revoke all on table
  public.council_events, public.council_event_chapters, public.council_event_check_ins,
  public.council_event_going, public.chapter_council_roles
  from anon, authenticated;

-- What a chapter has to send ---------------------------------------------------

-- Active members: everyone but alumni, as the chapter's own tasks count them.
create or replace function public.council_event_needed(
  p_kind       text,
  p_value      integer,
  p_roles      text[],
  p_chapter_id uuid
)
returns integer
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case p_kind
    when 'number' then p_value
    when 'roles' then cardinality(p_roles)
    when 'percent' then (
      select ceil(count(*) * p_value / 100.0)::integer
        from public.members m
       where m.chapter_id = p_chapter_id
         and not exists (
           select 1 from public.roles a
            where a.chapter_id = m.chapter_id
              and a.system_key = 'ALUMNI'
              and a.id::text = any (m.role_ids)))
    else 0
  end;
$$;

-- Each event's chapters with what was asked and who came: the one count every
-- screen reads. `here` is people, or roles filled where roles are asked for.
create or replace function public.council_event_counts(
  p_event_ids  uuid[],
  p_chapter_id uuid default null
)
returns table (event_id uuid, chapter_id uuid, needed integer, here integer, people integer)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with asked as (
    select e.id, e.council_id, e.chapter_ids, e.need_kind, e.need_value, e.need_roles,
           e.check_in_opened_at is null or e.check_in_until > now() as taking
      from public.council_events e
     where e.id = any (p_event_ids)
  ), scope as (
    select a.id as event_id, k.chapter_id, k.needed, a.need_kind, a.need_roles
      from asked a
      join public.council_event_chapters k on k.event_id = a.id
     where p_chapter_id is null or k.chapter_id = p_chapter_id
    union all
    select a.id, cc.chapter_id,
           public.council_event_needed(a.need_kind, a.need_value, a.need_roles, cc.chapter_id),
           a.need_kind, a.need_roles
      from asked a
      join public.council_chapters cc
        on cc.council_id = a.council_id and cc.status = 'accepted'
     where a.taking
       and (a.chapter_ids is null or cc.chapter_id = any (a.chapter_ids))
       and (p_chapter_id is null or cc.chapter_id = p_chapter_id)
       and not exists (
         select 1 from public.council_event_chapters k
          where k.event_id = a.id and k.chapter_id = cc.chapter_id)
  )
  select s.event_id, s.chapter_id, s.needed,
         case when s.need_kind = 'roles' then c.filled else c.people end, c.people
    from scope s
   cross join lateral (
     select count(distinct i.id)::integer as people,
            (count(distinct r.label) filter (where r.label = any (s.need_roles)))::integer as filled
       from public.council_event_check_ins i
       left join lateral unnest(i.roles) as r(label) on true
      where i.event_id = s.event_id and i.chapter_id = s.chapter_id
   ) c;
$$;

-- Kept once check-in first opens, and again when an officer changes what is
-- asked after that. Changing only which chapters come leaves the others' alone.
create or replace function public.council_events_keep_needed()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_asks boolean := new.need_kind <> old.need_kind
    or new.need_value is distinct from old.need_value
    or new.need_roles <> old.need_roles;
begin
  if new.check_in_opened_at is null then
    return null;
  end if;
  if old.check_in_opened_at is not null
     and not v_asks
     and new.chapter_ids is not distinct from old.chapter_ids then
    return null;
  end if;

  delete from public.council_event_chapters k
   where k.event_id = new.id
     and new.chapter_ids is not null
     and not k.chapter_id = any (new.chapter_ids);
  insert into public.council_event_chapters (event_id, chapter_id, needed)
  select new.id, cc.chapter_id,
         public.council_event_needed(new.need_kind, new.need_value, new.need_roles, cc.chapter_id)
    from public.council_chapters cc
   where cc.council_id = new.council_id and cc.status = 'accepted'
     and (new.chapter_ids is null or cc.chapter_id = any (new.chapter_ids))
  on conflict (event_id, chapter_id) do update set needed = excluded.needed
    where v_asks;

  -- Whoever is already here fills what is asked for now.
  if v_asks and new.need_kind = 'roles' then
    update public.council_event_check_ins i
       set roles = array(
             select r.label from unnest(i.roles) as r(label)
              where r.label = any (new.need_roles)
             union
             select h.label from public.council_role_holders(i.chapter_id, new.need_roles) h
              where h.user_id = i.user_id
             order by 1)
     where i.event_id = new.id;
  end if;
  return null;
end;
$$;

drop trigger if exists council_events_keep_needed on public.council_events;
create trigger council_events_keep_needed
  after update on public.council_events
  for each row execute function public.council_events_keep_needed();

-- Who fills a role -------------------------------------------------------------

-- The person the chapter chose, else whoever holds the chapter's role of that
-- name. The four officers every chapter has match by key, whatever a chapter
-- calls them.
create or replace function public.council_role_holders(p_chapter_id uuid, p_labels text[])
returns table (label text, user_id uuid, chosen boolean)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with asked as (
    select l.label, lower(btrim(l.label)) as key,
           case lower(btrim(l.label))
             when 'president' then 'PRESIDENT'
             when 'vice president' then 'VICE_PRESIDENT'
             when 'treasurer' then 'TREASURER'
             when 'secretary' then 'SECRETARY'
           end as system_key
      from unnest(p_labels) as l(label)
  ), chosen as (
    select a.label, h.user_id
      from asked a
      join public.chapter_council_roles h
        on h.chapter_id = p_chapter_id and h.label = a.key
      join public.members m
        on m.chapter_id = h.chapter_id and m.user_id = h.user_id
  )
  select c.label, c.user_id, true from chosen c
  union all
  select distinct a.label, m.user_id, false
    from asked a
    join public.roles r
      on r.chapter_id = p_chapter_id
     and (r.system_key = a.system_key or lower(btrim(r.name)) = a.key)
    join public.members m
      on m.chapter_id = r.chapter_id and r.id::text = any (m.role_ids)
   where not exists (select 1 from chosen c where c.label = a.label);
$$;

-- Chooses who fills a role, or clears it (`p_user_id` null), and gives the
-- change to events still going or just over, so naming someone after they
-- scanned counts.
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
     where h.chapter_id = p_chapter_id and h.label = lower(btrim(p_label));
  else
    insert into public.chapter_council_roles (chapter_id, label, user_id, set_by)
    values (p_chapter_id, lower(btrim(p_label)), p_user_id, p_set_by)
    on conflict (chapter_id, label) do update
      set user_id = excluded.user_id, set_by = excluded.set_by, updated_at = now();
  end if;

  update public.council_event_check_ins i
     set roles = array(
           -- Only this role: another they gave on the short form stands.
           select r.label from unnest(i.roles) as r(label)
            where lower(btrim(r.label)) <> lower(btrim(p_label))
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
end;
$$;

-- Checking in ------------------------------------------------------------------

-- One person, once. The API has already checked the code; this holds what only
-- the database can: that check-in is open now, the chapter is one of the
-- event's, and nobody is on the sheet twice.
create or replace function public.council_event_check_in(
  p_event_id   uuid,
  p_chapter_id uuid,
  p_user_id    uuid,
  p_name       text,
  p_role       text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_event public.council_events;
  v_row public.council_event_check_ins;
  v_typed text[];
  v_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
begin
  select * into v_event from public.council_events where id = p_event_id;
  if v_event.id is null then
    return jsonb_build_object('refused', 'gone');
  end if;
  if v_event.check_in_until is null or v_event.check_in_until <= now() then
    return jsonb_build_object('refused', 'closed');
  end if;
  -- The chapters `council_event_counts` lists, so the form offers nobody this
  -- turns away: one that left the council after check-in opened is still here.
  if not exists (
    select 1 from public.council_event_chapters k
     where k.event_id = p_event_id and k.chapter_id = p_chapter_id
  ) and not exists (
    select 1 from public.council_chapters cc
     where cc.council_id = v_event.council_id and cc.chapter_id = p_chapter_id
       and cc.status = 'accepted'
       and (v_event.chapter_ids is null or cc.chapter_id = any (v_event.chapter_ids))
  ) then
    return jsonb_build_object('refused', 'chapter');
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_event_id::text || p_chapter_id::text, 0));

  -- A chapter that joined after check-in opened.
  insert into public.council_event_chapters (event_id, chapter_id, needed)
  values (p_event_id, p_chapter_id, public.council_event_needed(
    v_event.need_kind, v_event.need_value, v_event.need_roles, p_chapter_id))
  on conflict do nothing;

  if p_user_id is not null then
    select * into v_row from public.council_event_check_ins i
     where i.event_id = p_event_id and i.user_id = p_user_id;
    if v_row.id is not null then
      return jsonb_build_object('id', v_row.id, 'chapter_id', v_row.chapter_id,
        'checked_in_at', v_row.checked_in_at, 'already', true);
    end if;
    -- They typed their name first, then signed in: one person, still in the
    -- role they gave.
    delete from public.council_event_check_ins i
     using public.users u
     where u.id = p_user_id and i.event_id = p_event_id and i.chapter_id = p_chapter_id
       and lower(i.typed_name) = lower(btrim(u.display_name))
    returning i.roles into v_typed;
    insert into public.council_event_check_ins (event_id, chapter_id, user_id, roles)
    values (p_event_id, p_chapter_id, p_user_id, array(
      select r.label from unnest(v_typed) as r(label)
      union
      select h.label from public.council_role_holders(p_chapter_id, v_event.need_roles) h
       where h.user_id = p_user_id
      order by 1))
    returning * into v_row;
  else
    select i.* into v_row
      from public.council_event_check_ins i
      left join public.users u on u.id = i.user_id
     where i.event_id = p_event_id and i.chapter_id = p_chapter_id
       and lower(btrim(coalesce(i.typed_name, u.display_name))) = lower(v_name)
     limit 1;
    if v_row.id is not null then
      return jsonb_build_object('id', v_row.id, 'chapter_id', v_row.chapter_id,
        'checked_in_at', v_row.checked_in_at, 'already', true);
    end if;
    insert into public.council_event_check_ins (event_id, chapter_id, typed_name, roles)
    values (p_event_id, p_chapter_id, v_name,
      case when p_role = any (v_event.need_roles) then array[p_role] else '{}'::text[] end)
    returning * into v_row;
  end if;
  return jsonb_build_object('id', v_row.id, 'chapter_id', v_row.chapter_id,
    'checked_in_at', v_row.checked_in_at, 'already', false);
end;
$$;

-- Reading ----------------------------------------------------------------------

-- The sign-in sheet, whole or one chapter's, first in first.
create or replace function public.council_event_sheet(p_event_id uuid, p_chapter_id uuid default null)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', i.id, 'chapter_id', i.chapter_id, 'user_id', i.user_id,
           'name', coalesce(i.typed_name, u.display_name, ''), 'typed', i.user_id is null,
           'roles', i.roles, 'checked_in_at', i.checked_in_at)
           order by i.checked_in_at, i.id), '[]'::jsonb)
    from public.council_event_check_ins i
    left join public.users u on u.id = i.user_id
   where i.event_id = p_event_id
     and (p_chapter_id is null or i.chapter_id = p_chapter_id);
$$;

-- The events a chapter has from its councils: approved, and joined. One event
-- (`p_event_id`), or those ending after `p_since`.
create or replace function public.chapter_council_events(
  p_chapter_id uuid,
  p_user_id    uuid,
  p_event_id   uuid default null,
  p_since      timestamptz default null
)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with mine as (
    select e.*, c.name as council_name, c.branding as council_branding
      from public.council_chapters cc
      join public.chapters c on c.id = cc.council_id and c.council_verified_at is not null
      join public.council_events e on e.council_id = cc.council_id
     where cc.chapter_id = p_chapter_id and cc.status = 'accepted'
       and (e.chapter_ids is null or p_chapter_id = any (e.chapter_ids))
       and (p_event_id is null or e.id = p_event_id)
       and (p_since is null or e.ends_at >= p_since)
  ), counts as (
    select * from public.council_event_counts(array(select m.id from mine m), p_chapter_id)
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', m.id, 'council_id', m.council_id,
           'council_name', m.council_name, 'council_branding', m.council_branding,
           'name', m.name, 'description', m.description, 'location', m.location,
           'starts_at', m.starts_at, 'ends_at', m.ends_at,
           'need_kind', m.need_kind, 'need_value', m.need_value, 'need_roles', m.need_roles,
           'check_in_until', m.check_in_until, 'check_in_opened_at', m.check_in_opened_at,
           'needed', coalesce(k.needed, 0), 'here', coalesce(k.here, 0),
           'people', coalesce(k.people, 0),
           'going', (select count(*) from public.council_event_going g
                      join public.members gm on gm.chapter_id = g.chapter_id and gm.user_id = g.user_id
                     where g.event_id = m.id and g.chapter_id = p_chapter_id and not g.cant),
           'my_pick', (select jsonb_build_object('cant', g.cant, 'picked_by', g.picked_by)
                         from public.council_event_going g
                        where g.event_id = m.id and g.chapter_id = p_chapter_id
                          and g.user_id = p_user_id),
           'my_roles', case when m.need_kind = 'roles' then (
                select coalesce(jsonb_agg(h.label order by h.label), '[]'::jsonb)
                  from public.council_role_holders(p_chapter_id, m.need_roles) h
                 where h.user_id = p_user_id) else '[]'::jsonb end,
           'open_roles', case when m.need_kind = 'roles' then (
                select coalesce(jsonb_agg(r.label), '[]'::jsonb)
                  from unnest(m.need_roles) as r(label)
                 where not exists (
                   select 1 from public.council_role_holders(p_chapter_id, m.need_roles) h
                    where h.label = r.label)) else '[]'::jsonb end,
           'my_check_in_at', (select i.checked_in_at from public.council_event_check_ins i
                               where i.event_id = m.id and i.user_id = p_user_id))
           order by m.starts_at, m.id), '[]'::jsonb)
    from mine m
    left join counts k on k.event_id = m.id;
$$;

-- A deleted account ------------------------------------------------------------

-- The picks and roles go. The sheet's rows stay, under the name the deleted
-- account now shows, so what a chapter sent still adds up.
create or replace function public.users_drop_council_event_picks()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  delete from public.council_event_going where user_id = new.id;
  delete from public.chapter_council_roles where user_id = new.id;
  return null;
end;
$$;

drop trigger if exists users_drop_council_event_picks on public.users;
create trigger users_drop_council_event_picks
  after update on public.users
  for each row
  when (new.deleted_at is not null)
  execute function public.users_drop_council_event_picks();

do $$
declare
  v_fn text;
begin
  foreach v_fn in array array[
    'council_event_needed(text, integer, text[], uuid)',
    'council_event_counts(uuid[], uuid)',
    'council_events_keep_needed()',
    'council_role_holders(uuid, text[])',
    'users_drop_council_event_picks()',
    'set_chapter_council_role(uuid, text, uuid, uuid)',
    'council_event_check_in(uuid, uuid, uuid, text, text)',
    'council_event_sheet(uuid, uuid)',
    'chapter_council_events(uuid, uuid, uuid, timestamptz)'
  ] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', v_fn);
    execute format('grant execute on function public.%s to service_role', v_fn);
  end loop;
end $$;
