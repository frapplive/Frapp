-- Ask photos (#8327; Paul, 2026-12-19: "let user send images"; his pick:
-- "Keep it with the saved chat"). A member attaches photos to a question in
-- Ask's field: each is uploaded to the private `ask-photos` bucket first, at
-- `<chapter id>/<user id>/<photo id>.<ext>`, then sent by that path with the
-- question. The model sees it with that question only.
--
-- 1. `ask-photos` bucket: private, images only, 5 MB each (the most the
--    model reads). The API mints
--    every upload URL and reads every object with the service role.
-- 2. `ai_ask_photos`: which saved chat keeps which photo. A row is written
--    when the turn is saved to History, and cascades with its chat, so a
--    photo's row goes however the chat does (deleted, swept after 90 days,
--    the member's No on the AI sheet, leaving the chapter, deleting the
--    account). The API's hourly sweep deletes every object no row names
--    once it is a day old: an upload never sent, a question not saved, and
--    the photos of a chat that went by a cascade. A delete the member makes
--    also deletes the objects at once.
--
-- RLS on and no policies: only the API reads and writes them.
--
-- Promotion: apply before the API that uses it; writes no row. Check:
--   select id, public from storage.buckets where id = 'ask-photos';
--   select count(*) from public.ai_ask_photos;
-- Rollback: a forward migration with
--   drop table if exists public.ai_ask_photos;
--   delete from storage.buckets where id = 'ask-photos';
-- (after emptying the bucket).
--
-- Locks: the foreign keys add triggers to `ai_ask_conversations`, `chapters`
-- and `users`, a SHARE ROW EXCLUSIVE lock on each until commit, on a new and
-- empty table: milliseconds.

-- 1. ------------------------------------------------------------------------

-- Guarded on storage.buckets existing: the PGlite harness replays migrations
-- into bare Postgres, which has no storage schema.
do $$
begin
  if to_regclass('storage.buckets') is null then
    return;
  end if;

  insert into storage.buckets (id, name, public, allowed_mime_types, file_size_limit)
  values (
    'ask-photos',
    'ask-photos',
    false,
    array['image/jpeg', 'image/png', 'image/webp', 'image/gif'],
    5242880
  )
  on conflict (id) do update
    set public = excluded.public,
        allowed_mime_types = excluded.allowed_mime_types,
        file_size_limit = excluded.file_size_limit;
end
$$;

-- 2. ------------------------------------------------------------------------

create table if not exists public.ai_ask_photos (
  -- The object's path in `ask-photos`.
  storage_path text primary key,
  conversation_id uuid not null
    references ai_ask_conversations(id) on delete cascade,
  chapter_id uuid not null references chapters(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint ai_ask_photos_path_size check (char_length(storage_path) <= 200)
);

create index if not exists ai_ask_photos_conversation
  on public.ai_ask_photos (conversation_id);
create index if not exists ai_ask_photos_chapter
  on public.ai_ask_photos (chapter_id);
create index if not exists ai_ask_photos_user
  on public.ai_ask_photos (user_id);

alter table public.ai_ask_photos enable row level security;

comment on table public.ai_ask_photos is
  'Ask photos kept with a saved chat (#8327). Cascades with the chat; the API sweeps objects no row names. API only. See 20261219151213_ask_photos.sql.';
