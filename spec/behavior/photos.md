# Photos rules

What someone changing photo albums has to know and cannot get from the code or the tests: who sees which photo, choices that look like mistakes, and accepted risks. The code and its tests are the record of everything else. The old text is in Git history at `c731e38`.

## What a member sees and does

- An album is the whole chapter's, except one a locked channel keeps or one limited to a locked channel ([§ Locked channels](#locked-channels)).
- Any member can add to any album, but only its creator or an `albums:manage` holder can take a photo out, even one the member added.
- A photo that doesn't upload costs only itself: the rest go in, and it stays picked to try again. Adding the same photos again after the answer was lost is safe, because one the album already holds is skipped.
- A photo pulled from chat stays chat's. The album points at it and never copies it, so deleting the message or closing the channel takes it out of the album. Deleting an album never deletes chat's files.
- "Channel" offers every channel the member reads, but no DM, group DM or audit log. A photo pulled from chat shows only to someone who reads the channel it was posted in, whatever album it is in, so an album never carries a photo to someone its channel doesn't show to.
- What an album says about itself (its count, cover, dates and faces) is worked out from the photos the reader sees, so two people can read different numbers on one album.
- A blocked member's photos are hidden from whoever blocked them, as their messages are.
- A saved file takes its type from the image, never from a name a member typed.
- Copy Image (#8634) copies the picture at up to 2560px, because it is for pasting. Save and Download keep the original. Whatever was copied last wins, so a photo still on its way when something else is copied is dropped without a word.
- A photo's location is stripped before its row is saved. If that fails, the failure is reported and the photo is kept as uploaded, because a storage fault must not lose a member's photo. Its capture time stays, so a saved photo keeps its date.

### Locked channels

A locked channel is one the whole chapter can't read: role-gated or private. Its photos go in albums like any other channel's, and who sees them follows the channel.

- An empty album whose maker's first photos come from a locked channel is limited to that channel's readers. Later uploads stay with the same people. It is decided once, with the first photos, and nobody can widen it by hand.
- In any other album only the photos pulled from the locked channel stay with its readers. The rest show to everyone the album does.
- The member is told who will see the album before they add, and the app sends what it said. When the two no longer agree, such as someone else's photos limiting the album first, the add is refused and nothing is written.
- An album limited to a channel, like one a channel keeps, has exactly the channel's readers, decided by chat's own rule on every request (#6439). To anyone else it is a 404. If the channel opens to the chapter, so does the album.
- A photo link someone already opened works until it expires, even after they lose the channel. Chat accepts the same risk.
- Deleting a locked channel hides the album it kept and those limited to it from everyone, and deletes nothing, because leaving them would open them to the chapter. What becomes of such an album is Paul's call (#6508).

### A channel's album

- Turning it on or off takes managing the channel and also reading it.
- It holds every photo in the channel, with no cap.
- It reads newest first, as the channel does. An album filled by hand reads in the order it was filled.

#### The offer after a burst

- The offer is never automatic, is made once, and stores nothing on the server.
- In a locked channel the album it makes is limited to that channel.
- It compares the server's time with the device's clock, so a wrong clock can miss a burst or offer an old one. This is accepted.

### Screens

- On web an album is a level of Photos. Opened from another page, such as a chat's album offer, it is over that page and the arrow goes back to it. Add photos goes back to the album either way.
- On web the browser's Back closes only an open photo, however many were stepped through, and leaves the album where it was.
- A cover is always cropped, so it keeps the point its editor dragged into view, as percentages from its left and top. A cover nobody chose is the first photo, held at its middle.
- The dates on an album are when its photos were posted or added, not when they were taken: a photo out of chat has no capture time.
- Which photos are drawn large depends on their place in the album, and on whether the first is the cover, which isn't drawn large twice. Both apps read an album in pages that end on a whole repeat of that pattern, so a page landing never moves a photo already on screen.
- Photos draws the newest album largest, unless it has no photos yet.
- The faces are who added the most of the photos the reader sees. Nobody the reader blocked is among them.

## API

- What a member sees is decided in the database on every read, so closing a channel hides its photos with no write.
- Two rules are written twice, once in the API and once in the database. Change both together: "open to the whole chapter" (`isOpenToWholeChapter`, `chat_channel_open_to_chapter`), and which channels' photos an album may hold (`canKeepPhotoAlbum`, `chat_channel_can_keep_album`).
- Creator or `albums:manage` is checked in the service and not by the route's permission, because the creator is a row.
- An upload is kept only under the exact path that was minted for it. Otherwise someone could claim another photo's preview copy and later delete it with their own.
