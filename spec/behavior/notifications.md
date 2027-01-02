# Notification rules

What someone changing a push, the notification list or a notification setting has to know and can't get from the code or its tests: rules that several senders and both apps share, and choices that look wrong but were made on purpose. The code and its tests are the record of the rest. The old text is in Git history at `c731e38`.

## Decoupled Architecture
- Every notification goes through `NotificationService`. A sender names what happened, and that service alone applies settings, quiet hours, tokens and the text clean-up, so one rule covers every push.
- The caller picks the audience and drops blocked members. The service does neither.

## Delivery Flow
- An URGENT notification ignores the member's category switch, for the row in the list as well as the push, because muting a chapter emergency would leave no trace of it anywhere.
- A category switch is read only for a category that has a switch today. A stored row for `chat` is ignored, because that switch is gone and a member muted by it would have no way back.
- The list row is the notification, and the push is best effort. Once the row is written nothing may throw, because a caller that retries would write a second row.
- The list shows only the open chapter. Settings are the exception: they name a chapter and check membership themselves, because a member may change another chapter's switches without opening it.
- Remove a push token only when Expo or a receipt says that device is gone, and only if the phone hasn't registered it again since. Every other error is temporary or isn't about the token.
- A read marks only rows written before the request began, because a later row is about something the member hasn't seen.
- The realtime ping carries no row data and tells the app to fetch the list. Don't replace it with table changes, because that would need a policy letting clients read the table.
- A list that can't read the member's blocks fails. It never shows the unfiltered rows, because a blocked person's words would come back.
- There is no web push, by choice. The web app shows the list.

### The desktop app
- The desktop app gets no push. It raises a notification from each new row in the list, so the member's settings already hold. It never decides for itself what to mute, and it reads `data.quieted` to stay silent in quiet hours.
- It also reads the list every minute while a realtime connection is down, and every five while both are up (#8804), because a hidden window can lose its connection and a missed ping isn't sent again.
- A hidden page doesn't count as reading a channel, so the phone still gets the push (2026-11-24). A visible window partly behind another still counts.

### The in-app list
- Opening a place reads the notices about what it lists, and opening one thing (an event, a task, a prospect, a set of minutes) reads the notices about that thing alone. A form reads none. An ask to join a council is read by the list of who asked alone, once it has loaded over the Directory's members (#9332). The server holds that too, since an older build reads every `members` notice when the Directory opens, and lists who asked under Invited.
- Opening an entry reads every row it stands for, not only the newest. The channel's own read never clears a thread's rows, and can't run once the member has lost the channel.
- Clearing an entry deletes its rows, and the server also deletes that conversation's older rows. Otherwise the entry would come back with rows the app hadn't loaded. Rows that mention the member stay, because each is its own entry.
- The app icon's number differs from the list's unread count on purpose (see Badge Count).
- A row about a conversation between chapters shows only while its reader still has a place there, because the row holds the message's words and an officer whose term ended may no longer read them. One about a request shows only while the request waits for them, so an answered one leaves nothing that opens on nothing.

### A row that carries its action
- Whether an ask still waits is read from the hours entry or the excuse each time, never stored on the row, because half a dozen places can answer it.
- `action` says where the ask stands, not that this reader may answer it. The two `PATCH` routes decide that.
- If the state can't be read, the list is served without buttons, because the row still opens the place where the ask is answered.

## Deep Linking
- Every push carries its `chapterId`, because a phone's token belongs to the person, not to a chapter.
- A tap on another chapter's push switches to that chapter first, and only then marks the row read and opens it (Paul, 2026-11-09). A refused switch marks nothing and opens the list.
- A target that a phone doesn't know, or that lacks its id, opens the list. It never guesses.
- A vote on bids opens from its notice even for a member with no Recruitment, because a chapter can let a role vote that can't open Recruitment (#7674).
- A billing notice opens Plan and billing, which is in Settings, so no place gates it (#8877).
- On a row that opens chat, `senderId` is the person whose message or reaction it is, because the list hides the row when that person is blocked. Name anyone else on such a row under another key, as the join row does with `memberUserId`.

## Priority Levels
- URGENT is for announcements and the chapter's own subscription. It is the one priority a member can't silence, so nothing routine may use it.

## Quiet Hours
- Quiet hours follow the member across chapters.
- A fixed offset such as `-05:00` is refused as a time zone, because it ignores daylight saving and would be an hour out for most of the year.
- Only the server judges whether a time zone is valid. A phone's zone list can be older, so an app never checks or repairs a stored zone it merely doesn't recognise.
- A stored zone that can't be used is read as UTC and never stops a delivery. A quiet window at the wrong hours costs less than a lost notification.
- Clearing the zone alone doesn't turn quiet hours off. Clearing the start and end does.
- A blank setting clears it, and is never an error, because an error would lose the member's other changes in the same save.

## Do Not Disturb
- Do Not Disturb silences every push that isn't URGENT, not only chat (Shawn, 2026-11-09, pending Paul).
- It is quiet hours switched on now, and either one silences. The row is still written and counts still move.
- An end time is checked when it is read. Nothing rewrites the row when it passes.

## Preference sync
- A save writes only the settings it names, because two devices can save at once and one must not undo the other.
- The categories are one shared list, because nothing in the database checks the name and a misspelled one would silence nothing, forever.
- Announcements have no switch, because everything in that category is URGENT and the switch would do nothing. Add one only once a routine announcement can be told from an emergency (#1323).
- Show a switch only to members who would be sent that push.
- A report about a chat message never shares a category with a switch, because the officer it is for must not be able to silence it by accident.
- Web refuses a change while offline, because it has nowhere to keep one. The phone keeps it and tries again.

## Notification Grouping
- Every chat message pushes with its own text, and nothing collapses a quick burst (Paul, 2026-12-06). Every one also alerts, with no alert-once and no throttle (Paul, 2026-12-10). A member who finds a channel noisy turns it down.
- Android gets a push without a visible title only when that build says it draws chat pushes itself, because any other build would show nothing in the background.
- No collapse id is sent. Stacking is the phone's own drawing.

## Badge Count
- The app icon counts what is addressed to the member: mentions, direct messages and the other notifications. A channel that is only busy adds nothing (Paul, 2026-11-07).
- Never set a badge of 0 on Android, because the library answers it by clearing every notification in the tray.
- Chat rows are left out of the notification half of the sum, because the channel counts already hold them. A reaction row stays in, because no unread message stands behind it.

## Per-Channel Mute
- A mention, or a reply to the member's own message, still pushes from a muted channel.
- The server works out the level the apps show, with the push worker's own function. A second copy in an app would drift and tell a member they are muted when they aren't.
- The answer is built from the channels the member can read, not from their stored rows, because a row outlives access and would name a channel they have lost.
- When the level isn't known, the control says so and stays off. It never shows a likely default.

## Chat notification preferences
- Chat levels follow the channel's own setting, then the kind of message, then the member's chapter-wide level, then the default.
- An officer sets a channel's default, and a member's own choice always beats it (Paul, 2026-09-29).
- In a direct message, a setting for a kind of message can only make it louder. Otherwise turning down `#general` would silence every direct message.
- The push worker is the only thing that sends chat pushes. A second sender once pushed announcements twice and ignored muted direct messages.
- The announcements channel decides an announcement push, its title, its priority and its category together. Neither the message's kind nor a thread reply under an announcement makes one.
- Presence quiets a push for whoever has the channel on screen, its timeline or one of its threads, but never an announcement, a council's to its chapters included, because presence comes from the reader's own app and could be forged to silence one. A conversation kept under something else, a hidden tab and a closed phone app leave presence, so their pushes go out.

### Write paths
- Each kind of preference row needs its own plain unique index, because PostgREST can't target the shared index, which is on an expression. Without it every save fails at runtime while the build stays green.
- The day's sign-ups card (`rush_signups`) never pushes, because each sign-up already sent its own push.
- A setting for `imported`, `loading`, `ask_answer` or `rush_signups` messages is refused, because it would either do nothing or push placeholder text. Clearing one is still allowed, so an old row can always be removed.
- The settings read for kinds reports only what the member set, because a kind has no single default to show and saving a shown default would create an override.

### Chapter-wide chat level
- Every member starts on Every message (Paul, 2026-11-30). It never turns on a channel an officer muted for everyone.
- Mentions and DMs only can lower a channel but never raise one.
- The wire value `all` means "each channel's default" and `every` means every message. The odd names stay, because phone builds already shipped send `all`.
- If a member's settings can't be read, use each channel's default for that message. Reading "no setting" as Every message would push to a whole chapter because of one failed read.
- There is no Off, because one switch that silences mentions and direct messages is how a member misses the one that mattered (Paul, 2026-11-06). Quiet hours do that job.
- The server works out when a timed mute ends, so a phone with a wrong clock still mutes for the time picked.

## Reactions to your messages
- The first reaction pushes and the rest fold into its row for ten minutes (Paul, 2026-12-10). Folding updates the row, so the desktop app stays quiet too.

## What a push says
- The title is the thing itself, such as the event's name, never a category like "New event".
- When a person's action is the news, the title names the person and the action.
- Between chapters, the title also names the sender's chapter and the council, because every council has channels of the same names. In a direct conversation, and in a group nobody has named, it is the sender and their chapter alone.
- One between chapters goes only to a phone whose app says, each time it registers, that it can open that kind of conversation. A council's channels, direct conversations, requests and groups are four answers, and no answer is a no, because a tap would otherwise open Chat on nothing.
- A request between chapters is "Sent you a request" and its yes is "Accepted your request", each titled with the person and their chapter. The words of the request are never in it ([why](chat/between-chapters.md#requests)). Chat has no switch of its own, so quiet hours, Do Not Disturb and the phone's own setting are what hold one back.
- The body is facts, most important first, joined by `·`. It never tells the reader what to do (Paul, 2026-11-20: "stop narrating like directions").
- The one exception goes to whoever newly gets a role that has [an email](rbac.md#a-roles-email): "You're now President", then "Change president@example.com's password". The last officer knows that password, and Frapp can't change it. It opens the role's page for someone who manages roles and their own Profile for anyone else, who sees the address only here. Being given any other role sends nothing.
- A task push says it is a task in the first words of its body (Paul, 2026-12-15), because a task's name alone read as a mystery.
- Dates are written out in full.
- Times are in the reader's own zone. When that zone is a guess, the time carries the zone's name, so a guess never passes for their clock.
- "Required" means what attendance will enforce for that reader.
- Nobody is told about their own action. An event Frapp made from a Find a time is the exception for whoever posted it, because it was made while they were away (#9181).
- A notice about a vote on bids names no prospect and never says how a vote went, because only some of the chapter may see a result ([`rush.md` § Voting on bids](rush.md#voting-on-bids)).
- An edit to an event is announced only when its time or place really changes, because the apps send the whole event back on every save.
- Every sender writes its own title and body. The provider's fallback text is a safety net and is reported when it is used.

## Daily Task Reminders
- They go out in each member's own morning, so the sweep runs every hour and not once a day.

## Pre-Event Reminders
- The push says how long is really left, not the planned 30 minutes, because a late tick would otherwise make someone miss a required check-in.
- There is no catch-up. If every tick in the window is missed, the reminder is dropped, because "starting soon" about something already started is worse than nothing.
- Claim the reminder before working out who gets it, so two servers can't both send it. Moving the event releases the claim, so the new time is reminded again.
