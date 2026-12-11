# 20261211052903_event_shows_in_channel.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Adds `events.shows_in_channel_id`, the chat channel whose header shows an event, for a channel's next meeting in its header ([#7689](https://github.com/frapplive/Frapp/issues/7689)).

## Promotion

- **Purpose**: a nullable `events.shows_in_channel_id` (references `chat_channels`, set null on delete, partial index on the rows that name a channel). Null on every existing row, which means "by the same people rule": the API works out the channel live from who the event invites, so nothing is backfilled.
- **Checks**: `select count(*) from public.events where shows_in_channel_id is not null;` runs and returns 0 right after the push. Later, `select count(*) from public.events e join public.chat_channels c on c.id = e.shows_in_channel_id where c.chapter_id <> e.chapter_id;` returns 0.
- **Promoter notes**: apply before the API that reads and writes the column. The API from before it never names the column, so it keeps working against the new schema. It writes no data. Production waits for Paul.

## Rollback

Revert the API first (it selects the column on every event read through `*`, and writes it when an officer picks a channel), then run a forward migration ([playbook](../../db-rollback-playbook.md#3-undo-one-migration)). The officers' picks are lost; events fall back to the calendar only.

```sql
drop index if exists public.events_shows_in_channel_id_idx;
alter table public.events drop constraint if exists events_shows_in_channel_id_fkey;
alter table public.events drop column if exists shows_in_channel_id;
```
