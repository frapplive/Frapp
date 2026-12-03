-- Action items of posted minutes sent as messages when they posted (#6689).
--
-- Paul (2026-12-03): "we should just tell people instead of assigning someone
-- to do the job of sending a message". An action item whose whole job is
-- telling someone something carries the message (`tell` in the minutes'
-- content), and posting with `send_messages` sends it from the officer who
-- posts instead of making it a task. This table records which items were
-- sent, so each is sent once and is never also suggested as a task.
--
-- The primary key is the guard against a second send: a row is written as a
-- claim (`message_id` null) before the message is sent, then filled in. A
-- claim whose send failed is deleted, and the item stays an ordinary one.
--
-- `item_key` is the item's fingerprint (`actionItemKey` in the API), the same
-- one its task or suggested task is keyed by.

create table if not exists public.meeting_action_item_messages (
  meeting_id uuid not null references public.meetings (id) on delete cascade,
  item_key text not null check (char_length(item_key) = 32),
  chapter_id uuid not null references public.chapters (id) on delete cascade,
  -- Where it went: the direct message or the channel. Null while sending.
  channel_id uuid references public.chat_channels (id) on delete set null,
  -- The message sent. Null while sending, and once it is deleted.
  message_id uuid references public.chat_messages (id) on delete set null,
  -- The officer who posted the minutes, whom the message is from.
  sent_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (meeting_id, item_key)
);

create index if not exists meeting_action_item_messages_chapter_idx
  on public.meeting_action_item_messages (chapter_id);
create index if not exists meeting_action_item_messages_message_idx
  on public.meeting_action_item_messages (message_id)
  where message_id is not null;
create index if not exists meeting_action_item_messages_channel_idx
  on public.meeting_action_item_messages (channel_id)
  where channel_id is not null;

-- Read and written by the API only, as the minutes' other side tables.
alter table public.meeting_action_item_messages enable row level security;

comment on table public.meeting_action_item_messages is
  'An action item of posted minutes sent as a message from the officer who posted them, instead of becoming a task, by the item''s fingerprint (#6689). One message per item.';
