-- Uploaded minutes: the recording secretary's own minutes file, kept beside
-- Frapp's minutes (#6313, asked by Shawn; `spec/behavior/meetings.md`
-- § Uploaded minutes).
--
-- WHAT CHANGES
--
-- `meeting_minutes_files`, at most one row per meeting: the file an officer
-- uploaded, its name, type and size, who uploaded it and when. Uploading
-- again replaces the row. The object itself is in the private `documents`
-- bucket under `chapters/{chapter_id}/minutes/{meeting_id}/{upload_id}/{file}`,
-- uploaded through an API-signed URL like every Documents file; the API is
-- the only reader and signs a link for a member only when that member may
-- read the minutes (the meeting's own rule, `MeetingService.canRead`).
--
-- It is not a `chapter_documents` row on purpose: a Documents file is read by
-- Documents' own who-can-see lists and indexed for Frapp AI as a document,
-- either of which could show it to a member the meeting leaves out.
--
-- RLS on and no policies: the API reads and writes with the service role.
-- Deleting the minutes removes the row (cascade) and the API deletes the
-- object. A deleted account leaves the file with the chapter, as a deleted
-- account's Documents uploads stay: account deletion keeps the `users` row as
-- a "Deleted User" tombstone, which the API names. `on delete set null` only
-- covers a hard delete of that row, which nothing does today.
--
-- Locks. The foreign keys add triggers to `meetings`, `chapters` and
-- `users`, each taking a SHARE ROW EXCLUSIVE lock until commit. The table is
-- new and empty, so that is milliseconds.

create table if not exists public.meeting_minutes_files (
  meeting_id uuid primary key,
  chapter_id uuid not null references public.chapters(id) on delete cascade,
  upload_id uuid not null,
  storage_path text not null,
  file_name text not null,
  mime_type text not null,
  size_bytes bigint not null,
  uploaded_by uuid references public.users(id) on delete set null,
  uploaded_at timestamptz not null default now(),
  -- The link carries the chapter, so a row can never name another chapter's
  -- minutes (`meetings_id_chapter_key`, 20261125000245).
  constraint meeting_minutes_files_meeting_fkey
    foreign key (meeting_id, chapter_id)
    references public.meetings (id, chapter_id)
    on delete cascade,
  constraint meeting_minutes_files_storage_path_len
    check (char_length(storage_path) between 1 and 400),
  constraint meeting_minutes_files_file_name_len
    check (char_length(file_name) between 1 and 255),
  constraint meeting_minutes_files_mime_type_len
    check (char_length(mime_type) between 1 and 200),
  -- 25MB = MAX_UPLOAD_BYTES in @repo/validation; this is the backstop.
  constraint meeting_minutes_files_size
    check (size_bytes between 1 and 26214400)
);

alter table public.meeting_minutes_files enable row level security;

create index if not exists idx_meeting_minutes_files_chapter
  on public.meeting_minutes_files (chapter_id);
create index if not exists idx_meeting_minutes_files_uploaded_by
  on public.meeting_minutes_files (uploaded_by)
  where uploaded_by is not null;

comment on table public.meeting_minutes_files is
  'A meeting''s uploaded minutes file (#6313): the chapter''s own minutes kept beside Frapp''s. The object is in the documents bucket under chapters/{chapter}/minutes/{meeting}/; read only through the API, by members who may read the minutes. See 20261130051220_meeting_minutes_files.sql.';
