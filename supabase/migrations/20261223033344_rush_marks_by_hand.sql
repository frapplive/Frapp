-- Recruitment: bids are marked by hand, and joining marks itself (#8823;
-- `spec/behavior/ifc-recruitment.md` § Bids).
--
-- A chapter gives its bids outside Frapp and marks each one here, so
-- `rush_candidates.bid_state` has four values in use: `none`, `extended` (bid
-- given), `accepted` (joined) and `declined` (said no).
--
-- WHAT CHANGES
--
-- 1. `invites.rush_candidate_id`: the prospect an invite was sent from. When
--    it is redeemed, the API marks that prospect joined. Nullable, and set
--    null when the prospect is deleted, so the invite still works.
--
-- 2. `create_emailed_invites` writes it from each invite's JSON. JSON without
--    the key still inserts, with null.
--
-- 3. Seats not used yet: an invite saved for someone who accepted a bid
--    (`rush_candidates.bid_invite_id`) gets that prospect's id, so redeeming
--    it still marks them.
--
-- 4. Two old states: `rescinded` becomes `none` (taken back is not given) and
--    `expired` becomes `extended` (a bid was given), each with the
--    `bid_status` shipped phones read. `bid_expires_at` goes null on every
--    `extended` row: until the new API is live, the old one's hourly
--    `expire_rush_bids` would turn a bid past its day back to `expired`.
--
-- Every other value stays as it was: who, when, notes, reasons, emails and
-- hashes. The check on `bid_state` still allows the two old values, and
-- `expire_rush_bids`, `rush_bid_confirmations` and the columns nothing reads
-- any more stay; dropping them is its own decision.
--
-- The counts of what is about to change are printed first, for the deploy log.
--
-- Promotion: apply before the API that sends `rush_candidate_id`; the API
-- before it keeps working. It writes data (3 and 4). A bid the old API takes
-- back between this and the new API's start stays `rescinded`; check for one
-- once the API is live, and run the first update below again if there is any:
--   select bid_state, count(*) from rush_candidates group by 1;
--   (only none, extended, accepted and declined)
-- Rollback: a forward migration that restores `create_emailed_invites` from
-- 20261210215141_invites_role_id.sql, then drops `invites.rush_candidate_id`.
-- Which rows were `rescinded` or `expired`, and the days their bids ran out,
-- come only from a backup (docs/ops/db-rollback-playbook.md).

do $$
declare
  v_states text;
  v_dated bigint;
  v_emails bigint;
  v_seats bigint;
begin
  select coalesce(string_agg(s.bid_state || ' ' || s.n, ', ' order by s.bid_state), 'none')
    into v_states
    from (select bid_state, count(*) as n from public.rush_candidates group by bid_state) s;
  select count(*) into v_dated
    from public.rush_candidates
   where bid_state in ('extended', 'expired') and bid_expires_at is not null;
  select count(*) into v_emails
    from public.rush_bid_confirmations
   where email is not null;
  select count(*) into v_seats
    from public.rush_candidates c
    join public.invites i on i.id = c.bid_invite_id
   where i.used_at is null;
  raise notice 'prospects by bid state: %', v_states;
  raise notice 'bids given with an expiry day to clear: %', v_dated;
  raise notice 'bid confirmations holding an email (left as they are): %', v_emails;
  raise notice 'unused seats to link to their prospect: %', v_seats;
end $$;

-- 1. The prospect an invite was sent from ----------------------------------------

alter table public.invites
  add column if not exists rush_candidate_id uuid
    references public.rush_candidates (id) on delete set null;

comment on column public.invites.rush_candidate_id is
  'The prospect this invite was sent from (#8823): redeeming it marks them joined. Null for every other invite, and once the prospect is deleted.';

create index if not exists invites_rush_candidate_idx
  on public.invites (rush_candidate_id)
  where rush_candidate_id is not null;

-- 2. Emailed invites carry it ----------------------------------------------------

create or replace function public.create_emailed_invites(
  p_chapter_id uuid,
  p_created_by uuid,
  p_invites jsonb,
  p_since timestamptz,
  p_chapter_limit integer,
  p_inviter_limit integer
)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = public, pg_temp
as $$
declare
  v_needed integer := jsonb_array_length(p_invites);
  v_chapter timestamptz[];
  v_inviter timestamptz[];
  v_rows jsonb;
begin
  -- Chapter, then sender, in every call: two calls never wait on each other
  -- in opposite orders.
  perform pg_advisory_xact_lock(
    hashtextextended('invite_email_chapter:' || p_chapter_id::text, 0)
  );
  perform pg_advisory_xact_lock(
    hashtextextended('invite_email_sender:' || p_created_by::text, 0)
  );

  select coalesce(array_agg(i.created_at order by i.created_at), '{}')
    into v_chapter
    from public.invites i
   where i.chapter_id = p_chapter_id
     and i.email is not null
     and i.email_failed_at is null
     and i.created_at > p_since;

  select coalesce(array_agg(i.created_at order by i.created_at), '{}')
    into v_inviter
    from public.invites i
   where i.created_by = p_created_by
     and i.email is not null
     and i.email_failed_at is null
     and i.created_at > p_since;

  if cardinality(v_chapter) + v_needed > p_chapter_limit
     or cardinality(v_inviter) + v_needed > p_inviter_limit then
    return jsonb_build_object(
      'outcome', 'over',
      'chapter', to_jsonb(v_chapter),
      'inviter', to_jsonb(v_inviter)
    );
  end if;

  with inserted as (
    insert into public.invites
      (token, chapter_id, role, role_id, expires_at, created_by, email, rush_candidate_id)
    select a.token, p_chapter_id, a.role, a.role_id, a.expires_at, p_created_by, a.email,
           a.rush_candidate_id
      from jsonb_to_recordset(p_invites)
             as a(token text, role text, role_id uuid, expires_at timestamptz, email text,
                  rush_candidate_id uuid)
    returning *
  )
  select coalesce(jsonb_agg(to_jsonb(inserted)), '[]'::jsonb)
    into v_rows
    from inserted;

  return jsonb_build_object('outcome', 'ok', 'invites', v_rows);
end;
$$;

comment on function public.create_emailed_invites(uuid, uuid, jsonb, timestamptz, integer, integer) is
  'Inserts a batch of emailed invites for one chapter and sender when it fits under both daily ceilings, counted under advisory locks; otherwise inserts nothing and answers the counted times (POST /v1/invites/email). Writes role_id since 20261210215141_invites_role_id.sql and rush_candidate_id since 20261223033344_rush_marks_by_hand.sql. See 20261117172019_daily_limits_counted_under_lock.sql.';

-- 3. Seats not used yet ----------------------------------------------------------

update public.invites i
   set rush_candidate_id = c.id
  from public.rush_candidates c
 where c.bid_invite_id = i.id
   and c.chapter_id = i.chapter_id
   and i.used_at is null
   and i.rush_candidate_id is null;

-- 4. The two old states ----------------------------------------------------------

update public.rush_candidates
   set bid_state = 'none', bid_status = 'none'
 where bid_state = 'rescinded';

update public.rush_candidates
   set bid_state = 'extended', bid_status = 'extended'
 where bid_state = 'expired';

update public.rush_candidates
   set bid_expires_at = null
 where bid_state = 'extended' and bid_expires_at is not null;
