# 20261204164833_push_token_draws_chat_pushes.sql

Adds `push_tokens.draws_chat_pushes`, so the API sends a chat push as a data-only message only to an Android phone whose build draws it itself, with the sender's photo (#6035).

## Promotion

- **Purpose**: `push_tokens.draws_chat_pushes boolean not null default false`. The phone sends `draws_chat_pushes: true` with `POST /v1/push-tokens` when its build has the app's own notification receiver and Android routes notifications to it; every other register stores `false`. The chat push sender reads it to pick the message shape per token.
- **Checks**: `select column_name, data_type, is_nullable, column_default from information_schema.columns where table_name = 'push_tokens' and column_name = 'draws_chat_pushes';` shows `boolean`, `NO`, `false`. `select count(*) filter (where draws_chat_pushes) from push_tokens;` is 0 straight after the push and grows only as Android phones on a build with the receiver open the app.
- **Promoter notes**: ACCESS EXCLUSIVE on `push_tokens` for the column add only (a constant default is a catalog change, no rewrite, no data written). Deploy applies migrations before the API (`_deploy.yml`, "Run migrations (apply)"), which this needs: this release's API reads and writes the column. An older API on the migrated schema never touches it.

## Rollback

Worth reverting only together with the API that reads and writes the column; on its own it changes nothing an older API sees. Revert that API first (every chat push then goes out as today's notification message, which every build shows), then a forward migration:

```sql
alter table public.push_tokens drop column if exists draws_chat_pushes;
```
