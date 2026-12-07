# 20261207062626_chat_search_text_rpc.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Adds `search_chat_messages_text`, so a chat search with text is one full-text match with its query and channel list in the request body, not batched GETs that repeat the match and carry the query in the URL (#3604).

## Promotion

- **Purpose**: one new function, `public.search_chat_messages_text(uuid[], text, uuid, timestamptz, timestamptz, text[], integer)`, the text twin of `search_chat_messages_filtered`. Executable by `service_role` only. The API's message search with text calls it through `rpc()`.
- **Checks**: `select has_function_privilege('service_role', 'public.search_chat_messages_text(uuid[], text, uuid, timestamptz, timestamptz, text[], integer)', 'execute'), has_function_privilege('authenticated', 'public.search_chat_messages_text(uuid[], text, uuid, timestamptz, timestamptz, text[], integer)', 'execute');` returns `t, f`.
- **Promoter notes**: additive, no data written. Apply before the API that calls it serves: that API's chat search with text fails without the function, while the old API never calls it, so migrations first, as the deploy already runs them.

## Rollback

Rarely worth it: nothing reads the function but the API's search. If it must go, revert the API first, since this API's chat search with text calls it on every request. Then, in a forward migration:

```sql
drop function if exists public.search_chat_messages_text(uuid[], text, uuid, timestamptz, timestamptz, text[], integer);
```
