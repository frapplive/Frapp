# 20261201060320_private_channel_photo_albums.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Photos: a private channel's album, readable only by the channel's readers ([#6438](https://github.com/frapplive/Frapp/issues/6438), decided in [#6439](https://github.com/frapplive/Frapp/issues/6439) option A; [`spec/behavior/photos.md`](../../../../spec/behavior/photos.md) § A channel's album).

## Promotion

- **Purpose**: `visible_photo_album_photos` and `photo_album_summaries` are dropped and recreated with a trailing `p_readable_channel_ids uuid[] default '{}'`. An album linked to a channel shows only when that channel is open to the whole chapter or is in the list the API passes. A photo from a channel that isn't open shows only in that channel's own album. `add_posted_photo_to_channel_album` and `set_channel_photo_album` now take any PUBLIC, ROLE_GATED or PRIVATE channel except the audit log. A new `before delete` trigger on `chat_channels` (`trg_chat_channels_hide_closed_album`) runs when a channel that isn't open is deleted. It switches that channel's album off and sets `channel_deleted_at`, which every read hides from everyone. Nothing is deleted. It also adds one nullable column, `photo_albums.channel_deleted_at`. No row changes.
- **Checks**:

  ```sql
  select pg_get_function_identity_arguments(p.oid) from pg_proc p
   where p.proname in ('visible_photo_album_photos', 'photo_album_summaries'); -- one row each, ending in p_readable_channel_ids uuid[]
  select tgname from pg_trigger
   where tgname = 'trg_chat_channels_hide_closed_album';                      -- one row
  select has_function_privilege('authenticated',
    'public.visible_photo_album_photos(uuid, uuid, uuid[], uuid[])', 'execute'); -- false
  ```

- **Promoter notes**: apply before or with the API that passes `p_readable_channel_ids`. An API on the previous revision calls both reads by name without the new argument, which still resolves (it defaults to empty). Its two list reads then show every album the new reads show to a non-member, which is no members-only album. One exception: an album linked to an open channel that was later closed drops out of its list. Its routes by id (`findById`, `findChannelAlbum`) never filter by reader, though. On that revision, a member who has a members-only album's id gets its title, which is the channel's name, from `GET /albums/:id` and can add to it. So never run an API older than this one against this migration while members-only albums exist (see Rollback). There is a brief gap between the drop and the create inside the migration's transaction, and no caller sees it. The new `chat_channels` trigger does one indexed lookup by `channel_id` when a channel that isn't open is deleted.

## Rollback

Revert only if the reads misbehave. **The API must not go back to a revision before this migration's while members-only albums exist.** Its routes by id don't check the reader (see Promoter notes). So handle those albums first, then restore the old reads with a forward migration. The step is deleting them, not unlinking them. An unlinked album (`channel_id` null) is chapter-wide under both the old reads and the new. Deleting their rows leaves their uploaded files in the `photos` bucket, so list them first if they should go too. Then drop the four-argument reads and re-run section 4 of `20261129223009_photo_albums.sql` and sections 2–3 of `20261201175116_channel_photo_albums.sql` ([playbook](../../db-rollback-playbook.md#decision-matrix)).

```sql
drop trigger if exists trg_chat_channels_hide_closed_album on public.chat_channels;
drop function if exists public.hide_closed_channel_photo_album();
-- Members-only and hidden albums must not survive into the chapter-wide reads.
-- Their uploads' files stay in the bucket: list them first
-- (select storage_path from photo_album_photos where album_id in (...)).
delete from public.photo_albums al
 where al.channel_deleted_at is not null
    or exists (
      select 1 from public.chat_channels c
       where c.id = al.channel_id
         and not (c.type = 'PUBLIC' and c.who_can_see is null and not c.is_audit_log));
drop function if exists public.photo_album_summaries(uuid, uuid[], uuid[]);
drop function if exists public.visible_photo_album_photos(uuid, uuid, uuid[], uuid[]);
-- then re-create the previous versions from the migrations named above;
-- the column can stay:
-- alter table public.photo_albums drop column if exists channel_deleted_at;
```
