-- The chat channel an event shows in (#7689): a channel's header shows its
-- next meeting, and a member adds a chat message to that meeting's agenda.
--
-- WHAT CHANGES
--
-- 1. `events.shows_in_channel_id uuid null`, referencing `chat_channels`,
--    set null when the channel is deleted. Null on every existing row.
--
-- Null is the usual case and means "by the same people rule": the API shows
-- an event in the one channel whose readers are the people the event
-- invites (`event-channel.ts`), read live, so nothing is backfilled and an
-- event already on the calendar shows without a write. The column holds an
-- officer's own choice ("Shows in" on the event), or the channel an event
-- was made from. The API checks the channel is the event's chapter's
-- before it writes (`EventChannelService.assertShowsIn`); every read of the
-- column goes through the API with the service role, so no policy changes.
--
-- Locks. A nullable column with no default rewrites nothing (ACCESS
-- EXCLUSIVE for the catalog change only). The foreign key is added NOT
-- VALID and validated in its own statement, so the scan of `events` holds
-- only SHARE UPDATE EXCLUSIVE; every row is null, so it passes. The partial
-- index covers only rows that name a channel, none at first.

alter table public.events
  add column shows_in_channel_id uuid;

alter table public.events
  add constraint events_shows_in_channel_id_fkey
  foreign key (shows_in_channel_id)
  references public.chat_channels(id)
  on delete set null
  not valid;

alter table public.events
  validate constraint events_shows_in_channel_id_fkey;

comment on column public.events.shows_in_channel_id is
  'The chat channel whose header shows this event (#7689). Null: by the same people rule, read live by the API. Set by an officer on the event, or by making the event from a channel.';

-- A channel's delete sets the column null on its events: found by this index.
create index events_shows_in_channel_id_idx
  on public.events (shows_in_channel_id)
  where shows_in_channel_id is not null;
