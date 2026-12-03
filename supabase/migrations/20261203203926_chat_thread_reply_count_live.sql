-- Message threads: the reply count counts only replies that are drawn (#6504).
--
-- spec/behavior/chat/README.md § Message threads owns the rule. Since
-- 2026-12-01 a deleted message draws no row (§ Edit and delete), but
-- `chat_messages.thread_reply_count` only ever went up (the insert trigger,
-- `chat_messages_bump_thread_summary`), so a thread with 3 replies, 2 of them
-- deleted, still said "3 replies" above the one it drew, and a parent whose
-- replies were all deleted kept a card that opened onto nothing.
--
-- 0. The insert trigger (`20261112121000`'s, otherwise unchanged) no longer
--    counts a reply inserted already deleted.
-- 1. An update trigger takes a reply off its parent's count when it is
--    deleted (`is_deleted` false to true), never below 0, and puts it back if
--    one is ever undeleted.
-- 2. A delete trigger takes a live reply off when its row goes (a purge).
-- 3. Backfill: every parent's count recomputed from its replies that are not
--    deleted. It only corrects counts; no message changes.
--
-- Readers: a count of 0 is "no thread" to both clients (`threadSummaryOf`),
-- so the card goes; `ChatService`'s first-reply check (count 0) then treats
-- the next reply as a first one and adds the parent's author as a follower,
-- which `ensureFollowing` never does over a mute or an unfollow.

-- 0. The insert trigger, redefined from `20261112121000` -----------------------

create or replace function public.chat_messages_bump_thread_summary()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update chat_messages p
     -- A reply that arrives deleted is not counted (#6504).
     set thread_reply_count = p.thread_reply_count
           + case when new.is_deleted then 0 else 1 end,
         thread_last_reply_at = greatest(
           coalesce(p.thread_last_reply_at, '-infinity'::timestamptz),
           new.created_at
         ),
         -- Newest sender first, each once, at most three: the chip's avatars.
         -- A null sender (an imported row) has no avatar to show.
         thread_recent_sender_ids = case
           when new.sender_id is null then p.thread_recent_sender_ids
           else (
             array_prepend(
               new.sender_id,
               array_remove(p.thread_recent_sender_ids, new.sender_id)
             )
           )[1:3]
         end,
         -- The card's preview: the newest reply not deleted (#4297). Compared
         -- with the reply it holds, not `thread_last_reply_at`, which still
         -- dates a deleted newest reply. Every SET reads the row as it was,
         -- and a concurrent reply's update re-reads it first, so the later
         -- of two replies wins whichever commits first.
         thread_last_reply = case
           when new.is_deleted then p.thread_last_reply
           when new.created_at >= coalesce(
             (p.thread_last_reply ->> 'created_at')::timestamptz,
             '-infinity'::timestamptz
           ) then chat_thread_reply_preview(new)
           else p.thread_last_reply
         end
   where p.id = new.thread_root_id;
  return null;
end
$$;


-- 1. Deleted, or undeleted -----------------------------------------------------

-- `security definer` for the reason `chat_messages_bump_thread_summary` is: the
-- replier may not be allowed to update the parent's row. The parent's own
-- update has no `thread_root_id`, so it never re-enters this trigger.
create or replace function public.chat_messages_count_thread_reply_delete()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update chat_messages p
     set thread_reply_count = greatest(
           p.thread_reply_count + case when new.is_deleted then -1 else 1 end,
           0
         )
   where p.id = new.thread_root_id;
  return null;
end
$$;

drop trigger if exists chat_messages_thread_reply_count_delete on public.chat_messages;
create trigger chat_messages_thread_reply_count_delete
  after update of is_deleted
  on public.chat_messages
  for each row
  when (new.thread_root_id is not null
        and old.is_deleted is distinct from new.is_deleted)
  execute function public.chat_messages_count_thread_reply_delete();

-- 2. A reply's row removed ------------------------------------------------------

create or replace function public.chat_messages_count_thread_reply_purge()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update chat_messages p
     set thread_reply_count = greatest(p.thread_reply_count - 1, 0)
   where p.id = old.thread_root_id;
  return null;
end
$$;

drop trigger if exists chat_messages_thread_reply_count_purge on public.chat_messages;
create trigger chat_messages_thread_reply_count_purge
  after delete
  on public.chat_messages
  for each row
  when (old.thread_root_id is not null and not old.is_deleted)
  execute function public.chat_messages_count_thread_reply_purge();

-- Supabase grants new functions to `anon` and `authenticated` directly, so
-- revoking from `public` alone leaves them callable. A trigger function has no
-- caller but its trigger.
revoke execute on function public.chat_messages_count_thread_reply_delete() from public;
revoke execute on function public.chat_messages_count_thread_reply_purge() from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke execute on function public.chat_messages_count_thread_reply_delete() from anon;
    revoke execute on function public.chat_messages_count_thread_reply_purge() from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke execute on function public.chat_messages_count_thread_reply_delete() from authenticated;
    revoke execute on function public.chat_messages_count_thread_reply_purge() from authenticated;
  end if;
end
$$;

-- 3. Backfill ------------------------------------------------------------------

-- Only parents whose count is wrong, so a correct one isn't rewritten (each
-- update echoes to the channel's open clients). Threads shipped on
-- 2026-11-10, so this is a small number of rows.
update public.chat_messages p
   set thread_reply_count = live.n
  from (
    select r.thread_root_id as id, count(*) filter (where not r.is_deleted) as n
      from public.chat_messages r
     where r.thread_root_id is not null
     group by r.thread_root_id
  ) live
 where p.id = live.id
   and p.thread_reply_count is distinct from live.n;

-- And a parent still counting replies whose rows are all gone.
update public.chat_messages p
   set thread_reply_count = 0
 where p.thread_root_id is null
   and p.thread_reply_count > 0
   and not exists (
     select 1 from public.chat_messages r where r.thread_root_id = p.id
   );
