-- Keep a message's files in the order they were sent (#8717).
--
-- Every file of a message is written in one insert, and `now()` is the
-- transaction's start, so they all shared one `created_at`. That is what the
-- reads sort by, and Postgres gives no order among ties: an album's photos
-- could swap places between two reads, or once a row was filled in later.
-- `clock_timestamp()` moves on with each row, so a file's time says its place
-- in its message, in every read there is (chat, a channel's opening, photo
-- albums). The album's own rows are dated the same way
-- (`add_posted_photo_to_channel_album`).
--
-- Rows already here that share a time are set a microsecond apart in the
-- order they lie in the table (`ctid`). That is the order they were written
-- in unless one was updated since: the closest thing left to the order they
-- were picked in, and fixed from now on.
--
-- Promotion: in any order with the API, which writes no `created_at` and is
-- unchanged. The update locks only the rows it moves; the default changes
-- after it, so the table is locked for a moment, not through the update.
-- To check: `select count(*) from (select 1 from chat_message_attachments
-- group by message_id, created_at having count(*) > 1) t;` gives 0.
-- Rollback: `alter table public.chat_message_attachments alter column
-- created_at set default now();`. The rows moved by microseconds stay.

update public.chat_message_attachments a
   set created_at = a.created_at + tied.place * interval '1 microsecond'
  from (
    select id,
           row_number() over (
             partition by message_id, created_at order by ctid
           ) - 1 as place
      from public.chat_message_attachments
  ) tied
 where tied.id = a.id
   and tied.place > 0;

alter table public.chat_message_attachments
  alter column created_at set default clock_timestamp();
