-- Unread counts also return when the first unread message was sent (#6660),
-- and can be asked for one channel (#6081).
--
-- A thread places its "New messages" divider above the first message after
-- the read cursor that the count counts. When more imported archive messages
-- than one page sit after the cursor, the loaded rows don't reach back to it,
-- and the thread can't tell whether the first counted row it holds is the
-- first unread one or whether more are still to load, so it paged back
-- through up to ten pages of imported history to find out. With the time of
-- the first counted message it knows without paging: a loaded counted row at
-- or before that time is the first unread one. A stale copy of the counts (a
-- phone resumed from a push) still holds the true first unread for its own
-- cursor, since messages that arrived later are later.
--
-- One channel (#6081): the stamp that opens a channel answers with the cursor
-- and counts it replaced, so a thread opened without fresh counts in hand (a
-- phone launched from a push, a web reload) still draws its line. That read
-- runs on every open, so it counts the one channel, not the whole chapter:
-- `p_channel_id`, null for every channel as before.
--
-- The body is 20261126001026's, unchanged but for the output column and the
-- channel filter: `min(m.created_at)` is taken over the rows the count
-- already reads, so this adds no read. A function's result type can't change
-- under `create or replace`, and a new argument makes a new function, so the
-- two-argument one is dropped and this one created, inside this migration's
-- transaction. The API that runs before this one calls it with two named
-- arguments, which the default fills, reads four of the five columns by name
-- and ignores the fifth.

drop function if exists public.get_channel_unread_counts(uuid, uuid);

create function public.get_channel_unread_counts(
  p_chapter_id uuid,
  p_user_id    uuid,
  p_channel_id uuid default null
)
returns table (
  channel_id      uuid,
  unread_count    bigint,
  mention_count   bigint,
  last_read_at    timestamptz,
  first_unread_at timestamptz
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    c.id,
    unread.unread_count,
    unread.mention_count + thread_mentions.mention_count,
    -- The cursor the counts were taken from, null for a channel never opened
    -- (#6052): the thread places its "New messages" divider by it.
    r.last_read_at,
    -- When the first message the count counts was sent, null when nothing is
    -- unread (#6660): a thread holding that message knows it is the first.
    unread.first_unread_at
  from chat_channels c
  left join channel_read_receipts r
    on r.channel_id = c.id
   and r.user_id = p_user_id
  cross join lateral (
    select
      count(*) as unread_count,
      count(*) filter (where p_user_id = any (m.mentions)) as mention_count,
      min(m.created_at) as first_unread_at
    from chat_messages m
    where m.channel_id = c.id
      -- A thread reply is not unread in its channel (#3785): it lives in the
      -- thread, and a followed thread shows its own count.
      and m.thread_root_id is null
      -- A deleted message is not unread.
      and m.is_deleted = false
      -- An imported archive message is never unread: it is history the
      -- chapter is importing, not a message anyone sent them.
      and m.kind <> 'imported'
      and m.created_at > coalesce(r.last_read_at, '-infinity'::timestamptz)
      -- Your own messages are never unread to you. `is distinct from` because
      -- sender_id is nullable; a null-sender message is nobody's own.
      and m.sender_id is distinct from p_user_id
      -- A `#chapter-audit` entry is not unread (2026-11-06).
      and not (
        m.kind = 'system_audit'
        and coalesce(m.client_message_id, '') like 'audit:%'
      )
      -- A message from a member you have blocked in this chapter is not
      -- unread, and so not a mention (#2521).
      and not exists (
        select 1
          from chat_member_blocks b
         where b.chapter_id = p_chapter_id
           and b.blocker_user_id = p_user_id
           and b.blocked_user_id = m.sender_id
      )
  ) unread
  cross join lateral (
    -- A thread reply that @mentions you counts until you read the thread or
    -- the channel, whichever is later. Reading the channel clears it too, so a
    -- client without thread UI can never strand a badge, and the channel
    -- receipt bounds the scan to recent replies (the partial index on
    -- (channel_id, created_at)). Same skips as the channel count.
    select count(*) as mention_count
      from chat_messages t
      left join chat_thread_follows f
        on f.thread_root_id = t.thread_root_id
       and f.user_id = p_user_id
     where t.channel_id = c.id
       and t.thread_root_id is not null
       and p_user_id = any (t.mentions)
       and t.is_deleted = false
       and t.kind <> 'imported'
       and t.sender_id is distinct from p_user_id
       and not exists (
         select 1
           from chat_member_blocks b
          where b.chapter_id = p_chapter_id
            and b.blocker_user_id = p_user_id
            and b.blocked_user_id = t.sender_id
       )
       and t.created_at > coalesce(
         greatest(r.last_read_at, f.last_read_at),
         '-infinity'::timestamptz
       )
  ) thread_mentions
  where c.chapter_id = p_chapter_id
    -- One channel when asked (#6081); its lateral reads run for it alone.
    and (p_channel_id is null or c.id = p_channel_id);
$$;

-- Dropping the function dropped its grants with it, so they are issued again:
-- the service role only, as before. `public` always exists; the Supabase roles
-- are absent in bare Postgres (PGlite in CI), so each is guarded.
revoke execute on function public.get_channel_unread_counts(uuid, uuid, uuid) from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke execute on function public.get_channel_unread_counts(uuid, uuid, uuid) from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke execute on function public.get_channel_unread_counts(uuid, uuid, uuid) from authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.get_channel_unread_counts(uuid, uuid, uuid) to service_role;
  end if;
end
$$;
