-- The recruitment bounty board, slice 1 (#9507): bounties a chapter posts for
-- recruitment work, members' claims with proof, and a ledger of rush points
-- kept apart from `point_transactions`.
-- Behavior: spec/behavior/rush.md § Bounties.
--
-- WHAT CHANGES
--   Four new tables, all chapter-private: RLS on with no policy, reached only
--   through the API's service-role client, which scopes every read to the
--   caller's chapter and checks the `rush:*` keys (as the pipeline's tables).
--   - rush_bounty_seasons: the chapter's bounty season. Slice 1 opens one the
--     first time a bounty is posted; closing one comes with prizes (slice 2).
--   - rush_bounties: what a key holder posted, its rush points and limits.
--   - rush_bounty_claims: one member's go at one bounty, from taking a seat
--     (or turning in straight away) to confirmed or given back.
--   - rush_point_entries: the rush points ledger. Append-only: an update is
--     refused, and a row only goes when its chapter does.
--   Two functions, both callable only by the API's service role:
--   - take_rush_bounty: a claim, under a lock on the bounty, so its seats and
--     a member's limit can't be passed by two requests at once.
--   - confirm_rush_bounty_claim: moves a turned-in claim to confirmed and
--     writes its ledger row in the same transaction, as
--     confirm_task_completion does for tasks. It pays what the claim was
--     worth when it was turned in, so changing a bounty's points never
--     reprices a claim already waiting.
--   Nothing writes `point_transactions`, so house standings never move.
--
-- Promotion: additive only. Apply before the API that reads it; the API
-- before it doesn't know the tables are there. No data is written and nothing
-- is done by hand. Check:
--   select count(*) from public.rush_bounties;  -- 0, and no error
--
-- Rollback: a forward migration that drops, in order,
--   function public.confirm_rush_bounty_claim(uuid, uuid, uuid),
--   function public.take_rush_bounty(uuid, uuid, uuid, text, text, uuid),
--   table public.rush_point_entries, public.rush_bounty_claims,
--   public.rush_bounties, public.rush_bounty_seasons,
--   function public.refuse_rush_point_entry_change().

-- 1. Seasons --------------------------------------------------------------------

create table if not exists public.rush_bounty_seasons (
  id uuid primary key default gen_random_uuid(),
  chapter_id uuid not null references public.chapters (id) on delete cascade,
  started_at timestamptz not null default now(),
  started_by uuid references public.users (id) on delete restrict,
  ended_at timestamptz,
  unique (id, chapter_id)
);

-- One open season per chapter.
create unique index if not exists rush_bounty_seasons_one_open_idx
  on public.rush_bounty_seasons (chapter_id)
  where ended_at is null;
create index if not exists rush_bounty_seasons_started_by_idx
  on public.rush_bounty_seasons (started_by);

-- 2. Bounties -------------------------------------------------------------------

create table if not exists public.rush_bounties (
  id uuid primary key default gen_random_uuid(),
  chapter_id uuid not null,
  season_id uuid not null,
  title text not null
    constraint rush_bounties_title_len
    check (char_length(btrim(title)) between 1 and 80),
  details text
    constraint rush_bounties_details_len
    check (details is null or char_length(btrim(details)) between 1 and 500),
  points integer not null
    constraint rush_bounties_points_range check (points between 1 and 10000),
  -- How many times one member can be paid for it; null is every time.
  per_member integer
    constraint rush_bounties_per_member_range
    check (per_member is null or per_member between 1 and 100),
  -- How many members can have it at once, counting those paid; null is no
  -- limit. A bounty with seats is taken before it is turned in.
  seats integer
    constraint rush_bounties_seats_range
    check (seats is null or seats between 1 and 500),
  -- The proof names a prospect in the pipeline.
  needs_prospect boolean not null default false,
  -- The last day it can be turned in, in the chapter's own calendar.
  ends_on date,
  posted_by uuid not null references public.users (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Taken down early by a key holder. Claims already turned in still count.
  ended_at timestamptz,
  unique (id, chapter_id),
  foreign key (season_id, chapter_id)
    references public.rush_bounty_seasons (id, chapter_id) on delete cascade
);

create index if not exists rush_bounties_chapter_season_idx
  on public.rush_bounties (chapter_id, season_id, created_at desc);
create index if not exists rush_bounties_season_idx
  on public.rush_bounties (season_id);
create index if not exists rush_bounties_posted_by_idx
  on public.rush_bounties (posted_by);

-- 3. Claims ---------------------------------------------------------------------

create table if not exists public.rush_bounty_claims (
  id uuid primary key default gen_random_uuid(),
  chapter_id uuid not null,
  bounty_id uuid not null,
  member_id uuid not null references public.users (id) on delete restrict,
  status text not null
    constraint rush_bounty_claims_status
    check (status in ('working', 'turned_in', 'sent_back', 'confirmed', 'given_back')),
  proof_note text
    constraint rush_bounty_claims_proof_note_len
    check (proof_note is null or char_length(btrim(proof_note)) between 1 and 500),
  candidate_id uuid,
  turned_in_at timestamptz,
  sent_back_reason text
    constraint rush_bounty_claims_sent_back_reason_len
    check (sent_back_reason is null or char_length(btrim(sent_back_reason)) between 1 and 300),
  sent_back_at timestamptz,
  decided_by uuid references public.users (id) on delete restrict,
  confirmed_at timestamptz,
  -- What the bounty was worth when the claim was last turned in: what a
  -- confirm pays, so a change to the bounty's points after that, by anyone,
  -- pays nothing different for a claim already waiting.
  points_due integer
    constraint rush_bounty_claims_points_due_range
    check (points_due is null or points_due between 1 and 10000),
  -- What the confirm paid.
  points_paid integer
    constraint rush_bounty_claims_points_paid_range
    check (points_paid is null or points_paid between 1 and 10000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, chapter_id),
  constraint rush_bounty_claims_turned_in_has_proof
    check (status in ('working', 'given_back') or proof_note is not null),
  constraint rush_bounty_claims_turned_in_has_price
    check (status not in ('turned_in', 'confirmed') or points_due is not null),
  constraint rush_bounty_claims_confirmed_is_paid
    check ((status = 'confirmed') = (confirmed_at is not null and points_paid is not null)),
  foreign key (bounty_id, chapter_id)
    references public.rush_bounties (id, chapter_id) on delete cascade,
  -- Deleting a prospect keeps the claim and drops the link.
  foreign key (candidate_id, chapter_id)
    references public.rush_candidates (id, chapter_id) on delete set null (candidate_id)
);

-- A member has at most one claim in play per bounty; a confirmed or given
-- back one frees them to start the next (up to the bounty's per_member).
create unique index if not exists rush_bounty_claims_one_open_idx
  on public.rush_bounty_claims (bounty_id, member_id)
  where status in ('working', 'turned_in', 'sent_back');
create index if not exists rush_bounty_claims_chapter_status_idx
  on public.rush_bounty_claims (chapter_id, status);
create index if not exists rush_bounty_claims_member_idx
  on public.rush_bounty_claims (member_id);
create index if not exists rush_bounty_claims_decided_by_idx
  on public.rush_bounty_claims (decided_by);
create index if not exists rush_bounty_claims_candidate_idx
  on public.rush_bounty_claims (candidate_id)
  where candidate_id is not null;

-- 4. Rush points ledger ---------------------------------------------------------

create table if not exists public.rush_point_entries (
  id uuid primary key default gen_random_uuid(),
  chapter_id uuid not null,
  season_id uuid not null,
  member_id uuid not null references public.users (id) on delete restrict,
  amount integer not null
    constraint rush_point_entries_amount_range
    check (amount <> 0 and amount between -100000 and 100000),
  kind text not null
    constraint rush_point_entries_kind check (kind in ('bounty')),
  -- The claim it paid; one entry per claim.
  claim_id uuid unique,
  entered_by uuid references public.users (id) on delete restrict,
  created_at timestamptz not null default now(),
  constraint rush_point_entries_bounty_has_claim
    check (kind <> 'bounty' or claim_id is not null),
  foreign key (season_id, chapter_id)
    references public.rush_bounty_seasons (id, chapter_id) on delete cascade,
  foreign key (claim_id, chapter_id)
    references public.rush_bounty_claims (id, chapter_id) on delete cascade
);

create index if not exists rush_point_entries_season_member_idx
  on public.rush_point_entries (season_id, member_id);
create index if not exists rush_point_entries_chapter_idx
  on public.rush_point_entries (chapter_id);
create index if not exists rush_point_entries_member_idx
  on public.rush_point_entries (member_id);
create index if not exists rush_point_entries_entered_by_idx
  on public.rush_point_entries (entered_by);

-- An entry is never changed. A correction is a new entry. Deletes are left to
-- the cascades from the chapter and the season, which remove the whole record.
create or replace function public.refuse_rush_point_entry_change()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  raise exception 'rush_point_entries is append-only';
end;
$$;

revoke all on function public.refuse_rush_point_entry_change()
  from public, anon, authenticated;

drop trigger if exists rush_point_entries_append_only on public.rush_point_entries;
create trigger rush_point_entries_append_only
  before update on public.rush_point_entries
  for each row execute function public.refuse_rush_point_entry_change();

-- 5. Access ---------------------------------------------------------------------

alter table public.rush_bounty_seasons enable row level security;
alter table public.rush_bounties enable row level security;
alter table public.rush_bounty_claims enable row level security;
alter table public.rush_point_entries enable row level security;
revoke all on table
  public.rush_bounty_seasons, public.rush_bounties,
  public.rush_bounty_claims, public.rush_point_entries
  from anon, authenticated;

comment on table public.rush_bounty_seasons is
  'A chapter''s bounty season (#9507): rush points and the board count within it. API only (RLS on, no policy).';
comment on table public.rush_bounties is
  'Recruitment work a chapter posts for rush points (#9507). API only (RLS on, no policy).';
comment on table public.rush_bounty_claims is
  'One member''s claim on a bounty, with its proof and the decision on it (#9507). API only (RLS on, no policy).';
comment on table public.rush_point_entries is
  'The rush points ledger (#9507), apart from point_transactions. Append-only. API only (RLS on, no policy).';

-- 6. Functions ------------------------------------------------------------------

-- Start a claim on a bounty: 'working' takes a seat, 'turned_in' hands in
-- proof straight away (only a bounty without seats). Locks the bounty row so
-- its seats and the member's limit are counted against every other claim.
-- Returns the new claim, or nothing with a reason the API turns into an error:
-- it raises with a message the API matches on.
create or replace function public.take_rush_bounty(
  p_bounty_id uuid,
  p_chapter_id uuid,
  p_member_id uuid,
  p_status text,
  p_proof_note text,
  p_candidate_id uuid
)
returns setof public.rush_bounty_claims
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_bounty public.rush_bounties;
  v_taken integer;
  v_mine integer;
  v_claim public.rush_bounty_claims;
begin
  select * into v_bounty
    from public.rush_bounties
   where id = p_bounty_id and chapter_id = p_chapter_id
   for update;
  if not found then
    raise exception 'rush_bounty.not_found';
  end if;
  if v_bounty.ended_at is not null then
    raise exception 'rush_bounty.ended';
  end if;
  if p_status not in ('working', 'turned_in') then
    raise exception 'rush_bounty.bad_status';
  end if;
  if v_bounty.seats is not null and p_status <> 'working' then
    raise exception 'rush_bounty.take_first';
  end if;
  if v_bounty.seats is null and p_status <> 'turned_in' then
    raise exception 'rush_bounty.no_seats_to_take';
  end if;

  if v_bounty.per_member is not null then
    select count(*) into v_mine
      from public.rush_bounty_claims
     where bounty_id = p_bounty_id
       and member_id = p_member_id
       and status <> 'given_back';
    if v_mine >= v_bounty.per_member then
      raise exception 'rush_bounty.limit_reached';
    end if;
  end if;

  if v_bounty.seats is not null then
    select count(*) into v_taken
      from public.rush_bounty_claims
     where bounty_id = p_bounty_id
       and status <> 'given_back';
    if v_taken >= v_bounty.seats then
      raise exception 'rush_bounty.full';
    end if;
  end if;

  insert into public.rush_bounty_claims (
    chapter_id, bounty_id, member_id, status, proof_note, candidate_id,
    turned_in_at, points_due
  )
  values (
    p_chapter_id, p_bounty_id, p_member_id, p_status,
    case when p_status = 'turned_in' then p_proof_note end,
    case when p_status = 'turned_in' then p_candidate_id end,
    case when p_status = 'turned_in' then now() end,
    case when p_status = 'turned_in' then v_bounty.points end
  )
  returning * into v_claim;

  return next v_claim;
end;
$$;

-- Confirm a turned-in claim and pay it, in one transaction. The update is a
-- compare-and-set on status, so of two confirms at once only one pays; the
-- other gets nothing back. The member can't be the one confirming.
create or replace function public.confirm_rush_bounty_claim(
  p_claim_id uuid,
  p_chapter_id uuid,
  p_decided_by uuid
)
returns setof public.rush_bounty_claims
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_claim public.rush_bounty_claims;
  v_season uuid;
begin
  -- Pays what the claim was worth when it was turned in (points_due), not
  -- what the bounty says now.
  update public.rush_bounty_claims
     set status = 'confirmed',
         decided_by = p_decided_by,
         confirmed_at = now(),
         points_paid = points_due,
         updated_at = now()
   where id = p_claim_id
     and chapter_id = p_chapter_id
     and status = 'turned_in'
     and member_id <> p_decided_by
  returning * into v_claim;

  if not found then
    return;
  end if;

  select season_id into v_season
    from public.rush_bounties
   where id = v_claim.bounty_id and chapter_id = p_chapter_id;

  insert into public.rush_point_entries (
    chapter_id, season_id, member_id, amount, kind, claim_id, entered_by
  )
  values (
    v_claim.chapter_id, v_season, v_claim.member_id,
    v_claim.points_due, 'bounty', v_claim.id, p_decided_by
  );

  return next v_claim;
end;
$$;

-- Both write for the API, whose guard chain checks the keys; lock EXECUTE to
-- the service role (as confirm_task_completion). The Supabase roles are
-- missing in bare Postgres (PGlite in CI), so each is guarded.
revoke execute on function public.take_rush_bounty(uuid, uuid, uuid, text, text, uuid) from public;
revoke execute on function public.confirm_rush_bounty_claim(uuid, uuid, uuid) from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke execute on function public.take_rush_bounty(uuid, uuid, uuid, text, text, uuid) from anon;
    revoke execute on function public.confirm_rush_bounty_claim(uuid, uuid, uuid) from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke execute on function public.take_rush_bounty(uuid, uuid, uuid, text, text, uuid) from authenticated;
    revoke execute on function public.confirm_rush_bounty_claim(uuid, uuid, uuid) from authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.take_rush_bounty(uuid, uuid, uuid, text, text, uuid) to service_role;
    grant execute on function public.confirm_rush_bounty_claim(uuid, uuid, uuid) to service_role;
  end if;
end
$$;
