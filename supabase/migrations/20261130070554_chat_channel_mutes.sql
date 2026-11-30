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

-- ---------------------------------------------------------------------------
-- The Moderator role, for every existing chapter.
-- ---------------------------------------------------------------------------
--
-- An assignable role a chapter can give someone outside cabinet to keep chat
-- in order (Winston's pick, option B, 2026-11-30). Rank is by tier
-- (`role-rank.ts`), so to moderate the actives and new members it watches it
-- sits in the chapter's tier at position 2 ("Officers and chairs" as
-- seeded), and switches off every permission that tier gives beyond what an
-- active holds (the chapter's Actives role, system key `MEMBER`), except
-- `members:timeout` and `members:mute`, which it holds outright. New
-- chapters get the same role from `DEFAULT_SYSTEM_ROLES`.
--
-- Skipped where it can't mean the same thing or would collide: a council
-- (councils are seeded from their own role packs), a chapter with no tier at
-- position 2, and a chapter that already has a role named Moderator in any
-- case (role names are unique per chapter). Not a system role: a chapter
-- renames or deletes it. Re-applying adds nothing, since the first run's
-- role carries the name.

do $$
declare
  v_tier record;
  v_actives text[];
  v_overrides jsonb;
  v_order int;
begin
  for v_tier in
    select t.id, t.chapter_id, t.permissions
      from public.role_tiers t
      join public.chapters c on c.id = t.chapter_id
     where t.position = 2
       and c.kind = 'chapter'
       and not exists (
         select 1 from public.roles x
          where x.chapter_id = t.chapter_id
            and lower(x.name) = 'moderator'
       )
  loop
    select r.permissions into v_actives
      from public.roles r
     where r.chapter_id = v_tier.chapter_id and r.system_key = 'MEMBER';
    v_actives := coalesce(v_actives, '{}'::text[]);

    select jsonb_build_object('members:timeout', true, 'members:mute', true)
           || coalesce(jsonb_object_agg(p, false), '{}'::jsonb)
      into v_overrides
      from unnest(coalesce(v_tier.permissions, '{}'::text[])) as p
     where not (p = any (v_actives))
       and p not in ('members:timeout', 'members:mute', '*');

    select coalesce(max(r.display_order), 0) + 1 into v_order
      from public.roles r
     where r.chapter_id = v_tier.chapter_id;

    -- `permissions` is written by `trg_roles_sync_permissions` from the tier
    -- and these overrides.
    insert into public.roles (
      chapter_id, name, system_key, tier_id, permission_overrides,
      is_system, display_order, color, mentionable
    ) values (
      v_tier.chapter_id, 'Moderator', null, v_tier.id, v_overrides,
      false, v_order, '#B392F0', true
    );
  end loop;
end $$;
