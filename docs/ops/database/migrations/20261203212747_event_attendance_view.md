# 20261203212747_event_attendance_view.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Gives the new read-only `events:view_attendance` permission (#6068) to every tier and role that holds `events:update` or `tasks:manage`, the keys that mark a chapter's officers and chairs. It follows those keys, not tier names: a chair whose role and tier hold neither gets nothing, and a chapter that gave `tasks:manage` to its members gives them the read too. On staging (checked read only, 2026-12-03) it reaches the Cabinet and Committee Chairs tiers of the chapter with members (17 members) and no other tier.

## Promotion

- **Purpose**: An officer or chair can see who came to any event they can see, in the app and by asking Frapp, without being able to mark attendance or read excuse reasons (`spec/behavior/events.md` § Who came). After it:
  - every `role_tiers` row holding `events:update` or `tasks:manage` also holds `events:view_attendance`;
  - every role holding either outside that (and not `*`) has `events:view_attendance` switched on as an override;
  - a role in such a tier that its chapter switched both `events:update` and `tasks:manage` off for has `events:view_attendance` switched off, so it doesn't gain the read through its tier.
- **Checks**:
  - `select count(*) from role_tiers where ('events:update' = any (permissions) or 'tasks:manage' = any (permissions)) and not ('events:view_attendance' = any (permissions));` returns 0.
  - `select count(*) from roles where ('events:update' = any (permissions) or 'tasks:manage' = any (permissions)) and not ('events:view_attendance' = any (permissions)) and not ('*' = any (permissions)) and not (permission_overrides ? 'events:view_attendance');` returns 0.
- **Promoter notes**: Data only (permission arrays and overrides), no schema change. Safe in either order against the API: the API before #6068 ignores the unknown permission, and the API from #6068 only widens one read route for its holders. Migration first is still the normal order, so chairs get the read the moment the API ships.

## Rollback

Worth it only if the read itself must be taken away. A forward migration ([playbook](../../db-rollback-playbook.md#decision-matrix)) that takes the permission back off every tier and role. A chapter that switched it on or off by hand since loses that choice.

```sql
update public.role_tiers
   set permissions = array_remove(permissions, 'events:view_attendance');
update public.roles
   set permission_overrides = permission_overrides - 'events:view_attendance'
 where permission_overrides ? 'events:view_attendance';
```
