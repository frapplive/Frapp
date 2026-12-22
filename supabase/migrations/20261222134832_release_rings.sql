-- Release rings: which build of the apps each person gets, beta or stable
-- (#7336, epic #7333; `spec/behavior/release-rings.md`).
--
-- Two new, empty tables and one read:
--   chapter_release_rings  a chapter's ring. No row is stable.
--   user_release_rings     one person's own ring, over their chapter's. No
--                          row follows the chapter.
--   release_ring_of        both answers for one person, in one trip.
-- Nothing reads a ring until the web and phone apps do (#7339, #7340), so
-- every person stays on the one build there is.
--
-- RLS on, no policy and no client grant: only the API reads or writes them,
-- so nobody can move themselves onto a ring from a client.
--
-- Promotion: apply before the API that reads it. Additive, writes no rows.
-- Check: select count(*) from chapter_release_rings;  -- 0 right after
-- Rollback: a forward migration that drops trigger
-- users_drop_user_release_ring on public.users, then functions
-- user_release_ring_drop_for_deleted_user() and release_ring_of(uuid), then
-- both tables, once no deployed API reads them.

create table if not exists public.chapter_release_rings (
  chapter_id uuid primary key references public.chapters(id) on delete cascade,
  ring text not null check (ring in ('beta', 'stable')),
  set_at timestamptz not null default now()
);

create table if not exists public.user_release_rings (
  user_id uuid primary key references public.users(id) on delete cascade,
  ring text not null check (ring in ('beta', 'stable')),
  set_by uuid references public.users(id) on delete set null,
  set_at timestamptz not null default now()
);

alter table public.chapter_release_rings enable row level security;
alter table public.user_release_rings enable row level security;
revoke all on table public.chapter_release_rings from anon, authenticated;
revoke all on table public.user_release_rings from anon, authenticated;

comment on table public.chapter_release_rings is
  'The release ring a chapter''s members get, beta or stable (#7336). No row is stable. Set by hand; API only (RLS on, no policy).';
comment on table public.user_release_rings is
  'One person''s own release ring, over their chapter''s (#7336). No row follows the chapter. API only (RLS on, no policy).';
comment on column public.user_release_rings.set_by is
  'The users.id of the officer who set it.';

-- What one person's ring is made of: their own row, and what they get
-- without one. The default is beta when they belong to a beta chapter and
-- don't hold that chapter's Alumni role (Paul, 2026-12-07: grads default to
-- stable), and stable for everyone else, a deleted account included.
create or replace function public.release_ring_of(p_user_id uuid)
returns table (own_ring text, default_ring text)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select
    (select r.ring
       from public.user_release_rings r
      where r.user_id = p_user_id),
    case when exists (
      select 1
        from public.members m
        join public.users u
          on u.id = m.user_id
         and u.deleted_at is null
        join public.chapter_release_rings c
          on c.chapter_id = m.chapter_id
         and c.ring = 'beta'
       where m.user_id = p_user_id
         and not exists (
           select 1
             from public.roles a
            where a.chapter_id = m.chapter_id
              and a.system_key = 'ALUMNI'
              and a.id::text = any (m.role_ids)
         )
    ) then 'beta' else 'stable' end;
$$;

comment on function public.release_ring_of(uuid) is
  'One person''s own release ring (null when none is set) and the ring they get without one (#7336). Always one row. Service role only.';

do $$
declare
  v_fn text := 'public.release_ring_of(uuid)';
begin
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
end $$;

-- A person's row goes with their account. `anonymize_user` keeps the users
-- row as a tombstone, so the cascade above never fires for it.
create or replace function public.user_release_ring_drop_for_deleted_user()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  delete from public.user_release_rings where user_id = new.id;
  return new;
end;
$$;

revoke execute on function public.user_release_ring_drop_for_deleted_user()
  from public, anon, authenticated;

drop trigger if exists users_drop_user_release_ring on public.users;
create trigger users_drop_user_release_ring
  after update of deleted_at on public.users
  for each row
  when (new.deleted_at is not null and old.deleted_at is null)
  execute function public.user_release_ring_drop_for_deleted_user();
