# 20261207201429_correct_single_chapter_user_profile.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Adds `correct_single_chapter_user_profile`, so an officer's name or graduation year correction checks "this person is in no other chapter" and writes the `users` row under one row lock, and an invite redeemed mid-request can't slip between the check and the write (#4484).

## Promotion

- **Purpose**: one new function, `public.correct_single_chapter_user_profile(uuid, uuid, boolean, text, boolean, integer)`, returning `written`, `other_chapter`, `not_member` or `missing`. Executable by `service_role` only. `PATCH /v1/members/{id}/profile` calls it through `rpc()` in place of a plain `users` update.
- **Checks**: `select has_function_privilege('service_role', 'public.correct_single_chapter_user_profile(uuid, uuid, boolean, text, boolean, integer)', 'execute'), has_function_privilege('authenticated', 'public.correct_single_chapter_user_profile(uuid, uuid, boolean, text, boolean, integer)', 'execute');` returns `t, f`.
- **Promoter notes**: additive, no data written. Apply before the API that calls it serves: that API's profile correction fails without the function, while the old API never calls it, so migrations first, as the deploy already runs them.

## Rollback

Rarely worth it: nothing reads the function but the API's profile correction. If it must go, revert the API first, since this API calls it on every correction. Then, in a forward migration:

```sql
drop function if exists public.correct_single_chapter_user_profile(uuid, uuid, boolean, text, boolean, integer);
```
