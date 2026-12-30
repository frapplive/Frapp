-- A conversation between chapters that nobody is left in is deleted a year later
-- (spec/behavior/chat/between-chapters.md § When someone leaves or changes).
--
-- It ends when no place in it belongs to somebody still in that chapter, whatever
-- ended the last one: leaving, losing a job, a deleted account or chapter. Nothing
-- runs at that moment, because a place ends in a dozen ways. A daily job looks
-- instead, so the year starts at the first look that finds nobody, and a look that
-- finds somebody again clears it.
--
-- Promotion: before the API that calls it. Deletes nothing by itself. Check:
--   select to_regproc('public.delete_ended_shared_conversation') is not null;  -- true
--
-- Rollback: a forward migration that puts back `frapp_reports` from
-- `20261230021227` and drops the five functions, the table and the two columns, once no
-- deployed API calls them. What was deleted by then is only in the backups.

set local lock_timeout = '5s';

-- No foreign key: the row outlives its channel until the files are gone too,
-- because nothing else would say where they are.
create table public.ended_shared_conversations (
  channel_id uuid primary key,
  ended_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on table public.ended_shared_conversations is
  'Conversations between chapters with nobody left in them. Once `deleted_at` is set, only the files are left to delete.';
comment on column public.ended_shared_conversations.ended_at is
  'When the daily job first found nobody in it.';

alter table public.ended_shared_conversations enable row level security;
revoke all on table public.ended_shared_conversations from public, anon, authenticated;

-- A closed report still says what it was sent in, and still stays hidden from a
-- reviewer who reported the same message.
alter table public.chat_message_reports
  add column deleted_channel_type text,
  add column deleted_message_id uuid;
comment on column public.chat_message_reports.deleted_channel_type is
  'The type of the conversation it was sent in, once that is deleted.';
comment on column public.chat_message_reports.deleted_message_id is
  'The message it was on, once the conversation is deleted.';

-- Not who reads it (`chat_channel_people`): somebody who blocked whoever started a
-- group never sees it, and still counts. Were it deleted for that, the starter
-- could start another, and so learn who blocked them.
create function public.shared_conversation_has_people(p_channel_id uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from chat_channel_seats s
     where s.channel_id = p_channel_id and chat_seat_is_live(s.user_id, s.chapter_id));
$$;

-- An open report, or one on the request that started it, still needs the words
-- around what it quotes. One just closed can hold files its own release is about
-- to delete. A report on a request names no conversation, and the request goes with
-- either person's account, so it is matched on `seat_pair`, which names both for good.
create function public.shared_conversation_is_due(p_channel_id uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
           select 1 from ended_shared_conversations e
            where e.channel_id = p_channel_id and e.deleted_at is null
              and e.ended_at <= now() - interval '1 year')
     and not shared_conversation_has_people(p_channel_id)
     and not exists (
           select 1 from chat_message_reports r
            where r.channel_id = p_channel_id
              and (r.status = 'open'
                   or (r.evidence_released_at is null and r.reported_attachments <> '[]')))
     and not exists (
           select 1 from chat_channels c
             join chat_message_reports r
               on r.about = 'request' and r.status = 'open'
              and strpos(c.seat_pair, r.reporter_user_id::text) > 0
              and strpos(c.seat_pair, r.reported_sender_id::text) > 0
            where c.id = p_channel_id);
$$;

-- What the job has to do today: the ones to delete, and the ones already deleted
-- whose files an earlier run couldn't. What `p_limit` leaves waits for the next run.
create function public.find_ended_shared_conversations(p_limit integer)
returns setof uuid language plpgsql security definer set search_path = public, pg_temp as $$
begin
  delete from ended_shared_conversations e
   where e.deleted_at is null and shared_conversation_has_people(e.channel_id);
  insert into ended_shared_conversations (channel_id)
  select c.id from chat_channels c
   where c.type in ('SHARED_DM', 'SHARED_GROUP') and not shared_conversation_has_people(c.id)
  on conflict do nothing;
  return query
    select e.channel_id from ended_shared_conversations e
     where e.deleted_at is not null or shared_conversation_is_due(e.channel_id)
     order by e.ended_at, e.channel_id
     limit p_limit;
end;
$$;

-- One at a time, so a long one can't take the others down with it at the API's 8
-- second limit. True once it is gone, and its files are left to delete. The request
-- that started it stays, because it is what lets the two write to each other.
create function public.delete_ended_shared_conversation(p_channel_id uuid)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
begin
  -- Held before it asks again: a report may be landing, and holds it too.
  perform 1 from chat_channels c where c.id = p_channel_id for update;
  if shared_conversation_is_due(p_channel_id) then
    update chat_message_reports r
       set deleted_channel_type = c.type, deleted_message_id = r.message_id
      from chat_channels c where c.id = p_channel_id and r.channel_id = c.id;
    delete from chat_channels c where c.id = p_channel_id;
    update ended_shared_conversations e set deleted_at = now() where e.channel_id = p_channel_id;
  end if;
  return exists (
    select 1 from ended_shared_conversations e
     where e.channel_id = p_channel_id and e.deleted_at is not null);
end;
$$;

-- Its files are gone, so nothing of it is left.
create function public.forget_ended_shared_conversation(p_channel_id uuid)
returns void language sql security definer set search_path = public, pg_temp as $$
  delete from ended_shared_conversations where channel_id = p_channel_id and deleted_at is not null;
$$;

-- As it was, but for the two columns above.
create or replace function public.frapp_reports(
  p_reviewer uuid,
  p_open boolean default true,
  p_id uuid default null,
  p_before timestamptz default null,
  p_limit integer default 50
)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(jsonb_agg(to_jsonb(page) order by page.created_at desc, page.id desc), '[]')
    from (
      select r.id,
             r.created_at,
             r.status,
             r.about,
             r.reason,
             r.details as note,
             r.reported_content as words,
             r.reported_attachments as attachments,
             r.evidence_released_at,
             r.resolved_at as closed_at,
             r.message_id,
             r.channel_id,
             coalesce(m.is_deleted, true) as message_gone,
             ch.chapter_id as council_id,
             council.name as council_name,
             ch.council_job as job,
             coalesce(ch.type, r.deleted_channel_type) as channel_type,
             r.reported_messages as messages,
             r.reported_sender_id as person_id,
             person.display_name as person_name,
             person_chapter.name as person_chapter_name,
             reporter.display_name as reported_by_name,
             r.reporter_chapter_id,
             reporter_chapter.name as reported_by_chapter_name,
             case when stop.user_id is not null then
               jsonb_build_object('until', stop.until)
             end as stop,
             person.id is not null and person.deleted_at is null as can_stop
        from chat_message_reports r
        left join users reporter on reporter.id = r.reporter_user_id
        left join users person on person.id = r.reported_sender_id
        left join chapters person_chapter on person_chapter.id = r.reported_chapter_id
        left join chapters reporter_chapter on reporter_chapter.id = r.reporter_chapter_id
        left join chat_channels ch on ch.id = r.channel_id
        left join chapters council on council.id = ch.chapter_id
        left join chat_messages m on m.id = r.message_id
        left join chat_shared_stops stop
          on stop.user_id = r.reported_sender_id
         and (stop.until is null or stop.until > now())
       where r.chapter_id is null
         and p_reviewer is not null
         and r.reported_sender_id is distinct from p_reviewer
         and r.reporter_user_id is distinct from p_reviewer
         and not exists (
           select 1
             from chat_message_reports own
            where (own.message_id = r.message_id or own.deleted_message_id = r.deleted_message_id)
              and own.reporter_user_id = p_reviewer
         )
         and case
               when p_id is not null then r.id = p_id
               else (r.status = 'open') = p_open
                and (p_before is null or r.created_at < p_before)
             end
       order by r.created_at desc, r.id desc
       limit greatest(p_limit, 0)
    ) as page;
$$;

revoke all on function
  public.shared_conversation_has_people(uuid),
  public.shared_conversation_is_due(uuid),
  public.find_ended_shared_conversations(integer),
  public.delete_ended_shared_conversation(uuid),
  public.forget_ended_shared_conversation(uuid)
  from public, anon, authenticated, service_role;
grant execute on function
  public.find_ended_shared_conversations(integer),
  public.delete_ended_shared_conversation(uuid),
  public.forget_ended_shared_conversation(uuid)
  to service_role;
