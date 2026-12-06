-- Anyone can ping the chapter's base roles again (#7107).
--
-- Paul, 2026-12-06: pings work as they do on Discord. `@everyone`, `@here`
-- and the members' tier (`@Brothers`, `@Members`) are open to every member by
-- default, and a chapter that wants them stricter turns a role's switch off
-- from its role page. Strictness is the chapter's setting, never the code's.
--
-- Until now both base roles started officers-only:
--
-- * The Everyone role (`system_key` EVERYONE) carries `@everyone`, and `@here`
--   follows its switch. `20261112251000` set it off; `20261121020046` copied
--   that onto the new Everyone row.
-- * The Actives role (`system_key` MEMBER) kept the old row's switch when
--   `20261121020046` renamed it, so it stayed off too, and a tier holding it
--   follows it. So a member who is not an officer typing `@Brothers` was
--   silently pinging nobody.
--
-- No chapter chose either state: every staging chapter still had both off
-- when this was written. So every one is turned on. The seeds
-- (`DEFAULT_SYSTEM_ROLES`, the council profiles) start them on from now.
-- Only the two switches change; no other column or row is written.
-- Idempotent: a second run matches no row.

update public.roles
   set mentionable = true
 where system_key in ('EVERYONE', 'MEMBER')
   and mentionable = false;
