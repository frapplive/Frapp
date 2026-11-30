-- Groups removal, step 3 (#6294, epic #6290). Paul removed manual chapter
-- Groups on 2026-11-30; step 2 (20261130024358_remove_manual_groups, #6293)
-- deleted them and their list entries. Shawn settled #6316 the same day: the
-- groups Frapp keeps from member details (pledge class, class year, major)
-- stay, for @mentions, task audiences and (a pledge class only) access lists.
-- This drops what only manual groups used:
--
-- 1. Any manual group still left (one an older API made in step 2's deploy
--    window) goes the way step 2's did: a task "from" it is from nobody, and
--    the delete's triggers strip its list entries.
-- 2. `chapter_group_memberships` reads the automatic kinds only.
-- 3. `chapter_groups.kind` no longer allows 'manual'; the manual-name index
--    goes.
-- 4. `can_read_chat_channel` admits a `group:` entry for a pledge class only,
--    an allowlist matching the API's `groupKindOpensChannels`. Until now it
--    kept out class years and majors only, so a leftover manual group on a
--    channel list would have opened it through RLS while the API refused it.
-- 5. `rush_settings.contacts_group_id` (retired by step 2, null on every row
--    since) and its index go.
-- 6. Last, `chapter_group_members` (a manual group's hand-picked members),
--    its trigger and `set_chapter_group_members`. The API answers it as an always-null field for
--    phone builds already in stores without reading the column.
--
-- Deploy after the API from #6312 is serving (it never writes a manual group,
-- the member table, the RPC or the column). Not reversible by a later
-- migration in the data it deletes; see the ledger page.

-- `members` and `chapter_groups` are locked ACCESS EXCLUSIVE by the drops
-- below. Rather than queue behind a long read and stall every read of
-- `members` behind it, the push gives up and can be retried.
set local lock_timeout = '5s';

-- ---------------------------------------------------------------------------
-- 1. Any manual group left.
-- ---------------------------------------------------------------------------

update public.tasks t
   set followed_by = null
  from public.chapter_groups g
 where g.kind = 'manual'
   and g.chapter_id = t.chapter_id
   and t.followed_by = 'group:' || g.id::text;

delete from public.chapter_groups where kind = 'manual';

-- ---------------------------------------------------------------------------
-- 2. Who is in a group: the automatic kinds only.
-- ---------------------------------------------------------------------------

-- The same columns, without the manual members' branch, so the table that
-- branch read can go (section 6).
create or replace view public.chapter_group_memberships
with (security_invoker = true) as
  select g.chapter_id, g.id as group_id, m.user_id, g.kind
    from public.chapter_groups g
    join public.members m
      on m.chapter_id = g.chapter_id
     and m.pledge_class_id = g.pledge_class_id
   where g.kind = 'pledge_class'
  union all
  select g.chapter_id, g.id as group_id, m.user_id, g.kind
    from public.chapter_groups g
    join public.members m
      on m.chapter_id = g.chapter_id
    join public.users u
      on u.id = m.user_id
     and u.graduation_year = g.class_year
   where g.kind = 'class_year'
  union all
  select g.chapter_id, g.id as group_id, m.user_id, g.kind
    from public.chapter_groups g
    join public.members m
      on m.chapter_id = g.chapter_id
    join public.users u
      on u.id = m.user_id
     and public.chapter_major_key(u.major) = g.major_key
   where g.kind = 'major';

comment on view public.chapter_group_memberships is
  'One row per (group, member) for every group Frapp keeps (#4076): a pledge class''s members, a graduation year''s members, a major''s members (#5778), with the group''s kind. Manual groups were removed (#6290). The one definition the API and can_read_chat_channel both read; only a pledge_class row opens a channel. See 20261121173330_major_groups.sql and 20261130163446_remove_manual_group_schema.sql.';

revoke all on public.chapter_group_memberships from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on public.chapter_group_memberships from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on public.chapter_group_memberships from authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant select on public.chapter_group_memberships to service_role;
  end if;
end;
$$;

-- `chapter_group_members` itself is dropped last (section 6): its foreign
-- key into `members` makes the drop lock `members`.

-- ---------------------------------------------------------------------------
-- 3. No manual kind.
-- ---------------------------------------------------------------------------

drop index if exists public.idx_chapter_groups_manual_name;

alter table public.chapter_groups
  drop constraint if exists chapter_groups_kind;
alter table public.chapter_groups
  add constraint chapter_groups_kind
  check (kind in ('pledge_class', 'class_year', 'major'));

alter table public.chapter_groups
  drop constraint if exists chapter_groups_source;
alter table public.chapter_groups
  add constraint chapter_groups_source check (
    (kind = 'pledge_class' and pledge_class_id is not null and class_year is null and major_key is null)
    or (kind = 'class_year' and class_year is not null and pledge_class_id is null and major_key is null)
    or (kind = 'major' and major_key is not null and pledge_class_id is null and class_year is null)
  );

comment on table public.chapter_groups is
  'Sets of members with no permissions that Frapp keeps from member details (#4076): one per pledge class, per graduation year and per major (#5778), for @mentions, task audiences and, for a pledge class only, access lists. Manual groups were removed (Paul, 2026-11-30, #6290); a role with no permissions does that job.';

-- ---------------------------------------------------------------------------
-- 4. A channel list opens to a pledge class only.
-- ---------------------------------------------------------------------------

-- As 20261121173330's, with the group branch an allowlist.
create or replace function public.can_read_chat_channel(p_channel_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.chat_channels c
    join public.users         u   on u.supabase_auth_id = auth.uid()
    join public.members       mem on mem.user_id = u.id
                                  and mem.chapter_id = c.chapter_id
    where c.id = p_channel_id
      -- The chat routes all require members:view (`ChatController`'s class
      -- guard), so a member without it reads no channel here either: not its
      -- messages, reactions, live echo, presence or typing. Same resolution as
      -- `RbacService.memberHasAnyPermission`: the union of the member's roles
      -- in this chapter, where `*` grants everything (2026-11-19, Paul).
      and exists (
        select 1
        from public.roles pr
        where pr.chapter_id = c.chapter_id
          and pr.id = any (
            array(
              select v::uuid
              from unnest(mem.role_ids) as v
              where v ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
            )
          )
          and ('*' = any (pr.permissions) or 'members:view' = any (pr.permissions))
      )
      and (
        case
          when c.type in ('PRIVATE', 'DM', 'GROUP_DM')
            then u.id = any (coalesce(c.member_ids, '{}'::uuid[]))
          when c.type in ('PUBLIC', 'ROLE_GATED') then
            c.who_can_see is null
            or exists (
              select 1
              from public.roles r
              where r.chapter_id = c.chapter_id
                and r.id = any (
                  array(
                    select v::uuid
                    from unnest(mem.role_ids) as v
                    where v ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                  )
                )
                and (
                  '*' = any (r.permissions)
                  or ('role:' || r.id::text) = any (c.who_can_see)
                  or (
                    r.tier_id is not null
                    and ('tier:' || r.tier_id::text) = any (c.who_can_see)
                  )
                )
            )
            or exists (
              select 1
              from public.chapter_group_memberships gm
              where gm.chapter_id = c.chapter_id
                and gm.user_id = u.id
                -- Only a pledge class opens a channel, as
                -- `groupKindOpensChannels` says: a member sets their own
                -- graduation year and major, so either would let anyone in
                -- (#5778), and manual groups are gone (#6290).
                and gm.kind = 'pledge_class'
                and ('group:' || gm.group_id::text) = any (c.who_can_see)
            )
          else false
        end
      )
  );
$$;

-- ---------------------------------------------------------------------------
-- 5. Recruitment's retired contacts group.
-- ---------------------------------------------------------------------------

drop index if exists public.rush_settings_contacts_group_idx;
alter table public.rush_settings drop column if exists contacts_group_id;

-- ---------------------------------------------------------------------------
-- 6. The manual members' table and what served it.
-- ---------------------------------------------------------------------------

-- Last, because dropping its foreign key into `members` takes an ACCESS
-- EXCLUSIVE lock on `members` until this file commits. Nothing after it
-- touches `members`, so the lock is held only for the commit.
drop function if exists public.set_chapter_group_members(uuid, uuid, uuid[]);
drop trigger if exists trg_chapter_group_members_manual_only
  on public.chapter_group_members;
drop function if exists public.chapter_group_members_manual_only();
drop table if exists public.chapter_group_members;
