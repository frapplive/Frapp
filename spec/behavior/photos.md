# Photos rules

What someone changing photo albums has to know and cannot get from the code or the tests: who sees which photo, choices that look like mistakes, and accepted risks. The code and its tests are the record of everything else. The old text is in Git history at `c731e38`.

## What a member sees and does

- Every album is the whole chapter's, except one a channel keeps.
- Any member can add to any album, but only its creator or an `albums:manage` holder can take a photo out, even one the member added.
- A photo pulled from chat stays chat's. The album points at it and never copies it, so deleting the message or closing the channel takes it out of the album. Deleting an album never deletes chat's files.
- "From a channel" offers only channels the whole chapter can read, so an album never carries a photo to someone its channel doesn't show to.
- A blocked member's photos are hidden from whoever blocked them, as their messages are.
- A saved file takes its type from the image, never from a name a member typed.
- Copy Image (#8634) copies the picture at up to 2560px, because it is for pasting. Save and Download keep the original. Whatever was copied last wins, so a photo still on its way when something else is copied is dropped without a word.
- A photo's location is stripped before its row is saved. If that fails, the failure is reported and the photo is kept as uploaded, because a storage fault must not lose a member's photo. Its capture time stays, so a saved photo keeps its date.

### A channel's album

- Its readers are exactly the channel's readers, decided by chat's own rule on every request (#6439). Nobody can widen it, and to anyone else it is a 404.
- A private channel's photos show only in that channel's own album, even to people who read the channel.
- Turning it on or off takes managing the channel and also reading it.
- A photo link someone already opened works until it expires, even after they lose the channel. Chat accepts the same risk.
- Deleting a channel that wasn't open to the whole chapter hides its album from everyone and deletes nothing, because leaving it would open it to the chapter. What becomes of such an album is Paul's call (#6508).
- A full album takes no more photos and never blocks the message.

#### The offer after a burst

- The offer is never automatic, is made once, and stores nothing on the server.
- It compares the server's time with the device's clock, so a wrong clock can miss a burst or offer an old one. This is accepted.

### Limits

- The cap on photos in one album is repeated as a number in two migrations, because the database fills a channel's album itself. Changing the cap takes a new migration.

## API

- What a member sees is decided in the database on every read, so closing a channel hides its photos with no write.
- "Open to the whole chapter" is written twice, as `isOpenToWholeChapter` in the API and `chat_channel_open_to_chapter` in the database. Change both together.
- Creator or `albums:manage` is checked in the service and not by the route's permission, because the creator is a row.
- An upload is kept only under the exact path that was minted for it. Otherwise someone could claim another photo's preview copy and later delete it with their own.
