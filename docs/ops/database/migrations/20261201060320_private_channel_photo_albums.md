# 20261201060320_private_channel_photo_albums.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Photos: a private channel's album, readable only by the channel's readers ([#6438](https://github.com/frapplive/Frapp/issues/6438), decided in [#6439](https://github.com/frapplive/Frapp/issues/6439) option A; [`spec/behavior/photos.md`](../../../../spec/behavior/photos.md) § A channel's album).

## Promotion

- **Purpose**: `visible_photo_album_photos` and `photo_album_summaries` are dropped and recreated with a trailing `p_readable_channel_ids uuid[] default '{}'`. An album linked to a channel shows only when that channel is open to the whole chapter or is in the list the API passes. A photo from a channel that isn't open shows only in that channel's own album. `add_posted_photo_to_channel_album` and `set_channel_photo_album` now take any PUBLIC, ROLE_GATED or PRIVATE channel except the audit log. A new `before delete` trigger on `chat_channels` (`trg_chat_channels_delete_closed_album`) deletes the album of a channel that isn't open. No column or row changes.
- **Checks**:

  ```sql
  select pg_get_function_identity_arguments(p.oid) from pg_proc p
   where p.proname in ('visible_photo_album_photos', 'photo_album_summaries'); -- one row each, ending in p_readable_channel_ids uuid[]
  select tgname from pg_trigger
   where tgname = 'trg_chat_channels_delete_closed_album';                    -- one row
  select has_function_privilege('authenticated',
    'public.visible_photo_album_photos(uuid, uuid, uuid[], uuid[])', 'execute'); -- false
  ```

- **Promoter notes**: apply before or with the API that passes `p_readable_channel_ids`. An API on the previous revision calls both reads by name without the new argument, which still resolves (it defaults to empty). It then sees every album it saw before and never a members-only one. There is a brief gap between the drop and the create inside the migration's transaction, and no caller sees it. The new `chat_channels` trigger does one indexed lookup by `channel_id` when a channel that isn't open is deleted.

## Rollback

Revert only if the reads misbehave. A forward migration restores 20261201042353's versions: drop the four-argument reads and re-run section 4 of `20261129223009_photo_albums.sql` and sections 2–3 of `20261201042353_channel_photo_albums.sql`. Before doing that, turn off (`follows_channel = false`) and unlink any album whose channel isn't open. Otherwise the old reads would show that album's uploads to the whole chapter ([playbook](../../db-rollback-playbook.md#decision-matrix)).

```sql
drop trigger if exists trg_chat_channels_delete_closed_album on public.chat_channels;
drop function if exists public.delete_closed_channel_photo_album();
-- Members-only albums must not survive into the chapter-wide reads:
delete from public.photo_albums al
 using public.chat_channels c
 where c.id = al.channel_id
   and not (c.type = 'PUBLIC' and c.who_can_see is null and not c.is_audit_log);
drop function if exists public.photo_album_summaries(uuid, uuid[], uuid[]);
drop function if exists public.visible_photo_album_photos(uuid, uuid, uuid[], uuid[]);
-- then re-create the previous versions from the migrations named above
```
