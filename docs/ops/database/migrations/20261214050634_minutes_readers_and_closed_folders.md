# 20261214050634_minutes_readers_and_closed_folders.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Minutes are read by those their meeting invites who also pass the lists of the Documents folder they are filed in, a file may add readers past its folder, and folders start closed to Actives. Every folder and Drive connection open to everyone is closed ([#7890](https://github.com/frapplive/Frapp/issues/7890), step A of [#7889](https://github.com/frapplive/Frapp/issues/7889); Paul's pick on 2026-12-14).

## Promotion

- **Purpose**: `chapter_documents` gains `also_seen_by text[]` and `meetings` gains `readers_added text[]`, both nullable and checked like any access list (`chat_access_list_valid`, not empty). New function `closed_document_list(chapter)`: the chapter's Actives role (`system_key` MEMBER) and its top tier. `file_minutes_document` makes the Minutes folder with that list, takes a chapter's own "Minutes" folder whatever its list, and copies a meeting's `readers_added` onto its row. `documents_list_for` and `document_folders_for` (the one-trip reads of #7606) let a file's added readers past its lists, and show its folder to them at Can view. **Data**: every `chapter_document_folders` row and every `chapter_drive_connections` row with `who_can_see` null becomes the closed list (folders keep every Can edit and Can manage entry). A `NOTICE` reports how many it closed. A chapter with neither an Actives role nor a tier stays open.
- **Checks**: `select count(*) from public.chapter_document_folders where who_can_see is null;` is 0, or the number the notice named as left open. `select count(*) from public.chapter_drive_connections where who_can_see is null;` is 0. `select public.closed_document_list(id) from public.chapters limit 3;` answers a role and a tier entry. `select also_seen_by from public.chapter_documents limit 1;` and `select readers_added from public.meetings limit 1;` run.
- **Promoter notes**: apply before the API that reads `also_seen_by` and `readers_added` (the API selects them). It writes data: it closes every open folder and Drive connection, which is Paul's pick on #7889. Before applying to production, count the open folders (`select chapter_id, name from public.chapter_document_folders where who_can_see is null`) and keep that list, so officers can be told which folders to reopen and a rollback can reopen exactly those. No row is deleted and files' own lists are untouched.

## Rollback

The schema and functions are undone by a forward migration. The data step is undone only with the list of folders taken before applying (Promoter notes), because afterwards a closed list written by this migration can't be told apart from one an officer set to the same entries. Revert the API first, then run the statements below, filling in the saved ids ([playbook](../../db-rollback-playbook.md#3-undo-one-migration)).

```sql
-- Reopen exactly the folders and connections that were open before.
update public.chapter_document_folders set who_can_see = null
 where id in (/* the ids saved before applying */);
update public.chapter_drive_connections set who_can_see = null
 where id in (/* the ids saved before applying */);
-- The one-trip reads and filing: re-run their definitions from
-- 20261211033614_resources_one_trip_reads.sql and
-- 20261125000245_minutes_filed_as_documents.sql.
drop function if exists public.closed_document_list(uuid);
alter table public.meetings drop column if exists readers_added;
alter table public.chapter_documents drop column if exists also_seen_by;
```
