-- Recruitment settings: when the card channel's "Recruitment cards stopped"
-- notice went out (#5985, item 3; `spec/behavior/ifc-recruitment.md`
-- § What a submission does, 5).
--
-- The channel an interest form's sign-ups and accepted bids are posted in is
-- checked at each post: everyone who reads it must hold `rush:view`. When that
-- stops being true, holders of `rush:manage` are told once. The API claims
-- this column with a conditional update before it sends the notice, gives it
-- back when the notice doesn't go out, and clears it when a channel is picked
-- again.
--
-- Promotion: apply before the API that reads it. Adds one nullable column and
-- writes no rows. Check: select count(*) from rush_settings
-- where card_channel_warned_at is not null;  -- 0 right after
-- Rollback: a forward migration that drops the column.

alter table public.rush_settings
  add column if not exists card_channel_warned_at timestamptz;

comment on column public.rush_settings.card_channel_warned_at is
  'When rush:manage holders were told the card channel is no longer private enough. Null: not told since the channel was picked.';
