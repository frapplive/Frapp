-- Recruitment: the chapter votes on bids inside Frapp (#7674;
-- `spec/behavior/rush.md` § Voting on bids).
--
-- A **vote** is one sitting: in the room, one name at a time, or open until a
-- set time, every name at once. It has **names**, the prospects in it. A name
-- that opens freezes its own rules and its own **voter list**, and its voters
-- leave **ballots**.
--
-- WHAT CHANGES
--
-- 1. `rush_settings` gains the chapter's five rules for a vote.
-- 2. Four tables: `rush_bid_votes`, `rush_bid_vote_names`,
--    `rush_bid_vote_voters` and `rush_bid_vote_ballots`.
-- 3. Private helpers. One freezes a name's voters and rules, one settles a
--    name, one ends names without a result.
-- 4. The functions the API calls. Each answers `{ok: true, ...}` or
--    `{ok: false, reason}`.
-- 5. Triggers: a prospect who is closed, withdraws, is given a bid or joins
--    ends their unsettled names; a deleted role leaves the settings; a deleted
--    account leaves every voter list with its ballots.
-- 6. `link_interest_form_namesake` refuses while a vote on either prospect is
--    unsettled, and moves the settled ones to the prospect that stays.
-- 7. Two live topics: `bid-vote:<chapters.id>`, for the chapter, and
--    `bid-vote-count:<rush_bid_votes.id>`, for that vote's voters and whoever
--    runs votes, through `realtime_can_read_bid_vote_scope`.
--
-- THE BALLOT IS SECRET. The tables are API only: RLS on, no policy, no client
-- grant and no publication. An answer is never in a signal, an error or a
-- return value but its own voter's. Where the frozen rule is `nobody`, the
-- ballots are deleted once a name is settled, and only the totals stay.
--
-- LOCKS are taken in one order everywhere: `rush_candidates`, then
-- `rush_bid_votes`, then `rush_bid_vote_names`. A ballot holds its name's row,
-- so a close waits for ballots in flight and every later one sees it closed.
--
-- A vote never writes a stage or `bid_state`. `rush_candidate_votes`, the
-- one-tap support vote's table, stays with its rows.
--
-- Promotion: apply before the API that calls these; the API before it keeps
-- working. Writes no rows. Check:
--   select count(*) from pg_proc where proname like '%rush_bid_vote%';  -- 21
--   select qual like '%bid-vote:%' and qual like '%bid-vote-count:%'
--     from pg_policies
--    where policyname = 'realtime_messages_scoped_select';  -- true
-- Rollback: a forward migration, once no deployed API calls these. It restores
-- `link_interest_form_namesake` from 20261223054924_rush_marks_by_hand.sql and
-- the policy from 20261223042534_chat_signals_broadcast.sql, drops the triggers
-- of 5 and every function here, then the four tables (every result goes with
-- them) and the five `vote_` columns of `rush_settings`.

set local lock_timeout = '5s';

-- 1. The chapter's rules ---------------------------------------------------------

alter table public.rush_settings
  add column if not exists vote_role_ids uuid[]
    constraint rush_settings_vote_role_ids_count
    check (cardinality(vote_role_ids) between 1 and 25),
  add column if not exists vote_quorum_percent smallint not null default 50
    constraint rush_settings_vote_quorum_percent_range
    check (vote_quorum_percent between 1 and 100),
  add column if not exists vote_pass_percent smallint not null default 67
    constraint rush_settings_vote_pass_percent_range
    check (vote_pass_percent between 50 and 100),
  add column if not exists vote_can_abstain boolean not null default true,
  add column if not exists vote_names_seen_by text not null default 'nobody'
    constraint rush_settings_vote_names_seen_by_check
    check (vote_names_seen_by in ('nobody', 'runner', 'everyone'));

comment on column public.rush_settings.vote_role_ids is
  'Who votes on bids: every member holding one of these roles. Null is the Actives role (system_key MEMBER). A deleted role is taken out by a trigger.';
comment on column public.rush_settings.vote_quorum_percent is
  'The share of a name''s voters who must answer, an abstain included.';
comment on column public.rush_settings.vote_pass_percent is
  'The share of yes among yes and no that passes. 67 is an exact two thirds and 50 is more than half.';
comment on column public.rush_settings.vote_names_seen_by is
  'Who sees how each person voted once a name is settled. With nobody, the ballots are deleted then.';

-- 2. Votes, names, voters and ballots --------------------------------------------

create table if not exists public.rush_bid_votes (
  id         uuid primary key default gen_random_uuid(),
  chapter_id uuid not null references public.chapters (id) on delete cascade,
  mode       text not null
             constraint rush_bid_votes_mode_check
             check (mode in ('room', 'until', 'outside')),
  status     text not null default 'open'
             constraint rush_bid_votes_status_check
             check (status in ('open', 'ended')),
  closes_at  timestamptz,
  started_by uuid references public.users (id) on delete set null,
  started_at timestamptz not null default now(),
  ended_at   timestamptz,
  constraint rush_bid_votes_id_chapter unique (id, chapter_id),
  constraint rush_bid_votes_closes_at_with_until
    check ((mode = 'until') = (closes_at is not null)),
  constraint rush_bid_votes_ended_at_with_ended
    check ((status = 'ended') = (ended_at is not null)),
  constraint rush_bid_votes_outside_is_ended
    check (mode <> 'outside' or status = 'ended')
);

-- One running vote a chapter.
create unique index if not exists rush_bid_votes_one_running
  on public.rush_bid_votes (chapter_id) where status = 'open';
create index if not exists rush_bid_votes_chapter_idx
  on public.rush_bid_votes (chapter_id);
create index if not exists rush_bid_votes_started_by_idx
  on public.rush_bid_votes (started_by) where started_by is not null;

create table if not exists public.rush_bid_vote_names (
  id            uuid primary key default gen_random_uuid(),
  vote_id       uuid not null,
  chapter_id    uuid not null,
  candidate_id  uuid not null,
  position      integer not null
                constraint rush_bid_vote_names_position_check check (position >= 1),
  round         smallint not null default 1
                constraint rush_bid_vote_names_round_check check (round >= 1),
  status        text not null default 'waiting'
                constraint rush_bid_vote_names_status_check
                check (status in ('waiting', 'open', 'too_few', 'closed', 'skipped', 'ended')),
  opened_at     timestamptz,
  eligible      integer,
  quorum_needed integer,
  pass_percent  smallint,
  can_abstain   boolean,
  names_seen_by text
                constraint rush_bid_vote_names_seen_by_check
                check (names_seen_by in ('nobody', 'runner', 'everyone')),
  closed_at     timestamptz,
  result        text
                constraint rush_bid_vote_names_result_check
                check (result in ('passed', 'not_passed')),
  yes_count     integer,
  no_count      integer,
  abstain_count integer,
  constraint rush_bid_vote_names_one_per_prospect unique (vote_id, candidate_id),
  constraint rush_bid_vote_names_vote_fkey
    foreign key (vote_id, chapter_id)
    references public.rush_bid_votes (id, chapter_id) on delete cascade,
  constraint rush_bid_vote_names_candidate_fkey
    foreign key (candidate_id, chapter_id)
    references public.rush_candidates (id, chapter_id) on delete cascade,
  -- Frozen together when the name opens.
  constraint rush_bid_vote_names_rules_with_opening
    check (num_nulls(opened_at, eligible, quorum_needed, pass_percent, can_abstain, names_seen_by) in (0, 6)),
  constraint rush_bid_vote_names_quorum_range
    check (quorum_needed between 1 and eligible),
  -- A result, with its time, exactly when the name is closed.
  constraint rush_bid_vote_names_result_when_closed
    check ((status = 'closed') = (result is not null)
           and (status = 'closed') = (closed_at is not null)),
  constraint rush_bid_vote_names_counts_when_closed
    check (num_nulls(yes_count, no_count, abstain_count) in (0, 3)
           and (yes_count is null or status = 'closed'))
);

create index if not exists rush_bid_vote_names_candidate_idx
  on public.rush_bid_vote_names (candidate_id);
create index if not exists rush_bid_vote_names_chapter_idx
  on public.rush_bid_vote_names (chapter_id);

create table if not exists public.rush_bid_vote_voters (
  name_id uuid not null references public.rush_bid_vote_names (id) on delete cascade,
  user_id uuid not null references public.users (id) on delete cascade,
  primary key (name_id, user_id)
);

create index if not exists rush_bid_vote_voters_user_idx
  on public.rush_bid_vote_voters (user_id);

-- A ballot is always somebody's on the list, and goes with their place on it.
create table if not exists public.rush_bid_vote_ballots (
  name_id uuid not null,
  user_id uuid not null,
  answer  text not null
          constraint rush_bid_vote_ballots_answer_check
          check (answer in ('yes', 'no', 'abstain')),
  primary key (name_id, user_id),
  constraint rush_bid_vote_ballots_voter_fkey
    foreign key (name_id, user_id)
    references public.rush_bid_vote_voters (name_id, user_id) on delete cascade
);

alter table public.rush_bid_votes enable row level security;
alter table public.rush_bid_vote_names enable row level security;
alter table public.rush_bid_vote_voters enable row level security;
alter table public.rush_bid_vote_ballots enable row level security;
revoke all on table
  public.rush_bid_votes, public.rush_bid_vote_names,
  public.rush_bid_vote_voters, public.rush_bid_vote_ballots
  from anon, authenticated;

comment on table public.rush_bid_votes is
  'One sitting of a chapter voting on bids (#7674): in the room, open until closes_at, or an outside vote whose results were entered. API only (RLS on, no policy).';
comment on table public.rush_bid_vote_names is
  'A prospect in a bid vote, with the rules frozen when the name opened and, once closed, the result and its totals. API only (RLS on, no policy).';
comment on column public.rush_bid_vote_names.round is
  'Goes up each time the name is opened again with a new voter list and no ballots.';
comment on column public.rush_bid_vote_names.eligible is
  'How many people were on the voter list when the name opened. It stays when one of them leaves.';
comment on column public.rush_bid_vote_names.yes_count is
  'Null, with no_count and abstain_count, for a result entered from a vote held outside Frapp.';
comment on table public.rush_bid_vote_voters is
  'The people who may vote on a name, frozen when it opened. API only (RLS on, no policy).';
comment on table public.rush_bid_vote_ballots is
  'A voter''s answer on a name. Secret: API only (RLS on, no policy, no publication), with no times, and deleted when a name whose rule is nobody is settled.';

-- 3. Private helpers -------------------------------------------------------------

-- Live signals ........................................

-- `change`, empty, to a chapter when a vote or name in it changes state, and
-- `count`, `{name_id, round, voted}`, to a vote when a new ballot lands in it:
-- how many have voted is for that vote's own people (7). Never an answer or
-- who voted. Swallowed so a signal can't fail a vote, and logged so it is seen.
create or replace function public.rush_bid_vote_signal(
  p_scope_id uuid,
  p_event    text,
  p_payload  jsonb default '{}'::jsonb
)
returns void
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_topic text := case p_event when 'count' then 'bid-vote-count:' else 'bid-vote:' end
                  || p_scope_id::text;
begin
  if to_regprocedure('realtime.send(jsonb, text, text, boolean)') is null then
    return;
  end if;
  perform realtime.send(p_payload, p_event, v_topic, true);
exception when others then
  raise warning 'bid vote signal failed (topic=%): %', v_topic, sqlerrm;
end;
$$;

-- Who can be voted on, and who votes ..................

-- A prospect linked to a Frapp account has joined, whatever their mark says.
create or replace function public.rush_candidate_up_for_bid(p_candidate public.rush_candidates)
returns boolean
language sql
immutable
set search_path = public, pg_temp
as $$
  select p_candidate.closed_reason is null
     and p_candidate.withdrew_at is null
     and p_candidate.user_id is null
     and p_candidate.bid_state not in ('extended', 'accepted');
$$;

-- The chapter's Bid ready prospects in the board's order: stages left to right,
-- newest first in each. Locked, so none is closed or marked meanwhile.
create or replace function public.rush_bid_ready_candidates(p_chapter_id uuid)
returns setof uuid
language sql
volatile
set search_path = public, pg_temp
as $$
  select rc.id
    from public.rush_candidates rc
    join public.rush_stages s on s.chapter_id = rc.chapter_id and s.key = rc.stage
   where rc.chapter_id = p_chapter_id
     and s.category = 'bid_ready' and not s.hidden
     and public.rush_candidate_up_for_bid(rc)
   order by s.position, s.key, rc.created_at desc, rc.id desc
   for share of rc;
$$;

-- The members who vote under today's settings. `members.role_ids` is unchecked
-- text, so it is compared in lower case and against the chapter's own roles.
create or replace function public.rush_bid_vote_members(p_chapter_id uuid)
returns setof uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with voting_roles as (
    select r.id::text as id
      from public.roles r
      left join public.rush_settings s on s.chapter_id = r.chapter_id
     where r.chapter_id = p_chapter_id
       and case when s.vote_role_ids is null then r.system_key = 'MEMBER'
                else r.id = any (s.vote_role_ids) end
  )
  select m.user_id
    from public.members m
   where m.chapter_id = p_chapter_id
     and exists (select 1 from unnest(m.role_ids) held
                   join voting_roles r on r.id = lower(held));
$$;

-- When a vote's time is up ............................

create or replace function public.rush_bid_vote_time_up(p_vote public.rush_bid_votes)
returns boolean
language sql
volatile
set search_path = public, pg_temp
as $$
  select case p_vote.mode
           when 'room' then p_vote.started_at + interval '12 hours'
           else p_vote.closes_at
         end <= clock_timestamp();
$$;

-- Freezing, settling and ending a name ................

-- Opens a name: today's voters, today's rules, no ballots. False, with nothing
-- changed, when nobody could vote.
create or replace function public.rush_bid_vote_freeze_name(p_name_id uuid)
returns boolean
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_name     public.rush_bid_vote_names;
  v_rules    public.rush_settings;
  v_voters   uuid[];
  v_eligible integer;
begin
  select * into v_name from public.rush_bid_vote_names where id = p_name_id for update;
  select * into v_rules from public.rush_settings where chapter_id = v_name.chapter_id;

  v_voters := array(select public.rush_bid_vote_members(v_name.chapter_id));
  v_eligible := cardinality(v_voters);
  if v_eligible = 0 then
    return false;
  end if;

  -- An earlier round's ballots go with its voter list.
  delete from public.rush_bid_vote_voters where name_id = p_name_id;
  insert into public.rush_bid_vote_voters (name_id, user_id)
  select p_name_id, voter from unnest(v_voters) voter;

  -- A chapter with no settings row has the columns' defaults. The quorum is
  -- rounded up, and is at least one voter because both numbers are.
  update public.rush_bid_vote_names
     set status = 'open',
         round = case when v_name.opened_at is null then round else round + 1 end,
         opened_at = now(),
         eligible = v_eligible,
         quorum_needed = (v_eligible * coalesce(v_rules.vote_quorum_percent, 50) + 99) / 100,
         pass_percent = coalesce(v_rules.vote_pass_percent, 67),
         can_abstain = coalesce(v_rules.vote_can_abstain, true),
         names_seen_by = coalesce(v_rules.vote_names_seen_by, 'nobody'),
         closed_at = null,
         result = null,
         yes_count = null,
         no_count = null,
         abstain_count = null
   where id = p_name_id;
  return true;
end;
$$;

-- Settles an open name for good. False, with nothing changed, short of quorum.
create or replace function public.rush_bid_vote_settle_name(p_name_id uuid)
returns boolean
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_name    public.rush_bid_vote_names;
  v_yes     integer;
  v_no      integer;
  v_abstain integer;
  v_passed  boolean;
begin
  -- Counted in a statement of its own, after the lock, so it sees every ballot
  -- the lock waited for.
  select * into v_name from public.rush_bid_vote_names where id = p_name_id for update;
  select count(*) filter (where answer = 'yes'),
         count(*) filter (where answer = 'no'),
         count(*) filter (where answer = 'abstain')
    into v_yes, v_no, v_abstain
    from public.rush_bid_vote_ballots
   where name_id = p_name_id;

  if v_yes + v_no + v_abstain < v_name.quorum_needed then
    return false;
  end if;

  -- 67 takes an exact two thirds, and 50 is more than half, so a tie fails.
  v_passed := v_yes > 0 and case v_name.pass_percent
    when 67 then 3 * v_yes >= 2 * (v_yes + v_no)
    when 50 then 2 * v_yes > v_yes + v_no
    else 100 * v_yes >= v_name.pass_percent * (v_yes + v_no)
  end;

  update public.rush_bid_vote_names
     set status = 'closed',
         closed_at = now(),
         result = case when v_passed then 'passed' else 'not_passed' end,
         yes_count = v_yes,
         no_count = v_no,
         abstain_count = v_abstain
   where id = p_name_id;
  if v_name.names_seen_by = 'nobody' then
    delete from public.rush_bid_vote_ballots where name_id = p_name_id;
  end if;
  return true;
end;
$$;

-- Leaves names without a result, `skipped` or `ended`. The caller holds their
-- rows. The voter list stays: it says who may still see the vote.
create or replace function public.rush_bid_vote_drop_names(p_name_ids uuid[], p_status text)
returns void
language plpgsql
set search_path = public, pg_temp
as $$
begin
  delete from public.rush_bid_vote_ballots where name_id = any (p_name_ids);
  update public.rush_bid_vote_names set status = p_status where id = any (p_name_ids);
end;
$$;

-- Ending a vote, and closing a day vote ...............

-- Ends the vote, and its unsettled names without a result.
create or replace function public.rush_bid_vote_finish(p_vote_id uuid)
returns void
language plpgsql
set search_path = public, pg_temp
as $$
begin
  perform public.rush_bid_vote_drop_names(
    array(
      select n.id from public.rush_bid_vote_names n
       where n.vote_id = p_vote_id and n.status not in ('closed', 'ended')
       order by n.position
       for update
    ),
    'ended'
  );
  update public.rush_bid_votes set status = 'ended', ended_at = now() where id = p_vote_id;
end;
$$;

-- Settles every open name of a day vote, or marks it `too_few`, and ends the
-- vote when none is short. Answers what it did, all zeros when it was done
-- already.
create or replace function public.rush_bid_vote_close_day(p_vote_id uuid)
returns jsonb
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_name_id uuid;
  v_settled integer := 0;
  v_short   integer := 0;
  v_ended   boolean := false;
begin
  for v_name_id in
    select n.id from public.rush_bid_vote_names n
     where n.vote_id = p_vote_id and n.status = 'open'
     order by n.position
     for update
  loop
    if public.rush_bid_vote_settle_name(v_name_id) then
      v_settled := v_settled + 1;
    else
      update public.rush_bid_vote_names set status = 'too_few' where id = v_name_id;
      v_short := v_short + 1;
    end if;
  end loop;

  if not exists (select 1 from public.rush_bid_vote_names n
                  where n.vote_id = p_vote_id and n.status = 'too_few') then
    perform public.rush_bid_vote_finish(p_vote_id);
    v_ended := true;
  end if;
  return jsonb_build_object('settled', v_settled, 'short', v_short, 'ended', v_ended);
end;
$$;

-- 4. What the API calls ----------------------------------------------------------

-- Starting ............................................

-- Puts every Bid ready prospect to a vote: in the room with the first name
-- open, or until a time with all of them open. Answers `vote_id`, `names` (how
-- many) and `voter_ids` (everyone on an open name's list).
-- Reasons: `already_running` (with its `vote_id`), `nobody_ready`, `no_voters`
-- (a name nobody could vote on) and `bad_time` (not 5 minutes to 14 days ahead).
create or replace function public.start_rush_bid_vote(
  p_chapter_id uuid,
  p_actor_id   uuid,
  p_mode       text,
  p_closes_at  timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_ready   uuid[];
  v_running uuid;
  v_vote_id uuid;
  v_name_id uuid;
begin
  if p_mode is null or p_mode not in ('room', 'until') then
    raise exception 'unknown bid vote mode %', p_mode;
  end if;
  if p_mode = 'until' and (p_closes_at is null
       or p_closes_at < now() + interval '5 minutes'
       or p_closes_at > now() + interval '14 days') then
    return jsonb_build_object('ok', false, 'reason', 'bad_time');
  end if;

  select id into v_running
    from public.rush_bid_votes where chapter_id = p_chapter_id and status = 'open';
  if v_running is not null then
    return jsonb_build_object('ok', false, 'reason', 'already_running', 'vote_id', v_running);
  end if;

  v_ready := array(select public.rush_bid_ready_candidates(p_chapter_id));
  if cardinality(v_ready) = 0 then
    return jsonb_build_object('ok', false, 'reason', 'nobody_ready');
  end if;

  insert into public.rush_bid_votes (chapter_id, mode, closes_at, started_by)
  values (p_chapter_id, p_mode, case when p_mode = 'until' then p_closes_at end, p_actor_id)
  on conflict (chapter_id) where status = 'open' do nothing
  returning id into v_vote_id;
  if v_vote_id is null then
    -- Somebody else's start got there between the check and here.
    select id into v_running
      from public.rush_bid_votes where chapter_id = p_chapter_id and status = 'open';
    return jsonb_build_object('ok', false, 'reason', 'already_running', 'vote_id', v_running);
  end if;

  insert into public.rush_bid_vote_names (vote_id, chapter_id, candidate_id, position)
  select v_vote_id, p_chapter_id, r.candidate_id, r.position
    from unnest(v_ready) with ordinality as r (candidate_id, position);

  for v_name_id in
    select n.id from public.rush_bid_vote_names n
     where n.vote_id = v_vote_id and (p_mode = 'until' or n.position = 1)
     order by n.position
  loop
    if not public.rush_bid_vote_freeze_name(v_name_id) then
      delete from public.rush_bid_votes where id = v_vote_id;
      return jsonb_build_object('ok', false, 'reason', 'no_voters');
    end if;
  end loop;

  perform public.rush_bid_vote_signal(p_chapter_id, 'change');
  return jsonb_build_object(
    'ok', true,
    'vote_id', v_vote_id,
    'names', cardinality(v_ready),
    'voter_ids', (
      select jsonb_agg(distinct w.user_id)
        from public.rush_bid_vote_voters w
        join public.rush_bid_vote_names n on n.id = w.name_id
       where n.vote_id = v_vote_id
    )
  );
end;
$$;

-- Records a vote held outside Frapp: an ended vote with a result, and no
-- counts or voters, for each prospect. `p_results` is 1 to 100 of
-- `{candidate_id, passed}`, each prospect once.
-- Reasons: `already_running` (with its `vote_id`) and `not_ready` (one of them
-- is not Bid ready now).
create or replace function public.record_rush_bid_vote_results(
  p_chapter_id uuid,
  p_actor_id   uuid,
  p_results    jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_given   integer;
  v_known   integer;
  v_running uuid;
  v_ready   uuid[];
  v_vote_id uuid;
begin
  select count(*), count(distinct r.candidate_id) filter (where r.passed is not null)
    into v_given, v_known
    from jsonb_to_recordset(p_results) as r (candidate_id uuid, passed boolean);
  if v_given not between 1 and 100 or v_known <> v_given then
    raise exception 'bid vote results are 1 to 100 of {candidate_id, passed}, each prospect once';
  end if;

  select id into v_running
    from public.rush_bid_votes where chapter_id = p_chapter_id and status = 'open';
  if v_running is not null then
    return jsonb_build_object('ok', false, 'reason', 'already_running', 'vote_id', v_running);
  end if;

  v_ready := array(select public.rush_bid_ready_candidates(p_chapter_id));
  if exists (select 1 from jsonb_to_recordset(p_results) as r (candidate_id uuid)
              where r.candidate_id <> all (v_ready)) then
    return jsonb_build_object('ok', false, 'reason', 'not_ready');
  end if;

  insert into public.rush_bid_votes (chapter_id, mode, status, started_by, ended_at)
  values (p_chapter_id, 'outside', 'ended', p_actor_id, now())
  returning id into v_vote_id;
  insert into public.rush_bid_vote_names
    (vote_id, chapter_id, candidate_id, position, status, closed_at, result)
  select v_vote_id, p_chapter_id, r.candidate_id,
         row_number() over (order by array_position(v_ready, r.candidate_id)),
         'closed', now(), case when r.passed then 'passed' else 'not_passed' end
    from jsonb_to_recordset(p_results) as r (candidate_id uuid, passed boolean);

  perform public.rush_bid_vote_signal(p_chapter_id, 'change');
  return jsonb_build_object('ok', true, 'vote_id', v_vote_id);
end;
$$;

-- Voting ..............................................

-- Leaves or changes a ballot on an open name. Answers `voted`, how many have,
-- and the vote's `mode`.
-- Reasons: `not_found`, `closed`, `not_a_voter` and `no_abstain`.
create or replace function public.cast_rush_bid_vote(
  p_chapter_id uuid,
  p_name_id    uuid,
  p_user_id    uuid,
  p_answer     text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_name  public.rush_bid_vote_names;
  v_vote  public.rush_bid_votes;
  v_voted integer;
begin
  -- Refused here, and without repeating it: a failed check on the table would
  -- print the row, answer included.
  if p_answer is null or p_answer not in ('yes', 'no', 'abstain') then
    raise exception 'unknown bid vote answer';
  end if;

  select * into v_name
    from public.rush_bid_vote_names
   where id = p_name_id and chapter_id = p_chapter_id
   for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  -- Read after the lock, so an extension it waited for counts.
  select * into v_vote from public.rush_bid_votes where id = v_name.vote_id;
  if v_name.status <> 'open' or public.rush_bid_vote_time_up(v_vote) then
    return jsonb_build_object('ok', false, 'reason', 'closed');
  end if;
  if not exists (select 1 from public.rush_bid_vote_voters
                  where name_id = p_name_id and user_id = p_user_id) then
    return jsonb_build_object('ok', false, 'reason', 'not_a_voter');
  end if;
  if p_answer = 'abstain' and not v_name.can_abstain then
    return jsonb_build_object('ok', false, 'reason', 'no_abstain');
  end if;

  update public.rush_bid_vote_ballots set answer = p_answer
   where name_id = p_name_id and user_id = p_user_id;
  if found then
    select count(*) into v_voted from public.rush_bid_vote_ballots where name_id = p_name_id;
  else
    insert into public.rush_bid_vote_ballots (name_id, user_id, answer)
    values (p_name_id, p_user_id, p_answer);
    select count(*) into v_voted from public.rush_bid_vote_ballots where name_id = p_name_id;
    perform public.rush_bid_vote_signal(v_vote.id, 'count', jsonb_build_object(
      'name_id', p_name_id, 'round', v_name.round, 'voted', v_voted));
  end if;
  return jsonb_build_object('ok', true, 'voted', v_voted, 'mode', v_vote.mode);
end;
$$;

-- One person's reading of a vote's names, in order: how many have voted on
-- each, whether they are on its list, and their own answer. Turnout only: a
-- split is on the name's row, and only once it is closed.
create or replace function public.rush_bid_vote_names_for(
  p_chapter_id uuid,
  p_vote_id    uuid,
  p_user_id    uuid
)
returns table (name_id uuid, voted integer, is_voter boolean, answer text)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select n.id,
         coalesce(
           n.yes_count + n.no_count + n.abstain_count,
           (select count(*)::integer from public.rush_bid_vote_ballots b where b.name_id = n.id)
         ),
         exists (select 1 from public.rush_bid_vote_voters w
                  where w.name_id = n.id and w.user_id = p_user_id),
         (select b.answer from public.rush_bid_vote_ballots b
           where b.name_id = n.id and b.user_id = p_user_id)
    from public.rush_bid_vote_names n
   where n.vote_id = p_vote_id and n.chapter_id = p_chapter_id
   order by n.position;
$$;

-- Running a vote in the room ..........................

-- Opens a waiting or skipped name, or votes again on a closed one. A name that
-- is open already stays as it is.
-- Reasons: `not_found`, `ended` (the vote or the name), `wrong_mode` (not a
-- vote in the room), `prospect_closed`, `another_open` and `no_voters`.
create or replace function public.open_rush_bid_vote_name(
  p_chapter_id uuid,
  p_name_id    uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_candidate public.rush_candidates;
  v_vote      public.rush_bid_votes;
  v_name      public.rush_bid_vote_names;
begin
  -- The prospect first, so one closed or marked meanwhile either stops this or
  -- waits, and then ends the name it opened.
  select rc.* into v_candidate
    from public.rush_candidates rc
    join public.rush_bid_vote_names n on n.candidate_id = rc.id
   where n.id = p_name_id and n.chapter_id = p_chapter_id
   for share of rc;
  select v.* into v_vote
    from public.rush_bid_votes v
    join public.rush_bid_vote_names n on n.vote_id = v.id
   where n.id = p_name_id and n.chapter_id = p_chapter_id
   for update of v;
  select * into v_name
    from public.rush_bid_vote_names
   where id = p_name_id and candidate_id = v_candidate.id
   for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;

  if v_vote.status = 'ended' then
    return jsonb_build_object('ok', false, 'reason', 'ended');
  end if;
  if v_vote.mode <> 'room' then
    return jsonb_build_object('ok', false, 'reason', 'wrong_mode');
  end if;
  if not public.rush_candidate_up_for_bid(v_candidate) then
    return jsonb_build_object('ok', false, 'reason', 'prospect_closed');
  end if;
  if v_name.status = 'ended' then
    return jsonb_build_object('ok', false, 'reason', 'ended');
  end if;
  if v_name.status = 'open' then
    return jsonb_build_object('ok', true, 'vote_id', v_vote.id);
  end if;
  if exists (select 1 from public.rush_bid_vote_names
              where vote_id = v_vote.id and status = 'open') then
    return jsonb_build_object('ok', false, 'reason', 'another_open');
  end if;
  if not public.rush_bid_vote_freeze_name(p_name_id) then
    return jsonb_build_object('ok', false, 'reason', 'no_voters');
  end if;

  perform public.rush_bid_vote_signal(p_chapter_id, 'change');
  return jsonb_build_object('ok', true, 'vote_id', v_vote.id);
end;
$$;

-- Leaves the open name without a result, and opens the next waiting one: the
-- first after it in board order, else the first of all. Answers `opened`, that
-- name's id, or null when none is waiting or nobody could vote on it. A name
-- that is skipped already stays so.
-- Reasons: `not_found`, `ended`, `wrong_mode` and `not_open`.
create or replace function public.skip_rush_bid_vote_name(
  p_chapter_id uuid,
  p_name_id    uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_vote public.rush_bid_votes;
  v_name public.rush_bid_vote_names;
  v_next uuid;
begin
  select v.* into v_vote
    from public.rush_bid_votes v
    join public.rush_bid_vote_names n on n.vote_id = v.id
   where n.id = p_name_id and n.chapter_id = p_chapter_id
   for update of v;
  select * into v_name
    from public.rush_bid_vote_names
   where id = p_name_id and chapter_id = p_chapter_id
   for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  if v_vote.status = 'ended' then
    return jsonb_build_object('ok', false, 'reason', 'ended');
  end if;
  if v_vote.mode <> 'room' then
    return jsonb_build_object('ok', false, 'reason', 'wrong_mode');
  end if;
  if v_name.status = 'skipped' then
    return jsonb_build_object('ok', true, 'vote_id', v_vote.id, 'opened', null);
  end if;
  if v_name.status <> 'open' then
    return jsonb_build_object('ok', false, 'reason', 'not_open');
  end if;

  perform public.rush_bid_vote_drop_names(array[p_name_id], 'skipped');
  select n.id into v_next
    from public.rush_bid_vote_names n
   where n.vote_id = v_vote.id and n.status = 'waiting'
   order by n.position < v_name.position, n.position
   limit 1
   for update;
  if v_next is not null and not public.rush_bid_vote_freeze_name(v_next) then
    v_next := null;
  end if;

  perform public.rush_bid_vote_signal(p_chapter_id, 'change');
  return jsonb_build_object('ok', true, 'vote_id', v_vote.id, 'opened', v_next);
end;
$$;

-- Closing, extending and ending .......................

-- In the room, `p_name_id` is the name to settle and `p_vote_id` may be null.
-- For a day vote `p_name_id` is null and every open name closes early. Answers
-- `settled` and `short`, how many names went each way, and `ended`, whether the
-- vote did. What is closed already stays as it is, with zeros.
-- Reasons: `not_found`, `wrong_mode`, `ended` and `not_open` (the name has no
-- result to give) and `too_few` (in the room, short of quorum).
create or replace function public.close_rush_bid_vote(
  p_chapter_id uuid,
  p_vote_id    uuid,
  p_name_id    uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_vote   public.rush_bid_votes;
  v_name   public.rush_bid_vote_names;
  v_closed jsonb := jsonb_build_object('settled', 0, 'short', 0, 'ended', false);
begin
  select v.* into v_vote
    from public.rush_bid_votes v
   where v.chapter_id = p_chapter_id
     and v.id = coalesce(p_vote_id, (select n.vote_id from public.rush_bid_vote_names n
                                      where n.id = p_name_id))
   for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  if v_vote.mode <> (case when p_name_id is null then 'until' else 'room' end) then
    return jsonb_build_object('ok', false, 'reason', 'wrong_mode');
  end if;

  if p_name_id is null then
    if v_vote.status = 'open' then
      v_closed := public.rush_bid_vote_close_day(v_vote.id);
    end if;
  else
    select * into v_name
      from public.rush_bid_vote_names where id = p_name_id and vote_id = v_vote.id
     for update;
    if not found then
      return jsonb_build_object('ok', false, 'reason', 'not_found');
    end if;
    if v_name.status <> 'closed' then
      if v_vote.status = 'ended' then
        return jsonb_build_object('ok', false, 'reason', 'ended');
      end if;
      if v_name.status <> 'open' then
        return jsonb_build_object('ok', false, 'reason', 'not_open');
      end if;
      if not public.rush_bid_vote_settle_name(p_name_id) then
        return jsonb_build_object('ok', false, 'reason', 'too_few');
      end if;
      v_closed := v_closed || jsonb_build_object('settled', 1);
    end if;
  end if;

  if v_closed <> jsonb_build_object('settled', 0, 'short', 0, 'ended', false) then
    perform public.rush_bid_vote_signal(p_chapter_id, 'change');
  end if;
  return jsonb_build_object('ok', true, 'vote_id', v_vote.id) || v_closed;
end;
$$;

-- Keeps a day vote's short names open another day, with the same voters, rules
-- and ballots. Answers `closes_at` and `reopened`, how many names.
-- Reasons: `not_found`, `ended`, `wrong_mode` and `nothing_short`.
create or replace function public.extend_rush_bid_vote(
  p_chapter_id uuid,
  p_vote_id    uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_vote     public.rush_bid_votes;
  v_reopened integer;
begin
  select * into v_vote
    from public.rush_bid_votes where id = p_vote_id and chapter_id = p_chapter_id
   for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  if v_vote.status = 'ended' then
    return jsonb_build_object('ok', false, 'reason', 'ended');
  end if;
  if v_vote.mode <> 'until' then
    return jsonb_build_object('ok', false, 'reason', 'wrong_mode');
  end if;

  update public.rush_bid_vote_names set status = 'open'
   where vote_id = p_vote_id and status = 'too_few';
  get diagnostics v_reopened = row_count;
  if v_reopened = 0 then
    return jsonb_build_object('ok', false, 'reason', 'nothing_short');
  end if;
  update public.rush_bid_votes
     set closes_at = greatest(closes_at, now()) + interval '1 day'
   where id = p_vote_id
  returning * into v_vote;

  perform public.rush_bid_vote_signal(p_chapter_id, 'change');
  return jsonb_build_object('ok', true, 'vote_id', p_vote_id,
    'closes_at', v_vote.closes_at, 'reopened', v_reopened);
end;
$$;

-- Ends a vote. Settled names stand and the rest end without a result. One that
-- has ended stays as it is.
-- Reasons: `not_found`, and `still_open` for a day vote whose names are open:
-- it is closed first, so nobody's ballot is thrown away uncounted.
create or replace function public.end_rush_bid_vote(
  p_chapter_id uuid,
  p_vote_id    uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_vote public.rush_bid_votes;
begin
  select * into v_vote
    from public.rush_bid_votes where id = p_vote_id and chapter_id = p_chapter_id
   for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  if v_vote.status = 'open' then
    if v_vote.mode = 'until' and exists (
      select 1 from public.rush_bid_vote_names where vote_id = p_vote_id and status = 'open'
    ) then
      return jsonb_build_object('ok', false, 'reason', 'still_open');
    end if;
    perform public.rush_bid_vote_finish(p_vote_id);
    perform public.rush_bid_vote_signal(p_chapter_id, 'change');
  end if;
  return jsonb_build_object('ok', true, 'vote_id', p_vote_id);
end;
$$;

-- Closes the day votes whose time has come and ends the room votes 12 hours
-- old, in one chapter or in all of them, however long ago that was. Answers
-- `votes`, one entry for each that this call changed (`vote_id`, `chapter_id`,
-- `mode`, `started_by`, `settled`, `short`), so of several callers one tells
-- the person who started it. A day vote waiting only on its runner, for its
-- short names, is left alone. A call for one chapter waits for whoever is
-- settling its vote, so a read after it never shows a name open past its time;
-- the sweep over all of them skips that vote instead.
create or replace function public.settle_due_rush_bid_votes(p_chapter_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_vote   public.rush_bid_votes;
  v_closed jsonb;
  v_votes  jsonb := '[]'::jsonb;
begin
  if p_chapter_id is not null then
    perform 1 from public.rush_bid_votes v
      where v.chapter_id = p_chapter_id and v.status = 'open' and public.rush_bid_vote_time_up(v)
        for update;
  end if;
  for v_vote in
    select v.* from public.rush_bid_votes v
     where v.status = 'open'
       and (p_chapter_id is null or v.chapter_id = p_chapter_id)
       and public.rush_bid_vote_time_up(v)
     order by v.id
     for update skip locked
  loop
    if v_vote.mode = 'room' then
      perform public.rush_bid_vote_finish(v_vote.id);
      v_closed := jsonb_build_object('settled', 0, 'short', 0);
    else
      v_closed := public.rush_bid_vote_close_day(v_vote.id);
      continue when v_closed = jsonb_build_object('settled', 0, 'short', 0, 'ended', false);
      v_closed := v_closed - 'ended';
    end if;
    perform public.rush_bid_vote_signal(v_vote.chapter_id, 'change');
    v_votes := v_votes || (jsonb_build_object(
      'vote_id', v_vote.id, 'chapter_id', v_vote.chapter_id,
      'mode', v_vote.mode, 'started_by', v_vote.started_by) || v_closed);
  end loop;
  return jsonb_build_object('ok', true, 'votes', v_votes);
end;
$$;

-- 5. What else ends a name or empties a list -------------------------------------

-- A prospect who is closed, withdraws, is given a bid, joins or is linked to an
-- account, whatever path did it. The vote itself runs on, for its runner or its
-- time to end.
create or replace function public.rush_bid_vote_prospect_gone()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_names uuid[];
begin
  if public.rush_candidate_up_for_bid(new) then
    return null;
  end if;
  v_names := array(
    select n.id from public.rush_bid_vote_names n
     where n.candidate_id = new.id and n.status in ('waiting', 'open', 'too_few')
     order by n.id
     for update
  );
  if cardinality(v_names) > 0 then
    perform public.rush_bid_vote_drop_names(v_names, 'ended');
    perform public.rush_bid_vote_signal(new.chapter_id, 'change');
  end if;
  return null;
end;
$$;

drop trigger if exists rush_candidates_end_bid_vote_names on public.rush_candidates;
create trigger rush_candidates_end_bid_vote_names
  after update of closed_reason, withdrew_at, bid_state, user_id on public.rush_candidates
  for each row execute function public.rush_bid_vote_prospect_gone();

-- A deleted role: it leaves who votes, and an empty list is Actives again.
create or replace function public.rush_bid_vote_role_gone()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.rush_settings
     set vote_role_ids = nullif(array_remove(vote_role_ids, old.id), '{}'::uuid[])
   where chapter_id = old.chapter_id and old.id = any (vote_role_ids);
  return null;
end;
$$;

drop trigger if exists roles_strip_bid_vote_roles on public.roles;
create trigger roles_strip_bid_vote_roles
  after delete on public.roles
  for each row execute function public.rush_bid_vote_role_gone();

-- A deleted account: `anonymize_user` keeps the `users` row, so nothing
-- cascades from it. The ballots go with the voter rows. Totals already stored
-- on a name stay.
create or replace function public.rush_bid_vote_user_gone()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  delete from public.rush_bid_vote_voters where user_id = new.id;
  return null;
end;
$$;

drop trigger if exists users_drop_bid_vote_ballots on public.users;
create trigger users_drop_bid_vote_ballots
  after update of deleted_at on public.users
  for each row
  when (new.deleted_at is not null and old.deleted_at is null)
  execute function public.rush_bid_vote_user_gone();

-- Who may call what ...................................

-- The helpers and trigger functions are for the functions here alone.
revoke all on function
  public.rush_bid_vote_signal(uuid, text, jsonb),
  public.rush_candidate_up_for_bid(public.rush_candidates),
  public.rush_bid_ready_candidates(uuid),
  public.rush_bid_vote_time_up(public.rush_bid_votes),
  public.rush_bid_vote_freeze_name(uuid),
  public.rush_bid_vote_settle_name(uuid),
  public.rush_bid_vote_drop_names(uuid[], text),
  public.rush_bid_vote_finish(uuid),
  public.rush_bid_vote_close_day(uuid),
  public.rush_bid_vote_prospect_gone(),
  public.rush_bid_vote_role_gone(),
  public.rush_bid_vote_user_gone()
  from public, anon, authenticated, service_role;

revoke all on function
  public.rush_bid_vote_members(uuid),
  public.start_rush_bid_vote(uuid, uuid, text, timestamptz),
  public.record_rush_bid_vote_results(uuid, uuid, jsonb),
  public.cast_rush_bid_vote(uuid, uuid, uuid, text),
  public.rush_bid_vote_names_for(uuid, uuid, uuid),
  public.open_rush_bid_vote_name(uuid, uuid),
  public.skip_rush_bid_vote_name(uuid, uuid),
  public.close_rush_bid_vote(uuid, uuid, uuid),
  public.extend_rush_bid_vote(uuid, uuid),
  public.end_rush_bid_vote(uuid, uuid),
  public.settle_due_rush_bid_votes(uuid)
  from public, anon, authenticated;
grant execute on function
  public.rush_bid_vote_members(uuid),
  public.start_rush_bid_vote(uuid, uuid, text, timestamptz),
  public.record_rush_bid_vote_results(uuid, uuid, jsonb),
  public.cast_rush_bid_vote(uuid, uuid, uuid, text),
  public.rush_bid_vote_names_for(uuid, uuid, uuid),
  public.open_rush_bid_vote_name(uuid, uuid),
  public.skip_rush_bid_vote_name(uuid, uuid),
  public.close_rush_bid_vote(uuid, uuid, uuid),
  public.extend_rush_bid_vote(uuid, uuid),
  public.end_rush_bid_vote(uuid, uuid),
  public.settle_due_rush_bid_votes(uuid)
  to service_role;

-- 6. Folding two prospects keeps the votes on either -----------------------------

-- As in 20261223054924_rush_marks_by_hand.sql, with the two steps about votes.
create or replace function public.link_interest_form_namesake(
  p_chapter_id uuid,
  p_candidate_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_form record;
  v_manual record;
  v_link_id uuid;
begin
  select * into v_form
    from public.rush_candidates
   where id = p_candidate_id and chapter_id = p_chapter_id and origin = 'pnm'
   for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;

  select s.link_candidate_id into v_link_id
    from public.interest_form_submissions s
   where s.chapter_id = p_chapter_id and s.candidate_id = p_candidate_id
     and s.link_candidate_id is not null
   order by s.created_at desc
   limit 1;
  if v_link_id is null then
    return jsonb_build_object('ok', false, 'reason', 'no_namesake');
  end if;

  -- Still unlinked: no PNM, and no submission points at it. A link at a
  -- chapter with no school carries no PNM, so the submissions are its mark.
  -- The submissions are checked after the lock, in a statement of its own,
  -- so a link that waited on another sees the submissions it moved.
  select * into v_manual
    from public.rush_candidates rc
   where rc.id = v_link_id and rc.chapter_id = p_chapter_id
     and rc.origin = 'manual' and rc.pnm_id is null
   for update;
  if found and exists (
    select 1 from public.interest_form_submissions s where s.candidate_id = v_manual.id
  ) then
    v_manual := null;
  end if;
  if v_manual.id is null then
    -- Gone, or linked to someone else since: the offer is stale.
    update public.interest_form_submissions
       set link_candidate_id = null
     where chapter_id = p_chapter_id and candidate_id = p_candidate_id;
    return jsonb_build_object('ok', false, 'reason', 'no_namesake');
  end if;

  -- A bid given or a join is undone first, so neither is lost by a link.
  if v_form.bid_state in ('extended', 'accepted') then
    return jsonb_build_object('ok', false, 'reason', 'has_bid');
  end if;

  -- A bid vote still to settle on either one ends first: their voters answered
  -- about one prospect, not about both.
  if exists (
    select 1 from public.rush_bid_vote_names n
     where n.candidate_id in (v_form.id, v_manual.id)
       and n.status not in ('closed', 'ended')
  ) then
    return jsonb_build_object('ok', false, 'reason', 'vote_running');
  end if;

  -- One candidate per PNM in a chapter: free the PNM before it moves.
  update public.rush_candidates set pnm_id = null where id = v_form.id;
  update public.rush_candidates
     set pnm_id = v_form.pnm_id,
         withdrew_at = v_form.withdrew_at,
         user_id = coalesce(user_id, v_form.user_id),
         owner_id = coalesce(owner_id, v_form.owner_id),
         follow_up_on = coalesce(follow_up_on, v_form.follow_up_on),
         follow_up_note = case when follow_up_on is null
           then v_form.follow_up_note else follow_up_note end,
         follow_up_user_id = case when follow_up_on is null
           then v_form.follow_up_user_id else follow_up_user_id end,
         last_contact_on = greatest(last_contact_on, v_form.last_contact_on),
         last_contact_by = case
           when v_form.last_contact_on is not null
            and (last_contact_on is null or v_form.last_contact_on > last_contact_on)
           then v_form.last_contact_by else last_contact_by end
   where id = v_manual.id;
  -- Still where every hand add starts: the form prospect's progress counts.
  update public.rush_candidates rc
     set stage = v_form.stage, closed_reason = v_form.closed_reason
   where rc.id = v_manual.id
     and exists (select 1 from public.rush_stages s
                  where s.chapter_id = p_chapter_id and s.key = rc.stage
                    and s.category = 'new');

  insert into public.rush_candidate_tags (candidate_id, tag_id, chapter_id, created_at)
  select v_manual.id, t.tag_id, t.chapter_id, t.created_at
    from public.rush_candidate_tags t where t.candidate_id = v_form.id
  on conflict do nothing;
  insert into public.rush_candidate_ratings (candidate_id, chapter_id, rater_id, rating, created_at, updated_at)
  select v_manual.id, r.chapter_id, r.rater_id, r.rating, r.created_at, r.updated_at
    from public.rush_candidate_ratings r where r.candidate_id = v_form.id
  on conflict do nothing;
  insert into public.rush_candidate_votes (candidate_id, chapter_id, voter_id, created_at)
  select v_manual.id, v.chapter_id, v.voter_id, v.created_at
    from public.rush_candidate_votes v where v.candidate_id = v_form.id
  on conflict do nothing;
  update public.rush_candidate_notes set candidate_id = v_manual.id
   where candidate_id = v_form.id;
  update public.rush_candidate_contacts set candidate_id = v_manual.id
   where candidate_id = v_form.id;
  update public.interest_form_submissions
     set candidate_id = v_manual.id, link_candidate_id = null
   where candidate_id = v_form.id;
  update public.invites set rush_candidate_id = v_manual.id
   where rush_candidate_id = v_form.id;
  -- One name per prospect in a vote. Where both were in the same one, a result
  -- beats none, and of two the hand-added prospect's stays, as with ratings.
  delete from public.rush_bid_vote_names kept
   using public.rush_bid_vote_names moving
   where kept.candidate_id = v_manual.id and moving.candidate_id = v_form.id
     and moving.vote_id = kept.vote_id
     and kept.result is null and moving.result is not null;
  update public.rush_bid_vote_names n set candidate_id = v_manual.id
   where n.candidate_id = v_form.id
     and not exists (select 1 from public.rush_bid_vote_names kept
                      where kept.vote_id = n.vote_id and kept.candidate_id = v_manual.id);
  update public.interest_form_submissions
     set link_candidate_id = null
   where link_candidate_id = v_manual.id;

  delete from public.rush_candidates where id = v_form.id;

  return jsonb_build_object('ok', true, 'candidate_id', v_manual.id);
end;
$$;

-- 7. The live topics -------------------------------------------------------------

-- Who may hear how many have voted: a member of the vote's chapter who is on
-- one of its voter lists or may run votes. `members.role_ids` is unchecked
-- text, compared as `rush_bid_vote_members` does.
create or replace function public.realtime_can_read_bid_vote_scope(p_vote_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
      from public.rush_bid_votes v
      join public.members m on m.chapter_id = v.chapter_id
      join public.users u on u.id = m.user_id
     where v.id = p_vote_id
       and u.supabase_auth_id = auth.uid()
       and (
         exists (
           select 1
             from public.rush_bid_vote_names n
             join public.rush_bid_vote_voters w on w.name_id = n.id
            where n.vote_id = v.id and w.user_id = u.id
         )
         or exists (
           select 1
             from public.roles r
             join unnest(m.role_ids) held on lower(held) = r.id::text
            where r.chapter_id = v.chapter_id
              and r.permissions && array['*', 'rush:run_vote']
         )
       )
  );
$$;

-- The policy below runs as the person joining, so they keep this one grant.
revoke all on function public.realtime_can_read_bid_vote_scope(uuid) from public, anon;
grant execute on function public.realtime_can_read_bid_vote_scope(uuid)
  to authenticated, service_role;

-- The read policy as in 20261223042534_chat_signals_broadcast.sql, re-created
-- whole with the two `bid-vote` arms. Any member of the chapter may listen on
-- `bid-vote:`, so what is sent there says only that something changed.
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
