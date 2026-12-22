-- Clear any timeout or mute reason stored while #8299 was rolling out (#8365).
-- 20261219213841 emptied both columns before the API that stopped writing them
-- was serving, so an officer could still have saved one in between. The API in
-- this change no longer names either column, and it can't leave a reason behind
-- when it ends a timeout: `members_chat_timeout_reason_needs_until` refuses a
-- reason without a time, which would stop the sweep that lifts the timeout.
--
-- The columns are dropped in a later change, once this API serves everywhere:
-- the API serving while this runs still writes `reason: null`, and a write that
-- names a missing column fails.
--
-- Promotion: runs before the API, safe both ways. Writes data: nulls any
-- reason left. Nothing by hand. Check: `select count(*) from public.members
-- where chat_timeout_reason is not null` and the same on `public.chat_mutes`
-- where `reason is not null` both return 0.
-- Rollback: none needed for the code; a cleared reason comes back only by
-- "restore from backup" (docs/ops/db-rollback-playbook.md).

update public.members
   set chat_timeout_reason = null
 where chat_timeout_reason is not null;

update public.chat_mutes
   set reason = null
 where reason is not null;
