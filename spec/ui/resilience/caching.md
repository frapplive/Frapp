# Caching rules

What the apps keep on a device, whose it is, and when it goes.
The code comments beside each store say how it works. This page holds the rules they share.
The old text is in Git history at `d12b766`.

## Cache Layers

- The query cache lives in memory only. Never add a persister to it. A persister saves every key, and keys such as `["user","me"]` and `["settings"]` name no member, so the next person to sign in would be shown the last one's.
- Anything kept on disk is a named answer, filed under the Supabase auth uid it was fetched for, and under the chapter too when it belongs to one. That key is the boundary. Clearing can fail or arrive late, so it is only tidying on top.
- An answer is kept only from a fetch that started under the current member and chapter. An optimistic change is never kept, and a late answer from the last member is dropped.
- A hook that holds a kept value checks whose it is on every render, because an account swap doesn't remount the screen.
- Two kinds of store, with opposite rules:
  - Kept reads (chat's first screen, the shell rows, unread counts, channel backgrounds) are deleted on sign-out and when the account changes.
  - Unsent work (drafts, the outbox, slash commands with no answer yet) is keyed but never wiped, pruned or swept, because deleting it loses a message. It waits for its writer's next sign-in, and nobody else can reach it. An abandoned browser therefore keeps one member's unsent text, which is accepted.
- Photos and files waiting in the message box are unsent work kept in memory, so they last as long as the app stays open, or the browser tab. They are kept per conversation: a look at another one and back finds them, their uploads still going. Signing out or changing account drops them all, and on the phone so does switching chapter, because the rest of their uploads would be asked for under the wrong sign-in or chapter (#8182). The web keeps them for the way back to the chapter.
- Those of a message already sent go on wherever the member looks (#9543), until they sign out, change account or switch chapter. The phone also keeps a copy of each on disk, for the message's member and chapter alone, until the message has gone or is discarded, and takes them up again the next time both are open.
- The two kinds live in separate databases on web, so that dropping every kept read can never touch unsent work.
- Unsent work remembers the last member signed in on the page. Kept reads ask who is signed in right now. Offline, an expired session reads as nobody, and that must not stop a message from being saved.
- With no member or no chapter known, saving to web's outbox fails loudly. Never report a message as queued when it wasn't written.
- Web's outbox key carries the chapter, because a message sent from another chapter is refused. Drafts don't, because a channel id already names one chapter.
- The phone's outbox key leaves the chapter out, because the phone often can't tell which chapter it is in. Requiring it would stop those members from sending at all.
- Web's scoping migration dropped the drafts and queued messages saved before it, because those rows named no member and could have been sent as someone else. The phone deleted nothing. Its old rows are never read again (#2226, #2228).
- The viewer's id and the block list's floor are kept beside chat's messages and read with them. Without the id a member's own message would look like someone else's, and without the floor a blocked member's would show.
- The block floor has no age limit and is added to the live list until that list is read. The kept messages are rewritten with their old verdicts, so a floor that expired first would show them again. It is never written into the block list's query, because that would report a list nobody has read as read.
- On the phone, the member's own `/v1/users/me` answer is kept whole in the keychain, not in plain storage (Paul, 2026-11-20), because it holds personal details. It is put back into the query cache at launch, and only for the account it was saved under.
- A photo's address is never kept for a channel background, because it is signed and expires.
- The phone's minimum-version answer sits outside the product cache, so that signing out can't clear it.

## Shell cache

- Web and the phone keep a few answers so a return visit can draw before the network answers (Paul, 2026-11-26: "some of this should be cached and queried in layers"). The answers are one list for both apps, `KEPT_SHELL_PARTS` in `@repo/hooks`: the roster, the chapter's name and look, its events, the member's open tasks, the ones they gave that someone still has to do and, for someone who confirms tasks, the ones waiting on them, the channel categories, whether the server has AI, and the member's own permissions, roles and channel-list arrangement. Beside them each device keeps how tall the sections over the channel list were, so the list holds their place while they load (`home-places.ts`), and how tall Resources' last meeting was.
- They also keep the names on the first page of Resources and of Photos (Paul, 2026-12-30, [#9459](https://github.com/frapplive/Frapp/issues/9459)): Resources' top folders, its pinned and loose files and the last few in each folder, the member's own stars, and each album's title and count. Only names the page draws are kept: no older meeting's minutes, and no file with its own readers that isn't on the page. The folders behind a "…" row are kept too, because its counts are theirs. An album's tile holds its cover's place. What is inside a folder is read when it is opened, and until then its rows are bars, under the folder's own name. A search waits for the library too.
- They are drawn before the access check finishes, for a member the check let in on the last visit to this device (Paul, 2026-12-22, [#8691](https://github.com/frapplive/Frapp/issues/8691)). The member sees only what they already saw there. Someone just removed can see their old copy for a moment.
- Until the check finishes:
  - nothing new reaches the screen, and no write leaves. The API client holds every request but the check's own and the release ring's (`accessHoldFor`), and drops them if the check refuses or the open chapter changes. A read sent in the instant before the copy was read off the device does leave, and its answer is held. So do the reads of what a tapped notification opens, a chat (`GET /v1/channels/{id}/open`) or a thread and its replies (`GET /v1/channels/{id}/threads/{rootId}` and its `/messages`), which leave at the tap so the message is ready when the check passes (Paul, 2026-12-24, #8982 and #9003). Their answers wait for the check even with no copy on screen, and any other thread on screen waits as the rest does;
  - only the shell, the open channel, the phone's channel list, the Calendar, Settings' list of pages (on the phone, Chapter settings) and the first page of Resources and of Photos are drawn. Any other page keeps its loading shape, each page in Settings included;
  - nothing starts by itself: no open channel takes live messages, no What's new, and on web no other Realtime or presence. The phone's own connection and presence start with the app, above the gate.
- When the check says the member has lost the chapter, everything kept is deleted, chat's copy included. On the phone, whatever was kept of another chapter or member also goes each time a chapter opens, because a renewed sign-in no longer names the chapter that was lost.
- A check that failed (a server error, a timeout) deletes nothing and takes nothing off the screen. A toast says so with Try again, and the check runs again by itself.
- A kept row is read by the screen that draws it, and only while its live read is out. It is never put into the query cache, because a redirect, a module gate or an editor would act on a week-old answer as if it were live. The one exception is whether the space is a chapter or a council: that never changes, so the kept answer decides which reads go out, even when the live read fails (#9215).
- It never covers a failed read once the check has passed, but for the names in Resources and Photos: they stay up with an error toast and Try again, and go when the server refuses the read, for as long as the app is open. No editor opens from a kept row, and a kept file, folder or album offers only what reads it. A menu may list what the kept permissions allow, because what it opens waits for the check.
- What is left out, and why:
  - the member's whole profile, because the profile form would start from it;
  - messages (chat keeps its own first screen), and anything from Activity that carries chat text or another member's own words about themselves;
  - an event's notes, agenda, description, attachments and check-in zone, because no list draws them;
  - who may see or post in a category, because that decides something;
  - the files and photos themselves, any link to one, its or its folder's id in Google Drive, who added a file, who may see or change it, and what was said at a meeting. A row does keep that it is from Drive, that a folder is limited, and the locked channel an album is for, because its mark says so;
  - Recruitment;
  - money, and anyone else's contact details.
- A row outlives a new version of the app, so a load straight after a deploy draws as fast as any other. A row written in another shape is dropped unread: `KEPT_ROW_SHAPE` (`packages/hooks/src/kept-rows.ts`) is raised when what is kept changes, and `kept-shape.spec.ts` fails until it is. The spec sees fields the contract describes and the lists we pick; for tasks and categories it sees only which fields are kept. A page that throws drops the rows: on web at once, so Try again starts without them, and on the phone for the next launch.
- A device that kept no heights, on a first visit, draws the sections over the channels (Setup, Now or Up next, Needs you and Frapp Intelligence on web; Up next and the people from Messages on the phone) and the channels together, behind the channel list's own bars. The sections wait for the channels, and the channels at most a second for the sections (`FIRST_VISIT_WAIT_MS`), so only a very slow section can still land after them.
- Sign-out closes web's store before it starts, so an answer that lands during the sign-out isn't written back.
- Accepted: a session revoked from another device still draws its member's rows on this one until a live read is refused.

## Opening a page

- A page opened from a list draws at once from the row that was pressed, when the app holds that list ([#7607](https://github.com/frapplive/Frapp/issues/7607)). Its own read replaces it.
- The row is never cached as the page's answer. No form starts from it. A change made to its attachments or agenda is replayed on the event as the server holds it before it is saved. What only the server decides (who takes attendance, who decides excuses) waits for the read.
- If the page's own read fails, the row stays up with an error toast and Try again. A thing that is gone or not theirs still says so.
- A list as long as the API makes it can't say something is missing, so the page waits for its own read.
- What a row opens starts loading before the press: on web when the pointer or the focus rests on it, on the phone when a finger lands on it. Passing over a list starts nothing.
- Every page's own list is loaded before anyone presses it, on web, desktop and the phone (Paul, 2026-12-30): once the first screen has settled, one at a time, and only while nothing else is loading. A list read in the last half hour is left alone, and one that failed is left for five minutes. A new page joins `PLACE_READS`, which both apps read ahead from. On web it can't be left out: `SHELL_PAGES` says which list a page opens on, or why it has none.
- A page's list is held for as long as the app is open, so coming back to a page never starts from nothing. The page still reads it again when it is old. Signing out or changing chapter empties it. Search results and what a form starts from are not held this way.
- A council's Recruitment is never loaded ahead, because each read is recorded as someone looking at those people.
- Only reads the page itself would make are started, and only for a place the member has. In a browser that asks to save data, none are.

## Per-Domain Cache Configuration

- Chat messages never go stale on their own, because Realtime keeps them fresh. Any path that can miss a live update must read again itself.
- Requests between chapters come with the list of those conversations. A live `requests` signal on the member's own inbox says only that something about them changed, and the app reads the list again. It never says what, and a decline sends one only to whoever declined, because the sender could tell from it.
- The messages kept on the device for a channel's next open keep their reactions and votes, so nothing grows when the live ones land. The server's newest page replaces them whole. Messages and requests [between chapters](../../behavior/chat/between-chapters.md) are never kept, because they are other chapters' words.
- Realtime's catch-up brings new messages, not the votes, reactions, reply counts or pins changed on kept ones. Both apps keep a channel's messages for hours after the member leaves it, so it opens on them. One left for ten minutes or more is read again behind its rows as it opens.
- A read that returns a signed link goes stale well before the link expires. A press that opens or downloads a file asks for a new link (`staleTime: 0`, or a mutation).

## Cache Invalidation Triggers

- On the phone, returning to the app counts as focus only once the connection monitor has its first answer. The system closes a sleeping app's sockets, so reads sent at the first instant all die together.
- That wait ends on a failure too. Holding it until a success would stop every refresh through a whole outage.
