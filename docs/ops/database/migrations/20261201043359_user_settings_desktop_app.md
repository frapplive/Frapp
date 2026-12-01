# 20261201043359_user_settings_desktop_app.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Which desktop apps a member uses, so the web "Get the desktop app" bar offers Open instead of Download (Paul, 2026-11-30).

## Promotion

- **Purpose**: `user_settings.desktop_app_windows` and `user_settings.desktop_app_mac` (boolean, not null, default `false`) record that the member has run that desktop app signed in. The app sets its own flag through `PATCH /v1/settings`; the web dashboard's bar reads both through `GET /v1/settings`. Rule: `spec/ui/web-dashboard/README.md` § Get the desktop app (computers).
- **Checks**: `select column_name, column_default, is_nullable from information_schema.columns where table_name = 'user_settings' and column_name like 'desktop_app_%';` returns two rows defaulting to `false`, not nullable.
- **Promoter notes**: Additive, so either order against the API works: an API without this change never reads the columns, and the default leaves every existing row `false`. Writes no data beyond the default.

## Rollback

Rarely worth it: nothing but the settings read and write touches the columns. If they must go, revert the API first, then drop them with a forward migration; the bar goes back to offering Download to everyone ([playbook](../../db-rollback-playbook.md#decision-matrix)).

```sql
alter table public.user_settings
  drop column if exists desktop_app_windows,
  drop column if exists desktop_app_mac;
```
