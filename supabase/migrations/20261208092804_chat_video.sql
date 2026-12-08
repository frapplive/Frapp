-- Video in chat, step 1: storage and schema (#3478). Nothing a member sees
-- changes until the apps send one.
--
-- 1. The `chat` bucket takes the three video types and objects up to 100 MB.
--
--    `allowed_mime_types` becomes the `document` kind plus the `video` kind of
--    @repo/validation (packages/validation/src/upload-allowlists.ts), which
--    upload-allowlists-chat.spec.ts holds equal to the list below. The list is
--    written whole rather than appended to, so this file says what the bucket
--    allows without reading 20260808204500_declare_dashboard_created_buckets.sql
--    beside it.
--
--    104857600 = 100 MB = MAX_VIDEO_UPLOAD_BYTES. A bucket has one size limit,
--    so this also lifts the bucket's ceiling for photos, PDFs and preview
--    copies. Those are held to 25 MB (MAX_UPLOAD_BYTES) by the API instead: it
--    refuses a larger declared size when the upload URL is asked for, and when
--    a message claims a file it reads the stored object's size
--    (ChatAttachmentService.checkStoredFiles). That check lets a message
--    through when Storage cannot be read, so the bucket's 100 MB is the only
--    limit nothing can get past.
--
--    Only `allowed_mime_types` and `file_size_limit` change. `public` is not
--    written, so the bucket stays private, and no existing object is touched.
--
--    Guarded on storage.buckets existing, as 20261106153000_backwork_bucket_100mb.sql
--    is: the PGlite harness (scripts/check-pglite-migrations.mjs) replays
--    migrations into bare Postgres, which has no storage schema.
do $$
begin
  if to_regclass('storage.buckets') is null then
    return;
  end if;

  update storage.buckets
     set allowed_mime_types = array[
           'image/jpeg',
           'image/png',
           'image/gif',
           'image/webp',
           'application/pdf',
           'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
           'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
           'application/vnd.openxmlformats-officedocument.presentationml.presentation',
           'application/msword',
           'application/vnd.ms-excel',
           'application/vnd.ms-powerpoint',
           'text/plain',
           'text/csv',
           'video/mp4',
           'video/quicktime',
           'video/webm'
         ],
         file_size_limit = 104857600
   where id = 'chat';
end $$;

-- 2. A video's length, in whole seconds, as the sending client declared it.
--    The API never opens the file, so this is the sender's word; it is what a
--    reader's tile shows before the video loads. Null on every other file and
--    on every row before this.
--
--    A video's first-frame image needs no column: it is the same
--    `preview_storage_path` a photo's smaller copy uses, and `width`, `height`
--    and `thumbhash` carry its shape and blur as they do a photo's.
--
--    Additive and nullable: no backfill. The CHECK is added NOT VALID and
--    validated in its own statement, so the scan that proves it (every
--    existing row is null, so it passes) holds no lock that blocks writes.
--    The API stores only a whole number from 1 to 180 and drops anything
--    else; the upper bound is the product's rule and stays out of the schema.
alter table public.chat_message_attachments
  add column if not exists duration_seconds integer;

alter table public.chat_message_attachments
  drop constraint if exists chat_message_attachments_duration_positive;

alter table public.chat_message_attachments
  add constraint chat_message_attachments_duration_positive
    check (duration_seconds is null or duration_seconds > 0) not valid;

alter table public.chat_message_attachments
  validate constraint chat_message_attachments_duration_positive;
