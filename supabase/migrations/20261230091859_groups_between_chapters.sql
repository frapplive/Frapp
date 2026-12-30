-- Groups between chapters (spec/behavior/chat/between-chapters.md § Groups).
--
--   1. The conversation.
--   2. A seat that is read, a seat that is shown, and one that ends.
--   3. Who can be in one.
--   4. Starting one, and its first words.
--   5. The list, the people, naming and leaving.
--   6. Who may call what.
--
-- Someone who blocked whoever started a group has a seat in it that they never
-- read, and nobody is told. So there are two questions, and a new read asks the
-- right one. What a person reads, hears, counts or is sent goes through
-- `chat_seat_reads`. What anyone is told about who is in it, or whether anyone is
-- left, goes through `chat_seat_is_live`, which doesn't know the difference.
--
-- Promotion: before the API that calls the new functions. The API running until
-- then never makes a SHARED_GROUP, and ignores the new `can_group`. Writes no
-- data. Check:
--   select to_regproc('public.start_shared_group') is not null;  -- true
--
-- Rollback: a forward migration, once no deployed API calls the new functions.
-- It deletes the SHARED_GROUP channels (their messages go with them), restores
-- each function replaced here from the migration before it that defines it, drops
-- the new functions, the trigger and the index, and puts back the three checks.

set local lock_timeout = '5s';

-- 1. The conversation -----------------------------------------------------------

alter table public.chat_channels
  drop constraint chat_channels_type_check,
  add constraint chat_channels_type_check
    check (type in (
      'PUBLIC', 'PRIVATE', 'ROLE_GATED', 'DM', 'GROUP_DM',
      'COUNCIL_JOB', 'COUNCIL_ANNOUNCEMENTS', 'SHARED_DM', 'SHARED_GROUP'
    )),
  drop constraint chat_channels_owner_check,
  add constraint chat_channels_owner_check
    check ((type in ('SHARED_DM', 'SHARED_GROUP')) = (chapter_id is null)),
  drop constraint chat_channels_shared_fixed,
  add constraint chat_channels_shared_fixed
    check (
      type not in ('SHARED_DM', 'SHARED_GROUP')
      or (
        member_ids is null and category_id is null and archived_at is null
        and not is_default and not is_audit_log and not is_read_only
        and background is null and background_message_id is null
      )
    );

create index idx_chat_channels_shared_groups_started
  on public.chat_channels (created_by, created_at) where type = 'SHARED_GROUP';

create or replace function public.chat_channel_between_chapters(p_channel public.chat_channels)
returns boolean language sql immutable set search_path = public, pg_temp as $$
  select coalesce(
    (p_channel).type in ('COUNCIL_JOB', 'COUNCIL_ANNOUNCEMENTS', 'SHARED_DM', 'SHARED_GROUP'), false);
$$;

-- 2. A seat that is read, a seat that is shown, and one that ends ----------------------

comment on column public.chat_channel_seats.opened_at is
  'When it was put in front of them. In a SHARED_DM, when they first opened it from the finder. In a SHARED_GROUP, when it was started for whoever started it and at its first message for the others; null after that is someone who had blocked the starter, who never reads it. Nothing may send this column, or an answer worked out from it, to anyone else.';

-- Whether whoever holds this seat reads the conversation. In a group a seat
-- starts closed, so one that something forgot to open hides a group and never
-- shows one.
create function public.chat_seat_reads(p_seat public.chat_channel_seats)
returns boolean language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  return (p_seat.opened_at is not null
          or not exists (select 1 from chat_channels c
                          where c.id = p_seat.channel_id and c.type = 'SHARED_GROUP'))
     and chat_seat_is_live(p_seat.user_id, p_seat.chapter_id);
end;
$$;

-- Leaving the chapter ends a place in a group. The others go on talking, maybe
-- about whoever left, and coming back would bring all of it. A direct one is only
-- read meanwhile, so that place waits. A chapter being deleted has already taken
-- its name off its seats (`chapters_leave_shared_seats`), so those stay.
create function public.members_leave_shared_groups()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  delete from chat_channel_seats s
   using chat_channels c
   where c.id = s.channel_id and c.type = 'SHARED_GROUP'
     and s.user_id = old.user_id and s.chapter_id = old.chapter_id;
  return null;
end;
$$;

create trigger members_leave_shared_groups
  after delete on public.members
  for each row execute function public.members_leave_shared_groups();

-- The others keep the words under the chapter's old name, which its messages lose
-- with it. A seat keeps the name, so whoever wrote in a group and left it gets one
-- back with no chapter. Nobody holds such a seat: it reads nothing and counts
-- nowhere. The writers are held first, so an account being deleted either waits,
-- and then takes the seat away, or is already gone from its messages.
create or replace function public.chapters_leave_shared_seats()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform lock_people_and_chapters(array(
    select distinct m.sender_id from chat_messages m where m.from_chapter_id = old.id), null);
  update chat_channel_seats set chapter_id = null, chapter_name = old.name
   where chapter_id = old.id;
  insert into chat_channel_seats (channel_id, user_id, chapter_name)
  select distinct m.channel_id, m.sender_id, old.name
    from chat_messages m
    join chat_channels c on c.id = m.channel_id and c.type = 'SHARED_GROUP'
   where m.from_chapter_id = old.id and m.sender_id is not null and not m.is_deleted
  on conflict do nothing;
  return old;
end;
$$;

create or replace function public.chat_channel_readable_from(p_channel_id uuid, p_user_id uuid)
returns timestamptz language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_channel chat_channels;
begin
  select * into v_channel from chat_channels where id = p_channel_id;

  if v_channel.type in ('SHARED_DM', 'SHARED_GROUP') then
    return (
      select '-infinity'::timestamptz from chat_channel_seats s
       where s.channel_id = p_channel_id and s.user_id = p_user_id
         and chat_seat_reads(s));
  end if;

  if chat_channel_between_chapters(v_channel) then
    return (
      select coalesce(s.since, '-infinity')
        from council_channel_seats(array[v_channel.chapter_id], v_channel.council_job, p_user_id) as s
       where s.user_id = p_user_id
         and s.job is not distinct from v_channel.council_job);
  end if;

  if chat_channel_open_to_member(p_channel_id, p_user_id) then
    return '-infinity';
  end if;
  return null;
end;
$$;

-- Who reads one. For who is told to be in it, `chat_channel_shown_people`.
create or replace function public.chat_channel_people(p_channel_id uuid, p_user_id uuid default null)
returns table (user_id uuid, chapter_id uuid, since timestamptz)
language sql stable security definer set search_path = public, pg_temp as $$
  select m.user_id, c.chapter_id, null::timestamptz
    from chat_channels c join members m on m.chapter_id = c.chapter_id
   where c.id = p_channel_id and not chat_channel_between_chapters(c)
     and (p_user_id is null or m.user_id = p_user_id)
     and chat_channel_open_to_member(c.id, m.user_id)
  union all
  select s.user_id, s.chapter_id, s.since
    from chat_channels c
   cross join lateral council_channel_seats(array[c.chapter_id], c.council_job, p_user_id) as s
   where c.id = p_channel_id
     and c.type in ('COUNCIL_JOB', 'COUNCIL_ANNOUNCEMENTS')
     and s.job is not distinct from c.council_job
  union all
  select s.user_id, s.chapter_id, null
    from chat_channel_seats s
   where s.channel_id = p_channel_id
     and (p_user_id is null or s.user_id = p_user_id)
     and chat_seat_reads(s);
$$;

-- Who everyone in a conversation between chapters is told is in it. In a group
-- that includes a seat its holder doesn't read, because leaving it out would tell
-- the others of a block. Never use it to send or show anything to these people.
create function public.chat_channel_shown_people(p_channel_id uuid)
returns table (user_id uuid, chapter_id uuid, since timestamptz)
language sql stable security definer set search_path = public, pg_temp as $$
  select p.user_id, p.chapter_id, p.since from chat_channel_people(p_channel_id) p
  union
  select s.user_id, s.chapter_id, null
    from chat_channel_seats s
   where s.channel_id = p_channel_id and chat_seat_is_live(s.user_id, s.chapter_id);
$$;

-- How many more texts someone may send before anyone there writes back. Null once
-- someone has, when a request was accepted to be here, and when nobody is there
-- to. In a group that is somebody of another chapter, looked for among the
-- messages, because a writer who left has no seat. A message with no chapter is
-- from a deleted account or chapter, maybe the viewer's own, so it isn't one.
create or replace function public.shared_texts_left(p_channel_id uuid, p_user_id uuid)
returns integer language sql stable security definer set search_path = public, pg_temp as $$
  select case when case c.type
           when 'SHARED_GROUP' then exists (
             select 1
               from chat_channel_seats mine
               join chat_channel_seats o
                 on o.channel_id = mine.channel_id and o.chapter_id <> mine.chapter_id
              where mine.channel_id = c.id and mine.user_id = p_user_id
                and chat_seat_is_live(o.user_id, o.chapter_id)
                and not exists (select 1 from chat_messages m
                                 where m.channel_id = c.id
                                   and m.from_chapter_id <> mine.chapter_id))
           else exists (
             select 1 from chat_channel_seats o
              where o.channel_id = c.id and o.user_id <> p_user_id
                and o.wrote_at is null and chat_seat_is_live(o.user_id, o.chapter_id))
             and not exists (select 1 from chat_message_requests q where q.channel_id = c.id)
         end
         then greatest(0, shared_first_texts() - (
           select count(*) from chat_messages m
            where m.channel_id = c.id and m.sender_id = p_user_id))::integer end
    from chat_channels c
   where c.id = p_channel_id;
$$;

-- Whether someone has any reason to know a direct conversation is there: they
-- opened it, or something in it is from someone they haven't blocked. A group
-- is in `shared_groups` once, not here once for each person in it.
create or replace function public.shared_dm_shown(p_channel_id uuid, p_user_id uuid)
returns boolean language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_blocked uuid[] := shared_blocked_user_ids(p_user_id);
begin
  return exists (
    select 1 from chat_channel_seats s
      join chat_channels c on c.id = s.channel_id and c.type = 'SHARED_DM'
     where s.channel_id = p_channel_id and s.user_id = p_user_id
       and (s.opened_at is not null
            or exists (select 1 from chat_messages m
                        where m.channel_id = p_channel_id
                          and (m.sender_id = any (v_blocked)) is not true)));
end;
$$;

-- `closed` counts a seat its holder doesn't read as somebody there. Closing it
-- over them would tell the last one left of the block; this way it reads as
-- writing to someone who doesn't answer.
create or replace function public.chat_shared_seats(p_user_id uuid, p_chapter_id uuid, p_channel_ids uuid[] default null)
returns table (channel jsonb, since timestamptz, council boolean, stopped boolean, closed boolean, texts_left integer)
language sql stable security definer set search_path = public, pg_temp as $$
  with stop as (select shared_chat_stopped(p_user_id) as stopped)
  select to_jsonb(c), s.since, s.chapter_id = c.chapter_id, stop.stopped, false, null::integer
    from stop
   cross join council_channel_seats(
           case
             when p_channel_ids is null then array(
               select p_chapter_id
               union
               select cc.council_id from council_chapters cc
                where cc.chapter_id = p_chapter_id and cc.status = 'accepted')
             else array(
               select distinct x.chapter_id from chat_channels x
                where x.id = any (p_channel_ids)
                  and x.type in ('COUNCIL_JOB', 'COUNCIL_ANNOUNCEMENTS'))
           end, null, p_user_id) as s
    join chat_channels c
      on c.chapter_id = s.council_id
     and chat_channel_between_chapters(c)
     and c.council_job is not distinct from s.job
   where s.user_id = p_user_id
     and s.chapter_id = p_chapter_id
     and (p_channel_ids is null or c.id = any (p_channel_ids))
  union all
  select to_jsonb(c), null, false, stop.stopped,
         not exists (select 1 from chat_channel_seats o
                      where o.channel_id = c.id and o.user_id <> p_user_id
                        and chat_seat_is_live(o.user_id, o.chapter_id)),
         shared_texts_left(c.id, p_user_id)
    from stop
   cross join chat_channel_seats s
    join chat_channels c on c.id = s.channel_id
   where s.user_id = p_user_id
     and s.chapter_id = p_chapter_id
     and (p_channel_ids is null or c.id = any (p_channel_ids))
     and chat_seat_reads(s);
$$;

-- 3. Who can be in one ------------------------------------------------------------------

drop function public.find_people_between_chapters(uuid, uuid, text, uuid, integer);
drop function public.person_between_chapters(uuid, uuid, uuid, uuid);
drop function public.chat_reach_people(uuid, uuid, uuid, uuid);

-- The one rule for who can write to whom outside their chapter: `open` goes
-- straight in, `request` has to ask, and `sent` has asked. Someone it leaves out
-- can't be reached, and nothing says why. Someone who blocked the viewer isn't
-- left out, because the viewer would learn of the block; nor is someone who
-- declined them, who stays `sent`. Someone who is also in the viewer's chapter
-- isn't either: they would reach the viewer and not the other way round.
--
-- A chapter's officer finds officers, and members who can be found. A council's
-- finds officers. A member with no job who can be found finds others who can be,
-- and whoever asked them, from the chapter they asked from: the person who got
-- the request can write first while they can still find the sender, which accepts
-- it, even after declining it.
--
-- `can_group` is whether the viewer can put them in a group: straight in, or the
-- two have written to each other. A group they share isn't a way in, or one
-- person's group would open everyone in it to everyone else.
create function public.chat_reach_people(
  p_viewer uuid, p_viewer_chapter uuid, p_chapter uuid default null, p_user uuid default null
) returns table (user_id uuid, chapter_id uuid, reach text, jobs text[], role_ids uuid[], can_group boolean)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare
  v_standing text := chat_finder_standing(p_viewer_chapter, p_viewer);
  v_council boolean;
  v_jobs text[];
  v_exec boolean;
  v_linked uuid[];
  v_chapters uuid[];
  v_councils uuid[];
  v_blocked uuid[] := shared_blocked_user_ids(p_viewer);
begin
  if v_standing not in ('open', 'people') then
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
  with officers as (
    select o.user_id, o.chapter_id, false as council,
           array_agg(distinct o.job) as jobs, array_agg(distinct o.role_id) as role_ids
      from chapter_officers(v_chapters, council_jobs(), p_user) o
     group by 1, 2
    union all
    select m.user_id, m.council_id, true, null, m.role_ids
      from council_managers(v_councils, p_user) m
     where not m.left_out
  ), found as (
    -- One row for someone found both ways, with their jobs.
    select user_id, chapter_id, coalesce(o.council, false) as council, o.jobs, o.role_ids,
           f.chapter_id is not null as chose
      from officers o
      full join chapter_findable(case when not v_council then v_chapters end, p_user) f
     using (user_id, chapter_id)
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
  ), judged as materialized (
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
     where f.user_id <> p_viewer
       and f.user_id <> all (v_blocked)
       and (v_standing = 'open' or f.chose
            or exists (select 1 from chat_message_requests q
                        where q.from_user_id = f.user_id and q.from_chapter_id = f.chapter_id
                          and q.to_user_id = p_viewer))
  )
  select j.user_id, j.chapter_id, j.reach, j.jobs, j.role_ids,
         a.groups and (j.reach = 'open' or exists (
           select 1 from chat_channels c
            where c.type = 'SHARED_DM'
              and c.seat_pair = shared_seat_pair(p_viewer, p_viewer_chapter, j.user_id, j.chapter_id)
              and 2 = (select count(*) from chat_channel_seats s
                        where s.channel_id = c.id and s.wrote_at is not null)))
    from judged j
    join chat_reachable(array(select x.user_id from judged x)) r on r.user_id = j.user_id
   cross join lateral (
     select coalesce(bool_or(case j.reach when 'open' then t.opens_shared_direct
                                          when 'request' then 'requests' = any (t.opens)
                                          else true end), true) as reads,
            coalesce(bool_or('groups' = any (t.opens)), true) as groups
       from push_tokens t where t.user_id = j.user_id
   ) a
   -- Someone whose phones all lack the screen would be sent what they never see.
   -- Someone with no phone here reads on the web, which has it.
   where a.reads;
end;
$$;

comment on table public.chat_findable_members is
  'A row is on: they can be found by people at other chapters. Kept off `members`, so no read of the chapter''s people carries it. Others in the chapter can still tell, because `shared_group_own_people` says who they can put in a group.';

-- The same for the people of the viewer's own chapter or council, because a group
-- shows its members to strangers. Nobody for a viewer who can't start one. A
-- council's officers are its managers and never a role that is named like a job.
create function public.shared_group_own_people(p_viewer uuid, p_chapter_id uuid)
returns table (user_id uuid)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare
  v_people uuid[];
begin
  if chat_finder_standing(p_chapter_id, p_viewer) not in ('open', 'people') then
    return;
  end if;
  v_people := array(
    select o.user_id
      from chapter_officers(array(select c.id from chapters c
                                   where c.id = p_chapter_id and c.kind = 'chapter'), council_jobs()) o
    union
    select f.user_id from chapter_findable(array[p_chapter_id]) f
    union
    select m.user_id from council_managers(array[p_chapter_id]) m where not m.left_out
    except
    select unnest(shared_blocked_user_ids(p_viewer) || p_viewer));
  return query
  select r.user_id from chat_reachable(v_people) r
   where coalesce((select bool_or('groups' = any (t.opens))
                     from push_tokens t where t.user_id = r.user_id), true);
end;
$$;

-- Whether this person, for this chapter, can start a group of exactly these
-- others. Two of them must not be strangers whose chapters share no school, so
-- one school has to have checked every chapter in it.
create function public.shared_group_can_hold(
  p_user_id uuid, p_chapter_id uuid, p_people uuid[], p_chapters uuid[]
) returns boolean language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_outside uuid[] := array(select distinct c from unnest(p_chapters) c where c <> p_chapter_id);
begin
  if v_outside = '{}' or not exists (
    select 1 from chapters_checked_at(chapter_checked_schools(p_chapter_id)) k
     where k.chapter_id = any (v_outside)
     group by k.school_id having count(distinct k.chapter_id) = cardinality(v_outside)) then
    return false;
  end if;
  return not exists (
    select w.user_id, w.chapter_id from unnest(p_people, p_chapters) w (user_id, chapter_id)
    except
    (select r.user_id, r.chapter_id
       from chat_reach_people(p_user_id, p_chapter_id,
                              case when cardinality(v_outside) = 1 then v_outside[1] end) r
      where r.can_group
     union all
     select o.user_id, p_chapter_id from shared_group_own_people(p_user_id, p_chapter_id) o));
end;
$$;

-- One chapter's people, or the ones a name or a job matches. With neither a
-- chapter nor a word of two letters it answers nothing, and it never pages. A
-- chapter's people come in the order of its roles, the President first and those
-- with none last, and all of them fit; a search comes by name.
--
-- Someone with no job gets no chapter's people and matches names only: "social"
-- would otherwise list officers to them, by a job. Two letters are a whole name
-- to them, so Bo is found and "bo" doesn't start Boris. That slows down listing a
-- school two letters at a time, and doesn't end it.
create function public.find_people_between_chapters(
  p_viewer uuid, p_viewer_chapter uuid, p_query text default null,
  p_chapter uuid default null, p_limit integer default 20
) returns table (user_id uuid, name text, avatar_url text, title text, jobs text[],
                 chapter_id uuid, chapter_name text, chapter_kind text, branding jsonb,
                 reach text, can_group boolean)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare
  v_words text[] := search_name_patterns(p_query);
  v_whole text[];
  v_officer boolean;
begin
  if (p_query is null and p_chapter is null)
     or (p_query is not null and not exists (
       select 1 from unnest(v_words) w where char_length(w) >= char_length('% ab%'))) then
    return;
  end if;
  v_officer := chat_finder_standing(p_viewer_chapter, p_viewer) = 'open';
  if p_chapter is not null and not v_officer then
    return;
  end if;
  if not v_officer and not exists (
       select 1 from unnest(v_words) w where char_length(w) > char_length('% ab%')) then
    v_whole := array(select rtrim(w, '%') || ' %' from unnest(v_words) w
                      where char_length(w) = char_length('% ab%'));
  end if;
  return query
  select u.id, u.display_name, u.avatar_url, t.title, r.jobs, c.id, c.name, c.kind, c.branding, r.reach, r.can_group
    from chat_reach_people(p_viewer, p_viewer_chapter, p_chapter) r
    join users u on u.id = r.user_id
    join chapters c on c.id = r.chapter_id
   cross join lateral (
     select string_agg(o.name, ', ' order by o.display_order, o.name) as title,
            min(o.display_order) as place
       from roles o where o.id = any (r.role_ids)
   ) t
   where (p_query is null
          or ' ' || search_name_text(case when v_officer
                 then concat_ws(' ', u.display_name, t.title, array_to_string(r.jobs, ' '))
                 else u.display_name end) like all (v_words))
     and (v_whole is null
          or ' ' || search_name_text(u.display_name) || ' ' like any (v_whole))
   order by case when p_chapter is not null then t.place end, u.display_name, u.id, c.id
   limit least(greatest(p_limit, 0), 500);
end;
$$;

create function public.person_between_chapters(
  p_viewer uuid, p_viewer_chapter uuid, p_person uuid, p_chapter uuid
) returns table (user_id uuid, name text, avatar_url text, class_year integer, bio text, title text,
                 chapter_id uuid, chapter_name text, chapter_kind text, branding jsonb,
                 channel_id uuid, blocked boolean, reach text, can_group boolean)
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
    select coalesce(max(r.reach), 'none') as reach, coalesce(bool_or(r.can_group), false) as can_group
      from chat_reach_people(p_viewer, p_viewer_chapter, p_chapter, p_person) r
     where p_person is not null and p_chapter is not null
  )
  select u.id, u.display_name, u.avatar_url, u.graduation_year, u.bio,
         shared_title(u.id, c.id, array(
           select j.role_id from officer_job_roles(array[c.id], council_jobs()) j)),
         c.id, c.name, c.kind, c.branding,
         (select had.channel_id from had),
         u.id = any (shared_blocked_user_ids(p_viewer)),
         reached.reach, reached.can_group
    from reached
    join users u on u.id = p_person
    join chapters c on c.id = p_chapter
   where exists (select 1 from had)
      or exists (select 1 from asked)
      or reached.reach <> 'none';
$$;

-- 4. Starting one -------------------------------------------------------------------------

-- All of them or none. The refusals about the person starting come first and say
-- so; anything about the others is one `not_found`, so it says nothing of any of
-- them. Someone who blocked the starter is no refusal.
--
-- Asked again for people it already made a group of, it answers that one until
-- another chapter has written in it. A second would bring three more texts to
-- people who never answered, and a start whose answer was lost would leave one
-- behind. Leaving it doesn't go on bringing them back: it is `wait` once what the
-- caller sent in ones they left comes to three. Somebody
-- whose chapter was deleted is no longer one of its people. The people, chapters
-- and memberships are held, so an account or a chapter being deleted, or someone
-- leaving, is over before the seats are made.
create function public.start_shared_group(
  p_user_id uuid, p_chapter_id uuid, p_people uuid[], p_chapters uuid[], p_name text,
  p_most integer, p_daily_limit integer, p_min_hours integer
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_count integer := cardinality(p_people);
  v_refused text;
  v_id uuid;
  v_sent bigint;
begin
  if (v_count between 2 and p_most and cardinality(p_chapters) = v_count) is not true
     or v_count <> (select count(distinct w) from unnest(p_people) w)
     or not chat_seat_is_live(p_user_id, p_chapter_id) then
    return jsonb_build_object('refused', 'not_found');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('start_shared:' || p_user_id, 0));
  perform lock_people_and_chapters(p_people || p_user_id, p_chapters || p_chapter_id);
  perform 1 from members m
    where (m.user_id, m.chapter_id) in (
      select w.u, w.c from unnest(p_people || p_user_id, p_chapters || p_chapter_id) w (u, c))
    order by m.user_id for key share;

  v_refused := shared_start_refusal(p_user_id, p_chapter_id, p_min_hours);
  if v_refused is not null then
    return jsonb_build_object('refused', v_refused);
  end if;
  select (array_agg(g.id order by g.created_at desc) filter (where g.here))[1],
         sum(g.sent) filter (where not g.here)
    into v_id, v_sent
    from (
      select c.id, c.created_at,
             exists (select 1 from chat_channel_seats s
                      where s.channel_id = c.id and s.user_id = p_user_id
                        and s.chapter_id = p_chapter_id) as here,
             (select count(*) from chat_messages m
               where m.channel_id = c.id and m.sender_id = p_user_id) as sent
        from chat_channels c
       where c.type = 'SHARED_GROUP' and c.created_by = p_user_id
         and not exists (select 1 from chat_messages m
                          where m.channel_id = c.id and m.from_chapter_id <> p_chapter_id)
         and (select array_agg((s.user_id, s.chapter_id)::text order by s.user_id)
                from chat_channel_seats s
               where s.channel_id = c.id and s.user_id <> p_user_id and s.chapter_id is not null)
           = (select array_agg((w.u, w.c)::text order by w.u)
                from unnest(p_people, p_chapters) w (u, c))
    ) g;
  if v_id is null and v_sent >= shared_first_texts() then
    return jsonb_build_object('refused', 'wait');
  end if;
  if v_id is null and (select count(*) from chat_channels c
       where c.type = 'SHARED_GROUP' and c.created_by = p_user_id
         and c.created_at > now() - interval '24 hours') >= p_daily_limit then
    return jsonb_build_object('refused', 'daily_limit');
  end if;
  if not shared_group_can_hold(p_user_id, p_chapter_id, p_people, p_chapters) then
    return jsonb_build_object('refused', 'not_found');
  end if;
  if v_id is not null then
    return jsonb_build_object('channel_id', v_id, 'created', false);
  end if;

  insert into chat_channels (name, type, created_by)
  values (p_name, 'SHARED_GROUP', p_user_id) returning id into v_id;
  insert into chat_channel_seats (channel_id, user_id, chapter_id, opened_at)
  select v_id, w.u, w.c, case when w.u = p_user_id then now() end
    from unnest(p_people || p_user_id, p_chapters || p_chapter_id) w (u, c);
  return jsonb_build_object('channel_id', v_id, 'created', true);
end;
$$;

-- Until the other person writes, or in a group somebody of another chapter: text,
-- and only so many. The first words ask reach again, or an empty conversation
-- opened while someone was an officer would let them start it later as an alum. A
-- request that was accepted is both people's yes, so none of that holds in its
-- conversation. A retry of a message that landed goes on to the unique index,
-- which the API answers with the first one. It is looked for after the lock, so
-- one still being written counts too.
--
-- A group's first message opens it for the others, all but those who have blocked
-- whoever started it. That is asked here and never again, so a block made after
-- the group was started and before anything was said counts, and lifting one
-- brings nothing. The people are held before the seat, in the order a deleted
-- account takes them, or the two would wait for each other.
create or replace function public.chat_messages_first_texts()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_type text := (select c.type from chat_channels c where c.id = new.channel_id);
  v_first boolean;
  v_people uuid[];
  v_chapters uuid[];
  v_mine chat_channel_seats;
  v_other chat_channel_seats;
  v_left integer;
begin
  if (v_type in ('SHARED_DM', 'SHARED_GROUP')) is not true then
    return new;
  end if;
  v_first := v_type = 'SHARED_GROUP'
    and not exists (select 1 from chat_messages m where m.channel_id = new.channel_id);
  if v_first then
    perform lock_people_and_chapters(array_agg(s.user_id), array_agg(s.chapter_id))
       from chat_channel_seats s where s.channel_id = new.channel_id;
  end if;

  select * into v_mine from chat_channel_seats
   where channel_id = new.channel_id and user_id = new.sender_id
     and chapter_id = new.from_chapter_id
     for update;
  if v_mine.user_id is null or (v_type = 'SHARED_GROUP' and v_mine.opened_at is null) then
    raise exception 'shared chat: no seat' using errcode = 'FR404';
  end if;
  if new.client_message_id is not null and exists (
       select 1 from chat_messages m
        where m.channel_id = new.channel_id and m.sender_id = new.sender_id
          and m.client_message_id = new.client_message_id) then
    return new;
  end if;

  if v_first and not exists (select 1 from chat_messages m where m.channel_id = new.channel_id) then
    select array_agg(s.user_id), array_agg(s.chapter_id) into v_people, v_chapters
      from chat_channel_seats s
     where s.channel_id = new.channel_id and s.user_id <> new.sender_id
       and s.chapter_id is not null;
    if shared_group_can_hold(new.sender_id, new.from_chapter_id, v_people, v_chapters) is not true then
      raise exception 'shared chat: out of reach' using errcode = 'FR404';
    end if;
    update chat_channel_seats set opened_at = now()
     where channel_id = new.channel_id and user_id = any (v_people)
       and user_id <> all (shared_blockers_among(new.sender_id, v_people));
  elsif v_type = 'SHARED_DM' and v_mine.wrote_at is null then
    select * into v_other from chat_channel_seats
     where channel_id = new.channel_id and user_id <> new.sender_id;
    if v_other.wrote_at is null
       and not exists (select 1 from chat_message_requests q where q.channel_id = new.channel_id)
       and chat_reach(v_mine.user_id, v_mine.chapter_id, v_other.user_id, v_other.chapter_id) <> 'open' then
      raise exception 'shared chat: out of reach' using errcode = 'FR404';
    end if;
  end if;

  v_left := shared_texts_left(new.channel_id, new.sender_id);
  if v_left is not null and (new.kind <> 'text' or new.metadata ?| '{gif,attachment_count}') then
    raise exception 'shared chat: text only before a reply' using errcode = 'FR001';
  end if;
  if v_left = 0 then
    raise exception 'shared chat: three texts before a reply' using errcode = 'FR002';
  end if;

  if v_mine.wrote_at is null then
    update chat_channel_seats set wrote_at = now()
     where channel_id = v_mine.channel_id and user_id = v_mine.user_id;
  end if;
  return new;
end;
$$;

-- 5. The list, the people, naming and leaving --------------------------------------------

-- The groups a person reads for this chapter, one row each. `people` is everyone
-- else who is told to be in it, by name, so a seat that is never read is among
-- them; nothing here may answer differently for one. `latest` is read once every
-- one of them has read it, never who has, and someone who doesn't tell or who
-- blocked the caller hasn't.
create function public.shared_groups(p_chapter_id uuid, p_user_id uuid)
returns table (
  channel_id uuid, started_at timestamptz, name text, people jsonb, chapters jsonb,
  closed boolean, texts_left integer,
  unread_count bigint, mention_count bigint, last_read_at timestamptz, first_unread_at timestamptz,
  latest jsonb
) language sql stable security definer set search_path = public, pg_temp as $$
  with mine as materialized (
    select c.id, c.created_at, c.name
      from chat_channel_seats s
      join chat_channels c on c.id = s.channel_id and c.type = 'SHARED_GROUP'
     where s.user_id = p_user_id and s.chapter_id = p_chapter_id and chat_seat_reads(s)
  ), others as materialized (
    select o.channel_id, o.user_id, o.chapter_id
      from mine join chat_channel_seats o on o.channel_id = mine.id and o.user_id <> p_user_id
  ), live as materialized (
    -- Each person once, however many of the groups they are in.
    select p.user_id, p.chapter_id, u.display_name, u.avatar_url,
           coalesce(t.read_receipts, true) and p.user_id <> all (b.blockers) as tells
      from (select distinct o.user_id, o.chapter_id from others o) p
      join users u on u.id = p.user_id
      left join user_settings t on t.user_id = p.user_id
     cross join (select shared_blockers_among(p_user_id, array(select o.user_id from others o)) as blockers) b
     where chat_seat_is_live(p.user_id, p.chapter_id)
  ), viewer as materialized (
    select shared_blocked_user_ids(p_user_id) as blocked,
           coalesce((select s.read_receipts from user_settings s where s.user_id = p_user_id), true) as receipts
  )
  select mine.id, mine.created_at, mine.name, coalesce(p.people, '[]'),
         (select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'kind', c.kind,
                                              'branding', c.branding) order by c.name, c.id)
            from chapters c
           where c.id = p_chapter_id
              or c.id in (select l.chapter_id from others o join live l using (user_id, chapter_id)
                           where o.channel_id = mine.id)),
         p.people is null, shared_texts_left(mine.id, p_user_id),
         unread.unread_count, unread.mention_count, unread.last_read_at, unread.first_unread_at,
         said.latest
    from mine
   cross join viewer v
   cross join lateral (
     select jsonb_agg(jsonb_build_object('user_id', l.user_id, 'name', l.display_name,
              'avatar_url', l.avatar_url, 'chapter_id', l.chapter_id)
              order by l.display_name, l.user_id) as people
       from others o join live l using (user_id, chapter_id) where o.channel_id = mine.id
   ) p
   cross join lateral shared_channel_unread(mine.id, p_user_id, null) as unread
    left join lateral (
      select m.created_at,
             jsonb_build_object(
               'message_id', m.id, 'sender_id', m.sender_id, 'sender_name', s.display_name,
               'from_chapter_id', m.from_chapter_id, 'content', left(m.content, 500), 'kind', m.kind,
               'created_at', m.created_at,
               'attachment_count', coalesce(m.metadata -> 'attachment_count', '0'),
               'has_gif', coalesce(jsonb_typeof(m.metadata -> 'gif') = 'object', false),
               'read_status', case when m.sender_id = p_user_id then
                 case when v.receipts and p.people is not null and not exists (
                        select 1 from others o join live l using (user_id, chapter_id)
                          left join channel_read_receipts x
                            on x.channel_id = o.channel_id and x.user_id = o.user_id
                         where o.channel_id = m.channel_id
                           and (l.tells and x.last_read_at >= m.created_at) is not true)
                      then 'read' else 'sent' end end
             ) as latest
        from chat_messages m
        left join users s on s.id = m.sender_id
       where m.channel_id = mine.id and m.thread_root_id is null and not m.is_deleted
         and (m.sender_id = any (v.blocked)) is not true
       order by m.created_at desc, m.id desc limit 1
    ) as said on true
   order by coalesce(said.created_at, mine.created_at) desc, mine.id
   limit 500;
$$;

-- Who is in one, and whose words the viewer can still see though they left
-- (`here` false). Null for a viewer who doesn't read it. Past senders come from
-- the last 1,000 messages, or the answer would grow with the channel. The class
-- year and bio are only for someone the viewer has a conversation with: a
-- council's channel or a group holds people the viewer couldn't write to.
create or replace function public.shared_conversation_people(
  p_channel_id uuid,
  p_viewer_id uuid
)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with channel as (
    select c.*
      from chat_channels c
     where c.id = p_channel_id
       and chat_channel_between_chapters(c)
  ), seated as materialized (
    select p.*
      from channel c
     cross join lateral chat_channel_shown_people(c.id) as p
  ), viewer as (
    select coalesce(s.since, '-infinity') as start
      from chat_channel_people(p_channel_id, p_viewer_id) s
     where s.user_id = p_viewer_id
  ), jobs as materialized (
    select array(
      select j.role_id
        from officer_job_roles(
               array(select distinct s.chapter_id from seated s
                      join chapters t on t.id = s.chapter_id and t.kind = 'chapter'),
               case when c.council_job is null then council_jobs() else array[c.council_job] end
             ) as j) as roles
      from channel c
  ), everyone as (
    select s.user_id, s.chapter_id, null as chapter_name, true as here
      from seated s
    union all
    -- The other one, gone: their place keeps the chapter's name.
    select s.user_id, s.chapter_id, s.chapter_name, false
      from chat_channel_seats s
     where s.channel_id = p_channel_id
       and not exists (select 1 from seated l where l.user_id = s.user_id)
    union all
    select distinct m.sender_id, m.from_chapter_id, null, false
      from (
        select l.sender_id, l.from_chapter_id
          from viewer v
          join chat_messages l on l.channel_id = p_channel_id
          left join chat_messages root on root.id = l.thread_root_id
         where l.sender_id is not null
           and not l.is_deleted
           and coalesce(root.created_at, l.created_at) >= v.start
         order by l.created_at desc
         limit 1000
      ) as m
     where not exists (
       select 1
         from seated s
        where s.user_id = m.sender_id
          and s.chapter_id = m.from_chapter_id
     )
       and not exists (
         select 1 from chat_channel_seats s
          where s.channel_id = p_channel_id and s.user_id = m.sender_id
       )
  )
  select jsonb_build_object(
    'people', (
      select coalesce(jsonb_agg(
               jsonb_build_object(
                 'user_id', u.id,
                 'name', u.display_name,
                 'avatar_url', u.avatar_url,
                 'chapter_id', e.chapter_id,
                 'here', e.here,
                 'class_year', case when e.here and c.type = 'SHARED_DM' then u.graduation_year end,
                 'bio', case when e.here and c.type = 'SHARED_DM' then u.bio end,
                 'chapter_name', coalesce(e.chapter_name, t.name),
                 'council', coalesce(t.kind = 'council', false),
                 'title', case when e.here then
                   shared_title(e.user_id, e.chapter_id, (select roles from jobs)) end
               )
               order by u.display_name, u.id
             ), '[]')
        from everyone e
        join users u on u.id = e.user_id
        left join chapters t on t.id = e.chapter_id
    ),
    'chapters', (
      select coalesce(jsonb_agg(
               jsonb_build_object(
                 'id', t.id,
                 'name', t.name,
                 'kind', t.kind,
                 'branding', t.branding
               )
               order by t.name, t.id
             ), '[]')
        from chapters t
       where t.id in (select e.chapter_id from everyone e)
    )
  )
    from channel c
   where exists (select 1 from viewer);
$$;

-- Whoever reads a group can name it while someone else is in it. Not before another
-- chapter has written, because the name is on every push and would be words to
-- strangers past the three texts, and never someone Frapp stopped. False is the
-- 404.
create function public.name_shared_group(
  p_channel_id uuid, p_chapter_id uuid, p_user_id uuid, p_name text
) returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update chat_channels c set name = p_name
   where c.id = p_channel_id and c.type = 'SHARED_GROUP'
     and not shared_chat_stopped(p_user_id)
     and shared_texts_left(p_channel_id, p_user_id) is null
     and exists (select 1 from chat_channel_people(p_channel_id, p_user_id) p
                  where p.user_id = p_user_id and p.chapter_id = p_chapter_id)
     and exists (select 1 from chat_channel_seats s
                  where s.channel_id = p_channel_id and s.user_id <> p_user_id
                    and chat_seat_is_live(s.user_id, s.chapter_id));
  if not found then return false; end if;
  perform signal_shared_requests(array(select p.user_id from chat_channel_people(p_channel_id) p));
  return true;
end;
$$;

-- Their words stay, and `shared_conversation_people` still names them. Only those
-- who read it are told to look again. False is the 404.
create function public.leave_shared_group(p_channel_id uuid, p_chapter_id uuid, p_user_id uuid)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_readers uuid[] := array(select p.user_id from chat_channel_people(p_channel_id) p);
begin
  delete from chat_channel_seats s
   using chat_channels c
   where c.id = s.channel_id and c.type = 'SHARED_GROUP'
     and s.channel_id = p_channel_id and s.user_id = p_user_id and s.chapter_id = p_chapter_id
     and s.user_id = any (v_readers);
  if not found then return false; end if;
  perform signal_shared_requests(v_readers);
  return true;
end;
$$;

-- 6. Who may call what ----------------------------------------------------------

-- `service_role` holds every new function by default, so it is taken off too and
-- given back only what the API calls.
revoke all on function
  public.chat_seat_reads(chat_channel_seats),
  public.members_leave_shared_groups(),
  public.chat_channel_shown_people(uuid),
  public.chat_reach_people(uuid, uuid, uuid, uuid),
  public.shared_group_own_people(uuid, uuid),
  public.shared_group_can_hold(uuid, uuid, uuid[], uuid[]),
  public.find_people_between_chapters(uuid, uuid, text, uuid, integer),
  public.person_between_chapters(uuid, uuid, uuid, uuid),
  public.start_shared_group(uuid, uuid, uuid[], uuid[], text, integer, integer, integer),
  public.shared_groups(uuid, uuid),
  public.name_shared_group(uuid, uuid, uuid, text),
  public.leave_shared_group(uuid, uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function
  public.chat_channel_shown_people(uuid),
  public.shared_group_own_people(uuid, uuid),
  public.find_people_between_chapters(uuid, uuid, text, uuid, integer),
  public.person_between_chapters(uuid, uuid, uuid, uuid),
  public.start_shared_group(uuid, uuid, uuid[], uuid[], text, integer, integer, integer),
  public.shared_groups(uuid, uuid),
  public.name_shared_group(uuid, uuid, uuid, text),
  public.leave_shared_group(uuid, uuid, uuid)
  to service_role;
