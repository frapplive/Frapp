# 20261202161540_document_folder_levels.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Documents: a folder says who may edit in it and who may manage it, beside who sees it ([#6449](https://github.com/frapplive/Frapp/issues/6449) item 6, [`spec/behavior/chapter-docs.md` § Folder levels](../../../../spec/behavior/chapter-docs.md#folder-levels)).

## Promotion

- **Purpose**: adds `chapter_document_folders.can_edit` and `can_manage` (`text[]`, not null, default `'{}'`), each checked to hold only `tier:` and `role:` entries. A trigger (`chapter_document_folders_keep_levels`) keeps an entry at one level and both lists inside `who_can_see` on every insert and update, and starts a repeating meeting's minutes folder with the Minutes folder's levels. `document_access_strip_entry` is redefined (same signature and triggers) to take a deleted role's or tier's entry off the two new lists too. Two service-role functions are added: `set_document_folder_access` saves a folder's three lists under its lock, only while they are still the ones its caller read, and on those of the folders inside it the caller names (the ones they see) that held the same lists; `create_document_folder_inside` makes a folder under another with that folder's name and lists as they are when it is written.
- **Checks**:

  ```sql
  select column_name, is_nullable, column_default from information_schema.columns
   where table_name = 'chapter_document_folders' and column_name in ('can_edit', 'can_manage'); -- two rows, NO, '{}'::text[]
  select count(*) from public.chapter_document_folders
   where can_edit <> '{}' or can_manage <> '{}';                                                -- 0
  select tgname from pg_trigger where tgname = 'chapter_document_folders_keep_levels';          -- one row
  select proname from pg_proc
   where proname in ('set_document_folder_access', 'create_document_folder_inside');            -- two rows
  select has_function_privilege('authenticated',
    'public.set_document_folder_access(uuid, uuid, text[], text[], text[], text[], text[], text[], uuid[])', 'execute'); -- false
  select prosrc like '%can_manage%' from pg_proc where proname = 'document_access_strip_entry'; -- true
  ```

- **Promoter notes**: additive, and writes no data. A constant default on a new column rewrites no rows, so the roughly 1,000 folders staging holds are not touched; every folder starts with two empty lists, which is the rules as they were. Apply before the API that reads the columns (`GET /v1/documents/folders` and every documents write). An API on the previous revision never reads or writes the two columns and never calls the two functions; the trigger does nothing to its writes while both lists are empty, and its role and tier deletes run the redefined strip function with the same result on `who_can_see`.

## Rollback

Worth reverting only if folder levels have to come off entirely. First deploy an API without them: the one that ships with this migration selects the two columns on every folder read and calls both functions. Dropping the columns loses every level an officer set; who sees each folder (`who_can_see`) is untouched, and the two chapter-wide permissions decide everything again ([playbook](../../db-rollback-playbook.md#decision-matrix)).

Before dropping the columns, put `document_access_strip_entry` back as [`20261116201337_drive_folder_access.sql`](20261116201337_drive_folder_access.md) defines it (run that file's `create or replace function public.document_access_strip_entry` statement again): the version here names both columns, and every role or tier delete would fail without them.

```sql
drop function if exists public.create_document_folder_inside(uuid, uuid, text, integer, integer);
drop function if exists public.set_document_folder_access(uuid, uuid, text[], text[], text[], text[], text[], text[], uuid[]);
drop trigger if exists chapter_document_folders_keep_levels on public.chapter_document_folders;
drop function if exists public.chapter_document_folders_keep_levels();
-- first: re-run document_access_strip_entry from 20261116201337_drive_folder_access.sql
alter table public.chapter_document_folders
  drop constraint if exists chapter_document_folders_can_edit_valid,
  drop constraint if exists chapter_document_folders_can_manage_valid,
  drop column if exists can_edit,
  drop column if exists can_manage;
drop function if exists public.document_access_lists_match(text[], text[]);
drop function if exists public.document_level_list_valid(text[]);
```
