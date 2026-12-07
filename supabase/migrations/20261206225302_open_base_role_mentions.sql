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
-- Those defaults were the code's, not a chapter's, so each is turned on,
-- except where an officer chose it: a role whose latest audited `@` change
-- (`role_updated` in `chapter_audit_log`, `diff.mentionable`) switched it
-- off keeps it off. That also keeps a council that closed its Delegate role
-- (keyed MEMBER, seeded on) closed. No staging role had such a change when
-- this was written. The seeds (`DEFAULT_SYSTEM_ROLES`, the council profiles)
-- start both on from now.
-- Only the switch changes; no other column or row is written.
-- Idempotent: a second run matches no row.

update public.roles r
   set mentionable = true
 where r.system_key in ('EVERYONE', 'MEMBER')
   and r.mentionable = false
   and coalesce((
         select (a.diff -> 'mentionable' ->> 'to')::boolean
           from public.chapter_audit_log a
          where a.action = 'role_updated'
            and a.target_id::text = r.id::text
            and a.diff ? 'mentionable'
          order by a.created_at desc
          limit 1
       ), true);
