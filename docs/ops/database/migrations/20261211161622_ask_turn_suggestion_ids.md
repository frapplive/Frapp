# 20261211161622_ask_turn_suggestion_ids.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Adds `ai_ask_conversation_turns.suggestion_ids`, the ids of the cards a saved Ask turn ended in or came with, so Ask History's list can show what each chat made without opening the sealed turns ([#7369](https://github.com/frapplive/Frapp/issues/7369)).

## Promotion

- **Purpose**: a `uuid[] not null default '{}'` column on `ai_ask_conversation_turns`. Ids only, never words; the turn's text stays sealed. Existing rows get `{}` and are not backfilled (that would mean opening every sealed turn), so chats saved before it show no symbol.
- **Checks**: `select count(*) from public.ai_ask_conversation_turns where suggestion_ids is null;` returns 0. After a member asks for a card in a saved chat, `select count(*) from public.ai_ask_conversation_turns where cardinality(suggestion_ids) > 0;` is above 0.
- **Promoter notes**: apply before the API that reads and writes the column: that API selects it on every turn read, so it fails against a schema without it. The API from before it never names the column. It writes no data. Production waits for Paul.

## Rollback

Revert the API first (it selects the column), then run a forward migration ([playbook](../../db-rollback-playbook.md#3-undo-one-migration)). Only the list's symbols are lost; every chat and turn stays.

```sql
alter table public.ai_ask_conversation_turns drop column if exists suggestion_ids;
```
