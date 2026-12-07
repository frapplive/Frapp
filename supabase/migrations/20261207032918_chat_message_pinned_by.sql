-- Who pinned a message (#6449).
--
-- spec/behavior/chat/README.md § Pinned messages owns the rule. A pin has
-- stored only when (`pinned_at`), so the new look's pinned list could not
-- name the pinner. Additive only:
--
-- `chat_messages.pinned_by` (uuid, nullable, FK to `users (id)`, on delete
-- set null): the member who pinned it. The API sets it with `is_pinned` and
-- `pinned_at`, and clears it on unpin. A pin made before this keeps null, and
-- the screens draw those as they do today. Account deletion tombstones the
-- `users` row in place (`anonymize_user`), so the `set null` covers only a
-- hard delete, which no product path does.
--
-- `chat_messages` has a SELECT policy for members and no write policy (every
-- write is the API, service role), so no client can set a pinner directly.
--
-- One transaction, as every migration file is applied, so the ACCESS
-- EXCLUSIVE lock the ALTER takes on `chat_messages` is held until commit:
-- chat reads and writes wait for the whole file. The column is nullable with
-- no default, so adding it rewrites nothing; the foreign key's validation is
-- one scan that only reads, since every existing row is null. Promote it
-- outside the chapters' busy evening hours, as `20261111170000` was.
alter table public.chat_messages
  drop constraint if exists chat_messages_pinned_by_fk;

alter table public.chat_messages
  add column if not exists pinned_by uuid,
  add constraint chat_messages_pinned_by_fk
    foreign key (pinned_by) references public.users (id)
    on delete set null;
