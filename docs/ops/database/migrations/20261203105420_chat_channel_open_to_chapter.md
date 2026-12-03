# 20261203105420_chat_channel_open_to_chapter.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Photos: one SQL helper for "a channel open to the whole chapter" across the album functions ([#6465](https://github.com/frapplive/Frapp/issues/6465)). No behaviour change.

## Promotion

- **Purpose**: adds `public.chat_channel_open_to_chapter(chat_channels)` (immutable, service role only): PUBLIC, no who-can-see list, not the audit log. `visible_photo_album_photos`, `photo_album_summaries`, `channel_photo_attachments` and `hide_closed_channel_photo_album` are redefined in place (same signatures, grants kept) to call it instead of spelling the rule out. No table or row changes.
- **Checks**:

  ```sql
  select has_function_privilege('authenticated',
    'public.chat_channel_open_to_chapter(public.chat_channels)', 'execute'); -- false
  select count(*) from pg_proc p
   where p.proname in ('visible_photo_album_photos', 'photo_album_summaries',
                       'channel_photo_attachments', 'hide_closed_channel_photo_album')
     and p.prosrc like '%chat_channel_open_to_chapter%';                   -- 4
  ```

- **Promoter notes**: independent of the API revision; the API calls the same functions with the same arguments. No data written.

## Rollback

Not worth reverting on its own: the redefined functions return what they returned before. If it must go, re-create the four functions from their previous migrations (section 1 of `20261201193846_private_channel_photo_albums.sql` for the two reads and section 3 for the trigger function; section 4 of `20261129223009_photo_albums.sql` for `channel_photo_attachments`), then drop the helper ([playbook](../../db-rollback-playbook.md#decision-matrix)).

```sql
-- after re-creating the four functions from the migrations named above:
drop function if exists public.chat_channel_open_to_chapter(public.chat_channels);
```
