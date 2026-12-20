-- Clear the reasons officers wrote on timeouts and mutes (#8299; Paul,
-- 2026-12-19: "get rid of timeout reasons across the app", and his pick
-- "Build it, drop all reasons", which covers mutes too). The API stops
-- writing and serving a reason in the same change; this empties the ones
-- already stored, so none outlives the feature.
--
-- The columns stay for now: the API that is serving while this runs still
-- names `members.chat_timeout_reason` in its writes, and migrations deploy
-- before the API. A later change drops `members.chat_timeout_reason`,
-- `chat_mutes.reason` and their length checks once the new API serves
-- (#8299's follow-up issue).
--
-- Promotion: runs before the API, which is safe both ways (the old API reads
-- a null reason as none). Writes data: nulls every stored reason. Nothing by
-- hand. Check: `select count(*) from public.members where
-- chat_timeout_reason is not null` and the same on `public.chat_mutes` where
-- `reason is not null` both return 0.
-- Rollback: none needed for the code; the reasons themselves are gone, so
-- only "restore from backup" (docs/ops/db-rollback-playbook.md) brings them
-- back.

update public.members
   set chat_timeout_reason = null
 where chat_timeout_reason is not null;

update public.chat_mutes
   set reason = null
 where reason is not null;
