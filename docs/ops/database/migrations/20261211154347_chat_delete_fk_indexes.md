# 20261211154347_chat_delete_fk_indexes.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Indexes the four foreign keys into `chat_messages` that had none and can grow, so deleting a channel with a long history stops hitting the statement timeout (asked by Paul, 2026-12-11, #7719).

## Promotion

- **Purpose**: adds `idx_chat_messages_reply_to` on `chat_messages (reply_to_id)`, `idx_prediction_markets_message` on `prediction_markets (message_id)` and `idx_chat_channels_background_message` on `chat_channels (background_message_id)`, each partial on the column being not null, and `idx_chat_message_important_seen_message` on `chat_message_important_seen (message_id)`. A channel delete cascades to its messages, and each deleted message's foreign-key checks on those columns were sequential scans of their whole tables. On a seeded local database, deleting a 4,000-message channel among 54,000 messages took 14.8 s before and 0.42 s after, against the 8 s statement timeout PostgREST's `authenticator` login carries. `chapters.chat_background_message_id` stays unindexed: one row per chapter. Index only: no data or behaviour changes.
- **Checks**: after `db push`, this returns four rows:

  ```sql
  select indexname from pg_indexes
   where indexname in ('idx_chat_messages_reply_to',
                       'idx_chat_message_important_seen_message',
                       'idx_prediction_markets_message',
                       'idx_chat_channels_background_message');
  ```

  Then an officer's delete of a long-history channel returns 204 instead of 500 (Sentry FRAPP-API-1Y stops recurring).
- **Promoter notes**: schema only, no data written, any order against the API. Each build holds a short write lock on its table while it reads it once; `chat_messages` was about 45k rows on production on 2026-11-19 (per `20261119222241`'s page), which builds in well under a second.

## Rollback

Nothing depends on these indexes for correctness: channel deletes only get slow again without them. Revert only if they cause a problem, with a forward migration:

```sql
drop index if exists public.idx_chat_messages_reply_to;
drop index if exists public.idx_chat_message_important_seen_message;
drop index if exists public.idx_prediction_markets_message;
drop index if exists public.idx_chat_channels_background_message;
```
