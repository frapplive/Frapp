-- Channel who-can-see and who-can-post lists can name people (#8451, step 1 of 2).
--
-- WHAT CHANGES
--   1. Adds `public.chat_channel_list_valid(text[])` accepting `tier:`, `role:`,
--      `group:` and `user:` entries, and swaps `chat_channels`'s
--      `chat_channels_access_lists_valid` check to it. `chat_access_list_valid`
--      is untouched so categories, documents, drive folders and minutes continue
--      to refuse `user:` entries.
--   2. Updates `public.can_read_chat_channel(uuid)` so its `PUBLIC`/`ROLE_GATED`
--      branch also admits `('user:' || u.id::text) = any (c.who_can_see)`.
--   3. Adds `public.chat_access_strip_user(p_chapter_id uuid, p_user_id uuid)`
--      (service_role only) to strip `user:<id>` from every channel's lists in
--      a chapter when a member leaves, falling back to the chapter's top tier
--      when a list would be emptied, matching `chat_access_strip_entry`.
--
-- HOW TO PROMOTE
--   Apply this migration before deploying the API that writes `user:` entries
--   or calls `chat_access_strip_user`. All changes are additive/widening.
--
-- HOW TO UNDO
--   1. Remove any `user:` entries from `chat_channels.who_can_see` / `who_can_post`.
--   2. Restore `chat_channels_access_lists_valid` to call `chat_access_list_valid`,
--      restore `can_read_chat_channel` from `20261130163446_remove_manual_group_schema.sql`,
--      and drop `chat_channel_list_valid` and `chat_access_strip_user`.

set local lock_timeout = '5s';

-- ---------------------------------------------------------------------------
-- 1. Channel-only list shape check (`tier:`, `role:`, `group:`, `user:`).
-- ---------------------------------------------------------------------------

create or replace function public.chat_channel_list_valid(p_entries text[])
returns boolean
language sql
immutable
security invoker
set search_path = public, pg_temp
as $$
  select p_entries is null or not exists (
    select 1
      from unnest(p_entries) as e
     where e is null
        or e !~ '^(tier|role|group|user):[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  );
$$;

alter table public.chat_channels
  drop constraint if exists chat_channels_access_lists_valid;

alter table public.chat_channels
  add constraint chat_channels_access_lists_valid
  check (
    public.chat_channel_list_valid(who_can_see)
    and public.chat_channel_list_valid(who_can_post)
  ) not valid;

alter table public.chat_channels
  validate constraint chat_channels_access_lists_valid;

-- ---------------------------------------------------------------------------
-- 2. `can_read_chat_channel`: admit a named person (`user:<id>`).
-- ---------------------------------------------------------------------------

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
            or ('user:' || u.id::text) = any (c.who_can_see)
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
-- 3. Strip a departing member's `user:<id>` entry with the top-tier fallback.
-- ---------------------------------------------------------------------------

create or replace function public.chat_access_strip_user(
  p_chapter_id uuid,
  p_user_id uuid
)
returns setof uuid
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_key text := 'user:' || lower(p_user_id::text);
  v_fallback text[];
begin
  select array['tier:' || t.id::text]
    into v_fallback
    from public.role_tiers t
   where t.chapter_id = p_chapter_id
   order by t.position
   limit 1;
  v_fallback := coalesce(v_fallback, '{}'::text[]);

  return query
  update public.chat_channels
     set who_can_see = case when v_key = any (who_can_see)
                            then coalesce(nullif(array_remove(who_can_see, v_key), '{}'::text[]), v_fallback)
                            else who_can_see end,
         who_can_post = case when v_key = any (who_can_post)
                             then coalesce(nullif(array_remove(who_can_post, v_key), '{}'::text[]), v_fallback)
                             else who_can_post end
   where chapter_id = p_chapter_id
     and (v_key = any (who_can_see) or v_key = any (who_can_post))
  returning id;
end;
$$;

revoke execute on function public.chat_access_strip_user(uuid, uuid) from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke execute on function public.chat_access_strip_user(uuid, uuid) from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke execute on function public.chat_access_strip_user(uuid, uuid) from authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.chat_access_strip_user(uuid, uuid) to service_role;
  end if;
end;
$$;
