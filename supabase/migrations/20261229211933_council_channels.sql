-- A council's job channels, and what messages between chapters need under
-- them (#9340, spec/behavior/chat/between-chapters.md).
--
-- A council gets one channel for each job in COUNCIL_JOBS and one for
-- announcements. The council owns them. Who is in one is worked out on every
-- read from the jobs people do and never stored, so an election changes it
-- with nothing to update.
--
--   1. The two channel types, and the trigger that makes the channels.
--   2. The day a chapter's current access began. It sees nothing from before.
--   3. Reports to Frapp, blocks on a person, and stops.
--   4. The chapter a message speaks for.
--   5. Who has a seat, and the one rule for who reads any channel.
--   6. What a signed-in client reads itself.
--   7. Live signals.
--   8. The list, the people, and threads.
--   9. Blocks and reports, read.
--  10. A deleted account.
--  11. The functions that answer for one chapter leave these channels out.
--  12. Who may call what.
--  13. Presence: nobody learns who has one of these channels open.
--  14. The channels of the councils already approved.
--
-- Everything that names a chapter in `p_chapter_id` answers only for a seat
-- that speaks for that chapter. One person can hold seats through two
-- chapters, and a conversation shows in the Chat of just one of them.
--
-- Promotion: before the API that calls the new functions. The API running
-- until then finds no row of the new types in the lists it reads, and refuses
-- one asked for by id. It writes data: a date on each accepted council link,
-- and twelve channels for each approved council. Check:
--   select count(*) from chat_channels where type in ('COUNCIL_JOB', 'COUNCIL_ANNOUNCEMENTS');
--     -- 12 x select count(*) from chapters where kind = 'council' and council_verified_at is not null;
--   select qual like '%can_see_chat_presence%' from pg_policies
--    where policyname = 'realtime_messages_scoped_select';  -- true
-- Only people on beta have a seat until this is promoted: the test is
-- `can_open_shared_chat`. Drop it from `council_channel_seats` in a release
-- after the one that moves stable, or people get messages on an app with
-- nowhere to show them.
--
-- Rollback: a forward migration, once no deployed API calls the new functions.
-- It restores each function of 11 and `chat_channel_readable_by`,
-- `can_read_chat_message`, `chat_viewer_has_blocked`,
-- `realtime_notify_chat_messages` and `realtime_notify_chat_actions` from the
-- migration that last made it before this one, and the policy from
-- 20261223155246_bid_votes.sql. It then deletes the channels of the two types
-- (their messages go with them) and puts the type check back. Leave
-- `chat_message_reports.chapter_id` nullable while a report to Frapp exists.

set local lock_timeout = '5s';

-- 1. Channels --------------------------------------------------------------------

-- COUNCIL_JOBS (packages/validation/src/council-officers.ts) in lower case,
-- which is how `chapter_council_roles.label` keeps a job.
create or replace function public.council_jobs()
returns text[]
language sql
immutable
set search_path = public, pg_temp
as $$
  select array[
    'exec board', 'president', 'vice president', 'treasurer', 'secretary',
    'risk manager', 'social chair', 'recruitment chair', 'philanthropy chair',
    'scholarship chair', 'new member educator'
  ];
$$;

alter table public.chat_channels
  add column if not exists council_job text,
  drop constraint if exists chat_channels_type_check,
  add constraint chat_channels_type_check
    check (type in (
      'PUBLIC', 'PRIVATE', 'ROLE_GATED', 'DM', 'GROUP_DM',
      'COUNCIL_JOB', 'COUNCIL_ANNOUNCEMENTS'
    )),
  add constraint chat_channels_council_job_check
    check (
      (type = 'COUNCIL_JOB') = (council_job is not null)
      and (council_job is null or council_job = any (public.council_jobs()))
    ),
  -- Nobody files, archives, locks or dresses one up, and a stored member list
  -- would be a second answer to who is in it.
  add constraint chat_channels_council_fixed
    check (
      type not in ('COUNCIL_JOB', 'COUNCIL_ANNOUNCEMENTS')
      or (
        member_ids is null
        and category_id is null
        and archived_at is null
        and not is_default
        and not is_audit_log
        and not is_read_only
        and background is null
        and background_message_id is null
      )
    );

comment on column public.chat_channels.council_job is
  'The job a COUNCIL_JOB channel is for, one of `council_jobs()`. Null on every other type.';

create unique index if not exists chat_channels_council_job_key
  on public.chat_channels (chapter_id, council_job)
  where type = 'COUNCIL_JOB';
create unique index if not exists chat_channels_council_announcements_key
  on public.chat_channels (chapter_id)
  where type = 'COUNCIL_ANNOUNCEMENTS';

-- The one test for a channel between chapters.
create or replace function public.chat_channel_between_chapters(
  p_channel public.chat_channels
)
returns boolean
language sql
immutable
set search_path = public, pg_temp
as $$
  select coalesce(
    (p_channel).type in ('COUNCIL_JOB', 'COUNCIL_ANNOUNCEMENTS'),
    false
  );
$$;

-- The names are the people in each: `presidents`, `secretaries`. An exec board
-- is already several people.
create or replace function public.create_council_channels(p_council_id uuid)
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  insert into chat_channels (chapter_id, name, type, council_job)
  select c.id, made.name, made.type, made.job
    from chapters c
   cross join (
     select replace(
              case
                when j = 'exec board' then j
                when j like '%y' then left(j, -1) || 'ies'
                else j || 's'
              end,
              ' ', '-'
            ) as name,
            'COUNCIL_JOB' as type,
            j as job
       from unnest(council_jobs()) as j
     union all
     select 'announcements', 'COUNCIL_ANNOUNCEMENTS', null
   ) as made
   where c.id = p_council_id
     and c.kind = 'council'
     and c.council_verified_at is not null
  on conflict do nothing;
$$;

create or replace function public.chapters_create_council_channels()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform create_council_channels(new.id);
  return null;
end;
$$;

drop trigger if exists chapters_create_council_channels on public.chapters;
create trigger chapters_create_council_channels
  after insert or update of council_verified_at on public.chapters
  for each row
  when (new.kind = 'council' and new.council_verified_at is not null)
  execute function public.chapters_create_council_channels();

-- 2. When a chapter's current access began ---------------------------------------

alter table public.council_chapters
  add column if not exists chat_since timestamptz;

comment on column public.council_chapters.chat_since is
  'When the link was last accepted. The chapter''s people read nothing older in the council''s channels: the others may have been talking about it. Null unless accepted.';

-- A trigger, because three functions write `status`.
create or replace function public.council_chapters_date_access()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.status <> 'accepted' then
    new.chat_since := null;
  elsif tg_op = 'INSERT' or old.status <> 'accepted' then
    new.chat_since := now();
  end if;
  return new;
end;
$$;

drop trigger if exists council_chapters_date_access on public.council_chapters;
create trigger council_chapters_date_access
  before insert or update of status on public.council_chapters
  for each row
  execute function public.council_chapters_date_access();

-- Nothing was said in these channels before they existed, so now is right for
-- a link accepted long ago.
update public.council_chapters
   set chat_since = now()
 where status = 'accepted'
   and chat_since is null;

-- A missing date would read as "sees everything", so it can't be stored.
alter table public.council_chapters
  add constraint council_chapters_chat_since_check
    check ((status = 'accepted') = (chat_since is not null));

-- 3. Reports, blocks and stops ---------------------------------------------------

alter table public.chat_message_reports
  alter column chapter_id drop not null,
  add column if not exists reporter_chapter_id uuid
    references public.chapters(id) on delete set null,
  add column if not exists reported_chapter_id uuid
    references public.chapters(id) on delete set null,
  add column if not exists mail_due_at timestamptz,
  add column if not exists mail_attempts smallint not null default 0,
  add constraint chat_message_reports_frapp_only
    check (
      chapter_id is null
      or (
        reporter_chapter_id is null
        and reported_chapter_id is null
        and mail_due_at is null
      )
    );

comment on column public.chat_message_reports.chapter_id is
  'The chapter whose officers read the report. Null is a report from a conversation between chapters, which only Frapp''s team reads.';
comment on column public.chat_message_reports.reporter_chapter_id is
  'Who the reporter spoke for. Only on a report to Frapp.';
comment on column public.chat_message_reports.reported_chapter_id is
  'Who the reported message spoke for. Only on a report to Frapp.';

create index if not exists idx_chat_message_reports_frapp
  on public.chat_message_reports (status, created_at desc)
  where chapter_id is null;
create index if not exists idx_chat_message_reports_frapp_evidence
  on public.chat_message_reports (id)
  where chapter_id is null
    and evidence_released_at is null
    and reported_attachments <> '[]';
create index if not exists idx_chat_message_reports_mail_due
  on public.chat_message_reports (mail_due_at)
  where mail_due_at is not null;
create index if not exists idx_chat_message_reports_reporter_chapter
  on public.chat_message_reports (reporter_chapter_id)
  where reporter_chapter_id is not null;
create index if not exists idx_chat_message_reports_reported_chapter
  on public.chat_message_reports (reported_chapter_id)
  where reported_chapter_id is not null;

-- A block on a person, in every conversation between chapters.
-- `chat_member_blocks` holds the ones made inside a chapter.
create table if not exists public.user_blocks (
  blocker_user_id uuid not null references public.users(id) on delete cascade,
  blocked_user_id uuid not null references public.users(id) on delete cascade,
  chapter_id uuid references public.chapters(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (blocker_user_id, blocked_user_id),
  constraint user_blocks_not_self
    check (blocker_user_id <> blocked_user_id),
  constraint user_blocks_not_system
    check (blocked_user_id <> '00000000-0000-0000-0000-000000000000')
);

comment on column public.user_blocks.chapter_id is
  'Who the blocked person spoke for then, so the list of blocks can say which one this is.';

create index if not exists idx_user_blocks_blocked
  on public.user_blocks (blocked_user_id);
create index if not exists idx_user_blocks_chapter
  on public.user_blocks (chapter_id)
  where chapter_id is not null;

-- Frapp's team stopped this person from writing to other chapters. Stopping
-- again overwrites the row and lifting deletes it.
create table if not exists public.chat_shared_stops (
  user_id uuid primary key references public.users(id) on delete cascade,
  until timestamptz,
  stopped_by uuid references public.users(id) on delete set null,
  report_id uuid references public.chat_message_reports(id) on delete set null,
  created_at timestamptz not null default now()
);

comment on column public.chat_shared_stops.until is
  'When it ends by itself. Null is until the team lifts it.';

create index if not exists idx_chat_shared_stops_stopped_by
  on public.chat_shared_stops (stopped_by);
create index if not exists idx_chat_shared_stops_report
  on public.chat_shared_stops (report_id);

alter table public.user_blocks enable row level security;
alter table public.chat_shared_stops enable row level security;
revoke all on table public.user_blocks, public.chat_shared_stops
  from anon, authenticated;

-- An app that hasn't updated has no screen for these conversations, and the
-- release ring belongs to the person and not to the build. The phone says so
-- each time it registers, as it does for `draws_chat_pushes`.
alter table public.push_tokens
  add column if not exists opens_shared_chats boolean not null default false;

comment on column public.push_tokens.opens_shared_chats is
  'This phone''s app can open a conversation between chapters. Without it a push about one would open on nothing, so none is sent.';

-- 4. The chapter a message speaks for --------------------------------------------

alter table public.chat_messages
  add column if not exists from_chapter_id uuid
    references public.chapters(id) on delete set null;

comment on column public.chat_messages.from_chapter_id is
  'The chapter or council on the sender''s tag, in a channel between chapters. Null in every other channel, and once the account or the chapter is deleted.';

create index if not exists idx_chat_messages_from_chapter
  on public.chat_messages (from_chapter_id)
  where from_chapter_id is not null;

-- 5. Who has a seat --------------------------------------------------------------

-- Whether this person's app has the screens for it. Only while it is on beta.
create or replace function public.can_open_shared_chat(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(r.own_ring, r.default_ring) = 'beta'
    from release_ring_of(p_user_id) as r;
$$;

-- One row for each person in each channel. `job` null is announcements, which
-- anyone doing any job is in. `p_job` null asks for every channel.
--
-- `p_user_id` null asks for EVERYONE, so a caller holding one person's id must
-- also compare `user_id` with it: an id that turned out null would otherwise
-- answer with somebody else's seat.
--
-- plpgsql, so its plans are kept. A `language sql` function with a `set` is
-- planned again on every call, and this runs for each message a client reads.
create or replace function public.council_channel_seats(
  p_council_ids uuid[],
  p_job text default null,
  p_user_id uuid default null
)
returns table (
  council_id uuid,
  job text,
  user_id uuid,
  chapter_id uuid,
  since timestamptz
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
#variable_conflict use_column
declare
  v_councils uuid[];
  v_chapters uuid[];
  v_jobs text[] := case when p_job is null then council_jobs() else array[p_job] end;
begin
  select array_agg(c.id)
    into v_councils
    from chapters c
   where c.id = any (p_council_ids)
     and c.kind = 'council'
     and c.council_verified_at is not null;

  select array_agg(distinct cc.chapter_id)
    into v_chapters
    from council_chapters cc
   where cc.council_id = any (v_councils)
     and cc.status = 'accepted'
     and (
       p_user_id is null
       or exists (
         select 1
           from members m
          where m.user_id = p_user_id
            and m.chapter_id = cc.chapter_id
       )
     );

  return query
  with held as materialized (
    select m.user_id, m.chapter_id, m.created_at, lower(v) as role_id,
           count(*) over (partition by m.chapter_id, lower(v)) as holders
      from members m
     cross join unnest(m.role_ids) as v
     where m.chapter_id = any (v_chapters || v_councils)
  ), does as materialized (
    -- A chapter matches its own roles to jobs, so one careless match could
    -- seat all of it: a role matched to more than 3 jobs, or held by more than
    -- 10 people (below), seats nobody.
    select j.chapter_id, j.label as job, j.role_id::text as role_id
      from council_job_roles(v_chapters, v_jobs) as j
     where j.role_id is not null
       and (
         select count(*)
           from chapter_council_roles h
          where h.chapter_id = j.chapter_id
            and j.role_id = any (h.role_ids)
            and h.label = any (council_jobs())
       ) <= 3
  ), may as materialized (
    select h.user_id, h.chapter_id, h.created_at,
           bool_or(r.permissions && '{*,members:view}') as reads,
           bool_or(r.permissions && '{*,council:chapters_manage}') as runs_council,
           coalesce(bool_or(r.system_key in ('NEW_MEMBER', 'ALUMNI')), false) as left_out
      from held h
      join roles r
        on r.chapter_id = h.chapter_id
       and r.id::text = h.role_id
     where p_user_id is null
        or h.user_id = p_user_id
     group by 1, 2, 3
  ), seated as (
    select p.chapter_id as council_id, a.key as job, p.user_id, p.chapter_id,
           null::timestamptz as since, 0 as side, p.created_at
      from may p
     cross join unnest(v_jobs) as a(key)
     where p.chapter_id = any (v_councils)
       and p.reads
       and p.runs_council
    union all
    select cc.council_id, d.job, p.user_id, p.chapter_id, cc.chat_since, 1, p.created_at
      from may p
      join held h
        on h.user_id = p.user_id
       and h.chapter_id = p.chapter_id
       and h.holders <= 10
      join does d
        on d.chapter_id = h.chapter_id
       and d.role_id = h.role_id
      join council_chapters cc
        on cc.chapter_id = p.chapter_id
       and cc.council_id = any (v_councils)
       and cc.status = 'accepted'
     where p.reads
       and not p.left_out
  ), one_seat as (
    -- The council's if they have one, else the chapter they joined first.
    select distinct on (e.council_id, e.job, e.user_id) e.*
      from (
        select s.* from seated s
        union all
        select s.council_id, null, s.user_id, s.chapter_id, s.since, s.side, s.created_at
          from seated s
         where p_job is null
      ) as e
     order by e.council_id, e.job, e.user_id, e.side, e.created_at, e.chapter_id
  ), present as materialized (
    select u.id
      from users u
     where u.id in (select o.user_id from one_seat o)
       and u.deleted_at is null
       and can_open_shared_chat(u.id)
  )
  select o.council_id, o.job, o.user_id, o.chapter_id, o.since
    from one_seat o
    join present on present.id = o.user_id;
end;
$$;

-- Whether a member may read a channel of their own chapter.
create or replace function public.chat_channel_open_to_member(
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
      -- in this chapter, where `*` grants everything.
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

-- The one rule for who reads a channel: the time a person may read it from.
-- '-infinity' is all of it and null is none. plpgsql for the reason above.
create or replace function public.chat_channel_readable_from(
  p_channel_id uuid,
  p_user_id uuid
)
returns timestamptz
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_channel chat_channels;
begin
  select * into v_channel from chat_channels where id = p_channel_id;

  if chat_channel_between_chapters(v_channel) then
    return (
      select coalesce(s.since, '-infinity')
        from council_channel_seats(
               array[v_channel.chapter_id], v_channel.council_job, p_user_id
             ) as s
       where s.user_id = p_user_id
         and s.job is not distinct from v_channel.council_job
    );
  end if;

  if chat_channel_open_to_member(p_channel_id, p_user_id) then
    return '-infinity';
  end if;
  return null;
end;
$$;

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
  select chat_channel_readable_from(p_channel_id, p_user_id) is not null;
$$;

-- Everyone who may read a channel of any type, the chapter each speaks for in
-- it, and from when. Null `p_user_id` is everyone, as in the seats.
create or replace function public.chat_channel_people(
  p_channel_id uuid,
  p_user_id uuid default null
)
returns table (user_id uuid, chapter_id uuid, since timestamptz)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select m.user_id, c.chapter_id, null::timestamptz
    from chat_channels c
    join members m on m.chapter_id = c.chapter_id
   where c.id = p_channel_id
     and not chat_channel_between_chapters(c)
     and (p_user_id is null or m.user_id = p_user_id)
     and chat_channel_open_to_member(c.id, m.user_id)
  union all
  select s.user_id, s.chapter_id, s.since
    from chat_channels c
   cross join lateral council_channel_seats(
                        array[c.chapter_id], c.council_job, p_user_id
                      ) as s
   where c.id = p_channel_id
     and chat_channel_between_chapters(c)
     and s.job is not distinct from c.council_job;
$$;

-- What the API opens a conversation with: one person's seats that speak for
-- one chapter. No row is a 404.
create or replace function public.chat_shared_seats(
  p_user_id uuid,
  p_chapter_id uuid,
  p_channel_ids uuid[] default null
)
returns table (
  channel jsonb,
  since timestamptz,
  council boolean,
  stopped boolean
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select to_jsonb(c),
         s.since,
         s.chapter_id = c.chapter_id,
         exists (
           select 1
             from chat_shared_stops t
            where t.user_id = p_user_id
              and (t.until is null or t.until > now())
         )
    from council_channel_seats(
           case
             when p_channel_ids is null then array(
               select p_chapter_id
               union
               select cc.council_id
                 from council_chapters cc
                where cc.chapter_id = p_chapter_id
                  and cc.status = 'accepted'
             )
             else array(
               select distinct x.chapter_id
                 from chat_channels x
                where x.id = any (p_channel_ids)
                  and chat_channel_between_chapters(x)
             )
           end,
           null,
           p_user_id
         ) as s
    join chat_channels c
      on c.chapter_id = s.council_id
     and chat_channel_between_chapters(c)
     and c.council_job is not distinct from s.job
   where s.user_id = p_user_id
     and s.chapter_id = p_chapter_id
     and (p_channel_ids is null or c.id = any (p_channel_ids));
$$;

-- Everyone a person blocked, here or inside any chapter. A block made in a
-- chapter would otherwise be undone by writing from another one.
create or replace function public.shared_blocked_user_ids(p_user_id uuid)
returns uuid[]
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select array(
    select b.blocked_user_id
      from user_blocks b
     where b.blocker_user_id = p_user_id
    union
    select b.blocked_user_id
      from chat_member_blocks b
     where b.blocker_user_id = p_user_id
  );
$$;

-- The other way round, for push: which of these people blocked this sender.
create or replace function public.shared_blockers_among(
  p_blocked_user_id uuid,
  p_candidates uuid[]
)
returns uuid[]
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select array(
    select b.blocker_user_id
      from user_blocks b
     where b.blocked_user_id = p_blocked_user_id
       and b.blocker_user_id = any (p_candidates)
    union
    select b.blocker_user_id
      from chat_member_blocks b
     where b.blocked_user_id = p_blocked_user_id
       and b.blocker_user_id = any (p_candidates)
  );
$$;

-- 6. What a signed-in client reads itself ----------------------------------------

-- A reply is read with its thread, so it goes by when the thread began: a new
-- reply in a thread from before a chapter joined would show that thread.
create or replace function public.can_read_chat_message(p_message_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  return exists (
    select 1
      from chat_messages m
     where m.id = p_message_id
       and coalesce(
             (select root.created_at from chat_messages root where root.id = m.thread_root_id),
             m.created_at
           ) >= chat_channel_readable_from(
                  m.channel_id,
                  (select u.id from users u where u.supabase_auth_id = auth.uid())
                )
  );
end;
$$;

create or replace function public.chat_viewer_has_blocked(
  p_actor uuid,
  p_message_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  -- The read check sits in the select list so it runs only for the row a block
  -- matched. As a filter the planner may run it before the blocks are read.
  select coalesce((
    select can_read_chat_message(m.id)
      from chat_messages m
      join chat_channels c on c.id = m.channel_id
      join users u on u.supabase_auth_id = auth.uid()
     where m.id = p_message_id
       and case
             when chat_channel_between_chapters(c) then
               p_actor = any (shared_blocked_user_ids(u.id))
             else exists (
               select 1
                 from chat_member_blocks b
                where b.chapter_id = c.chapter_id
                  and b.blocker_user_id = u.id
                  and b.blocked_user_id = p_actor
             )
           end
  ), false);
$$;

-- Whether a client may be told who has a channel open. Between chapters never,
-- though it still tells the server that it does: push skips whoever is looking.
create or replace function public.can_see_chat_presence(p_channel_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select can_read_chat_channel(p_channel_id)
     and exists (
       select 1
         from chat_channels c
        where c.id = p_channel_id
          and not chat_channel_between_chapters(c)
     );
$$;

-- 7. Live signals ----------------------------------------------------------------

-- One signal a person for each channel a statement touched, holding only the
-- rows that person may read. Past 50 rows it says only that the channel changed
-- (`rows` is null) and the app reads again.
create or replace function public.realtime_notify_chat_messages()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  begin
    perform realtime.send(
      jsonb_build_object('op', tg_op, 'channel_id', s.channel_id, 'rows', s.rows),
      'message',
      'inbox:' || s.user_id::text,
      true
    )
    from (
      with touched as materialized (
        select c.*,
               coalesce(
                 (select root.created_at from public.chat_messages root where root.id = c.thread_root_id),
                 c.created_at
               ) as began
          from changed c
         where c.kind <> 'imported'
      ), people as materialized (
        select ch.channel_id, p.user_id, p.since
          from (select distinct t.channel_id from touched t) as ch
         cross join lateral public.chat_channel_people(ch.channel_id) as p
      ), told as (
        -- Built once for each start date, not once for each person.
        select t.channel_id,
               d.since,
               case when count(*) <= 50 then
                 jsonb_agg(jsonb_build_object(
                   'id', t.id,
                   'client_message_id', t.client_message_id,
                   'sender_id', t.sender_id,
                   'thread_root_id', t.thread_root_id,
                   'is_deleted', t.is_deleted,
                   'deleted_at', t.deleted_at,
                   'edited_at', t.edited_at
                 ) order by t.created_at, t.id)
               end as rows
          from touched t
          join (select distinct p.channel_id, p.since from people p) as d
            on d.channel_id = t.channel_id
           and (d.since is null or t.began >= d.since)
         group by t.channel_id, d.since
      )
      select p.user_id, t.channel_id, t.rows
        from told t
        join people p
          on p.channel_id = t.channel_id
         and p.since is not distinct from t.since
    ) s;
  exception when others then
    -- Swallowed so a signal can never fail a send, logged so it is seen
    -- (#978). Badges catch up on focus and on reconnect.
    raise warning 'ping trigger failed for chat_messages (topic=inbox:?): %', sqlerrm;
  end;
  return null;
end;
$$;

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
        select a.*, msg.channel_id, coalesce(root.created_at, msg.created_at) as began
          from changed a
          join public.chat_messages msg on msg.id = a.message_id
          left join public.chat_messages root on root.id = msg.thread_root_id
      ),
      -- Asked once per channel, however many rows the statement touched.
      readers as materialized (
        select ch.id as channel_id,
               p.user_id,
               p.since,
               case
                 when public.chat_channel_between_chapters(ch) then
                   public.shared_blocked_user_ids(p.user_id)
                 else array(
                   select b.blocked_user_id
                     from public.chat_member_blocks b
                    where b.chapter_id = ch.chapter_id
                      and b.blocker_user_id = p.user_id
                 )
               end as blocked
          from public.chat_channels ch
         cross join lateral public.chat_channel_people(ch.id) as p
         where ch.id in (select channel_id from acted)
      )
      select r.user_id,
             r.channel_id,
             case when count(*) <= 50 then
               jsonb_agg(
                 case when tg_op = 'DELETE'
                   then jsonb_build_object('id', a.id)
                   else to_jsonb(a) - array['channel_id', 'began']
                 end
                 order by a.created_at, a.id
               )
             end as rows
        from acted a
        join readers r
          on r.channel_id = a.channel_id
         and (r.since is null or a.began >= r.since)
       -- A removal names nobody, and must reach a reader who blocked the person
       -- after their app had the reaction.
       where tg_op = 'DELETE'
          or not (
            starts_with(a.action_type, 'reaction:')
            and a.user_id = any (r.blocked)
          )
       group by r.user_id, r.channel_id
    ) s;
  exception when others then
    raise warning 'ping trigger failed for chat_message_actions (topic=inbox:?): %', sqlerrm;
  end;
  return null;
end;
$$;

-- 8. The list, the people, and threads -------------------------------------------

-- What is new to one person in one of these channels, from the day they may
-- read. The skips are the ones `get_channel_unread_counts` makes.
create or replace function public.shared_channel_unread(
  p_channel_id uuid,
  p_user_id uuid,
  p_since timestamptz
)
returns table (
  unread_count bigint,
  mention_count bigint,
  last_read_at timestamptz,
  first_unread_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
#variable_conflict use_column
declare
  v_since timestamptz := coalesce(p_since, '-infinity');
  v_blocked uuid[] := shared_blocked_user_ids(p_user_id);
  v_read_at timestamptz;
begin
  select r.last_read_at
    into v_read_at
    from channel_read_receipts r
   where r.channel_id = p_channel_id
     and r.user_id = p_user_id;

  return query
  select said.unread, said.mentions + replies.mentions, v_read_at, said.first_at
    from (
      select count(*) as unread,
             count(*) filter (where p_user_id = any (m.mentions)) as mentions,
             min(m.created_at) as first_at
        from chat_messages m
       where m.channel_id = p_channel_id
         and m.thread_root_id is null
         and m.is_deleted = false
         and m.kind <> 'imported'
         and m.created_at > coalesce(v_read_at, '-infinity')
         and m.created_at >= v_since
         and m.sender_id is distinct from p_user_id
         and (m.sender_id = any (v_blocked)) is not true
    ) as said
   cross join (
      select count(*) as mentions
        from chat_messages t
        join chat_messages root on root.id = t.thread_root_id
        left join chat_thread_follows f
          on f.thread_root_id = t.thread_root_id
         and f.user_id = p_user_id
       where t.channel_id = p_channel_id
         and t.thread_root_id is not null
         and t.is_deleted = false
         and t.kind <> 'imported'
         and p_user_id = any (t.mentions)
         and root.created_at >= v_since
         and t.created_at > coalesce(greatest(v_read_at, f.last_read_at), '-infinity')
         and t.sender_id is distinct from p_user_id
         and (t.sender_id = any (v_blocked)) is not true
    ) as replies;
end;
$$;

-- The list, for one person in one chapter's or council's Chat. A job channel is
-- in it once two chapters have someone for the job, and announcements once one
-- has, because a council would otherwise start with a list of empty channels.
-- Something said that the person may read keeps one listed after that.
create or replace function public.shared_conversations(
  p_chapter_id uuid,
  p_user_id uuid
)
returns table (
  channel_id uuid,
  council_id uuid,
  council_name text,
  council_branding jsonb,
  type text,
  council_job text,
  name text,
  speaks_for_council boolean,
  since timestamptz,
  officers integer,
  council_officers integer,
  chapters integer,
  unread_count bigint,
  mention_count bigint,
  last_read_at timestamptz,
  first_unread_at timestamptz,
  latest jsonb
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with mine as materialized (
    select s.*, coalesce(s.since, '-infinity') as start
      from council_channel_seats(
             array(
               select p_chapter_id
               union
               select cc.council_id
                 from council_chapters cc
                where cc.chapter_id = p_chapter_id
                  and cc.status = 'accepted'
             ),
             null,
             p_user_id
           ) as s
     where s.user_id = p_user_id
       and s.chapter_id = p_chapter_id
  ), everyone as materialized (
    select s.council_id,
           s.job,
           count(*) filter (where s.chapter_id <> s.council_id) as officers,
           count(*) filter (where s.chapter_id = s.council_id) as council_officers,
           count(distinct s.chapter_id) filter (where s.chapter_id <> s.council_id) as chapters
      from council_channel_seats(
             array(select distinct m.council_id from mine m)
           ) as s
     group by 1, 2
  ), blocked as materialized (
    select shared_blocked_user_ids(p_user_id) as ids
  )
  select ch.id,
         ch.chapter_id,
         council.name,
         council.branding,
         ch.type,
         ch.council_job,
         ch.name,
         mine.chapter_id = ch.chapter_id,
         mine.since,
         e.officers::integer,
         e.council_officers::integer,
         e.chapters::integer,
         unread.unread_count,
         unread.mention_count,
         unread.last_read_at,
         unread.first_unread_at,
         said.latest
    from mine
    join chapters council on council.id = mine.council_id
    join chat_channels ch
      on ch.chapter_id = mine.council_id
     and chat_channel_between_chapters(ch)
     and ch.council_job is not distinct from mine.job
    join everyone e
      on e.council_id = mine.council_id
     and e.job is not distinct from mine.job
   cross join lateral shared_channel_unread(ch.id, p_user_id, mine.since) as unread
    left join lateral (
      select jsonb_build_object(
               'message_id', m.id,
               'sender_id', m.sender_id,
               -- The sender is in nobody else's roster, so no app could name them.
               'sender_name', sender.display_name,
               'from_chapter_id', m.from_chapter_id,
               'content', left(m.content, 500),
               'kind', m.kind,
               'created_at', m.created_at,
               'attachment_count', coalesce(m.metadata -> 'attachment_count', '0'),
               'has_gif', coalesce(jsonb_typeof(m.metadata -> 'gif') = 'object', false)
             ) as latest
        from chat_messages m
        left join users sender on sender.id = m.sender_id
       cross join blocked b
       where m.channel_id = ch.id
         and m.thread_root_id is null
         and m.is_deleted = false
         and m.created_at >= mine.start
         and (m.sender_id = any (b.ids)) is not true
       order by m.created_at desc, m.id desc
       limit 1
    ) as said on true
   where e.chapters >= case ch.type when 'COUNCIL_JOB' then 2 else 1 end
      or exists (
        select 1
          from chat_messages m
         where m.channel_id = ch.id
           and m.thread_root_id is null
           and m.is_deleted = false
           and m.created_at >= mine.start
      );
$$;

-- Who is in one, and whose words the viewer can still see though they left
-- (`here` false). Null for a viewer without a seat. Past senders come from the
-- last 1,000 messages, or the answer would grow with the channel.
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
    select j.role_id
      from channel c
     cross join lateral council_job_roles(
                          array(select distinct s.chapter_id from seated s where s.chapter_id <> c.chapter_id),
                          case when c.council_job is null then council_jobs() else array[c.council_job] end
                        ) as j
  ), everyone as (
    select s.user_id, s.chapter_id, true as here
      from seated s
    union all
    select distinct m.sender_id, m.from_chapter_id, false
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
                 'council', e.chapter_id is not distinct from c.chapter_id,
                 'title', case when e.here then (
                   select string_agg(r.name, ', ' order by r.display_order, r.name)
                     from members m
                     join roles r
                       on r.chapter_id = m.chapter_id
                      and r.id::text = any (lower(m.role_ids::text)::text[])
                    where m.user_id = e.user_id
                      and m.chapter_id = e.chapter_id
                      and case
                            when e.chapter_id = c.chapter_id then
                              r.permissions && '{*,council:chapters_manage}'
                            else r.id in (select j.role_id from jobs j)
                          end
                 ) end
               )
               order by u.display_name, u.id
             ), '[]')
        from everyone e
        join users u on u.id = e.user_id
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

-- How many replies in a thread are new to a member. Between chapters
-- `p_chapter_id` is the chapter they speak for, and a block made anywhere
-- counts.
create or replace function public.chat_thread_unread_count(
  p_thread_root_id uuid,
  p_user_id        uuid,
  p_chapter_id     uuid,
  p_last_read_at   timestamptz
)
returns bigint
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_root chat_messages;
  v_channel chat_channels;
  v_blocked uuid[];
begin
  select * into v_root from chat_messages where id = p_thread_root_id;
  select * into v_channel from chat_channels where id = v_root.channel_id;

  if chat_channel_between_chapters(v_channel) then
    if not exists (
      select 1
        from chat_channel_people(v_channel.id, p_user_id) as s
       where s.user_id = p_user_id
         and s.chapter_id = p_chapter_id
         and (s.since is null or v_root.created_at >= s.since)
    ) then
      return 0;
    end if;
    v_blocked := shared_blocked_user_ids(p_user_id);
  else
    v_blocked := array(
      select b.blocked_user_id
        from chat_member_blocks b
       where b.chapter_id = p_chapter_id
         and b.blocker_user_id = p_user_id
    );
  end if;

  return (
    select count(*)
      from chat_messages t
     where t.thread_root_id = p_thread_root_id
       and t.is_deleted = false
       and t.kind <> 'imported'
       and t.sender_id is distinct from p_user_id
       and (t.sender_id = any (v_blocked)) is not true
       and t.created_at > coalesce(p_last_read_at, '-infinity')
  );
end;
$$;

create or replace function public.get_followed_thread_unread(
  p_channel_id uuid,
  p_user_id    uuid
)
returns table (
  thread_root_id uuid,
  state          text,
  last_read_at   timestamptz,
  unread_count   bigint
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with speaks_for as materialized (
    select ch.chapter_id, null::timestamptz as since
      from chat_channels ch
     where ch.id = p_channel_id
       and not chat_channel_between_chapters(ch)
    union all
    select s.chapter_id, s.since
      from chat_channels ch
     cross join lateral chat_channel_people(ch.id, p_user_id) as s
     where ch.id = p_channel_id
       and chat_channel_between_chapters(ch)
       and s.user_id = p_user_id
  )
  select
    f.thread_root_id,
    f.state,
    f.last_read_at,
    case when f.state <> 'following' then 0 else
      public.chat_thread_unread_count(
        f.thread_root_id, p_user_id, c.chapter_id, f.last_read_at
      )
    end
  from speaks_for c
  cross join chat_thread_follows f
  join chat_messages root on root.id = f.thread_root_id
  where f.channel_id = p_channel_id
    and f.user_id = p_user_id
    and f.state in ('following', 'muted')
    and (c.since is null or root.created_at >= c.since);
$$;

create or replace function public.get_member_threads(
  p_chapter_id  uuid,
  p_user_id     uuid,
  p_channel_ids uuid[],
  p_limit       integer
)
returns table (
  thread_root_id  uuid,
  channel_id      uuid,
  state           text,
  last_read_at    timestamptz,
  last_reply_at   timestamptz,
  reply_count     integer,
  unread_count    bigint
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with open as materialized (
    -- The API has authorized these.
    select ch.id, null::timestamptz as since
      from chat_channels ch
     where ch.id = any (p_channel_ids)
       and not chat_channel_between_chapters(ch)
    union all
    select ch.id, s.since
      from chat_channels ch
     cross join lateral chat_channel_people(ch.id, p_user_id) as s
     where ch.id = any (p_channel_ids)
       and chat_channel_between_chapters(ch)
       and s.user_id = p_user_id
       and s.chapter_id = p_chapter_id
  )
  select
    f.thread_root_id,
    f.channel_id,
    f.state,
    f.last_read_at,
    r.thread_last_reply_at,
    r.thread_reply_count,
    case when f.state <> 'following' then 0 else
      public.chat_thread_unread_count(
        f.thread_root_id, p_user_id, p_chapter_id, f.last_read_at
      )
    end
  from chat_thread_follows f
  join open on open.id = f.channel_id
  join chat_messages r on r.id = f.thread_root_id
  where f.user_id = p_user_id
    and f.state in ('following', 'muted')
    and (open.since is null or r.created_at >= open.since)
  order by coalesce(r.thread_last_reply_at, r.created_at) desc, f.thread_root_id
  limit greatest(1, least(coalesce(p_limit, 50), 100));
$$;

-- 9. Blocks and reports, read ----------------------------------------------------

-- Everyone a person blocked, in any chapter or between them, newest first.
create or replace function public.my_blocks(p_user uuid)
returns table (
  user_id uuid,
  name text,
  avatar_url text,
  chapter_name text,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with newest as (
    select distinct on (b.blocked_user_id) b.*
      from (
        select blocked_user_id, chapter_id, created_at
          from user_blocks
         where blocker_user_id = p_user
        union all
        select blocked_user_id, chapter_id, created_at
          from chat_member_blocks
         where blocker_user_id = p_user
      ) as b
     order by b.blocked_user_id, b.created_at desc, b.chapter_id
  )
  select u.id, u.display_name, u.avatar_url, c.name, n.created_at
    from newest n
    join users u on u.id = n.blocked_user_id
    left join chapters c on c.id = n.chapter_id
   order by n.created_at desc, u.id;
$$;

-- Ends every block one person made on another. Ending only this kind would
-- leave their messages hidden by a block from some chapter. The suggestions
-- board keeps its own: there it would show whose post is whose.
create or replace function public.unblock_person(p_blocker uuid, p_blocked uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  delete from user_blocks
   where blocker_user_id = p_blocker
     and blocked_user_id = p_blocked;
  delete from chat_member_blocks
   where blocker_user_id = p_blocker
     and blocked_user_id = p_blocked;
end;
$$;

-- What Frapp's team reads, newest first, or the one named by `p_id`. Nobody
-- handles a report about themselves, or on a message they reported, so those
-- aren't here at all.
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

-- Hands out each report whose email to the team is due, once a try, as
-- `claim_suggestion_mail` does. With `p_id`, the first try of the one just
-- filed. No words and no names: the email holds neither.
create or replace function public.claim_shared_report_mail(
  p_limit integer,
  p_id uuid default null
)
returns table (
  id uuid,
  attempts smallint,
  reason text,
  reporter_chapter_id uuid
)
language sql
security definer
set search_path = public, pg_temp
as $$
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
  returning r.id, r.mail_attempts, r.reason, r.reporter_chapter_id;
$$;

-- 10. A deleted account ----------------------------------------------------------

-- Their own blocks and their stop go, and what they wrote stays with no chapter
-- on it. Blocks and reports against them stay.
create or replace function public.users_leave_shared_chat()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  delete from public.user_blocks where blocker_user_id = new.id;
  delete from public.chat_shared_stops where user_id = new.id;
  update public.chat_messages
     set from_chapter_id = null
   where sender_id = new.id
     and from_chapter_id is not null;
  return null;
end;
$$;

drop trigger if exists users_leave_shared_chat on public.users;
create trigger users_leave_shared_chat
  after update of deleted_at on public.users
  for each row
  when (new.deleted_at is not null)
  execute function public.users_leave_shared_chat();

-- 11. The functions that answer for one chapter ----------------------------------
--
-- Each is as it was but for the lines that name a channel between chapters. The
-- council's own chapter id is on these channels, so without them a council's
-- list, links, previews and activity would hold them, for members with no seat.

create or replace function public.chat_messages_index_links()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  begin
    if new.is_deleted then
      delete from chat_message_links where message_id = new.id;
      return null;
    end if;

    if tg_op = 'UPDATE' then
      -- A Discord author link or detach rewrites `sender_id`; the poster
      -- moves with it, so "not your own" and the block list stay right.
      update chat_message_links
         set posted_by = new.sender_id
       where message_id = new.id
         and posted_by is distinct from new.sender_id;

      -- An edit drops the links it removed, with their states, and keeps the
      -- rest as they were (an officer's removal included).
      delete from chat_message_links l
       where l.message_id = new.id
         and not exists (
           select 1 from activity_action_links(new.content) a
            where a.url = l.url
         );
    end if;

    insert into chat_message_links
      (chapter_id, channel_id, message_id, thread_root_id, url, host,
       posted_by, posted_at)
    select c.chapter_id, new.channel_id, new.id, new.thread_root_id, a.url,
           a.host, new.sender_id, new.created_at
      from activity_action_links(new.content) a
      join chat_channels c on c.id = new.channel_id
                          and not chat_channel_between_chapters(c)
    on conflict (message_id, url) do nothing;
  exception when others then
    raise warning 'chat_messages_index_links failed for message %: %',
      new.id, sqlerrm;
  end;
  return null;
end
$$;

create or replace function public.chat_messages_queue_link_preview()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  link text;
begin
  begin
    link := case
      when new.is_deleted
        or coalesce(new.kind, 'text') <> 'text'
        or new.sender_id is null
        or coalesce(new.metadata, '{}'::jsonb) ? 'gif'
      then null
      else chat_message_link_preview_url(new.content)
    end;

    if tg_op = 'UPDATE' then
      if link is not distinct from chat_message_link_preview_url(old.content)
         and not new.is_deleted then
        return null;
      end if;
      if link is null then
        update chat_link_previews set state = 'gone'
         where message_id = new.id;
        return null;
      end if;
    elsif link is null then
      return null;
    end if;

    insert into chat_link_previews (message_id, chapter_id, channel_id, url)
    select new.id, c.chapter_id, new.channel_id, link
      from chat_channels c
     where c.id = new.channel_id
       and not chat_channel_between_chapters(c)
    on conflict (message_id) do update
      set url = excluded.url,
          state = 'pending',
          attempts = 0,
          checked_at = null,
          video_url = null,
          created_at = now();
  exception when others then
    raise warning 'chat_messages_queue_link_preview failed for message %: %',
      new.id, sqlerrm;
  end;
  return null;
end
$$;

create or replace function public.get_channel_unread_counts(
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
    and not chat_channel_between_chapters(c)
    -- One channel when asked (#6081); its lateral reads run for it alone.
    and (p_channel_id is null or c.id = p_channel_id);
$$;

create or replace function public.get_channel_latest_messages(
  p_chapter_id uuid,
  p_user_id    uuid
)
returns table (
  channel_id       uuid,
  message_id       uuid,
  sender_id        uuid,
  author_name      text,
  content          text,
  kind             text,
  payload          jsonb,
  attachment_count integer,
  created_at       timestamptz,
  forwarded_from   jsonb,
  has_gif          boolean,
  read_status      text
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    c.id,
    m.id,
    m.sender_id,
    m.author_name,
    left(m.content, 500),
    m.kind,
    case when m.kind = 'system_audit' then m.payload end,
    case
      when jsonb_typeof(m.metadata -> 'attachment_count') = 'number'
       and (m.metadata ->> 'attachment_count') ~ '^[0-9]{1,6}$'
      then (m.metadata ->> 'attachment_count')::integer
      else 0
    end,
    m.created_at,
    case
      when m.forwarded_from is null then null
      when exists (
        select 1
          from chat_member_blocks b
         where b.chapter_id = p_chapter_id
           and b.blocker_user_id = p_user_id
           and b.blocked_user_id::text = m.forwarded_from ->> 'sender_id'
      ) then jsonb_build_object(
        'message_id', m.forwarded_from -> 'message_id',
        'channel_id', m.forwarded_from -> 'channel_id',
        'sender_id', m.forwarded_from -> 'sender_id',
        'created_at', m.forwarded_from -> 'created_at',
        'author_name', null,
        'content', '',
        'gif', null,
        'attachment_count', 0,
        'deleted', coalesce((m.forwarded_from ->> 'deleted')::boolean, false),
        'sender_blocked', true
      )
      else m.forwarded_from
        || jsonb_build_object(
          'content', left(coalesce(m.forwarded_from ->> 'content', ''), 500),
          'sender_blocked', false
        )
    end,
    coalesce(jsonb_typeof(m.metadata -> 'gif') = 'object', false),
    case
      -- Only a direct message or group DM, and only the caller's own latest
      -- message, has a status. A channel row, or someone else's message,
      -- carries none. An audit line and an imported message are nobody's to
      -- have sent.
      when c.type not in ('DM', 'GROUP_DM')
        or m.sender_id is distinct from p_user_id
        or m.kind in ('system_audit', 'imported')
        then null
      -- Two-way, like WhatsApp's switch: a caller who turned read receipts
      -- off is told nothing about anyone's reads.
      when not coalesce(
        (select s.read_receipts from user_settings s where s.user_id = p_user_id),
        true
      ) then 'sent'
      -- A conversation with nobody else left in it has nobody to read it.
      when not exists (
        select 1 from unnest(c.member_ids) as other(id) where other.id <> p_user_id
      ) then 'sent'
      -- Read only once every other member has read past it (WhatsApp's group
      -- rule). A member counts as not having read it when they turned read
      -- receipts off (their reads are never reported), when their cursor is
      -- before it, or when they blocked the caller (a block withholds the
      -- caller's messages from them, so a moved cursor says nothing).
      when exists (
        select 1
          from unnest(c.member_ids) as other(id)
         where other.id <> p_user_id
           and (
             not coalesce(
               (select s.read_receipts from user_settings s where s.user_id = other.id),
               true
             )
             or not exists (
               select 1
                 from channel_read_receipts r
                where r.channel_id = c.id
                  and r.user_id = other.id
                  and r.last_read_at >= m.created_at
             )
             or exists (
               select 1
                 from chat_member_blocks b
                where b.chapter_id = p_chapter_id
                  and b.blocker_user_id = other.id
                  and b.blocked_user_id = p_user_id
             )
           )
      ) then 'sent'
      else 'read'
    end
  from chat_channels c
  cross join lateral (
    select
      msg.id,
      msg.sender_id,
      msg.author_name,
      msg.content,
      msg.kind,
      msg.payload,
      msg.metadata,
      msg.created_at,
      msg.forwarded_from
    from chat_messages msg
    where msg.channel_id = c.id
      and msg.thread_root_id is null
      and msg.is_deleted = false
      and not exists (
        select 1
          from chat_member_blocks b
         where b.chapter_id = p_chapter_id
           and b.blocker_user_id = p_user_id
           and b.blocked_user_id = msg.sender_id
      )
    order by msg.created_at desc, msg.id desc
    limit 1
  ) m
  where c.chapter_id = p_chapter_id
    and not chat_channel_between_chapters(c);
$$;

create or replace function public.get_member_thread_channel_ids(
  p_chapter_id uuid,
  p_user_id    uuid
)
returns table (channel_id uuid)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select distinct f.channel_id
    from chat_thread_follows f
    join chat_channels ch on ch.id = f.channel_id
   where f.user_id = p_user_id
     and ch.chapter_id = p_chapter_id
     and not chat_channel_between_chapters(ch)
     and f.state in ('following', 'muted');
$$;

create or replace function public.activity_card_reads(
  p_chapter_id uuid,
  p_user_id    uuid,
  p_limit      integer,
  p_polls      boolean,
  p_cards      boolean
)
returns jsonb
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  -- Not materialized: inlined into each scan below, so each one walks its
  -- kind's partial index newest first and stops at `p_limit`, as the
  -- separate reads did, instead of reading every message in the chapter.
  with chapter_cards as not materialized (
    select m.id, m.channel_id, m.sender_id, m.from_chapter_id, m.author_name,
           m.author_avatar_path, m.author_external_id, m.content, m.type,
           m.kind, m.payload, m.client_message_id, m.reply_to_id, m.metadata,
           m.mentions, m.thread_root_id, m.thread_reply_count,
           m.thread_last_reply_at, m.thread_recent_sender_ids,
           m.thread_last_reply, m.forwarded_from, m.link_preview, m.is_pinned,
           m.pinned_at, m.pinned_by, m.flag, m.flagged_by, m.flagged_at,
           m.edited_at, m.is_deleted, m.created_at
      from chat_messages m
      join chat_channels c on c.id = m.channel_id
     where c.chapter_id = p_chapter_id
       and not chat_channel_between_chapters(c)
       and m.is_deleted = false
  ),
  polls as (
    select * from chapter_cards
     where p_polls and kind = 'poll'
     order by created_at desc, id desc
     limit p_limit
  ),
  own_polls as (
    select * from chapter_cards
     where p_polls and kind = 'poll' and sender_id = p_user_id
     order by created_at desc, id desc
     limit p_limit
  ),
  signups as (
    select * from chapter_cards
     where p_cards and kind = 'signup'
     order by created_at desc, id desc
     limit p_limit
  ),
  forms as (
    select * from chapter_cards
     where p_cards and kind = 'form'
     order by created_at desc, id desc
     limit p_limit
  ),
  votes as (
    select a.message_id, a.payload, a.created_at
      from chat_message_actions a
     where a.user_id = p_user_id
       and a.action_type = 'vote'
       and a.message_id in (select id from polls union select id from own_polls)
  ),
  signup_claims as (
    select a.id, a.message_id, a.user_id, a.payload, a.created_at
      from chat_message_actions a
     where a.action_type = 'signup'
       and a.message_id in (
             select id from signups where sender_id is distinct from p_user_id)
  ),
  form_answers as (
    select r.message_id, r.created_at
      from chat_form_responses r
     where r.user_id = p_user_id
       and r.message_id in (select id from forms)
  )
  select jsonb_build_object(
    'polls', coalesce(
      (select jsonb_agg(to_jsonb(r) order by r.created_at desc, r.id desc) from polls r),
      '[]'::jsonb),
    'own_polls', coalesce(
      (select jsonb_agg(to_jsonb(r) order by r.created_at desc, r.id desc) from own_polls r),
      '[]'::jsonb),
    'signups', coalesce(
      (select jsonb_agg(to_jsonb(r) order by r.created_at desc, r.id desc) from signups r),
      '[]'::jsonb),
    'forms', coalesce(
      (select jsonb_agg(to_jsonb(r) order by r.created_at desc, r.id desc) from forms r),
      '[]'::jsonb),
    'votes', coalesce(
      (select jsonb_agg(to_jsonb(r) order by r.message_id) from votes r),
      '[]'::jsonb),
    'signup_claims', coalesce(
      (select jsonb_agg(
                jsonb_build_object(
                  'message_id', r.message_id,
                  'user_id', r.user_id,
                  'payload', r.payload,
                  'created_at', r.created_at)
                order by r.id)
         from signup_claims r),
      '[]'::jsonb),
    'form_answers', coalesce(
      (select jsonb_agg(to_jsonb(r) order by r.message_id) from form_answers r),
      '[]'::jsonb)
  );
$$;

create or replace function public.read_channel_open(
  p_auth_id uuid,
  p_chapter_id uuid,
  p_channel_id uuid,
  p_limit integer,
  p_important_since timestamptz default null,
  p_important_limit integer default 0
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid;
  v_channel jsonb;
  v_messages jsonb;
  v_lines jsonb;
  v_ids uuid[];
  v_line_ids uuid[];
  v_important jsonb;
  v_important_ids uuid[];
begin
  select u.id into v_user_id
  from users u
  join members m on m.user_id = u.id and m.chapter_id = p_chapter_id
  where u.supabase_auth_id = p_auth_id
    and u.deleted_at is null;
  if v_user_id is null then
    return null;
  end if;

  select to_jsonb(c) into v_channel
  from chat_channels c
  where c.id = p_channel_id
    and c.chapter_id = p_chapter_id
    and not chat_channel_between_chapters(c);
  if v_channel is null then
    return jsonb_build_object('user_id', v_user_id, 'channel', null);
  end if;

  select coalesce(array_agg(page.id order by page.created_at desc), '{}')
  into v_ids
  from (
    select cm.id, cm.created_at
    from chat_messages cm
    where cm.channel_id = p_channel_id
      and cm.thread_root_id is null
    order by cm.created_at desc
    limit p_limit
  ) page;

  select array_remove(
    array[c.background_message_id, ch.chat_background_message_id], null
  )
  into v_line_ids
  from chat_channels c
  join chapters ch on ch.id = c.chapter_id
  where c.id = p_channel_id;

  select
    coalesce(
      jsonb_agg(to_jsonb(picked) order by array_position(v_ids, picked.id))
        filter (where picked.id = any (v_ids)),
      '[]'::jsonb
    ),
    coalesce(
      jsonb_agg(to_jsonb(picked)) filter (where picked.id = any (v_line_ids)),
      '[]'::jsonb
    )
  into v_messages, v_lines
  from (
    select
      cm.id, cm.channel_id, cm.sender_id, cm.from_chapter_id, cm.author_name,
      cm.author_avatar_path, cm.author_external_id, cm.content, cm.type,
      cm.kind, cm.payload, cm.client_message_id, cm.reply_to_id, cm.metadata,
      cm.mentions, cm.thread_root_id, cm.thread_reply_count,
      cm.thread_last_reply_at, cm.thread_recent_sender_ids,
      cm.thread_last_reply, cm.forwarded_from, cm.link_preview, cm.is_pinned,
      cm.pinned_at, cm.pinned_by, cm.flag, cm.flagged_by, cm.flagged_at,
      cm.edited_at, cm.is_deleted, cm.created_at
    from chat_messages cm
    where cm.id = any (v_ids || v_line_ids)
  ) picked;

  select
    coalesce(
      jsonb_agg(to_jsonb(page) order by page.flagged_at desc, page.id desc),
      '[]'::jsonb
    ),
    coalesce(array_agg(page.id), '{}')
  into v_important, v_important_ids
  from (
    select
      cm.id, cm.sender_id, cm.author_name, cm.content, cm.flagged_by,
      cm.flagged_at, cm.created_at
    from chat_messages cm
    where cm.channel_id = p_channel_id
      and cm.flag = 'important'
      and not cm.is_deleted
      and cm.thread_root_id is null
      and cm.flagged_at >= p_important_since
    order by cm.flagged_at desc, cm.id desc
    limit p_important_limit
  ) page;

  return read_chapter_people(p_chapter_id) || jsonb_build_object(
    'user_id', v_user_id,
    'channel', v_channel,
    'messages', v_messages,
    'background_lines', v_lines,
    'important', v_important,
    'important_seen', (
      select coalesce(
        jsonb_agg(jsonb_build_object('message_id', s.message_id)), '[]'::jsonb
      )
      from chat_message_important_seen s
      where s.user_id = v_user_id
        and s.chapter_id = p_chapter_id
        and s.message_id = any (v_important_ids)
    ),
    'blocked_user_ids', (
      select coalesce(jsonb_agg(b.blocked_user_id), '[]'::jsonb)
      from chat_member_blocks b
      where b.chapter_id = p_chapter_id and b.blocker_user_id = v_user_id
    ),
    'actions', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'id', a.id,
            'message_id', a.message_id,
            'user_id', a.user_id,
            'action_type', a.action_type,
            'payload', a.payload,
            'created_at', a.created_at
          )
          order by a.id
        ),
        '[]'::jsonb
      )
      from chat_message_actions a
      where a.message_id = any (v_ids)
    ),
    'attachments', (
      select coalesce(
        jsonb_agg(
          -- Never `external_url`: `stripAttachmentRow` says why.
          (to_jsonb(f) - 'external_url')
            || jsonb_build_object('sender_id', cm.sender_id)
          order by f.created_at
        ),
        '[]'::jsonb
      )
      from chat_message_attachments f
      join chat_messages cm on cm.id = f.message_id
      where f.message_id = any (v_ids)
        and f.channel_id = p_channel_id
        and not cm.is_deleted
    ),
    'link_images', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'message_id', p.message_id,
            'image_path', p.image_path,
            'sender_id', cm.sender_id
          )
        ),
        '[]'::jsonb
      )
      from chat_link_previews p
      join chat_messages cm on cm.id = p.message_id
      where p.message_id = any (v_ids)
        and p.chapter_id = p_chapter_id
        and p.channel_id = p_channel_id
        and p.state = 'done'
        and p.image_path is not null
        and not cm.is_deleted
    )
  );
end;
$$;

create or replace function public.mark_channel_read(
  p_chapter_id uuid,
  p_user_id uuid,
  p_channel_id uuid,
  p_read_at timestamptz,
  p_with_previous boolean default false
)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_receipt channel_read_receipts;
  v_previous jsonb;
  v_previous_error text;
  v_clear_error text;
begin
  if p_with_previous then
    begin
      select to_jsonb(u) into v_previous
        from get_channel_unread_counts(p_chapter_id, p_user_id, p_channel_id) u;
      if v_previous is null then
        -- A channel between chapters, counted for the seat they speak from.
        select jsonb_build_object('channel_id', p_channel_id) || to_jsonb(u) into v_previous
          from chat_channels c
         cross join lateral chat_channel_people(c.id, p_user_id) s
         cross join lateral shared_channel_unread(c.id, p_user_id, s.since) u
         where c.id = p_channel_id
           and chat_channel_between_chapters(c)
           and s.user_id = p_user_id
           and s.chapter_id = p_chapter_id;
      end if;
    exception when query_canceled or others then
      v_previous_error := sqlerrm;
    end;
  end if;

  insert into channel_read_receipts (channel_id, user_id, last_read_at)
  values (p_channel_id, p_user_id, p_read_at)
  on conflict (channel_id, user_id) do update
     set last_read_at = excluded.last_read_at
  returning * into v_receipt;

  begin
    perform clear_chat_channel_notifications(
      p_chapter_id, p_user_id, p_channel_id, p_read_at
    );
  exception when query_canceled or others then
    v_clear_error := sqlerrm;
  end;

  return jsonb_build_object(
    'receipt', to_jsonb(v_receipt),
    'previous', v_previous,
    'previous_error', v_previous_error,
    'clear_error', v_clear_error
  );
end;
$$;

create or replace function public.lake_state(p_team uuid[])
returns jsonb
language sql
stable
strict
security invoker
set search_path = public, pg_temp
set timezone = 'America/New_York'
as $$
  select jsonb_build_object(
    'chapters', (
      select coalesce(jsonb_agg(
        jsonb_build_object(
          'id', c.id,
          'recording_off', c.analytics_opt_out,
          'free_place', c.founding_number is not null
        ) || case when c.analytics_opt_out then '{}' else jsonb_build_object(
          'name', c.name,
          'started_on', c.created_at::date,
          'recorded_since', recorded.since::date,
          'kind', c.kind,
          'plan', c.subscription_status,
          'card_on_file', c.card_on_file,
          'founding_number', c.founding_number,
          'members', people.members,
          'officers', people.officers,
          'never_returned', people.never_returned,
          'can_notify', people.can_notify,
          'last_joined_on', people.last_joined_on,
          'invites_unused', invited.unused,
          'oldest_invite_days', current_date - invited.oldest_on,
          'first_invite_on', invited.first_on,
          'tenth_member_on',
            case when people.tenth_at >= recorded.since then people.tenth_at::date end,
          'five_writing_on', writing.fifth_on,
          -- The first that people could come to. One over before the record
          -- begins is a calendar filled in backwards.
          'first_event_on', (
            select min(e.start_time)::date from events e
             where e.chapter_id = c.id
               and not e.calendar_only
               and e.end_time > recorded.since
               and e.start_time <= now()
          )
        ) end
        order by c.created_at, c.id
      ), '[]')
      from chapters c
      cross join lateral (
        select greatest(c.created_at, c.recorded_since) as since
      ) as recorded
      -- An officer holds the president's role, or one in a tier above the
      -- actives'. Chapters name and order their own tiers, so rank is all a
      -- tier says.
      cross join lateral (
        select coalesce(array_agg(r.id::text), '{}') as ids
          from roles r
          left join role_tiers t on t.id = r.tier_id
         where r.chapter_id = c.id
           and ('*' = any (r.permissions) or t.position < (
             select actives.position
               from roles a
               join role_tiers actives on actives.id = a.tier_id
              where a.chapter_id = c.id and a.system_key = 'MEMBER'))
      ) as office
      cross join lateral (
        select count(*) as members,
               count(*) filter (where m.role_ids && office.ids) as officers,
               -- Joining takes opening Frapp once, so this is who has had a
               -- week and not opened it on a later day. `member_app_seen` has
               -- UTC days and starts on 2026-12-05: of whoever joined before
               -- that, nobody can tell.
               count(*) filter (
                 where m.created_at >= greatest(recorded.since, timestamptz '2026-12-05Z')
                   and m.created_at < now() - interval '7 days'
                   and not exists (
                     select 1 from member_app_seen s
                      where s.user_id = m.user_id
                        and s.last_seen_on > (m.created_at at time zone 'UTC')::date)
               ) as never_returned,
               -- As the Directory's "Notifications on" (`phoneReachOf` in
               -- @repo/validation): a phone left unopened for 30 days longer
               -- than the newest one doesn't count.
               count(*) filter (
                 where exists (
                   select 1 from push_tokens p
                    where p.user_id = m.user_id
                      and p.notifications_enabled
                      and p.last_registered_at > (
                        select max(n.last_registered_at) from push_tokens n
                         where n.user_id = m.user_id) - interval '30 days')
               ) as can_notify,
               (max(m.created_at) filter (
                 where m.created_at >= recorded.since
               ))::date as last_joined_on,
               (array_agg(m.created_at order by m.created_at))[10] as tenth_at
          from members m
         where m.chapter_id = c.id
           and m.user_id <> all (p_team)
      ) as people
      -- An invite stays a row for good. One nobody used still counts once it
      -- has expired, and revoking sets `used_at` too.
      cross join lateral (
        select min(i.created_at)::date as first_on,
               count(*) filter (where one_use.left_over) as unused,
               min(i.created_at) filter (where one_use.left_over)::date as oldest_on
          from invites i
          cross join lateral (
            select not i.reusable and i.used_at is null as left_over
          ) as one_use
         where i.chapter_id = c.id
           and i.created_at >= recorded.since
      ) as invited
      cross join lateral (
        select (array_agg(w.first_at order by w.first_at))[5]::date as fifth_on
          from (
            select min(m.created_at) as first_at
              from chat_messages m
              join chat_channels ch on ch.id = m.channel_id
             where ch.chapter_id = c.id
               and not chat_channel_between_chapters(ch)
               and m.created_at >= recorded.since
               and not m.is_deleted
               and m.kind in ('text', 'announcement', 'poll', 'signup', 'form', 'find_time', 'role_picker')
               and not m.metadata ? 'chat_background'
               and m.sender_id <> all (p_team || uuid '00000000-0000-0000-0000-000000000000')
             group by m.sender_id
          ) w
      ) as writing
      where not c.synthetic
        and c.id <> 'c0ffee00-0000-4000-8000-000000000001'
    ),
    'deleted', (
      select coalesce(jsonb_agg(u.id order by u.id), '[]')
        from users u
       -- The day the API's records began: nobody who left before has any.
       where u.deleted_at >= timestamptz '2026-12-24Z'
    )
  )
  -- A lost id would count one of the team as a member, or everybody as nobody.
  where array_position(p_team, null) is null;
$$;

create or replace function public.chapter_weeks(p_from date, p_team uuid[])
returns jsonb
language sql
stable
strict
security invoker
set search_path = public, pg_temp
set timezone = 'America/New_York'
as $$
  with counted as (
    select id,
           greatest(date_trunc('week', p_from::timestamptz), created_at, recorded_since) as since
      from chapters
     where not analytics_opt_out
       and not synthetic
       and id <> 'c0ffee00-0000-4000-8000-000000000001'
  ), channels as materialized (
    select ch.id, ch.chapter_id, chat_channel_between_chapters(ch) as shared
      from chat_channels ch
  ), acts as (
    -- The kinds a person posts. The rest are cards the app writes, as is the
    -- line that says who changed a chat's background, and `imported` is old
    -- Discord messages. Direct messages count with all the others and are
    -- never told apart. Between chapters a message counts for the one it
    -- speaks for, and a reaction for nobody, because it doesn't say.
    select case when ch.shared then m.from_chapter_id else ch.chapter_id end as chapter_id,
           m.sender_id as person, m.created_at as at, 'message' as kind
      from chat_messages m
      join channels ch on ch.id = m.channel_id
     where m.kind in ('text', 'announcement', 'poll', 'signup', 'form', 'find_time', 'role_picker')
       and not m.metadata ? 'chat_background'
       and not m.is_deleted
    union all
    select ch.chapter_id, a.user_id, a.created_at,
           case when starts_with(a.action_type, 'reaction:') then 'reaction'
                when a.action_type = 'vote' then 'vote'
                when a.action_type in ('signup', 'availability') then 'rsvp'
           end
      from chat_message_actions a
      join chat_messages m on m.id = a.message_id
      join channels ch on ch.id = m.channel_id and not ch.shared
     where not m.is_deleted
       -- Taking every pick back leaves the row, with none in it.
       and coalesce(a.payload -> 'option_id', a.payload -> 'slot_ids', a.payload -> 'answers', 'null')
             not in ('[]', '{}')
    union all
    -- Their own check-in: an officer's tick fills `checked_in_by`, and every
    -- other mark leaves the time empty.
    select e.chapter_id, t.user_id, t.check_in_time, 'check_in'
      from event_attendance t
      join events e on e.id = t.event_id
     where t.checked_in_by is null
    union all
    select chapter_id, completed_by, completed_at, 'task' from tasks
    union all
    select chapter_id, posted_by, posted_at, 'minutes' from meetings
    union all
    -- A repeating event is one, however many dates it has.
    select chapter_id, created_by, created_at, 'event_made' from events
     where parent_event_id is null
    union all
    -- Whoever left is gone from here: this is who joined and is still in.
    select chapter_id, user_id, created_at, 'joined' from members
  ), each_person as (
    select a.chapter_id, date_trunc('week', a.at) as week, k.kind, a.person, count(*) as times
      from acts a
      join counted c on c.id = a.chapter_id and a.at >= c.since
      cross join lateral (values
        (a.kind),
        (case when a.kind not in ('event_made', 'joined') then 'any' end)
      ) as k (kind)
     where k.kind is not null
       -- The app posts as the account whose id is all zeros.
       and a.person <> all (p_team || uuid '00000000-0000-0000-0000-000000000000')
     group by a.chapter_id, week, k.kind, a.person
  ), kinds as (
    select chapter_id, week, jsonb_object_agg(kind, counts) as counts
      from (
        -- `still_in` is how many of those people are members tonight.
        select e.chapter_id, e.week, e.kind, jsonb_build_object(
                 'times', sum(e.times), 'people', count(*),
                 'still_in', count(m.user_id), 'most_by_one', max(e.times)
               ) as counts
          from each_person e
          left join members m on m.chapter_id = e.chapter_id and m.user_id = e.person
         group by e.chapter_id, e.week, e.kind
      ) one_kind
     group by chapter_id, week
  )
  select coalesce(jsonb_agg(
           jsonb_build_object(
             'chapter_id', c.id,
             'week', w.week::date,
             'kinds', '{"any": {"times": 0, "people": 0, "still_in": 0, "most_by_one": 0}}'::jsonb
                      || coalesce(k.counts, '{}')
           ) order by c.id, w.week
         ), '[]')
    from counted c
    cross join lateral generate_series(
      date_trunc('week', c.since), now(), interval '7 days'
    ) as w (week)
    left join kinds k on k.chapter_id = c.id and k.week = w.week
  -- As in `lake_state`: a team list with a lost id gets no answer.
  having array_position(p_team, null) is null;
$$;

-- 12. Who may call what ----------------------------------------------------------

revoke all on function
  public.council_jobs(),
  public.chat_channel_between_chapters(public.chat_channels),
  public.create_council_channels(uuid),
  public.chapters_create_council_channels(),
  public.council_chapters_date_access(),
  public.can_open_shared_chat(uuid),
  public.council_channel_seats(uuid[], text, uuid),
  public.chat_channel_open_to_member(uuid, uuid),
  public.chat_channel_readable_from(uuid, uuid),
  public.chat_channel_people(uuid, uuid),
  public.chat_shared_seats(uuid, uuid, uuid[]),
  public.shared_blocked_user_ids(uuid),
  public.shared_blockers_among(uuid, uuid[]),
  public.can_see_chat_presence(uuid),
  public.shared_channel_unread(uuid, uuid, timestamptz),
  public.shared_conversations(uuid, uuid),
  public.shared_conversation_people(uuid, uuid),
  public.my_blocks(uuid),
  public.unblock_person(uuid, uuid),
  public.frapp_reports(uuid, boolean, uuid, timestamptz, integer),
  public.claim_shared_report_mail(integer, uuid),
  public.users_leave_shared_chat()
  from public, anon, authenticated;

-- The first two are read by checks and functions that run as the API.
grant execute on function
  public.council_jobs(),
  public.chat_channel_between_chapters(public.chat_channels),
  public.chat_channel_people(uuid, uuid),
  public.chat_shared_seats(uuid, uuid, uuid[]),
  public.shared_blocked_user_ids(uuid),
  public.shared_blockers_among(uuid, uuid[]),
  public.shared_channel_unread(uuid, uuid, timestamptz),
  public.shared_conversations(uuid, uuid),
  public.shared_conversation_people(uuid, uuid),
  public.my_blocks(uuid),
  public.unblock_person(uuid, uuid),
  public.frapp_reports(uuid, boolean, uuid, timestamptz, integer),
  public.claim_shared_report_mail(integer, uuid)
  to service_role;

-- The read policy below asks it as the signed-in person.
grant execute on function public.can_see_chat_presence(uuid)
  to authenticated;

-- 13. Presence -------------------------------------------------------------------

-- `20261223155246`'s read policy, re-created whole with one more arm. A client
-- may still track itself (the insert policy is untouched): the push worker, as
-- service role, reads that to skip whoever has the conversation open.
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
          when realtime.messages.extension = 'presence'
           and realtime.topic() ~* '^chat:channel:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
            public.can_see_chat_presence(substring(realtime.topic() from 14)::uuid)
          when realtime.topic() ~* '^chat:channel:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
            public.can_read_chat_channel(substring(realtime.topic() from 14)::uuid)
          when realtime.topic() ~* '^house:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
            public.realtime_can_read_chapter_scope(substring(realtime.topic() from 7)::uuid)
          when realtime.topic() ~* '^inbox:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
            public.realtime_can_read_user_scope(substring(realtime.topic() from 7)::uuid)
          when realtime.topic() ~* '^bid-vote:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
            public.realtime_can_read_chapter_scope(substring(realtime.topic() from 10)::uuid)
          when realtime.topic() ~* '^bid-vote-count:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
            public.realtime_can_read_bid_vote_scope(substring(realtime.topic() from 16)::uuid)
          else false
        end
      )
  $p$;
end
$$;

-- 14. The councils already approved ----------------------------------------------

select public.create_council_channels(c.id)
  from public.chapters c
 where c.kind = 'council'
   and c.council_verified_at is not null;
