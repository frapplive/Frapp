# 20261207110257_chat_message_links_channel_index.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Adds an index for a channel's own Links read, `GET /v1/activity/links?channel_id=` (#5809).

## Promotion

- **Purpose**: `chat_message_links` gains `idx_chat_message_links_channel_posted` on `(chapter_id, channel_id, posted_at desc)` where `removed_at is null`, so one channel's newest links are read without walking the chapter's whole link history.
- **Checks**: `select indexname from pg_indexes where tablename = 'chat_message_links' and indexname = 'idx_chat_message_links_channel_posted';` returns one row.
- **Promoter notes**: Additive and order-free against the API: the route works without it, only slower. Writes no data. The table holds one row per sign-up link, so the build takes moments.

## Rollback

Rarely worth it: the index changes no behavior. If it must go, a forward migration drops it.

```sql
drop index if exists public.idx_chat_message_links_channel_posted;
```
