# Photos

Chapter photo albums ([#6263](https://github.com/pdcarlson/Frapp/issues/6263)). Asked for by Winston (`gampheadband`) on 2026-11-29: "make a photo album feature … people can create them inside of the app … either pull photos from a channel or add photos themselves … titled … look like an album with a cover image … scroll through these albums in a grid view." The picks below are his, from the same day.

Comparables: GroupMe's albums (a group's shared albums, each a title and a cover, added to from the chat's photos or the camera roll), Google Photos' shared albums (a grid of covers, "Add photos", the owner picks the cover), and the media tabs of WhatsApp and Slack channels (a channel's photos, newest first).

## What a member sees and does

- **Albums are chapter-wide.** Every member of the chapter sees every album. There is no private album.
  - Changed in the private-channel slice of [#6438](https://github.com/frapplive/Frapp/issues/6438) by `shawnatomklein-eng`, 2026-12-01, on Paul's go as relayed in [#6439](https://github.com/frapplive/Frapp/issues/6439) (option A; pending Paul's confirmation at review): the one exception is an album a channel keeps, which only the channel's readers see ([§ A channel's album](#a-channels-album)).
- **Anyone makes an album and adds photos.** Any member, Alumni included, can make an album and add photos to any album. Both need only `members:view`, which every tier holds.
- **The album's creator, or an officer, changes it.** Renaming, changing the cover, removing a photo and deleting the album take the album's creator or a holder of `albums:manage` ([`rbac.md`](rbac.md)), which the officer tiers hold. Someone who added a photo to another member's album can't take it out again; the creator or an officer can.
- **Photos come from three places** (Take photo on the phone only).
  - **Upload:** a member's own photos, several at once (JPEG, PNG, GIF or WebP, up to the shared 25 MB cap).
  - **Take photo** (the phone only, #6464, Winston, 2026-12-01): one shot from the system camera, whose own Retake and Use Photo is the preview, picked beside the library's and sent with them. It is re-encoded as JPEG like every JPEG upload (#6470), so its EXIF, location included, stays on the phone. A camera turned off in Settings offers Open Settings.
  - **From a channel:** photos already posted in a channel the whole chapter can read, newest first. Only a public channel with no who-can-see list, which every member can read, is offered; a private channel, one limited to some roles or groups, a DM and the audit log are never listed and never accepted. So a private channel's photos never reach a member it doesn't show to.
- **A photo pulled from chat stays chat's.** The album refers to the message's attachment and copies nothing. While it is in an album:
  - deleting the message in chat (its sender or a moderator) takes the photo out of every album, and so does the attachment's or the message's row being removed for any other reason (a deleted channel, a retention purge);
  - a channel that stops being open to the whole chapter (made private, or given a who-can-see list) stops showing its photos in albums. They come back if the channel opens again. The one exception is the album that channel keeps, which goes on showing them to the channel's readers ([§ A channel's album](#a-channels-album)).
- **Deleting an album deletes the photos uploaded into it**, and never chat's. Removing an uploaded photo deletes its file; removing a pulled photo leaves it in chat.
- **A blocked member's photos don't show.** As chat hides a blocked member's messages from the member who blocked them, an album hides that member's uploads and the chat photos they posted, and "From a channel" leaves them out ([`chat/README.md` § What a block does and does not hide](chat/README.md#what-a-block-does-and-does-not-hide)). Others still see them.
- **The cover** is the first photo added until the creator or an officer picks another. A picked cover that stops showing (its message was deleted, or its channel closed and this isn't that channel's own album) falls back to the first photo.
- **Saving to the phone.** Any member can save a photo they can see. On the phone, Save in the full-screen photo's top bar saves it to the camera roll, as do Save to Photos in a photo's long press and Save all photos in the album's `⋯`, which every member has (the words say Photos on iOS and "your gallery" on Android); chat's photos and a task's photos save the same way. The first save asks for add-only access to the library (iOS's "Add Photos Only"; Android 13 and up needs none), and a member who turned it off is offered Settings. A quiet line under the photo says "Saved to Photos" ("Saved to your gallery" on Android), or how many of an album saved. The saved file's type is the photo's image type, never a name a member typed. On web and the desktop app, an album photo and a task photo opened full size have Download beside the close, as chat's image viewer does. Added for a member's request in the chapter's Suggestions channel (2026-12-03), behind app version 0.17.0, which adds the native media library.
- **Order:** albums newest first; an album's photos in the order they were added, uploads of one add before its channel picks.

### A channel's album

Asked for by Shawn (`shawnatomklein-eng`) on 2026-11-30 ([#6438](https://github.com/frapplive/Frapp/issues/6438)): "in the channel settings, there is an option … create a photo album from this channel. So any pictures that are put in channel … get automatically added to a photo album." Comparables: Google Photos' live albums (an album that fills itself from a rule), GroupMe's channel gallery, and the media tab of a WhatsApp or Slack channel.

- **Keep a photo album** is a switch in a channel's settings, in its own **Photos** group between Defaults and Moderation, the same on web and the phone. Whoever may manage the channel (`channels:manage`) turns it on or off; like every settings row, it saves the moment it flips.
- **On** links one album to the channel, titled with the channel's name and credited to the officer who turned it on, and adds the channel's photos once (the newest, up to the album's 500). From then on every photo posted in the channel joins the album as it is posted, credited to its sender. The row's line names the album: "Photos posted here go to “flicks”."
- **Off** stops adding. The album and every photo in it stay. Turning it on again picks the same album back up (renamed or not) and adds what was posted in between.
- **Its readers are exactly the channel's readers** ([#6439](https://github.com/frapplive/Frapp/issues/6439) option A, Paul's go relayed by Shawn on 2026-12-01). The switch is offered on any channel a member reads by its lists or its members: an open one, one limited to some roles or groups, or a private one. Never a DM, a group DM or the audit log. For an open channel that is the whole chapter. For any other channel, the album shows only to those who read the channel, decided by chat's own rule on every request. Someone taken out of the channel, or out of a role that let them in, loses the album on their next request. Links to a photo they had already opened still work until they expire within the hour, as chat's photo links do. To everyone else it doesn't exist: it isn't on Photos, and opening its link says it wasn't found. Nobody can widen it, and there is no "add people" control. A channel that opens later opens its album with it, and one that closes narrows it. While on, the row's line adds "Only people in this channel see it." for a channel the whole chapter can't read.
- **A private channel's photos stay in its own album.** Only the switch puts them there, and "From a channel" still lists open channels only. So a photo from a channel that isn't open never shows in any other album, even to someone who reads the channel.
- **The switch is the channel's.** Only an officer who may manage the channel *and* reads it sees or flips the row. To anyone who can't read the channel, the switch reads as not found.
- **It is an ordinary album otherwise:** it is listed on Photos with the rest for those who see it, any of them adds to it, and its creator or an officer who sees it renames it, changes its cover, removes photos or deletes it. A photo removed by hand stays out while the switch stays on; turning it off and on again adds the channel's photos again. Deleting a message in chat takes its photos out, as above. Deleting the album turns the switch off; turning it on again makes a new one. Deleting an open channel unlinks its album, which stays on Photos, and the channel's photos leave with their messages. Deleting a channel the whole chapter couldn't read hides its album from everyone, officers included. Nothing in it is deleted and nothing turns chapter-wide. What becomes of such an album (deleted with its files, or handed back to someone) is Paul's call ([#6508](https://github.com/frapplive/Frapp/issues/6508)), and until then it stays hidden.
- **A full album stops taking photos.** At 500 the album takes no more photos from the channel. The message still sends.
- After a burst of your own photos, chat offers an album: [§ The offer after a burst](#the-offer-after-a-burst).

#### The offer after a burst

Asked for by Shawn (`shawnatomklein-eng`) on 2026-11-30 ([#6462](https://github.com/frapplive/Frapp/issues/6462)): "maybe if a bunch of photos are sent at once, it could suggest making a photo album out of the channel or out of what you've sent". Comparables: Google Photos' "create album" suggestion after a share, and GroupMe's albums of a chat's photos.

- **What a burst is.** A run of your own sent messages in one conversation with nobody else's message between them, each sent within five minutes of the one before (the window that groups a sender's run, `GROUPING_WINDOW_MS`), whose photos total 4 or more. So 4 photos in one message is a burst, and so is 2 and then 2 a minute later. A file, and a GIF from the picker, are not photos. A deleted message drops out, and a message counts once it is sent. One rule for both apps: `findPhotoBursts` in `@repo/chat-core/photo-burst`.
- **Where it is offered.** Under the last message of the burst, to its sender only, in a channel the whole chapter can read that keeps no album (`open`, `can_keep` and not `following` on the channel's album read, which is asked only once a burst exists). Never in a channel that already keeps an album or one the whole chapter can't read, never in a DM, a group DM or the audit log, and never in a thread, the pinned list or search. Only the newest burst is offered, and only one sent since the app was opened, so reading back through old photos offers nothing (`usePhotoBurstOffer` in `@repo/hooks`).
- **Make an album from these** asks for a title and makes an album holding the burst's photos: `POST /albums`, then `POST /albums/:id/photos` with their `chat_attachment_ids`. A burst over one add's 50 sends the first 50 and says so. If the album is made and the add fails, trying again adds to that same album. Afterwards a line says the album was made, with **Open album**.
- **Keep an album of this channel** is offered beside it to whoever may manage the channel (`channels:manage`). It turns the channel's own switch on, as its settings row does, and says where photos now go.
- **It is never automatic, and it is offered once.** Dismissing it, or using either button, retires it for that burst for as long as the app stays open, across leaving the conversation and coming back. Nothing is stored on the server. A reload forgets both the dismissal and the burst, which is then older than the app's opening.
- **Where it is built.** In the new look on web (`apps/web/frapp/chat/album-offer.tsx`, behind the preview, [`spec/ui/cutover.md`](../ui/cutover.md)). No reference board draws it: it is one quiet line of two small buttons and a close, at the conversation's density. Today's New album and Add photos are legacy screens the new tree can't open, so its own short dialog shows the photos and asks for the title, and Open album goes to today's Photos page by its address. The phone's new chat draws no photos yet; it joins with step 4i of [#6851](https://github.com/frapplive/Frapp/issues/6851), reading the same rule and the same words (`ALBUM_OFFER_WORDS` in `@repo/validation`). Legacy chat is frozen and never gets it.

### Limits

`@repo/validation` (`photo-albums.ts`) owns them; the API enforces them. A channel's album fills in the database, which repeats the 500 as a literal in `20261201193755_channel_photo_albums.sql` and again in `20261201193846_private_channel_photo_albums.sql`, both pinned to `ALBUM_PHOTOS_MAX` by `photo-album.service.spec.ts`.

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
- **Album:** the cover, the title, and a grid of the photos. A photo opens full screen and swipes to the next, with Save (the phone) or Download (web) beside the close. **Add photos** is there for every member, and on the phone so are Save all photos in the album's `⋯` and Save to Photos on a photo's long press; the creator and officers get the rest in the album's `⋯` (Rename, Change cover, Delete album) and on a photo (Make cover, Remove from album).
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
| `GET /albums/channels/:channelId/album` | A channel's album switch: `open` (whether the whole chapter reads it), `can_keep` (any channel but a DM, a group DM or the audit log), `following`, and its `album` (id and title) or `null`. 404 for a channel the caller can't read |
| `PUT /albums/channels/:channelId/album` | Turn it on or off (`following`); `channels:manage`, and the caller must read the channel (404 otherwise). On is 403 for a DM, a group DM or the audit log |
| `GET /albums/channels/:channelId/photos?before=` | A page of one such channel's photos, newest first, after the cursor the previous page returned (time and id, since one message's photos share a time); 403 for a channel not open to the whole chapter |

- **Signed URLs, not public files.** Uploads live in the private `photos` bucket under `chapters/{chapter}/photos/{upload}/`, with the smaller copy at `preview/preview.jpg` beside each, as chat's photos keep theirs. Every read returns short-lived (one hour) signed URLs that force a download when opened directly, as chat's do; an image element draws them. The bucket accepts only the four image types and the 25 MB cap, which is what holds on the upload itself.
- **An upload is checked before it is kept:** its path must have the exact shape this chapter's upload URLs mint (`photos/{upload}/{file}`, so another photo's preview copy can't be claimed as an original and later deleted with it), and the file must exist. A preview path is kept only when it is the one minted for that photo, and a thumbhash only when it decodes (#3879).
- **A pull is checked before it is kept:** the attachment must be a photo in this chapter whose message stands, in a channel open to the whole chapter (`isOpenToWholeChapter` in `apps/api/src/domain/utils/channel-access.ts`).
- **What a member sees is decided in the database**, on every read: `visible_photo_album_photos`, `photo_album_summaries` and `channel_photo_attachments` apply the open-channel, deleted-message and blocked-author rules (the open-channel test is one helper, `chat_channel_open_to_chapter`, since migration `20261203105420_chat_channel_open_to_chapter.sql`, #6465; the API's twin is `isOpenToWholeChapter`), so a channel closed after its photos were pulled stops showing them without any write (outside its own album, which `20261201193846` keeps showing to its readers).
- **An album a channel keeps follows the channel's readers.** The API runs the chapter's linked channels through chat's read predicate (`ChannelAccessService.filterAccessibleChannelIds`) for each request, and passes the ones the reader reads as `p_readable_channel_ids`. The reads show a linked album only for a channel in that list or one open to the whole chapter, and a photo from a channel that isn't open only in that channel's own album (migration `20261201193846_private_channel_photo_albums.sql`). Every album route answers 404 for an album the reader can't see.
- **Row-level security** is on for both tables with no policies, like the rest of the schema ([`docs/guides/database.md` § 5](../../docs/guides/database.md#5-rls-and-security)): a member's own token reads nothing, and the API reads on the service role after its membership check.
- **A channel's album is kept in the database:** `photo_albums.channel_id` and `follows_channel`, the trigger `trg_chat_attachments_follow_album` on every chat attachment insert (a send or a Discord import), and `set_channel_photo_album`, which links and catches up in one call (migration `20261201193755_channel_photo_albums.sql`). The trigger and the function refuse a DM, a group DM and the audit log themselves. Deleting a channel that isn't open hides its album from every read (`photo_albums.channel_deleted_at`, set by `trg_chat_channels_hide_closed_album`, which asks `chat_channel_open_to_chapter`).
- Feature events: `album-created`, `album-photos-added` and `channel-album-set` ([`observability.md`](observability.md)).
