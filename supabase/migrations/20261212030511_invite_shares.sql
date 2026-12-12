-- Each member's own copy of the chapter link (#6560, Cutover 4.2; Paul's
-- approved plan, MANIFEST 2026-12 "4:18 PM"). The joiner's invite card says
-- who saved them a seat, so a link a member passes on has to know who passed
-- it. Until now a chapter had one live link per role (#5633,
-- 20261120021816_chapter_link_per_role.sql) and nothing told one member's
-- forward from another's.
--
-- A share is a second token for a live chapter link: it resolves to its
-- parent invite, so the parent's role, lifetime and turned-off state decide
-- everything. Revoking or replacing the parent (`InviteService
-- .createChapterLink` revokes the old one) kills every copy at once; the
-- officer's per-role control is unchanged. A member has at most one copy of
-- each parent link.
--
-- `shared_by` is set null when the member leaves (their membership row is
-- deleted): the copy keeps working, with no sharer on its card.
-- `chapter_id` is the parent's chapter, kept on the row so the API checks a
-- share against its parent's chapter and every repository read is
-- tenant-scoped.
--
-- API-only (service role): RLS is on with no policies, as on
-- chat_reaction_pushes.

create table if not exists public.invite_shares (
  id uuid primary key default gen_random_uuid(),
  invite_id uuid not null references public.invites(id) on delete cascade,
  chapter_id uuid not null references public.chapters(id) on delete cascade,
  shared_by uuid references public.members(id) on delete set null,
  token text not null unique,
  created_at timestamptz not null default now()
);

alter table public.invite_shares enable row level security;

comment on table public.invite_shares is
  'A member''s own copy of a chapter link (#6560): a second token that resolves to its parent invite, so the joiner''s card can name who shared it. API-only.';

-- One copy per member per parent link; two requests at once can't both make one.
create unique index if not exists invite_shares_one_per_member
  on public.invite_shares (invite_id, shared_by)
  where shared_by is not null;

-- Deleting a membership sets `shared_by` null here; the index keeps that from
-- scanning the table.
create index if not exists idx_invite_shares_shared_by
  on public.invite_shares (shared_by);

create index if not exists idx_invite_shares_chapter_id
  on public.invite_shares (chapter_id);

-- Who shared the link a member joined with, beside the invite it resolves to
-- (`joined_via_invite_id`, 20261120030209_member_joined_via_invite.sql). Null
-- for every membership that came in another way.
alter table public.members
  add column if not exists joined_via_share_id uuid
    references public.invite_shares (id) on delete set null;

comment on column public.members.joined_via_share_id is
  'The member''s copy of a chapter link this membership was redeemed from (#6560), so the sharer is the one told who joined. Null for any other way in.';

create index if not exists idx_members_joined_via_share_id
  on public.members (joined_via_share_id)
  where joined_via_share_id is not null;
