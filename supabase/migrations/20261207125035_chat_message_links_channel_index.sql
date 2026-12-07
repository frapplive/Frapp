-- A channel's own Links list (#5809): one channel's links still showing,
-- newest first, with no 30-day window. Without it the read walks the
-- chapter's whole link history (`idx_chat_message_links_chapter_posted`) to
-- find a quiet channel's few. Additive; the table is one row per sign-up
-- link, so the build is small.
create index if not exists idx_chat_message_links_channel_posted
  on public.chat_message_links (chapter_id, channel_id, posted_at desc)
  where removed_at is null;
