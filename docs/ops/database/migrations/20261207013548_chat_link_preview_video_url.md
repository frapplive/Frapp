# 20261207013548_chat_link_preview_video_url.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Adds `chat_link_previews.video_url`, the video a short link's preview read reached, so a short link whose last try never finished still ends as its video card (#7098).

## Promotion

- **Purpose**: `chat_link_previews` gains a nullable `video_url text` column, written by the API's link preview sweep right after a read whose redirects reached an allowlisted video. `chat_messages_queue_link_preview()` is replaced with the same body plus `video_url = null` on a requeue, so an edit to another link never keeps the old link's video.
- **Checks**: `select column_name from information_schema.columns where table_name = 'chat_link_previews' and column_name = 'video_url';` returns one row, and `select position('video_url = null' in prosrc) > 0 from pg_proc where proname = 'chat_messages_queue_link_preview';` returns `t`.
- **Promoter notes**: additive, no data written. Migrations apply before the new API serves; the old API never selects or writes the column, so either order is safe.

## Rollback

Rarely worth it: the column is null for every row the old API touches. If it must go, revert the API first: this API selects `video_url` on every sweep read, so dropping the column under it stops every link preview. Then, in a forward migration, restore the earlier function body (`20261130215144_chat_link_previews.sql` § 4, without the `video_url = null` line) in a forward migration first, then:

```sql
alter table public.chat_link_previews drop column if exists video_url;
```
