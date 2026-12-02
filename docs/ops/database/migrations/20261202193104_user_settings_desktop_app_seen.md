# 20261202193104_user_settings_desktop_app_seen.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Records which desktop app version each member last ran, on what kind of computer and when, so installs can be counted (#6614; Paul, 2026-12-02).

## Promotion

- **Purpose**: `user_settings.desktop_app_version` (text), `desktop_app_platform` (text: `windows`, `mac` or `linux`, by a check constraint) and `desktop_app_seen_at` (timestamptz), all nullable. The web app inside the desktop app sends the first two through `PATCH /v1/settings` each time it loads; the API stamps the third. Count installs with `select desktop_app_platform, desktop_app_version, count(*) from user_settings where desktop_app_seen_at is not null group by 1, 2 order by 1, 2;`.
- **Checks**: `select column_name, is_nullable from information_schema.columns where table_name = 'user_settings' and column_name in ('desktop_app_version', 'desktop_app_platform', 'desktop_app_seen_at');` returns three nullable rows.
- **Promoter notes**: Additive, so either order against the API works: an API without this change never reads or writes the columns. Writes no data.

## Rollback

Rarely worth it: only the settings write touches the columns. If they must go, revert the API first, then drop them with a forward migration; the counts are lost ([playbook](../../db-rollback-playbook.md#decision-matrix)).

```sql
alter table public.user_settings
  drop constraint if exists user_settings_desktop_app_platform_check,
  drop column if exists desktop_app_version,
  drop column if exists desktop_app_platform,
  drop column if exists desktop_app_seen_at;
```
