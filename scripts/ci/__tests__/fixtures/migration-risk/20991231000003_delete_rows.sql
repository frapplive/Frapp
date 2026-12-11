-- Fixture (#7639): removes rows.
delete from public.chapter_invites where expires_at < now();
