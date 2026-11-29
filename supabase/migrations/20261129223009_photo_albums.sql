-- Photos: chapter photo albums (#6263, spec/behavior/photos.md).
--
-- An album is chapter-wide: every member sees every album. Its photos are
-- either uploaded into it (a file in the private `photos` bucket below) or
-- pulled from a chat channel the whole chapter can read (a reference to the
-- message's attachment row, never a copy of its bytes).
--
-- Both tables are RLS on with no policies, like the rest of the schema
-- (docs/guides/database.md § 5): `anon` and `authenticated` read nothing, and
-- the API reads and writes on the service role after its own membership and
-- permission checks.
--
-- A pulled photo leaves its albums with its source:
--   - a message deleted in chat is a soft delete (`is_deleted`), so the
--     attachment row survives; the trigger in § 3 removes the album rows;
--   - an attachment or message row that is really deleted (a channel deleted,
--     a retention purge) cascades through the foreign key.
-- And it is shown only while its channel is still open to the whole chapter
-- (§ 4): a channel made private, or limited to some roles, after its photos
-- were pulled stops showing them in albums.

-- ---------------------------------------------------------------------------
-- 1. Tables.
-- ---------------------------------------------------------------------------

create table if not exists public.photo_albums (
  id uuid primary key default gen_random_uuid(),
  chapter_id uuid not null references public.chapters(id) on delete cascade,
  title text not null,
  -- The photo the album shows as its cover. Null is "the first photo".
  -- Foreign key added below, once the photos table exists.
  cover_photo_id uuid,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint photo_albums_title_len
    check (char_length(btrim(title)) between 1 and 80)
);

create index if not exists idx_photo_albums_chapter
  on public.photo_albums (chapter_id, created_at desc);

alter table public.photo_albums enable row level security;

drop trigger if exists trg_photo_albums_updated_at on public.photo_albums;
create trigger trg_photo_albums_updated_at
  before update on public.photo_albums
  for each row execute function update_updated_at();

create table if not exists public.photo_album_photos (
  id uuid primary key default gen_random_uuid(),
  album_id uuid not null references public.photo_albums(id) on delete cascade,
  chapter_id uuid not null references public.chapters(id) on delete cascade,
  added_by uuid references public.users(id) on delete set null,
  -- An upload: its object in the `photos` bucket, under the server-minted
  -- prefix chapters/{chapter_id}/photos/{upload_id}/, and its smaller copy
  -- at <that folder>/preview/preview.jpg when the client sent one.
  storage_path text,
  preview_storage_path text,
  -- A photo pulled from chat: the message's attachment.
  chat_attachment_id uuid
    references public.chat_message_attachments(id) on delete cascade,
  -- Display metadata for an upload, as a chat photo carries its own.
  width integer,
  height integer,
  thumbhash text,
  -- clock_timestamp, not now(): photos added in one write keep the order
  -- they were sent in, which is the album's order.
  created_at timestamptz not null default clock_timestamp(),
  constraint photo_album_photos_one_source
    check ((storage_path is null) <> (chat_attachment_id is null)),
  constraint photo_album_photos_dims_nonneg
    check ((width is null or width >= 0) and (height is null or height >= 0)),
  constraint photo_album_photos_thumbhash_len
    check (thumbhash is null or char_length(thumbhash) <= 64)
);

-- The album's photos in the order they were added.
create index if not exists idx_photo_album_photos_album
  on public.photo_album_photos (album_id, created_at, id);
-- Every read starts from the chapter (`visible_photo_album_photos` with no
-- album, for the Photos page's counts and covers).
create index if not exists idx_photo_album_photos_chapter
  on public.photo_album_photos (chapter_id, album_id);
-- The trigger's and the cascade's lookup.
create index if not exists idx_photo_album_photos_attachment
  on public.photo_album_photos (chat_attachment_id)
  where chat_attachment_id is not null;
-- A chat photo is in an album once.
create unique index if not exists photo_album_photos_album_attachment_key
  on public.photo_album_photos (album_id, chat_attachment_id)
  where chat_attachment_id is not null;
-- One uploaded object belongs to one album photo, so removing it never takes
-- a file another album still shows.
create unique index if not exists photo_album_photos_storage_path_key
  on public.photo_album_photos (storage_path)
  where storage_path is not null;

alter table public.photo_album_photos enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'photo_albums_cover_photo_fkey'
  ) then
    alter table public.photo_albums
      add constraint photo_albums_cover_photo_fkey
        foreign key (cover_photo_id)
        references public.photo_album_photos(id) on delete set null;
  end if;
end $$;

comment on table public.photo_albums is
  'Chapter photo albums (#6263, spec/behavior/photos.md). Every member sees every album; the creator and albums:manage holders edit. Photos: photo_album_photos.';
comment on table public.photo_album_photos is
  'One photo in an album: an upload in the photos bucket, or a chat attachment pulled from a channel open to the whole chapter. A pulled photo leaves with its message (trg_chat_messages_remove_album_photos) or attachment (cascade).';

-- ---------------------------------------------------------------------------
-- 2. The bucket.
-- ---------------------------------------------------------------------------
--
-- Mirrors `tasks` (20261113040005_task_photos.sql): private, no storage RLS
-- policies (every read and write goes through API-signed URLs), and
-- allowed_mime_types / file_size_limit pinned, because a signed upload URL
-- cannot pin a content type, so these columns are the only check on the
-- upload itself. MIME types stay in lockstep with kind "image" in
-- @repo/validation (packages/validation/src/upload-allowlists.ts).
-- 26214400 = 25MB = MAX_UPLOAD_BYTES. Guarded for the PGlite harness.
do $$
begin
  if to_regclass('storage.buckets') is null then
    return;
  end if;

  insert into storage.buckets (id, name, public, allowed_mime_types, file_size_limit)
  values (
    'photos',
    'photos',
    false,
    array['image/jpeg', 'image/png', 'image/gif', 'image/webp'],
    26214400
  )
  on conflict (id) do update set
    public = excluded.public,
    allowed_mime_types = excluded.allowed_mime_types,
    file_size_limit = excluded.file_size_limit;
end $$;

-- ---------------------------------------------------------------------------
-- 3. A message deleted in chat leaves every album.
-- ---------------------------------------------------------------------------

create or replace function public.remove_deleted_message_album_photos()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  delete from public.photo_album_photos p
   using public.chat_message_attachments a
   where a.message_id = new.id
     and p.chat_attachment_id = a.id;
  return new;
end;
$$;

-- A trigger function, never an RPC: no client role may execute it. Supabase
-- grants `anon` and `authenticated` directly, so revoking from `public`
-- alone leaves them able to (scripts/pglite/tiers/security-definer-search-path.mjs).
revoke all on function public.remove_deleted_message_album_photos() from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on function public.remove_deleted_message_album_photos() from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on function public.remove_deleted_message_album_photos() from authenticated;
  end if;
end $$;

drop trigger if exists trg_chat_messages_remove_album_photos on public.chat_messages;
create trigger trg_chat_messages_remove_album_photos
  after update of is_deleted on public.chat_messages
  for each row
  when (new.is_deleted and not old.is_deleted)
  execute function public.remove_deleted_message_album_photos();

-- ---------------------------------------------------------------------------
-- 4. What a member sees.
-- ---------------------------------------------------------------------------
--
-- One rule for every read, in one place:
--   - an upload always shows;
--   - a pulled photo shows while its message stands and its channel is still
--     open to the whole chapter: PUBLIC with no who-can-see list
--     (ROLE_GATED is exactly "has a list", 20261111233000), not the audit log;
--   - a photo whose author (the uploader, or the chat photo's sender) is in
--     `p_hidden_user_ids` doesn't show: the API passes who the reader has
--     blocked, as chat masks them.
-- Service role only: the API checks membership before it calls these.

create or replace function public.visible_photo_album_photos(
  p_chapter_id uuid,
  p_album_id uuid default null,
  p_hidden_user_ids uuid[] default '{}'
)
returns table (
  id uuid,
  album_id uuid,
  added_by uuid,
  created_at timestamptz,
  bucket text,
  storage_path text,
  preview_storage_path text,
  width integer,
  height integer,
  thumbhash text,
  chat_attachment_id uuid,
  channel_id uuid,
  message_id uuid,
  sender_id uuid
)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select p.id, p.album_id, p.added_by, p.created_at,
         'photos'::text, p.storage_path, p.preview_storage_path,
         p.width, p.height, p.thumbhash,
         null::uuid, null::uuid, null::uuid, null::uuid
    from public.photo_album_photos p
   where p.chapter_id = p_chapter_id
     and p.storage_path is not null
     and (p_album_id is null or p.album_id = p_album_id)
     and (p.added_by is null
          or not (p.added_by = any (coalesce(p_hidden_user_ids, '{}'))))
  union all
  select p.id, p.album_id, p.added_by, p.created_at,
         a.bucket, a.storage_path, a.preview_storage_path,
         a.width, a.height, a.thumbhash,
         a.id, a.channel_id, a.message_id, m.sender_id
    from public.photo_album_photos p
    join public.chat_message_attachments a on a.id = p.chat_attachment_id
    join public.chat_messages m on m.id = a.message_id
    join public.chat_channels c on c.id = a.channel_id
   where p.chapter_id = p_chapter_id
     and (p_album_id is null or p.album_id = p_album_id)
     and c.chapter_id = p_chapter_id
     and c.type = 'PUBLIC'
     and c.who_can_see is null
     and not coalesce(c.is_audit_log, false)
     and not m.is_deleted
     and (m.sender_id is null
          or not (m.sender_id = any (coalesce(p_hidden_user_ids, '{}'))));
$$;

-- Every album of the chapter with how many photos the reader sees in it and
-- its cover: the chosen photo while it shows, else the first one added.
create or replace function public.photo_album_summaries(
  p_chapter_id uuid,
  p_hidden_user_ids uuid[] default '{}'
)
returns table (
  id uuid,
  title text,
  created_by uuid,
  created_at timestamptz,
  updated_at timestamptz,
  photo_count integer,
  cover_id uuid,
  cover_bucket text,
  cover_storage_path text,
  cover_preview_storage_path text,
  cover_width integer,
  cover_height integer,
  cover_thumbhash text
)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  -- One pass over the chapter's visible photos: a count per album, and per
  -- album the chosen cover if it shows, else the first added.
  with visible as materialized (
    select v.*, al.cover_photo_id
      from public.visible_photo_album_photos(p_chapter_id, null, p_hidden_user_ids) v
      join public.photo_albums al on al.id = v.album_id
  ),
  counts as (
    select album_id, count(*)::int as photo_count
      from visible
     group by album_id
  ),
  covers as (
    select distinct on (album_id) *
      from visible
     order by album_id, (id = cover_photo_id) desc, created_at, id
  )
  select al.id, al.title, al.created_by, al.created_at, al.updated_at,
         coalesce(n.photo_count, 0),
         cv.id, cv.bucket, cv.storage_path, cv.preview_storage_path,
         cv.width, cv.height, cv.thumbhash
    from public.photo_albums al
    left join counts n on n.album_id = al.id
    left join covers cv on cv.album_id = al.id
   where al.chapter_id = p_chapter_id
   order by al.created_at desc, al.id;
$$;

-- The image attachments of one channel, newest first, for "Add from a
-- channel". The API checks the channel is open to the whole chapter first;
-- the same rule is repeated here so a slip there can't list a closed one.
-- Paged by (created_at, id): one message's photos, and a Discord import's
-- batch, share a created_at, so a timestamp alone would skip the rest of
-- them at a page boundary.
create or replace function public.channel_photo_attachments(
  p_chapter_id uuid,
  p_channel_id uuid,
  p_before timestamptz default null,
  p_before_id uuid default null,
  p_limit integer default 60,
  p_hidden_user_ids uuid[] default '{}'
)
returns table (
  id uuid,
  message_id uuid,
  bucket text,
  storage_path text,
  preview_storage_path text,
  width integer,
  height integer,
  thumbhash text,
  sender_id uuid,
  created_at timestamptz
)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select a.id, a.message_id, a.bucket, a.storage_path, a.preview_storage_path,
         a.width, a.height, a.thumbhash, m.sender_id, a.created_at
    from public.chat_message_attachments a
    join public.chat_messages m on m.id = a.message_id
    join public.chat_channels c on c.id = a.channel_id
   where a.channel_id = p_channel_id
     and c.chapter_id = p_chapter_id
     and c.type = 'PUBLIC'
     and c.who_can_see is null
     and not coalesce(c.is_audit_log, false)
     and not m.is_deleted
     and a.content_type like 'image/%'
     and a.external_url is null
     and (p_before is null
          or (a.created_at, a.id) < (p_before, coalesce(p_before_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)))
     and (m.sender_id is null
          or not (m.sender_id = any (coalesce(p_hidden_user_ids, '{}'))))
   order by a.created_at desc, a.id desc
   limit least(greatest(coalesce(p_limit, 60), 1), 100);
$$;

do $$
declare
  v_fn text;
begin
  foreach v_fn in array array[
    'public.visible_photo_album_photos(uuid, uuid, uuid[])',
    'public.photo_album_summaries(uuid, uuid[])',
    'public.channel_photo_attachments(uuid, uuid, timestamptz, uuid, integer, uuid[])'
  ] loop
    execute format('revoke execute on function %s from public', v_fn);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('revoke execute on function %s from anon', v_fn);
    end if;
    if exists (select 1 from pg_roles where rolname = 'authenticated') then
      execute format('revoke execute on function %s from authenticated', v_fn);
    end if;
    if exists (select 1 from pg_roles where rolname = 'service_role') then
      execute format('grant execute on function %s to service_role', v_fn);
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 5. Who edits: `albums:manage` for the officers.
-- ---------------------------------------------------------------------------
--
-- Any member creates an album and adds photos (`members:view`, which every
-- tier holds). Renaming, changing the cover, removing photos and deleting
-- take the album's creator or `albums:manage`. Existing chapters: every tier
-- that manages channels gets it, and so does any other role managing them
-- (as an override), the officers a chapter already trusts to moderate what
-- members post, as chat timeouts did (20261125014212). The President's `*`
-- covers it. New chapters get it in their top two starting tiers
-- (`OFFICER_DEFAULT_PERMISSIONS`).

update public.role_tiers
   set permissions = permissions || array['albums:manage']
 where 'channels:manage' = any (permissions)
   and not ('albums:manage' = any (permissions));

update public.roles
   set permission_overrides =
         permission_overrides || jsonb_build_object('albums:manage', true)
 where 'channels:manage' = any (permissions)
   and not ('*' = any (permissions))
   and not ('albums:manage' = any (permissions))
   and not (permission_overrides ? 'albums:manage');
