-- Which app each member last used, on which version, and on which day
-- (#6611): the web dashboard, the phone app, or the desktop app, which loads
-- the web app and names itself in `X-Client-Version` (`desktop-windows/0.4.1`).
-- PostHog reads the desktop app as `web`, and the API reads this from
-- requests it already gets.
--
-- One row per member and app, written at most once a UTC day: the first
-- request of the day names the platform and version, so two devices on one
-- app don't rewrite it in turn. The API remembers the day it last wrote, and
-- `record_member_app_seen` skips a row that already holds today's date, so a
-- repeat from another API instance writes nothing either. No IP address, no
-- user agent string, no content: the app, the kind of device, the version and
-- a date.
--
-- A member's rows go with their account (data-retention.md: current-state
-- data is deleted outright). `anonymize_user` keeps the `users` row as a
-- tombstone, so the foreign key's cascade never fires: a trigger on
-- `users.deleted_at` deletes them, and the function writes nothing for a
-- tombstone, so a request still in flight during the deletion can't put one
-- back.
--
-- RLS on and no policies, and no client grants: only the service role reads
-- or writes it. Additive: one new, empty table, two new functions and a new
-- trigger.

create table if not exists public.member_app_seen (
  user_id uuid not null references public.users(id) on delete cascade,
  app text not null check (app in ('web', 'mobile', 'desktop')),
  -- `ios` / `android` for the phone app, `mac` / `windows` / `linux` for the
  -- desktop app; null for the web dashboard, which doesn't say.
  platform text check (platform in ('ios', 'android', 'mac', 'windows', 'linux')),
  -- The version as the client reports it (`0.13`, `0.4.1`), and the phone
  -- app's build number; null where the client sends none (the web dashboard).
  version text check (version ~ '^\d{1,9}(\.\d{1,9}){0,2}$'),
  build integer check (build >= 0),
  -- The UTC day recorded: the latest day the member used the app.
  last_seen_on date not null,
  primary key (user_id, app)
);

alter table public.member_app_seen enable row level security;
revoke all on table public.member_app_seen from anon, authenticated;

comment on table public.member_app_seen is
  'Which app (web, mobile, desktop) each member last used, its platform and version, and the UTC day, one row per member and app, written by the API at most once a day (#6611). Service role only. See 20261205014255_member_app_seen.sql.';

-- Insert the row, or move it to today with this platform and version. A row
-- that already holds today's date is left as it is, whatever device asks, and
-- nothing is written for a deleted account. Returns whether a row was written.
create or replace function public.record_member_app_seen(
  p_user_id uuid,
  p_app text,
  p_platform text,
  p_version text,
  p_build integer
)
returns boolean
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  insert into public.member_app_seen as seen
    (user_id, app, platform, version, build, last_seen_on)
  select p_user_id, p_app, p_platform, p_version, p_build,
         (now() at time zone 'utc')::date
  from public.users u
  where u.id = p_user_id
    and u.deleted_at is null
  on conflict (user_id, app) do update
    set platform = excluded.platform,
        version = excluded.version,
        build = excluded.build,
        last_seen_on = excluded.last_seen_on
    where seen.last_seen_on is distinct from excluded.last_seen_on;
  return found;
end;
$$;

comment on function public.record_member_app_seen(uuid, text, text, text, integer) is
  'Records that a member used an app today (#6611): inserts the member_app_seen row, or moves it to today and this platform, version and build; a row already holding today''s date is left alone, and a deleted account gets nothing. Returns whether a row was written. Service role only.';

do $$
declare
  v_fn text := 'public.record_member_app_seen(uuid, text, text, text, integer)';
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

-- A member's rows go with their account (see the header).
create or replace function public.member_app_seen_drop_for_deleted_user()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  delete from public.member_app_seen where user_id = new.id;
  return new;
end;
$$;

revoke execute on function public.member_app_seen_drop_for_deleted_user()
  from public, anon, authenticated;

drop trigger if exists users_drop_member_app_seen on public.users;
create trigger users_drop_member_app_seen
  after update of deleted_at on public.users
  for each row
  when (new.deleted_at is not null and old.deleted_at is null)
  execute function public.member_app_seen_drop_for_deleted_user();
