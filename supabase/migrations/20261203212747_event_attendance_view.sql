-- Who came to an event, read only (#6068, spec/behavior/events.md § Who came).
--
-- `events:view_attendance` lets its holder see who came to any event they can
-- see: `GET /v1/events/:id/attendance`, and the same read through Ask. It does
-- not mark, change or excuse attendance (every write stays on
-- `events:update`), and its holder never reads a member's excuse reason. Paul
-- picked it on 2026-11-24 ("Yes, for any chapter event") so a chair who ran a
-- work day can ask who came.
--
-- Existing chapters: every tier holding `events:update` or `tasks:manage`
-- gets it (the Exec board and the Officers and chairs tier), and so does any
-- other role holding either (as an override, which is how a role outside the
-- tiers, or one switched on beyond its tier, holds a permission). The
-- President's `*` already covers it. New chapters get it in their top two
-- starting tiers (`OFFICER_DEFAULT_PERMISSIONS`).
--
-- Data only: no table or column changes.

-- A role its chapter switched both off for (it sits in an officer tier but
-- holds neither) keeps it off: it gets the new permission switched off too,
-- before its tier gains it.
update public.roles r
   set permission_overrides =
         r.permission_overrides || jsonb_build_object('events:view_attendance', false)
  from public.role_tiers t
 where r.tier_id = t.id
   and ('events:update' = any (t.permissions) or 'tasks:manage' = any (t.permissions))
   and not ('events:view_attendance' = any (t.permissions))
   and not ('*' = any (r.permissions))
   and not ('events:update' = any (r.permissions))
   and not ('tasks:manage' = any (r.permissions))
   and not (r.permission_overrides ? 'events:view_attendance');

update public.role_tiers
   set permissions = permissions || array['events:view_attendance']
 where ('events:update' = any (permissions) or 'tasks:manage' = any (permissions))
   and not ('events:view_attendance' = any (permissions));

update public.roles
   set permission_overrides =
         permission_overrides || jsonb_build_object('events:view_attendance', true)
 where ('events:update' = any (permissions) or 'tasks:manage' = any (permissions))
   and not ('*' = any (permissions))
   and not ('events:view_attendance' = any (permissions))
   and not (permission_overrides ? 'events:view_attendance');
