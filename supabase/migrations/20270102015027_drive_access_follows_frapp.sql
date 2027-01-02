-- Who can open a chapter's folders in Google Drive follows Frapp (#6598).
--
-- spec/behavior/chapter-docs.md § Access in Google Drive owns the rule. Once an
-- officer turns it on, the API gives each member's own Google account, and each
-- role's email, the folders Frapp shows them, and takes off everyone else. Who
-- should have a folder is worked out in the API (`document-access.ts`) and
-- nowhere here: the database only says that a chapter has something to look at.
--
-- 1. `chapter_document_folders.drive_parent_id`: the Drive folder a synced
--    folder sits in. Names can't say: a deep one is shortened with "…".
--    `create_drive_folder_inside` writes it too. And
--    `chapter_drive_connections.folders_elsewhere`: folders in the connected one
--    that feed another chapter, so that one chapter's people can't be let into
--    another's.
-- 2. `role_emails`: one Google account per role, such as the president's, that
--    passes from officer to officer. Proved by the same emailed code as a
--    member's contact email, so `contact_email_codes` gains `role_id`, and the
--    checking of a code moves into `check_email_code`, which both callers use.
-- 3. `chapter_drive_access`: a chapter's review or its running sync, leased to
--    one API copy at a time. No row means it is off, which is every chapter.
--    With it, `..._folders` holds who could open each Drive folder when the API
--    last read it, and `..._accounts` Google's id for each address Frapp shares
--    with, since Google may write the address another way. Both go with the row.
-- 4. Triggers that mark the chapter due, as the save commits, when a member, a
--    role, a folder's lists, a role's email, a Google account or the connection
--    changes. They only ever update a row that exists, so they cost one indexed
--    look-up for a chapter that has it off.
-- 5. `chapter_google_accounts`: each member's Google account, from the sign-in
--    they proved it with. `claim_chapter_drive_access`: what the worker takes
--    next. `scheduled_work_due` learns the new job.
--
-- RLS on and no policies on the new tables: the API (service role) only.
--
-- Promotion: migration before the API, which needs it. An API from before this
-- keeps working: the new argument has a default and the new columns are null.
-- It files no role's code, so none can be confirmed as a contact email.
-- Check: select count(*) from public.chapter_drive_access; is 0.
-- The trigger on auth.identities is one Supabase's dump leaves out:
-- scripts/db-restore.sh.
-- Rollback: a forward migration that drops the three tables, `role_emails`, the
-- functions and triggers named here, and re-runs the two code functions of
-- 20261224022932, `scheduled_work_due` of 20261207034842 and
-- `create_drive_folder_inside` of 20270102002850. Drive keeps whatever access
-- it has.

-- Creating a trigger waits for writes to its table and holds new ones back.
-- Give up after 5 seconds instead of holding every save.
set local lock_timeout = '5s';

-- 1. ------------------------------------------------------------------------

alter table public.chapter_document_folders
  add column if not exists drive_parent_id text;

comment on column public.chapter_document_folders.drive_parent_id is
  'The Drive folder this one sits in, written by the sync; null on the connected folder, on one made in Frapp, and until the sync next reads it.';

alter table public.chapter_drive_connections
  add column if not exists folders_elsewhere integer not null default 0;

comment on column public.chapter_drive_connections.folders_elsewhere is
  'Folders in the connected one that are another chapter''s connected folder, as the last finished sync found. Access in Drive can''t be turned on with any.';

-- As 20270102002850's, and the folder it goes in is where it sits in Drive too.
create or replace function public.create_drive_folder_inside(
  p_chapter_id uuid,
  p_parent_id uuid,
  p_name text,
  p_sort_order integer,
  p_drive_folder_id text
)
returns setof public.chapter_document_folders
language sql
security invoker
set search_path = public, pg_temp
as $$
  with parent as (
    select f.who_can_see, f.can_edit, f.can_manage, f.drive_folder_id
      from public.chapter_document_folders f
     where f.id = p_parent_id
       and f.chapter_id = p_chapter_id
       for update
  )
  insert into public.chapter_document_folders
    (chapter_id, name, sort_order, who_can_see, can_edit, can_manage,
     drive_folder_id, drive_parent_id)
  select p_chapter_id, p_name, p_sort_order,
         p.who_can_see, p.can_edit, p.can_manage,
         p_drive_folder_id, p.drive_folder_id
    from parent p
  returning *;
$$;

-- 2. ------------------------------------------------------------------------

create table if not exists public.role_emails (
  role_id uuid primary key references public.roles (id) on delete cascade,
  chapter_id uuid not null references public.chapters (id) on delete cascade,
  email text not null,
  set_by uuid not null references public.users (id),
  verified_at timestamptz not null default now(),
  constraint role_emails_email_plain check (email = lower(btrim(email)) and email <> '')
);

create index if not exists role_emails_chapter on public.role_emails (chapter_id);

alter table public.role_emails enable row level security;

comment on table public.role_emails is
  'The Google account a role keeps when its officer changes, such as the president''s (#6598). Proved by a code. One per role.';

alter table public.contact_email_codes
  add column if not exists role_id uuid references public.roles (id) on delete cascade;

create index if not exists idx_contact_email_codes_role
  on public.contact_email_codes (role_id)
  where role_id is not null;

comment on column public.contact_email_codes.role_id is
  'The role the address is for (`role_emails`), or null for the person''s own contact email.';

-- Another argument makes another function, so the old one goes first.
drop function if exists public.start_contact_email_code(
  uuid, text, text, text, text, integer, integer, integer, integer, integer, integer
);

-- As 20261224022932's, with the role the code is for. Counts the ceilings and
-- stores a new code. Returns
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
  p_cooldown_seconds integer,
  p_role_id          uuid default null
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
    user_id, role_id, email, code_salt, code_hash, ip_hash, expires_at
  ) values (
    p_user_id, p_role_id, v_email, p_code_salt, p_code_hash, p_ip_hash, v_expires
  )
  returning id into v_id;

  return jsonb_build_object('ok', true, 'id', v_id, 'expires_at', v_expires);
end;
$$;

-- Checks a typed code against one of the account's open codes. Returns
-- `{ ok, reason, email }`, where reason is one of `no_code`, `expired`,
-- `too_many_attempts`, `wrong_code`. The API hashes the typed code with the
-- row's salt. The caller, in the same transaction, uses the address and closes
-- the codes (`close_email_codes`).
create or replace function public.check_email_code(
  p_user_id      uuid,
  p_role_id      uuid,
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
  v_row public.contact_email_codes;
  v_spent boolean;
begin
  select * into v_row
    from public.contact_email_codes
   where id = p_code_id
     and user_id = p_user_id
     and role_id is not distinct from p_role_id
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

  return jsonb_build_object('ok', true, 'email', v_row.email);
end;
$$;

-- Closes the account's open codes for one purpose once one of them matched.
create or replace function public.close_email_codes(
  p_user_id uuid,
  p_role_id uuid,
  p_code_id uuid
)
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  update public.contact_email_codes
     set closed_at = now(),
         outcome = case when id = p_code_id then 'verified' else 'superseded' end
   where user_id = p_user_id
     and role_id is not distinct from p_role_id
     and closed_at is null;
$$;

-- As 20261224022932's, its checks now `check_email_code`'s. Returns
-- `{ ok, reason, contact_email, contact_emails }`, where reason may also be
-- `limit`.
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
  v_check jsonb := public.check_email_code(
    p_user_id, null, p_code_id, p_code_hash, p_max_attempts);
  v_email text := v_check ->> 'email';
  v_preferred text;
  v_emails text[];
begin
  if not (v_check ->> 'ok')::boolean then
    return v_check;
  end if;

  update public.users
     set contact_emails = case
           when v_email = any (contact_emails) then contact_emails
           else contact_emails || v_email
         end
   where id = p_user_id
     and deleted_at is null
     and (v_email = any (contact_emails)
          or cardinality(contact_emails) < p_max_emails)
  returning contact_email, contact_emails into v_preferred, v_emails;
  if not found then
    -- Full, or an account deleted while the code was out, which has no codes.
    return jsonb_build_object('ok', false, 'reason', 'limit');
  end if;

  perform public.close_email_codes(p_user_id, null, p_code_id);

  return jsonb_build_object(
    'ok', true, 'contact_email', v_preferred, 'contact_emails', to_jsonb(v_emails)
  );
end;
$$;

-- On a match, the address becomes the role's, and Google is asked about its
-- mailbox again, whatever it said before. Returns `{ ok, reason, email }`.
-- Whether the caller may change the role is the API's to check.
create or replace function public.confirm_role_email_code(
  p_user_id      uuid,
  p_role_id      uuid,
  p_code_id      uuid,
  p_code_hash    text,
  p_max_attempts integer,
  p_mailbox      text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_check jsonb := public.check_email_code(
    p_user_id, p_role_id, p_code_id, p_code_hash, p_max_attempts);
begin
  if p_role_id is null then
    return jsonb_build_object('ok', false, 'reason', 'no_code');
  end if;
  if not (v_check ->> 'ok')::boolean then
    return v_check;
  end if;

  insert into public.role_emails (role_id, chapter_id, email, set_by, verified_at)
  select r.id, r.chapter_id, v_check ->> 'email', p_user_id, now()
    from public.roles r
   where r.id = p_role_id
  on conflict (role_id) do update
     set email = excluded.email,
         set_by = excluded.set_by,
         verified_at = excluded.verified_at;

  update public.chapter_drive_access_accounts a
     set refused_at = null
    from public.roles r
   where r.id = p_role_id
     and a.chapter_id = r.chapter_id
     and a.email = p_mailbox;

  perform public.close_email_codes(p_user_id, p_role_id, p_code_id);
  return v_check;
end;
$$;

-- 3. ------------------------------------------------------------------------

create table if not exists public.chapter_drive_access (
  chapter_id uuid primary key references public.chapters (id) on delete cascade,
  -- The connected folder it was turned on for.
  folder_id text not null,
  state text not null default 'review',
  -- Who asked for the review, then who turned it on.
  requested_by uuid not null references public.users (id),
  -- Counts the changes. A write goes to Google only while it still says what
  -- it said when the run worked out that write.
  revision bigint not null default 0,
  -- When there is something to do; null when nothing is known to have changed.
  due_at timestamptz default now(),
  -- The next once-a-day full check; for a review, when it is dropped unanswered.
  check_due_at timestamptz not null,
  -- A folder last read before this is read again.
  read_since timestamptz not null default now(),
  lease_until timestamptz,
  lease_token uuid,
  folders_total integer not null default 0,
  folders_left integer not null default 0,
  -- When every folder last matched Frapp.
  checked_at timestamptz,
  -- A reason code, never Google's words, and the Drive folder it is about.
  problem text,
  problem_folder_id text,
  problem_since timestamptz,
  created_at timestamptz not null default now(),
  constraint chapter_drive_access_state_check check (state in ('review', 'on'))
);

create table if not exists public.chapter_drive_access_folders (
  chapter_id uuid not null references public.chapter_drive_access (chapter_id) on delete cascade,
  drive_folder_id text not null,
  -- Google's limited access: only people added on the folder itself open it.
  limited boolean not null,
  -- Who is on it, as the API last read or wrote it (`DriveAccessEntry[]`).
  entries jsonb not null,
  -- Google's ids for the accounts on it that Frapp added, which come off a
  -- folder that leaves the connected one. Whoever its owner has on it stays.
  added text[] not null default '{}',
  read_at timestamptz not null,
  primary key (chapter_id, drive_folder_id)
);

create table if not exists public.chapter_drive_access_accounts (
  chapter_id uuid not null references public.chapter_drive_access (chapter_id) on delete cascade,
  -- The mailbox (`mailboxOf`): lower case, a Gmail's dots and "+tag" gone.
  email text not null,
  -- Google's id for the account, the same on every folder.
  permission_id text,
  -- When Google last said this is no Google account.
  refused_at timestamptz,
  primary key (chapter_id, email)
);

create index if not exists chapter_drive_access_due
  on public.chapter_drive_access (due_at);

alter table public.chapter_drive_access enable row level security;
alter table public.chapter_drive_access_folders enable row level security;
alter table public.chapter_drive_access_accounts enable row level security;

comment on table public.chapter_drive_access is
  'A chapter whose Google Drive access follows Frapp, or an officer reviewing it before turning it on (#6598). No row: off.';

-- 4. ------------------------------------------------------------------------

-- Every trigger below waits for the end of its transaction (`initially
-- deferred`), so the save and the mark still commit together. A chapter has one
-- row here, and marked in the middle of a save, two saves of one chapter could
-- each hold what the other needed next. By the end a save needs nothing more.
--
-- Once per transaction: a second change in one save finds `due_at` already now.
-- Nobody's save or sign-in may fail on this, so a failure is a warning in the
-- database's log, and the daily check finds what it missed.
create or replace function public.mark_drive_access_due(p_chapter_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.chapter_drive_access
     set revision = revision + 1,
         due_at = now()
   where chapter_id = p_chapter_id
     and state = 'on'
     and due_at is distinct from now();
exception when others then
  raise warning 'mark_drive_access_due: %', sqlerrm;
end;
$$;

-- For a table with a `chapter_id`.
create or replace function public.drive_access_row_changed()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.mark_drive_access_due(
    case when tg_op = 'DELETE' then old.chapter_id else new.chapter_id end);
  return null;
end;
$$;

-- A disconnected folder is no longer Frapp's to change, so following it ends.
create or replace function public.drive_access_connection_changed()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.status = 'disconnecting' then
    delete from public.chapter_drive_access where chapter_id = new.chapter_id;
  elsif new.status = 'active' then
    perform public.mark_drive_access_due(new.chapter_id);
  end if;
  return null;
end;
$$;

-- For `users` and `auth.identities`, in the chapters' order, so that two
-- sign-ins can't wait on each other. Signing in must never fail on this either.
create or replace function public.drive_access_account_changed()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid;
  v_chapter uuid;
begin
  if tg_table_schema = 'auth' then
    select u.id into v_user
      from public.users u
     where u.supabase_auth_id
         = case when tg_op = 'DELETE' then old.user_id else new.user_id end;
  else
    v_user := new.id;
  end if;
  for v_chapter in
    select a.chapter_id
      from public.chapter_drive_access a
      join public.members m on m.chapter_id = a.chapter_id
     where m.user_id = v_user
     order by a.chapter_id
  loop
    perform public.mark_drive_access_due(v_chapter);
  end loop;
  return null;
exception when others then
  raise warning 'drive_access_account_changed: %', sqlerrm;
  return null;
end;
$$;

drop trigger if exists members_mark_drive_access on public.members;
create constraint trigger members_mark_drive_access
  after insert or delete on public.members
  deferrable initially deferred
  for each row execute function public.drive_access_row_changed();

drop trigger if exists members_change_marks_drive_access on public.members;
create constraint trigger members_change_marks_drive_access
  after update of role_ids, pledge_class_id on public.members
  deferrable initially deferred
  for each row
  when (old.role_ids is distinct from new.role_ids
        or old.pledge_class_id is distinct from new.pledge_class_id)
  execute function public.drive_access_row_changed();

-- A deleted role leaves its members' `role_ids` and the folders' lists in the
-- same transaction, and those triggers mark it. `permission_overrides` is what
-- a role's page saves: `permissions` follows from it in a trigger, and that
-- alone doesn't count as an update of the column.
drop trigger if exists roles_mark_drive_access on public.roles;
create constraint trigger roles_mark_drive_access
  after update of tier_id, permissions, permission_overrides on public.roles
  deferrable initially deferred
  for each row
  when (old.tier_id is distinct from new.tier_id
        or old.permissions is distinct from new.permissions)
  execute function public.drive_access_row_changed();

drop trigger if exists document_folders_mark_drive_access on public.chapter_document_folders;
create constraint trigger document_folders_mark_drive_access
  after insert on public.chapter_document_folders
  deferrable initially deferred
  for each row
  when (new.drive_folder_id is not null)
  execute function public.drive_access_row_changed();

-- The sync deletes a folder that left the connected one in Drive.
drop trigger if exists document_folders_gone_marks_drive_access on public.chapter_document_folders;
create constraint trigger document_folders_gone_marks_drive_access
  after delete on public.chapter_document_folders
  deferrable initially deferred
  for each row
  when (old.drive_folder_id is not null)
  execute function public.drive_access_row_changed();

drop trigger if exists document_folders_change_marks_drive_access on public.chapter_document_folders;
create constraint trigger document_folders_change_marks_drive_access
  after update of who_can_see, can_edit, can_manage, drive_folder_id, drive_parent_id
  on public.chapter_document_folders
  deferrable initially deferred
  for each row
  when (new.drive_folder_id is not null
        and (old.who_can_see is distinct from new.who_can_see
             or old.can_edit is distinct from new.can_edit
             or old.can_manage is distinct from new.can_manage
             or old.drive_folder_id is distinct from new.drive_folder_id
             or old.drive_parent_id is distinct from new.drive_parent_id))
  execute function public.drive_access_row_changed();

drop trigger if exists role_emails_mark_drive_access on public.role_emails;
create constraint trigger role_emails_mark_drive_access
  after insert or update or delete on public.role_emails
  deferrable initially deferred
  for each row execute function public.drive_access_row_changed();

drop trigger if exists drive_connections_mark_drive_access on public.chapter_drive_connections;
create constraint trigger drive_connections_mark_drive_access
  after update of status on public.chapter_drive_connections
  deferrable initially deferred
  for each row
  when (old.status is distinct from new.status)
  execute function public.drive_access_connection_changed();

drop trigger if exists users_mark_drive_access on public.users;
create constraint trigger users_mark_drive_access
  after update of email on public.users
  deferrable initially deferred
  for each row
  when (old.email is distinct from new.email)
  execute function public.drive_access_account_changed();

drop trigger if exists identities_mark_drive_access on auth.identities;
create constraint trigger identities_mark_drive_access
  after insert or delete on auth.identities
  deferrable initially deferred
  for each row execute function public.drive_access_account_changed();

drop trigger if exists identities_change_marks_drive_access on auth.identities;
create constraint trigger identities_change_marks_drive_access
  after update of identity_data on auth.identities
  deferrable initially deferred
  for each row
  when (old.identity_data ->> 'email' is distinct from new.identity_data ->> 'email')
  execute function public.drive_access_account_changed();

-- 5. ------------------------------------------------------------------------

-- Each member's Google account, by the address they proved: the Google sign-ins
-- on their account, or, with none, a Gmail address they sign in with, which is a
-- Google account whatever they signed in through. `users.email` isn't read: it
-- is a copy that can lag.
create or replace function public.chapter_google_accounts(p_chapter_id uuid)
returns table (user_id uuid, email text)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with people as (
    select distinct m.user_id, u.supabase_auth_id
      from public.members m
      join public.users u on u.id = m.user_id
     where m.chapter_id = p_chapter_id
       and u.deleted_at is null
  ), google as (
    select p.user_id, lower(i.identity_data ->> 'email') as email
      from people p
      join auth.identities i on i.user_id = p.supabase_auth_id
     where i.provider = 'google'
       and coalesce(i.identity_data ->> 'email', '') <> ''
  )
  select g.user_id, g.email from google g
  union
  select p.user_id, lower(a.email)
    from people p
    join auth.users a on a.id = p.supabase_auth_id
   where a.email_confirmed_at is not null
     and lower(a.email) ~ '@(gmail|googlemail)\.com$'
     and not exists (select 1 from google g where g.user_id = p.user_id);
$$;

-- The chapters the worker takes next, each leased so two API copies never write
-- one Drive at once. A run works from folders read lately, so once none was read
-- for ten minutes the reading starts again. While one was, it goes on: a Drive of
-- thousands takes more than one run to read. When the daily check is due, the next
-- falls 18 to 30 hours on, at a minute nobody picked. A review's `check_due_at` is
-- when it is dropped, so it is left as it is.
create or replace function public.claim_chapter_drive_access(
  p_now timestamptz,
  p_limit integer,
  p_lease_seconds integer
)
returns setof public.chapter_drive_access
language sql
security invoker
set search_path = public, pg_temp
as $$
  with due as (
    select a.chapter_id,
           a.state = 'on' and a.check_due_at <= p_now as starts_check
      from public.chapter_drive_access a
     where (a.lease_until is null or a.lease_until <= p_now)
       and (a.due_at <= p_now or a.check_due_at <= p_now)
     order by least(a.due_at, a.check_due_at)
     limit greatest(p_limit, 0)
       for update skip locked
  )
  update public.chapter_drive_access a
     set lease_until = p_now + make_interval(secs => p_lease_seconds),
         lease_token = gen_random_uuid(),
         read_since = case
           when due.starts_check then p_now
           when a.read_since < p_now - interval '10 minutes' and not exists (
             select 1 from public.chapter_drive_access_folders f
              where f.chapter_id = a.chapter_id
                and f.read_at > p_now - interval '10 minutes'
           ) then p_now
           else a.read_since
         end,
         due_at = case when due.starts_check then least(a.due_at, p_now) else a.due_at end,
         check_due_at = case
           when due.starts_check then p_now + interval '18 hours' + random() * interval '12 hours'
           else a.check_due_at
         end
    from due
   where a.chapter_id = due.chapter_id
  returning a.*;
$$;

-- As 20261207034842's, with the new job's line.
create or replace function public.scheduled_work_due(
  p_now timestamptz,
  p_link_title_since timestamptz,
  p_link_title_retry_before timestamptz,
  p_google_calendar_states_before timestamptz,
  p_corpus_fingerprint text
)
returns text[]
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select array_remove(array[
    -- SupabaseMemberRepository.findEndedChatTimeouts
    case when exists (
      select 1 from public.members m
       where m.chat_timeout_until is not null
         and m.chat_timeout_until <= p_now
    ) then 'chat_timeouts' end,

    -- SupabaseChatMessageLinkRepository.findTitlePending. The 3 is
    -- MAX_LINK_TITLE_ATTEMPTS, written out so the plan can use the partial
    -- index idx_chat_message_links_title_pending, whose condition holds the
    -- same 3: a parameter there leaves Postgres 17 scanning every link of the
    -- last 30 days.
    case when exists (
      select 1 from public.chat_message_links l
       where l.title is null
         and l.title_attempts < 3
         and l.removed_at is null
         and l.posted_at > p_link_title_since
         and (l.title_checked_at is null
              or l.title_checked_at < p_link_title_retry_before)
    ) then 'link_titles' end,

    -- SupabaseMeetingDateReminderRepository.findDue
    case when exists (
      select 1 from public.meeting_date_reminders r
       where r.remind_at <= p_now
    ) then 'meeting_date_reminders' end,

    -- SupabaseChatMessageReminderRepository.findDue
    case when exists (
      select 1 from public.chat_message_reminders r
       where r.fired_at is null
         and r.remind_at <= p_now
    ) then 'chat_reminders' end,

    -- SupabaseChatScheduledMessageRepository.findDue
    case when exists (
      select 1 from public.chat_scheduled_messages s
       where s.status = 'pending'
         and s.send_at <= p_now
         and (s.lease_until is null or s.lease_until < p_now)
    ) then 'chat_scheduled_messages' end,

    -- claim_google_calendar_syncs, and the sweep's reap of expired sign-ins
    -- (SupabaseGoogleCalendarRepository.deleteExpiredStates)
    case when exists (
      select 1 from public.google_calendar_connections c
       where (c.sync_lease_until is null or c.sync_lease_until <= p_now)
         and ((c.status = 'active' and c.sync_due_at <= p_now)
              or c.status = 'disconnecting')
    ) or exists (
      select 1 from public.google_calendar_oauth_states s
       where s.expires_at < p_google_calendar_states_before
    ) then 'google_calendar' end,

    -- claim_chapter_drive_syncs
    case when exists (
      select 1 from public.chapter_drive_connections c
       where (c.sync_lease_until is null or c.sync_lease_until <= p_now)
         and (c.sync_due_at <= p_now or c.status = 'disconnecting')
    ) then 'google_drive_folders' end,

    -- claim_chapter_drive_access
    case when exists (
      select 1 from public.chapter_drive_access a
       where (a.lease_until is null or a.lease_until <= p_now)
         and (a.due_at <= p_now or a.check_due_at <= p_now)
    ) then 'google_drive_access' end,

    -- claim_chapter_drive_links
    case when exists (
      select 1 from public.chapter_drive_links l
       where (l.sync_lease_until is null or l.sync_lease_until <= p_now)
         and l.sync_due_at <= p_now
    ) then 'google_drive_links' end,

    -- SupabaseDiscordImportRepository.claimNextRunnable
    case when exists (
      select 1 from public.discord_imports d
       where d.status in ('ready', 'running', 'purging')
         and (d.lease_expires_at is null or d.lease_expires_at <= p_now)
    ) then 'discord_imports' end,

    -- claim_corpus_sources: pending sources, then ones indexed under another
    -- fingerprint
    case when exists (
      select 1 from public.corpus_sources s
       where s.status = 'pending'
         and s.next_attempt_at <= p_now
    ) or exists (
      select 1 from public.corpus_sources s
       where s.status <> 'pending'
         and (s.index_fingerprint < p_corpus_fingerprint
              or s.index_fingerprint > p_corpus_fingerprint
              or s.index_fingerprint is null)
         and s.next_attempt_at <= p_now
    ) then 'corpus_index' end
  ], null);
$$;

-- The API (service role) calls the functions above and a trigger the rest.
revoke execute on function public.start_contact_email_code(
  uuid, text, text, text, text, integer, integer, integer, integer, integer, integer, uuid)
  from public, anon, authenticated;
revoke execute on function public.check_email_code(uuid, uuid, uuid, text, integer)
  from public, anon, authenticated;
revoke execute on function public.close_email_codes(uuid, uuid, uuid)
  from public, anon, authenticated;
revoke execute on function public.confirm_contact_email_code(uuid, uuid, text, integer, integer)
  from public, anon, authenticated;
revoke execute on function public.confirm_role_email_code(uuid, uuid, uuid, text, integer, text)
  from public, anon, authenticated;
revoke execute on function public.mark_drive_access_due(uuid)
  from public, anon, authenticated;
revoke execute on function public.drive_access_row_changed()
  from public, anon, authenticated;
revoke execute on function public.drive_access_connection_changed()
  from public, anon, authenticated;
revoke execute on function public.drive_access_account_changed()
  from public, anon, authenticated;
revoke execute on function public.chapter_google_accounts(uuid)
  from public, anon, authenticated;
revoke execute on function public.claim_chapter_drive_access(timestamptz, integer, integer)
  from public, anon, authenticated;
revoke execute on function public.scheduled_work_due(
  timestamptz, timestamptz, timestamptz, timestamptz, text)
  from public, anon, authenticated;

grant execute on function public.start_contact_email_code(
  uuid, text, text, text, text, integer, integer, integer, integer, integer, integer, uuid)
  to service_role;
grant execute on function public.confirm_role_email_code(uuid, uuid, uuid, text, integer, text)
  to service_role;
grant execute on function public.chapter_google_accounts(uuid) to service_role;
grant execute on function public.claim_chapter_drive_access(timestamptz, integer, integer)
  to service_role;
