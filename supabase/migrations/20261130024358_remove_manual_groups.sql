-- Manual groups are gone (Paul, 2026-11-30, #6290; step 2, #6293): a role
-- with no permissions does the same job. The groups Frapp keeps from member
-- details (pledge class, class year, major) stay until #6290's open question
-- on them is answered; step 3 (#6294) drops what is left.
--
-- 1. Recruitment's contacts pick becomes a role (`rush_settings.contacts_role_id`),
--    since the contacts Group (#5973) was the one feature built on a manual
--    group. A pick a chapter had is not carried over: a group's members
--    don't map to a role, so the officer picks the role again.
-- 2. Every manual group, its members and every list entry naming one are
--    copied to `removed_manual_groups_20261130` first, for the rollback.
-- 3. Every manual group is deleted, exactly as an officer's Delete did:
--    the existing triggers take its `group:<id>` entry off every channel,
--    category, folder and document list (`chat_access_strip_entry`,
--    `document_access_strip_entry`), and `rush_settings.contacts_group_id`
--    clears (`on delete set null`). No list ever opens to everyone (`null`):
--    a channel or category list the strip would empty falls back to the
--    chapter's top tier (20261120051720), and a folder's or document's is
--    left `{}`, which admits only the President (`*`). Two lists no trigger
--    strips are cleared here: a Drive connection's `who_can_see` (left `{}`
--    the same way) and a task's `followed_by`.
-- 4. `groups:manage` comes off every tier and every role's overrides; each
--    role's `permissions` follows by trigger (`role_effective_permissions`).

-- ---------------------------------------------------------------------------
-- 1. Recruitment contacts: a role.
-- ---------------------------------------------------------------------------

alter table public.rush_settings
  add column if not exists contacts_role_id uuid
    references public.roles(id) on delete set null;

create index if not exists rush_settings_contacts_role_idx
  on public.rush_settings (contacts_role_id)
  where contacts_role_id is not null;

comment on column public.rush_settings.contacts_role_id is
  'The recruitment contacts role: its members who hold rush:view are told about each interest-form submission, with rush:manage holders (#6293, replacing contacts_group_id).';

comment on column public.rush_settings.contacts_group_id is
  'Retired by #6293 (manual groups removed, #6290): always null from 20261130024358; dropped by #6294.';

-- ---------------------------------------------------------------------------
-- 2. What is about to go, kept for the rollback.
-- ---------------------------------------------------------------------------

create table if not exists public.removed_manual_groups_20261130 (
  -- `group`: a `chapter_groups` row as JSON; `member`: a
  -- `chapter_group_members` row; `entry`: a list that named a group, as
  -- `{table, id, column, entry}`.
  kind text not null check (kind in ('group', 'member', 'entry')),
  chapter_id uuid not null,
  row jsonb not null,
  removed_at timestamptz not null default now()
);

alter table public.removed_manual_groups_20261130 enable row level security;
revoke all on table public.removed_manual_groups_20261130
  from public, anon, authenticated;

comment on table public.removed_manual_groups_20261130 is
  'Manual groups, their members and the list entries naming them, as they were before 20261130024358_remove_manual_groups.sql deleted them (#6293). For its rollback only; no policy, so no client reads it. Drop once Paul is sure (#6294).';

insert into public.removed_manual_groups_20261130 (kind, chapter_id, row)
select 'group', g.chapter_id, to_jsonb(g)
  from public.chapter_groups g
 where g.kind = 'manual';

insert into public.removed_manual_groups_20261130 (kind, chapter_id, row)
select 'member', m.chapter_id, to_jsonb(m)
  from public.chapter_group_members m
  join public.chapter_groups g on g.id = m.group_id
 where g.kind = 'manual';

-- Every list entry naming a manual group, wherever lists live.
with manual as (
  select 'group:' || g.id::text as entry, g.chapter_id
    from public.chapter_groups g
   where g.kind = 'manual'
),
named as (
  select 'chat_channels' as tbl, c.id, 'who_can_see' as col, m.entry, m.chapter_id
    from public.chat_channels c join manual m
      on m.chapter_id = c.chapter_id and m.entry = any (c.who_can_see)
  union all
  select 'chat_channels', c.id, 'who_can_post', m.entry, m.chapter_id
    from public.chat_channels c join manual m
      on m.chapter_id = c.chapter_id and m.entry = any (c.who_can_post)
  union all
  select 'chat_channel_categories', c.id, 'who_can_see', m.entry, m.chapter_id
    from public.chat_channel_categories c join manual m
      on m.chapter_id = c.chapter_id and m.entry = any (c.who_can_see)
  union all
  select 'chat_channel_categories', c.id, 'who_can_post', m.entry, m.chapter_id
    from public.chat_channel_categories c join manual m
      on m.chapter_id = c.chapter_id and m.entry = any (c.who_can_post)
  union all
  select 'chapter_document_folders', f.id, 'who_can_see', m.entry, m.chapter_id
    from public.chapter_document_folders f join manual m
      on m.chapter_id = f.chapter_id and m.entry = any (f.who_can_see)
  union all
  select 'chapter_documents', d.id, 'who_can_see', m.entry, m.chapter_id
    from public.chapter_documents d join manual m
      on m.chapter_id = d.chapter_id and m.entry = any (d.who_can_see)
  union all
  select 'chapter_drive_connections', d.id, 'who_can_see', m.entry, m.chapter_id
    from public.chapter_drive_connections d join manual m
      on m.chapter_id = d.chapter_id and m.entry = any (d.who_can_see)
  union all
  select 'tasks', t.id, 'followed_by', m.entry, m.chapter_id
    from public.tasks t join manual m
      on m.chapter_id = t.chapter_id and t.followed_by = m.entry
  union all
  -- A task sent to a manual group, and an open task scoped to one, keep
  -- their id as a deleted group's always did; kept here so a rollback can
  -- tell them apart.
  select 'task_groups', t.id, 'target_id', m.entry, m.chapter_id
    from public.task_groups t join manual m
      on m.chapter_id = t.chapter_id and t.audience = 'group'
     and 'group:' || t.target_id::text = m.entry
  union all
  select 'open_tasks', o.id, 'scope_id', m.entry, m.chapter_id
    from public.open_tasks o join manual m
      on m.chapter_id = o.chapter_id and o.scope = 'group'
     and 'group:' || o.scope_id::text = m.entry
  union all
  select 'rush_settings', r.chapter_id, 'contacts_group_id', m.entry, m.chapter_id
    from public.rush_settings r join manual m
      on m.chapter_id = r.chapter_id and 'group:' || r.contacts_group_id::text = m.entry
)
insert into public.removed_manual_groups_20261130 (kind, chapter_id, row)
select 'entry', n.chapter_id,
       jsonb_build_object('table', n.tbl, 'id', n.id, 'column', n.col, 'entry', n.entry)
  from named n;

-- ---------------------------------------------------------------------------
-- 3. Delete them.
-- ---------------------------------------------------------------------------

-- The lists no delete trigger reaches, first.
update public.chapter_drive_connections d
   set who_can_see = array(
         select e from unnest(d.who_can_see) as e
          where e not in (
            select 'group:' || g.id::text from public.chapter_groups g
             where g.kind = 'manual' and g.chapter_id = d.chapter_id
          )
       )
 where d.who_can_see is not null
   and exists (
     select 1 from public.chapter_groups g
      where g.kind = 'manual' and g.chapter_id = d.chapter_id
        and 'group:' || g.id::text = any (d.who_can_see)
   );

-- A task "from" a manual group is from nobody, as one from a deleted role is.
update public.tasks t
   set followed_by = null
  from public.chapter_groups g
 where g.kind = 'manual'
   and g.chapter_id = t.chapter_id
   and t.followed_by = 'group:' || g.id::text;

-- Members go with their group (`on delete cascade`); the triggers strip the
-- channel, category, folder and document lists; the contacts pick clears.
delete from public.chapter_groups where kind = 'manual';

-- ---------------------------------------------------------------------------
-- 4. groups:manage leaves every tier and every role.
-- ---------------------------------------------------------------------------

update public.role_tiers
   set permissions = array_remove(permissions, 'groups:manage')
 where 'groups:manage' = any (permissions);

update public.roles
   set permission_overrides = permission_overrides - 'groups:manage'
 where permission_overrides ? 'groups:manage';
