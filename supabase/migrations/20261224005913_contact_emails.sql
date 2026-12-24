-- Several emails a member shares, one of them preferred (#8944, Paul
-- 2026-12-23), in place of the one email for after graduation (#8922).
--
-- 1. `users.contact_emails`: the emails the person added beside the one they
--    sign in with, each proved by a code. `users.contact_email`: the one they
--    prefer to be reached at, always one of those, or null for their sign-in
--    email. On `users`, because every read that shows a member has the row.
--    Constant defaults, so no row is rewritten.
--
-- 2. An alumnus's `alumni_email` moves over as their preferred one, which is
--    how their chapter sees it today, and leaves the old column, so that
--    removing it later removes it everywhere. Anyone else's stays behind: they
--    gave it to be shown after graduation, and nobody has seen it.
--
-- 3. `alumni_email_codes` is renamed to `contact_email_codes`, and its two
--    functions are made again under the new name. A match now adds the
--    address to the list. `remove_contact_email` and `prefer_contact_email`
--    change the list and the choice in one statement each.
--
-- 4. The account deletion trigger clears the new columns too.
--
-- Promotion: migration before the API, which needs it. An API from #8938
-- still running keeps reading `alumni_email`, so the column stays until no
-- deployed API names it (#8949). In between, that API shows an alumnus's
-- sign-in email and can't send or check a code, and says so. An older API
-- names none of this.
-- Check: select count(*) from public.users where cardinality(contact_emails) > 0;
--   is the number of alumni who had an `alumni_email`.
-- Rollback: a later forward migration that renames the table back, makes the
--   functions and trigger of 20261224000503 again, and drops the two columns.

alter table public.users
  add column if not exists contact_emails text[] not null default '{}',
  add column if not exists contact_email text;

alter table public.users
  drop constraint if exists users_contact_email_shared;
alter table public.users
  add constraint users_contact_email_shared
  check (contact_email is null or contact_email = any (contact_emails));

comment on column public.users.contact_emails is
  'Emails the person shares with their chapters beside their sign-in email, each proved by a code (#8944). Never used to sign in.';
comment on column public.users.contact_email is
  'The one of contact_emails they prefer to be reached at; null means their sign-in email (#8944).';

update public.users u
   set contact_emails = array[u.alumni_email],
       contact_email = u.alumni_email,
       alumni_email = null
 where u.alumni_email is not null
   and u.deleted_at is null
   and cardinality(u.contact_emails) = 0
   and exists (
     select 1
       from public.members m
       join public.roles r
         on r.chapter_id = m.chapter_id
        and r.system_key = 'ALUMNI'
        and r.id::text = any (m.role_ids)
      where m.user_id = u.id
   );

drop function if exists public.start_alumni_email_code(
  uuid, text, text, text, text, integer, integer, integer, integer, integer, integer
);
drop function if exists public.confirm_alumni_email_code(uuid, uuid, text, integer);

alter table public.alumni_email_codes rename to contact_email_codes;
alter table public.contact_email_codes
  rename constraint alumni_email_codes_pkey to contact_email_codes_pkey;
alter table public.contact_email_codes
  rename constraint alumni_email_codes_user_id_fkey to contact_email_codes_user_id_fkey;
alter table public.contact_email_codes
  rename constraint alumni_email_codes_attempts_check to contact_email_codes_attempts_check;
alter table public.contact_email_codes
  rename constraint alumni_email_codes_outcome_check to contact_email_codes_outcome_check;
alter index public.idx_alumni_email_codes_user rename to idx_contact_email_codes_user;
alter index public.idx_alumni_email_codes_email rename to idx_contact_email_codes_email;
alter index public.idx_alumni_email_codes_ip rename to idx_contact_email_codes_ip;
alter index public.idx_alumni_email_codes_created_at rename to idx_contact_email_codes_created_at;

comment on table public.contact_email_codes is
  'One-time codes for users.contact_emails (#8944). Stores a salted hash, never the code; rows older than a day are deleted when the next code is asked for.';

-- Counts the ceilings and stores a new code. Returns
-- `{ ok, reason, id, expires_at, retry_after_seconds }`, where reason is one
-- of `cooldown`, `address_limit`, `ip_limit`, `account_limit`.
create or replace function public.start_contact_email_code(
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
  perform pg_advisory_xact_lock(hashtextextended('contact_email_code:addr:' || v_key, 0));
  if p_ip_hash is not null then
    perform pg_advisory_xact_lock(hashtextextended('contact_email_code:ip:' || p_ip_hash, 0));
  end if;
  perform pg_advisory_xact_lock(hashtextextended('contact_email_code:user:' || p_user_id::text, 0));

  delete from public.contact_email_codes
   where created_at < now() - interval '1 day';

  -- A code that was used starts no wait, so several can be added in a row.
  select max(created_at) into v_last
    from public.contact_email_codes
   where user_id = p_user_id
     and (closed_at is null or outcome = 'exhausted');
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
        from public.contact_email_codes
       where public.school_email_key(email) = v_key and created_at > v_since
      union all
      select 2, 'ip_limit', count(*), min(created_at), p_max_per_ip
        from public.contact_email_codes
       where ip_hash = p_ip_hash and created_at > v_since
      union all
      select 3, 'account_limit', count(*), min(created_at), p_max_per_account
        from public.contact_email_codes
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
  insert into public.contact_email_codes (
    user_id, email, code_salt, code_hash, ip_hash, expires_at
  ) values (
    p_user_id, v_email, p_code_salt, p_code_hash, p_ip_hash, v_expires
  )
  returning id into v_id;

  return jsonb_build_object('ok', true, 'id', v_id, 'expires_at', v_expires);
end;
$$;

revoke all on function public.start_contact_email_code(
  uuid, text, text, text, text, integer, integer, integer, integer, integer, integer
) from public, anon, authenticated;
grant execute on function public.start_contact_email_code(
  uuid, text, text, text, text, integer, integer, integer, integer, integer, integer
) to service_role;

-- Checks a code against one of the account's open codes, and on a match adds
-- its address to the account's emails in the same transaction. The API hashes
-- the typed code with the row's salt. Returns
-- `{ ok, reason, contact_email, contact_emails }`, where reason is one of
-- `no_code`, `expired`, `too_many_attempts`, `wrong_code`, `limit`.
create or replace function public.confirm_contact_email_code(
  p_user_id      uuid,
  p_code_id      uuid,
  p_code_hash    text,
  p_max_attempts integer,
  p_max_emails   integer
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row public.contact_email_codes;
  v_spent boolean;
  v_preferred text;
  v_emails text[];
begin
  select * into v_row
    from public.contact_email_codes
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
    update public.contact_email_codes
       set attempts = attempts + 1,
           closed_at = case when v_spent then now() end,
           outcome = case when v_spent then 'exhausted' end
     where id = v_row.id;
    return jsonb_build_object('ok', false, 'reason',
      case when v_spent then 'too_many_attempts' else 'wrong_code' end);
  end if;

  update public.users
     set contact_emails = case
           when v_row.email = any (contact_emails) then contact_emails
           else contact_emails || v_row.email
         end
   where id = p_user_id
     and deleted_at is null
     and (v_row.email = any (contact_emails)
          or cardinality(contact_emails) < p_max_emails)
  returning contact_email, contact_emails into v_preferred, v_emails;
  if not found then
    -- Full, or an account deleted while the code was out, which has no codes.
    return jsonb_build_object('ok', false, 'reason', 'limit');
  end if;

  update public.contact_email_codes
     set closed_at = now(),
         outcome = case when id = v_row.id then 'verified' else 'superseded' end
   where user_id = p_user_id and closed_at is null;

  return jsonb_build_object(
    'ok', true, 'contact_email', v_preferred, 'contact_emails', to_jsonb(v_emails)
  );
end;
$$;

revoke all on function public.confirm_contact_email_code(uuid, uuid, text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.confirm_contact_email_code(uuid, uuid, text, integer, integer)
  to service_role;

-- Takes an address off the account; a preferred one leaves the choice to the
-- sign-in email. No row for a deleted account.
create or replace function public.remove_contact_email(p_user_id uuid, p_email text)
returns table (contact_email text, contact_emails text[])
language sql
security definer
set search_path = public, pg_temp
as $$
  update public.users u
     set contact_emails = array_remove(u.contact_emails, p_email),
         contact_email = nullif(u.contact_email, p_email)
   where u.id = p_user_id and u.deleted_at is null
  returning u.contact_email, u.contact_emails;
$$;

revoke all on function public.remove_contact_email(uuid, text)
  from public, anon, authenticated;
grant execute on function public.remove_contact_email(uuid, text) to service_role;

-- Sets the preferred address; null is the sign-in email. No row when the
-- address isn't one of theirs, or for a deleted account.
create or replace function public.prefer_contact_email(p_user_id uuid, p_email text)
returns table (contact_email text, contact_emails text[])
language sql
security definer
set search_path = public, pg_temp
as $$
  update public.users u
     set contact_email = p_email
   where u.id = p_user_id
     and u.deleted_at is null
     and (p_email is null or p_email = any (u.contact_emails))
  returning u.contact_email, u.contact_emails;
$$;

revoke all on function public.prefer_contact_email(uuid, text)
  from public, anon, authenticated;
grant execute on function public.prefer_contact_email(uuid, text) to service_role;

-- Before the update, so the row the scrub returns is already without them.
create or replace function public.users_clear_contact_emails()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  new.alumni_email := null;
  new.contact_email := null;
  new.contact_emails := '{}';
  delete from public.contact_email_codes where user_id = new.id;
  return new;
end;
$$;

revoke execute on function public.users_clear_contact_emails()
  from public, anon, authenticated;

drop trigger if exists users_clear_alumni_email on public.users;
drop function if exists public.users_clear_alumni_email();
drop trigger if exists users_clear_contact_emails on public.users;
create trigger users_clear_contact_emails
  before update on public.users
  for each row
  when (new.deleted_at is not null)
  execute function public.users_clear_contact_emails();
