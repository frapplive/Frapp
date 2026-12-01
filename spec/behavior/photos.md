# Photos

Chapter photo albums ([#6263](https://github.com/pdcarlson/Frapp/issues/6263)). Asked for by Winston (`gampheadband`) on 2026-11-29: "make a photo album feature … people can create them inside of the app … either pull photos from a channel or add photos themselves … titled … look like an album with a cover image … scroll through these albums in a grid view." The picks below are his, from the same day.

Comparables: GroupMe's albums (a group's shared albums, each a title and a cover, added to from the chat's photos or the camera roll), Google Photos' shared albums (a grid of covers, "Add photos", the owner picks the cover), and the media tabs of WhatsApp and Slack channels (a channel's photos, newest first).

## What a member sees and does

- **Albums are chapter-wide.** Every member of the chapter sees every album. There is no private album.
- **Anyone makes an album and adds photos.** Any member, Alumni included, can make an album and add photos to any album. Both need only `members:view`, which every tier holds.
- **The album's creator, or an officer, changes it.** Renaming, changing the cover, removing a photo and deleting the album take the album's creator or a holder of `albums:manage` ([`rbac.md`](rbac.md)), which the officer tiers hold. Someone who added a photo to another member's album can't take it out again; the creator or an officer can.
- **Photos come from three places** (Take photo on the phone only).
  - **Upload:** a member's own photos, several at once (JPEG, PNG, GIF or WebP, up to the shared 25 MB cap).
  - **Take photo** (the phone only, #6464, Winston, 2026-12-01): one shot from the system camera, whose own Retake and Use Photo is the preview, picked beside the library's and sent with them. It is re-encoded as JPEG like every JPEG upload (#6470), so its EXIF, location included, stays on the phone. A camera turned off in Settings offers Open Settings.
  - **From a channel:** photos already posted in a channel the whole chapter can read, newest first. Only a public channel with no who-can-see list, which every member can read, is offered; a private channel, one limited to some roles or groups, a DM and the audit log are never listed and never accepted. So a private channel's photos never reach a member it doesn't show to.
- **A photo pulled from chat stays chat's.** The album refers to the message's attachment and copies nothing. While it is in an album:
  - deleting the message in chat (its sender or a moderator) takes the photo out of every album, and so does the attachment's or the message's row being removed for any other reason (a deleted channel, a retention purge);
  - a channel that stops being open to the whole chapter (made private, or given a who-can-see list) stops showing its photos in albums. They come back if the channel opens again.
- **Deleting an album deletes the photos uploaded into it**, and never chat's. Removing an uploaded photo deletes its file; removing a pulled photo leaves it in chat.
- **A blocked member's photos don't show.** As chat hides a blocked member's messages from the member who blocked them, an album hides that member's uploads and the chat photos they posted, and "From a channel" leaves them out ([`chat/README.md` § What a block does and does not hide](chat/README.md#what-a-block-does-and-does-not-hide)). Others still see them.
- **The cover** is the first photo added until the creator or an officer picks another. A picked cover that stops showing (its message was deleted, or its channel closed) falls back to the first photo.
- **Order:** albums newest first; an album's photos in the order they were added, uploads of one add before its channel picks.

### Limits

`@repo/validation` (`photo-albums.ts`) owns them; the API enforces them.

| Limit | Value |
| --- | --- |
| Title | 1 to 80 characters |
| Photos in one album | 500 |
| Photos in one add | 50 |
| A channel's photos per page in "From a channel" | 60 |

## Screens

A new **Photos** page: in the web sidebar and as a row on the phone's You tab, which took the More menu's place in #3839 (the sidebar rethink, #5943, may move it). Web and phone have the same structure and words, but for the phone's Take photo row in Add photos.

- **Photos:** a scrollable grid of album covers, each with its title and photo count ("12 photos"), and **New album** in the header.
- **New album:** a title, then **Add photos** with its sources: **Upload** (several at once), **Take photo** on the phone (one from the camera) and **From a channel** (pick a channel, then tap photos to select them).
- **Album:** the cover, the title, and a grid of the photos. A photo opens full screen and swipes to the next. **Add photos** is there for every member; the creator and officers get the rest in the album's `⋯` (Rename, Change cover, Delete album) and on a photo (Make cover, Remove from album).
- **States:** loading draws the grid's shape; an empty chapter reads "No albums yet" and an empty album "No photos yet", one line where the grid would be, with New album and Add photos staying where they always are (the header on web, the floating + on the phone, which the line points to); an error says what failed in plain words; offline uses the app's one connection indicator.

The screens ship in the second step of #6263; the first step is the API and schema below.

## API

All under `/v1/albums`, chapter-scoped by `ChapterGuard`, each needing `members:view` (`PhotoAlbumController`). The service (`PhotoAlbumService`) decides the creator-or-`albums:manage` rule, because the creator is a row, not a permission.

| Route | What |
| --- | --- |
| `GET /albums` | The chapter's albums, newest first, each with its photo count and signed cover |
| `POST /albums` | Make an album (`title`) |
| `GET /albums/:id` | One album with its photos, each signed, and `can_edit` |
| `PATCH /albums/:id` | Rename (`title`) or set the cover (`cover_photo_id`, `null` for the first photo); creator or `albums:manage` |
| `DELETE /albums/:id` | Delete it and its uploads; creator or `albums:manage` |
| `POST /albums/upload-urls` | Signed upload URLs, each with one for a smaller copy when asked |
| `POST /albums/:id/photos` | Add `uploads` (the paths the tickets gave) and `chat_attachment_ids`; any member |
| `DELETE /albums/:id/photos/:photoId` | Remove a photo; creator or `albums:manage` |
| `GET /albums/channels` | The channels photos can be pulled from |
| `GET /albums/channels/:channelId/photos?before=` | A page of one such channel's photos, newest first, after the cursor the previous page returned (time and id, since one message's photos share a time); 403 for a channel not open to the whole chapter |

- **Signed URLs, not public files.** Uploads live in the private `photos` bucket under `chapters/{chapter}/photos/{upload}/`, with the smaller copy at `preview/preview.jpg` beside each, as chat's photos keep theirs. Every read returns short-lived (one hour) signed URLs that force a download when opened directly, as chat's do; an image element draws them. The bucket accepts only the four image types and the 25 MB cap, which is what holds on the upload itself.
- **An upload is checked before it is kept:** its path must have the exact shape this chapter's upload URLs mint (`photos/{upload}/{file}`, so another photo's preview copy can't be claimed as an original and later deleted with it), and the file must exist. A preview path is kept only when it is the one minted for that photo, and a thumbhash only when it decodes (#3879).
- **A pull is checked before it is kept:** the attachment must be a photo in this chapter whose message stands, in a channel open to the whole chapter (`isOpenToWholeChapter` in `apps/api/src/domain/utils/channel-access.ts`).
- **What a member sees is decided in the database**, on every read: `visible_photo_album_photos`, `photo_album_summaries` and `channel_photo_attachments` (migration `20261129223009_photo_albums.sql`) apply the open-channel, deleted-message and blocked-author rules, so a channel closed after its photos were pulled stops showing them without any write.
- **Row-level security** is on for both tables with no policies, like the rest of the schema ([`docs/guides/database.md` § 5](../../docs/guides/database.md#5-rls-and-security)): a member's own token reads nothing, and the API reads on the service role after its membership check.
- Feature events: `album-created` and `album-photos-added` ([`observability.md`](observability.md)).
