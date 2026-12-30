-- A conversation between chapters that nobody can open is deleted a year later
-- (spec/behavior/chat/between-chapters.md § When someone leaves or changes).
--
-- It ends when no place in it is read (`chat_seat_reads`), whatever ended the
-- last one: leaving, losing a job, a deleted account or chapter. Nothing runs at
-- that moment, because a place ends in a dozen ways. A daily job looks instead, so
-- the year starts on the day it first finds nobody, and starts over if somebody
-- can read it again.
--
-- Promotion: before the API that calls it. Deletes nothing by itself. Check:
--   select to_regproc('public.delete_ended_shared_conversations') is not null;  -- true
--
-- Rollback: a forward migration that drops the four functions and the table, once
-- no deployed API calls them. What was deleted by then is only in the backups.

set local lock_timeout = '5s';

-- No foreign key: the row outlives its channel until the files are gone too,
-- because nothing else would say where they are.
create table public.ended_shared_conversations (
  channel_id uuid primary key,
  ended_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on table public.ended_shared_conversations is
  'Conversations between chapters that nobody can open. Once `deleted_at` is set, only the files are left to delete.';
comment on column public.ended_shared_conversations.ended_at is
  'When the daily job first found nobody who could open it.';

alter table public.ended_shared_conversations enable row level security;
revoke all on table public.ended_shared_conversations from public, anon, authenticated;

create function public.shared_conversation_is_read(p_channel_id uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from chat_channel_seats s
     where s.channel_id = p_channel_id and chat_seat_reads(s));
$$;

-- An open report still needs the words around what it quotes, and one that was
-- just closed can hold files that its own release is about to delete.
create function public.shared_conversation_is_due(p_channel_id uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
           select 1 from ended_shared_conversations e
            where e.channel_id = p_channel_id and e.deleted_at is null
              and e.ended_at <= now() - interval '1 year')
     and not shared_conversation_is_read(p_channel_id)
     and not exists (
           select 1 from chat_message_reports r
            where r.channel_id = p_channel_id
              and (r.status = 'open'
                   or (r.evidence_released_at is null and r.reported_attachments <> '[]')));
$$;

-- Answers every one whose files are still to be deleted, those an earlier run
-- couldn't finish included. What `p_limit` leaves waits for the next run.
create function public.delete_ended_shared_conversations(p_limit integer)
returns setof uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_id uuid;
begin
  delete from ended_shared_conversations e
   where e.deleted_at is null and shared_conversation_is_read(e.channel_id);
  insert into ended_shared_conversations (channel_id)
  select c.id from chat_channels c
   where c.type in ('SHARED_DM', 'SHARED_GROUP') and not shared_conversation_is_read(c.id)
  on conflict do nothing;

  for v_id in
    select e.channel_id from ended_shared_conversations e
     where e.deleted_at is null and e.ended_at <= now() - interval '1 year'
       and shared_conversation_is_due(e.channel_id)
     order by e.ended_at, e.channel_id
     limit p_limit
  loop
    -- Held, then asked again: somebody may have got back in, and nobody can write
    -- in it while it is held.
    perform 1 from chat_channels c where c.id = v_id for update;
    if not found or not shared_conversation_is_due(v_id) then
      continue;
    end if;
    -- Two people have one request between them for good, so an accepted one with no
    -- conversation left would keep them from ever asking again.
    delete from chat_message_requests q where q.channel_id = v_id;
    delete from chat_channels c where c.id = v_id;
    update ended_shared_conversations e set deleted_at = now() where e.channel_id = v_id;
  end loop;

  return query
    select e.channel_id from ended_shared_conversations e
     where e.deleted_at is not null
     order by e.deleted_at, e.channel_id;
end;
$$;

-- Its files are gone, so nothing of it is left.
create function public.forget_ended_shared_conversation(p_channel_id uuid)
returns void language sql security definer set search_path = public, pg_temp as $$
  delete from ended_shared_conversations where channel_id = p_channel_id and deleted_at is not null;
$$;

revoke all on function
  public.shared_conversation_is_read(uuid),
  public.shared_conversation_is_due(uuid),
  public.delete_ended_shared_conversations(integer),
  public.forget_ended_shared_conversation(uuid)
  from public, anon, authenticated, service_role;
grant execute on function
  public.delete_ended_shared_conversations(integer),
  public.forget_ended_shared_conversation(uuid)
  to service_role;
