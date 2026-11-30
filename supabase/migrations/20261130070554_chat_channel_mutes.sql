-- Chat mutes (#6334, spec/behavior/chat/README.md § Mutes).
--
-- An officer holding `members:mute` stops a member ranked below them from
-- posting, replying or reacting in one channel until an officer unmutes
-- them. A timeout (#6006) is the chapter-wide, timed sibling; a mute has no
-- end of its own. The member still reads the channel, and DMs are untouched
-- (a mute is only ever on a chapter channel).
--
-- One row per muted member per channel. The API's channel check
-- (`ChannelAccessService.assertChannelAccess`) reads it on a post, a thread
-- reply or a reaction, by its primary key. The table enables RLS with no
-- policy: only the API reads or writes it, with the service role, and serves
-- a member their own mutes and an officer who can mute the member's.
-- Deleting the channel or the membership deletes the mute with it.

create table if not exists public.chat_channel_mutes (
  channel_id uuid not null references public.chat_channels(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  chapter_id uuid not null references public.chapters(id) on delete cascade,
  reason text,
  muted_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (channel_id, member_id),
  constraint chat_channel_mutes_reason_len
    check (reason is null or char_length(reason) <= 200)
);

-- A member's own mutes, and the profile's list of them.
create index if not exists chat_channel_mutes_member_idx
  on public.chat_channel_mutes (member_id);

create index if not exists chat_channel_mutes_chapter_idx
  on public.chat_channel_mutes (chapter_id);

alter table public.chat_channel_mutes enable row level security;

comment on table public.chat_channel_mutes is
  'A member muted in one chat channel until an officer unmutes them (#6334): no posts, replies or reactions there. API only (RLS on, no policy).';
comment on column public.chat_channel_mutes.reason is
  'The optional reason the officer gave, shown to the member and to officers who can mute. Up to 200 characters. Never written to Logs.';
comment on column public.chat_channel_mutes.muted_by is
  'The users.id of the officer who muted them.';

-- ---------------------------------------------------------------------------
-- Who can mute: `members:mute` wherever `members:timeout` already is.
-- ---------------------------------------------------------------------------
--
-- The officers a chapter trusts to time members out are the ones it trusts to
-- mute them, so every tier holding `members:timeout` gets `members:mute`, and
-- so does any other role holding it (as an override, which is how a role
-- outside the tiers, or one switched on beyond its tier, holds a
-- permission). The President's `*` already covers it. New chapters get it in
-- their top two starting tiers (`OFFICER_DEFAULT_PERMISSIONS`).

update public.role_tiers
   set permissions = permissions || array['members:mute']
 where 'members:timeout' = any (permissions)
   and not ('members:mute' = any (permissions));

update public.roles
   set permission_overrides =
         permission_overrides || jsonb_build_object('members:mute', true)
 where 'members:timeout' = any (permissions)
   and not ('*' = any (permissions))
   and not ('members:mute' = any (permissions))
   and not (permission_overrides ? 'members:mute');
