-- Per-chapter nicknames (#8231, step 2 of the real-names plan; Paul's picks
-- 2026-12-17): the real first and last name lives once on `users` and is
-- locked after setup (#8209); a nickname is the member's own, one per
-- chapter, like a server nickname. Chat, mentions, pushes and the member card
-- show it; the Directory, attendance, minutes and records keep the real name.
-- Officers can turn nicknames off for their chapter; on by default.

alter table public.members
  add column if not exists nickname text;

alter table public.members
  drop constraint if exists members_nickname_length;
alter table public.members
  add constraint members_nickname_length
  check (nickname is null or char_length(nickname) between 1 and 32);

comment on column public.members.nickname is
  'The member''s nickname in this chapter (#8231), shown in chat, mentions, pushes and the member card; null shows the real name.';

alter table public.chapters
  add column if not exists nicknames_enabled boolean not null default true;

comment on column public.chapters.nicknames_enabled is
  'Whether members of this chapter may pick a nickname (#8231). Off hides every nickname in the chapter without clearing it.';
