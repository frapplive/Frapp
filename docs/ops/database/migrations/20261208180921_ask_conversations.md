# 20261208180921_ask_conversations.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Adds Ask History's storage: a member's kept chats with Frapp and their turns, sealed, for 90 days after a chat was last opened (#7363, #7364; Paul's picks on #4704).

## Promotion

- **Purpose**: two new tables, `public.ai_ask_conversations` (one row per chat: owner, chapter, membership, a sealed name, `last_opened_at`) and `public.ai_ask_conversation_turns` (one sealed question and answer each, with `chat_author_ids`). RLS on, no policies: API only. Every foreign key cascades, so a chat goes with its chapter, the owner's membership and the owner's user row. No rows written.
- **Checks**: `select count(*) from pg_policies where tablename in ('ai_ask_conversations','ai_ask_conversation_turns');` is `0`; `select relname, relrowsecurity from pg_class where relname in ('ai_ask_conversations','ai_ask_conversation_turns');` is `t` for both; `insert into ai_ask_conversation_turns (conversation_id, chapter_id, user_id, position, sealed) values (gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), 0, 'plain text');` is refused (by a foreign key or by `ai_ask_conversation_turns_sealed_is_envelope`, either way nothing is written). Until #7369 no client saved chats, so a list came back `{"conversations":[]}` for every member; since #7369 the new tree's Ask page on web and the phone saves, so a member who has asked there lists their chats, and an empty list is expected only for a member who hasn't (corrected 2026-12-11). To see a save on staging, where `AI_STORED_TEXT_KEY` is set, send `POST /v1/ai/ask` with `"save_history": true` as a member and look for a `conversation` event before `done`.
- **Promoter notes**: apply before the API that writes to it (the pipelines run migrations first). The previous API never reads either table, so it can land early. An API on this change against a database without it saves nothing (saving never fails a turn) but its History routes answer 500. Saving also needs `AI_STORED_TEXT_KEY` on the environment; without it nothing is saved.

## Rollback

Dropping the tables deletes every member's kept chats, which they cannot get back. Roll the API back first, since this change's API reads and writes both; then drop them in a forward migration ([playbook](../../db-rollback-playbook.md#3-undo-one-migration)).

```sql
drop table if exists public.ai_ask_conversation_turns;
drop table if exists public.ai_ask_conversations;
```
