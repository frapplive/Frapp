-- Whether a hold of this size would be refused now, and by which cap (#8890).
--
-- `reserve_ai_spend`'s question without its answer's effect: nothing is held,
-- no lock is taken and no row is written, so a screen may ask it on every read.
-- An officer is told before recording a meeting that it couldn't be written
-- out, instead of after. It promises nothing: the hold still decides.
--
-- The same sums, order and edges as `reserve_ai_spend`
-- (20261112165020_ai_usage_ledger.sql): platform, chapter, member; UTC months
-- and days; a hold landing exactly on a cap fits. The PGlite ledger tier asks
-- both on every hold it makes, so the two can't drift apart.
--
-- `ai_spend_hold_open` says whether a hold is still unspent, for a call that was
-- handed one earlier: a restart can bring back a job whose hold was settled.
--
-- Undo: drop both functions, once no API that calls them is running.
create or replace function public.ai_spend_refusal(
  p_chapter_id uuid,
  p_user_id uuid,
  p_provider text,
  p_cost_micro_usd bigint,
  p_chapter_cap_micro_usd bigint,
  p_member_cap_micro_usd bigint,
  p_platform_cap_micro_usd bigint,
  p_now timestamptz
)
returns text
language sql
stable
security invoker
set search_path = ''
as $$
  with bounds as (
    select date_trunc('month', p_now at time zone 'UTC') at time zone 'UTC' as month_start,
           (date_trunc('month', p_now at time zone 'UTC') + interval '1 month') at time zone 'UTC' as month_end,
           date_trunc('day', p_now at time zone 'UTC') at time zone 'UTC' as day_start,
           (date_trunc('day', p_now at time zone 'UTC') + interval '1 day') at time zone 'UTC' as day_end
  )
  select case
    when p_platform_cap_micro_usd is not null and p_cost_micro_usd + (
      select coalesce(sum(public.ai_usage_charge(e.status, e.reserved_cost_micro_usd, e.cost_micro_usd)), 0)
        from public.ai_usage_events e
       where e.provider = p_provider
         and e.created_at >= bounds.month_start
         and e.created_at < bounds.month_end
    ) > p_platform_cap_micro_usd then 'platform_cap'
    when p_chapter_cap_micro_usd is not null and p_cost_micro_usd + (
      select coalesce(sum(public.ai_usage_charge(e.status, e.reserved_cost_micro_usd, e.cost_micro_usd)), 0)
        from public.ai_usage_events e
       where e.chapter_id = p_chapter_id
         and e.created_at >= bounds.month_start
         and e.created_at < bounds.month_end
    ) > p_chapter_cap_micro_usd then 'chapter_cap'
    when p_user_id is not null and p_member_cap_micro_usd is not null and p_cost_micro_usd + (
      select coalesce(sum(public.ai_usage_charge(e.status, e.reserved_cost_micro_usd, e.cost_micro_usd)), 0)
        from public.ai_usage_events e
       where e.chapter_id = p_chapter_id
         and e.user_id = p_user_id
         and e.created_at >= bounds.day_start
         and e.created_at < bounds.day_end
    ) > p_member_cap_micro_usd then 'member_cap'
  end
  from bounds;
$$;

comment on function public.ai_spend_refusal(uuid, uuid, text, bigint, bigint, bigint, bigint, timestamptz) is
  'Which cap an AI spend hold of this size would cross now (platform_cap, chapter_cap, member_cap), or null when it fits. Reads only: reserve_ai_spend still decides. See 20261228201858_ai_spend_refusal.sql.';

create or replace function public.ai_spend_hold_open(
  p_reservation_id uuid,
  p_chapter_id uuid
)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select exists (
    select 1
      from public.ai_usage_events e
     where e.id = p_reservation_id
       and e.chapter_id = p_chapter_id
       and e.status in ('reserved', 'expired')
  );
$$;

comment on function public.ai_spend_hold_open(uuid, uuid) is
  'Whether settle_ai_spend would still find this chapter''s hold: reserved or expired, not settled. See 20261228201858_ai_spend_refusal.sql.';

-- Service role only, as every RPC the API alone calls.
revoke execute on function public.ai_spend_refusal(uuid, uuid, text, bigint, bigint, bigint, bigint, timestamptz) from public;
revoke execute on function public.ai_spend_hold_open(uuid, uuid) from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke execute on function public.ai_spend_refusal(uuid, uuid, text, bigint, bigint, bigint, bigint, timestamptz) from anon;
    revoke execute on function public.ai_spend_hold_open(uuid, uuid) from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke execute on function public.ai_spend_refusal(uuid, uuid, text, bigint, bigint, bigint, bigint, timestamptz) from authenticated;
    revoke execute on function public.ai_spend_hold_open(uuid, uuid) from authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.ai_spend_refusal(uuid, uuid, text, bigint, bigint, bigint, bigint, timestamptz) to service_role;
    grant execute on function public.ai_spend_hold_open(uuid, uuid) to service_role;
  end if;
end
$$;
