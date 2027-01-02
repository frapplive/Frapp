# Phone screens rules

What a person or an agent changing the phone app's screens has to know and cannot get from the code or the tests: invariants that span more than one screen, path or app, choices that look like mistakes but were made on purpose, risks that were accepted, and the reason behind a rule someone would otherwise "simplify" away. What each screen draws, its layout and its words are not here; the code and its tests are the record of that.

A line belongs here only if it is an invariant across more than one path, a deliberate choice that looks like a mistake, an accepted risk, or the reason a behaviour must not change.

This page replaced a 35,040-word spec of the old look in December 2026 (#8487). Section names are the old spec's, so links from other docs and code still land. The old text is in Git history at `89a0421`.

## Route conventions

- `(auth)/` is not the same as signed out: the gate keys on chapter context, not on session alone, so a member with no resolved chapter stays there, and `apps/mobile/lib/auth-gate.ts` holds the single decision both layouts read.
- `frapp://event-details` with its `id` param must keep opening the event, because it is baked into every `.ics` file members exported, and breaking it breaks calendar entries already on their devices.
- Route renames land together in one PR, so typed routes never half-break.

## Inventory

- The Terms prompt carries sign-out and Delete account, because Settings is unreachable while the gate holds a member there (Apple 5.1.1(v)).
- A council's chapters are shown by their public listing, each mark in the chapter's own color, and of their members only the officers a chapter matched to the council's jobs ([`council-officers.md`](../../behavior/council-officers.md)).
- A check-in refused with 409 says only that the member is already on the attendance list, because their row may be an officer's excused or absent mark.

### Find your chapter and an invite (`/join`)

- Delete account is in the corner menu there, because an account with no chapter is pinned to it and it is the only surface reachable in that state that deletes an account (Apple 5.1.1(v)).
- The invite field is for a link that is pasted: nobody types one, and a shared code was never the data model.
- The clipboard is read only on a tap.
- An opened or pasted invite is remembered on the device and survives the sign-in leaving the app and a relaunch, so signing in comes back to the same invite.

### s04 Chat — channels (landing)

- Channel grouping and arrangement are `groupChannelsByCategory` and `arrangeChannelSidebar` in `@repo/hooks`, which web's rail also uses.
- The swipe back to the last conversation keeps its place as a message, not a scroll offset, so what arrives while the member is on the list doesn't move it.
- Once that swipe takes the touch, the row it started on never also opens.
- The swipe pauses while the search field has focus, so a drag inside the field moves the caret or selects.

### Messages

- The conversation list waits on its skeleton until the latest-message read answers, so it never reorders under a thumb.
- A request the member sent is drawn among the conversations and is not one: it is merged in as the rows are drawn and never put in `useListedConversations`, whose ids go to the people strip, New message and the swipe, and each of those takes a channel.
- A request's screen draws its words at the top, in the spot, under the header and over the foot its conversation will have, so accepting it moves nothing.
- A link in a request opens nothing: the member hasn't agreed to hear from whoever sent it.
- One DM start runs at a time, and one that finishes after the member picked something else or left opens nothing.

### s05 Chat thread

- The phone's chat runs on the same shared models web uses (what the plus offers, message actions, markdown, history paging, cards in `@repo/chat-core` and `@repo/hooks`), so a rule changed there changes both apps.
- The photo pipeline (HEIC transcode, shrink to 2560px, signed-URL PUT) also uploads s21's document photos and s20's service-hour proof.
- While the app doesn't yet know whether the member has Ask, a message naming `@Frapp` is held and never posted, and no typing ping is sent for such a draft.
- An `@Frapp` answer in a channel and its thread in Frapp Intelligence show the same turn, because both read the one thread, held above the screens.
- The message list's `renderItem` doesn't change when an Ask answer arrives, so no message row is drawn again.
- A thread reply has no outbox, so offline a thread doesn't offer scheduling.

### s06 Events list

- An event that started on an earlier day and is still on, or still takes check-ins, also sits on today, so a member walking in after midnight finds it; the rule is `eventRunsIntoToday` in `@repo/formatting`, shared with web.

### s07 Event detail

- There is no RSVP control because no RSVP model exists server-side; it returns with the endpoint (#1035).
- An event's agenda, attachments and notes are never called internal, because every member the event invites reads them.
- An event already under way edits and deletes only itself, since a series write never reaches a started event.
- Event editing shares `event-edit.ts` in `@repo/validation` with web.

### s08 Tasks + points

- Completing a `TODO` task is two writes, because the server has no `TODO → COMPLETED` transition.

### Task

- A task has no link of its own to copy or share, because the web has no page for one task yet and a phone-only link would read as dead text in chat.
- In edit mode a field's saves go one after another, each measured against the one before it, so a change back to what the task said still sends.
- After Confirm or Send back the officer stays on the task, where web's review steps on to the next waiting task; the phone never did, so neither does the screen.
- Handing a task under way to someone else asks first, since it starts over at To do.
- A task up for grabs holds its posting while its own claim lands, since the claim takes it off the list at once.

### s10 Study hours

- The timer's time is the server's start time, never a counter the phone keeps, so a relaunch or a day in the background shows the right time ([`study-hours.md` § On your own](../../behavior/study-hours.md#on-your-own)).

### s13 Directory

- A member's profile shows no point balance, because reading another member's points needs the officer-only `points:view_all`, which most viewers don't hold.
- The phone shows Directory points only under a standing while web shows them under any sort; this is a layout call, not a permission, since any member who can open the Directory could read them.
- The phone's Directory rows deliberately differ from web's officer roster: the meta line is class · company · city · year, what a member looks someone up by on a phone.
- A profile's Message can't start a DM until the block list has been read, because the list could be missing a block made earlier or on another device.

### s15 Profile (on the You tab)

- Without an active chapter a member can remove their photo but not add one, because the upload routes carry `ChapterGuard` and `DELETE /v1/users/me/avatar` does not.
- A swipe or scrim close of the profile edit sheet drops the edits on purpose, while s19 to s21 keep a draft across a close.
- City and Company rows show only when the edit sheet shows their fields, so no row opens a sheet without its field.
- The pledge class row never reads "Not set", because the member can't set it and the chapter may keep none.

### s16 Settings

- Linking Google or Apple uses the browser flow, never the native sheets, so a Hide My Email Apple ID links too.
- Unlinking a sign-in method is offered only while the account keeps another way in.
- Push notifications reads On only when the OS will show a push (blocked app notifications or a switched-off Android channel read Off), and is re-read on every foreground.
- Once a prompt can't help, a tap on it opens the OS settings, since an app can't revoke its own permission and iOS never re-prompts.
- What's new opens by itself once per account, not per device: the account records the newest entry any device has shown, moved forward only.
- Versions are compared, not a yes or no, because web deploys at once and the phone updates later.
- Offline or without an answer, a device goes by its own marker, so nothing ever opens twice on one device.
- It never opens on a fresh install's first launch, which records the newest entry without showing it, or during onboarding.
- An entry whose every line is new marks none as new, since its date already says so.

### s17 Ask sheet

- Nothing is sent by speaking: dictated words land in the field to read, edit and send.
- The dictation hook and its words in `lib/dictation/` are shared by Ask and the chat composers.
- Whether a member has Ask is the server's answer; without it nothing is drawn.

### Minutes

- Post posts at once without asking first.

### Suggested

- Nothing becomes a task until a person creates it.
- The `suggested-tasks` route name must keep landing, so the pushes already sent still land.

### s18 Check-in

- The phone never says a member is inside the zone on its own, because the server owns the zone test and the client never holds the fence.

### s19 New task sheet

- The host mounts a fresh sheet per chapter, because the assignee is a member of the chapter the draft was started in.
- A kept draft's relative due chips (Today, Tomorrow) re-derive from the day it is filed, while a named day holds the date it resolved to when picked; a held date that has passed falls back to Today.

### s20 Log service hours sheet

- The proof photo goes up only on Submit, so a photo removed or abandoned before Submit leaves nothing in the bucket.
- A proof photo uploaded for a create that failed and was then given up stays in the bucket until an orphan sweep exists (#2197).
- Proof reads optional until the API refuses an entry for want of it, because a member can't read the chapter's receipt setting beforehand.
- A held date that has left the chip window falls back to Today, because the chips are the only place the sheet shows its date.

### s21 Upload document sheet

- Mint, PUT and confirm all run on Upload, so a sheet cancelled before Upload leaves no object behind.
- A retry after a failed confirm files the bytes already sent rather than uploading a second copy.
- What was picked and not sent is kept for the folder Upload was opened for. Once that folder is deleted it waits where Upload opens without one, and Upload says that is where it goes, never to the old name, since the API would create the folder again.
- The documents screen mounts a fresh sheet per chapter, since a held upload path was minted under that chapter.

## Renames

- Stale deep links into removed paths land on `app/+not-found.tsx`, which redirects home rather than drawing a dead end.

## Notes

- A token with no `active_chapter_id` claim leaves every chapter-scoped query disabled, so a "no chapter selected" state is what such a member actually sees.
- Nothing on the phone answers Ask from invented data.
