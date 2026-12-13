-- The house's change ping (Cutover 4.4, #6562): a contentless "the chapter's
-- members changed" on the private topic `house:<chapters.id>`, so the
-- founder's "They are moving in" screen lights a brother's room the moment
-- he joins, without a refresh.
--
-- WHY A PING AND NOT THE ROW
--
-- The same reasoning as the three pings 20260816140000_realtime_carrier_repair.sql
-- added (notifications, events, attendance): the subscriber never reads the
-- changed row. The house screen invalidates `GET /v1/house` and re-reads it
-- through the API, where `members:view` lives. So the transport carries
-- `{table, op}` and nothing else: no member id, no name, no chapter data.
-- `members` stays default-deny to the browser.
--
-- WHY A TRIGGER AND NOT THE API
--
-- A member arrives by many paths (an invite link, a member's own copy of it,
-- a bid accepted, an officer adding them by hand, the founder's own
-- onboarding), and leaves or changes floor by others. A trigger on
-- `members` covers every one of them with no API path left to forget.
--
-- SHAPE
--
-- Exactly the carrier repair's: FOR EACH STATEMENT over a transition table
-- named `changed`, one trigger per operation, one ping per distinct
-- chapter, and every send inside its own exception block that logs and
-- swallows, so a ping can never fail a write to `members` (the block comment
-- in 20260816140000 explains each of those, and
-- 20260901170000_realtime_ping_swallow_warning.sql the warning). Updates
-- ping too: a member's class (their floor) and the Alumni role (moving out)
-- are updates, and the house shows both. Statement-level keeps a bulk update
-- to one ping per chapter.
--
-- WHO MAY LISTEN
--
-- `realtime_messages_scoped_select` gains one arm: `house:<chapter>` is read
-- by that chapter's members (`realtime_can_read_chapter_scope`), as
-- `events:<chapter>` is. Not narrower than that, for the same reason the
-- carrier repair gives for attendance: this authorises a contentless ping,
-- never a row, and the re-read is behind the API's own guard. The policy is
-- re-created whole from 20260906203000_realtime_presence_private.sql with
-- that one arm added. Nothing may write the topic: the insert policy is
-- unchanged, so `house:` falls to its `else false`, and only this trigger
-- sends on it (`realtime.send`, as definer).
--
-- The other half of this contract is `CHANGE_TOPIC_BUILDERS.members` in
-- `packages/chat-core/src/change-topics.ts`; the pin test
-- (`apps/web/lib/realtime/change-topics.spec.ts`) replays the migrations and
-- holds the two together.

create or replace function public.realtime_notify_members()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_scope uuid;
begin
  begin
    for v_scope in select distinct chapter_id from changed where chapter_id is not null
    loop
      perform realtime.send(
        jsonb_build_object('table', 'members', 'op', tg_op),
        'change',
        'house:' || v_scope::text,
        true
      );
    end loop;
  exception when others then
    -- Deliberately swallowed, logged so the swallow is observable (#978):
    -- the house screen also re-reads on focus and reconnect, and a house a
    -- moment stale is strictly better than a failed join.
    raise warning 'ping trigger failed for members (topic=house:%): %',
      coalesce(v_scope::text, '?'), sqlerrm;
  end;
  return null;
end;
$$;

revoke all on function public.realtime_notify_members() from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on function public.realtime_notify_members() from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on function public.realtime_notify_members() from authenticated;
  end if;
end
$$;

drop trigger if exists realtime_notify_members_ins on public.members;
drop trigger if exists realtime_notify_members_upd on public.members;
drop trigger if exists realtime_notify_members_del on public.members;
create trigger realtime_notify_members_ins
  after insert on public.members
  referencing new table as changed
  for each statement execute function public.realtime_notify_members();
create trigger realtime_notify_members_upd
  after update on public.members
  referencing new table as changed
  for each statement execute function public.realtime_notify_members();
create trigger realtime_notify_members_del
  after delete on public.members
  referencing old table as changed
  for each statement execute function public.realtime_notify_members();

-- The read policy, re-created whole with the `house:` arm.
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
          else false
        end
      )
  $p$;
end
$$;
