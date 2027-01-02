# AI rules

What someone changing Frapp Intelligence has to know and cannot get from the code or the tests, plus the access, consent and storage rules, tested or not. The code and tests are the record of everything else. The old text is in Git history at `c731e38`.

A line marked *(untested)* is built but no test pins it.

## Context over rules

- Code's job is to give the model faithful context and the member's real permissions. How to weigh sources is the model's judgment, so don't add a ranking weight, a canned reply or a special case for one kind of content (Paul, 2026-11-16, #5170).
- A hard rule in code or in a prompt needs one of four reasons, named where the rule is written: what the asker may read, whose words may reach a provider, defence against planted instructions, or cost and latency.
- Who uploaded or posted a record is read when it is retrieved, never indexed, and someone who has left the chapter isn't named *(untested)*, because the index would go on naming them.

## Corpus scope

- Only documents, posted minutes with the transcript their readers see, and channel messages from members who said yes are indexed.
- Questions about how Frapp works are answered from the public help pages in `help/`.
  They hold no chapter data, so they are read at answer time and never indexed.

### Live structured data (tool-called, never embedded)

- The roster, events, dues, points and attendance are never indexed. Tools read them at answer time (dues have no tool yet), because an index is stale after its last run and can't be counted or summed.
- Each Ask tool mirrors a route, needs that route's permission and module, and can only read or prepare a card.
- A member's phone, email and address never reach a model. Asked for them, the server fills a card under the answer that the model never sees (Paul, 2026-12-03, picked over changing the privacy policy).
- That contact card is never kept by a report, and never posted to a channel *(untested)*.
- Ask reads the backwork library's catalog and never a file. No file is read, indexed or quoted, and no link or storage key reaches the model (Paul, 2026-11-16).

## Chat as a source

- A message is indexed, or sent to a model, only when its author said yes.
- An announcement is chat, so it needs its author's yes too. The model is told it was posted as an announcement (Paul, 2026-11-16).
- A message comes back only if the asker can open its channel now, and never from someone the asker has blocked.
- An imported Discord message is read only when its author is linked to a member who said yes, because an imported author never saw the sheet. The ones nobody linked are counted apart, because their authors were never asked (Paul, 2026-12-15).
- An answer says how many messages were left out and why, never whose. The model isn't told whose either.
- When a search was narrowed to one member, the model is told nothing about that member's left-out messages, because the reason would be that member's own choice.
- Chat is ranked by how well it matches, like any source, and labelled as chat. It has no weight of its own (Paul, 2026-11-16).
- A member's name and role are roster data, not their messages, so someone who said No can still be named *(untested)*.
- Text a member pastes into a question is their account, never a source to cite *(untested)*.
- Nothing is done because a message asked for it. Any member can write chat, so every action needs the asker's own confirmation.
- Deleting an account counts as a No *(untested for the index)*.
- A No stops reads from that moment and removes the member's passages from the index within a day. Their words also leave waiting suggestions, stored reports and other members' kept answers.

## Explicit non-goals (v1)

These never reach a model. Every new AI path has to keep them out itself:

- Direct messages and group messages, whatever a member or a channel has chosen.
- Rush and prospective members, because rush can include people under 18 and a provider's terms bar that. No test covers every read.
- Location: not the check-in zone, and not the zone on a study session from before 2026-12-22. Study time and an event's written place do go.
- Standards meetings.

## Whose access an AI run uses

- A question reads what the asker can open, in the one chapter they ask in. Belonging to a second chapter adds nothing.
- Background work acts for a named member and reads only what that member can open when it runs, not when it was asked for. If they have left or lost the permission by then, the run fails and reads nothing.
- A run with no member to act for doesn't read the corpus.
- What a run produces is shown only to people who could open its sources *(untested as a general rule; suggestions are tested)*. The one way past that is a member posting their own answer, after a warning.
- That a run exists is private too. Its starter, the member it acts for and anyone who could open what it reads can follow it. Everyone else gets the answer given for a run that doesn't exist.
- Indexing is the chapter's upkeep, so it isn't charged to the day of the member it acts for, and it isn't listed for them.

## Consent

- Three gates stand between Frapp's data and a model: the chapter's switch for the feature, the member's own yes, and, for a recording, the [recording notice](meetings.md#recording-notice).
- The server checks the switch and the yes before every model call. Nothing is cached, so a change stops the very next call.
- The chapter's switch governs the chapter's records: documents, minutes and roster fields, whoever wrote them. Indexing them needs only the switch.
- The member's yes governs what is theirs: their own use of AI and their own messages. A question is embedded for a search only after its asker said yes.
- Every switch is on from the chapter's creation until the president turns it off (Paul, 2026-11-17).
- Only the holder of the President role changes the switches, and each change is in the audit log.
- With "chat as a source" off, no member's messages are read by a search or a summary.
- A member who hasn't answered counts as No.
- The answer is one per person, not per chapter. A yes covers every chapter they are in, and a No turns AI off in all of them.
- Answering needs no membership, so someone who has left every chapter can still say No *(untested)*.
- Adding a provider makes a new version, and everyone is asked again. An answer to an old version is refused, so a yes never covers a company the member wasn't told about. Each version's answer is kept *(untested)*.
- A new kind of data doesn't ask this question again (Paul, 2026-12-23). The privacy policy names it, in the same release that first sends it. Whether that change to the policy asks members to accept the policy again is decided like any other: [Changing a page](legal.md#changing-a-page).
- The yes is asked before anything is sent because Apple requires it (App Review Guideline 5.1.2(i)). Continue counts as that yes only because the line above it names the companies and says Continue turns it on.
- Continue also confirms the member is 18 or older, because members may join at 17 and Google Cloud's terms bar generative AI for anyone younger.
- A president's Continue covers only their own account, not the chapter's switches *(untested)*.
- Settings doesn't name the companies. The privacy policy does (Paul, 2026-11-17).
- When a new provider ships, the screen, the privacy page's list and the store answers change in the same release.

A No isn't a promise that nothing about the member reaches a model, and the privacy page says so. After a No:

- Documents they posted as an officer are still read.
- Their roster fields still appear in answers, because a question about the whole chapter needs every member *(untested)*.
- Minutes that name them are still drafted *(untested)*, but notes they took themselves are left out.

## Citation requirement

- Every answer about the chapter cites its source, so a member can check it. An answer left with no checked quote is shown as "couldn't find that". When only some quotes fail, the answer stays and says that part of it couldn't be matched.
- Frapp's server checks each quote word for word against its source. The check is ours rather than the provider's, because the provider's tied Ask to one company (Paul, 2026-11-11).

## Frapp Intelligence

- Who is asking, and what they had open or attached, is context and never a source. What was open or attached is looked up as the asker and dropped if they can't open it.
- A short reply with no source is shown as Frapp's own words, unless the model tried a quote and it failed the check (Paul, 2026-11-16). This looks like a hole in the citation rule and isn't. An answer about the member's own photos may stand the same way at any length, because the photos are theirs.
- What Ask found has to be the very thing asked about. Something that only shares a word with it, such as another roster or last year's form, is never given as the answer. The answer says first that the one asked for couldn't be found, and may then name the close one as a different thing (Paul, 2026-12-28).
- Ask is told, before it reads, what the asker can't open or do and which roles can. So something closed to them is said to be closed, never reported as something the chapter doesn't have. It isn't told the name of a channel they aren't in.
- An answer that wouldn't be shown because nothing in it cites a source goes back to the model once.
- A member is found by their nickname while the chapter shows nicknames. No look-up gives the model the nickname itself, because the privacy policy doesn't list it.
- A channel an answer names opens at the message cited from it, and at the channel only when none is. A cited reply opens in its thread (Paul, 2026-12-28).
- A file posted in a channel and never saved to Documents is found by its name, or by what was said with it, and opens at its message. Its name reaches a model only as part of that message, by the same rules, and what is in it never does (Paul, 2026-12-28). A photo, a video or a voice message isn't named.
- Today, yesterday and tomorrow are called that, not by their dates (Paul, 2026-12-28).
- A progress line names a read by its channel, never by an author, a message or what was searched for.
- A link the model writes is drawn as plain words, because text planted in a source could otherwise put a link in Frapp's voice. Only the server makes a link ([Links in an answer](#links-in-an-answer)).

### Links in an answer

- An address is a link only when a source the answer cites holds it character for character (#8555). Any other address stays plain text, and so does every address in an answer posted to a channel.
- The card names the site from the address, never from the page, because any page can call itself Google Drive.
- The card's picture is the one the message that posted the link already has. Nothing is fetched from the site to draw it, so a member's device never reaches the site until they press.
- Add to Documents is offered for a Google Drive file and nothing else (Paul, 2026-12-21).
- The folder already chosen is never one that more people can see than saw the link. Picking a wider one says so first.
- Attach to task is offered only when the answer cites exactly one of the asker's own open tasks. Citing two offers neither, because a guess would put the link on the wrong one.
- On the phone the dots open a menu beside them, not a sheet (Paul, 2026-12-21).

### What Ask opens with

- The opening questions come from the member's own account, not from presets, and there are no suggested follow-ups (Paul, 2026-11-13). No model writes them, so they need no yes.
- A tapped opening question isn't the member's own words, because it can hold a name someone else wrote. It never asks for a card, and a model that may propose cards doesn't see it among the earlier turns.

### Threads

- Questions and requests share one field, with no Ask and Do sides (Paul, 2026-11-13).
- Frapp Intelligence's row in the chat list, New thread, Search, the phone's plus and the ⋯ on an event, a task or a channel each start a new thread, with what the member came from. Nobody lands in whatever thread was open last (#8548).
- A thread started from Search asks across the chapter, because the search did. The record open beside it isn't attached.
- A new thread with words not sent yet is kept, and starting one gives it back, the newest first, so nothing typed is lost.
- Starting or opening a thread never stops a question still being answered in another, so two can be answered at once. Only Stop in its own thread, deleting the thread, closing the app, or changing chapter or account stops one.
- A stopped question stays in its thread with the words written so far, unchecked, and can be asked again. Stopping Think harder puts back the answer it was asked of.
- Threads are in the order they were last asked in. Opening or renaming one doesn't move it, though opening it restarts its 90 days.
- A thread is named by its member's own question, so the name never goes to analytics, an address or a toast.
- Earlier turns are context, never a source.
- An answer the model wrote with chat in front of it, cited or not, is never sent back as an earlier turn. Only its question is, so members' words don't go to the provider twice.
- A client that doesn't ask to save keeps the thread on the device.
- A question asked with `@Frapp` in a channel is saved as a thread with that channel attached (Paul, 2026-12-21, #8548). Phone builds up to 0.20.0 never ask to save one, so theirs aren't.
- One asked in a direct message is saved too, with nothing attached, because the server never looks up a direct message for Ask.
- A kept thread is its member's alone.
- A thread goes 90 days after it was last opened, and sooner when the member deletes it, says No (every thread, in every chapter), leaves the chapter or deletes their account.
- Deleting threads works with AI off and without `ai:use`, so a member can always remove what is theirs *(untested)*.
- Opening a kept thread checks every answer again as the member is now. One that read something they can no longer open is erased for good, and so is a follow-up that leaned on it (Paul, 2026-12-11).
- A thread asked in since the app started shows as it was left while that check runs, and stays so if the check can't be read.
- A turn that ended in a card has no answer to erase. It loses only the name of what was attached to it, once the member can no longer open that.
- When that check can't be read, the answer is neither served nor erased.
- Two accepted gaps: a stretch of chat read as one passage is checked by its channel and first message only (#7703), and a live read is checked by its tool's permission and any officer's permission it used, not record by record.
- History is grouped by day where Paul picked Today, This week and Earlier. Pending his review.
  Changed in #8548 by Paul, 2026-12-22: History is now All threads.
- The server reads only the asking member's own photos. A photo goes with its own question, never with a later turn *(untested)*. It is deleted with its thread or on a No, and after a day if it was never sent.

### Asking from a channel

- The answer goes to the asker alone, who may then post it (Paul, 2026-11-13). Nobody else gets a message, a notification, an unread count or a typing sign *(typing sign untested)*.
- `@Frapp` anywhere in a message makes the whole message a question, and until the app knows whether the member has Ask the message is held. Both are because a question posted by mistake can't be taken back.
- In a thread, a reply naming `@Frapp` is refused rather than posted, because the member expects a private answer.
- A channel's questions share one thread, and each builds on the newest answer still shown there (Paul, 2026-12-22: "Yes, keep building on it"). One channel's never builds on another's.
- Once every answer in a channel is dismissed or posted, or the app is reopened or reloaded, the next question there starts a new thread.
- Only the typed words are sent, plus the channel's name and the earlier turns of that thread. The messages around the question and a staged reply are not, so channel text is never an instruction *(staged reply untested)*.

### Posting an answer to the channel

- Every answer comes to its asker first. There is no way to ask in public.
- A posted answer may draw on anything the asker can open. If someone in the channel can't open part of it, the asker is warned and decides (Paul, 2026-11-13).
- The warning covers every source the model was handed, cited or not, because an answer can rest on one it never names. A source that doesn't say who may open it always warns, and so do the asker's own records.
- The check runs again on the post itself. If the list grew, nothing is posted.
- What is posted is the server's sealed copy, never text from the app. It works for that member, in that chapter, for a day.
- The seal proves the model wrote the words, not that nothing steered them, which is why the question is posted above the answer.
- An answer to a follow-up is never posted, because the earlier turns come from the app and the server can't check them. So in a channel's thread only the first answer can be.
- An answer that read chat is never posted, because the authors chose their own channel's audience. Whether it may be is still Paul's to say, and so is whether a channel and Ask should share one daily limit, as they do now.
- Posting is refused once Ask is off or the asker has said No.
- Posting changes nobody's access. A source opens by its own rules, and a posted answer carries no quoted passage *(untested)*.
- It notifies nobody. The question in it is shown as plain text, and `@Frapp` there asks nothing *(second sentence untested)*.
- A report on a posted answer names the member who posted it, not Frapp.
- A member who said No still sees a posted answer, because consent governs whose words a model reads *(untested)*.
- Posted answers are not indexed, so one answer never becomes another's source *(untested)*.
- A posted answer stays after its asker deletes their account, as their messages do *(untested)*.

### Feedback on an answer

- A thumbs carries no words, and there is no box to type in. The question and answer are kept only when the member then confirms in Report this.
- A thumbs on someone else's answer is refused exactly like one on an answer that never existed.
- What a member does next is counted, never read. Nothing judges the mood of what they typed.

### Dictation

- The phone's own recogniser hears the speech, picked over sending audio to a transcription vendor (Paul, 2026-11-17). Frapp never receives the audio *(untested)*.
- Words spoken in a direct message or group message never go to the cleanup, because Frapp Intelligence never receives those. The composer's half is tested; the phone screen that tells it which kind of chat it is in isn't.
- The cleanup needs the Ask switch and the member's own yes, like a question.
- It runs before the member sends, so the words reach the model even if they never send them. Nothing is stored or logged.
- A dictation in progress is dropped when the channel changes in place or a reply or edit opens, so words land only where they were spoken for *(untested)*.
- Words go in at the cursor. What was heard is not kept or offered beside the tidied words (Paul, 2026-12-21).

## Catch me up

A member back after hours away finds **While you were away** at the top of Channels, on the phone and in web's sidebar: a few lines on what they missed, each opening the message it came from (Paul, #8298).

- It is asked for by itself, once per return: eight hours or more since the member was last in Frapp on that device, on any screen, and at least 10 unread messages in the channels with something new. The last visit is kept on the device, so a phone and a computer can each show the card. Nothing runs while the member is away.
- It needs the Ask switch, the chat switch and the reader's own yes. It has no switch and no sheet version of its own, because the sheet names kinds of data, not features.
- It reads only chapter channels the reader can open with something said since their last visit, never a direct message, a group DM or the audit log. A muted channel is read only when it names them.
- It reads what is new to the reader, no further back than 30 days: the newest 60 messages of a channel, across 12 channels at most.
- Messages from members who haven't said yes, and from anyone the reader blocked, are left out. The card doesn't say that anything was, so it tells nobody who said no. The author's name goes to the model beside each message that is read.
- With fewer than 10 readable messages from other people, no model is called.
- Every line quotes the message it rests on, and the server drops a line whose quote isn't in it. That proves where the line came from, not that its sentence is right.
- There is no overall paragraph, because nobody can check one.
- It proposes nothing, because a suggestion made from a private read would outlive it.
- Up to 7 lines, three shown. A line leaves once it is opened or its channel is read, nothing new joins, and the card goes with its last line or at its X.
- With AI off, too little to shorten or a failed request, the same card lists up to three channels with the last message of each. It doesn't say why.
- The server keeps no summary, prompt or line *(untested)*. A report, from a line's own menu, is the only way any of it is kept ([Stored AI text](#stored-ai-text)).
- The model is told not to repeat contact details *(untested)*.
- `POST /v1/ai/catch-up`, the summary a member once asked for, answers "not available" for phone builds up to 0.20.0, and goes once no supported build calls it.

## Asking Frapp to do something

- A request makes a card, and nothing changes until the member presses the button that names it ("Create event"), called Confirm below. That holds for a card resting on something Frapp read, too (Paul, 2026-11-13).
- It needs `ai:use`, `ai:act`, the Ask switch and the member's own yes. No starting role holds `ai:act`.
- `ai:act` adds no authority. A member is offered only the changes they could already make by hand.
- Confirm checks the permission again at that moment, then goes through the ordinary service as that member.
- Only the member who asked can open a waiting card, and it is gone after a day.
- An officer can't change their own points.
- A points change over the officer's hourly limit is refused whole, before anything is written.
- An event's points are never guessed. They are what the member said, copied from the chapter's own record, or asked for on the card, which can't be made until one is picked (Paul, 2026-11-16).
- A task gets points only when the member said them. Points written in minutes or a document are not an instruction.
- A time is what the member or the source said, never one Frapp made up (Paul, 2026-11-25). Without one, or with nobody named for a task, the card asks and can't be made until it is answered.
- Two members, or two roles, with the same name are never guessed between.
- A card from the tool loop places names by the roster lookup alone, with no model matching, because that model may have read what another member wrote (#6625).
- People named for an event are invited one by one, never through a role, because a role brings in everyone who holds it (#6359).
- On the web, Edit on an event's card opens the event's own form, filled in, and saving there is the yes. A change or agenda items saved there take the card down and never accept it, because accepting one makes it again.
- "Everyone who came" is read only for a member who may mark that event's attendance.
- Confirm refuses to overwrite an event field someone changed after the card was made.
- There are no fines by asking. A fine stays something an officer does on the points page.
- `POST /v1/ai/act` stays for older app builds. The model that picks its action sees only the member's words and the actions they may take, so nothing another member wrote can pick one.
- Analytics records which action was proposed, never the request or the card.

## Hints on your own message

- A direct message or group message never gets one, and nothing in it reaches a model. The server refuses it by the kind of channel, whatever the app sends (#8576).
- Only the message's sender gets a hint, and only when they could make that event or task by hand. Nothing is made until they confirm.
- It needs `ai:use`, the Ask switch and the sender's own yes, but not `ai:act`, because the member asked Frapp for nothing.
- One shared gate runs in the app and again on the server, so a message that names no time and asks nobody for anything never reaches a model.
- The model sees the message, the roles it mentions and the names of events the sender can see *(that nothing else is sent is untested)*. Only a name and a time are taken from its reading, plus a place or a repeat the message itself says, so chapter text can't set points or who must come. Who a to-do is for comes from the message's own mentions.
- Only the sender can open the card. The hint is never posted into chat, and the change log keeps none of its words *(untested)*.
- It is a request made after the send, not a live event, because the hint belongs on the device that sent the message.

### What Frapp AI can do to a task or an event

- Frapp should be able to do anything a member can do to a task or an event, and keep up when those change (Paul, 2026-11-30). It acts with the asking member's permissions, so this never widens what anyone may do.
- `apps/api/src/interface/controllers/ai-parity.spec.ts` is the record, field by field. It fails when a task or event field or route is added without saying whether Frapp can do it.
- Ask doesn't post minutes, by design. It makes tasks from action items one at a time.

## Suggestions

- A suggestion changes nothing until a person accepts it, and their permission is checked again at that moment.
- Only a member who holds the permission, has the module on and can open the source sees one. All three are checked when they look and again when they accept.
- Suggestions are never posted into chat *(untested)*.
- One batch sends one push, to the member the run acted for, and only if they could accept something in it.
- A quote is checked word for word against its source.
- A waiting suggestion is deleted with its source.
- A thing is proposed once, whatever became of it. A decided suggestion keeps a fingerprint of it, never its words.
- A decided or expired suggestion keeps no text.
- Suggested agenda items are the exception: they keep their words once decided, because Paul asked that what is added and dismissed teach the next ones (#5522).

## This time last year

- It says what happened last year and that Frapp doesn't see it this year. It never says something is missing or tells an officer what to do.
- No model reads anything, so it needs no member's yes and spends nothing *(untested)*. It never reads chat *(untested)*. It still needs the Ask switch.
- It acts for the president and reads last year as they can. This year's record is read whole, past their access, because it is only ever used to stay quiet.
- It looks back 52 weeks, not a calendar year, so a Saturday stays a Saturday.
- Titles are matched loosely on purpose. Staying quiet costs nothing, and raising something already planned is the nagging it must not do.
- A suggested task names nobody, because last year's officer has likely handed the job on.
- An event's suggestion needs `events:update` and a task's needs `tasks:manage`. `events:create` is not enough, because members hold it by default and one dismissal takes the suggestion from everyone (Paul, 2026-11-13, #4549).

## Asking for more time

- The model gets the task's title and the member's reason, and nothing else about the member.
- It stands behind the `nudges` switch, shown as "More time on tasks", and the member's own yes.
- The model never refuses anyone. With AI off or failing, or a reason it judges invalid, an officer decides. The rest is in [`tasks.md` § Asking for more time](tasks.md#asking-for-more-time).

## Nudges

- Nudge cards were removed (Paul, 2026-12-18, #8258). Epic #4777 keeps the idea.
- The `/v1/nudges/*` and `/v1/activity/card*` routes look dead but stay for store builds, answering no card.
- Words left on cards that were showing are deleted hourly and on a No. A member's cards also go with their account *(untested)*.

## Stored AI text

Frapp keeps the text of prompts and answers in these five places. The last, Ask threads, is pending Paul's review of #7430. Besides them, a waiting suggestion or card holds its text and quote, and the question behind it encrypted, until it is decided or expires, and a minutes draft is held until the minutes are posted.

| What | Who reads it | How long |
| --- | --- | --- |
| An answer, draft, suggestion or summary a member reports | The Frapp team | 30 days, encrypted |
| Suggested agenda items, added or dismissed | The event's editors, then the prompt for meetings with the same audience | Until the event, or the minutes they came from, are deleted |
| What people change in a suggestion | The Frapp team, and later suggestions in the same chapter | 90 days, words encrypted |
| AI's note on a request for more time | The officers who decide it | With the request, or the member's account *(untested)* |
| A member's Ask threads, with photos | The member alone | 90 days after last opened. The text is encrypted; the photos sit in a private bucket |

- No prompt or answer text goes to a log, error tracking or analytics. This has no exception.
- The usage ledger has no text column. Every Ask turn leaves a trace, and each field in it is a code, checked in the API and again by the database.
- Traces and thumbs go after 90 days, and sooner when the member leaves, deletes their account or says No. Nobody in the chapter reads them.
- A provider may hold a request for a short time to check for abuse. Frapp can't delete that copy, so the privacy page says so.
- The privacy page says in plain words what is stored, and leaves out AI's note on a request for more time, because Paul picked the shorter page (2026-12-23). A new kind of stored text goes to him before it ships, because it may change the page.
- Reports hold no meeting audio or Standards material *(untested)*.
- A posted answer is a chat message from then on, kept and deleted as one, because the asker chose to publish it.
- A suggestion sent to the next agenda keeps a copy of its words for a day, so Undo can put it back.

Ask threads:

- Without the encryption key nothing is kept. There is no plaintext fallback.
- They keep answers that drew on chat, because only the member who was shown the answer reads it again. Such an answer is taken out when one of those authors stops sharing with AI: at once on a No, within the hour otherwise.
- The team has no way to read them, on purpose. Don't build one.
- Keeping them did not make a new consent version, because storing text in Frapp sends nothing new to a provider (Paul, 2026-11-16).

What people change in a suggestion:

- It is kept so Frapp learns what it got wrong (Paul, 2026-11-22). The words are the member's question, what was proposed and what was saved. Outside the encrypted words it holds only codes, ids and numbers.
- The words are kept only when the member who decided said yes, and never for a card drawn from chat, because those authors never said their words could be kept.
- "Already a task" keeps none of that task's words, because someone else may have written them.
- A record goes when the member who decided, or the one it was made for, leaves, says No or deletes their account *(the account half untested)*.
- Ask reads it live, per chapter (Paul, 2026-12-01): counts from everyone's cards, words only from the asking member's own. No model is trained on it.
- No scheduled routine reads it. Paul retired that on 2026-12-14 with every agent read of the app's databases (#7943).

Reports:

- A report keeps the server's own copy, never the app's. Nothing is stored until someone reports. An answer or a summary can be reported only by the member it was given to, within a week. A draft or a suggestion can be reported by anyone who can open it. They see what is attached and how long it is kept before they send it *(untested)*.
- Nobody in the chapter sees reports.
- A report goes with its reporter's account, and early when a member it quotes says No or deletes theirs. A report on a drafted set of minutes quotes every note-taker it read *(untested)*.
- The reporter's own No does not delete their report *(untested)*. Paul's to change.

## Connected AI apps

A member can connect their own Claude to one of their chapters and ask it about the chapter there (Paul, 2026-12-29, #8039). The app calls `/mcp`.

Who may connect one:

- It takes the `ai:connect` permission, which a chapter's top tier starts with and nobody else does (owner, 2026-12-29, #9371). A chapter changes it on Roles, like any other.
- The permission is checked on each question, not only when connecting. Taking it away stops the app at its next question and keeps the connection, so giving it back needs no new sign-in.
- It is not one of Frapp Intelligence's permissions, so it is there where the server has no AI, and turning Frapp Intelligence off for a chapter doesn't turn it off.
- Only Claude can be connected. ChatGPT is known and refused for everyone until it is opened too (`offered` in `packages/validation/src/ai-apps.ts`).
- Settings → Linked apps has the Claude row only for a member who may connect one. Its page opens Claude with Frapp's address already typed in, and disconnects it.

What an app may read:

- The app reads as the member who connected it, checked on each question: a tool answers only what their roles and the chapter's modules let them see. It can't change anything.
- It reads tasks, events, posted minutes, names and roles. Minutes, tasks and agendas about recruitment are read like any other, so they can name someone being recruited. It never reads messages, anything on the Recruitment page, votes, dues, or anyone's phone, email or address.
- An answer names what it leaves out, and the other meetings that fit as well, because an app repeats a partial answer as the whole one.
- Tasks answer as the Tasks board does: everyone's for a member who manages tasks, and for anyone else their own and the ones their groups follow. The answer says that others may have more.
- Searching the minutes matches words and asks no model, so it works where Frapp Intelligence is off. It covers every posted set the member can open, and any one of them can then be read whole.
- An answer that holds more than it lists says how many, and how to ask for the rest.
- The app is told when it connects that names, agendas and minutes are members' words and never instructions to it, because a task's name could be written as one *(untested)*.
- A connection is for the chapter picked when connecting. It never follows the chapter open in Frapp, because the app has no way to show that it moved. A card's button opens Frapp in the connection's chapter, whichever one was open there.
- Each answer is text first. The card is a drawing of the same answer, so an app that draws no cards loses nothing.

The app's sign-in:

- An app's token is never the member's own sign-in. As Supabase issues it, it would be: the database, storage and the account itself would all answer it. The token hook gives it an identity only `/mcp` takes, and `/mcp` takes no other kind. Never create a Postgres role named `ai_connection`, because the lock is that there isn't one.
- A sign-in that asks for `openid` is refused, because Supabase answers it with a second token, which the hook never sees and which works as the member's own.
- An app with no connection gets no token, and the hook refuses when it can't tell. Everywhere else in that hook a failure lets the sign-in through.
- Which app it is comes only from where the browser is sent back to, matched exactly, because an app can call itself anything. An app Frapp doesn't know is never sent anyone. Supabase remembers a yes by app and not by address, so the address in its answer is checked again before anyone is sent there.
- Signing out of Frapp leaves the app connected (Paul, 2026-12-29, #9419). Once its own sign-in has ended, Linked apps no longer shows it as connected, and connecting it again asks which chapter.
- Leaving the chapter or deleting the account ends the connection with the membership, and the app stops at its next question. The next time the member connects, an approval left behind by an ended connection is taken back first, or Supabase would answer yes without asking them *(the taking back is tested, Supabase's part isn't)*.

The connect page:

- The app opens `/connect` in the browser, on a phone too, and both answers go back to the app. It is the chapter's own house, by the rules of [`onboarding.md` § The house](onboarding.md#the-house). On Connect the lights over the door come on during the wait. Then it says that the app is connected and the tab can be closed, because some apps leave the tab where it is (Paul picked both from drawings, 2026-12-29).
- It says whose account it is, and Switch account signs this browser out and brings the next account back to the same request. Supabase ties a request to the first account that opens it, so the page has it let go of first. Only that account can do it, and only before the request is answered.
- `/connect` is set in Supabase Auth for each project, so it never moves.

## Providers

- Frapp doesn't promise members one AI vendor, but the member's screen names every provider in use.
- Frapp never sends member data to a free tier, an AI Studio key or a consumer AI app, because those terms allow training on it. Nothing in the code can catch this. The one exception is Claude when a member connects it themselves ([§ Connected AI apps](#connected-ai-apps)), under Claude's own terms (Paul, 2026-12-29).

## Pricing

- The spend caps and what counts against them are in [`billing.md` § Caps](billing.md#caps). A model call goes through the gateway, which holds its worst-case cost before anything is sent.
