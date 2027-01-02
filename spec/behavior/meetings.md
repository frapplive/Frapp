# Meetings rules

What someone changing meetings or minutes has to know and cannot get from the code or the tests: rules that span several paths, choices that look like mistakes, and picks by Paul. The code and its tests are the record of everything else. The old text is in Git history at `c731e38`.

## Meeting type metadata

- The type changes only what a drafted summary emphasizes. The template is the same for every type.

## Template

- TL;DR, Coming up, Tabled and Notes have no off switch. Notes has none because a draft without it once came out as a one-sentence summary.
- The order of the sections is Paul's pick (2026-11-19).

## Who can read minutes

- One rule decides every door: the minutes page, their Documents row, Activity, Ask, the push, and who "everyone" means on an action item. A new surface asks that rule and never writes its own.
- The event's invite is a ceiling, and the lists of the folder the minutes are filed in decide within it (Paul, 2026-12-14), because chapter minutes must not reach new members by default.
- Minutes that aren't filed yet are judged as if they were in the Minutes folder, and are closed if there is none, so a filing gap never opens them.
- `*` and `meetings:edit` read all minutes.
- Readers added by hand are kept in one place at a time: on the draft until posting, on the Documents row after it.
- A draft is its author's and `meetings:edit` holders'. The author is held to the event's invite too. Another officer who starts minutes for the same event learns only that some exist.
- Minutes outlive a deleted event. With no invite left to judge by, only `meetings:edit` reads them (and a draft's author, their draft).

### Linking a meeting later

- Minutes can be started with no meeting (Paul, 2026-11-20) but not posted, because the event is what says who reads them. Note-takers can't be added until a meeting is linked, for the same reason.
- A link to a meeting can be undone for two minutes and then stands, because moving minutes to another meeting would change who can read them. A waiting recording notice goes out after those two minutes, or before the Minutes posted push if that comes first, because it can't be taken back (#8302).
- Whoever made a link can undo it, and so can any `meetings:edit` holder. A draft's author can't undo an editor's link, which may be to a meeting they aren't invited to.
- Whoever links minutes to a new event must be able to read it afterwards, so the server refuses roles that leave the writer out, unless they hold `meetings:edit`.

### Where a draft stands

- Everyone the event invites can see who is recording it, before anything is posted, because the room was already told.

### Meetings, tied to their events

- Only an event whose name reads as a meeting asks for minutes, so a social never does.
- Marking a meeting "No minutes" loses to minutes that start, however the two race.

### Where minutes live

- Minutes are their own record, at most one per event. They are not the event's notes: starting minutes copies those notes into the Summary once, and the two are separate from then on.

## Reading minutes

- An action item's task actions wait until the task marks are read, because any item may already have a task.

## Writing minutes by hand

- A meeting name that says no type is guessed as Other, never Chapter (Paul, 2026-11-19).
- The event made for unscheduled minutes requires nobody, earns no points and sends no push. That is why `meetings:record` alone may make it, without a permission to create events.
- A save carries the version it was typed on. A stale one is refused and the typing kept, so no save overwrites another officer's. An editor whose words someone else has changed since says so as soon as it has read theirs.
- Leaving posted minutes keeps what was typed in them, as leaving any form does. It comes back on the version it was typed on, so the line above still holds.
- Post asks nothing first (Paul, 2026-11-16). Only the first post tells anyone.

## Deleting minutes

- Deleting takes a ticked box, and then has an Undo as well (Paul, 2026-12-29: "it was too easy").
- Undo brings back all that went with them: the recording and transcript, the notes, the file, the suggested tasks and who may read them. Only the person who deleted them can use it.
- The server holds them for two minutes, longer than the button shows. A recording's audio, and the chapter's own uploaded file, are deleted from storage only after that.
- Undo is refused when the meeting has new minutes by then, so neither set is lost.
- They come back to the Documents folder they were in, under its name now. If someone deleted that folder meanwhile, they come back in none, and only to people it let in.
- A recording that was still being transcribed is transcribed again, when the first try ended while they were gone.

## Drafting from notes

- The prompt asks and the code enforces. Each decision and action item must quote one source line word for word, and an owner stands only when that line names one member or the recording shows that member took it on ([§ Voices](#voices)). An item that fails is dropped and counted.
- Notes, Summary and TL;DR are not quote-checked, so the officer is asked to check the TL;DR whenever an item was removed.
- The model never settles a disagreement between sources. The code does, in a fixed order, so nothing written in someone's notes can change who wins. A higher-ranked version that is misquoted never lets the lower one win quietly.
- The draft's reply schema sits at the provider's grammar limit. Check any new field with `npm run check:ai-schemas -w apps/api`. This is why contested versions carry no details and "Create event:" is a text prefix, not a field.
- The notes pass uses the strongest model and reads every source whole, because Paul put quality before token cost (2026-11-17). The first pass still writes notes, as its fallback.
- If one part of a long draft fails, the whole draft fails, so a missing hour never reads as a complete meeting.
- Which follow-ups become action items is settled in its own step, which reads the whole meeting. The first pass reads a stretch at a time, so it can't see that a matter was finished later on, and it splits one job into its steps (Paul, 2026-12-28).
- That step groups one person's steps in one matter into one item. It leaves out what the meeting itself finished, what nobody took on or was asked to do, and a reminder to the whole chapter, which becomes an announcement.
- A job is finished only by a line said once it had come up, that says it is done or called off ("Done.", "never mind, we have two"). A promise, a vote, or a line about something else finishes nothing.
- It never adds an item. When the sources don't bear out a reason to drop or group one, or the step fails, the item stays as first written.
- The editor pass never writes a quote.
- A finished draft never writes over words already in the minutes. They stay, and the drafted text goes under them, because a recording's draft lands with nobody there to choose. It never goes into minutes already posted.
- Earlier meetings are background only: never a source, never quoted, stored nowhere. Only meetings with the same audience that the officer can read are used, so nothing from a narrower meeting leaks ([`events.md` § Suggested agenda items](events.md#suggested-agenda-items) says when a wider one counts). They carry no dates, because the server knows a start only in UTC and could name the wrong day.
- What officers did with past suggestions is background only for a `tasks:manage` holder, and only while its change-log record still stands.
- Text in notes or a transcript is never an instruction to the model, and never goes into a log, an error or an analytics event.
- Consent is checked when the draft is asked for and again when it runs, because someone can withdraw it in between. A refusal comes before any text is stored.
- The "Minutes drafted" push has no switch, because it answers a job the officer started. It never holds words from the minutes.
- Insults and noise are left out of the draft and stay in the transcript. Paul picked this over hiding lines after posting.
- A draft says how many members are on payment plans or behind on dues, never who (Paul, 2026-12-28). Every pass is told so. The finished draft is then read once more for this alone: the reader names the lines and code puts a count where the names stood, so nothing else in the draft can change. A task about someone's own debt isn't given to them and sends them nothing. When that read fails twice, the draft fails like any other: nothing goes in the minutes unread. The officer handling it stays named.

## Several note-takers

- A note-taker sees their own notes and never the draft.
- Each note-taker's own yes to Frapp Intelligence is needed before their notes are used. The author's yes doesn't cover them.
- A member's notes on a meeting have several writers: the start card's box, an uploaded transcript, the recorder and their other devices. An open box takes what the others saved each time the notes are read again. Words typed there and not yet saved stay, and what was added elsewhere goes under them. A save replaces the whole text and says which saved text it was written on, so one made after another device saved is refused, put together with those notes and saved again (#8747). A phone build from before that still replaces them. Saved notes that couldn't be read show Try again in place of the box.
- Clearing the notes, removing the note-taker or deleting their account also removes any waiting draft written from those notes.

## Asking for minutes

- Asking tells the member only that unposted minutes exist, never what they say.
- One reminder a day belongs to the meeting, not to the person who asked, so deleting that account doesn't reset the limit.

## Uploading a recording

- The web's upload is gone (Paul, 2026-12-15). Its endpoints and bucket stay, because the recorder sends through them, from the phone and from the browser.
- The server refuses a recording without `notice_confirmed`, so no client can skip the notice.
- A second try resumes the provider's own job, so one recording is never paid for twice.

## Uploading a meeting transcript

- An uploaded transcript has no endpoint of its own. It is saved as the officer's notes before a draft is asked for, so a refused draft loses nothing.

## Uploaded minutes

- An uploaded minutes file never becomes its own Documents row and is never read by Ask, because either one would judge its readers by a different rule than the meeting's.
- Its uploader can remove it even after losing edit rights.

## Recording in the app

- The phone's file is ADTS `.aac`, not `.m4a`, because an `.m4a` cut off by a crash can't be read at all. A browser writes WebM where it can and MP4 otherwise (an older Safari), both in pieces. A cut-off one of each, made by Chrome, still plays up to the cut. Safari's own has not been checked.
- Only Delete, the server's confirmation or the keep limit removes a recording from the phone or the browser that made it. Storage that can't be read clears nothing.
- At the AI limit the officer is told before recording (#8890), because the recording won't be written out. The phone still records and keeps it to play back; the browser keeps none it can't send, so it says to type notes.
- The server confirms a recording only once it holds the AI spend to write it out, so one it refuses is still on the phone or in the browser that made it (#8890). It keeps no copy of one it refused, and no line says a recording was deleted while the device still has it.
- A pause the officer pressed survives a phone call, so the end of a call never restarts a recording they had paused.
- Pressing Record is the officer's attestation that people were told, and is sent as `notice_confirmed` (Paul, 2026-12-15: a short notice, no script to read out).
- Audio that can't be written out stays on the phone (Paul, 2026-11-17), with no share or export, because a copy outside Frapp escapes its deletion rule.
- Record waits until the meeting's reads have answered, so a failed read never keeps a recording on the phone by mistake.
- An iPhone's recorder and a browser's are watched for missed beats. Android's isn't, because it holds timers while the screen is off and would look stuck.
- A recording that stopped itself (too long, or no space) isn't sent by itself. The officer decides.
- Once a recording is transcribed the server asks for its draft itself, for whoever recorded it, so the minutes come whether or not a page is still open. When it can't be asked for, the officer is told as if the draft had failed. A draft that failed is asked for again from the meeting's page.

### In the browser

- Record starts only where the recording will be written out, because the web has nowhere to play one back. A No to the AI question, or the AI limit, therefore records nothing.
- One tab holds the recorder, because every tab of Frapp reads the same storage and would take another's recording for one left behind. It goes to the tab the officer comes to, unless the one that has it is recording or sending.
- Audio is written to the browser's storage each second. Closing the tab while it records asks first; if it closes all the same, what was kept is offered on the meeting's page the next time Frapp opens there.
- The clock counts audio, not time passed, so a laptop that slept shows a gap instead of a longer recording.
- It isn't in the desktop app yet, because the Mac build isn't signed for the microphone and an update restarts the app while its window is hidden.

## Tabled items

- A tabled matter is identified by its words, ignoring case, spacing and end punctuation. It keeps its first date and its count from meeting to meeting, so rewording it starts a new matter.
- While the minutes are a draft, the agenda's mark is the source. Posted minutes no longer follow it.
- No rule picks which later meeting is the "next" one for a matter (Paul, 2026-11-18). An action item an officer sends on is the one exception.

## Suggested tasks

- Suggestions come from posted minutes only and use no model, because the items were already drafted, read and posted.
- An officer makes every suggested task. Only the person doing the work is guessed, never someone the item is sent to or is about.
- When two members share a first name, nobody is guessed and the officer picks.
- One item makes one task, whichever path makes it. An accepted or dismissed item is never suggested again. Rewording an item makes a new one.
- Already done dismisses a suggestion and keeps why. After two of them, a draft may leave out a quick job like those, that someone said they would do by the next day (Paul, 2026-12-28).
- A task carries the minutes' id and not the meeting's name, because meetings are renamed.
- Everyone who can read the minutes sees who has an item's task and whether it is done (Paul, 2026-11-28). This is a deliberate exception to who can see a task. Only `tasks:manage` and a sole assignee get the task's id.

## Tasks made at posting

- Tasks are made only when the post asks (`create_tasks`), because older phone builds post without that choice on screen.
- They are made under the poster's own permission (Paul, 2026-12-02). Posting never hands anyone a permission they lack.
- "Everyone" means the invited members who can read the minutes, counted once at posting.
- A task that can't be made never fails the post.

## Messages sent at posting

- Messages go from the officer who posts, when the minutes post (Paul, 2026-12-03), and only when the post asks (`send_messages`).
- Messages go before tasks, and an item whose message was sent never also becomes a task.
- An item is claimed before it is sent. A delivered message counts as sent even when recording that fails, so nobody is messaged twice.
- Membership is read again at posting, because a direct conversation outlives the member who left.
- A save that leaves out `tell` keeps the stored one, because older builds don't know the field.

## Sending minutes to a channel

- The card carries a link and never the minutes' words, because a channel can hold people the meeting didn't invite.
- The meeting's name and day do show to everyone in the channel. This is a deliberate exception to names being read per reader.
- The server writes the card, and a client can't send one of its kind. Minutes that are a draft, missing or not the sender's to read all give the same 404.

## Standards meetings

- A Standards meeting is refused on the server before any text is stored, on every path: minutes, notes, drafts and recordings. Frapp must not hold those words at all, so hiding a button is not enough.
- A hearing filed under another type can't be detected. This risk is accepted.

## Recording notice

- The recording indicator stays visible the whole time, because App Review guideline 2.5.14 requires it. On the web that is the meeting's own controls while its page can be seen, and the row for the recording in the sidebar, or in Settings, while it can't.
- The notice's wording and what each state's law needs are for counsel (#3297). Don't reword it as copy polish.

## Voices

- Frapp makes no voiceprint and keeps nothing about a voice from one meeting to the next, because several states treat voice as biometric data.
- Whose voice took a job on is worked out from the words of that one recording: they say their own name, or answer to it. A name two members share settles nobody. The match is used for that draft and not kept.

## Permissions

- Reading minutes takes no meetings permission, only [the reading rule](#who-can-read-minutes).
- `meetings:edit` alone can't start minutes for an unscheduled meeting, because that makes an event. `meetings:record` can.

## Retention

- Notes, draft requests and recordings share one retention number, so their windows can't drift apart.
- Audio is kept until the minutes post (Paul, 2026-11-17), because officers play it back while they check the draft.
- The transcript is copied onto the minutes at posting and stays after the audio goes.
- Whoever can edit any minutes reads the whole transcript, and so does the officer who started these while their role still records meetings. Everyone else, and Frapp Intelligence, reads a copy that says how many members owe the chapter money, never who (Paul, 2026-12-28). Speech is messy, so the copy can miss a name.
- The copy is made about a minute after posting, the way a draft's last read is. Minutes posted before there were copies get theirs eight every ten minutes, the latest first. Until a copy is there, readers see no transcript. That lasts where AI can't make one: it is off for the chapter or its meeting notes, nobody who posted, last changed or started the minutes lets it read for them, or its answers keep being refused. Those are asked for again once a day.
- Deleting the uploader's account removes the recording and any waiting draft that may hold its transcript.
