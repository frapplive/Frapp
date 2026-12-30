-- A member can choose to be found by people at other chapters
-- (spec/behavior/chat/between-chapters.md).
--
--   1. The switch.
--   2. The same answers for many people at once.
--   3. Who can be found.
--   4. Who finds whom.
--   5. The setting.
--   6. The role on a tag.
--   7. Who may call what.
--
-- A member with no job who can be found is told about nobody but others who can
-- be found, and whoever asked them. They are never told which chapters or
-- councils are here, nor that an officer is. Every read a viewer reaches goes
-- through `chat_reach_people`, which holds that rule, or starts by asking
-- `chat_finder_standing` for `open`. Do one of the two in a new one.
--
-- Promotion: before the API that calls the new functions. The API running until
-- then can turn nobody's switch on, so it finds whom it found before. A role that
-- makes nobody an officer leaves the tags at once. Writes no data. Check:
--   select to_regclass('public.chat_findable_members') is not null;  -- true
-- When this moves to stable, `chat_reachable` drops its test on the ring, with
-- `can_open_shared_chat`.
--
-- Rollback: a forward migration, once no deployed API calls the new functions.
-- It restores `chapter_officers`, `chat_can_be_reached`, `shared_finder_state`,
-- `shared_title` and `shared_conversation_people` from
-- 20261229214206_shared_direct_messages.sql and the others replaced here from
-- 20261230021227_message_requests.sql, then drops the table and the new
-- functions. Everyone's switch is lost, and conversations and requests stay.

set local lock_timeout = '5s';

-- 1. The switch -------------------------------------------------------------------

-- A row is on. Kept off `members`, so their own chapter isn't told. It goes with
-- the membership, so leaving a chapter or deleting an account turns it off, and
-- someone who comes back starts off.
create table public.chat_findable_members (
  chapter_id uuid not null,
  user_id uuid not null,
  primary key (chapter_id, user_id),
  constraint chat_findable_members_member_fkey
    foreign key (user_id, chapter_id)
    references public.members(user_id, chapter_id) on delete cascade
);
alter table public.chat_findable_members enable row level security;
revoke all on table public.chat_findable_members from public, anon, authenticated, service_role;

-- 2. Many people at once ------------------------------------------------------------

-- A search looks at everyone at a school who can be found, so what is asked of
-- each of them is asked in one read.

-- Whoever of these has an account, an app with the screens for it, and no stop.
-- The ring is worked out as `release_ring_of` does for one person: their own, or
-- beta with a chapter on it.
create function public.chat_reachable(p_user_ids uuid[])
returns table (user_id uuid)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  return query
  select u.id
    from users u
    left join user_release_rings own on own.user_id = u.id
   where u.id = any (p_user_ids)
     and u.deleted_at is null
     and case when own.ring is not null then own.ring = 'beta'
              else exists (select 1 from members m
                             join chapter_release_rings c on c.chapter_id = m.chapter_id and c.ring = 'beta'
                            where m.user_id = u.id) end
     and not exists (select 1 from chat_shared_stops t
                      where t.user_id = u.id and (t.until is null or t.until > now()));
end;
$$;

create or replace function public.chat_can_be_reached(p_user_id uuid)
returns boolean language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  return exists (select 1 from chat_reachable(array[p_user_id]));
end;
$$;

-- 3. Who can be found ---------------------------------------------------------------

-- Which roles make someone an officer, by the job, and so which are on a tag. A
-- chapter matches its own roles to jobs, so one careless match could name all of
-- it: a role matched to more than 3 jobs, or held by more than 10 people, makes
-- nobody one.
create function public.officer_job_roles(p_chapter_ids uuid[], p_jobs text[])
returns table (chapter_id uuid, job text, role_id uuid)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  return query
  with does as materialized (
    select j.chapter_id, j.label as job, j.role_id
      from council_job_roles(p_chapter_ids, p_jobs) j
     where j.role_id is not null
  ), careless as materialized (
    select m.chapter_id, lower(v) as role_id
      from members m cross join unnest(m.role_ids) as v
     where m.chapter_id = any (p_chapter_ids)
       and lower(v) in (select d.role_id::text from does d)
     group by 1, 2 having count(*) > 10
    union all
    select h.chapter_id, v::text
      from chapter_council_roles h cross join unnest(h.role_ids) as v
     where h.chapter_id = any (p_chapter_ids) and h.label = any (council_jobs())
     group by h.chapter_id, v having count(distinct h.label) > 3
  )
  select d.chapter_id, d.job, d.role_id from does d
   where not exists (select 1 from careless c
                      where c.chapter_id = d.chapter_id and c.role_id = d.role_id::text);
end;
$$;

-- Everyone who does one of these jobs in these chapters, once for each role
-- that does it. `p_user_id` null asks for everyone.
create or replace function public.chapter_officers(
  p_chapter_ids uuid[], p_jobs text[], p_user_id uuid default null
) returns table (user_id uuid, chapter_id uuid, job text, role_id uuid, joined_at timestamptz)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  return query
  with held as materialized (
    select m.user_id, m.chapter_id, m.created_at, lower(v) as role_id
      from members m
     cross join unnest(m.role_ids) as v
     where m.chapter_id = any (p_chapter_ids)
       and (p_user_id is null or m.user_id = p_user_id)
  ), may as materialized (
    select h.user_id, h.chapter_id
      from held h
      join roles r on r.chapter_id = h.chapter_id and r.id::text = h.role_id
     group by 1, 2
    having bool_or(r.permissions && '{*,members:view}')
       and not coalesce(bool_or(r.system_key in ('NEW_MEMBER', 'ALUMNI')), false)
  )
  select h.user_id, h.chapter_id, d.job, d.role_id, h.created_at
    from officer_job_roles(p_chapter_ids, p_jobs) d
    join held h on h.chapter_id = d.chapter_id and h.role_id = d.role_id::text
    join may on may.user_id = h.user_id and may.chapter_id = h.chapter_id;
end;
$$;

-- Which of these people may choose to be found, and in which of these chapters.
-- A positive test, because a chapter's own role for a pledge or a prospect has
-- nothing that says so: they hold Member or do a job, and aren't a new member or
-- an alum. Never in a council. It doesn't say who chose to: `chapter_findable`
-- does.
create function public.members_who_may_be_found(p_chapter_ids uuid[], p_user_ids uuid[])
returns table (user_id uuid, chapter_id uuid)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  return query
  with held as materialized (
    select m.user_id, m.chapter_id, coalesce(bool_or(r.system_key = 'MEMBER'), false) as member
      from members m
      join chapters c on c.id = m.chapter_id and c.kind = 'chapter'
      join roles r on r.chapter_id = m.chapter_id
                  and r.id::text = any (lower(m.role_ids::text)::text[])
     where m.chapter_id = any (p_chapter_ids) and m.user_id = any (p_user_ids)
     group by 1, 2
    having bool_or(r.permissions && '{*,members:view}')
       and not coalesce(bool_or(r.system_key in ('NEW_MEMBER', 'ALUMNI')), false)
  )
  select h.user_id, h.chapter_id from held h where h.member
  union
  -- Nearly everyone holds Member, so the jobs are looked up only where someone
  -- doesn't.
  select h.user_id, h.chapter_id
    from held h
    join chapter_officers(array(select distinct x.chapter_id from held x where not x.member),
                          council_jobs()) o
      on o.user_id = h.user_id and o.chapter_id = h.chapter_id
   where not h.member;
end;
$$;

-- Who can be found in these chapters: they turned it on, and still may. Whether
-- they can be reached is `chat_reach_people`'s to ask. `p_user_id` null asks for
-- everyone.
create function public.chapter_findable(p_chapter_ids uuid[], p_user_id uuid default null)
returns table (user_id uuid, chapter_id uuid)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  return query
  with chose as materialized (
    select f.user_id, f.chapter_id from chat_findable_members f
     where f.chapter_id = any (p_chapter_ids)
       and (p_user_id is null or f.user_id = p_user_id)
  )
  select w.user_id, w.chapter_id
    from members_who_may_be_found(array(select distinct c.chapter_id from chose c),
                                  array(select c.user_id from chose c)) w
    join chose on chose.user_id = w.user_id and chose.chapter_id = w.chapter_id;
end;
$$;

-- 4. Who finds whom -----------------------------------------------------------------

-- What New message offers someone, told from them alone: `none`; `unchecked`, an
-- officer who'd have it once Frapp checks their chapter; `open`, an officer, who
-- finds people and chapters; or `people`, a member with no job who can be found,
-- who finds people by name and is told of no chapter. Never from who they could
-- write to, because this is read with the list on every message.
create function public.chat_finder_standing(p_chapter_id uuid, p_user_id uuid)
returns text language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_officer boolean;
begin
  if p_user_id is null or not chat_can_be_reached(p_user_id) then
    return 'none';
  end if;
  v_officer := exists (
    select 1 from chapters c
     where c.id = p_chapter_id
       and case c.kind
             when 'council' then exists (
               select 1 from council_managers(array[c.id], p_user_id) m where not m.left_out)
             else exists (
               select 1 from chapter_officers(array[c.id], council_jobs(), p_user_id))
           end);
  if not v_officer and not exists (select 1 from chapter_findable(array[p_chapter_id], p_user_id)) then
    return 'none';
  end if;
  return case when chapter_checked_schools(p_chapter_id) <> '{}' then case when v_officer then 'open' else 'people' end
              when v_officer and chapter_active_schools(p_chapter_id) <> '{}' then 'unchecked'
              else 'none' end;
end;
$$;

-- What an app is told of it. `people` is `none` there, because an app that
-- doesn't know the word would show its holder the chapters.
create or replace function public.shared_finder_state(p_chapter_id uuid, p_user_id uuid)
returns text language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  return replace(chat_finder_standing(p_chapter_id, p_user_id), 'people', 'none');
end;
$$;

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
create or replace function public.chat_reach_people(
  p_viewer uuid, p_viewer_chapter uuid, p_chapter uuid default null, p_user uuid default null
) returns table (user_id uuid, chapter_id uuid, reach text, jobs text[], role_ids uuid[])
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
  select j.user_id, j.chapter_id, j.reach, j.jobs, j.role_ids
    from judged j
    join chat_reachable(array(select x.user_id from judged x)) r on r.user_id = j.user_id
   -- Someone whose phones all lack the screen would be sent what they never see.
   -- Someone with no phone here reads on the web, which has it.
   where coalesce((select bool_or(case j.reach when 'open' then t.opens_shared_direct
                                               when 'request' then 'requests' = any (t.opens)
                                               else true end)
                     from push_tokens t where t.user_id = j.user_id), true);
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
create or replace function public.find_people_between_chapters(
  p_viewer uuid, p_viewer_chapter uuid, p_query text default null,
  p_chapter uuid default null, p_limit integer default 20
) returns table (user_id uuid, name text, avatar_url text, title text, jobs text[],
                 chapter_id uuid, chapter_name text, chapter_kind text, branding jsonb,
                 reach text)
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
  select u.id, u.display_name, u.avatar_url, t.title, r.jobs, c.id, c.name, c.kind, c.branding, r.reach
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

-- The chapters and councils with someone to write to or ask, or the one named,
-- each with a school both are checked at. Only an officer is told of any.
create or replace function public.find_chapters_between(
  p_viewer uuid, p_viewer_chapter uuid, p_chapter uuid default null
) returns table (chapter_id uuid, name text, kind text, branding jsonb, school_name text)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  if chat_finder_standing(p_viewer_chapter, p_viewer) <> 'open' then
    return;
  end if;
  return query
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
end;
$$;

-- Why someone can't start or ask, from them alone, or null. A null
-- `p_min_hours` doesn't ask how long they have been here.
create or replace function public.shared_start_refusal(p_user_id uuid, p_chapter_id uuid, p_min_hours integer)
returns text language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_standing text := chat_finder_standing(p_chapter_id, p_user_id);
begin
  return case
    when v_standing = 'unchecked' then 'unchecked'
    when v_standing = 'none' and shared_chat_stopped(p_user_id) then 'stopped'
    when v_standing = 'none' then 'not_found'
    when exists (select 1 from members m where m.user_id = p_user_id and m.chapter_id = p_chapter_id
                    and m.created_at > now() - make_interval(hours => p_min_hours)) then 'too_new' end;
end;
$$;

-- 5. The setting ----------------------------------------------------------------------

-- Someone's own switch in one chapter. `schools` is where it lets them be found,
-- by short name, and is empty when nobody could find them whatever it says. It is
-- offered when there is one, and while it is on, so it can always be turned off.
-- `officer` is that officers find them without it.
create function public.chat_findable_setting(p_user_id uuid, p_chapter_id uuid)
returns table (offered boolean, findable boolean, schools text[], officer boolean)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_on boolean := exists (select 1 from chat_findable_members f
                           where f.user_id = p_user_id and f.chapter_id = p_chapter_id);
  v_schools text[] := '{}';
begin
  if chat_can_be_reached(p_user_id)
     and exists (select 1 from members_who_may_be_found(array[p_chapter_id], array[p_user_id])) then
    v_schools := array(select s.short_name from schools s
                        where s.id = any (chapter_checked_schools(p_chapter_id)) order by s.short_name);
  end if;
  return query
  select v_on or v_schools <> '{}', v_on, v_schools,
         v_schools <> '{}'
           and exists (select 1 from chapter_officers(array[p_chapter_id], council_jobs(), p_user_id));
end;
$$;

-- Answers what the read above now does. No row is a switch that isn't offered:
-- turning one on asks what the read does. Turning it off always works, and ends
-- nothing they already have. The membership is held, so one that is being ended
-- is gone rather than an error.
create function public.set_chat_findable(p_user_id uuid, p_chapter_id uuid, p_findable boolean)
returns table (offered boolean, findable boolean, schools text[], officer boolean)
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_findable then
    perform 1 from members where user_id = p_user_id and chapter_id = p_chapter_id for key share;
    if not found or (select s.schools = '{}' from chat_findable_setting(p_user_id, p_chapter_id) s) then
      return;
    end if;
    insert into chat_findable_members (user_id, chapter_id) values (p_user_id, p_chapter_id)
    on conflict do nothing;
  else
    delete from chat_findable_members where user_id = p_user_id and chapter_id = p_chapter_id;
  end if;
  return query select * from chat_findable_setting(p_user_id, p_chapter_id);
end;
$$;

-- 6. The role on a tag ------------------------------------------------------------------

-- Someone who does no job is their chapter alone. A role that makes nobody an
-- officer would be on the tag of everyone who holds it, so each of these takes
-- its roles from `officer_job_roles`.

-- The role on someone's tag: the ones that make them an officer, by their
-- chapter's own names, or the ones that run a council. Who may be an officer is
-- `chapter_officers`' test: a new member or an alum who holds a job isn't one.
create or replace function public.shared_title(p_user_id uuid, p_chapter_id uuid, p_job_roles uuid[])
returns text language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  return (
    select string_agg(r.name, ', ' order by r.display_order, r.name)
             filter (where case c.kind when 'council' then r.permissions && '{*,council:chapters_manage}'
                                       else r.id = any (p_job_roles) end)
      from members m
      join chapters c on c.id = m.chapter_id
      join roles r on r.chapter_id = m.chapter_id
                  and r.id::text = any (lower(m.role_ids::text)::text[])
     where m.user_id = p_user_id and m.chapter_id = p_chapter_id
    having bool_or(c.kind = 'council')
        or (bool_or(r.permissions && '{*,members:view}')
            and not coalesce(bool_or(r.system_key in ('NEW_MEMBER', 'ALUMNI')), false)));
end;
$$;

create or replace function public.person_between_chapters(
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
           select j.role_id from officer_job_roles(array[c.id], council_jobs()) j)),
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

-- The ones someone sent from this chapter that aren't conversations. It has no
-- column for what happened to one, and must not gain it: a sender would learn
-- that they were declined.
create or replace function public.shared_requests_sent(p_chapter_id uuid, p_user_id uuid, p_id uuid default null)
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
    select array(select j.role_id from officer_job_roles(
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
create or replace function public.shared_requests_received(p_chapter_id uuid, p_user_id uuid, p_id uuid default null)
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
    select array(select j.role_id from officer_job_roles(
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

create or replace function public.shared_dms(p_chapter_id uuid, p_user_id uuid)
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
      select j.role_id from officer_job_roles(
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

-- Who is in one, and whose words the viewer can still see though they left
-- (`here` false). Null for a viewer without a seat. Past senders come from the
-- last 1,000 messages, or the answer would grow with the channel. The class year
-- and bio are only for someone the viewer has a conversation with: a council's
-- channel holds people the viewer couldn't write to.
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
     cross join lateral chat_channel_people(c.id) as p
  ), viewer as (
    select coalesce(s.since, '-infinity') as start
      from seated s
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

-- 7. Who may call what ------------------------------------------------------------------

-- `service_role` holds every new function by default, so it is taken off too and
-- given back only what the API calls.
revoke all on function
  public.chat_reachable(uuid[]),
  public.officer_job_roles(uuid[], text[]),
  public.members_who_may_be_found(uuid[], uuid[]),
  public.chapter_findable(uuid[], uuid),
  public.chat_finder_standing(uuid, uuid),
  public.chat_findable_setting(uuid, uuid),
  public.set_chat_findable(uuid, uuid, boolean)
  from public, anon, authenticated, service_role;
grant execute on function
  public.chat_findable_setting(uuid, uuid),
  public.set_chat_findable(uuid, uuid, boolean)
  to service_role;
