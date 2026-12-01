# 20261201002337_channel_photo_albums.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Photos: a channel that keeps a photo album ([#6438](https://github.com/frapplive/Frapp/issues/6438), [`spec/behavior/photos.md`](../../../../spec/behavior/photos.md) § A channel's album).

## Promotion

- **Purpose**: adds `photo_albums.channel_id` (nullable, unique, `on delete set null`) and `photo_albums.follows_channel` (default false), the trigger `trg_chat_attachments_follow_album` that adds an image posted in a followed, open channel to its album, and the service-role function `set_channel_photo_album` that turns a channel's album on (making it once and adding the channel's standing photos) or off. Every existing album keeps `channel_id` null and `follows_channel` false.
- **Checks**:

  ```sql
  select count(*) from public.photo_albums where channel_id is not null; -- 0
  select tgname from pg_trigger
   where tgname = 'trg_chat_attachments_follow_album';                     -- one row
  select has_function_privilege('authenticated',
    'public.set_channel_photo_album(uuid, uuid, boolean, text, uuid)', 'execute'); -- false
  ```

- **Promoter notes**: additive; apply before the API that serves `PUT /v1/albums/channels/:channelId/album`. An API on the previous revision never sets `follows_channel`, so the trigger adds nothing until a channel is turned on. The trigger runs on every chat attachment insert: it returns at once for a non-image, and otherwise does one indexed lookup by `channel_id`, which finds no row unless that channel keeps an album.

## Rollback

Worth reverting only if the trigger misbehaves on chat sends. Drop the trigger first, which stops adding and leaves every album and photo in place; the columns can stay ([playbook](../../db-rollback-playbook.md#decision-matrix)).

```sql
drop trigger if exists trg_chat_attachments_follow_album on public.chat_message_attachments;
drop function if exists public.add_posted_photo_to_channel_album();
drop function if exists public.set_channel_photo_album(uuid, uuid, boolean, text, uuid);
-- Only if channel albums are pulled entirely:
-- alter table public.photo_albums drop constraint if exists photo_albums_follows_needs_channel;
-- drop index if exists public.photo_albums_channel_key;
-- alter table public.photo_albums drop column if exists follows_channel, drop column if exists channel_id;
```
