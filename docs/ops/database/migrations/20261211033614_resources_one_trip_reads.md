# 20261211033614_resources_one_trip_reads.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

PROOF ONLY (#7606). Adds the two one-trip Resources reads both ways: the SQL
functions `documents_list_for` and `document_folders_for` (Way A), and the
read-only group role `resources_reader` with column grants and SELECT
policies (Way B). Paul picks one way on #7606; the other way's part is deleted
from this file before it merges, so `main` never carries both.

## Promotion

- **Purpose**: `GET /v1/documents` and `GET /v1/documents/folders` decide who
  sees what in one database statement each instead of 2 to 12 PostgREST calls.
  Nothing reads them until the API runs with `RESOURCES_READ_PATH=a` or `b`.
- **Checks**: `select proname from pg_proc where proname in
  ('documents_list_for', 'document_folders_for');` returns both (Way A).
  `select rolname, rolcanlogin from pg_roles where rolname =
  'resources_reader';` returns one row with `f` (Way B).
- **Promoter notes**: not applied to staging or production without Paul's yes
  on #7606. Writes no data. Functions, a role, grants and policies only; each
  `create policy` takes a brief SHARE ROW EXCLUSIVE lock. Way B also needs a
  login role made by hand (`create role <login> login password '…' in role
  resources_reader`), its pooler connection string stored in Infisical as
  `RESOURCES_PROOF_DATABASE_URL`, and the API deployed after.

## Rollback

Reverting is worth it if the proof is abandoned. A forward migration:

```sql
drop function if exists public.documents_list_for(uuid, uuid, boolean, text, text, boolean);
drop function if exists public.document_folders_for(uuid, uuid);
drop policy if exists resources_reader_select on public.members;
drop policy if exists resources_reader_select on public.roles;
drop policy if exists resources_reader_select on public.chapter_groups;
drop policy if exists resources_reader_select on public.users;
drop policy if exists resources_reader_select on public.chapters;
drop policy if exists resources_reader_select on public.chapter_documents;
drop policy if exists resources_reader_select on public.chapter_document_folders;
drop policy if exists resources_reader_select on public.meetings;
drop policy if exists resources_reader_select on public.events;
revoke all on all tables in schema public from resources_reader;
revoke usage on schema public from resources_reader;
-- Drop any login made for it first (`drop role <login>`).
drop role if exists resources_reader;
```
