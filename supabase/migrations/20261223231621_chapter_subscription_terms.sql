-- What a chapter's Stripe subscription says about money and dates (#8877,
-- #3281), as copies: how often it pays, when it ends if it was canceled,
-- whether Stripe has a card, and whether it has been charged yet. The date it
-- is active until is `current_period_end`, from 20261223213644.
--
-- The API writes them as it opens or changes a subscription, and Stripe's
-- webhooks after that, through `apply_subscription_webhook`, so an older
-- event can't put back older values.
--
-- Promotion: safe before or after the API that reads it. The function keeps
-- its signature and what it returns, and a patch without the new keys leaves
-- their columns alone. `alter table` locks `chapters` briefly.
-- Rollback: a forward migration that puts back the function from
-- 20260909180000 and drops the four columns. Stripe still holds the values.

alter table public.chapters
  add column if not exists billing_interval text
    constraint chapters_billing_interval_check
    check (billing_interval in ('month', 'year')),
  add column if not exists subscription_ends_at timestamptz,
  add column if not exists card_on_file boolean not null default false,
  add column if not exists first_charge_pending boolean not null default false;

comment on column public.chapters.billing_interval is
  'How often the chapter pays, or will, from its Stripe Price. Null until it has a subscription.';
comment on column public.chapters.subscription_ends_at is
  'When the subscription ends or ended, once it was canceled. Null while it renews.';
comment on column public.chapters.card_on_file is
  'Whether Stripe has a card to charge.';
comment on column public.chapters.first_charge_pending is
  'The subscription is still on the days it opened with, or paused at their end with no card.';

create or replace function apply_subscription_webhook(
  p_chapter_id uuid,
  p_event_at timestamptz,
  p_patch jsonb
)
returns table (
  applied chapters,
  previous_subscription_status text
)
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_chapter chapters;
  v_previous text;
begin
  if p_event_at is null then
    raise exception 'apply_subscription_webhook: p_event_at is required';
  end if;

  -- Null patch is an empty patch: advance the mark, change no other columns.
  p_patch := coalesce(p_patch, '{}'::jsonb);

  select c.subscription_status
    into v_previous
    from chapters c
   where c.id = p_chapter_id
   for update;

  if not found then
    return;
  end if;

  update chapters
     set last_stripe_webhook_at = p_event_at,
         subscription_status = case
           when p_patch ? 'subscription_status'
             then p_patch->>'subscription_status'
           when jsonb_typeof(p_patch->'activate_if') = 'array'
            and subscription_status in (
              select jsonb_array_elements_text(p_patch->'activate_if')
            )
             then 'active'
           else subscription_status
         end,
         past_due_since = case
           when p_patch ? 'past_due_since'
             then case
               when p_patch->>'past_due_since' is null then null
               when subscription_status = 'past_due' then past_due_since
               else (p_patch->>'past_due_since')::timestamptz
             end
           when jsonb_typeof(p_patch->'activate_if') = 'array'
            and subscription_status in (
              select jsonb_array_elements_text(p_patch->'activate_if')
            )
             then null
           else past_due_since
         end,
         subscription_id = case
           when p_patch ? 'subscription_id'
             then p_patch->>'subscription_id'
           else subscription_id
         end,
         stripe_customer_id = case
           when p_patch ? 'stripe_customer_id'
             then p_patch->>'stripe_customer_id'
           else stripe_customer_id
         end,
         billing_interval = case
           when p_patch ? 'billing_interval'
             then p_patch->>'billing_interval'
           else billing_interval
         end,
         current_period_end = case
           when p_patch ? 'current_period_end'
             then (p_patch->>'current_period_end')::timestamptz
           else current_period_end
         end,
         subscription_ends_at = case
           when p_patch ? 'subscription_ends_at'
             then (p_patch->>'subscription_ends_at')::timestamptz
           else subscription_ends_at
         end,
         card_on_file = case
           when p_patch ? 'card_on_file'
             then (p_patch->>'card_on_file')::boolean
           else card_on_file
         end,
         first_charge_pending = case
           when p_patch ? 'first_charge_pending'
             then (p_patch->>'first_charge_pending')::boolean
           else first_charge_pending
         end
   where id = p_chapter_id
     and (
       last_stripe_webhook_at is null
       or last_stripe_webhook_at <= p_event_at
     )
  returning * into v_chapter;

  if not found then
    return;
  end if;

  applied := v_chapter;
  previous_subscription_status := v_previous;
  return next;
end;
$$;
