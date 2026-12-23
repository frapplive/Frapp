-- Chat's live signals go out once each, to the people who may have them
-- (#5754, #3754).
--
-- WHAT WAS WRONG
--
-- Every open app listened to every row of `chat_messages` and
-- `chat_message_actions` with no filter, and Realtime ran the read policy once
-- per open app for each row written, in any chapter. That one query was the
-- database's largest cost, and with 200 people connected a signal arrived
-- about 17 seconds late on a test stack.
--
-- WHAT CHANGES
--
-- Two statement triggers broadcast from the database instead. Realtime checks
-- a private topic once, when it is joined, and never again per row.
--
--   * A message written or changed sends its ids and times, never its text:
--     the open thread still gets its rows from its own filtered subscription.
--   * A reaction or vote sends its row, and taking one back sends its id. A
--     reader who blocked the person reacting is left out, as the row policy
--     `chat_message_actions_select` leaves them out (#2494).
--
-- Both go to `inbox:<users.id>`, one private topic per member, once for each
-- member who may read the channel. Who that is is worked out as the row is
-- written, so somebody taken out of a channel or a chapter hears nothing more.
--
-- Deletes of `chat_messages` rows send nothing, as before: people delete by
-- UPDATE. Imported history is not news and sends nothing either.
--
-- `chat_channel_readable_by(channel, user)` is `can_read_chat_channel`'s rule
-- with the person as an argument. `can_read_chat_channel` now asks it, so
-- there is one rule.
--
-- HOW TO PROMOTE
--
-- Before the apps that listen on the new topics. Apps already installed keep
-- their old subscriptions: nothing they use is removed.
--
-- HOW TO UNDO
--
-- Drop the five triggers and `realtime_notify_chat_messages` /
-- `realtime_notify_chat_actions`. Restore `can_read_chat_channel` from
-- `20261220233710_channel_lists_name_people.sql` and the policy from
-- `20261213172443_house_change_ping.sql`, then drop `chat_channel_readable_by`.
-- Apps on the new topics then get no live badges or reactions until they read
-- again, so undo the apps first.

set local lock_timeout = '5s';

-- ---------------------------------------------------------------------------
-- 1. One rule for who reads a channel, for any person.
-- ---------------------------------------------------------------------------

create or replace function public.chat_channel_readable_by(
  p_channel_id uuid,
  p_user_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.chat_channels c
    join public.users         u   on u.id = p_user_id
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

create or replace function public.can_read_chat_channel(p_channel_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.chat_channel_readable_by(
    p_channel_id,
    (select u.id from public.users u where u.supabase_auth_id = auth.uid())
  );
$$;

-- ---------------------------------------------------------------------------
-- 2. Messages: one signal to each reader's own topic.
-- ---------------------------------------------------------------------------

create or replace function public.realtime_notify_chat_messages()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  begin
    -- One signal per channel for the whole statement. Past 50 rows it says
    -- only that the channel changed (`rows` is null) and the app reads again,
    -- so a bulk update can't build a huge payload for every member.
    perform realtime.send(
      jsonb_build_object('op', tg_op, 'channel_id', s.channel_id, 'rows', s.rows),
      'message',
      'inbox:' || m.user_id::text,
      true
    )
    from (
      select
        c.channel_id,
        case when count(*) <= 50 then
          jsonb_agg(jsonb_build_object(
            'id', c.id,
            'client_message_id', c.client_message_id,
            'sender_id', c.sender_id,
            'thread_root_id', c.thread_root_id,
            'is_deleted', c.is_deleted,
            'deleted_at', c.deleted_at,
            'edited_at', c.edited_at
          ) order by c.created_at, c.id)
        end as rows
      from changed c
      where c.kind <> 'imported'
      group by c.channel_id
    ) s
    join public.chat_channels ch on ch.id = s.channel_id
    join public.members m on m.chapter_id = ch.chapter_id
    where public.chat_channel_readable_by(s.channel_id, m.user_id);
  exception when others then
    -- Swallowed so a signal can never fail a send, logged so it is seen
    -- (#978). Badges catch up on focus and on reconnect.
    raise warning 'ping trigger failed for chat_messages (topic=inbox:?): %', sqlerrm;
  end;
  return null;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Reactions and votes: the same, less anybody who blocked their author.
-- ---------------------------------------------------------------------------

create or replace function public.realtime_notify_chat_actions()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  begin
    -- A message deleted for good takes its actions with it; by then the join
    -- finds no message and nothing is sent.
    perform realtime.send(
      jsonb_build_object('op', tg_op, 'channel_id', s.channel_id, 'rows', s.rows),
      'action',
      'inbox:' || s.user_id::text,
      true
    )
    from (
      with acted as (
        select a.*, msg.channel_id
        from changed a
        join public.chat_messages msg on msg.id = a.message_id
      ),
      -- Asked once per channel, however many rows the statement touched.
      readers as materialized (
        select ch.id as channel_id, ch.chapter_id, m.user_id
        from public.chat_channels ch
        join public.members m on m.chapter_id = ch.chapter_id
        where ch.id in (select channel_id from acted)
          and public.chat_channel_readable_by(ch.id, m.user_id)
      )
      select
        r.user_id,
        r.channel_id,
        case when count(*) <= 50 then
          jsonb_agg(
            case when tg_op = 'DELETE'
              then jsonb_build_object('id', a.id)
              else to_jsonb(a) - 'channel_id'
            end
            order by a.created_at, a.id
          )
        end as rows
      from acted a
      join readers r on r.channel_id = a.channel_id
      -- A removal names nobody, and must reach a reader who blocked the person
      -- after their app had the reaction.
      where tg_op = 'DELETE'
         or not (
           starts_with(a.action_type, 'reaction:')
           and exists (
             select 1
             from public.chat_member_blocks b
             where b.chapter_id = r.chapter_id
               and b.blocker_user_id = r.user_id
               and b.blocked_user_id = a.user_id
           )
         )
      group by r.user_id, r.channel_id
    ) s;
  exception when others then
    raise warning 'ping trigger failed for chat_message_actions (topic=inbox:?): %', sqlerrm;
  end;
  return null;
end;
$$;

-- `chat_channel_readable_by` answers for anybody, so no client may call it.
do $$
declare
  v_fn text;
  v_role text;
begin
  foreach v_fn in array array[
    'public.chat_channel_readable_by(uuid, uuid)',
    'public.realtime_notify_chat_messages()',
    'public.realtime_notify_chat_actions()'
  ] loop
    execute format('revoke all on function %s from public', v_fn);
    foreach v_role in array array['anon', 'authenticated'] loop
      if exists (select 1 from pg_roles where rolname = v_role) then
        execute format('revoke all on function %s from %I', v_fn, v_role);
      end if;
    end loop;
  end loop;
end
$$;

drop trigger if exists realtime_notify_chat_messages_ins on public.chat_messages;
drop trigger if exists realtime_notify_chat_messages_upd on public.chat_messages;
create trigger realtime_notify_chat_messages_ins
  after insert on public.chat_messages
  referencing new table as changed
  for each statement execute function public.realtime_notify_chat_messages();
create trigger realtime_notify_chat_messages_upd
  after update on public.chat_messages
  referencing new table as changed
  for each statement execute function public.realtime_notify_chat_messages();

drop trigger if exists realtime_notify_chat_actions_ins on public.chat_message_actions;
drop trigger if exists realtime_notify_chat_actions_upd on public.chat_message_actions;
drop trigger if exists realtime_notify_chat_actions_del on public.chat_message_actions;
create trigger realtime_notify_chat_actions_ins
  after insert on public.chat_message_actions
  referencing new table as changed
  for each statement execute function public.realtime_notify_chat_actions();
create trigger realtime_notify_chat_actions_upd
  after update on public.chat_message_actions
  referencing new table as changed
  for each statement execute function public.realtime_notify_chat_actions();
create trigger realtime_notify_chat_actions_del
  after delete on public.chat_message_actions
  referencing old table as changed
  for each statement execute function public.realtime_notify_chat_actions();

-- ---------------------------------------------------------------------------
-- 4. The read policy, re-created whole with the `inbox:` arm: a member's
--    inbox is theirs alone, as `notif:` is.
-- ---------------------------------------------------------------------------

do $$
begin
  if not exists (select 1 from pg_namespace where nspname = 'realtime') then
    return;
  end if;
  if not exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
                 where n.nspname = 'realtime' and c.relname = 'messages') then
    return;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    return;
  end if;

  execute 'drop policy if exists "realtime_messages_scoped_select" on realtime.messages';
  execute $p$
    create policy "realtime_messages_scoped_select"
      on realtime.messages for select
      to authenticated
      using (
        -- The suffix is matched against a full UUID shape BEFORE it is cast.
        -- A topic is attacker-chosen (any client may attempt to subscribe to
        -- any string), and `'garbage'::uuid` raises rather than returning
        -- false -- which would turn a denial into an error, and a cheap error
        -- an unauthenticated-ish caller can trigger at will is a DoS lever.
        -- `substring(... from N)` is 1-indexed: N is the prefix length + 1.
        case
          when realtime.topic() ~* '^notif:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
            public.realtime_can_read_user_scope(substring(realtime.topic() from 7)::uuid)
          when realtime.topic() ~* '^events:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
            public.realtime_can_read_chapter_scope(substring(realtime.topic() from 8)::uuid)
          when realtime.topic() ~* '^attendance:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
            public.realtime_can_read_event_scope(substring(realtime.topic() from 12)::uuid)
          when realtime.topic() ~* '^presence:chapter:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
            public.realtime_can_read_chapter_scope(substring(realtime.topic() from 18)::uuid)
          when realtime.topic() ~* '^chat:channel:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
            public.can_read_chat_channel(substring(realtime.topic() from 14)::uuid)
          when realtime.topic() ~* '^house:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
            public.realtime_can_read_chapter_scope(substring(realtime.topic() from 7)::uuid)
          when realtime.topic() ~* '^inbox:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
            public.realtime_can_read_user_scope(substring(realtime.topic() from 7)::uuid)
          else false
        end
      )
  $p$;
end
$$;
