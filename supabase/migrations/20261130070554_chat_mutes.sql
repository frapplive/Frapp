-- Chat mutes (#6334, spec/behavior/chat/README.md § Mutes).
--
-- An officer holding `members:mute` stops a member ranked below them from
-- posting, replying or reacting in one channel, or in every channel of the
-- chapter, until an officer unmutes them. A timeout (#6006) is the timed,
-- chapter-wide sibling; a mute has no end of its own. The member still reads,
-- and DMs are untouched (a mute only ever reaches chapter channels).
--
-- One row per mute: `channel_id` names the channel, or is null for every
-- channel. A member has at most one mute per channel and at most one for
-- every channel (the two partial unique indexes). The API's channel check
-- (`ChannelAccessService.assertChannelAccess`) reads the member's mutes for
-- this channel or every channel on a post, a thread reply or a reaction. The
-- table enables RLS with no policy: only the API reads or writes it, with the
-- service role, and serves a member their own mutes and an officer who can
-- mute the member's. Deleting the channel or the membership deletes the
-- mute with it.

create table if not exists public.chat_mutes (
  id uuid primary key default gen_random_uuid(),
  channel_id uuid references public.chat_channels(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  chapter_id uuid not null references public.chapters(id) on delete cascade,
  reason text,
  muted_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint chat_mutes_reason_len
    check (reason is null or char_length(reason) <= 200)
);

-- One mute per member per channel, and one for every channel.
create unique index if not exists chat_mutes_member_channel_key
  on public.chat_mutes (member_id, channel_id)
  where channel_id is not null;
create unique index if not exists chat_mutes_member_everywhere_key
  on public.chat_mutes (member_id)
  where channel_id is null;

-- A member's mutes (the read every minute while one holds, and the profile),
-- and the cascades from a membership or a channel.
create index if not exists chat_mutes_member_idx
  on public.chat_mutes (member_id);
create index if not exists chat_mutes_channel_idx
  on public.chat_mutes (channel_id)
  where channel_id is not null;

create index if not exists chat_mutes_chapter_idx
  on public.chat_mutes (chapter_id);

alter table public.chat_mutes enable row level security;

comment on table public.chat_mutes is
  'A member muted in one chat channel, or in every channel (channel_id null), until an officer unmutes them (#6334): no posts, replies or reactions there. API only (RLS on, no policy).';
comment on column public.chat_mutes.channel_id is
  'The muted channel, or null for every channel in the chapter. DMs are never muted.';
comment on column public.chat_mutes.reason is
  'The optional reason the officer gave, shown to the member and to officers who can mute. Up to 200 characters. Never written to Logs.';
comment on column public.chat_mutes.muted_by is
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

-- A role its chapter switched `members:timeout` off for keeps moderation
-- off: it gets `members:mute` switched off too, before its tier gains it.
update public.roles
   set permission_overrides =
         permission_overrides || jsonb_build_object('members:mute', false)
 where permission_overrides -> 'members:timeout' = 'false'::jsonb
   and not (permission_overrides ? 'members:mute');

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

-- ---------------------------------------------------------------------------
-- The Moderators tier and the Moderator role, for every existing chapter.
-- ---------------------------------------------------------------------------
--
-- An assignable role a chapter can give anyone to keep chat in order
-- (Winston's pick, option D, 2026-11-30), in a tier of its own. Rank is by
-- tier position (`role-rank.ts`), so the tier goes directly above the one
-- holding the chapter's Actives role (system key `MEMBER`): a moderator
-- outranks the actives and new members they moderate, and not the chairs.
-- It is a new tier, not a seat in the chairs' tier, because a member holds
-- `tier:<id>` in every channel, document and task list for each role they
-- hold in a tier: in the chairs' tier the role would read and post wherever
-- the chairs do (#announcements included). No list names the new tier.
--
-- The tier gives what the Actives' tier gives plus `members:timeout` and
-- `members:mute`. The tiers at and below the Actives' tier move down one
-- position in one statement (the position constraint is deferrable); lists
-- name tiers by id, so nothing else changes. New chapters get the same tier
-- and role from `STARTING_ROLE_TIERS` and `DEFAULT_SYSTEM_ROLES`.
--
-- Skipped: a council (seeded from its own role packs), a chapter whose
-- Actives role is missing or outside the tiers, one that already has a role
-- named Moderator or a tier named Moderators (any case; names are unique per
-- chapter), and one whose tiers would pass position 1000. Not a system role:
-- a chapter renames or deletes the role and the tier. Re-applying adds
-- nothing, since the first run's role carries the name.

do $$
declare
  v_chapter record;
  v_tier_id uuid;
  v_order int;
begin
  for v_chapter in
    select c.id as chapter_id, t.position, t.permissions
      from public.chapters c
      join public.roles a
        on a.chapter_id = c.id and a.system_key = 'MEMBER'
      join public.role_tiers t on t.id = a.tier_id
     where c.kind = 'chapter'
       and not exists (
         select 1 from public.roles x
          where x.chapter_id = c.id and lower(btrim(x.name)) = 'moderator'
       )
       and not exists (
         select 1 from public.role_tiers y
          where y.chapter_id = c.id and lower(btrim(y.name)) = 'moderators'
       )
       and (select max(z.position) from public.role_tiers z
             where z.chapter_id = c.id) < 1000
  loop
    update public.role_tiers
       set position = position + 1
     where chapter_id = v_chapter.chapter_id
       and position >= v_chapter.position;

    insert into public.role_tiers (chapter_id, position, name, permissions)
    values (
      v_chapter.chapter_id,
      v_chapter.position,
      'Moderators',
      (select coalesce(array_agg(distinct p order by p), '{}'::text[])
         from unnest(
           coalesce(v_chapter.permissions, '{}'::text[])
             || array['members:timeout', 'members:mute']
         ) as p)
    )
    returning id into v_tier_id;

    select coalesce(max(r.display_order), 0) + 1 into v_order
      from public.roles r
     where r.chapter_id = v_chapter.chapter_id;

    -- `permissions` is written by `trg_roles_sync_permissions` from the tier.
    insert into public.roles (
      chapter_id, name, system_key, tier_id, permission_overrides,
      is_system, display_order, color, mentionable
    ) values (
      v_chapter.chapter_id, 'Moderator', null, v_tier_id, '{}'::jsonb,
      false, v_order, '#B392F0', true
    );
  end loop;
end $$;
