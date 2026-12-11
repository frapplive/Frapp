-- Fixture (#7639): removes nothing.
create index if not exists chapter_invites_expires_at_idx on public.chapter_invites (expires_at);
-- A comment that says drop table public.chapters; is not a statement.
