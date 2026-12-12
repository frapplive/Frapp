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
--   * `deploy_walk_reset()` hard-deletes whatever the walk wrote, and only
--     rows of this one fixed chapter, its two channels and its two people. It
--     takes no argument, so it can't be pointed at another chapter.
--   * `deploy_walk_enroll()` gives the walk's two sign-in accounts their
--     profile and their one membership. It finds them by two fixed addresses,
--     so it can't enroll anyone else.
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

-- ── deploy_walk_enroll() ───────────────────────────────────────────────────

-- The walk's two accounts, by address. `.invalid` is reserved (RFC 2606), so
-- no mail can ever reach anyone; GoTrue's admin API creates them confirmed
-- and sends nothing.
create or replace function public.deploy_walk_enroll()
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
  v_result jsonb := '{}'::jsonb;
begin
  for v_person in
    select * from (values
      ('officer', 'deploy-walk-officer@frapp.invalid', 'Walk Officer', array[v_officer_role, v_everyone]),
      ('member',  'deploy-walk-member@frapp.invalid',  'Walk Member',  array[v_everyone])
    ) as p(slot, email, display_name, role_ids)
  loop
    select u.id into v_user_id from auth.users u where lower(u.email) = v_person.email;
    if v_user_id is null then
      raise exception 'deploy_walk_enroll: no auth user %; create it first', v_person.email
        using errcode = 'P0002';
    end if;

    insert into public.users (supabase_auth_id, email, display_name, active_chapter_id)
    values (v_user_id, v_person.email, v_person.display_name, v_chapter)
    on conflict (supabase_auth_id) do update
      set email = excluded.email,
          display_name = excluded.display_name,
          active_chapter_id = excluded.active_chapter_id;

    -- One membership, the walk chapter's, holding exactly its slot's roles.
    delete from public.members m
     using public.users u
     where u.supabase_auth_id = v_user_id
       and m.user_id = u.id
       and m.chapter_id <> v_chapter;
    insert into public.members (user_id, chapter_id, role_ids, has_completed_onboarding)
    select u.id, v_chapter, v_person.role_ids, true
      from public.users u where u.supabase_auth_id = v_user_id
    on conflict (user_id, chapter_id) do update
      set role_ids = excluded.role_ids, custom_role_ids = '{}', has_completed_onboarding = true;

    v_result := v_result || jsonb_build_object(v_person.slot, v_user_id);
  end loop;
  return v_result;
end;
$$;

-- ── deploy_walk_reset() ────────────────────────────────────────────────────

-- Deletes every row a walk could have written: in each table with a
-- `chapter_id`, a `channel_id` or a user column, the rows that are the walk
-- chapter's, its channels' or its two people's, except the fixture itself
-- (the chapter, its roles, tiers, channels, members, the profiles, and the
-- rows a chapter's insert seeds). Generic rather than a list, so a table a
-- later feature adds is cleaned too. A delete a foreign key refuses this pass
-- is tried again after the tables it waits on; a table that still refuses
-- after the last pass is named in the result, so the walk fails loudly.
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
  -- Never emptied: the fixture, and what a chapter's insert seeds
  -- (chapters_seed_document_types, chapters_seed_ai_settings,
  -- chapters_assign_tenant_slug).
  v_keep constant text[] := array[
    'chapters', 'members', 'users', 'roles', 'role_tiers', 'chat_channels',
    'chapter_document_types', 'chapter_ai_settings', 'tenant_slugs'
  ];
  v_people uuid[];
  v_target record;
  v_pending text[] := '{}';
  v_deleted bigint;
  v_total bigint := 0;
  v_pass int;
  v_failed text[];
begin
  select coalesce(array_agg(u.id), '{}') into v_people
    from public.users u
    join auth.users a on a.id = u.supabase_auth_id
   where lower(a.email) in ('deploy-walk-officer@frapp.invalid', 'deploy-walk-member@frapp.invalid');

  -- Channels and roles the walk (or a bug in a build) made beside the fixture.
  for v_pass in 1..2 loop
    v_failed := '{}';
    for v_target in
      select format('delete from public.%I where %s', c.table_name,
               string_agg(
                 case c.column_name
                   when 'chapter_id' then format('%I = %L::uuid', c.column_name, v_chapter)
                   when 'channel_id' then format('%I = any (%L::uuid[])', c.column_name, v_fixture_channels)
                   else format('%I = any (%L::uuid[])', c.column_name, v_people)
                 end, ' or ')) as sql,
             c.table_name::text as table_name
        from information_schema.columns c
        join information_schema.tables t
          on t.table_schema = c.table_schema and t.table_name = c.table_name
       where c.table_schema = 'public'
         and t.table_type = 'BASE TABLE'
         and c.data_type = 'uuid'
         and c.column_name in ('chapter_id', 'channel_id', 'user_id', 'author_id',
                               'sender_id', 'actor_id', 'recipient_id', 'created_by',
                               'actor_user_id', 'recipient_user_id')
         and c.table_name <> all (v_keep)
       group by c.table_name
       order by c.table_name
    loop
      begin
        execute v_target.sql;
        get diagnostics v_deleted = row_count;
        v_total := v_total + v_deleted;
      exception
        when foreign_key_violation or insufficient_privilege or raise_exception then
          v_failed := v_failed || v_target.table_name;
      end;
    end loop;
    exit when cardinality(v_failed) = 0;
  end loop;

  -- Their sign-ins. Scrambling a password ends them too; this is the
  -- belt to that, for a run that died before it scrambled.
  delete from auth.sessions s
   using auth.users a
   where s.user_id = a.id
     and lower(a.email) in ('deploy-walk-officer@frapp.invalid', 'deploy-walk-member@frapp.invalid');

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

revoke execute on function public.deploy_walk_enroll() from public;
revoke execute on function public.deploy_walk_reset() from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke execute on function public.deploy_walk_enroll() from anon;
    revoke execute on function public.deploy_walk_reset() from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke execute on function public.deploy_walk_enroll() from authenticated;
    revoke execute on function public.deploy_walk_reset() from authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.deploy_walk_enroll() to service_role;
    grant execute on function public.deploy_walk_reset() to service_role;
  end if;
end
$$;
