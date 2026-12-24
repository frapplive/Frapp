-- Keep a message's files in the order they were sent (#8717).
--
-- Every file of a message is written in one insert, and `now()` is the
-- transaction's start, so they all shared one `created_at`. That is what the
-- reads sort by, and Postgres gives no order among ties: an album's photos
-- could swap places between two reads, or once a row was filled in later.
-- `clock_timestamp()` moves on with each row, so a file's time says its place
-- in its message, in every read there is (chat, a channel's opening, photo
-- albums). `photo_album_photos` has dated its own rows this way from the start.
--
-- Rows already here that share a time are set a microsecond apart in the
-- order they lie in the table (`ctid`). That is the order they were written
-- in unless one was updated since: the closest thing left to the order they
-- were picked in, and fixed from now on. An album that was filled from its
-- channel copied those times (`set_channel_photo_album`), so its photos move
-- with their files.
--
-- Promotion: in any order with the API, which writes no `created_at` and is
-- unchanged. The update locks only the rows it moves; the default changes
-- after it, so the table is locked for a moment, not through the update.
-- To check: `select count(*) from (select 1 from chat_message_attachments
-- group by message_id, created_at having count(*) > 1) t;` gives 0. A message
-- sent as this ran can be left over: run the update again.
-- Rollback: `alter table public.chat_message_attachments alter column
-- created_at set default now();`. The rows moved by microseconds stay.

with tied as (
  select id, created_at,
         row_number() over (
           partition by message_id, created_at order by ctid
         ) - 1 as place
    from public.chat_message_attachments
), moved as (
  update public.chat_message_attachments a
     set created_at = tied.created_at + tied.place * interval '1 microsecond'
    from tied
   where tied.id = a.id
     and tied.place > 0
  returning a.id, a.created_at as moved_to, tied.created_at as moved_from
)
update public.photo_album_photos p
   set created_at = moved.moved_to
  from moved
 where p.chat_attachment_id = moved.id
   and p.created_at = moved.moved_from;

alter table public.chat_message_attachments
  alter column created_at set default clock_timestamp();
