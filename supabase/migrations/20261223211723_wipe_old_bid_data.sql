-- Wipes what sending bids left behind (#8902). Frapp has sent no bid since
-- #8823, and Paul said to wipe it all (2026-12-23).
--
-- WHAT GOES
--
-- 1. Bid marks from before production marked bids by hand (its API took over
--    2026-12-23 15:20:40Z): each reads as no bid given, with nobody and no day
--    on it, as "Bid not given" leaves one. Two kinds stay: one with a day
--    since then, and Joined on someone who is a member of the chapter, or they
--    would be an open prospect again. Taking back a newer Joined or Said no
--    puts an old bid's own mark back with its old day, so that one goes.
-- 2. Seat invites: the email-bound invite an accepted bid made
--    (`rush_candidates.bid_invite_id`), where nobody joined with it. Revoking
--    one stamps `used_at` too.
-- 3. `rush_bid_confirmations` (prospects' emails and link hashes) and
--    `expire_rush_bids`.
-- 4. The columns only sending a bid wrote, on `rush_candidates`,
--    `rush_settings` and `chapter_pledge_classes`.
--
-- `rush_candidates.bid_expires_at` stays, emptied: the API before this one
-- writes null to it with every "Bid given", so dropping it here would fail
-- that tap until the new API is live, and after a roll back.
--
-- LOCKS: dropping a foreign key locks the table it points at, so this holds
-- `users`, `chat_channels` and `invites` for the moment it takes. It takes
-- every lock first, the busiest last, and gives up after `lock_timeout` with
-- nothing changed; rerun it.
--
-- Promotion: before the API, safe both ways with the API from #8861 on; one
-- older than that names these columns. It deletes data for good. The deploy
-- backs the database up just before it. Check:
--   select to_regclass('public.rush_bid_confirmations');              -- null
--   select bid_state, count(*) from rush_candidates where bid_state <> 'none'
--     and greatest(bid_extended_at, bid_answered_at) < '2026-12-23 15:20:40+00'
--     group by 1;                                      -- only accepted, or none
-- Rollback: the data comes only from that backup
-- (docs/ops/db-rollback-playbook.md). The empty table, function and columns
-- are in 20261124214736 and 20261214015706.

set local lock_timeout = '5s';

-- In a block, because a bare `lock table` needs a `begin` that
-- `supabase db push` does not send.
do $$
begin
  lock table public.rush_bid_confirmations, public.rush_candidates,
    public.rush_settings, public.chapter_pledge_classes, public.invites,
    public.chat_channels, public.users in access exclusive mode;
end;
$$;

-- 1. Old marks ---------------------------------------------------------------------

update public.rush_candidates c
   set bid_state = 'none',
       bid_status = 'none',
       bid_extended_at = null,
       bid_extended_by = null,
       bid_answered_at = null,
       bid_answered_by = null,
       bid_answered_via = null
 where coalesce(greatest(bid_extended_at, bid_answered_at), '-infinity')
         < timestamptz '2026-12-23 15:20:40+00'
   and (bid_state <> 'none' or bid_status <> 'none'
        or num_nonnulls(bid_extended_at, bid_extended_by, bid_answered_at,
                        bid_answered_by, bid_answered_via) > 0)
   and not (bid_state = 'accepted'
            and exists (select 1 from public.members m
                         where m.user_id = c.user_id
                           and m.chapter_id = c.chapter_id));

update public.rush_candidates
   set bid_expires_at = null
 where bid_expires_at is not null;

-- 2. Seats nobody joined with ------------------------------------------------------

delete from public.invites i
 using public.rush_candidates c
 where c.bid_invite_id = i.id
   and (i.used_at is null or i.revoked_at is not null);

-- 3. Confirmations and the expiry --------------------------------------------------

drop function if exists public.expire_rush_bids(timestamptz);
drop table if exists public.rush_bid_confirmations;

-- 4. Columns -----------------------------------------------------------------------

-- Their own indexes, checks and foreign keys go with them.
alter table public.rush_candidates
  drop column if exists bid_acceptance_recorded_at,
  drop column if exists bid_acceptance_recorded_by,
  drop column if exists bid_rescind_reason,
  drop column if exists bid_invite_sent,
  drop column if exists bid_token_hash,
  drop column if exists bid_invite_id,
  drop column if exists pledge_class_id,
  drop column if exists bid_decline_note,
  drop column if exists bid_disowned_at;

alter table public.rush_settings
  drop column if exists bid_expiry_days,
  drop column if exists new_member_class_id,
  drop column if exists bid_night_screen;

alter table public.chapter_pledge_classes
  drop column if exists channel_id;
