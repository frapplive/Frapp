-- The deploy walk's chapter (#7640): a made-up chapter that each new API
-- build is signed into, on its own `candidate.` address, before members
-- reach it (scripts/ci/deploy-walk.mjs). It lives in the real database beside
-- real chapters, so it is fenced:
--
--   * `chapters.synthetic` marks it. Every read that lists, counts or sweeps
--     across chapters leaves synthetic ones out (the API's chapter
--     repository and the sweeps; apps/api/src/.../synthetic-chapter-fence.spec.ts
--     holds it, and scripts/pglite/tiers/deploy-walk-chapter.mjs the database side).
--   * A synthetic chapter is always opted out of analytics and never has a
--     Stripe customer: the checks below refuse anything else.
--   * Its fixture (the chapter, two roles, two channels) is made here, with
--     fixed ids and `on conflict do nothing`, so it lands the same on every
--     database and a re-run changes nothing.
--   * `deploy_walk_reset()` hard-deletes whatever the walk wrote: rows of
--     this one fixed chapter and its two channels, and its two people's push
--     tokens. Never a row of another chapter, even one a walk account wrote.
--     It takes no argument, so it can't be pointed anywhere else.
--   * `deploy_walk_accounts` holds the ids of the two sign-in accounts the
--     walk made itself (GoTrue's admin API, confirmed, no mail).
--     `deploy_walk_enroll()` records them and gives each its profile and one
--     membership; it refuses an account that already has someone else's
--     profile. Nothing here reads or writes the `auth` schema.
--
-- Both functions are for the service role only: the deploy job holds that key
-- already, and no signed-in member can call them.

alter table public.chapters
  add column if not exists synthetic boolean not null default false;

comment on column public.chapters.synthetic is
  'A made-up chapter that exists only for a machine (the deploy walk, #7640). Left out of every cross-chapter list, count and sweep; never billed; never in analytics.';

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.chapters'::regclass
       and conname = 'chapters_synthetic_fenced'
  ) then
    alter table public.chapters
      add constraint chapters_synthetic_fenced
      check (
        not synthetic
        or (analytics_opt_out and stripe_customer_id is null and subscription_id is null and kind = 'chapter')
      );
  end if;
end
$$;

-- ── The fixture ────────────────────────────────────────────────────────────

insert into public.chapters (
  id, name, university, subscription_status, analytics_opt_out, synthetic
)
values (
  'd0e9a1c0-0000-4000-8000-000000000001',
  'Deploy walk (not a real chapter)',
  'None',
  -- Usable without a checkout, as every chapter is while billing is off for
  -- the beta (CHAPTER_BILLING_BETA_OFF); it never gets a Stripe customer.
  'active',
  true,
  true
)
on conflict (id) do nothing;

-- Everyone, which every member holds (members_keep_everyone_role adds it),
-- and an officer role holding the one permission the walk's officer-only
-- read needs.
insert into public.roles (id, chapter_id, name, system_key, is_system, permissions, display_order, mentionable)
values
  ('d0e9a1c0-0000-4000-8000-000000000002', 'd0e9a1c0-0000-4000-8000-000000000001',
   'Everyone', 'EVERYONE', true, array['members:view'], 99, false),
  ('d0e9a1c0-0000-4000-8000-000000000003', 'd0e9a1c0-0000-4000-8000-000000000001',
   'Walk officer', null, false, array['members:view', 'channels:manage'], 1, false)
on conflict (id) do nothing;

-- One channel every member reads and posts in, and one only the officer
-- role sees, so a channel-access mistake shows too.
insert into public.chat_channels (id, chapter_id, name, description, type, is_default, who_can_see, who_can_post, is_read_only, activity_excluded)
values
  ('d0e9a1c0-0000-4000-8000-000000000004', 'd0e9a1c0-0000-4000-8000-000000000001',
   'walk', 'Written and emptied by each deploy walk.', 'PUBLIC', true, null, null, false, true),
  ('d0e9a1c0-0000-4000-8000-000000000005', 'd0e9a1c0-0000-4000-8000-000000000001',
   'walk-officers', 'Only the walk officer sees this.', 'ROLE_GATED', false,
   array['role:d0e9a1c0-0000-4000-8000-000000000003'], null, false, true)
on conflict (id) do nothing;

-- Every AI switch off: nothing the walk writes is indexed into the AI corpus
-- (note_chat_corpus_windows reads chat_source_enabled), and no sweep spends
-- on it. chapters_seed_ai_settings made the row on the insert above.
update public.chapter_ai_settings
   set ask_enabled = false,
       meeting_notes_enabled = false,
       chat_source_enabled = false,
       nudges_enabled = false
 where chapter_id = 'd0e9a1c0-0000-4000-8000-000000000001'
   and (ask_enabled or meeting_notes_enabled or chat_source_enabled or nudges_enabled);

-- ── The walk's accounts ─────────────────────────────────────────────────────

-- The two accounts the walk made, by slot. The walk creates an account only
-- when its slot is empty, and a create refused because the address is taken
-- fails the walk: it never adopts an account it didn't make.
create table if not exists public.deploy_walk_accounts (
  slot text primary key check (slot in ('officer', 'member')),
  auth_user_id uuid not null unique,
  created_at timestamptz not null default now()
);
alter table public.deploy_walk_accounts enable row level security;
comment on table public.deploy_walk_accounts is
  'The deploy walk''s two sign-in accounts (#7640). Service role only, through deploy_walk_accounts() and deploy_walk_enroll().';

create or replace function public.deploy_walk_accounts()
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(jsonb_object_agg(slot, auth_user_id), '{}'::jsonb)
    from public.deploy_walk_accounts;
$$;

-- Records the walk's accounts and gives each its profile and its one
-- membership, the walk chapter's, holding exactly its slot's roles.
create or replace function public.deploy_walk_enroll(p_officer uuid, p_member uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_chapter constant uuid := 'd0e9a1c0-0000-4000-8000-000000000001';
  v_everyone constant text := 'd0e9a1c0-0000-4000-8000-000000000002';
  v_officer_role constant text := 'd0e9a1c0-0000-4000-8000-000000000003';
  v_person record;
  v_user_id uuid;
begin
  if p_officer is null or p_member is null or p_officer = p_member then
    raise exception 'deploy_walk_enroll: two distinct accounts are required'
      using errcode = '22023';
  end if;

  for v_person in
    select * from (values
      ('officer', p_officer, 'deploy-walk-officer@frapp.invalid', 'Walk Officer', array[v_officer_role, v_everyone]),
      ('member',  p_member,  'deploy-walk-member@frapp.invalid',  'Walk Member',  array[v_everyone])
    ) as p(slot, auth_id, email, display_name, role_ids)
  loop
    -- An account with someone's profile already is a person, not the walk.
    if exists (
      select 1 from public.users u
       where u.supabase_auth_id = v_person.auth_id
         and lower(u.email) <> v_person.email
    ) then
      raise exception 'deploy_walk_enroll: account % belongs to someone else', v_person.auth_id
        using errcode = '42501';
    end if;

    insert into public.deploy_walk_accounts (slot, auth_user_id)
    values (v_person.slot, v_person.auth_id)
    on conflict (slot) do update set auth_user_id = excluded.auth_user_id;

    insert into public.users (supabase_auth_id, email, display_name, active_chapter_id)
    values (v_person.auth_id, v_person.email, v_person.display_name, v_chapter)
    on conflict (supabase_auth_id) do update
      set display_name = excluded.display_name,
          active_chapter_id = excluded.active_chapter_id
    returning id into v_user_id;

    -- One membership. Another can only come from a bug; it goes.
    delete from public.members m
     where m.user_id = v_user_id
       and m.chapter_id <> v_chapter;
    insert into public.members (user_id, chapter_id, role_ids, has_completed_onboarding)
    values (v_user_id, v_chapter, v_person.role_ids, true)
    on conflict (user_id, chapter_id) do update
      set role_ids = excluded.role_ids, custom_role_ids = '{}', has_completed_onboarding = true;
  end loop;

  return public.deploy_walk_accounts();
end;
$$;

-- ── deploy_walk_reset() ────────────────────────────────────────────────────

-- Deletes every row a walk could have written, and nothing of anyone else's:
--   * in each table with a `chapter_id`, the walk chapter's rows;
--   * in each table with a `channel_id` and no `chapter_id`, the rows of the
--     walk's two channels;
--   * the walk people's push tokens (a second guard: nobody can sign in as
--     them on a device, so they should hold none);
--   * channels and roles beside the fixture's.
-- Generic over the catalog, so a table a later feature adds is cleaned too.
-- Never emptied: the fixture, and what a chapter's insert seeds
-- (chapters_seed_document_types, chapters_seed_ai_settings,
-- chapters_assign_tenant_slug). A delete a foreign key refuses is tried again
-- after the tables it waits on; a table that still refuses is named in the
-- result, so the walk fails loudly.
create or replace function public.deploy_walk_reset()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_chapter constant uuid := 'd0e9a1c0-0000-4000-8000-000000000001';
  v_fixture_channels constant uuid[] := array[
    'd0e9a1c0-0000-4000-8000-000000000004'::uuid,
    'd0e9a1c0-0000-4000-8000-000000000005'::uuid
  ];
  v_fixture_roles constant uuid[] := array[
    'd0e9a1c0-0000-4000-8000-000000000002'::uuid,
    'd0e9a1c0-0000-4000-8000-000000000003'::uuid
  ];
  v_keep constant text[] := array[
    'chapters', 'members', 'users', 'roles', 'role_tiers', 'chat_channels',
    'chapter_document_types', 'chapter_ai_settings', 'tenant_slugs',
    'deploy_walk_accounts'
  ];
  v_target record;
  v_deleted bigint;
  v_total bigint := 0;
  v_pass int;
  v_failed text[] := '{}';
begin
  for v_pass in 1..3 loop
    v_failed := '{}';
    for v_target in
      select t.table_name::text as table_name,
             case
               when bool_or(c.column_name = 'chapter_id')
                 then format('delete from public.%I where chapter_id = %L::uuid', t.table_name, v_chapter)
               else format('delete from public.%I where channel_id = any (%L::uuid[])', t.table_name, v_fixture_channels)
             end as sql
        from information_schema.tables t
        join information_schema.columns c
          on c.table_schema = t.table_schema and c.table_name = t.table_name
       where t.table_schema = 'public'
         and t.table_type = 'BASE TABLE'
         and c.column_name in ('chapter_id', 'channel_id')
         and c.data_type = 'uuid'
         and t.table_name <> all (v_keep)
       group by t.table_name
       order by t.table_name
    loop
      begin
        execute v_target.sql;
        get diagnostics v_deleted = row_count;
        v_total := v_total + v_deleted;
      exception
        when foreign_key_violation or raise_exception then
          v_failed := v_failed || v_target.table_name;
      end;
    end loop;
    exit when cardinality(v_failed) = 0;
  end loop;

  delete from public.push_tokens p
   using public.users u, public.deploy_walk_accounts a
   where p.user_id = u.id and u.supabase_auth_id = a.auth_user_id;
  get diagnostics v_deleted = row_count;
  v_total := v_total + v_deleted;

  delete from public.chat_channels
   where chapter_id = v_chapter and id <> all (v_fixture_channels);
  get diagnostics v_deleted = row_count;
  v_total := v_total + v_deleted;
  delete from public.roles
   where chapter_id = v_chapter and id <> all (v_fixture_roles);
  get diagnostics v_deleted = row_count;
  v_total := v_total + v_deleted;

  return jsonb_build_object('deleted', v_total, 'refused', to_jsonb(v_failed));
end;
$$;

revoke all on table public.deploy_walk_accounts from public;
revoke execute on function public.deploy_walk_accounts() from public;
revoke execute on function public.deploy_walk_enroll(uuid, uuid) from public;
revoke execute on function public.deploy_walk_reset() from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on table public.deploy_walk_accounts from anon;
    revoke execute on function public.deploy_walk_accounts() from anon;
    revoke execute on function public.deploy_walk_enroll(uuid, uuid) from anon;
    revoke execute on function public.deploy_walk_reset() from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on table public.deploy_walk_accounts from authenticated;
    revoke execute on function public.deploy_walk_accounts() from authenticated;
    revoke execute on function public.deploy_walk_enroll(uuid, uuid) from authenticated;
    revoke execute on function public.deploy_walk_reset() from authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.deploy_walk_accounts() to service_role;
    grant execute on function public.deploy_walk_enroll(uuid, uuid) to service_role;
    grant execute on function public.deploy_walk_reset() to service_role;
  end if;
end
$$;
