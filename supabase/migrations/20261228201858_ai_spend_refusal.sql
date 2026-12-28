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
-- Undo: drop function public.ai_spend_refusal. The API reads a missing one as room to spare.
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

-- Service role only, as every RPC the API alone calls.
revoke execute on function public.ai_spend_refusal(uuid, uuid, text, bigint, bigint, bigint, bigint, timestamptz) from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke execute on function public.ai_spend_refusal(uuid, uuid, text, bigint, bigint, bigint, bigint, timestamptz) from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke execute on function public.ai_spend_refusal(uuid, uuid, text, bigint, bigint, bigint, bigint, timestamptz) from authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.ai_spend_refusal(uuid, uuid, text, bigint, bigint, bigint, bigint, timestamptz) to service_role;
  end if;
end
$$;
