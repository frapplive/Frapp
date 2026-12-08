# 20261208180921_ask_conversations.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Adds Ask History's storage: a member's kept chats with Frapp and their turns, sealed, for 90 days after a chat was last opened (#7363, #7364; Paul's picks on #4704).

## Promotion

- **Purpose**: two new tables, `public.ai_ask_conversations` (one row per chat: owner, chapter, membership, a sealed name, `last_opened_at`) and `public.ai_ask_conversation_turns` (one sealed question and answer each, with `chat_author_ids`). RLS on, no policies: API only. Every foreign key cascades, so a chat goes with its chapter, the owner's membership and the owner's user row. No rows written.
- **Checks**: `select count(*) from pg_policies where tablename in ('ai_ask_conversations','ai_ask_conversation_turns');` is `0`; `select relrowsecurity from pg_class where relname in ('ai_ask_conversations','ai_ask_conversation_turns');` is `t` twice; inserting `sealed = 'plain text'` into either table is refused by its `_is_envelope` check. After the API deploys, an Ask answer on web opens a `conversation` event and `GET /v1/ai/ask/conversations` lists it.
- **Promoter notes**: apply before the API that writes to it (the pipelines run migrations first). The previous API never reads either table, so it can land early. An API on this change against a database without it saves nothing (saving never fails a turn) but its History routes answer 500. Saving also needs `AI_STORED_TEXT_KEY` on the environment; without it nothing is saved.

## Rollback

Dropping the tables deletes every member's kept chats, which they cannot get back. Roll the API back first, since this change's API reads and writes both; then drop them in a forward migration ([playbook](../../db-rollback-playbook.md#3-undo-one-migration)).

```sql
drop table if exists public.ai_ask_conversation_turns;
drop table if exists public.ai_ask_conversations;
```
