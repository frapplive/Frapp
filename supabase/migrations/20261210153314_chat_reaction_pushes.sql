-- Reaction notifications (#7559): the message author hears when someone
-- reacts to their message. One row per reacted-to message: when its push
-- went out and the in-app row that push wrote. The API claims the row before
-- it pushes, so the first reaction pings and the ones after it, for ten
-- minutes, fold into that same in-app row without another ping.
--
-- API-only (service role): RLS is on with no policies, as on
-- chat_push_dispatches.

create table if not exists public.chat_reaction_pushes (
  message_id uuid primary key references public.chat_messages(id) on delete cascade,
  pushed_at timestamptz not null default now(),
  notification_id uuid references public.notifications(id) on delete set null
);

alter table public.chat_reaction_pushes enable row level security;

comment on table public.chat_reaction_pushes is
  'Reaction notifications (#7559): when the author of a message was last pinged about a reaction on it, and the in-app row later reactions fold into. API-only.';

-- Deleting a notification sets its reference null here; the index keeps that
-- from scanning the table.
create index if not exists idx_chat_reaction_pushes_notification_id
  on public.chat_reaction_pushes (notification_id);
