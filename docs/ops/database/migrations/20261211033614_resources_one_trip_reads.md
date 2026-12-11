# 20261211033614_resources_one_trip_reads.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

PROOF ONLY (#7606). Adds the two one-trip Resources reads both ways: the SQL
functions `documents_list_for` and `document_folders_for` (Way A), and the
read-only group role `resources_reader` with column grants and SELECT
policies (Way B). Both read the view `meeting_transcript_flags` (whether a
meeting keeps a transcript, without its text). Paul picks one way on #7606; the other way's part is deleted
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
  on #7606. Writes no data. A view, functions, a role, grants and policies.
  Each `create policy` takes an ACCESS EXCLUSIVE lock on its table (`members`,
  `users`, `chapters`, `roles`, `events`, `meetings` and the two documents
  tables), which queues every read behind it while it waits; the migration
  sets `lock_timeout = '5s'`, so it fails instead of stalling the API. Rerun
  it at a quiet moment if it does. Way B also needs a login role made by hand
  (`create role <login> login password '…' in role resources_reader`), its
  transaction-pooler connection string stored in Infisical as
  `RESOURCES_PROOF_DATABASE_URL`, Supabase's CA certificate as
  `RESOURCES_PROOF_DATABASE_CA` (without it the connection is encrypted but the
  server is not verified), and the API deployed after
  ([`ENV_REFERENCE.md`](../../../internal/environment/ENV_REFERENCE.md)).

## Rollback

Reverting is worth it if the proof is abandoned. A forward migration:

```sql
drop function if exists public.documents_list_for(uuid, uuid, boolean, text, text, boolean);
drop function if exists public.document_folders_for(uuid, uuid);
drop view if exists public.meeting_transcript_flags;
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
