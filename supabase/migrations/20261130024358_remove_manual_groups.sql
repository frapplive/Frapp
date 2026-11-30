-- Manual groups are gone (Paul, 2026-11-30, #6290; step 2, #6293): a role
-- with no permissions does the same job. The groups Frapp keeps from member
-- details (pledge class, class year, major) stay until #6290's open question
-- on them is answered; step 3 (#6294) drops what is left.
--
-- 1. Recruitment's contacts pick becomes a role (`rush_settings.contacts_role_id`),
--    since the contacts Group (#5973) was the one feature built on a group.
--    No pick is carried over, whatever kind of group it named: a group's
--    members don't map to a role, so the officer picks a role again, and
--    `contacts_group_id` is cleared on every row so nothing reads a stale one.
-- 2. Every manual group is deleted, exactly as an officer's Delete did:
--    its members go by cascade, and the existing triggers take its
--    `group:<id>` entry off every channel and category list
--    (`chat_access_strip_entry`) and every folder, document and Drive
--    connection list (`document_access_strip_entry`, which has stripped
--    Drive connections since 20261116201337). No list ever opens to
--    everyone (`null`): a channel or category list the strip would empty
--    falls back to the chapter's top tier (20261120051720), and any other is
--    left `{}`, which admits only the President (`*`). A task's
--    `followed_by`, which no trigger reaches, is cleared here.
-- 3. `groups:manage` comes off every tier and every role's overrides; each
--    role's `permissions` follows by trigger (`role_effective_permissions`).
--
-- Not reversible by a later migration: Paul decided to delete this data
-- (#6290). The rollback is a restore from backup; see the ledger page.

-- ---------------------------------------------------------------------------
-- 1. Recruitment contacts: a role.
-- ---------------------------------------------------------------------------

alter table public.rush_settings
  add column if not exists contacts_role_id uuid
    references public.roles(id) on delete set null;

create index if not exists rush_settings_contacts_role_idx
  on public.rush_settings (contacts_role_id)
  where contacts_role_id is not null;

update public.rush_settings
   set contacts_group_id = null
 where contacts_group_id is not null;

comment on column public.rush_settings.contacts_role_id is
  'The recruitment contacts role: its members who hold rush:view are told about each interest-form submission, with rush:manage holders (#6293, replacing contacts_group_id).';

comment on column public.rush_settings.contacts_group_id is
  'Retired by #6293 (Groups removed, #6290): cleared by 20261130024358 and never written since; dropped by #6294.';

comment on table public.chapter_interest_forms is
  'A chapter''s interest form at /f/<slug> (ifc-recruitment.md § Chapter interest forms, ADR-27). One live row per chapter; replacing it stamps replaced_at and issues a new slug. Created closed; rush:manage opens it. Who hears of a submission is the holders of rush_settings.contacts_role_id who hold rush:view (#6293), beside rush:manage.';

-- ---------------------------------------------------------------------------
-- 2. Delete the manual groups.
-- ---------------------------------------------------------------------------

-- A task "from" a manual group is from nobody, as one from a deleted role is.
update public.tasks t
   set followed_by = null
  from public.chapter_groups g
 where g.kind = 'manual'
   and g.chapter_id = t.chapter_id
   and t.followed_by = 'group:' || g.id::text;

delete from public.chapter_groups where kind = 'manual';

-- ---------------------------------------------------------------------------
-- 3. groups:manage leaves every tier and every role.
-- ---------------------------------------------------------------------------

update public.role_tiers
   set permissions = array_remove(permissions, 'groups:manage')
 where 'groups:manage' = any (permissions);

update public.roles
   set permission_overrides = permission_overrides - 'groups:manage'
 where permission_overrides ? 'groups:manage';
