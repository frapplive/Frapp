-- Officers at two chapters write to each other (#9341,
-- spec/behavior/chat/between-chapters.md).
--
--   1. The conversation, its two seats, and a chapter checked by hand.
--   2. Who may be found, and by whom.
--   3. A seat: who reads and hears one.
--   4. Starting and writing.
--   5. The list, the card and hiding.
--   6. Reports, and a deleted account.
--   7. Who may call what.
--
-- A conversation between two chapters has no chapter of its own. Each person in
-- it has a seat that speaks for one chapter, and reads it only while they are a
-- live member there with members:view. No permission opens it otherwise.
--
-- Everything that names a chapter in `p_chapter_id` or `p_viewer_chapter`
-- answers only for a seat, or a person, of that chapter.
--
-- Promotion: before the API that calls the new functions. The API running until
-- then never makes a SHARED_DM. `chat_shared_seats` gains columns it ignores.
-- Writes no data. Check:
--   select to_regclass('public.chat_channel_seats') is not null;  -- true
-- When this moves to stable, drop the test on `opens_shared_direct` from
-- `chat_reach_people` with the one on `can_open_shared_chat`.
--
-- Rollback: a forward migration, once no deployed API calls the new functions.
-- It deletes the SHARED_DM channels (their messages go with them), restores
-- each function replaced here from 20261229211933_council_channels.sql, and
-- `hide_direct_message` from 20260925200000_chat_hide_direct_message.sql, and
-- puts back the type check and the not null.

set local lock_timeout = '5s';

-- 1. The conversation -----------------------------------------------------------

alter table public.chat_channels
  alter column chapter_id drop not null,
  add column seat_pair text,
  drop constraint chat_channels_type_check,
  add constraint chat_channels_type_check
    check (type in (
      'PUBLIC', 'PRIVATE', 'ROLE_GATED', 'DM', 'GROUP_DM',
      'COUNCIL_JOB', 'COUNCIL_ANNOUNCEMENTS', 'SHARED_DM'
    )),
  add constraint chat_channels_owner_check
    check ((type = 'SHARED_DM') = (chapter_id is null)),
  add constraint chat_channels_seat_pair_check
    check ((type = 'SHARED_DM') = (seat_pair is not null)),
  add constraint chat_channels_shared_fixed
    check (
      type <> 'SHARED_DM'
      or (
        member_ids is null and category_id is null and archived_at is null
        and not is_default and not is_audit_log and not is_read_only
        and background is null and background_message_id is null
      )
    );

create unique index chat_channels_seat_pair_key
  on public.chat_channels (seat_pair) where type = 'SHARED_DM';
create index idx_chat_channels_shared_started
  on public.chat_channels (created_by, created_at) where type = 'SHARED_DM';

-- `chapter_name` is kept when the chapter is deleted, and null until then.
-- `opened_at` is when they first opened it from the finder, and `wrote_at` when
-- they first wrote. One nobody opened or wrote in isn't shown to them.
create table public.chat_channel_seats (
  channel_id uuid not null references public.chat_channels(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  chapter_id uuid references public.chapters(id) on delete set null,
  chapter_name text,
  joined_at timestamptz not null default now(),
  opened_at timestamptz,
  wrote_at timestamptz,
  primary key (channel_id, user_id),
  constraint chat_channel_seats_chapter_check
    check ((chapter_id is null) = (chapter_name is not null))
);
create index idx_chat_channel_seats_person
  on public.chat_channel_seats (user_id, chapter_id);
create index idx_chat_channel_seats_chapter
  on public.chat_channel_seats (chapter_id) where chapter_id is not null;

-- A chapter Frapp checked by hand, for one school. It counts only while the
-- chapter still has the name, letters and short name that were checked, because
-- the tag would otherwise show another chapter's identity.
create table public.school_chapter_checks (
  school_id uuid not null references public.schools(id) on delete cascade,
  chapter_id uuid not null references public.chapters(id) on delete cascade,
  name text not null,
  greek_letters text,
  short_name text,
  checked_by uuid references public.users(id) on delete set null,
  checked_at timestamptz not null default now(),
  primary key (school_id, chapter_id)
);
create index idx_school_chapter_checks_chapter
  on public.school_chapter_checks (chapter_id);
create index idx_school_chapter_checks_checked_by
  on public.school_chapter_checks (checked_by);

alter table public.chat_channel_seats enable row level security;
alter table public.school_chapter_checks enable row level security;
revoke all on table public.chat_channel_seats, public.school_chapter_checks
  from anon, authenticated;

-- A phone with only the job channels has no screen for one of these.
alter table public.push_tokens
  add column opens_shared_direct boolean not null default false;

alter table public.chat_message_reports
  add column reported_messages jsonb,
  add constraint chat_message_reports_conversation_check
    check (reported_messages is null
      or (chapter_id is null and jsonb_typeof(reported_messages) = 'array'));
create unique index chat_message_reports_one_open_per_conversation
  on public.chat_message_reports (reporter_user_id, channel_id, reported_sender_id)
  where status = 'open' and reported_messages is not null;

create or replace function public.chat_channel_between_chapters(p_channel public.chat_channels)
returns boolean language sql immutable set search_path = public, pg_temp as $$
  select coalesce(
    (p_channel).type in ('COUNCIL_JOB', 'COUNCIL_ANNOUNCEMENTS', 'SHARED_DM'), false);
$$;

-- The other side keeps the conversation under the chapter's old name.
create function public.chapters_leave_shared_seats()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update chat_channel_seats set chapter_id = null, chapter_name = old.name
   where chapter_id = old.id;
  return old;
end;
$$;
create trigger chapters_leave_shared_seats before delete on public.chapters
  for each row execute function public.chapters_leave_shared_seats();

-- 2. Who may be found -----------------------------------------------------------

-- Everyone who does one of these jobs in these chapters, once for each role
-- that does it. A chapter matches its own roles to jobs, so one careless match
-- could name all of it: a role matched to more than 3 jobs, or held by more than
-- 10 people, makes nobody an officer. `p_user_id` null asks for everyone.
create function public.chapter_officers(
  p_chapter_ids uuid[], p_jobs text[], p_user_id uuid default null
) returns table (user_id uuid, chapter_id uuid, job text, role_id uuid, joined_at timestamptz)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  return query
  with held as materialized (
    select m.user_id, m.chapter_id, m.created_at, lower(v) as role_id,
           count(*) over (partition by m.chapter_id, lower(v)) as holders
      from members m
     cross join unnest(m.role_ids) as v
     where m.chapter_id = any (p_chapter_ids)
  ), does as materialized (
    select j.chapter_id, j.label as job, j.role_id
      from council_job_roles(p_chapter_ids, p_jobs) as j
     where j.role_id is not null
       and (select count(*) from chapter_council_roles h
             where h.chapter_id = j.chapter_id
               and j.role_id = any (h.role_ids)
               and h.label = any (council_jobs())) <= 3
  ), may as materialized (
    select h.user_id, h.chapter_id
      from held h
      join roles r on r.chapter_id = h.chapter_id and r.id::text = h.role_id
     where p_user_id is null or h.user_id = p_user_id
     group by 1, 2
    having bool_or(r.permissions && '{*,members:view}')
       and not coalesce(bool_or(r.system_key in ('NEW_MEMBER', 'ALUMNI')), false)
  )
  select h.user_id, h.chapter_id, d.job, d.role_id, h.created_at
    from may
    join held h on h.user_id = may.user_id and h.chapter_id = may.chapter_id
               and h.holders <= 10
    join does d on d.chapter_id = h.chapter_id and d.role_id::text = h.role_id;
end;
$$;

-- An approved council's officers. `p_user_id` null asks for everyone.
create function public.council_managers(p_council_ids uuid[], p_user_id uuid default null)
returns table (user_id uuid, council_id uuid, role_ids uuid[], left_out boolean, joined_at timestamptz)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  return query
  select m.user_id, m.chapter_id,
         array_agg(r.id) filter (where r.permissions && '{*,council:chapters_manage}'),
         coalesce(bool_or(r.system_key in ('NEW_MEMBER', 'ALUMNI')), false),
         m.created_at
    from chapters c
    join members m on m.chapter_id = c.id
    join roles r on r.chapter_id = c.id
                and r.id::text = any (lower(m.role_ids::text)::text[])
   where c.id = any (p_council_ids)
     and c.kind = 'council'
     and c.council_verified_at is not null
     and (p_user_id is null or m.user_id = p_user_id)
   group by 1, 2, 5
  having bool_or(r.permissions && '{*,members:view}')
     and bool_or(r.permissions && '{*,council:chapters_manage}');
end;
$$;

create or replace function public.council_channel_seats(
  p_council_ids uuid[], p_job text default null, p_user_id uuid default null
) returns table (council_id uuid, job text, user_id uuid, chapter_id uuid, since timestamptz)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare
  v_councils uuid[];
  v_chapters uuid[];
  v_jobs text[] := case when p_job is null then council_jobs() else array[p_job] end;
begin
  select array_agg(c.id) into v_councils
    from chapters c
   where c.id = any (p_council_ids) and c.kind = 'council' and c.council_verified_at is not null;

  select array_agg(distinct cc.chapter_id) into v_chapters
    from council_chapters cc
   where cc.council_id = any (v_councils) and cc.status = 'accepted'
     and (p_user_id is null or exists (
       select 1 from members m where m.user_id = p_user_id and m.chapter_id = cc.chapter_id));

  return query
  with seated as (
    select m.council_id, a.key as job, m.user_id, m.council_id as chapter_id,
           null::timestamptz as since, 0 as side, m.joined_at as created_at
      from council_managers(v_councils, p_user_id) m
     cross join unnest(v_jobs) as a(key)
    union all
    select cc.council_id, o.job, o.user_id, o.chapter_id, cc.chat_since, 1, o.joined_at
      from chapter_officers(v_chapters, v_jobs, p_user_id) o
      join council_chapters cc
        on cc.chapter_id = o.chapter_id
       and cc.council_id = any (v_councils)
       and cc.status = 'accepted'
  ), one_seat as (
    select distinct on (e.council_id, e.job, e.user_id) e.*
      from (
        select s.* from seated s
        union all
        select s.council_id, null, s.user_id, s.chapter_id, s.since, s.side, s.created_at
          from seated s where p_job is null
      ) as e
     order by e.council_id, e.job, e.user_id, e.side, e.created_at, e.chapter_id
  ), present as materialized (
    select u.id from users u
     where u.id in (select o.user_id from one_seat o)
       and u.deleted_at is null and can_open_shared_chat(u.id)
  )
  select o.council_id, o.job, o.user_id, o.chapter_id, o.since
    from one_seat o join present on present.id = o.user_id;
end;
$$;

-- The chapters and councils at these schools whose people can find each other.
-- Only asked about schools from `chapter_active_schools`, which leaves out a
-- suspended one.
create function public.chapters_checked_at(p_school_ids uuid[])
returns table (school_id uuid, chapter_id uuid, kind text)
language sql stable security definer set search_path = public, pg_temp as $$
  select sc.school_id, c.id, c.kind
    from school_chapters sc
    join chapters c on c.id = sc.chapter_id and c.kind = 'chapter'
   where sc.school_id = any (p_school_ids)
     and sc.status = 'active'
     and (
       exists (
         select 1
           from council_chapters cc
           join chapters k on k.id = cc.council_id
          where cc.chapter_id = c.id
            and cc.status = 'accepted'
            and k.kind = 'council'
            and k.council_verified_at is not null
            and k.council_school_id = sc.school_id
       )
       or exists (
         select 1
           from school_chapter_checks h
          where h.school_id = sc.school_id
            and h.chapter_id = c.id
            and (h.name, h.greek_letters, h.short_name) is not distinct from
                (c.name, c.branding ->> 'greek_letters', c.branding ->> 'short_name')
       )
     )
  union all
  select c.council_school_id, c.id, c.kind
    from chapters c
   where c.council_school_id = any (p_school_ids)
     and c.kind = 'council'
     and c.council_verified_at is not null;
$$;

create function public.chapter_active_schools(p_chapter_id uuid)
returns uuid[] language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(array_agg(s.id), '{}')
    from schools s
   where s.status <> 'suspended'
     and s.id in (
       select sc.school_id from school_chapters sc
        where sc.chapter_id = p_chapter_id and sc.status = 'active'
       union all
       select c.council_school_id from chapters c where c.id = p_chapter_id);
$$;

create function public.chapter_checked_schools(p_chapter_id uuid)
returns uuid[] language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(array_agg(k.school_id), '{}')
    from chapters_checked_at(chapter_active_schools(p_chapter_id)) k
   where k.chapter_id = p_chapter_id;
$$;

-- Run by hand. The name, letters and short name are asked for again, so whoever
-- runs it has seen all three, and a chapter that changed one since isn't checked
-- under the new one.
create function public.check_school_chapter(
  p_school_id uuid, p_chapter_id uuid, p_name text, p_greek_letters text, p_short_name text,
  p_checked_by uuid default null
) returns table (school text, name text, greek_letters text, short_name text)
language plpgsql security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  return query
  with checked as (
    insert into school_chapter_checks as h
           (school_id, chapter_id, name, greek_letters, short_name, checked_by)
    select sc.school_id, c.id, c.name, c.branding ->> 'greek_letters', c.branding ->> 'short_name', p_checked_by
      from chapters c
      join school_chapters sc on sc.chapter_id = c.id and sc.status = 'active'
     where c.id = p_chapter_id
       and c.kind = 'chapter'
       and sc.school_id = p_school_id
       and (c.name, c.branding ->> 'greek_letters', c.branding ->> 'short_name')
             is not distinct from (p_name, p_greek_letters, p_short_name)
    on conflict on constraint school_chapter_checks_pkey do update
       set name = excluded.name, greek_letters = excluded.greek_letters,
           short_name = excluded.short_name, checked_by = excluded.checked_by, checked_at = now()
    returning h.school_id, h.name, h.greek_letters, h.short_name
  )
  select s.name, k.name, k.greek_letters, k.short_name
    from checked k join schools s on s.id = k.school_id;
  if not found then
    raise exception 'no chapter with that id, name, letters and short name is linked to that school'
      using errcode = 'no_data_found';
  end if;
end;
$$;

create function public.shared_chat_stopped(p_user_id uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from chat_shared_stops t
                  where t.user_id = p_user_id and (t.until is null or t.until > now()));
$$;

create function public.chat_can_be_reached(p_user_id uuid)
returns boolean language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  return exists (select 1 from users u where u.id = p_user_id and u.deleted_at is null)
     and not shared_chat_stopped(p_user_id)
     and can_open_shared_chat(p_user_id);
end;
$$;

-- What New message offers someone, told from them alone: `none`, `unchecked`
-- (they'd have it once Frapp checks their chapter) or `open`. Never from who
-- they could write to, because this is read with the list on every message.
create function public.shared_finder_state(p_chapter_id uuid, p_user_id uuid)
returns text language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if p_user_id is null
     or not chat_can_be_reached(p_user_id)
     or chapter_active_schools(p_chapter_id) = '{}'
     or not exists (
       select 1 from chapters c
        where c.id = p_chapter_id
          and case c.kind
                when 'council' then exists (
                  select 1 from council_managers(array[c.id], p_user_id) m where not m.left_out)
                else exists (
                  select 1 from chapter_officers(array[c.id], council_jobs(), p_user_id))
              end) then
    return 'none';
  end if;
  return case when chapter_checked_schools(p_chapter_id) = '{}' then 'unchecked' else 'open' end;
end;
$$;

-- The one rule for who can write to whom outside their chapter: `open` goes
-- straight in and `request` has to ask. Someone it leaves out can't be reached,
-- and nothing says why. Someone who blocked the viewer isn't left out, because
-- the viewer would learn of the block. Someone who is also in the viewer's
-- chapter isn't either: they would reach the viewer and not the other way round.
create function public.chat_reach_people(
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
  ), judged as (
    select f.*,
           case
             when (v_council or f.council) and f.chapter_id = any (v_linked) then 'open'
             when f.jobs && v_jobs then 'open'
             when v_exec and f.jobs && '{exec board,president}' then 'open'
             else 'request'
           end as reach
      from found f
  )
  select j.user_id, j.chapter_id, j.reach, j.jobs, j.role_ids
    from judged j
   where j.user_id <> p_viewer
     and j.user_id <> all (v_blocked)
     and chat_can_be_reached(j.user_id)
     -- Someone whose phones all lack the screen would be sent a message they
     -- never see. Someone with no phone here reads on the web, which has it.
     and coalesce((select bool_or(t.opens_shared_direct)
                     from push_tokens t where t.user_id = j.user_id), true);
end;
$$;

create function public.chat_reach(p_viewer uuid, p_viewer_chapter uuid, p_target uuid, p_target_chapter uuid)
returns text language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((
    select r.reach
      from chat_reach_people(p_viewer, p_viewer_chapter, p_target_chapter, p_target) r
     where r.user_id = p_target and r.chapter_id = p_target_chapter
       and p_target is not null and p_target_chapter is not null
  ), 'none');
$$;

-- One chapter's people, or the ones a name or a job matches. With neither a
-- chapter nor a word of two letters it answers nothing, and it never pages, so
-- it can't be used to list a school. A chapter's people come in the order of
-- its roles, the President first; a search comes by name.
create function public.find_people_between_chapters(
  p_viewer uuid, p_viewer_chapter uuid, p_query text default null,
  p_chapter uuid default null, p_limit integer default 20
) returns table (user_id uuid, name text, avatar_url text, title text, jobs text[],
                 chapter_id uuid, chapter_name text, chapter_kind text, branding jsonb)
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
  select u.id, u.display_name, u.avatar_url, t.title, r.jobs, c.id, c.name, c.kind, c.branding
    from chat_reach_people(p_viewer, p_viewer_chapter, p_chapter) r
    join users u on u.id = r.user_id
    join chapters c on c.id = r.chapter_id
   cross join lateral (
     select string_agg(o.name, ', ' order by o.display_order, o.name) as title,
            min(o.display_order) as place
       from roles o where o.id = any (r.role_ids)
   ) t
   where r.reach = 'open'
     and (p_query is null
          or ' ' || search_name_text(concat_ws(' ', u.display_name, t.title, array_to_string(r.jobs, ' ')))
               like all (v_words))
   order by case when p_chapter is not null then t.place end, u.display_name, u.id, c.id
   limit least(greatest(p_limit, 0), 100);
end;
$$;

-- The chapters and councils with someone to write to, or the one named, each
-- with a school both are checked at.
create function public.find_chapters_between(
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
   where c.id in (select r.chapter_id from chat_reach_people(p_viewer, p_viewer_chapter, p_chapter) r
                   where r.reach = 'open')
   order by c.name, c.id;
$$;

-- The role on someone's tag: the ones they hold that do a job, by their
-- chapter's own names, or the ones that run a council.
create function public.shared_title(p_user_id uuid, p_chapter_id uuid, p_job_roles uuid[])
returns text language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  return (
    select string_agg(r.name, ', ' order by r.display_order, r.name)
      from members m
      join chapters c on c.id = m.chapter_id
      join roles r on r.chapter_id = m.chapter_id
                  and r.id::text = any (lower(m.role_ids::text)::text[])
     where m.user_id = p_user_id and m.chapter_id = p_chapter_id
       and case c.kind when 'council' then r.permissions && '{*,council:chapters_manage}'
                       else r.id = any (p_job_roles) end);
end;
$$;

-- 3. A seat ---------------------------------------------------------------------

create function public.chat_seat_is_live(p_user_id uuid, p_chapter_id uuid)
returns boolean language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  return exists (
    select 1 from members m
      join roles r on r.chapter_id = m.chapter_id
                  and r.id::text = any (lower(m.role_ids::text)::text[])
     where m.user_id = p_user_id and m.chapter_id = p_chapter_id
       and r.permissions && '{*,members:view}');
end;
$$;

create or replace function public.chat_channel_readable_from(p_channel_id uuid, p_user_id uuid)
returns timestamptz language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_channel chat_channels;
begin
  select * into v_channel from chat_channels where id = p_channel_id;

  if v_channel.type = 'SHARED_DM' then
    return (
      select '-infinity'::timestamptz from chat_channel_seats s
       where s.channel_id = p_channel_id and s.user_id = p_user_id
         and chat_seat_is_live(s.user_id, s.chapter_id));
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
     and chat_seat_is_live(s.user_id, s.chapter_id);
$$;

-- SHARED_FIRST_TEXTS in packages/validation/src/between-chapters.ts.
create function public.shared_first_texts()
returns integer language sql immutable set search_path = public, pg_temp as $$ select 3; $$;

-- How many more texts someone may send before the other person writes. Null once
-- they have, and when nobody is there to write back.
create function public.shared_texts_left(p_channel_id uuid, p_user_id uuid)
returns integer language sql stable security definer set search_path = public, pg_temp as $$
  select case when exists (
           select 1 from chat_channel_seats o
            where o.channel_id = p_channel_id and o.user_id <> p_user_id
              and o.wrote_at is null and chat_seat_is_live(o.user_id, o.chapter_id))
         then greatest(0, shared_first_texts() - (
           select count(*) from chat_messages m
            where m.channel_id = p_channel_id and m.sender_id = p_user_id))::integer end;
$$;

drop function public.chat_shared_seats(uuid, uuid, uuid[]);
create function public.chat_shared_seats(p_user_id uuid, p_chapter_id uuid, p_channel_ids uuid[] default null)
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
     and chat_seat_is_live(s.user_id, s.chapter_id);
$$;

-- 4. Starting and writing -------------------------------------------------------

-- Whether someone has any reason to know a conversation is there: they opened
-- it, or something in it is from someone they haven't blocked.
create function public.shared_dm_shown(p_channel_id uuid, p_user_id uuid)
returns boolean language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_blocked uuid[] := shared_blocked_user_ids(p_user_id);
begin
  return exists (
    select 1 from chat_channel_seats s
     where s.channel_id = p_channel_id and s.user_id = p_user_id
       and (s.opened_at is not null
            or exists (select 1 from chat_messages m
                        where m.channel_id = p_channel_id
                          and (m.sender_id = any (v_blocked)) is not true)));
end;
$$;

-- The caller's own state is refused before the other person is looked at, so
-- those answers say nothing about them. A conversation they have no reason to
-- know of is passed over and asked for like a new one: its id would tell them the
-- other person opened it, and would let them write after losing the job that let
-- them.
create function public.start_shared_dm(
  p_user_id uuid, p_chapter_id uuid, p_target uuid, p_target_chapter uuid,
  p_daily_limit integer, p_min_hours integer
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_mine text := p_user_id || '@' || p_chapter_id;
  v_theirs text := p_target || '@' || p_target_chapter;
  v_pair text := least(v_mine collate "C", v_theirs) || '|' || greatest(v_mine collate "C", v_theirs);
  v_state text;
  v_id uuid;
begin
  if v_pair is null or p_user_id = p_target or not chat_seat_is_live(p_user_id, p_chapter_id) then
    return jsonb_build_object('refused', 'not_found');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('start_shared:' || p_user_id, 0));

  select c.id into v_id from chat_channels c where c.type = 'SHARED_DM' and c.seat_pair = v_pair;
  if v_id is null or not shared_dm_shown(v_id, p_user_id) then
    v_state := shared_finder_state(p_chapter_id, p_user_id);
    if v_state <> 'open' then
      return jsonb_build_object('refused', case
        when v_state = 'unchecked' then 'unchecked'
        when shared_chat_stopped(p_user_id) then 'stopped'
        else 'not_found' end);
    end if;
    if exists (select 1 from members m where m.user_id = p_user_id and m.chapter_id = p_chapter_id
                  and m.created_at > now() - make_interval(hours => p_min_hours)) then
      return jsonb_build_object('refused', 'too_new');
    end if;
    if (select count(*) from chat_channels c
         where c.type = 'SHARED_DM' and c.created_by = p_user_id
           and c.created_at > now() - interval '24 hours') >= p_daily_limit then
      return jsonb_build_object('refused', 'daily_limit');
    end if;
    if chat_reach(p_user_id, p_chapter_id, p_target, p_target_chapter) <> 'open' then
      return jsonb_build_object('refused', 'not_found');
    end if;

    insert into chat_channels (name, type, seat_pair, created_by)
    values ('shared-dm', 'SHARED_DM', v_pair, p_user_id)
    on conflict (seat_pair) where type = 'SHARED_DM' do nothing
    returning id into v_id;
    if v_id is not null then
      insert into chat_channel_seats (channel_id, user_id, chapter_id, opened_at)
      values (v_id, p_user_id, p_chapter_id, now()), (v_id, p_target, p_target_chapter, null);
      return jsonb_build_object('channel_id', v_id, 'created', true);
    end if;
    -- The other person started it at the same moment.
    select c.id into v_id from chat_channels c where c.type = 'SHARED_DM' and c.seat_pair = v_pair;
  end if;

  update chat_channel_seats set opened_at = now()
   where channel_id = v_id and user_id = p_user_id and opened_at is null;
  update channel_read_receipts set hidden_at = null
   where channel_id = v_id and user_id = p_user_id and hidden_at is not null;
  return jsonb_build_object('channel_id', v_id, 'created', false);
end;
$$;

-- Until the other person writes: text, and only so many. The first words ask
-- reach again, or an empty conversation opened while someone was an officer
-- would let them start it later as an alum. A retry of a message that landed goes
-- on to the unique index, which the API answers with the first one. It is looked
-- for after the lock, so one still being written counts too.
create function public.chat_messages_first_texts()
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

  if v_other.wrote_at is null then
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
create trigger chat_messages_first_texts before insert on public.chat_messages
  for each row when (new.kind <> 'imported')
  execute function public.chat_messages_first_texts();

-- 5. The list, the card and hiding ----------------------------------------------

-- `title` is null once they are out, and `closed` means nobody is there to read
-- it. `they_wrote` is whether there is anything of theirs to report. A hidden one
-- comes back marked, so a link to it still opens.
create function public.shared_dms(p_chapter_id uuid, p_user_id uuid)
returns table (
  channel_id uuid, started_at timestamptz, user_id uuid, name text, avatar_url text,
  chapter_id uuid, chapter_name text, chapter_kind text, branding jsonb, title text,
  closed boolean, texts_left integer, they_wrote boolean, hidden boolean,
  unread_count bigint, mention_count bigint, last_read_at timestamptz, first_unread_at timestamptz,
  latest jsonb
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
         said.latest
    from mine
   cross join viewer v
    left join others o on o.channel_id = mine.channel_id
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

-- One person's card: someone the viewer can write to now, or the other person
-- in a conversation the viewer has, speaking for that chapter. No row is the
-- same 404 as someone who isn't there, so it never says that a person is in a
-- chapter the viewer hasn't met them from.
create function public.person_between_chapters(
  p_viewer uuid, p_viewer_chapter uuid, p_person uuid, p_chapter uuid
) returns table (user_id uuid, name text, avatar_url text, class_year integer, bio text, title text,
                 chapter_id uuid, chapter_name text, chapter_kind text, branding jsonb,
                 channel_id uuid, blocked boolean)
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
  )
  select u.id, u.display_name, u.avatar_url, u.graduation_year, u.bio,
         shared_title(u.id, c.id, array(
           select j.role_id from council_job_roles(array[c.id], council_jobs()) j)),
         c.id, c.name, c.kind, c.branding,
         (select had.channel_id from had),
         u.id = any (shared_blocked_user_ids(p_viewer))
    from users u
    join chapters c on c.id = p_chapter
   where u.id = p_person
     and (exists (select 1 from had)
          or chat_reach(p_viewer, p_viewer_chapter, p_person, p_chapter) = 'open');
$$;

create or replace function public.hide_direct_message(p_channel_id uuid, p_chapter_id uuid, p_user_id uuid)
returns setof channel_read_receipts language sql set search_path = public, pg_temp as $$
  insert into channel_read_receipts (channel_id, user_id, last_read_at, hidden_at)
  select c.id, p_user_id, now(), now()
    from chat_channels c
   where c.id = p_channel_id
     and ((c.chapter_id = p_chapter_id and c.type = 'DM')
       or (c.type = 'SHARED_DM' and exists (
         select 1 from chat_channel_seats s
          where s.channel_id = c.id and s.user_id = p_user_id and s.chapter_id = p_chapter_id)))
  on conflict (channel_id, user_id) do update
     set last_read_at = greatest(channel_read_receipts.last_read_at, excluded.last_read_at),
         hidden_at = excluded.hidden_at
  returning *;
$$;

-- 6. Reports, and a deleted account ---------------------------------------------

-- A report on a person, from the conversation's menu. The last 10 messages are
-- copied in the same step, so a delete can't empty it. Null is no seat.
create function public.report_shared_person(
  p_reporter uuid, p_chapter_id uuid, p_channel_id uuid, p_person uuid, p_reason text, p_details text
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_id uuid;
  v_messages jsonb;
  v_files jsonb;
begin
  if p_person = p_reporter or not exists (
    select 1 from chat_channel_people(p_channel_id, p_reporter) s
      join chat_channels c on c.id = p_channel_id and c.type = 'SHARED_DM'
     where s.user_id = p_reporter and s.chapter_id = p_chapter_id) then
    return null;
  end if;
  with said as (
    select m.* from chat_messages m
     where m.channel_id = p_channel_id and m.sender_id = p_person and not m.is_deleted
     order by m.created_at desc, m.id desc limit 10
  )
  select (select jsonb_agg(jsonb_build_object('id', s.id, 'content', s.content, 'kind', s.kind,
                                              'created_at', s.created_at) order by s.created_at, s.id) from said s),
         (select coalesce(jsonb_agg(jsonb_build_object('message_id', a.message_id, 'bucket', a.bucket,
                   'storage_path', a.storage_path, 'filename', a.filename, 'content_type', a.content_type,
                   'byte_size', a.byte_size) order by a.created_at), '[]')
            from chat_message_attachments a where a.message_id in (select s.id from said s))
    into v_messages, v_files;
  if v_messages is null then return jsonb_build_object('refused', 'nothing_said'); end if;

  insert into chat_message_reports (channel_id, reporter_user_id, reporter_chapter_id, reported_sender_id,
    reported_chapter_id, reported_messages, reported_attachments, reason, details, mail_due_at)
  select p_channel_id, p_reporter, p_chapter_id, p_person,
         (select s.chapter_id from chat_channel_seats s where s.channel_id = p_channel_id and s.user_id = p_person),
         v_messages, v_files, p_reason, p_details, now()
  on conflict (reporter_user_id, channel_id, reported_sender_id)
    where status = 'open' and reported_messages is not null do nothing
  returning id into v_id;
  if v_id is not null then return jsonb_build_object('id', v_id, 'created', true); end if;
  select r.id into v_id from chat_message_reports r
   where r.reporter_user_id = p_reporter and r.channel_id = p_channel_id
     and r.reported_sender_id = p_person and r.status = 'open' and r.reported_messages is not null;
  return jsonb_build_object('id', v_id, 'created', false);
end;
$$;

create or replace function public.users_leave_shared_chat()
returns trigger language plpgsql security invoker set search_path = public, pg_temp as $$
begin
  delete from public.user_blocks where blocker_user_id = new.id;
  delete from public.chat_shared_stops where user_id = new.id;
  delete from public.chat_channel_seats where user_id = new.id;
  update public.chat_messages set from_chapter_id = null
   where sender_id = new.id and from_chapter_id is not null;
  return null;
end;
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
        from council_job_roles(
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

-- What Frapp's team reads, newest first, or the one named by `p_id`. Nobody
-- handles a report about themselves, or on a message they reported, so those
-- aren't here at all. A report on a conversation has `messages` and no `words`.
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
        join users reporter on reporter.id = r.reporter_user_id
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
         and r.reporter_user_id <> p_reviewer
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

-- 7. Who may call what ----------------------------------------------------------

-- `service_role` holds every new function by default, so it is taken off too and
-- given back only what the API calls. `check_school_chapter` is run by hand.
revoke all on function
  public.chapters_leave_shared_seats(),
  public.chapter_officers(uuid[], text[], uuid),
  public.council_managers(uuid[], uuid),
  public.chapters_checked_at(uuid[]),
  public.chapter_active_schools(uuid),
  public.chapter_checked_schools(uuid),
  public.check_school_chapter(uuid, uuid, text, text, text, uuid),
  public.shared_chat_stopped(uuid),
  public.chat_can_be_reached(uuid),
  public.shared_finder_state(uuid, uuid),
  public.chat_reach_people(uuid, uuid, uuid, uuid),
  public.chat_reach(uuid, uuid, uuid, uuid),
  public.find_people_between_chapters(uuid, uuid, text, uuid, integer),
  public.find_chapters_between(uuid, uuid, uuid),
  public.shared_title(uuid, uuid, uuid[]),
  public.chat_seat_is_live(uuid, uuid),
  public.shared_first_texts(),
  public.shared_texts_left(uuid, uuid),
  public.chat_shared_seats(uuid, uuid, uuid[]),
  public.shared_dm_shown(uuid, uuid),
  public.start_shared_dm(uuid, uuid, uuid, uuid, integer, integer),
  public.chat_messages_first_texts(),
  public.shared_dms(uuid, uuid),
  public.person_between_chapters(uuid, uuid, uuid, uuid),
  public.report_shared_person(uuid, uuid, uuid, uuid, text, text)
  from public, anon, authenticated, service_role;
grant execute on function
  public.shared_finder_state(uuid, uuid),
  public.find_people_between_chapters(uuid, uuid, text, uuid, integer),
  public.find_chapters_between(uuid, uuid, uuid),
  public.chat_shared_seats(uuid, uuid, uuid[]),
  public.start_shared_dm(uuid, uuid, uuid, uuid, integer, integer),
  public.shared_dms(uuid, uuid),
  public.person_between_chapters(uuid, uuid, uuid, uuid),
  public.report_shared_person(uuid, uuid, uuid, uuid, text, text)
  to service_role;
