-- Someone out of reach is sent a request
-- (spec/behavior/chat/between-chapters.md).
--
--   1. The request, one for each two people.
--   2. Who may be written to, and who has to be asked.
--   3. What each side reads.
--   4. Asking, and starting.
--   5. Answering: open, accept, decline.
--   6. The conversation an accepted request makes.
--   7. Reports, and a deleted account.
--   8. Who may call what.
--
-- A sender learns one thing: that their request became a conversation. Waiting,
-- declined and blocked must stay the same to them, so the read for their side
-- (`shared_requests_sent`) and the write for it (`send_shared_request`) never
-- select `state` past "not accepted", nor `opened_at`, `decided_at` or a block
-- somebody else made. `shared_dms` names the request a conversation came from,
-- which is there once it is accepted and not before. Keep a new column of the
-- other person's out of all three.
--
-- Promotion: before the API that calls the new functions. The API running until
-- then lists the people to ask with the rest, and answers 404 when one is
-- written to. Writes no data. Check:
--   select to_regclass('public.chat_message_requests') is not null;  -- true
-- When this moves to stable, drop the test on `opens` from `chat_reach_people`
-- with the one on `opens_shared_direct`.
--
-- Rollback: a forward migration, once no deployed API calls the new functions.
-- It drops the table and the new functions, deletes the reports whose `about` is
-- 'declines', restores each function replaced here from
-- 20261229214206_shared_direct_messages.sql, and `claim_shared_report_mail` from
-- 20261229211933_council_channels.sql, and puts back the not null on
-- `chat_message_reports.reporter_user_id`. The conversations accepted ones made
-- stay: they are ordinary ones.

set local lock_timeout = '5s';

-- 1. The request ----------------------------------------------------------------

-- Not a channel until it is accepted, so nothing that takes a channel or a
-- message can be pointed at one. A chapter deleted from either side leaves the
-- row, shown to nobody: without it a declined request could be sent again.
-- `channel_id` is null on an accepted one whose conversation is gone. An accepted
-- one has no `words`: they are a message then, and deleting that would leave a
-- copy here.
create table public.chat_message_requests (
  id uuid primary key default gen_random_uuid(),
  from_user_id uuid not null references public.users(id) on delete cascade,
  from_chapter_id uuid references public.chapters(id) on delete set null,
  to_user_id uuid not null references public.users(id) on delete cascade,
  to_chapter_id uuid references public.chapters(id) on delete set null,
  words text,
  client_message_id text not null,
  sent_at timestamptz not null default now(),
  state text not null default 'waiting',
  decided_at timestamptz,
  opened_at timestamptz,
  channel_id uuid references public.chat_channels(id) on delete set null,
  constraint chat_message_requests_two_people check (from_user_id <> to_user_id),
  -- SHARED_REQUEST_MAX_CHARS in packages/validation/src/between-chapters.ts.
  constraint chat_message_requests_words_len check (char_length(words) between 1 and 500),
  constraint chat_message_requests_words_check check ((words is null) = (state = 'accepted')),
  constraint chat_message_requests_client_id_len check (char_length(client_message_id) between 1 and 200),
  constraint chat_message_requests_state_check check (state in ('waiting', 'declined', 'accepted')),
  constraint chat_message_requests_decided_check check ((state = 'waiting') = (decided_at is null)),
  constraint chat_message_requests_channel_check check (channel_id is null or state = 'accepted')
);
create unique index chat_message_requests_two_people_key
  on public.chat_message_requests (least(from_user_id, to_user_id), greatest(from_user_id, to_user_id));
create index idx_chat_message_requests_sent
  on public.chat_message_requests (from_user_id, sent_at desc);
create index idx_chat_message_requests_received
  on public.chat_message_requests (to_user_id, to_chapter_id);
create index idx_chat_message_requests_from_chapter
  on public.chat_message_requests (from_chapter_id) where from_chapter_id is not null;
create index idx_chat_message_requests_to_chapter
  on public.chat_message_requests (to_chapter_id) where to_chapter_id is not null;
create unique index chat_message_requests_channel_key
  on public.chat_message_requests (channel_id) where channel_id is not null;

alter table public.chat_message_requests enable row level security;
revoke all on table public.chat_message_requests from public, anon, authenticated;

-- What a phone's build has a screen for, beyond `opens_shared_direct`: it names
-- each itself, so the next one needs no column.
alter table public.push_tokens
  add column opens text[] not null default '{}';

-- 2. Reach ----------------------------------------------------------------------

-- The one rule for who can write to whom outside their chapter: `open` goes
-- straight in, `request` has to ask, and `sent` has asked. Someone it leaves out
-- can't be reached, and nothing says why. Someone who blocked the viewer isn't
-- left out, because the viewer would learn of the block; nor is someone who
-- declined them, who stays `sent`. Someone who is also in the viewer's chapter
-- isn't either: they would reach the viewer and not the other way round.
create or replace function public.chat_reach_people(
  p_viewer uuid, p_viewer_chapter uuid, p_chapter uuid default null, p_user uuid default null
) returns table (user_id uuid, chapter_id uuid, reach text, jobs text[], role_ids uuid[])
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare
  v_council boolean;
  v_jobs text[];
  v_exec boolean;
  v_linked uuid[];
  v_chapters uuid[];
  v_councils uuid[];
  v_blocked uuid[] := shared_blocked_user_ids(p_viewer);
begin
  if shared_finder_state(p_viewer_chapter, p_viewer) <> 'open' then
    return;
  end if;

  select c.kind = 'council' into v_council from chapters c where c.id = p_viewer_chapter;
  if v_council then
    v_linked := array(select cc.chapter_id from council_chapters cc
                       where cc.council_id = p_viewer_chapter and cc.status = 'accepted');
  else
    v_jobs := array(select o.job from chapter_officers(array[p_viewer_chapter], council_jobs(), p_viewer) o);
    v_linked := array(select cc.council_id from council_chapters cc
                       where cc.chapter_id = p_viewer_chapter and cc.status = 'accepted');
  end if;
  v_exec := v_jobs && '{exec board,president}';

  select array_agg(k.chapter_id) filter (where k.kind = 'chapter'),
         array_agg(k.chapter_id) filter (where k.kind = 'council')
    into v_chapters, v_councils
    from chapters_checked_at(chapter_checked_schools(p_viewer_chapter)) k
   where k.chapter_id <> p_viewer_chapter
     and (p_chapter is null or k.chapter_id = p_chapter);

  return query
  with found as (
    select o.user_id, o.chapter_id, false as council,
           array_agg(distinct o.job) as jobs, array_agg(distinct o.role_id) as role_ids
      from chapter_officers(v_chapters, council_jobs(), p_user) o
     group by 1, 2
    union all
    select m.user_id, m.council_id, true, null, m.role_ids
      from council_managers(v_councils, p_user) m
     where not m.left_out
  ), asked as (
    -- What the two have asked each other, whichever chapters they used. It wins
    -- over jobs. Which of theirs were declined is never looked at.
    select q.to_user_id as user_id, 'sent' as reach
      from chat_message_requests q where q.from_user_id = p_viewer and q.state <> 'accepted'
    union all
    select q.from_user_id, 'open' from chat_message_requests q where q.to_user_id = p_viewer
    union all
    select q.to_user_id, 'open'
      from chat_message_requests q where q.from_user_id = p_viewer and q.state = 'accepted'
  ), judged as (
    select f.*,
           case
             when a.reach is not null then a.reach
             when (v_council or f.council) and f.chapter_id = any (v_linked) then 'open'
             when f.jobs && v_jobs then 'open'
             when v_exec and f.jobs && '{exec board,president}' then 'open'
             else 'request'
           end as reach
      from found f
      left join asked a on a.user_id = f.user_id
  )
  select j.user_id, j.chapter_id, j.reach, j.jobs, j.role_ids
    from judged j
   where j.user_id <> p_viewer
     and j.user_id <> all (v_blocked)
     and chat_can_be_reached(j.user_id)
     -- Someone whose phones all lack the screen would be sent what they never
     -- see. Someone with no phone here reads on the web, which has it.
     and coalesce((select bool_or(case j.reach when 'open' then t.opens_shared_direct
                                               when 'request' then 'requests' = any (t.opens)
                                               else true end)
                     from push_tokens t where t.user_id = j.user_id), true);
end;
$$;

-- Whether the person a request was sent to is shown it. Everything else about
-- it, the act included, is the 404 of one that isn't there. The chapter has to
-- be checked still, or it could take another's name while its request waits. The
-- sender has to be someone who can be reached, or accepting would start a
-- conversation on an app with no screen for it. The sender is told of neither.
create function public.shared_request_stands(p_request chat_message_requests)
returns boolean language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  return p_request.state = 'waiting'
     and chat_seat_is_live(p_request.to_user_id, p_request.to_chapter_id)
     and chat_seat_is_live(p_request.from_user_id, p_request.from_chapter_id)
     and chat_can_be_reached(p_request.from_user_id)
     and chapter_checked_schools(p_request.from_chapter_id) <> '{}'
     and p_request.from_user_id <> all (shared_blocked_user_ids(p_request.to_user_id));
end;
$$;

-- The request between these two that the viewer has a row for in this chapter:
-- the one they sent from it, or the one that waits for them in it.
create function public.shared_request_between(p_viewer uuid, p_viewer_chapter uuid, p_person uuid)
returns uuid language sql stable security definer set search_path = public, pg_temp as $$
  select q.id from chat_message_requests q
   where least(q.from_user_id, q.to_user_id) = least(p_viewer, p_person)
     and greatest(q.from_user_id, q.to_user_id) = greatest(p_viewer, p_person)
     and case when q.from_user_id = p_viewer
              then q.state <> 'accepted' and q.from_chapter_id = p_viewer_chapter and q.to_chapter_id is not null
              else q.to_chapter_id = p_viewer_chapter and shared_request_stands(q) end;
$$;

-- One chapter's people, or the ones a name or a job matches. With neither a
-- chapter nor a word of two letters it answers nothing, and it never pages, so
-- it can't be used to list a school. A chapter's people come in the order of
-- its roles, the President first; a search comes by name.
drop function public.find_people_between_chapters(uuid, uuid, text, uuid, integer);
create function public.find_people_between_chapters(
  p_viewer uuid, p_viewer_chapter uuid, p_query text default null,
  p_chapter uuid default null, p_limit integer default 20
) returns table (user_id uuid, name text, avatar_url text, title text, jobs text[],
                 chapter_id uuid, chapter_name text, chapter_kind text, branding jsonb,
                 reach text)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare
  v_words text[] := search_name_patterns(p_query);
begin
  if (p_query is null and p_chapter is null)
     or (p_query is not null and not exists (
       select 1 from unnest(v_words) w where char_length(w) >= char_length('% ab%'))) then
    return;
  end if;
  return query
  select u.id, u.display_name, u.avatar_url, t.title, r.jobs, c.id, c.name, c.kind, c.branding, r.reach
    from chat_reach_people(p_viewer, p_viewer_chapter, p_chapter) r
    join users u on u.id = r.user_id
    join chapters c on c.id = r.chapter_id
   cross join lateral (
     select string_agg(o.name, ', ' order by o.display_order, o.name) as title,
            min(o.display_order) as place
       from roles o where o.id = any (r.role_ids)
   ) t
   where p_query is null
      or ' ' || search_name_text(concat_ws(' ', u.display_name, t.title, array_to_string(r.jobs, ' ')))
           like all (v_words)
   order by case when p_chapter is not null then t.place end, u.display_name, u.id, c.id
   limit least(greatest(p_limit, 0), 100);
end;
$$;

-- The chapters and councils with someone to write to or ask, or the one named,
-- each with a school both are checked at.
create or replace function public.find_chapters_between(
  p_viewer uuid, p_viewer_chapter uuid, p_chapter uuid default null
) returns table (chapter_id uuid, name text, kind text, branding jsonb, school_name text)
language sql stable security definer set search_path = public, pg_temp as $$
  with here as materialized (
    select k.chapter_id, min(s.name) as school_name
      from chapters_checked_at(chapter_checked_schools(p_viewer_chapter)) k
      join schools s on s.id = k.school_id
     group by 1
  )
  select c.id, c.name, c.kind, c.branding, here.school_name
    from chapters c
    join here on here.chapter_id = c.id
   where c.id in (select r.chapter_id from chat_reach_people(p_viewer, p_viewer_chapter, p_chapter) r)
   order by c.name, c.id;
$$;

-- One person's card: someone the viewer can write to or ask, or the other
-- person in a conversation or a request the viewer has, speaking for that
-- chapter. No row is the same 404 as someone who isn't there, so it never says
-- that a person is in a chapter the viewer hasn't met them from.
drop function public.person_between_chapters(uuid, uuid, uuid, uuid);
create function public.person_between_chapters(
  p_viewer uuid, p_viewer_chapter uuid, p_person uuid, p_chapter uuid
) returns table (user_id uuid, name text, avatar_url text, class_year integer, bio text, title text,
                 chapter_id uuid, chapter_name text, chapter_kind text, branding jsonb,
                 channel_id uuid, blocked boolean, reach text)
language sql stable security definer set search_path = public, pg_temp as $$
  with had as (
    select theirs.channel_id
      from chat_channel_seats mine
      join chat_channel_seats theirs on theirs.channel_id = mine.channel_id
      join chat_channels c on c.id = mine.channel_id and c.type = 'SHARED_DM'
     where mine.user_id = p_viewer and mine.chapter_id = p_viewer_chapter
       and theirs.user_id = p_person and theirs.chapter_id = p_chapter
       and p_person <> p_viewer
       and chat_seat_is_live(mine.user_id, mine.chapter_id)
       and chat_seat_is_live(theirs.user_id, theirs.chapter_id)
       and shared_dm_shown(mine.channel_id, p_viewer)
  ), asked as (
    select 1
      from chat_message_requests q
     where q.id = shared_request_between(p_viewer, p_viewer_chapter, p_person)
       and p_chapter = case when q.from_user_id = p_person then q.from_chapter_id else q.to_chapter_id end
       and chat_seat_is_live(p_viewer, p_viewer_chapter)
       and chat_seat_is_live(p_person, p_chapter)
  ), reached as materialized (
    select chat_reach(p_viewer, p_viewer_chapter, p_person, p_chapter) as reach
  )
  select u.id, u.display_name, u.avatar_url, u.graduation_year, u.bio,
         shared_title(u.id, c.id, array(
           select j.role_id from council_job_roles(array[c.id], council_jobs()) j)),
         c.id, c.name, c.kind, c.branding,
         (select had.channel_id from had),
         u.id = any (shared_blocked_user_ids(p_viewer)),
         reached.reach
    from reached
    join users u on u.id = p_person
    join chapters c on c.id = p_chapter
   where exists (select 1 from had)
      or exists (select 1 from asked)
      or reached.reach <> 'none';
$$;

-- 3. What each side reads ---------------------------------------------------------

-- The ones someone sent from this chapter that aren't conversations. It has no
-- column for what happened to one: see the top of this file before adding any.
create function public.shared_requests_sent(p_chapter_id uuid, p_user_id uuid, p_id uuid default null)
returns table (id uuid, user_id uuid, name text, avatar_url text, title text,
               chapter_id uuid, chapter_name text, chapter_kind text, branding jsonb,
               words text, sent_at timestamptz)
language sql stable security definer set search_path = public, pg_temp as $$
  with mine as materialized (
    select q.id, q.to_user_id, q.to_chapter_id, q.words, q.sent_at
      from chat_message_requests q
     where q.from_user_id = p_user_id and q.from_chapter_id = p_chapter_id
       and q.state <> 'accepted'
       and (p_id is null or q.id = p_id)
       and (select chat_seat_is_live(p_user_id, p_chapter_id))
     order by q.sent_at desc, q.id
     limit 200
  ), jobs as materialized (
    select array(select j.role_id from council_job_roles(
      array(select distinct m.to_chapter_id from mine m), council_jobs()) j) as roles
  )
  select m.id, u.id, u.display_name, u.avatar_url,
         shared_title(u.id, c.id, (select roles from jobs)),
         c.id, c.name, c.kind, c.branding, m.words, m.sent_at
    from mine m
    join users u on u.id = m.to_user_id
    join chapters c on c.id = m.to_chapter_id
   order by m.sent_at desc, m.id;
$$;

-- The ones that wait for someone in this chapter.
create function public.shared_requests_received(p_chapter_id uuid, p_user_id uuid, p_id uuid default null)
returns table (id uuid, user_id uuid, name text, avatar_url text, title text,
               chapter_id uuid, chapter_name text, chapter_kind text, branding jsonb,
               words text, sent_at timestamptz, opened boolean)
language sql stable security definer set search_path = public, pg_temp as $$
  with mine as materialized (
    select q.* from chat_message_requests q
     where q.to_user_id = p_user_id and q.to_chapter_id = p_chapter_id
       and q.state = 'waiting'
       and (p_id is null or q.id = p_id)
       and shared_request_stands(q)
     order by q.sent_at desc, q.id
     limit 200
  ), jobs as materialized (
    select array(select j.role_id from council_job_roles(
      array(select distinct m.from_chapter_id from mine m), council_jobs()) j) as roles
  )
  select m.id, u.id, u.display_name, u.avatar_url,
         shared_title(u.id, c.id, (select roles from jobs)),
         c.id, c.name, c.kind, c.branding, m.words, m.sent_at, m.opened_at is not null
    from mine m
    join users u on u.id = m.from_user_id
    join chapters c on c.id = m.from_chapter_id
   order by m.sent_at desc, m.id;
$$;

-- `title` is null once they are out, and `closed` means nobody is there to read
-- it. `they_wrote` is whether there is anything of theirs to report. A hidden one
-- comes back marked, so a link to it still opens. `request_id` is the request it
-- was, for whoever still has that one open.
drop function public.shared_dms(uuid, uuid);
create function public.shared_dms(p_chapter_id uuid, p_user_id uuid)
returns table (
  channel_id uuid, started_at timestamptz, user_id uuid, name text, avatar_url text,
  chapter_id uuid, chapter_name text, chapter_kind text, branding jsonb, title text,
  closed boolean, texts_left integer, they_wrote boolean, hidden boolean,
  unread_count bigint, mention_count bigint, last_read_at timestamptz, first_unread_at timestamptz,
  latest jsonb, request_id uuid
)
language sql stable security definer set search_path = public, pg_temp as $$
  with mine as materialized (
    select s.channel_id, c.created_at
      from chat_channel_seats s
      join chat_channels c on c.id = s.channel_id
     where s.user_id = p_user_id and s.chapter_id = p_chapter_id
       and (select chat_seat_is_live(p_user_id, p_chapter_id))
       and shared_dm_shown(s.channel_id, p_user_id)
  ), viewer as materialized (
    select shared_blocked_user_ids(p_user_id) as blocked,
           coalesce((select s.read_receipts from user_settings s where s.user_id = p_user_id), true) as receipts
  ), others as materialized (
    select o.* from mine join chat_channel_seats o
        on o.channel_id = mine.channel_id and o.user_id <> p_user_id
  ), jobs as materialized (
    select array(
      select j.role_id from council_job_roles(
        array(select distinct o.chapter_id from others o join chapters c on c.id = o.chapter_id and c.kind = 'chapter'),
        council_jobs()) j) as roles
  )
  select mine.channel_id, mine.created_at, u.id, coalesce(u.display_name, 'Deleted User'), u.avatar_url,
         o.chapter_id, coalesce(o.chapter_name, c.name), c.kind, c.branding,
         shared_title(o.user_id, o.chapter_id, (select roles from jobs)),
         o.user_id is null or not chat_seat_is_live(o.user_id, o.chapter_id),
         shared_texts_left(mine.channel_id, p_user_id),
         o.user_id is not null and o.wrote_at is not null,
         r.hidden_at is not null and not exists (
           select 1 from chat_messages m
            where m.channel_id = mine.channel_id and m.created_at > r.hidden_at
              and not m.is_deleted and (m.sender_id = any (v.blocked)) is not true),
         unread.unread_count, unread.mention_count, unread.last_read_at, unread.first_unread_at,
         said.latest, q.id
    from mine
   cross join viewer v
    left join others o on o.channel_id = mine.channel_id
    left join chat_message_requests q on q.channel_id = mine.channel_id
    left join users u on u.id = o.user_id
    left join chapters c on c.id = o.chapter_id
    left join channel_read_receipts r on r.channel_id = mine.channel_id and r.user_id = p_user_id
   cross join lateral shared_channel_unread(mine.channel_id, p_user_id, null) as unread
    left join lateral (
      select jsonb_build_object(
               'message_id', m.id, 'sender_id', m.sender_id, 'sender_name', s.display_name,
               'from_chapter_id', m.from_chapter_id, 'content', left(m.content, 500), 'kind', m.kind,
               'created_at', m.created_at,
               'attachment_count', coalesce(m.metadata -> 'attachment_count', '0'),
               'has_gif', coalesce(jsonb_typeof(m.metadata -> 'gif') = 'object', false),
               'read_status', case when m.sender_id = p_user_id then
                 case when v.receipts and o.user_id is not null
                       and coalesce((select t.read_receipts from user_settings t where t.user_id = o.user_id), true)
                       and shared_blockers_among(p_user_id, array[o.user_id]) = '{}'
                       and exists (select 1 from channel_read_receipts x
                                    where x.channel_id = m.channel_id and x.user_id = o.user_id
                                      and x.last_read_at >= m.created_at)
                      then 'read' else 'sent' end end
             ) as latest
        from chat_messages m
        left join users s on s.id = m.sender_id
       where m.channel_id = mine.channel_id and m.thread_root_id is null and not m.is_deleted
         and (m.sender_id = any (v.blocked)) is not true
       order by m.created_at desc, m.id desc limit 1
    ) as said on true
   order by coalesce((said.latest ->> 'created_at')::timestamptz, mine.created_at) desc, mine.channel_id
   limit 500;
$$;

-- 4. Asking, and starting -----------------------------------------------------------

-- Tells people's open apps to read their list again. It carries nothing, so it
-- can be sent to someone the change isn't shown to.
create function public.signal_shared_requests(p_users uuid[])
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform realtime.send('{}'::jsonb, 'requests', 'inbox:' || u, true) from unnest(p_users) u;
exception when others then
  -- A signal never fails the write it tells of. The list is read again on focus.
  raise warning 'signal_shared_requests failed: %', sqlerrm;
end;
$$;

-- Held until the write is done, so an account or a chapter being deleted waits
-- for it and then takes away what it made, or is already gone when reach is
-- asked.
create function public.lock_people_and_chapters(p_users uuid[], p_chapters uuid[])
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform 1 from users where id = any (p_users) order by id for key share;
  perform 1 from chapters where id = any (p_chapters) order by id for key share;
end;
$$;

-- Both people and both chapters first, then the request: deleting an account or
-- a chapter holds that row and then comes for the request, so the other order
-- would leave the two waiting on each other. Null when it isn't there.
create function public.lock_shared_request(p_id uuid)
returns chat_message_requests language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_request chat_message_requests;
begin
  select * into v_request from chat_message_requests where id = p_id;
  perform lock_people_and_chapters(array[v_request.from_user_id, v_request.to_user_id],
                                   array[v_request.from_chapter_id, v_request.to_chapter_id]);
  select * into v_request from chat_message_requests where id = p_id for update;
  return v_request;
end;
$$;

-- `chat_channels.seat_pair` for two seats. Strict, because `least` passes over a
-- null and would answer half a pair.
create function public.shared_seat_pair(p_user uuid, p_chapter uuid, p_other uuid, p_other_chapter uuid)
returns text language sql immutable strict set search_path = public, pg_temp as $$
  select least(a collate "C", b) || '|' || greatest(a collate "C", b)
    from (select p_user || '@' || p_chapter as a, p_other || '@' || p_other_chapter as b) seats;
$$;

-- Makes a request the conversation it asked for. The caller holds its lock and
-- has checked the one accepting it. The words go in as the sender's own message,
-- sent when they were, and count as read and told: whoever accepts has just read
-- them. They are passed over if the sender already sent them there under the same
-- id. It shows to both again, though either hid it when it was empty. Nobody is
-- `created_by`, or accepting would spend one of the sender's conversations for
-- the day.
create function public.settle_shared_request(p_request chat_message_requests)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_pair text := shared_seat_pair(p_request.from_user_id, p_request.from_chapter_id,
                                  p_request.to_user_id, p_request.to_chapter_id);
  v_channel uuid;
begin
  if v_pair is not null then
    insert into chat_channels (name, type, seat_pair) values ('shared-dm', 'SHARED_DM', v_pair)
    on conflict (seat_pair) where type = 'SHARED_DM' do nothing;
    select c.id into v_channel from chat_channels c where c.type = 'SHARED_DM' and c.seat_pair = v_pair;
    insert into chat_channel_seats as s (channel_id, user_id, chapter_id, opened_at)
    values (v_channel, p_request.from_user_id, p_request.from_chapter_id, now()),
           (v_channel, p_request.to_user_id, p_request.to_chapter_id, now())
    on conflict (channel_id, user_id) do update set opened_at = coalesce(s.opened_at, excluded.opened_at);
  end if;

  -- Before the words go in: `chat_messages_first_texts` asks for it.
  update chat_message_requests
     set state = 'accepted', decided_at = now(), channel_id = v_channel, words = null
   where id = p_request.id;

  if v_channel is not null then
    with said as (
      insert into chat_messages (id, channel_id, sender_id, from_chapter_id, content, client_message_id, created_at)
      values (p_request.id, v_channel, p_request.from_user_id, p_request.from_chapter_id,
              p_request.words, p_request.client_message_id, p_request.sent_at)
      on conflict (channel_id, sender_id, client_message_id) where client_message_id is not null do nothing
      returning id
    )
    insert into chat_push_dispatches (message_id) select id from said;
    insert into channel_read_receipts as r (channel_id, user_id, last_read_at)
    values (v_channel, p_request.to_user_id, p_request.sent_at)
    on conflict (channel_id, user_id) do update
       set last_read_at = greatest(r.last_read_at, excluded.last_read_at);
    update channel_read_receipts set hidden_at = null
     where channel_id = v_channel and hidden_at is not null;
  end if;
  perform signal_shared_requests(array[p_request.from_user_id, p_request.to_user_id]);
  return v_channel;
end;
$$;

-- Accepts what `p_from` asked this person, declined or not, as it stands. False
-- when there is nothing to accept, or another device just did.
create function public.accept_request_from(p_user_id uuid, p_from uuid)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_request chat_message_requests;
begin
  select * into v_request from chat_message_requests
   where from_user_id = p_from and to_user_id = p_user_id and state <> 'accepted';
  if v_request.id is null then return false; end if;
  v_request := lock_shared_request(v_request.id);
  if (v_request.state <> 'accepted') is not true then return false; end if;
  perform settle_shared_request(v_request);
  return true;
end;
$$;

-- Why someone can't start or ask, from them alone, or null. A null
-- `p_min_hours` doesn't ask how long they have been here.
create function public.shared_start_refusal(p_user_id uuid, p_chapter_id uuid, p_min_hours integer)
returns text language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_state text := shared_finder_state(p_chapter_id, p_user_id);
begin
  return case
    when v_state = 'unchecked' then 'unchecked'
    when v_state <> 'open' and shared_chat_stopped(p_user_id) then 'stopped'
    when v_state <> 'open' then 'not_found'
    when exists (select 1 from members m where m.user_id = p_user_id and m.chapter_id = p_chapter_id
                    and m.created_at > now() - make_interval(hours => p_min_hours)) then 'too_new' end;
end;
$$;

-- The caller's own state is refused before the other person is looked at, so
-- those answers say nothing about them. A conversation they have no reason to
-- know of is passed over and asked for like a new one: its id would tell them the
-- other person opened it, and would let them write after losing the job that let
-- them.
--
-- Writing to someone who asked you accepts what they asked, declined or not, as
-- it stands. It is an answer, so neither limit is for it. From or to other
-- chapters that makes two conversations: theirs, and this one. `accepted` is
-- whether this call did that.
create or replace function public.start_shared_dm(
  p_user_id uuid, p_chapter_id uuid, p_target uuid, p_target_chapter uuid,
  p_daily_limit integer, p_min_hours integer
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_pair text := shared_seat_pair(p_user_id, p_chapter_id, p_target, p_target_chapter);
  v_reach text;
  v_answer boolean;
  v_accepted boolean := false;
  v_refused text;
  v_id uuid;
begin
  if v_pair is null or p_user_id = p_target or not chat_seat_is_live(p_user_id, p_chapter_id) then
    return jsonb_build_object('refused', 'not_found');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('start_shared:' || p_user_id, 0));
  perform lock_people_and_chapters(array[p_user_id, p_target], array[p_chapter_id, p_target_chapter]);

  v_reach := chat_reach(p_user_id, p_chapter_id, p_target, p_target_chapter);
  v_answer := v_reach = 'open' and exists (
    select 1 from chat_message_requests q
     where q.from_user_id = p_target and q.to_user_id = p_user_id and q.state <> 'accepted');
  if v_answer then
    v_accepted := accept_request_from(p_user_id, p_target);
  end if;

  select c.id into v_id from chat_channels c where c.type = 'SHARED_DM' and c.seat_pair = v_pair;
  if v_id is null or not shared_dm_shown(v_id, p_user_id) then
    v_refused := shared_start_refusal(p_user_id, p_chapter_id, case when not v_answer then p_min_hours end);
    if v_refused is not null then
      return jsonb_build_object('refused', v_refused);
    end if;
    if not v_answer and (select count(*) from chat_channels c
         where c.type = 'SHARED_DM' and c.created_by = p_user_id
           and c.created_at > now() - interval '24 hours') >= p_daily_limit then
      return jsonb_build_object('refused', 'daily_limit');
    end if;
    if v_reach <> 'open' then
      return jsonb_build_object('refused', 'not_found', 'ask_first', v_reach <> 'none');
    end if;

    insert into chat_channels (name, type, seat_pair, created_by)
    values ('shared-dm', 'SHARED_DM', v_pair, p_user_id)
    on conflict (seat_pair) where type = 'SHARED_DM' do nothing
    returning id into v_id;
    if v_id is not null then
      insert into chat_channel_seats (channel_id, user_id, chapter_id, opened_at)
      values (v_id, p_user_id, p_chapter_id, now()), (v_id, p_target, p_target_chapter, null);
      return jsonb_build_object('channel_id', v_id, 'created', true, 'accepted', v_accepted);
    end if;
    -- The other person started it at the same moment.
    select c.id into v_id from chat_channels c where c.type = 'SHARED_DM' and c.seat_pair = v_pair;
  end if;

  update chat_channel_seats set opened_at = now()
   where channel_id = v_id and user_id = p_user_id and opened_at is null;
  update channel_read_receipts set hidden_at = null
   where channel_id = v_id and user_id = p_user_id and hidden_at is not null;
  return jsonb_build_object('channel_id', v_id, 'created', false, 'accepted', v_accepted);
end;
$$;

-- The first message to someone out of reach. `request_id` is sent, and
-- `channel_id` is a conversation to send it in instead, because somebody has
-- written in it, or they are in reach, or they asked first. One the asker opened
-- while they were in reach and left empty takes no words now, so asking puts it
-- away: they would have the person in their list twice. A repeat of the same send
-- answers the same. Refusals say only what the sender has done or is.
create function public.send_shared_request(
  p_user_id uuid, p_chapter_id uuid, p_target uuid, p_target_chapter uuid,
  p_words text, p_client_message_id text,
  p_starts_per_day integer, p_min_hours integer,
  p_per_day integer, p_per_week integer, p_per_chapter integer
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_channel uuid;
  v_written boolean;
  v_reach text;
  v_id uuid;
  v_same boolean;
  v_refused text;
  v_sent record;
begin
  if p_target is null or p_target_chapter is null or p_user_id = p_target
     or not chat_seat_is_live(p_user_id, p_chapter_id) then
    return jsonb_build_object('refused', 'not_found');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('start_shared:' || p_user_id, 0));
  perform lock_people_and_chapters(array[p_user_id, p_target], array[p_chapter_id, p_target_chapter]);

  select c.id, exists (select 1 from chat_channel_seats s where s.channel_id = c.id and s.wrote_at is not null)
    into v_channel, v_written
    from chat_channels c
   where c.type = 'SHARED_DM'
     and c.seat_pair = shared_seat_pair(p_user_id, p_chapter_id, p_target, p_target_chapter)
     and shared_dm_shown(c.id, p_user_id);
  v_reach := chat_reach(p_user_id, p_chapter_id, p_target, p_target_chapter);
  if v_written or v_reach = 'open' then
    return start_shared_dm(p_user_id, p_chapter_id, p_target, p_target_chapter, p_starts_per_day, p_min_hours);
  end if;

  select q.id, q.client_message_id = p_client_message_id into v_id, v_same
    from chat_message_requests q
   where q.from_user_id = p_user_id and q.to_user_id = p_target and q.state <> 'accepted';
  if v_same then return jsonb_build_object('request_id', v_id, 'created', false); end if;
  if v_id is not null then return jsonb_build_object('refused', 'already_asked'); end if;

  v_refused := shared_start_refusal(p_user_id, p_chapter_id, p_min_hours);
  if v_refused is not null then
    return jsonb_build_object('refused', v_refused);
  end if;
  select count(*) filter (where q.sent_at > now() - interval '24 hours') as day,
         count(*) as week,
         count(*) filter (where q.to_chapter_id = p_target_chapter) as chapter
    into v_sent
    from chat_message_requests q
   where q.from_user_id = p_user_id and q.sent_at > now() - interval '7 days';
  v_refused := case when v_sent.day >= p_per_day then 'request_daily_limit'
                    when v_sent.week >= p_per_week then 'request_weekly_limit'
                    when v_sent.chapter >= p_per_chapter then 'request_chapter_limit'
                    when v_reach = 'none' then 'not_found' end;
  if v_refused is not null then
    return jsonb_build_object('refused', v_refused);
  end if;

  insert into chat_message_requests
    (from_user_id, from_chapter_id, to_user_id, to_chapter_id, words, client_message_id)
  values (p_user_id, p_chapter_id, p_target, p_target_chapter, p_words, p_client_message_id)
  on conflict (least(from_user_id, to_user_id), greatest(from_user_id, to_user_id)) do nothing
  returning id into v_id;
  if v_id is null then
    -- They asked at the same moment, so this is the answer to theirs.
    return start_shared_dm(p_user_id, p_chapter_id, p_target, p_target_chapter, p_starts_per_day, p_min_hours);
  end if;
  update chat_channel_seats set opened_at = null
   where channel_id = v_channel and user_id = p_user_id;
  perform signal_shared_requests(array[p_user_id, p_target]);
  return jsonb_build_object('request_id', v_id, 'created', true);
end;
$$;

-- 5. Answering ----------------------------------------------------------------------

-- Null, or false, from any of these is one 404: not theirs, not in this chapter,
-- answered the other way, or no longer shown to them.
create function public.open_shared_request(p_user_id uuid, p_chapter_id uuid, p_id uuid)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_request chat_message_requests := lock_shared_request(p_id);
begin
  if (v_request.to_user_id = p_user_id and v_request.to_chapter_id = p_chapter_id
      and shared_request_stands(v_request)) is not true then
    return false;
  end if;
  if v_request.opened_at is null then
    update chat_message_requests set opened_at = now() where id = p_id;
    perform signal_shared_requests(array[p_user_id]);
  end if;
  return true;
end;
$$;

-- `accepted` is whether this call did it, so a repeat tells the sender nothing.
create function public.accept_shared_request(p_user_id uuid, p_chapter_id uuid, p_id uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_request chat_message_requests := lock_shared_request(p_id);
begin
  if (v_request.to_user_id = p_user_id and v_request.to_chapter_id = p_chapter_id) is not true then
    return null;
  end if;
  if v_request.channel_id is not null then
    return jsonb_build_object('channel_id', v_request.channel_id, 'accepted', false);
  end if;
  if not shared_request_stands(v_request) then return null; end if;
  if shared_chat_stopped(p_user_id) then return jsonb_build_object('refused', 'stopped'); end if;
  return jsonb_build_object('channel_id', settle_shared_request(v_request), 'accepted', true,
                            'from_user_id', v_request.from_user_id, 'from_chapter_id', v_request.from_chapter_id);
end;
$$;

-- Called once a message between chapters is stored. Writing to someone who asked
-- you accepts it, in whichever conversation the two have. Not in the trigger on
-- `chat_messages`: that holds the writer's seat, and this takes the people and
-- the chapters first. It asks nothing about blocks, because a request left
-- waiting after they wrote would tell the sender of one.
create function public.accept_request_by_writing(p_user_id uuid, p_channel_id uuid)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
begin
  return coalesce((
    select accept_request_from(mine.user_id, theirs.user_id)
      from chat_channels c
      join chat_channel_seats mine on mine.channel_id = c.id and mine.user_id = p_user_id
      join chat_channel_seats theirs on theirs.channel_id = c.id and theirs.user_id <> p_user_id
     where c.id = p_channel_id and c.type = 'SHARED_DM' and mine.wrote_at is not null), false);
end;
$$;

-- Only their own devices are told. Blocking someone who is also in the chapter
-- spoken for is that chapter's own block, or their posts there would still show.
create function public.decline_shared_request(p_user_id uuid, p_chapter_id uuid, p_id uuid, p_block boolean)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_request chat_message_requests := lock_shared_request(p_id);
begin
  if (v_request.to_user_id = p_user_id and v_request.to_chapter_id = p_chapter_id
      and (v_request.state = 'declined' or shared_request_stands(v_request))) is not true then
    return false;
  end if;
  update chat_message_requests set state = 'declined', decided_at = now()
   where id = p_id and state = 'waiting';
  if p_block and exists (select 1 from members m
       where m.user_id = v_request.from_user_id and m.chapter_id = p_chapter_id) then
    insert into chat_member_blocks (chapter_id, blocker_user_id, blocked_user_id)
    values (p_chapter_id, p_user_id, v_request.from_user_id)
    on conflict (chapter_id, blocker_user_id, blocked_user_id) do nothing;
  elsif p_block then
    insert into user_blocks (blocker_user_id, blocked_user_id, chapter_id)
    values (p_user_id, v_request.from_user_id, v_request.from_chapter_id)
    on conflict (blocker_user_id, blocked_user_id) do nothing;
  end if;
  perform signal_shared_requests(array[p_user_id]);
  return true;
end;
$$;

-- 6. The conversation it makes --------------------------------------------------------

-- How many more texts someone may send before the other person writes. Null once
-- they have, when they accepted a request to be here, and when nobody is there
-- to write back.
create or replace function public.shared_texts_left(p_channel_id uuid, p_user_id uuid)
returns integer language sql stable security definer set search_path = public, pg_temp as $$
  select case when exists (
           select 1 from chat_channel_seats o
            where o.channel_id = p_channel_id and o.user_id <> p_user_id
              and o.wrote_at is null and chat_seat_is_live(o.user_id, o.chapter_id))
          and not exists (select 1 from chat_message_requests q where q.channel_id = p_channel_id)
         then greatest(0, shared_first_texts() - (
           select count(*) from chat_messages m
            where m.channel_id = p_channel_id and m.sender_id = p_user_id))::integer end;
$$;

-- Until the other person writes: text, and only so many. The first words ask
-- reach again, or an empty conversation opened while someone was an officer
-- would let them start it later as an alum. A request that was accepted is both
-- people's yes, so none of that holds in its conversation. A retry of a message
-- that landed goes on to the unique index, which the API answers with the first
-- one. It is looked for after the lock, so one still being written counts too.
create or replace function public.chat_messages_first_texts()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_mine chat_channel_seats;
  v_other chat_channel_seats;
begin
  if not exists (select 1 from chat_channels where id = new.channel_id and type = 'SHARED_DM') then
    return new;
  end if;

  select * into v_mine from chat_channel_seats
   where channel_id = new.channel_id and user_id = new.sender_id
     and chapter_id = new.from_chapter_id
     for update;
  if v_mine.user_id is null then
    raise exception 'shared_dm: no seat' using errcode = 'FR404';
  end if;
  if new.client_message_id is not null and exists (
       select 1 from chat_messages m
        where m.channel_id = new.channel_id and m.sender_id = new.sender_id
          and m.client_message_id = new.client_message_id) then
    return new;
  end if;
  select * into v_other from chat_channel_seats
   where channel_id = new.channel_id and user_id <> new.sender_id;

  if v_other.wrote_at is null
     and not exists (select 1 from chat_message_requests q where q.channel_id = new.channel_id) then
    if v_mine.wrote_at is null and chat_reach(
         v_mine.user_id, v_mine.chapter_id, v_other.user_id, v_other.chapter_id) <> 'open' then
      raise exception 'shared_dm: out of reach' using errcode = 'FR404';
    end if;
    if new.kind <> 'text' or new.metadata ?| '{gif,attachment_count}' then
      raise exception 'shared_dm: text only before a reply' using errcode = 'FR001';
    end if;
    if (select count(*) from chat_messages m
         where m.channel_id = new.channel_id and m.sender_id = new.sender_id) >= shared_first_texts() then
      raise exception 'shared_dm: three texts before a reply' using errcode = 'FR002';
    end if;
  end if;

  if v_mine.wrote_at is null then
    update chat_channel_seats set wrote_at = now()
     where channel_id = v_mine.channel_id and user_id = v_mine.user_id;
  end if;
  return new;
end;
$$;

-- 7. Reports, and a deleted account ---------------------------------------------------

-- What a report between chapters is about, where that isn't a message or a
-- conversation: a request, or someone whose requests keep being declined, which
-- nobody reported.
alter table public.chat_message_reports
  add column about text,
  alter column reporter_user_id drop not null,
  add constraint chat_message_reports_about_check
    check (about is null or (chapter_id is null and about in ('request', 'declines'))),
  add constraint chat_message_reports_reporter_check
    check ((reporter_user_id is null) = (about is not distinct from 'declines'));
create unique index chat_message_reports_one_open_per_request
  on public.chat_message_reports (reporter_user_id, reported_sender_id)
  where status = 'open' and about = 'request';
create unique index chat_message_reports_one_open_per_declined
  on public.chat_message_reports (reported_sender_id)
  where status = 'open' and about = 'declines';

-- A report on a request declines it in the same step, and copies its words.
-- Null is the 404.
create function public.report_shared_request(
  p_reporter uuid, p_chapter_id uuid, p_id uuid, p_reason text, p_details text
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_request chat_message_requests := lock_shared_request(p_id);
  v_id uuid;
begin
  if (v_request.to_user_id = p_reporter and v_request.to_chapter_id = p_chapter_id) is not true then
    return null;
  end if;
  select r.id into v_id from chat_message_reports r
   where r.reporter_user_id = p_reporter and r.reported_sender_id = v_request.from_user_id
     and r.status = 'open' and r.about = 'request';
  if v_id is not null then return jsonb_build_object('id', v_id, 'created', false); end if;
  if not decline_shared_request(p_reporter, p_chapter_id, p_id, false) then return null; end if;

  insert into chat_message_reports (about, reporter_user_id, reporter_chapter_id, reported_sender_id,
    reported_chapter_id, reported_content, reason, details, mail_due_at)
  values ('request', p_reporter, p_chapter_id, v_request.from_user_id,
          v_request.from_chapter_id, v_request.words, p_reason, p_details, now())
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'created', true);
end;
$$;

-- One report for someone when 5 of their last 10 requests were declined, or are
-- to people who blocked them. The next one counts only what they send after it.
-- The report mail's sweep calls this, never an ask or an answer: the sender could
-- time those.
create function public.report_declined_requests()
returns integer language sql security definer set search_path = public, pg_temp as $$
  with counted as (
    select q.*, row_number() over (partition by q.from_user_id order by q.sent_at desc, q.id) as place
      from chat_message_requests q
     where q.from_user_id in (select o.from_user_id from chat_message_requests o group by 1 having count(*) >= 5)
       and q.sent_at > coalesce((select max(r.created_at) from chat_message_reports r
                                  where r.reported_sender_id = q.from_user_id and r.about = 'declines'),
                                '-infinity')
  ), told as (
    insert into chat_message_reports (about, reported_sender_id, reported_chapter_id, reason, mail_due_at)
    select 'declines', c.from_user_id, (array_agg(c.from_chapter_id order by c.place))[1], 'other', now()
      from counted c
     where c.place <= 10
     group by c.from_user_id
    having count(*) filter (where c.state = 'declined'
             or shared_blockers_among(c.from_user_id, array[c.to_user_id]) <> '{}') >= 5
    on conflict (reported_sender_id) where status = 'open' and about = 'declines' do nothing
    returning 1
  )
  select count(*)::integer from told;
$$;

drop function public.claim_shared_report_mail(integer, uuid);
create function public.claim_shared_report_mail(p_limit integer, p_id uuid default null)
returns table (id uuid, attempts smallint, reason text, reporter_chapter_id uuid, about text)
language sql security definer set search_path = public, pg_temp as $$
  with due as (
    select r.id
      from chat_message_reports r
     where r.mail_due_at <= now()
       and r.mail_attempts < 6
       and r.chapter_id is null
       and r.status = 'open'
       and (p_id is null or (r.id = p_id and r.mail_attempts = 0))
     order by r.mail_due_at
     limit greatest(p_limit, 0)
     for update skip locked
  )
  update chat_message_reports r
     set mail_attempts = r.mail_attempts + 1,
         mail_due_at = now() + interval '30 minutes' * power(2, r.mail_attempts)
    from due
   where r.id = due.id
  returning r.id, r.mail_attempts, r.reason, r.reporter_chapter_id, r.about;
$$;

-- What Frapp's team reads, newest first, or the one named by `p_id`. Nobody
-- handles a report about themselves, or on a message they reported, so those
-- aren't here at all. A report on a conversation has `messages` and no `words`,
-- and one with `about` 'declines' has neither, nor who reported it.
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
             ch.type as channel_type,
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
            where own.message_id = r.message_id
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

-- The requests go first: one being accepted is waited for there, and the seat it
-- made is then found below.
create or replace function public.users_leave_shared_chat()
returns trigger language plpgsql security invoker set search_path = public, pg_temp as $$
begin
  delete from public.chat_message_requests where new.id in (from_user_id, to_user_id);
  delete from public.user_blocks where blocker_user_id = new.id;
  delete from public.chat_shared_stops where user_id = new.id;
  delete from public.chat_channel_seats where user_id = new.id;
  update public.chat_messages set from_chapter_id = null
   where sender_id = new.id and from_chapter_id is not null;
  return null;
end;
$$;

-- 8. Who may call what ----------------------------------------------------------------

-- `service_role` holds every new function by default, so it is taken off too and
-- given back only what the API calls.
revoke all on function
  public.shared_request_stands(chat_message_requests),
  public.shared_request_between(uuid, uuid, uuid),
  public.find_people_between_chapters(uuid, uuid, text, uuid, integer),
  public.person_between_chapters(uuid, uuid, uuid, uuid),
  public.shared_requests_sent(uuid, uuid, uuid),
  public.shared_requests_received(uuid, uuid, uuid),
  public.shared_dms(uuid, uuid),
  public.signal_shared_requests(uuid[]),
  public.lock_people_and_chapters(uuid[], uuid[]),
  public.lock_shared_request(uuid),
  public.shared_seat_pair(uuid, uuid, uuid, uuid),
  public.settle_shared_request(chat_message_requests),
  public.accept_request_from(uuid, uuid),
  public.shared_start_refusal(uuid, uuid, integer),
  public.send_shared_request(uuid, uuid, uuid, uuid, text, text, integer, integer, integer, integer, integer),
  public.open_shared_request(uuid, uuid, uuid),
  public.accept_shared_request(uuid, uuid, uuid),
  public.accept_request_by_writing(uuid, uuid),
  public.decline_shared_request(uuid, uuid, uuid, boolean),
  public.report_shared_request(uuid, uuid, uuid, text, text),
  public.report_declined_requests(),
  public.claim_shared_report_mail(integer, uuid)
  from public, anon, authenticated, service_role;
grant execute on function
  public.find_people_between_chapters(uuid, uuid, text, uuid, integer),
  public.person_between_chapters(uuid, uuid, uuid, uuid),
  public.shared_requests_sent(uuid, uuid, uuid),
  public.shared_requests_received(uuid, uuid, uuid),
  public.shared_dms(uuid, uuid),
  public.send_shared_request(uuid, uuid, uuid, uuid, text, text, integer, integer, integer, integer, integer),
  public.open_shared_request(uuid, uuid, uuid),
  public.accept_shared_request(uuid, uuid, uuid),
  public.accept_request_by_writing(uuid, uuid),
  public.decline_shared_request(uuid, uuid, uuid, boolean),
  public.report_shared_request(uuid, uuid, uuid, text, text),
  public.report_declined_requests(),
  public.claim_shared_report_mail(integer, uuid)
  to service_role;
