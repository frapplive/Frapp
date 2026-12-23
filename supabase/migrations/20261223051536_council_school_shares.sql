-- What a council shares with its school (#8827, epic #5833;
-- `spec/behavior/ifc-recruitment.md` § The school's page).
--
-- A council officer adds an address at the school and ticks what it sees.
-- Whoever signs in to Frapp with that address, verified, reads that and
-- nothing more, until the council stops sharing.
--
-- * `council_school_shares`: one row per address a council shares with, and
--   the pieces ticked. The email telling the address is owed on the row
--   (`mail_due_at`), so one that didn't go is sent again, and one added
--   before Frapp approved the council waits for the approval.
-- * `council_master_list_data` is `council_master_list`'s body, lifted out so
--   the school's page reads the same people by the same rule.
--   `council_master_list` is that and its access log, as before.
-- * `council_school_list` is the same list for the school, logged with only
--   the fields the address was given. Phone numbers come only when `phone`
--   is one of them.
-- * Deleting an account deletes the shares to its address, or that it opened.
--
-- Posture: RLS on with no policy and no client grant; the API reaches the
-- table and the functions through the service role, and cuts the list down to
-- the ticked pieces before it answers (`schoolPageFor`).
--
-- Promotion: apply before the API that reads it. Nothing is backfilled.
-- Check: select count(*) from council_school_shares;  -- 0
-- Rollback: a forward migration that drops trigger users_drop_school_shares on
-- public.users, then functions users_drop_school_shares(),
-- claim_council_school_mail(integer, uuid) and
-- council_school_list(uuid, uuid, text[]), re-runs council_master_list from
-- 20261223034859_council_master_list.sql, then drops
-- council_master_list_data(uuid, text, boolean) and the table, once no
-- deployed API reads them.

create table if not exists public.council_school_shares (
  id            uuid primary key default gen_random_uuid(),
  council_id    uuid not null references public.chapters(id) on delete cascade,
  email         text not null
                constraint council_school_shares_email_check
                check (email = lower(btrim(email)) and char_length(email) between 3 and 320),
  pieces        text[] not null
                constraint council_school_shares_pieces_check
                check (cardinality(pieces) > 0 and pieces <@ array[
                  'numbers', 'chapter_numbers', 'names', 'emails', 'phones',
                  'joined', 'picks', 'chapters', 'officers']),
  -- A column, only with the list it sits in.
  constraint council_school_shares_columns_check
    check (('names' = any (pieces) or not pieces && array['emails', 'phones', 'joined', 'picks'])
       and ('chapters' = any (pieces) or not 'chapter_numbers' = any (pieces))),
  created_by    uuid references public.users(id) on delete set null,
  opened_by     uuid references public.users(id) on delete set null,
  opened_at     timestamptz,
  mail_due_at   timestamptz default now(),
  mail_attempts smallint not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint council_school_shares_address_key unique (council_id, email)
);

create index if not exists idx_council_school_shares_email
  on public.council_school_shares (email);
create index if not exists idx_council_school_shares_mail_due
  on public.council_school_shares (mail_due_at) where mail_due_at is not null;
create index if not exists idx_council_school_shares_created_by
  on public.council_school_shares (created_by) where created_by is not null;
create index if not exists idx_council_school_shares_opened_by
  on public.council_school_shares (opened_by) where opened_by is not null;

alter table public.council_school_shares enable row level security;
revoke all on table public.council_school_shares from anon, authenticated;

comment on table public.council_school_shares is
  'An address at the school and what the council shares with it (#8827). Deleting the row stops it. API only (RLS on, no policy).';
comment on column public.council_school_shares.pieces is
  'What the address sees: `SCHOOL_PIECES` in @repo/validation.';
comment on column public.council_school_shares.opened_by is
  'Whoever last read it signed in with this address, for the name beside it.';
comment on column public.council_school_shares.mail_due_at is
  'When the email telling the address goes next. Null: sent.';

-- The council's list, read once ------------------------------------------------

-- As `council_master_list` reads it, with nothing logged: its two callers do
-- that. A phone number is here only for a caller that asks (`p_phones`).
create or replace function public.council_master_list_data(
  p_council_id uuid,
  p_term       text,
  p_phones     boolean
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_council public.chapters;
  v_season public.council_recruitment_seasons;
  v_seasons jsonb;
  v_chapters jsonb;
  v_people jsonb;
begin
  select * into v_council from public.chapters where id = p_council_id;
  if v_council.id is null or v_council.kind <> 'council' then
    return null;
  end if;

  select * into v_season
    from public.council_recruitment_seasons s
   where s.council_id = p_council_id and (p_term is null or s.term = p_term)
   order by case s.status when 'open' then 0 when 'planned' then 1 else 2 end,
            case when s.status = 'planned' then s.opens_at end,
            s.opens_at desc
   limit 1;
  if p_term is not null and v_season.council_id is null then
    return null;
  end if;

  select coalesce(jsonb_agg(to_jsonb(s) order by s.opens_at desc), '[]'::jsonb)
    into v_seasons
    from public.council_recruitment_seasons s
   where s.council_id = p_council_id;

  if v_season.council_id is null then
    return jsonb_build_object(
      'season', null, 'seasons', v_seasons, 'chapters', '[]'::jsonb, 'people', '[]'::jsonb);
  end if;

  with members as (
    select c.id, c.name, c.branding
      from public.council_chapters cc
      join public.chapters c on c.id = cc.chapter_id
     where cc.council_id = p_council_id and cc.status = 'accepted'
  ), people as (
    select p.id, p.first_name, p.last_name, p.preferred_name, p.school_email,
           p.class_year, p.phone, p.phone is not null as has_phone,
           p.email_verified_at is not null as email_verified,
           r.created_at as registered_at, r.form_at, r.form_label
      from public.pnm_council_registrations r
      join public.pnms p on p.id = r.pnm_id
     where r.council_id = p_council_id and r.term = v_season.term
       and r.status <> 'withdrawn'
       -- Nobody until Frapp approves the council.
       and v_council.council_verified_at is not null
       and p.merged_into_id is null
       and p.school_id = v_council.council_school_id
  ), picks as (
    -- Sent up to this council, for this season or a later one (signing up
    -- again moves a pick's registration on), and made by this one's close.
    -- One without a registration is still the chapter's own.
    select i.pnm_id, i.chapter_id, i.own_form_at, i.source_label, i.bid_state,
           members.name as chapter_name
      from public.pnm_interests i
      join people on people.id = i.pnm_id
      join members on members.id = i.chapter_id
      join public.pnm_council_registrations sent
        on sent.id = i.registration_id and sent.council_id = p_council_id
      join public.council_recruitment_seasons sent_for
        on sent_for.council_id = sent.council_id and sent_for.term = sent.term
       and sent_for.closes_at >= v_season.closes_at
     where i.withdrawn_at is null and i.created_at <= v_season.closes_at
  ), by_person as (
    select pnm_id,
           jsonb_agg(jsonb_build_object(
             'chapter_id', chapter_id, 'form_at', own_form_at,
             'label', source_label, 'joined', bid_state = 'accepted')
             order by chapter_name, chapter_id) as picks
      from picks group by pnm_id
  )
  select
    (select coalesce(jsonb_agg(jsonb_build_object(
              'id', m.id, 'name', m.name, 'branding', m.branding,
              'interested', coalesce(n.interested, 0),
              'bids', coalesce(n.bids, 0),
              'bids_out', coalesce(n.bids_out, 0),
              'joined', coalesce(n.joined, 0))), '[]'::jsonb)
       from members m
       left join (
         select chapter_id, count(*) as interested,
                count(*) filter (where bid_state <> 'none') as bids,
                count(*) filter (where bid_state = 'extended') as bids_out,
                count(*) filter (where bid_state = 'accepted') as joined
           from picks group by chapter_id
       ) n on n.chapter_id = m.id),
    (select coalesce(jsonb_agg(
              (to_jsonb(people) - case when p_phones then '' else 'phone' end)
                || jsonb_build_object('picks', coalesce(b.picks, '[]'::jsonb))
              order by people.registered_at desc, people.id), '[]'::jsonb)
       from people left join by_person b on b.pnm_id = people.id)
    into v_chapters, v_people;

  return jsonb_build_object('season', to_jsonb(v_season), 'seasons', v_seasons,
                            'chapters', v_chapters, 'people', v_people);
end;
$$;

revoke all on function public.council_master_list_data(uuid, text, boolean)
  from public, anon, authenticated, service_role;

create or replace function public.council_master_list(
  p_council_id    uuid,
  p_term          text,
  p_actor_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_list jsonb := public.council_master_list_data(p_council_id, p_term, false);
begin
  insert into public.council_pnm_access_log (council_id, actor_user_id, pnm_id, fields)
  select p_council_id, p_actor_user_id, (person ->> 'id')::uuid,
         array['name', 'school_email', 'class_year', 'chapters']
    from jsonb_array_elements(v_list -> 'people') person;
  return v_list;
end;
$$;

revoke all on function public.council_master_list(uuid, text, uuid)
  from public, anon, authenticated;
grant execute on function public.council_master_list(uuid, text, uuid) to service_role;

-- The list for the school's page, for the season that matters now. `p_fields`
-- is what the reader is shown of each person: that much is logged, in the same
-- transaction, and nothing is when it's empty (counts only).
create or replace function public.council_school_list(
  p_council_id    uuid,
  p_actor_user_id uuid,
  p_fields        text[]
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_list jsonb := public.council_master_list_data(
    p_council_id, null, 'phone' = any (p_fields));
begin
  if cardinality(p_fields) > 0 then
    insert into public.council_pnm_access_log (council_id, actor_user_id, pnm_id, fields)
    select p_council_id, p_actor_user_id, (person ->> 'id')::uuid, p_fields
      from jsonb_array_elements(v_list -> 'people') person;
  end if;
  return v_list;
end;
$$;

revoke all on function public.council_school_list(uuid, uuid, text[])
  from public, anon, authenticated;
grant execute on function public.council_school_list(uuid, uuid, text[]) to service_role;

-- The email it owes ------------------------------------------------------------

-- Hands out each email that is due, once a try, and only for a council Frapp
-- approved. With `p_share_id`, the first try of the one just added.
create or replace function public.claim_council_school_mail(
  p_limit    integer,
  p_share_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_claimed jsonb;
begin
  with due as (
    select s.id
      from public.council_school_shares s
      join public.chapters c on c.id = s.council_id
     where s.mail_due_at <= now() and s.mail_attempts < 6
       and c.council_verified_at is not null
       and (p_share_id is null or (s.id = p_share_id and s.mail_attempts = 0))
     order by s.mail_due_at
     limit greatest(p_limit, 0)
     for update of s skip locked
  ), bumped as (
    update public.council_school_shares s
       set mail_attempts = s.mail_attempts + 1,
           mail_due_at = now() + interval '30 minutes' * power(2, s.mail_attempts)
      from due
     where s.id = due.id
    returning s.*
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', b.id, 'council_id', b.council_id, 'email', b.email,
           'pieces', b.pieces, 'attempts', b.mail_attempts,
           'council_name', c.name,
           'shared_by', case when u.deleted_at is null then u.display_name end)), '[]'::jsonb)
    into v_claimed
    from bumped b
    join public.chapters c on c.id = b.council_id
    left join public.users u on u.id = b.created_by;
  return v_claimed;
end;
$$;

revoke all on function public.claim_council_school_mail(integer, uuid)
  from public, anon, authenticated;
grant execute on function public.claim_council_school_mail(integer, uuid) to service_role;

-- A deleted account --------------------------------------------------------------

create or replace function public.users_drop_school_shares()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  delete from public.council_school_shares
   where opened_by = new.id or email = lower(btrim(old.email));
  return null;
end;
$$;

comment on function public.users_drop_school_shares() is
  'Deletes what councils shared with a deleted person''s school address.';

revoke execute on function public.users_drop_school_shares()
  from public, anon, authenticated;

drop trigger if exists users_drop_school_shares on public.users;
create trigger users_drop_school_shares
  after update on public.users
  for each row
  when (new.deleted_at is not null)
  execute function public.users_drop_school_shares();
