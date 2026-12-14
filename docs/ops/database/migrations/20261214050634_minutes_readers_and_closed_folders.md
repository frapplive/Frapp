# 20261214050634_minutes_readers_and_closed_folders.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Minutes are read by those their meeting invites who also pass the lists of the Documents folder they are filed in, a file may add readers past its folder, and folders start closed to Actives. Every folder and Drive connection open to everyone is closed ([#7890](https://github.com/frapplive/Frapp/issues/7890), step A of [#7889](https://github.com/frapplive/Frapp/issues/7889); Paul's pick on 2026-12-14).

## Promotion

- **Purpose**: `chapter_documents` gains `also_seen_by text[]` and `meetings` gains `readers_added text[]`, both nullable and checked like any access list (`chat_access_list_valid`, not empty). New function `closed_document_list(chapter)`: the chapter's Actives role (`system_key` MEMBER) and its top tier. `file_minutes_document` makes the Minutes folder with that list, takes a chapter's own "Minutes" folder whatever its list, and copies a meeting's `readers_added` onto its row. `documents_list_for` and `document_folders_for` (the one-trip reads of #7606) let a file's added readers past its lists, and show its folder to them at Can view. `document_access_strip_entry` also takes a deleted role's, tier's or class's entry off the two new lists. New table `documents_closed_20261214` (service role only) records every folder and Drive connection the data step closed, for the rollback. **Data**: every `chapter_document_folders` row and every `chapter_drive_connections` row with `who_can_see` null becomes the closed list (folders keep every Can edit and Can manage entry). A `NOTICE` reports how many it closed. A chapter with neither an Actives role nor a tier stays open.
- **Checks**: `select count(*) from public.chapter_document_folders where who_can_see is null;` is 0, or the number the notice named as left open. `select count(*) from public.chapter_drive_connections where who_can_see is null;` is 0. `select public.closed_document_list(id) from public.chapters limit 3;` answers a role and a tier entry. `select also_seen_by from public.chapter_documents limit 1;` and `select readers_added from public.meetings limit 1;` run. `select kind, count(*) from public.documents_closed_20261214 group by kind;` matches the notice.
- **Promoter notes**: apply before the API that reads `also_seen_by` and `readers_added` (the API selects them). It writes data: it closes every open folder and Drive connection, which is Paul's pick on #7889. The rows it closed are kept in `documents_closed_20261214`, so officers can be told which folders to reopen (join on `chapter_document_folders`) and a rollback can reopen exactly those. No row is deleted and files' own lists are untouched. Drop the table in a later migration once the change has settled.

## Rollback

The schema and functions are undone by a forward migration. The data step is undone from `documents_closed_20261214`, which names every folder and Drive connection this migration closed; a folder an officer has since given a list of their own is reopened too, so check with Paul before running it on production. Revert the API first ([playbook](../../db-rollback-playbook.md#3-undo-one-migration)).

```sql
-- Reopen exactly the folders and connections this migration closed.
update public.chapter_document_folders f
   set who_can_see = null
  from public.documents_closed_20261214 c
 where c.kind = 'folder' and c.id = f.id;
update public.chapter_drive_connections d
   set who_can_see = null
  from public.documents_closed_20261214 c
 where c.kind = 'drive_connection' and c.id = d.id;
-- The one-trip reads, filing and the strip trigger: re-run their definitions
-- from 20261211033614_resources_one_trip_reads.sql,
-- 20261125000245_minutes_filed_as_documents.sql and
-- 20261202161540_document_folder_levels.sql before dropping the columns.
drop table if exists public.documents_closed_20261214;
drop function if exists public.closed_document_list(uuid);
alter table public.meetings drop column if exists readers_added;
alter table public.chapter_documents drop column if exists also_seen_by;
```
