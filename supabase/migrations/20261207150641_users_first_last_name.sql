-- A member's first and last name (Paul's pick 2026-12-07, for fraternal
-- order, which sorts each pledge class by last name). `display_name` stays
-- the name every surface shows; these two sit beside it so a list can sort
-- by last name without guessing.
--
-- How the three stay in step:
--   * The member's own profile edit (`PATCH /v1/users/me`) sends first and
--     last; the API writes `display_name` as the two joined with a space.
--   * Every other writer still writes `display_name` alone (sign-in sync, the
--     welcome screen, an officer's correction, account deletion). The trigger
--     below splits it: the last word is the last name and the rest is the
--     first name; one word is a first name with no last name. A write that
--     changes `first_name` or `last_name` itself is left as it is, so a
--     member whose last name is two words ("Van Buren") keeps the split they
--     chose.
--   * A deleted account (`deleted_at` set, see `anonymize_user`) holds
--     neither, like the rest of its profile.
--
-- Backfill: every existing row is split the same way, so what each member
-- sees doesn't change; `display_name` is not touched.

alter table public.users
  add column if not exists first_name text,
  add column if not exists last_name text;

alter table public.users drop constraint if exists users_first_name_length;
alter table public.users
  add constraint users_first_name_length
  check (first_name is null or char_length(first_name) between 1 and 100);

alter table public.users drop constraint if exists users_last_name_length;
alter table public.users
  add constraint users_last_name_length
  check (last_name is null or char_length(last_name) between 1 and 100);

-- The split, in one place: the trigger and the backfill both use it.
create or replace function public.split_display_name(p_name text)
returns table (first_name text, last_name text)
language sql
immutable
set search_path = public, pg_temp
as $$
  -- Collapse every whitespace run (tabs and newlines too) before trimming, so
  -- no edge space survives. Each part is cut to the 100-character checks: a
  -- name stored before the limits existed, or one the API counted shorter
  -- (variation selectors), must not fail the backfill or a name-only save.
  with cleaned as (
    select nullif(btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')), '') as n
  )
  select
    case
      when n is null then null
      when position(' ' in n) = 0 then left(n, 100)
      else left(regexp_replace(n, ' [^ ]+$', ''), 100)
    end,
    case
      when n is null or position(' ' in n) = 0 then null
      else left(substring(n from '[^ ]+$'), 100)
    end
  from cleaned;
$$;

create or replace function public.users_keep_name_parts()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_parts record;
begin
  if new.deleted_at is not null then
    new.first_name := null;
    new.last_name := null;
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.first_name is not null or new.last_name is not null then
      return new;
    end if;
  elsif new.display_name is not distinct from old.display_name
     or new.first_name is distinct from old.first_name
     or new.last_name is distinct from old.last_name then
    return new;
  end if;
  select * into v_parts from public.split_display_name(new.display_name);
  new.first_name := v_parts.first_name;
  new.last_name := v_parts.last_name;
  return new;
end;
$$;

drop trigger if exists users_keep_name_parts on public.users;
create trigger users_keep_name_parts
  before insert or update of display_name, first_name, last_name, deleted_at
  on public.users
  for each row execute function public.users_keep_name_parts();

-- A trigger function needs no grant (#830).
revoke execute on function public.users_keep_name_parts() from public, anon, authenticated;

-- Backfill. Writes only the two new columns; the trigger leaves a write that
-- sets them as it is.
update public.users u
   set first_name = s.first_name,
       last_name = s.last_name
  from public.users src
  cross join lateral public.split_display_name(src.display_name) s
 where u.id = src.id
   and src.deleted_at is null
   and u.first_name is null
   and u.last_name is null;

comment on column public.users.first_name is
  'Everything but the last word of display_name unless the member set it (2026-12-07).';
comment on column public.users.last_name is
  'The last word of display_name unless the member set it; null for a one-word name (2026-12-07). Fraternal order sorts by it.';
