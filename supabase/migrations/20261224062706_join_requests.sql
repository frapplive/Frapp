-- Asking to join a council that's already on Frapp (#8757, epic #5833;
-- `spec/architecture/school-layer.md` § 5.3 "Asking to join").
--
-- A school has one council of each type, so the second person who tries to
-- start it needs a way in. They ask; whoever can invite people to the council
-- sends the normal invite, or puts the ask away.
--
-- * `join_requests`: one row per person and council (`chapter_id`, since a
--   council is a `chapters` row; #8086 can use the same table for chapters).
--   Asking again within a week of the last ask changes nothing, whatever the
--   council did with it, so nobody can be nagged and nobody is told they were
--   turned away.
-- * `ask_to_join` records an ask, in one statement, so two taps are one ask.
-- * `school_councils` is a school's councils as someone verified there sees
--   them: who started each, and where the caller stands with it.
-- * `open_join_requests` is what the council's officers see: who is asking,
--   with the school address they proved. Someone who has left the school is
--   not listed.
-- * An ask goes once the person is in the council, however they got in, so
--   it doesn't come back if they leave; and with their account.
--
-- Posture: RLS on with no policy and no client grant; the API reaches the
-- table and the functions through the service role, and checks the school
-- membership or the council permission first.
--
-- Promotion: apply before the API that calls these. No data step.
-- Rollback: a forward migration that drops the triggers
-- users_drop_join_requests on public.users and members_drop_join_request on
-- public.members with their functions, then functions
-- open_join_requests(uuid), school_councils(uuid, uuid) and
-- ask_to_join(uuid, uuid), then the table, once no deployed API reads them.

create table if not exists public.join_requests (
  id          uuid primary key default gen_random_uuid(),
  chapter_id  uuid not null references public.chapters(id) on delete cascade,
  user_id     uuid not null references public.users(id) on delete cascade,
  status      text not null default 'open'
              constraint join_requests_status_check
              check (status in ('open', 'accepted', 'dismissed')),
  asked_at    timestamptz not null default now(),
  decided_by  uuid references public.users(id) on delete set null,
  decided_at  timestamptz,
  constraint join_requests_one_per_person unique (chapter_id, user_id)
);

create index if not exists idx_join_requests_user
  on public.join_requests (user_id);
create index if not exists idx_join_requests_decided_by
  on public.join_requests (decided_by) where decided_by is not null;

alter table public.join_requests enable row level security;
revoke all on table public.join_requests from anon, authenticated;

comment on table public.join_requests is
  'People asking to join a council that is already on Frapp (#8757). API only (RLS on, no policy).';

-- `anonymize_user` keeps the `users` row as a tombstone, so the cascade above
-- never fires for a deleted account.
create or replace function public.users_drop_join_requests()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  delete from public.join_requests where user_id = new.id;
  return null;
end;
$$;

revoke all on function public.users_drop_join_requests()
  from public, anon, authenticated;

drop trigger if exists users_drop_join_requests on public.users;
create trigger users_drop_join_requests
  after update of deleted_at on public.users
  for each row
  when (new.deleted_at is not null and old.deleted_at is null)
  execute function public.users_drop_join_requests();

-- Joining answers the ask, by its invite or any other way in.
create or replace function public.members_drop_join_request()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  delete from public.join_requests
   where chapter_id = new.chapter_id and user_id = new.user_id;
  return null;
end;
$$;

revoke all on function public.members_drop_join_request()
  from public, anon, authenticated;

drop trigger if exists members_drop_join_request on public.members;
create trigger members_drop_join_request
  after insert on public.members
  for each row
  execute function public.members_drop_join_request();

-- True when the ask is new, so its officers are told; false when it stands
-- already or the person is in.
create or replace function public.ask_to_join(
  p_chapter_id uuid,
  p_user_id    uuid
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if exists (
    select 1 from public.members m
     where m.chapter_id = p_chapter_id and m.user_id = p_user_id
  ) then
    return false;
  end if;
  insert into public.join_requests as j (chapter_id, user_id)
  values (p_chapter_id, p_user_id)
  on conflict (chapter_id, user_id) do update
     set status = 'open', asked_at = now(), decided_by = null, decided_at = null
   where j.asked_at < now() - interval '7 days';
  return found;
end;
$$;

revoke all on function public.ask_to_join(uuid, uuid) from public, anon, authenticated;
grant execute on function public.ask_to_join(uuid, uuid) to service_role;

create or replace function public.school_councils(
  p_school_id uuid,
  p_user_id   uuid
)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', c.id,
           'name', c.name,
           'council_type', c.council_type,
           'started_by_name', u.display_name,
           'standing', case
             when m.user_id is not null then 'member'
             when j.asked_at >= now() - interval '7 days' then 'asked'
             else 'none'
           end
         ) order by c.created_at, c.id), '[]'::jsonb)
    from public.chapters c
    left join public.council_reviews r on r.council_id = c.id
    left join public.users u on u.id = r.started_by and u.deleted_at is null
    left join public.members m on m.chapter_id = c.id and m.user_id = p_user_id
    left join public.join_requests j on j.chapter_id = c.id and j.user_id = p_user_id
   where c.kind = 'council' and c.council_school_id = p_school_id
     -- One that stopped while it was being made isn't there to join (#8895).
     and (r.started_title is not null
          or exists (select 1 from public.members any_m where any_m.chapter_id = c.id));
$$;

revoke all on function public.school_councils(uuid, uuid) from public, anon, authenticated;
grant execute on function public.school_councils(uuid, uuid) to service_role;

create or replace function public.open_join_requests(p_chapter_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', j.id,
           'name', u.display_name,
           'account_email', u.email,
           'school_email', sm.verified_email,
           'asked_at', j.asked_at
         ) order by j.asked_at, j.id), '[]'::jsonb)
    from public.join_requests j
    join public.chapters c on c.id = j.chapter_id
    join public.users u on u.id = j.user_id and u.deleted_at is null
    join public.school_members sm
      on sm.user_id = u.id and sm.school_id = c.council_school_id and sm.left_at is null
   where j.chapter_id = p_chapter_id
     and j.status = 'open';
$$;

revoke all on function public.open_join_requests(uuid) from public, anon, authenticated;
grant execute on function public.open_join_requests(uuid) to service_role;
