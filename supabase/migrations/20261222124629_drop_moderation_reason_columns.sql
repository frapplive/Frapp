-- Drop the empty reason columns of chat timeouts and mutes (#8365).
-- Timeouts and mutes carry no reason since #8299. 20261221204654 emptied both
-- columns, and the API since #8549 names neither, so nothing writes them.
--
-- Promotion: runs before the API, safe both ways once the API from #8549
-- serves (production: checked 2026-12-22). Writes no data. Nothing by hand.
-- Check: `select count(*) from information_schema.columns where table_schema =
-- 'public' and (table_name, column_name) in (('members',
-- 'chat_timeout_reason'), ('chat_mutes', 'reason'))` returns 0.
-- Rollback: a later forward migration that adds both back as nullable text.
-- They were empty, so there is nothing to restore.

-- Each column's own checks go with it: `members_chat_timeout_reason_len`,
-- `members_chat_timeout_reason_needs_until`, `chat_mutes_reason_len`.
alter table public.members drop column if exists chat_timeout_reason;
alter table public.chat_mutes drop column if exists reason;
