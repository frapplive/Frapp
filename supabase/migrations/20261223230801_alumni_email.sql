-- A member's email for after graduation (#8922, Paul 2026-12-23): optional,
-- proved by a six-digit code before it is used, and shown to their chapters
-- in place of their sign-in email once they are an alumnus. It never signs
-- anyone in: nothing in Auth reads it.
--
-- 1. `users.alumni_email`, null until a code for it was typed. No backfill.
--
-- 2. `alumni_email_codes`: the one-time codes, `school_email_verifications`'s
--    shape without a school. The code itself is never stored, only a salted
--    hash; rows older than a day go when the next code is asked for.
--    `start_alumni_email_code` counts the ceilings (per address, per IP, per
--    account over a rolling window) under advisory locks, so they hold across
--    API replicas; `confirm_alumni_email_code` owns the try count and writes
--    `users.alumni_email` in the same transaction.
--
-- 3. Account deletion. A trigger on the tombstone clears the address and
--    deletes the codes, so the next migration that redefines `anonymize_user`
--    can't drop it (as 20261124182353 did for school emails).
--
-- The new table: RLS on, no policies, no realtime. The API reaches it through
-- the service role; the functions are service-role only.
--
-- Locks. Adding a nullable column and the trigger take a brief lock on
-- `users`; no row is written.
--
-- Undo: drop trigger users_clear_alumni_email on public.users;
--       drop function public.users_clear_alumni_email(),
--         public.confirm_alumni_email_code(uuid, uuid, text, integer),
--         public.start_alumni_email_code(uuid, text, text, text, text,
--           integer, integer, integer, integer, integer, integer);
--       drop table public.alumni_email_codes;
--       alter table public.users drop column alumni_email;

alter table public.users
  add column if not exists alumni_email text;

alter table public.users
  drop constraint if exists users_alumni_email_length;
alter table public.users
  add constraint users_alumni_email_length
  check (alumni_email is null or char_length(alumni_email) <= 254);

comment on column public.users.alumni_email is
  'The email the person gave for after graduation, proved by a code (#8922). Shown to their chapters instead of email once they are an alumnus. Never used to sign in.';

create table if not exists public.alumni_email_codes (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.users(id) on delete cascade,
  email      text not null,
  code_salt  text not null,
  code_hash  text not null,
  ip_hash    text,
  attempts   integer not null default 0
             constraint alumni_email_codes_attempts_check
             check (attempts >= 0),
  expires_at timestamptz not null,
  closed_at  timestamptz,
  outcome    text
             constraint alumni_email_codes_outcome_check
             check (outcome in ('verified', 'superseded', 'exhausted')),
  created_at timestamptz not null default now()
);

create index if not exists idx_alumni_email_codes_user
  on public.alumni_email_codes (user_id, created_at desc);
create index if not exists idx_alumni_email_codes_email
  on public.alumni_email_codes (public.school_email_key(email), created_at);
create index if not exists idx_alumni_email_codes_ip
  on public.alumni_email_codes (ip_hash, created_at);
create index if not exists idx_alumni_email_codes_created_at
  on public.alumni_email_codes (created_at);

alter table public.alumni_email_codes enable row level security;

comment on table public.alumni_email_codes is
  'One-time codes for users.alumni_email (#8922). Stores a salted hash, never the code; rows older than a day are deleted when the next code is asked for.';

-- Counts the ceilings and stores a new code. Returns
-- `{ ok, reason, id, expires_at, retry_after_seconds }`, where reason is one
-- of `cooldown`, `address_limit`, `ip_limit`, `account_limit`.
create or replace function public.start_alumni_email_code(
  p_user_id          uuid,
  p_email            text,
  p_code_salt        text,
  p_code_hash        text,
  p_ip_hash          text,
  p_ttl_seconds      integer,
  p_window_seconds   integer,
  p_max_per_address  integer,
  p_max_per_ip       integer,
  p_max_per_account  integer,
  p_cooldown_seconds integer
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_email text := lower(btrim(p_email));
  -- One mailbox, whatever its `+tag`, as the school codes count it.
  v_key text := public.school_email_key(p_email);
  v_since timestamptz := now() - make_interval(secs => p_window_seconds);
  v_last timestamptz;
  v_reason text;
  v_oldest timestamptz;
  v_id uuid;
  v_expires timestamptz;
begin
  -- Fixed order: address, IP, account.
  perform pg_advisory_xact_lock(hashtextextended('alumni_email_code:addr:' || v_key, 0));
  if p_ip_hash is not null then
    perform pg_advisory_xact_lock(hashtextextended('alumni_email_code:ip:' || p_ip_hash, 0));
  end if;
  perform pg_advisory_xact_lock(hashtextextended('alumni_email_code:user:' || p_user_id::text, 0));

  delete from public.alumni_email_codes
   where created_at < now() - interval '1 day';

  select max(created_at) into v_last
    from public.alumni_email_codes where user_id = p_user_id;
  if v_last > now() - make_interval(secs => p_cooldown_seconds) then
    return jsonb_build_object(
      'ok', false, 'reason', 'cooldown',
      'retry_after_seconds',
      ceil(extract(epoch from (v_last + make_interval(secs => p_cooldown_seconds) - now())))::integer
    );
  end if;

  -- The first ceiling that is full, and when its oldest code leaves the window.
  select l.reason, l.oldest into v_reason, v_oldest
    from (
      select 1 as place, 'address_limit' as reason, count(*) as sent,
             min(created_at) as oldest, p_max_per_address as most
        from public.alumni_email_codes
       where public.school_email_key(email) = v_key and created_at > v_since
      union all
      select 2, 'ip_limit', count(*), min(created_at), p_max_per_ip
        from public.alumni_email_codes
       where ip_hash = p_ip_hash and created_at > v_since
      union all
      select 3, 'account_limit', count(*), min(created_at), p_max_per_account
        from public.alumni_email_codes
       where user_id = p_user_id and created_at > v_since
    ) l
   where l.sent >= l.most
   order by l.place
   limit 1;
  if v_reason is not null then
    return jsonb_build_object(
      'ok', false, 'reason', v_reason,
      'retry_after_seconds',
      greatest(1, ceil(extract(epoch from (v_oldest + make_interval(secs => p_window_seconds) - now())))::integer)
    );
  end if;

  -- Earlier open codes stay open: the API checks only the newest, and deletes
  -- this row if its email doesn't go out, so a failed send leaves the code
  -- already in the person's inbox working. A match closes them all.
  v_expires := now() + make_interval(secs => p_ttl_seconds);
  insert into public.alumni_email_codes (
    user_id, email, code_salt, code_hash, ip_hash, expires_at
  ) values (
    p_user_id, v_email, p_code_salt, p_code_hash, p_ip_hash, v_expires
  )
  returning id into v_id;

  return jsonb_build_object('ok', true, 'id', v_id, 'expires_at', v_expires);
end;
$$;

revoke all on function public.start_alumni_email_code(
  uuid, text, text, text, text, integer, integer, integer, integer, integer, integer
) from public, anon, authenticated;
grant execute on function public.start_alumni_email_code(
  uuid, text, text, text, text, integer, integer, integer, integer, integer, integer
) to service_role;

-- Checks a code against one of the account's open codes, and on a match
-- stores its address in the same transaction. The API hashes the typed code
-- with the row's salt. Returns `{ ok, reason, email }`, where reason is one of
-- `no_code`, `expired`, `too_many_attempts`, `wrong_code`.
create or replace function public.confirm_alumni_email_code(
  p_user_id      uuid,
  p_code_id      uuid,
  p_code_hash    text,
  p_max_attempts integer
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row public.alumni_email_codes;
  v_spent boolean;
begin
  select * into v_row
    from public.alumni_email_codes
   where id = p_code_id and user_id = p_user_id
   for update;

  if not found or v_row.closed_at is not null then
    return jsonb_build_object('ok', false, 'reason',
      case when v_row.outcome = 'exhausted' then 'too_many_attempts' else 'no_code' end);
  end if;
  if v_row.expires_at <= now() then
    return jsonb_build_object('ok', false, 'reason', 'expired');
  end if;

  if v_row.code_hash is distinct from p_code_hash then
    v_spent := v_row.attempts + 1 >= p_max_attempts;
    update public.alumni_email_codes
       set attempts = attempts + 1,
           closed_at = case when v_spent then now() end,
           outcome = case when v_spent then 'exhausted' end
     where id = v_row.id;
    return jsonb_build_object('ok', false, 'reason',
      case when v_spent then 'too_many_attempts' else 'wrong_code' end);
  end if;

  -- An account deleted while the code was out keeps no address.
  update public.users
     set alumni_email = v_row.email
   where id = p_user_id and deleted_at is null;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'no_code');
  end if;

  update public.alumni_email_codes
     set closed_at = now(),
         outcome = case when id = v_row.id then 'verified' else 'superseded' end
   where user_id = p_user_id and closed_at is null;

  return jsonb_build_object('ok', true, 'email', v_row.email);
end;
$$;

revoke all on function public.confirm_alumni_email_code(uuid, uuid, text, integer)
  from public, anon, authenticated;
grant execute on function public.confirm_alumni_email_code(uuid, uuid, text, integer)
  to service_role;

-- Before the update, so the row the scrub returns is already without it.
create or replace function public.users_clear_alumni_email()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  new.alumni_email := null;
  delete from public.alumni_email_codes where user_id = new.id;
  return new;
end;
$$;

revoke execute on function public.users_clear_alumni_email()
  from public, anon, authenticated;

drop trigger if exists users_clear_alumni_email on public.users;
create trigger users_clear_alumni_email
  before update on public.users
  for each row
  when (new.deleted_at is not null)
  execute function public.users_clear_alumni_email();
