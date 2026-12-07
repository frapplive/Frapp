# 20261207111310_activity_links_dot_segments.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Redefines `activity_action_links` so a `docs.google.com` link whose path holds a backslash or a dot segment is never gathered onto Activity (#4928).

## Promotion

- **Purpose**: the function matched a Google path as written, while the TypeScript matcher (`signUpLinkKind` in `@repo/validation`) sees `URL.pathname`, which the URL parser has rewritten (dot segments resolved, `\` read as `/`). `https://docs.google.com/forms/../presentation/d/x` was gathered, labelled by its bare host, and its title read refused. A `docs.google.com` path is now gathered only when it holds no `\` and no `.` or `..` segment (`%2e` spellings included), so both copies read the same path. Other hosts are matched by host alone and are unchanged. Everything else is the `20261111030000_activity_links.sql` function unchanged.
- **Checks**:
  - `select count(*) from activity_action_links('https://docs.google.com/forms/../presentation/d/x');` returns 0.
  - `select count(*) from activity_action_links('https://docs.google.com/forms/d/e/a.b/viewform');` returns 1.
  - `select count(*) from activity_action_links('https://calendly.com/olive/../rush');` returns 1.
- **Promoter notes**: function only, no table change and no backfill: a `chat_message_links` row already indexed from such a link stays until its message is edited or deleted. Independent of the API's deploy order. Nothing is done by hand.

## Rollback

Not worth reverting on its own: it only narrows what is gathered. If it must go, a forward migration re-runs the `create or replace function public.activity_action_links` block from `20261111030000_activity_links.sql` as written.

```sql
-- the `create or replace function public.activity_action_links(body text) ...`
-- statement from 20261111030000_activity_links.sql, unchanged
```
