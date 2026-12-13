-- A yes to a bid, in the house (#6561, Cutover 4.3).
-- Behavior: spec/behavior/ifc-recruitment.md § Bids and
-- spec/behavior/rush.md § Settings.
--
-- Additive only. Every table here is chapter-private (RLS on, no policies,
-- reached through the API's service-role client), and none of the new columns
-- is granted to `console_reader`: the decline note is a prospect's own words,
-- and the token hash is a credential's.

-- The bid itself ----------------------------------------------------------------
--
-- - `bid_token_hash`: sha-256 of the bid link's token, re-minted on each
--   extend. The token is the prospect's inbox credential (it rides in the
--   link's fragment, never a URL a server logs); only its hash is kept.
-- - `bid_invite_id`: the seat, an email-bound invite that emails no one,
--   created when the bid is accepted. The legacy join screen lists it to the
--   prospect's verified address, so an older build still gets in.
-- - `pledge_class_id`: the class the bid was extended into, picked at extend.
-- - `bid_decline_note`: the prospect's own note with a decline (up to 200
--   characters), read only by `rush:manage`.
-- - `bid_disowned_at`: when the prospect said "That wasn't me" to a recorded
--   acceptance, so the chair sees the flag.
alter table public.rush_candidates
  add column if not exists bid_token_hash text,
  add column if not exists bid_invite_id uuid
    references public.invites(id) on delete set null,
  add column if not exists pledge_class_id uuid,
  add column if not exists bid_decline_note text,
  add column if not exists bid_disowned_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'rush_candidates_pledge_class_fk'
  ) then
    -- Composite, as `members_pledge_class_fk` is: a class of another chapter
    -- can't be named, and deleting the class clears only the class.
    alter table public.rush_candidates
      add constraint rush_candidates_pledge_class_fk
      foreign key (pledge_class_id, chapter_id)
      references public.chapter_pledge_classes (id, chapter_id)
      on delete set null (pledge_class_id);
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'rush_candidates_bid_decline_note_len'
  ) then
    alter table public.rush_candidates
      add constraint rush_candidates_bid_decline_note_len
      check (bid_decline_note is null or char_length(bid_decline_note) <= 200);
  end if;
end $$;

create unique index if not exists rush_candidates_bid_token_hash_key
  on public.rush_candidates (bid_token_hash)
  where bid_token_hash is not null;
create index if not exists rush_candidates_bid_invite_idx
  on public.rush_candidates (bid_invite_id)
  where bid_invite_id is not null;
create index if not exists rush_candidates_pledge_class_idx
  on public.rush_candidates (chapter_id, pledge_class_id)
  where pledge_class_id is not null;
create index if not exists rush_candidates_user_idx
  on public.rush_candidates (user_id)
  where user_id is not null;

comment on column public.rush_candidates.bid_token_hash is
  'sha-256 of the bid link''s token (#6561); re-minted on each extend. Never returned.';
comment on column public.rush_candidates.bid_invite_id is
  'The seat (#6561): the email-bound invite an accepted bid creates, which emails no one.';
comment on column public.rush_candidates.pledge_class_id is
  'The class the bid was extended into (#6561); the new member joins it.';
comment on column public.rush_candidates.bid_decline_note is
  'The prospect''s note with their decline (#6561), up to 200 characters; rush:manage only.';
comment on column public.rush_candidates.bid_disowned_at is
  'When the prospect said "That wasn''t me" to a recorded acceptance (#6561).';

-- The settings ------------------------------------------------------------------
--
-- - `new_member_class_id`: the class a bid is extended into; null means the
--   chapter's newest class.
-- - `bid_night_screen`: whether the bid-night screen (counts only) is on.
alter table public.rush_settings
  add column if not exists new_member_class_id uuid,
  add column if not exists bid_night_screen boolean not null default true;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'rush_settings_new_member_class_fk'
  ) then
    alter table public.rush_settings
      add constraint rush_settings_new_member_class_fk
      foreign key (new_member_class_id, chapter_id)
      references public.chapter_pledge_classes (id, chapter_id)
      on delete set null (new_member_class_id);
  end if;
end $$;

create index if not exists rush_settings_new_member_class_idx
  on public.rush_settings (new_member_class_id)
  where new_member_class_id is not null;

-- The class channel ---------------------------------------------------------------
--
-- The channel a class's first bid-night join opens: the class and whoever
-- manages recruitment. Cleared, not cascaded, when the channel is deleted.
alter table public.chapter_pledge_classes
  add column if not exists channel_id uuid
    references public.chat_channels(id) on delete set null;

create index if not exists chapter_pledge_classes_channel_idx
  on public.chapter_pledge_classes (channel_id)
  where channel_id is not null;

comment on column public.chapter_pledge_classes.channel_id is
  'The class''s own channel, opened on its first join through a bid (#6561).';
