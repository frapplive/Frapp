# 20261130215144_chat_link_previews.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Adds chat link preview cards (#4806, step 1 of #6410): `chat_messages.link_preview`, the API's bookkeeping table `chat_link_previews`, the triggers that queue a message's first link for a read, and two service-role functions that store or remove a card.

## Promotion

- **Purpose**: a member's text message with an `http(s)` link (not a Frapp link) gets a `chat_link_previews` row in `pending` from `chat_messages_queue_link_preview` (after insert). The API's preview sweep reads the page, copies its image into the private `chat` bucket under `chapters/<chapter>/link-previews/`, and stores the card on `chat_messages.link_preview` through `chat_link_preview_finish`, so the row's Realtime UPDATE echo carries it. An edit that changes the link clears the card in the same write (`chat_messages_clear_link_preview`, before update) and queues the new link (`chat_messages_requeue_link_preview`); an edit that removes the link, or a delete, marks the row `gone` so the API deletes its image and then the row. `chat_link_preview_remove` is the sender's "Remove preview". The table has RLS on and no policies. Two partial indexes serve the sweep (`pending`, `gone`).
- **Checks**:
  - `select count(*) from chat_messages where link_preview is not null;` returns 0 right after the push.
  - `select tgname from pg_trigger where tgname in ('chat_messages_clear_link_preview', 'chat_messages_queue_link_preview', 'chat_messages_requeue_link_preview');` returns three rows.
  - `select chat_message_link_preview_url('see https://example.com/a.');` returns `https://example.com/a`, and `select chat_message_link_preview_url('https://app.frapp.live/x');` returns null.
  - `select relrowsecurity from pg_class where relname = 'chat_link_previews';` returns `t`.
  - After a message with a link is sent on staging, `select state, attempts from chat_link_previews order by created_at desc limit 1;` shows `done` within a few seconds.
- **Promoter notes**: no backfill: messages already sent keep their plain links. Apply it before the API that reads the column and runs the sweep. The API serving now ignores the new column, and until the new API runs, rows only queue up as `pending`; the sweep reads only the last day of them, so a long gap leaves older links plain. The triggers swallow their own errors with a warning, so a fault there never fails a send. Nothing is done by hand.

## Rollback

Worth it only if a trigger faults sends or the sweep misbehaves. Revert the API first, so nothing reads the column, runs the sweep or calls the functions. Then run a forward migration. Dropping the column drops every card; the links show plain. The copied images under `chapters/*/link-previews/` in the `chat` bucket are left behind: delete that prefix by hand if wanted.

```sql
drop trigger if exists chat_messages_clear_link_preview on public.chat_messages;
drop trigger if exists chat_messages_queue_link_preview on public.chat_messages;
drop trigger if exists chat_messages_requeue_link_preview on public.chat_messages;
drop function if exists public.chat_messages_clear_link_preview();
drop function if exists public.chat_messages_queue_link_preview();
drop function if exists public.chat_link_preview_finish(uuid, text, smallint, jsonb, text);
drop function if exists public.chat_link_preview_remove(uuid, uuid);
drop function if exists public.chat_message_link_preview_url(text);
drop table if exists public.chat_link_previews;
alter table public.chat_messages drop column if exists link_preview;
```
