# Chat rules

What a person or an agent changing chat has to know and cannot get from the code or the tests: invariants that span more than one path, choices that look like mistakes but were made on purpose, risks that were accepted, and the reason behind a tested rule that someone would otherwise "simplify" away. What chat does screen by screen is not here; the code and its 348 test files are the record of that.

A line marked *(untested guard)* or *(untested)* is built but no test pins it.

This page replaced a 68,621-word spec in December 2026 (#8478). A line belongs here only if it is one of those four things; what a test already says and what the code plainly shows stay out. The old text is in Git history at `29526aa`.

Conversations with people in other chapters have their own page: [Messages between chapters](between-chapters.md).

## Chat is the spine
- A module shows up in chat as slash commands and inline cards. Any dashboard page it has is secondary and never becomes a top-level tab first.

## Channels

### Who can see and post
- Access is two allow-lists, who can see and who can post. There are no deny entries.
- A channel's lists may name individual chapter members. A category's lists never do. People are named on lists so that there is one access system, not lists plus hand-picked private channels (#8451; folding the existing `PRIVATE` channels into lists is #8452).
- Lists are stored sorted and without repeats, because the category-follow logic compares lists for equality.
- The President's `*` passes every list, people-only lists included, so a chapter can never lock itself out.
- No client may send an empty list, because it would admit only the President. When deleting a role, tier or pledge class leaves a list empty, the list falls to the top tier, so officers still see the channel.
- A member who leaves the chapter, is removed, or deletes their account is taken off every channel list in the chapter. A list emptied that way falls to the top tier too.
- Changing who is in a pledge class that a list names needs `channels:manage`, because it changes who can see the channel.
- Class-year and major groups never go on a list, because members set their own year and major and could let themselves in.
- `is_read_only` mirrors "who can post is a list", because shipped mobile builds and the announcements push rule read it.
- Categories:
  - The editor sees which channels follow a category. They are named if the editor can read them and only counted if not, because `channels:manage` doesn't open a channel.
  - A category's access change has no Undo, because sending the old list back would also move channels that match it now.
- From a role's page, add the role only to channels that already have a list, because adding it to an open channel would close that channel to everyone else.
- Every chat and poll path authorizes through the one shared predicate, from a trusted DB lookup. It never trusts a chapter or channel id that the client sent.
- Every service-role chat write, in any chat service added later too, checks channel access before writing. Knowing who the user is (from the JWT) is not enough.
- `members:view` is the chat floor on every channel type. The predicate checks it itself, so push and AI catch-up skip a member who lacks it.
- PRIVATE, DM and group DM have no `*` bypass. A private channel is therefore created with its creator as a member, or nobody can ever read it.
- `channels:manage` can add itself to any private channel. This means officers can read private channels.
- Only chapter members can be added to a private channel, and this route's check is the only guard because the column has no foreign key. Removing someone checks nothing, so stale ids can be cleaned out.
- Leaving the chapter strips the member from its private channels, because a re-invite would otherwise let them back in with the history.
- The last current member of a private channel can't be removed (409). To get rid of it, delete the channel.
- Membership changes are single atomic SQL updates, so concurrent edits don't overwrite each other.
- Private membership stays a `uuid[]` column, because the predicate, an RLS helper, search and push all read the array.
- Holding the Alumni role changes no access. Only the lists decide.
- Editing a message and minting an upload URL both authorize as a post, because a signed URL is a write credential.
- Clients read `chat_message_actions` directly, so its RLS policy must match the API's visibility rules. It also hides a blocked member's reactions, so never reduce it to `can_read_chat_message` alone. The trigger that sends reactions live leaves out the same people.
- The channel list and single-channel reads are filtered per user, because a channel row reveals who talks to whom.
- Chapter creation fails if seeding its default channels fails.

## Where Chat opens
- Chat lands once, only after the member's identity and channel list are known. This keeps `#general` from being opened and marked read along the way.
- A chat the channel list lacks is called gone only by a list read since it was asked for, because a notification or a link can name one newer than the list held. When that read fails, the screen says the list didn't load and offers Try again; offline, it waits for the connection. A list that fails to refresh leaves the open chat on screen.
- The phone opens on chat home, never in a channel, and web's Direct messages opens only the DM that was last open, because opening something the member didn't pick marks it read.
- On the web two conversations can be on screen at once: the one the page is, and one opened over a page. Only what the member can see is marked read, so one that is out of sight isn't, and one opened over a page never becomes where Chat or Messages opens next.
- A conversation shorter than the screen starts under the header and grows down, as iMessage's does, because a new chat was a screen of empty space with its first words at the foot (Shawn, 2026-12-25, #9180). Once it is taller than the screen it opens at the newest message, resting over the message box.

## Chat density
- Density is device state and deliberately isn't synced to the account.

### Always formal
- Only the channel's creator (if they can still read it) or `channels:manage` sets Always formal. Anyone else gets a 403 before a DM gets its 400, so the API never reveals that a DM exists.

## Chat backgrounds
- Before the channel list arrives, never guess the chapter default, because a DM looks the same and must stay plain. Never keep a photo's address, because it expires.
- Setting a photo posts an ordinary line from the person who set it. Removing that line withdraws the photo, because the line is the only way to report the photo.
- Thread text stays AA over every background. Photos are dimmed for a pure-white pixel, and built-ins stay no brighter than the hovered row, so every role colour stays readable.
- Task pills and code sit on an opaque fill over backgrounds, because a see-through fill drops below AA.
- The holiday season is computed by the clients. The stored key never changes.
- The Hanukkah date table ends in 2035. Extend it before then, or Hanukkah silently stops.

## Direct Messages
- There is one DM per member pair, enforced in the database on the two member ids rather than the channel name.
- DM search offers no members until the block list is loaded, because a list that is still loading could miss a block.
- Starting a DM with a non-member gets one 404 that names no one.
- Creating group DMs is capped at 10 a minute, because each one lands in every listed member's list. Reopening a DM uses the default limit.
- No officer can edit or delete a DM or group DM, because a DM belongs to its members.
- A group DM's new name reaches the other members on their next list read, because `chat_channels` isn't in the Realtime publication.
- Hiding a DM is per member and is not a leave, because leaving would archive it for both members.
- A hidden DM comes back when its list is read, never when a message is sent. A message from a blocked member doesn't bring it back.
- Hiding is not blocking, and it does not meet App Store 1.2's requirement to block abusive users.
- DMs and group DMs never enter AI (corpus, Q&A, summaries or citations), whatever the chapter's consent. Every new AI path must enforce this.
- A DM holds only what its members wrote. Nothing posts system lines into a DM.

## Channel list previews
- Only direct conversations show a preview, because nobody reads a channel's last line.
- An edit or delete re-reads the previews, so a removed line never lingers.

## Sidebar arrangement
- A member's arrangement is theirs alone. No officer can read or change it.
- Unpinning needs no access, so a pin on a channel the member lost can always be cleared.
- There is no per-member sort. Channels use the chapter's order.
- Keep the stored `sort` field while phone builds 0.13 and 0.14 still send it.
- A dropped row lands relative to the rows drawn around it, so rows the list hides keep their places. Rows an officer can't see also keep their places.
- An officer with `channels:manage` moves a channel, or a category with everything in it, for the whole chapter: by its row or its heading in web's sidebar, by its handle in Arrange channels on the phone (Paul, 2027-01-01). Pinned and Channels always come first.
- While a category is held only it folds, to its heading and how many channels go with it. The rest of the list stays as it was.
- A move saves at once, and its Undo puts back that one channel or category, so a move someone else made since stays.
- A held row goes back, and saves nothing, when the list changes under it.
- Nothing in the list drags until the chapter's live categories are in, because an order saved without them takes every channel out of its category.
- A channel whose category isn't in the list yet shows under Channels. A drag never saves it as in no category, and its menu offers no New channel.
- Thread replies never count as their channel's unread, so the Unread only filter checks listed threads separately.
- Filters hide nothing while their data is unknown, so missing data never looks like "nothing unread".
- Until mute levels are first known, plain unread stays quiet, because a wrongly lit muted channel is worse than a short wait. This is the opposite default to Hide muted, on purpose.
- Fold all folds only the headings that are drawn, so a hidden section doesn't come back folded.
- Folding a category key needs a real category in the chapter, which bounds the stored keys.
- A sidebar write still in flight never seeds the list of whoever is signed in next.
- Deleting a channel requires typing its exact name.
- Members can see which roles a channel's lists name, but never who holds them.

## Formatting
- Links must pass `isSafeHref` (http, https, mailto or relative; never `//host`), because a protocol-relative link sends the reader to another site.
- Raw HTML shows as the characters typed. Ask's answers don't render titles.
- Every one-line surface (push, reply quote, search hit or pin row) strips title marks through `withoutTitleMarkers`. A new one-line surface must use it too.
- A message nested past 32 levels renders as raw text, because a recursing renderer would crash for everyone who opens the channel.
- A message estimated too slow to parse renders as raw text. The estimate errs high on purpose, because a hostile body once froze every reader's main thread for more than a second.

## Reactions
- A reaction is written as one insert, and a duplicate-key error counts as success. Never read and then insert, because two identical taps would race.

## Files and photos
- The chat bucket's `allowed_mime_types` is the trust boundary. The API's type check only decides whether to issue the upload URL, because a signed URL can't fix the Content-Type. Never relax the bucket list.
- Attachment URLs are always signed with forced download. Turning that off for inline previews removes the XSS defence.
- Member uploads are never served inline as a document. An undisposed URL goes only to `<img>`/`Image` or a video element, never to a frame.
- A PDF opens in Frapp's own viewer, the one Documents uses, drawn from the bytes of that download link. The phone opens it in the in-app browser only where the app can't draw one or the file is over the viewer's size limit, because the browser's bar shows the storage service's address.
- A shared photo's file extension comes from its declared type, never from the sender's filename.
- The server rejects any `storage_path` outside `chapters/{chapter}/chat/{channel}/`, so a client can only claim objects it was given a URL for.
- A non-video file must already be uploaded and be at most 25 MB when the message claims it, because a client could otherwise claim the path first and upload a bigger file later. A file counts as a video only if its type is a video type and the key the API issued ends in a video extension.
- The stored-size check lets the message through when Storage can't be read, so a Storage fault never loses a message. The bucket's 100 MB limit is the hard ceiling. A video's length is whatever the sender declares.
- Video location data never leaves the device. The file type is read from its bytes. Only allowlisted boxes are kept and everything else is zeroed. If the file can't be cleaned, it isn't sent. A refused video is reported to Sentry by reason, never with its bytes. Both apps clean with the same code (`packages/chat-core/src/video-location.ts`).
- The phone makes a video smaller before it goes, and cleans the result. One it can't make smaller isn't sent as it is, because nothing has checked what it holds.
- Every JPEG is re-encoded on the phone, small ones too, so EXIF location never leaves it.
- The client measures photos and makes their previews, so the API never decodes an image. GIF, PNG and WebP get no preview copy, because a GIF animates and a JPEG copy would turn transparency black.
- `attachment_count`, `attachment_photos` and `attachment_videos` belong to the server: a client's copies are dropped on send. A video is never written as an `attachment_photos` entry, because older builds reserve a photo slot for each one.
- Readers distrust stored photo geometry and ThumbHash, because older rows kept whatever the client sent and a short hash crashes expo-image on iOS.
- Attachments are a separate read and never part of the message row: URLs from a private bucket are made per request, and a Realtime row can't carry a join. That read is a GET, so it counts as a read for rate limits and still works when a chapter's subscription lapses.
- Clients never fetch attachments for an unconfirmed row, whose id is still the client's own. The attachment renderer mounts only when `attachment_count` says the message has files.
- The phone caches photos by attachment, not by URL, because signed URLs change on every fetch.
- The API ships before any client that sends new attachment fields, because an older API rejects fields it doesn't know.
- A photo viewer closes when its message is deleted, masked or hidden by a block.

## Composer and cards
- Sending a document never changes who can open it. A reader who can't open it sees "Private document" and never its name.
- A shared record is sent as its token on a line of its own, so older builds still draw it.
- An event or task made from chat is subject to the paid-write hold.

## Reply quotes and message threads
- In code and docs the feature is called "message thread". The word "thread" alone already means a whole conversation or a quote reply.
- A thread reply is an ordinary message row in the parent's channel, so access, blocks, masking, retention, edit and delete all apply unchanged. Threads as child channels were rejected: they would need a topic and presence for each thread, and every channel query would have to skip them.
- `thread_last_reply` holds the replier's words on the parent's row, so it is masked for anyone who blocked the replier, whoever wrote the parent.
- A thread reply never triggers an announcement push, because any reader may write one.
- A thread reply never counts toward its channel's unread badge. An @mention in a thread does count until the reader opens the thread or the channel, so a client without threads can't leave a badge stuck.
- `GET /v1/threads` checks channel access before applying its limit.
- New-reply counts come from one SQL rule, `chat_thread_unread_count`.
- Threads never auto-archive.

## Edit and delete
- A card can't be edited, because pushes and channel previews read its content line.
- An update to a message outside the loaded window is never merged in, because the next page of older messages would then skip history.
- Edit, delete, pin and unpin use the same channel-access check as reads. Being the sender is never enough on its own, so a removed member can't edit what they wrote. `channels:manage` counts only in the message's own chapter.
- An officer removes a message in a channel they can't read only through an open report.
- Delete clears the content but keeps `discord_import_id`, the only record of which import a message came from. Every read path redacts deleted messages through the shared reader, and a deleted message accepts no further writes.
- Delete doesn't remove reactions, votes, mentions, replies, a report's snapshot, or a push already delivered. A signed URL handed out before the delete works until it expires.
- The deleted-messages route answers only for channels the caller can read now, so it can't be used to probe other channels.
- Deleting a message deletes the notifications that quote it, in the same statement. An edit rewrites those notifications only for members who can still read the channel.
- A stored object is kept while any undeleted message, scheduled message or report still names it. Only undeleted messages count. Attachment rows are never deleted, so this check stays correct.
- Known gaps: the shared-object check doesn't look at avatar or import-file paths. Payloads deleted before #1575 stay readable under RLS until the cleanup migration runs.

## Links, pins, reminders
- Opening a message link still needs read access to its channel.
- A pin, like a flag, is chapter state that a block counts rather than hides. Masked reads withhold `pinned_by`. Realtime echoes carry the raw value, so clients apply their own block list.
- Reminders are private by construction. No route takes a user id. There is no by-message query and no count. RLS is on with no policies, and that is the guarantee, not a missing policy. `channels:manage` grants nothing here.
- A response DTO filters nothing, because this API has no serializer: the service builds a reminder's response field by field, and that is what leaves `user_id` out.
- When a member loses access to a reminder's channel, the row stays without its message and can still be removed, and removing it never checks access. The message's columns are spelled out in places that must stay in step: `REMINDER_MESSAGE_COLUMNS`, the entity and Activity's SQL.
- Account deletion removes reminders explicitly, because user rows are tombstoned and the cascade never fires.
- Saved messages were taken out (Paul, 2026-12-18). Their routes answer empty, or Gone, only until older phone builds stop calling them.
- No notification switch silences a reminder.
- Senders can't extend their own message's lifetime. A pin is the only way content lasts.

## Forward
- A forward reads only its snapshot, never the original live. It names the source channel only when the viewer can see that channel. *(untested guard)*
- Deleting the original blanks every forward's snapshot, and search indexes only the forwarder's own comment. So a forward never keeps deleted content alive and never surfaces a blocked author's words.
- Each app has its own send code for forwards, so a change must be made in both.
- Picking where sends nothing. A forward, or what Send in chat was pressed on, waits at the message box of the conversation picked until the member presses Send there.

## Typing, member list, presence
- Typing never counts the viewer or anyone they blocked.
- A channel or thread that meets a typist or a message author the roster doesn't hold (someone who joined after it loaded) re-reads the roster, so they are named a moment later. Each id costs one re-read per chapter across the app, tried again at the next message or typist only if that read never landed, so a removed member's messages can't make a busy channel keep asking. The cost: someone re-invited while the app is open is named only when the roster is next read.
- The member list uses the read rule itself. One shared rank decides title, name color and directory line.
- The two presence topics must never merge. The chat topic's `{userId, ts}` payload is a contract the push worker relies on, and widening it silently turns off push suppression.
- Presence is advisory and can be forged. It never feeds an authorization decision, and it can't quiet an announcement push. Forged status lines are an accepted risk.
- Presence topics are private, so DM presence isn't visible chapter-wide. The worker must join privately with presence enabled, or it sees nobody.
- `ts` is last activity, not last publish, otherwise no one could ever read as Idle. A tab going hidden isn't activity. There is no heartbeat. Presence is published from the app shell, never persisted, and gated on the network link, not `/health`.
- Status and the custom line travel on the presence entry, never from settings, so they disappear with the dot. Readers clean up the payload.
- An Invisible member never tracks presence. Nothing is published before the member's own status is known, and the phone publishes nothing until that read succeeds. Other devices catch up within about a minute, an accepted gap. Invisible members keep their channel-level presence, accepting that a modified client could see they have the channel open.

## Dictation
- DM dictation is never sent to the AI cleanup. *(untested guard)*

## Link previews and embeds
- The server fetches link pages, never a member's device, through the guarded fetcher: public addresses only, checked at connect time, with capped redirects, time and size. Any new server-side fetch must use it.
- Only `{provider, id}` is stored for a video embed, and the player URL is built from it. Nothing reaches the provider until the member presses play. The CSP allows only those players to be framed.
- On the phone the player WebView stays on the player page.
- A preview image is left in the bucket when its message is hard-deleted.

## GIFs
- GIF search goes through the API with a PG-13 ceiling, under one fixed customer id. Results carry HMAC tokens: a send or a favorite must return one. The key never reaches clients or Sentry.

## Scheduled messages
- Scheduled messages post through the live send path, and permission and the billing lock are checked again at send time.
- If the quoted message is gone at post time, only the quote is dropped: the text was the point.
- Scheduled-message routes touch only the caller's own rows and never return a storage path.

## Message flags
- Anyone who can read may add a flag. Only the sender, the flagger or an officer may change it, so no one can undo someone else. Flagging authorizes as `modify`, so read-only readers can flag.
- Important sends no push. The Important strip looks back 14 days, so returning members don't get stale ones. "Seen" is stored per message, not as a timestamp.
- A flag is chapter state: a blocked flagger's flag stays, and only their name is withheld.
- Stored flags are human hints for later readers such as Ask.

## Report and block

### Report
- Reporting is authorized as a read: a member can report only what they can already see.
- A report about a queue holder is hidden from that holder (404), because a DM has one possible reporter and the note can name them.
- Never tell the reported member a report exists: no notification to them, no route answering "who reported me".
- Removing a reported 1:1 DM message lets its sender infer the reporter. This is accepted as the price of acting on DMs, and the officer is warned before removing.
- A report snapshots everything the member wrote on the message (poll options too), because the sender's own delete would otherwise blank the evidence.
- A report's `message_id` is set to null, not cascaded, when its message is deleted, so an officer cannot erase reports against themselves by deleting the channel.
- A report holds its attachments by object until its release finishes, not only while open, because a removal's claim can be withdrawn back to open.
- Objects resolved under 15 minutes ago still hold, because that report may reopen.
- A download link issued before a held message's delete stays valid for up to an hour. This is accepted.
- One open report per member per message. A resolved message can be reported again, because it may have been edited into harassment.
- Reports survive the reporter's account deletion.

### Officer action: removing a reported message
- An open report authorizes deleting exactly the message it names, and nothing else. Never make a reported DM readable to officers.
- The grant goes through `assertMessageAccess` and allows only read or delete. There is no second authorization path.
- Claim the report (conditional open to actioned) before touching the message.

### Block
- A block is silent. The blocked member must never be able to detect it, so it is enforced by not delivering, never by refusing or returning a distinct error.
- The block table has no RLS policy, because a "read own blocks" policy is one edit away from "who blocked me".
- Nobody can block themselves or the system actor, because a blocked system actor would silently hide welcome and poll-expiry posts.
- The blocked-members list in settings is the durable way to unblock.
- Hidden from the blocker: reactions (they are author text), badges, notification history (an unreadable list fails closed), typing, quotes in replies, and poll text on the poll routes.
- Not hidden: poll votes, form answers and sign-up claims (hiding them would misreport results), officer moderation views, the Directory, and non-chat notifications and records. A block is a chat control.
- Chat cards from points, tasks, events, hours and recruitment carry the acting member's `sender_id`, so a block masks them. Never exempt them: they carry member free text.

### The masking contract
- Clients apply their own block list, because Realtime echoes raw rows.
- Never key off the server's sentinel text. Only the `sender_blocked` flag counts.
- A block list that cannot be read is not an empty list: hold what cannot be vouched for.
- Track how each row arrived, not timestamps. A confirmed block or unblock applies at once but never flips the list to ready.

### Timeouts
- Timeouts and mutes never touch DMs, reading, votes, forms, sign-ups, RSVPs or deleting your own message, because none of these can spam.
- A slash command's record outside chat is still made during a timeout. Only its channel card is refused.
- Timeout pushes use the `moderation` category, which no notification switch silences.
- Keep accepting and dropping `reason` from shipped phone builds.

### Mutes
- Mute only a member who can read the channel. Clients name muted channels from their own list, so a mute never reveals a channel the member cannot see.

### No pre-post content filter
- Nothing screens a message before it posts, because swearing is normal for this audience. Report, block, officer removal and the Terms answer Guideline 1.2.

### Retention
- Account deletion purges the member's own block list and keeps blocks against them and all reports.

## Announcements
- Announcement pushes are URGENT and bypass quiet hours, so only a PUBLIC, read-only channel counts as announcements.
- Only the poll-expiry notice may store a reply where the reader could not post. The notice quotes the poll rather than reposting its author's text under the system actor.

## Message persistence
- A message reaches an open thread only by Realtime replicating its Postgres row, and every other signal comes from a trigger on that row. Never publish from the API, because a crash between the write and the publish would lose the signal.

## Read receipts
- Unread counts skip own, deleted, imported and blocked messages. Never-opened channels count everything. Clients never re-derive counts.
- A conversation counts as read after half a second in front, so one passed through stays unread (#8804). Leaving marks it again unless the live feed was up the whole time, nothing arrived, and the bell holds no unread row for it (a reaction's, a reminder's).
- Mark unread holds until the conversation is opened again. Something opened over it and closed is not opening it.
- A conversation come back to after something was over it puts the New line where the messages that arrived meanwhile start, as opening it would. With none, the line stays where it was.
- A group DM shows read only once every member has read it. Never show who read what.
- *(untested)* The receipts switch works both ways: when it is off, the member's reads are never reported and they see no one's.
- *(untested)* A member who blocked the sender never counts as having read the message.
- *(untested)* Only the one word `read_status` leaves the server: no read time, and only for channels the caller can read.
- No unread divider in a never-opened channel, because it would send a new member to the channel's start.
- The phone's saved unread counts are a placeholder. They are never written back or saved as the server's answer.

## Mentions
- Mentions are resolved on the server at send time, never taken from the client, because a mention overrides a channel mute.
- Neither a reply ping nor a typed `@` checks blocks, because a missing author would reveal the block. The push worker drops blockers instead.
- Resolve against the whole chapter first, then drop non-readers. "Can read" is one function shared by the picker, storage and push.
- Ambiguity reaches nobody, because a wrong recipient is worse than none. The same goes for a stale pick, a spaced name versus an exact first name, and `@Frapp`.
- The body stays plain `@Name`, never an id token, because shipped builds would show it raw.
- Surnames never resolve. Glued mentions collapse to the first, so code that inserts mentions must separate them. Picker labels are cut to tokenizer-safe characters.
- Parse the body before reading the roster. The roster is `user_id`, `display_name` and `role_ids`, joined to the chapter.
- A switched-off role, tier or group is consumed and never falls through. A tier holding Everyone follows Everyone's switch.
- `@here`: an edit pings nobody new.
- A major or class standing gives way to any other name.
- `role_picks` come from the server's own resolve.

## Mentioning a task, an event or a document
- The body holds no title. A preview says "a task" (or event, or document), because one body serves every reader.
- A push, a reaction notice, a reminder and the channel list know their reader, so they name an event to someone who may see it, by the event's own read rule. If that can't be read they say "an event" and still go out. A preview rewritten after an edit says "an event" to everyone.

## Imported archive messages

The Discord import itself was removed on 2026-12-22 ([#8715](https://github.com/frapplive/Frapp/issues/8715)). What it brought in stays, under these rules:

- Imported Discord history uses the same chat tables with `kind = 'imported'`, never a parallel schema, because search, links and permission checks must stay shared.
- `channels:read:<name>` strings are never reissued, because that would open a channel to a role nobody chose.
- Imported authors never become `users` rows, because those would expose non-members in the roster, the directory and mentions.
- Avatars are signed only from message ids within a channel, never from a path the caller sends, because `chat-archive` has no storage RLS.
- Clients can never post `imported`. *(no test covers it)* Imported messages are never edited.
- Imported messages never push, even when they mention someone, never arrive over Realtime (enforced by the RLS policy, which a publication filter can't do), never resolve mentions, and never take pin slots.
- Reaction counts are kept, but who reacted was never stored and is never invented.
- Discord mention tokens were rewritten without keeping the original, so a delete really removes the words. Private channels read `#private-channel`, and inserted names are inert text.
- Only a report's release reaps `chat-archive`.
- Moderating an imported message isn't live. This is deliberate.

## Linking a member's Discord history

- Only the member links their own Discord account (identify scope). Officers never map authors, because a wrong match puts false words on a member and sends blocks and reports to the wrong person.
- The callback binds nothing; a link is confirmed only by the member who started it, in that chapter. The phone's return address must be the app's Settings screen, never Expo Go.
- Linking sets `sender_id`. Never resolve a second "effective sender", because a single missed consumer leaks a block.
- Linking points existing reports at the member. *(untested)* Unread counts, push and mentions key on the kind, not the sender.
- Leaving the chapter keeps the link. Account deletion clears the Discord identity on rows and reports. *(untested)*
- No map from Discord id to member is ever served.

## Message Kinds and Actions

- Adding a kind means updating three lists. An unknown kind renders as its `content`, so every rich kind must write readable content.
- A `loading` placeholder that has recorded its write offers no Retry.
- An event the API answers 404 for reads "isn't available", never "deleted", because role-gated events return 404 to hide that they exist.
- A deleted card never shows what it held, and a task card shows status only to its assignee and holders of `tasks:manage`. *(untested)*

## Hot-path client behavior

- Resubscribe before backfilling, or rows written in between are dropped.
- Never join the author's name onto a message, because Realtime echoes can't carry a join. The roster carries no contact details.

## Reconnect replay

- `since` returns the newest n messages after the cursor. An unknown cursor is a 404 with the code `chat.since_not_found`, never the newest page.

## Web ↔ mobile parity

- Emoji images are served by Frapp, never by a third party.
- The chat presence payload is exactly `{userId, ts}`, because widening it breaks push suppression.
