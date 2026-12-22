# AI Features

Frapp's AI features (Q&A, summarization, drafting, suggestions) answer from the chapter's own sources and cite every answer.
The chapter's records come first: minutes and chapter documents.
Chat in chapter channels is also a source, announcements included, for members who agreed to it.

> **Changed 2026-11-16 (Paul, [#4915](https://github.com/pdcarlson/Frapp/issues/4915)).**
> This file called a top-level `#announcements` post an official source, ranked with documents and minutes and read without its author's yes.
> The code never did that: it indexed announcements as chat, under chat consent.
> Paul decided the code's way is right. An announcement is chat, and the model is told it was posted as an announcement, by whom and when, so it can weigh it ([Context over rules](#context-over-rules)).
> In his words: "the AI should take into consideration the context in which a message exists … context is king, right? we shouldn't need to hardcode scenarios such as this."

> **Changed 2026-11-11 (Paul, [ADR-28](../architecture/adr/adr-28.md) decision 5).**
> This file used to say the chapter chat is not part of the AI corpus in v1, trading cross-conversation synthesis for confidence in every answer.
> Paul reversed that: chat carries much of a chapter's context, so it is in, with a per-member choice.
> The confidence concern is kept by the rules in [Chat as a source](#chat-as-a-source): chat ranks below official sources, is cited as chat, and can never trigger an action.
> _(2026-11-16, #5179: chat no longer ranks below official sources; it is labelled as chat and the model weighs it.)_

How the pieces are meant to fit is [`spec/architecture/README.md`](../architecture/README.md) §13 and ADR-28.

## Context over rules

Ask's job is judgment, and the pipeline's job is to give the model rich, faithful context and the member's real permissions (Paul, 2026-11-16, [#5170](https://github.com/pdcarlson/Frapp/issues/5170)).
A source tells the model what it is: a document's title, type, folder, who uploaded it and its date; a meeting's minutes and who posted them; a live record read just now; or a channel message with its author, the roles they hold, when it was sent, and whether it was posted as an announcement, is a reply in a thread, or was imported from Discord.
Who uploaded or posted a record is read when it is retrieved, never indexed, and someone who has left the chapter isn't named ([#5180](https://github.com/frapplive/Frapp/issues/5180)).
The event tools work the same way (#5180): when the name the model gave fits several different events, such as "Spring formal" and "Formal dinner" for "formal", `open_event` and `event_attendance` list them, each with its day, for the model to choose from or ask about, instead of code taking the nearest; one event repeating (one series, or names that differ only in their dates) still opens its nearest date and names the others. When the `events` tool's words match nothing in range, it lists the whole range with a note saying so.
The prompt then says in a sentence or two how to weigh sources.
Code doesn't decide that in advance with ranking weights, canned replies, or special cases for one kind of content.

A hard rule in code or in a prompt needs one of four reasons, named where the rule is written:

- **Access:** what the asker may read ([Whose access an AI run uses](#whose-access-an-ai-run-uses)).
- **Consent:** whose words may reach a provider ([Consent](#consent)).
- **Prompt-injection defence:** [`ai-prompt-injection.md`](../../docs/security/ai-prompt-injection.md) C1 to C8.
- **Cost and latency budgets:** the loop's rounds, calls, read time and result size, and the spend caps.

Anything else is context plus a short instruction.
A reviewer can point a new rule at this section.
Paul's audit of the rules that existed when this was written, with a verdict for each, is linked from #5170.

## Corpus scope

The AI surface reads from these sources, and only these sources.
They divide into two access paths: **documents are retrieved** from an index, and **live structured data is read through tool calls**.

### Indexed corpus (retrieved)

Prose, embedded once and re-embedded when its source is edited:

| Source                          | Notes                                                                                                                                                                                                                               |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Meeting minutes and transcripts | Stored with `meeting_type` metadata so the summarizer can vary tone (see [`meetings.md`](meetings.md)).                                                                                                                             |
| Uploaded chapter documents      | Bylaws, policies, calendars, spreadsheets and slide decks from Chapter Docs ([`chapter-docs.md`](chapter-docs.md)); which formats are read: [architecture § What is built](../architecture/README.md#what-is-built-2026-11-12-720). |
| Channel messages                | Messages in chapter channels, from members who agreed, announcements included. Ranked by how well they match, like the rows above (#5179). Rules: [Chat as a source](#chat-as-a-source).                                            |

### Live structured data (tool-called, never embedded)

Officer roster, events, dues amounts, points balances and attendance are **not indexed**.
The model reads them at answer time by calling the same permission-guarded API endpoints the rest of the product uses, and the result is injected into the answer as a tool result.

A member's contact details (phone, email, address) are never returned to a model.
(Changed 2026-11-11 with [Consent](#consent): this paragraph used to list contacts among the fields a model reads.
The privacy policy's Frapp Intelligence paragraph promises no contact details are sent, so the tools don't return them.
An answer can still say who holds a role and link to their profile.)
Asked for someone's email or phone, or how to reach them, Ask still answers (Paul, 2026-12-03, picked over changing the privacy policy): the `member_contact` read puts a contact card under the answer, with the member's email and phone as their profile shows them to anyone with `members:view`, each with the profile's copy glyph.
The server fills the card from the read and the model never sees it: the read hands the model no source, only a note that the card is shown, and the model writes one sentence naming whose it is.
When nothing the model wrote stands, the card comes with "Here's how to reach @Name." in Frapp's own words.
A card is never kept by diagnostics or a report, and is never posted to a channel.

Who came to one event (`event_attendance`) is offered to an `events:update` holder and to a holder of `events:view_attendance`, the officers and chairs (#6068, [`events.md` § Who came](events.md#who-came)). It reads through the same service call as the app's attendance list, so an officer or chair can ask who came to any event they can see, and never reads anyone's excuse reason.

This is a deliberate correction to an earlier design that materialized structured data into the embedding corpus via a "facts" view.
Embedding mutable rows has two failure modes an index cannot fix: an answer is only ever correct as of the last reindex, and an embedded row cannot be aggregated ("how many members are behind on dues?" is a query, not a similarity match).
Reading through tools makes structured answers correct at the moment they are given, and it inherits the caller's permissions for free rather than reimplementing them at the index layer.

It also follows directly from the non-goal below: structured data already _is_ canon, so the AI should query canon rather than keep a stale copy of it.

**The backwork catalog, never a backwork file** (Paul, 2026-11-16, [#5209](https://github.com/frapplive/Frapp/issues/5209)).
Ask's `find_backwork` tool reads the [backwork](backwork.md) library's catalog: each file's title, course and the course's name, department, professor, type and number, semester and year, kind of copy, and whether names are blacked out.
It answers "do we have old CSCI 1200 midterms?" and "how much do we have for CSCI?", and each file it finds is a source the member taps to download, through `GET /v1/backwork/:id`'s signed link fetched at that moment, so no link is ever in an answer or its trace.
It never reads, indexes or quotes a file's contents, and no backwork file is in the [indexed corpus](#indexed-corpus-retrieved).
It is offered only to a member who may browse the library (`backwork:upload` or `backwork:admin`) in a chapter with backwork on, like every `/v1/backwork` route.
An answer built on it warns before it is posted to a channel, because not everyone there may open the library.
The AI that reads redacted pages to fill in upload fields ([#5233](https://github.com/frapplive/Frapp/issues/5233), 2026-11-16) is a separate system with its own rule, not this one: [`backwork.md`](backwork.md) § AI Fill.

**A chapter document by its name** ([#6666](https://github.com/frapplive/Frapp/issues/6666), 2026-12-03).
The index holds only the files Frapp could read ([what it reads](../architecture/README.md#13-ai-corpus-architecture-v1)), so a search of the index alone told a member that a file they had just uploaded did not exist.
Ask's `find_documents` tool looks a file up by the words of its title (a word anywhere in the title, as Documents' list lookup matches; not the typo-tolerant search box, nor a folder or description), or lists the newest when no name is given, and can keep to one format (PDF, Word, spreadsheet, slides, image; a Google Doc or Slides deck copied from Drive is stored as a PDF and counts as either).
For each file it gives the model the file's name, format, type, folder and upload date, and whether Frapp holds its text: a file Frapp can read is then read with `read_document`, and one it cannot is named as there, with Ask saying it can't read what is in it.
It lists only the files the asker can open in Documents, is offered with Documents' own permission and module, and an answer built on it is open to the same members as the files it names.

> **The mobile s17 mock that flattened this split is gone** (2026-11-12, #4415).
> Until then `apps/mobile/lib/ask/corpus.ts` answered from one keyword table that mixed events and dues amounts in with indexed prose, behind a build flag (`EXPO_PUBLIC_ASK_ENABLED`), so the screen could be reviewed before any API existed.
> This note said a real implementation MUST NOT copy that shape and that the table was to be deleted, not extended.
> It was deleted: the phone's Ask calls the same route web's does, and the two access paths above are the only ones.

## Chat as a source

Messages in chapter channels are part of the corpus: general, committee, role-gated and topic channels alike.
An announcement is a channel message like any other, under the rules below (Paul, 2026-11-16, [#4915](https://github.com/pdcarlson/Frapp/issues/4915)).
It is indexed with the conversation around it, ranked as chat, and read only when its author said yes.
Its line tells the model it was posted as an announcement and by whom, so the model can weigh an officer's notice over the talk about it.
That is the model's judgment, given the context, not a ranking rule.

- **Only from members who said yes.**
  A message is indexed, and sent to a model, only when its author accepted the member sheet in [Consent](#consent).
  Everyone else's messages are left out of the index and out of every model input.
- **Answers say what was left out.**
  When an answer or summary draws on a channel or thread that holds left-out messages, it says so in plain words, for example "4 messages from members who haven't turned on Frapp Intelligence aren't included" (that covers a member who said no and one who never answered).
  Messages imported from Discord whose author nobody linked are counted apart, because those authors were never asked: "2 messages imported from Discord aren't included because their authors haven't linked Discord" (#8000; Paul, 2026-12-15, kept the rule and fixed the words).
  It never says who.
  Each reason is its own note under the answer.
  Ask's chat tools also tell the model how many messages they could not read, which kind, and on which days, never whose or what they say, so it answers "there are messages that day I can't read" rather than "nothing was posted" (#8000).
  A search narrowed to one member tells the model nothing of that member's left-out messages, since the reason would be their own choice; the count still reaches the note under the answer.
  Text a member pastes into their question is their account, never a source: Ask doesn't answer from it or cite it, says plainly when it can't find it in what it may read and why, and never brushes it off as unconfirmed or as the member's own words.
- **A member's name is not their messages.**
  Name, role and tags are roster data, read through tools.
  A mention of an opted-out member in someone else's message still resolves.
- **Answers follow the asker's access.**
  Retrieval returns a message only if the asker could open its channel.
  A private or role-gated channel never leaks through an answer.
- **A block holds.**
  An answer never quotes or cites a member the asker has blocked, as the timeline, search and reply quotes already don't ([`chat/README.md` § What a block does and does not hide](chat/README.md#block)).
- **Chat is labelled and cited as chat.**
  It is ranked by how well it matches, like any other source: its score used to be halved and the record always put first, and Paul removed both on 2026-11-16 ([#5179](https://github.com/pdcarlson/Frapp/issues/5179)), since each line now says what it is and the model weighs it.
  Each line says who wrote it and how: posted as an announcement, a reply in a thread, or imported from Discord. Through Ask's tools it also says when, and the roles the author holds.
  The citation names the channel, the date and the author, and links to the message.
  When chat disagrees with a bylaw, minutes or an announcement, the answer shows both, as [Citation requirement](#citation-requirement) says for any conflict.
- **Chat never triggers an action.**
  Any member can write chat, so it is the easiest place to plant an instruction.
  Nothing is done because a message asked for it, and every action needs the asker's own confirmation.
- **Imported Discord messages count only for linked members who said yes.**
  An imported author never saw a sheet.
  Their messages are included only when the author is linked to a Frapp member ([`chat/README.md` § Linking a member's Discord history](chat/README.md#linking-a-members-discord-history), #2878) and that member said yes.
- **Edits, deletes and changes of mind are followed.**
  An edited message is re-indexed and a deleted one is dropped.
  A member who turns the choice off stops being read from that moment, and their message embeddings are purged within a day.
  Their words also leave what was made from them: a waiting suggestion loses its quote of them, and a stored report that quotes them is deleted early ([Stored AI text](#stored-ai-text)).
  Deleting an account counts as turning it off.

## Explicit non-goals (v1)

- **DMs are excluded.**
  Direct messages and group DMs are never part of the AI corpus, whatever a channel or a member has chosen.
- **No "Canon" data model.**
  Structured chapter data already serves as canon (the dues amount is a field; the officer roster is a table); the AI defers to it by querying it through tools.
  No additional "chapter facts" surface — and no materialized copy of it in the index — is introduced in v1.
- **No rush or prospective-member data reaches a model.**
  Rush can include people under 18, and a provider's terms bar that ([ADR-28](../architecture/adr/adr-28.md)).
- **No location reaches a model.**
  Study-hours location is never an input.
- **Standards meetings never reach a model.**
  See [`meetings.md`](meetings.md#standards-meetings).

## Whose access an AI run uses

- **A question uses the asker's access, in one chapter.**
  That is the chapter the asker is in when they ask.
  Belonging to a second chapter adds nothing to the answer.
- **Background work acts for a named member.**
  Drafting minutes acts for the officer who started it; the earlier minutes it reads for background are only ones that officer may read and whose meeting invited the same people as tonight's ([`meetings.md` § Drafting from notes](meetings.md#drafting-from-notes), #5477).
  A scheduled feature acts for the officer who turned it on or who will receive its result.
  The run reads only what that member can open at the moment it runs (one exception, which shows nobody anything: [This time last year](#this-time-last-year) reads this year's whole record to decide what to stay quiet about).
  A run with no member to act for does not read the corpus.
- **What a run produces is shown only to people who could open its sources.**
  A suggestion drawn from an Exec meeting or a role-gated channel is listed only for officers who can open that meeting or channel.
  - Changed in #4713 by pdcarlson, 2026-11-13, on Paul's decision of that day: one exception, made by the asker and never by a run.
    A member may post their own Ask answer to a channel after being told what not everyone there can open ([Posting an answer to the channel](#posting-an-answer-to-the-channel)).
- **So is the fact that a run exists.**
  The member who started a run and the member it acts for can follow its progress ("Drafting minutes") and see how it ended.
  Anyone else sees it only when they could open what it reads, and otherwise gets the same answer as for a run that does not exist.
  - Indexing the chapter's sources for search is the chapter's upkeep: nobody asked for it, and it acts for whoever last changed a source, or the president.
    It is not that member's run, so it is not listed for them, and its cost is not charged to their daily allowance ([`billing.md` § Caps](billing.md#caps), #4504).
- **What a member could do when they asked is checked again when the run runs.**
  A member who left the chapter, or lost the role the feature needs, in between gets a failed run and nothing is read.
- **Asking again after a run failed tries again.**
  The same request while a run is waiting or working joins that run rather than starting a second one.

## Consent

Renamed 2026-11-24 (Paul, #5945): the assistant and the umbrella once called Ask Frapp and Frapp AI are Frapp Intelligence; older notes below keep the names they shipped with.

Three gates stand between Frapp's data and a model.
Each governs a different thing.

1. **The chapter has the feature on.**
   The president switches each family separately: Ask, meeting notes, chat as a source, and nudges (shown as "More time on tasks" since the nudge cards went, #8258: it now covers only [Asking for more time](#asking-for-more-time)).
   Each is on from the chapter's creation until the president turns it off (Paul, 2026-11-17, [#5294](https://github.com/pdcarlson/Frapp/issues/5294): "I would like more AI stuff on by default"; until then each was off until the president turned it on, except nudges, as below).
   With Ask on from the start, the chapter's records are indexed from the start; nothing a member wrote or asked is sent without their own yes (gate 2).
   _Changed 2026-11-17 by `pdcarlson` (Paul: "We should turn on nudges on activity by default"):_ nudges got their own switch, on by default. Until then a nudge stood behind Ask's switch, so a chapter whose president never turned Ask on got no cards. A nudge reads only the member's own tasks (including words others wrote on them: the description an officer gave it and the note an officer sent it back with) and counts of the chapter's earlier ones, never names, for that member, and still needs gate 2, so a member who hasn't said yes gets no card and nothing is sent for them.
   This gate governs the chapter's records, which are the chapter's to share: documents, minutes and roster fields, whoever uploaded or posted them.
   An announcement is chat, so it also needs its author's yes ([Chat as a source](#chat-as-a-source)).
2. **The member turned Frapp Intelligence on, once, on Meet Frapp Intelligence.**
   This gate governs what is the member's to share: their own use of AI, and their own messages.
   Since #4790 (Paul, 2026-11-13: "make it one of those screens", "it's not forced... it should be encouraged during the signup process") the member answers on one onboarding screen, not on a separate sheet at the first AI feature.
   _Changed in #5627 by `pdcarlson`, 2026-11-19 (Paul's pick):_ a member who joins a chapter meets it at their first use of AI (see "Where Meet Frapp AI appears" below); a founder's chapter setup keeps it as a step.
   The screen says what Frapp Intelligence does in two short lines (three until the nudge line went with the nudge cards, #8258, 2026-12-18), names the companies it works with in one line that also says Continue confirms the member is 18 or older and turns it on (#5627: members may join at 17, `AI_MINIMUM_AGE`; Google Cloud's terms bar generative AI for people under 18, ADR-28), and links the privacy policy, which carries the kinds of data, what is kept, and what turning it off does ([`apps/landing/app/privacy/page.tsx`](../../apps/landing/app/privacy/page.tsx) § 4).
   A prominent **Continue** is the yes; a quiet underlined **Not now** is a no.
   Paul's rule for the words: say no more about the process than the member needs.
   - Adding a provider makes a new version, and every member is asked again.
     A new kind of data does not: the privacy policy names the kinds (changed by #4790; before it, a new kind asked everyone again).
   - A member who has not answered counts as No.
   - The answer is checked on the server, never only in the app.
   - A member can change the answer later in Settings.
3. **A meeting was announced before it was recorded.**
   This gate governs voices.
   See [`meetings.md`](meetings.md#recording-notice).

What No means for that member:

| Area                                | Effect                                                                                                                                                                                                                                                                                              |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ask and summaries                   | They can't use them.                                                                                                                                                                                                                                                                                |
| Their chat messages                 | Left out, as [Chat as a source](#chat-as-a-source) says. That includes announcements they posted and their replies under one (#4915, 2026-11-16: this row used to keep an officer's announcements in).                                                                                              |
| Documents they posted as an officer | Still read. They are the chapter's records, under the president's switch.                                                                                                                                                                                                                           |
| Their roster fields                 | Still appear in an officer's tool results. A question like "who is behind on dues" needs every member, and the fields carry no contact details.                                                                                                                                                     |
| Minutes that name them              | Still drafted. Notes an officer writes about a meeting are the officer's text, and minutes have always named who said and owes what.                                                                                                                                                                |
| Notes they take on a meeting        | Left out of the draft. Several members can take notes on one meeting, and a note-taker's own notes go to a provider only with their own yes; the minutes' author is told whose notes wait on it ([`meetings.md` § Several note-takers](meetings.md#several-note-takers)). Added 2026-11-13 (#4935). |
| A recorded meeting                  | Having Frapp Intelligence on does not stop a recording. The [recording notice](meetings.md#recording-notice) does: anyone present can object, whatever they answered, and the officer then doesn't record.                                                                                          |

How the first two gates are kept (#4308, #4790):

- **The server checks both before every model call.**
  The AI gateway asks before it sends anything: the call's family must be switched on in the chapter the call is made in, and the member it acts for must have said yes on the current sheet.
  Nothing is cached, so a switch turned off or an answer changed to No stops the very next call.
  Indexing and searching the chapter's sources sit behind the Ask switch, since they exist for Ask.
  So does the backwork upload fill (family `backwork`, #5233, 2026-11-16), with the uploader's own Yes: [`backwork.md`](backwork.md) § AI Fill.
  Indexing the chapter's records needs only that switch, not a member's Yes: they are the chapter's, whoever uploaded or posted them, so a document from an officer who said No is still indexed.
  A member's own question is their own use, so it is embedded for a search only after they said yes.
  Chat as a source is not a call's switch: it decides which messages the corpus reads and whether a summary may read a channel ([Catch me up](#catch-me-up), 2026-11-12), and with it off no member's messages are read.
- **Only the president turns the switches on or off.**
  That is the member holding the chapter's President role.
  Each change is recorded in the audit log, which officers read on the Logs page in Chapter settings ([`settings/README.md` § Audit Rules](settings/README.md#audit-rules)).
  Every member can see which switches are on.
- **The answer is one per person, not per chapter.**
  It names the same providers wherever the person is a member, so one Yes covers every chapter they are in, and one No turns AI off for them in all of them.
  Answering needs no membership, so someone who has left every chapter can still say No and keep their old messages out.
  The chapter switches stay each chapter's own.
- **The answer is versioned on the server.**
  The API serves the current version and the providers it names (`AI_CONSENT_SHEET`; the kinds of data are still served for store builds from before #4790, which draw the old sheet), so an app built before a change still names the current companies.
  An answer names the version the member was shown, and an answer to a version that is no longer current is refused, so a Yes never covers a company the member was not told about.
  Each version's answer is kept.
- **A refused call says why.**
  A route answers `ai.consent.required` when the member has not said yes, so the app shows Meet Frapp Intelligence, and `ai.chapter_off` when the president has turned the feature off, so the app hides it.
- **Who may use AI at all is also a permission.**
  `ai:use` is in every starting tier of a chapter created from #4308 on, so every active member holds it and Alumni do not ([`rbac.md`](rbac.md)).
  Chapters created before that grant it from the Roles page.

Where Meet Frapp Intelligence appears (#4790).
Only while the server has AI: every place waits for `GET /v1/ai/consent`, which answers 404 `ai.not_available` with it off.

- **At the first use of an AI feature**, for a member who hasn't turned Frapp Intelligence on, whether they never answered or chose Not now.
  Every AI entry point calls `useAiConsentGate` (web and phone): a member with Frapp Intelligence on goes straight through, anyone else is shown the same screen, and the feature goes ahead only on Continue.
  A member who joined meets it here (Paul, 2026-11-19, #5627: Meet Frapp Intelligence moves to first use of AI). Until then it was also a beat of s03 for a member who joined, and it opened by itself once (a sheet over the phone's chat home a moment after launch, a dialog on web after the first-run tour) for an account that never answered.
- **In chapter setup**, on the phone, for the officer who created the chapter: a step after the chat display pick and before notifications, shown only to a founder who has never answered. Either answer moves on.
- **In personal Settings**, as one Frapp Intelligence switch, captioned with what it does.
  The companies are not named there (Paul, 2026-11-17, #5292: "that lives in the privacy policy"), and the phone's AI section links the privacy policy.
  Turning it on opens Meet Frapp Intelligence, so the yes is given where the companies are named and the policy is linked; turning it off is immediate.
- **A president's Continue covers only their own account.**
  From 2026-11-13 (#4790) a president whose chapter never set its switches turned them on with the same Continue, and the screen's line said "for you and your chapter" (Paul: "why not just get these features going from the start so you don't have to like go in and add stuff").
  Since #5294 (2026-11-17) the switches start on, so that path and its wording are gone.
- The words are `FRAPP_AI_COPY` in `@repo/validation`, shared by web and mobile; the companies come from the server.

A No is therefore not a promise that nothing about the member reaches a model.
It keeps their own messages out and their own use off.
The privacy page says it that way.

The answer is asked up front because Apple requires an explicit yes before personal data goes to a third-party AI (App Review Guideline 5.1.2(i)).
Continue counts as that yes only because the line above it names the companies and says Continue turns it on; Not now is always there.
The screen, the privacy page's list of providers and the store answers ship in the same release that first sends member data to a model ([#3297](https://github.com/pdcarlson/Frapp/issues/3297)).

## Citation requirement

Every AI answer must cite the underlying source inline — author or document title, date, and link to the source.
This is both an honesty guarantee and the safety valve: when the AI gets it wrong, the user can see the citation and discount the answer.

Frapp's server checks every citation.
The model returns each cited claim with a quote and the id of the source it took the quote from.
The server keeps the citation only when the quote appears word for word in that source and is at least 10 characters (trimmed) — unless it equals a whole trimmed line of that source containing a letter or a digit — and drops it otherwise.
A claim left with no citation is shown as unsupported or removed, never dressed up.
See [`spec/architecture/README.md`](../architecture/README.md) §13 for the mechanism.

> **Changed 2026-11-11 (Paul, [ADR-28](../architecture/adr/adr-28.md) decision 4).**
> Citations used to come from the model provider's native citation support.
> Only one provider offers that for sources Frapp retrieves itself, so the rule tied Ask to that provider.
> The check is now Frapp's own, and it is the same rule the eval grader applies.

The model is also prompted to surface conflicts ("I see two different answers — the November dues notice says $225, the September one said $200") rather than synthesize them away, and to say "I don't know" when the corpus is silent.

## Frapp Intelligence

Renamed 2026-11-24 (Paul, #5945): the assistant and the umbrella once called Ask Frapp and Frapp AI are Frapp Intelligence; older notes below keep the names they shipped with.
The chapter's switch for it is "Questions and requests", so no switch shares the umbrella's name; code and this page still say Ask where they name the module.

A member asks a question in their own words and gets an answer from what they could open themselves, with each claim tied to its source.
Built 2026-11-12 on web (#450, #451) and on the phone (#4415; the sheet is [`../ui/mobile/screens.md`](../ui/mobile/screens.md) s17, with the same words and the same answer cutting as web).
On the phone a channel-message source opens its channel at the newest message, since the channel screen has no jump-to-message yet.
It runs only on a server with an AI provider configured, once the chapter's president has turned Ask on, and it needs the member to have Frapp Intelligence on.

- **Where it is.**
  On web, the sidebar's New opens Frapp Intelligence beside the page for a member who has it (and New's page otherwise); Search's last row on web and the phone opens it with the searched words; on the phone, the line at the top of the plus sheet and an event's, task's or channel's `⋯` row open it; and `@Frapp` asks from any message box ([Asking from a channel](#asking-from-a-channel)).
  With Ask off for the chapter, for a member without `ai:use`, or on a server with no AI, there is no entry anywhere.
  Changed in #8457 by pdcarlson, 2026-12-21: rewritten to the new tree's doors (#8012); what follows is how it got there.
  On web the top bar's find field, which read "Search or ask Frapp", asked from any page and opened the conversation as a dialog where Find opened (changed in #4904 by pdcarlson, 2026-11-13, Paul's pick;
  until then a button in the chat composer opened it over the thread;
  [`../ui/web-dashboard/README.md`](../ui/web-dashboard/README.md) § Top bar).
  Changed in #5476 by pdcarlson, 2026-11-18 (Paul's pick, after Shawn and he didn't want Ask in the search bar): on web the field only found, and a floating Ask bar with the crest opened Ask, as on the phone: at the bottom of every tool page, or at the foot of the Channels column when chat was alone, never over a message box (in a channel, `@Frapp` asks); from `lg` up it sat at the foot of the sidebar on every layout instead (changed in #5560 by pdcarlson, 2026-11-19). It opened the same dialog (changed 2026-11-22, Paul's pick: it opened the Ask page, `/ask`, with chat beside it, and a question still being answered goes on when the member leaves the page);
  on the phone the Frapp Intelligence field at the top of the tab bar's + panel, which was New, opened it as a full-height sheet (changed in #5983 by pdcarlson, 2026-11-27; a bar above the tab bar on all four tabs from #4702 until then) whose field only asks, and the Search screen's last row opens it with the searched words (changed in #5139 by pdcarlson, 2026-11-16; from #4904 the field also listed places that matched what was typed;
  [`../ui/mobile/navigation.md`](../ui/mobile/navigation.md) § Global entries).
  Changed in #4702 by pdcarlson, 2026-11-13 (Paul): until then web had a pill in the top bar that opened a panel on the right edge, and the phone had a bar inside the + panel.
  Since #4713 a member can also ask without opening anything, by naming `@Frapp` in a channel's message box ([Asking from a channel](#asking-from-a-channel)).
- **One conversation.**
  Ask is a thread: every turn stays on screen, and a follow-up can lean on what came before ([One conversation](#one-conversation)).
  Changed in #4699 by pdcarlson, 2026-11-13: until then each question was answered on its own and the panel said so under the field.
- **How an answer is made.**
  Frapp reads in steps (`AgentLoopService`, task `ask.agent`): the model is offered the reads this member may use, asks for some with arguments it wrote, the server runs them as the asker and hands back what they returned, and the model reads again or writes.
  A turn is at most six model calls and ten reads, or ten and sixteen, with longer to read, when the member asks Frapp to think harder (`effort: more`).
  Each claim carries a citation whose quote the server checks.
  Since #4890 (2026-11-13) the answer is written in Frapp's own words: the quote stays behind the citation, and the answer does not copy sentences out of its sources.
  It leads with the answer, keeps to a few sentences or a short list, does not walk through its sources one by one, and does not end by offering to narrow things down.
- **Frapp knows who is asking** (#4890, Paul, 2026-11-13: "You should 100% know that").
  The model is given the asker's display name, the roles they hold and whether they are an alumni member, so "I", "me" and "my" mean the asker and Frapp never asks who they are.
  This is the one piece of live data that no tool reads ([Live structured data](#live-structured-data-tool-called-never-embedded)): the server reads it for every question from a member who may open the roster, and hands it over first, ahead of the tool results.
  It is there so Frapp knows who it is talking to, not as proof: it is given only beside something the question found, it is never shown as a source, and a claim that rests on nothing else does not stand.
  No contact detail is in it.
  Where the member asked from is read too (#4899, 2026-11-13): the app sends the id of the channel, event or task they had open (a channel's `@Frapp` sends its channel, the web's Frapp Intelligence beside a page sends what that page's chip names, and the phone's sends the record whose ⋯ opened it: [§ Beside the page](#one-conversation)), the server looks it up as the asker and drops one they cannot open, and Frapp is told its name (and when an event or a task is), so "this channel", "here" and "this event" mean something.
  It is not a source: anything Frapp says about that channel, event or task it reads with a tool and cites.
- **Live data is read through tools, never the index:** the roster (names and roles, no contact details), events and attendance, points and standings, service hours, the backwork catalog (never a file's contents, [Live structured data](#live-structured-data-tool-called-never-embedded); #5209, 2026-11-16), and the asker's own unfinished tasks (added in #4700 by pdcarlson, 2026-11-13: what is assigned to them, when each is due, and whether it is past due, sent back or waiting on an officer;
  an officer asking gets their own tasks, not the chapter's).
  Changed in #8517 by pdcarlson, 2026-12-21: a `tasks:manage` holder can also read the chapter's tasks.
  Each tool mirrors a route, needs that route's permission and module, and only reads, or prepares a card a member who may have Frapp act confirms ([Asking Frapp to do something](#asking-frapp-to-do-something)).
  Dues have no tool yet.
- **No answer without a source.**
  The server checks every quote against its source ([Citation requirement](#citation-requirement)): a quote must appear word for word and be at least 10 characters unless it is a whole line of its source containing a letter or a digit.
  An answer left with no checked citation is not shown: the member reads "I couldn't find that in your chapter's documents, minutes or records."
  One exception (changed by Paul, 2026-11-16): some right answers rest on no source, such as "hi" back, what Frapp can do, "I don't give out phone numbers" or "which Jordan do you mean?".
  Frapp answers those at once without reading, and one short sentence with no citation is shown, marked as Frapp's own words (`own_words`), when no quote was tried and dropped and the whole reply is at most 400 characters: shown whole up to 240, otherwise its first sentence. It may run to several lines or a short list (Paul, 2026-11-16, [#5179](https://github.com/pdcarlson/Frapp/issues/5179): "which Jordan?" with the names below it used to become "couldn't find that").
  Anything longer with no checked citation is still "couldn't find that". An answer in Frapp's own words cannot be posted to a channel.
  When some quotes were dropped and others stood, the answer says part of it could not be matched.
- **What streams is a preview.**
  Text appears as it is written, under the one line that says Frapp is thinking, then how long it thought (next bullet).
  The server decides what stands after the model stops, and the checked answer replaces the preview.
  The preview is paced on both apps (`useSmoothText` in `@repo/hooks`, 2026-11-22, Paul: "not smooth"): what arrives is revealed a few words at a time, ending on a whole word, and catches up within about a third of a second, so a reply reads as a steady flow rather than in bursts, as ChatGPT and Claude draw theirs. With Reduce Motion on it is drawn as it arrives.
- **A working turn shows what the server is really doing** (changed in #4701 by pdcarlson, 2026-11-13: until then it was one of three fixed lines, "Searching your chapter's sources", "Reading what it found" and "Writing", whatever was read, and a turn that ended in a card said "Searching" until the card arrived; changed again in #5427 by pdcarlson, 2026-11-17, Paul's pick of direction A: one line became a list of steps; changed again in #6287 by pdcarlson, 2026-11-30: the list became one line, "Thought for 12 seconds", below).
  Each step is sent when that work starts, and none is shown for work that did not happen. Until #5427 each was one line that replaced the last, in these words:
  - "Searching your chapter's sources" from the moment the question is sent: the index is searched and the question is read for which live records it needs.
    While the member is still answering the AI question ([Consent](#consent)) the turn says nothing, because nothing has been sent.
  - "Reading the events calendar and 3 sources" once that is back: the live records picked for this question, by name (the roster, the events calendar, your points, the points standings, your dues, your tasks), then how many sources the search found, each document, set of minutes or conversation counted once.
    A turn with nothing found and no record picked never says it is reading.
    A chat source can still be left out after it is counted, when its author has said No since ([Consent](#consent)).
  - "Writing" at the first word of the answer, not before.
  - "Working out what that would change" when the member's words have been read as something Frapp can do for them and the card's details are being looked up ([Asking Frapp to do something](#asking-frapp-to-do-something)).
    If no card can be made after all, the answer's own lines follow.
    For a task or an event the lookup is quick, so this line is brief; it stays up when a name has to be matched.
  - A turn reads in several steps, and each read sends its own line, a fixed phrase per tool such as "Searching messages" or "Looking at your channels".
    The clients show that line whole in place of "Reading …" (drawn since #4904, 2026-11-13).

  Since #6287 (Paul, 2026-11-29: "just make it a carrot above and say, thought for X seconds"; it replaced #5427's list of one row per step, his 11-17 pick, once a dozen reads per question made it a wall) the turn shows one small line above where the answer goes ([`components.md`](../ui/design-system/components.md) §11 draws it):
  - **"Thinking" while it works**, then **how long it thought** ("Thought for 12 seconds"), timed on the client from the question being sent to the answer's first word or its card. If Frapp writes and then reads again, those words were thinking too, and the line says "Thinking" until the answer starts.
  - **A caret opens what it read**, one row per kind of thing (Minutes, 4 meetings; Conversations, #chapter-agenda; Events, 12 events), the counts of a kind's reads added up, a thing read twice counted once when the reads named everything they found; a conversation row past two channels counts its messages instead. A lookup that only finds where to look (`list_meetings`, `list_channels`) has no row, nor a kind that found nothing, nor a card being worked out; a kind where nothing was found and a read failed says "Couldn't read this".
  - **The server says how each read ended**, as it has since #5427. A read is numbered when it starts (`status` with `call`, the tool's name and the kind of thing it reads), and a `step` event with the same number says, as soon as that read is back, whether it found anything, how many things and up to three of their names.
    Only what the answer's own source chips would show is named: the title of something the read returned as the asker, so something they can open.
    Chat is named by its channel, after the consent filter, never by its author or its words; a read's arguments (what the model searched for) and the text of what it read are never sent.
    Nothing in a step goes back to the model.
  - A turn that failed, or that no answer was attempted for, shows no line. The rules are one set of functions in `@repo/validation` (`ask-steps.ts`), read by web and the phone.
    A build from before #5427 skips the `step` event and shows its one line as before; a build from before #6287 still draws the list of steps.
    A turn the member walked away from (the panel closed, or a new question sent) stops at its next wait: nothing more is read, written or kept for it.

- **The answer reads as markdown** (#5429; Paul, 2026-11-17: "We should process the raw markdown? Packages exist for this.").
  Bold, italic, code and short lists are drawn as chat draws a message, through the same renderer on web and the phone (`@repo/chat-core/ask-markdown`), with the markers and named people and channels kept where the server put them; a list reads as lines led by a bullet or its number.
  In the new look an answer is laid out in blocks (Paul, 2026-12-15, after "this is really dense and not well spaced"): paragraphs and lists are spaced apart, each list item is its own row with its bullet or number in a gutter, and a nested list reads as indented lines inside its item; today's screens keep the lines.
  A link is not drawn: it reads as its words and its address is dropped, so text planted in a source can't put a link in Frapp's voice ([`ai-prompt-injection.md`](../../docs/security/ai-prompt-injection.md)).
  The prompts ask for lists as `- ` lines and bold only where it helps the member find something, and still for no headings, tables, links or emojis; a heading that slips through reads as a line of text.
  A streamed answer never shows half of a `**`: an unclosed one waits for the chunk that closes it.
  Copy copies the words as read, without the asterisks.
  Until #5429 an answer was plain text and the prompts asked for no markdown, which long answers broke, showing `**` as typed.
- **Sources open.**
  Each cited sentence carries a numbered marker, and each source is a chip under the answer with the same number and its name;
  in the new look (Paul's picks, 2026-12-15, after ChatGPT and Perplexity) a paragraph or list item carries its markers at its end, one per source in the order first cited, a marker standing for every citation of its source there, and the chips fold into a count ("4 sources", led by the first three numbers) at the end of the row under the answer that opens them in place; a posted answer, which has no row, shows the count alone;
  its kind, place and full date are the chip's tooltip on web and its spoken name on both (changed in #4699 by pdcarlson, 2026-11-13: they were rows that spelled the kind and date out, which made a thread of several answers long).
  A document opens in the viewer, minutes open the meeting, a channel message opens in its channel, and live data opens its page.
  The asker's own points open their points: the Points panel on their web Profile, the Points screen on the phone (#5950; the Points page on web and the task board on the phone until then).
  Live data has no date; it says "Read just now".
- **Left-out messages are counted, never named.**
  When the channels an answer drew on hold messages from members who have not agreed, the answer says how many were not included.
- **When it can't answer** it says which: the member has not turned Frapp Intelligence on (with a button that opens Meet Frapp Intelligence), the president turned Ask off, the chapter or the member reached its allowance, or a problem on Frapp's side kept it from answering ("Frapp couldn't answer because of a problem on its end.", with Try again in the turn's place; a reason a build does not know reads and acts the same; changed in #5082, 2026-11-15, from "Ask isn't available right now. Try again later.").
  A provider refusal reads "Frapp Intelligence can't help with that question."
- **The stream format is versioned and defined once,** in `@repo/validation` (`ask.ts`), for the API that writes it and for web and mobile that read it.
  A reader ignores an event type, a key or a source kind it does not know, so an installed mobile build keeps working when the format grows.
- **Limits.**
  A question is at most 1,000 characters.
  Ten questions a minute per member, on top of the spend caps.

> **Changed in #4899 by pdcarlson, 2026-11-13 (Paul: "feels like working with GPT 2"; "we're building essentially an agentic harness").**
> Ask is being rebuilt so that Frapp decides what to read and reads in several steps, in place of one search and one writing call (epic #4898).
> The loop is built, and answers every Ask turn.
> Through the loop, the model is offered the reads this member may use (since 2026-11-13: seven that find and read channels, documents and minutes, #4900, and fifteen that read people, tasks, events, attendance, points, hours and dues, #4901), calls them with arguments, and may read again on what it found: at most six model calls and ten reads a turn, or ten and sixteen, with longer to read and the model working harder, when the member asks Frapp to think harder (`effort: more`, read since 2026-11-13;
> the button is #4904's).
> The working turn says "Thinking", then how long it thought, and opens onto what it read (#5427, #6287).
> Through the loop a card can also come from what Frapp read (built 2026-11-13, [Asking Frapp to do something](#asking-frapp-to-do-something)).
> Everything else on this page holds: reads run as the asker, chat only from members who said yes, who is asking is context and never a source, and no answer without a checked source.
> The rules that changed to allow it are in [`ai-prompt-injection.md` § The tool loop](../../docs/security/ai-prompt-injection.md#the-tool-loop-added-2026-11-13-epic-4898).
> _(Corrected 2026-12-12: the authoritative tool-loop registries are `CONVERSATION_AGENT_TOOLS` in `apps/api/src/application/services/ask/agent/tools-conversations/index.ts` (#4900) and `CHAPTER_AGENT_TOOLS` in `apps/api/src/application/services/ask/agent/tools-chapter/index.ts` (#4901). The loop offers attendance reads (`MyAttendanceAgentTool`, `EventAttendanceAgentTool`, `AttendanceSummaryAgentTool`), service hours, standings, chapter-wide tasks (`ChapterTasksAgentTool`), and contact cards (`MemberContactAgentTool`); dues still have no tool.)_
> Changed in #8517 by pdcarlson, 2026-12-21.

> **Added 2026-11-12 (#450, the building session's, Paul's to change).**
> Not stated before: single questions with no follow-ups; the pill hidden rather than disabled when the president has Ask off; no relevance threshold (the no-source rule is the only "couldn't find it" test); an event's location text is given to the model; and the rate of ten a minute.

### What Ask opens with

Decided 2026-11-13 by Paul (the opening suggestions must come from the member's own account, "not just be like some presets"; suggested follow-ups after an answer are left out for now), built in #4700 on web and the phone.
Until then the empty panel offered three fixed questions and, for an officer, one fixed request.

- **It opens on the crest and a greeting, not on instructions** (decided 2026-11-17 by Paul, built in #4904 on web and the phone: "You don't have to write it there at the top every single time. That's a big pet peeve of mine").
  Before the first turn Ask shows the crest in the chapter's colour over a glow of that colour, the day, and a greeting by the device's clock and the member's first name ("Good evening, Marcus."), with the suggestions below as arrow rows just above the field.
  Until then every open began with "Ask about your chapter" and a paragraph on where answers come from and, for a member Frapp can act for, that it can do things too.
- **The first open says what Frapp can do, once.**
  On a member's first open on a phone or in a browser, the greeting gives way to an exchange that has already happened: their own bubble asking "What can you do?" and Frapp's answer under it (where answers come from and that each links to its source; for a member Frapp can act for, that they can ask for things to be done and nothing changes until they confirm; and that Frapp can also be asked from any channel or conversation with `@Frapp`, with only the asker seeing the answer).
  It is the product's own copy (`ASK_STARTER` in `@repo/validation`), not a model's: nothing is sent, it needs no Frapp Intelligence consent, and it is never among the earlier turns sent with a question.
  The device keeps, per member, that the starter was drawn, and whether it carried the line about having things done: it is recorded only once it is on screen, so an open that never drew it (a question sent as Ask opened, Ask closed at once) leaves it due, and it is shown once more to a member Frapp can act for who saw it before it could.
  Once the conversation has had a turn, New conversation brings back the greeting, not the starter.
  A device that can't read the record never shows it, so it can't come back on every open; one that can't keep it doesn't show it again until Ask is reloaded.

- **Built from the member's own account, with no model call.**
  When Ask opens, the server reads what this member's account holds right now and returns at most three questions and at most one request (`GET /v1/ai/ask/suggestions`).
  Nothing is sent to a provider, so it does not need Frapp Intelligence on; Meet Frapp Intelligence is still offered at the first question.
- **The questions, in the order they are kept when there are more than three:** what the member owes on their soonest unpaid invoice (while Dues is on);
  their one open task by name, or "Which of my 3 open tasks is due first?" for several;
  when and where their next event is, with its day said the way a member would ("today", "tomorrow", "on Sunday", "on November 22"), so a meeting that repeats is asked about on the right day (one they must attend in the next seven days, before a sooner one that is optional for them;
  otherwise the next one they are invited to, within two weeks);
  what was decided at the most recent meeting whose posted minutes they can read (within 60 days);
  and how many points they have this semester (only once their points have moved this semester).
- **Frapp can answer every one it offers.**
  A question is offered only when the live-data tool that answers it is one this member would be offered for a typed question (the same permission and module check), and the minutes question only for minutes that are in the search index now.
- **No fixed list.**
  A member with nothing to ask about (a new member in a quiet chapter) sees the crest, the greeting and the field (the two opening lines until #4904, 2026-11-17).
  Nothing stands in.
- **The one request** is offered to a member who can have Frapp make a task, for the event they are asked about when it is two to six days away, and otherwise for the first coming event they are invited to that is: "Make a task for me to get ready for Sunday's event, due Saturday".
  It names the two weekdays and nothing else from the event.
- **A tapped question is not the member's own words.**
  It can name an event, a task or an invoice, and a name is text another member wrote.
  So it is sent as an answer-only turn, and it is never among the earlier messages read when working out whether later words ask for something to be done ([`ai-prompt-injection.md`](../../docs/security/ai-prompt-injection.md) § The acting agent).
  A name is put on one line (line breaks become spaces), and one longer than 60 characters is not offered.
  The answer itself does read the tapped question, name included; it can change nothing, and the security doc says what bounds it.
  The request holds no name, so it is sent like typed words and comes back as a card.
- **They arrive without moving anything.**
  The list fades in at the bottom, above the field, where nothing sits below it.
  A read that fails drops its own suggestion, never the opening.
- **A list on screen never changes.**
  It is read when Ask opens and not again while Ask is open.
  Reopened within a minute, it is the same list.
  Reopened later, it is read again and the rows are absent until the new list arrives, so one row is never swapped for another under a thumb.
- **Same list, same words, on web and the phone:** the server builds it and `@repo/validation` (`askSuggestionText`) words it.

### One conversation

Decided 2026-11-13 by Paul (no Ask and Do tabs, and "all proposed cards show up as proposed cards and can be acted on as such"; "Just don't tell them that" of the line saying each question was answered on its own), built in #4699 on web and the phone.

- **One field.**
  A question and a request are typed in the same field.
  There are no Ask and Do sides.
  Under it, on the start view and under a conversation, one centred muted line reads "Frapp Intelligence is AI and can make mistakes." (`ASK_COPY.disclaimer`), as ChatGPT, Claude and Gemini each put a line under their field (asked by Paul 2026-12-11, #7739; built in the new tree only, so it reaches members at the cutover's flip).
  Frapp works out which it is: a member who may have Frapp act gets a card to confirm when what they typed asks for something it can do, and an answer otherwise.
  Everyone else gets answers only, from the same field.
- **Every turn stays.**
  What the member typed sits in a bubble on the right, and what Frapp came back with is plain text on the left, or a card.
  A card is not replaced by the next thing asked: each stays live until it is confirmed or cancelled, and then reads as one line saying what happened.
  A card that stopped waiting some other way (a day passed, or it was decided on another device) still shows its buttons until Confirm or Cancel is pressed; that press finds it gone and the card becomes one line, "This is no longer waiting.
  Ask again.".
  _(Changed in #5148 by pdcarlson, 2026-11-16: Cancel is Dismiss in the card's ··· menu; a decided card stays drawn, greyed, under its one line; and the gone line reads "No longer waiting. Ask again to redo it." See [How a card reads](#asking-frapp-to-do-something).)_
  _(Changed in #7367 by pdcarlson, 2026-12-10: in the new app a decided card folds to its one line, with no greyed card under it.)_
- **A follow-up leans on what came before.**
  "And for elections?" after a question about quorum is answered as a question about quorum for elections.
  The turns before a question are sent with it, at most the last six: what the member typed, and Frapp's answer to it.
  A request typed after a card ("make it 10") is read with the member's own earlier messages, so the new card can carry what the first one said.
- **No answer without a source still holds, per question.**
  Earlier turns are context for reading the new question.
  They are never a source: every claim in a new answer must quote a source found for this question, and an answer left with no checked citation is still "I couldn't find that".
- **An answer that drew on chat is not sent again.**
  When channel messages were among the sources an earlier answer was written from, whether or not it cited one, only the member's question from that turn is carried forward, never the answer's text, so words from members' chat are not sent to the provider a second time ([Chat as a source](#chat-as-a-source)).
  A refusal, a miss and a card carry the question only, too.
  The question is always kept, so "it" in the next one still has something to point at.
- **A sitting without Ask History stays on the device.**
  When a client does not ask to save (such as legacy `/ask`, or a turn asked from a channel), the conversation is held on the member's device, survives closing and reopening Ask, and is gone when the page reloads or the app restarts.
  When a client asks to save, the server keeps the chat in Ask History as the next point and [Stored AI text](#stored-ai-text) describe (operational details in [`docs/ops/ai-stored-text.md`](../../docs/ops/ai-stored-text.md#ask-history)).
  _(Changed in #7430 by shawnatomklein-eng, 2026-12-08: Paul approved keeping chats on 2026-11-16 and their wording and keep period on 2026-11-22 (#4704); the server now keeps them, as the next point says. The screens that open and list them come in 3E4 and 3E8 (#6455); until a client asks to save, a conversation is still this sitting's.)_
  _(Changed in #7369 by shawnatomklein-eng, 2026-12-11: the new tree's Ask page on web and the phone is the first client that asks to save, so a conversation there is kept in History and can be reopened; a turn asked from a channel still isn't. Legacy `/ask` stays frozen and keeps nothing.)_
- **Chats are kept, for their member only (Ask History).**
  A client that asks to save (`save_history`, or `conversation_id` for a chat it already has) has each turn kept on the server once it ends in an answer, "couldn't find that", a refusal or a card; a turn that failed or was unavailable is not kept, and a turn that could not be kept still reaches the member.
  The first kept turn starts a chat, named from its question (on one line, cut at a word boundary to 60 characters; no model writes it), and the member can rename it (up to 80 characters).
  The stream then carries a `conversation` event naming the chat just before `done` or `proposal`, so the next question is sent with its `conversation_id`.
  A chat the member asks in that is no longer there (deleted on another device, or past its 90 days) is not an error: the turn starts a new chat.
  A question asked from a channel is never kept: History is Ask's own ([Asking from a channel](#asking-from-a-channel)).
  What is kept is the question and the answer as it was shown, with its source chips, its citations and the ids of any cards; not the report receipt, contact cards, card notes or the ask's id, which are live only.
  A card is kept by its suggestion's id: reading the chat back shows the card as it now stands, folded with what became of it as [Both clients draw the cards an answer comes with](#asking-frapp-to-do-something) says (#7740).
  Only the member sees their chats, on any device they sign in on: `GET /v1/ai/ask/conversations` lists theirs in this chapter, newest opened first, and `GET /v1/ai/ask/conversations/{id}` opens one, which restarts its 90 days.
  `PATCH` renames one; `DELETE` deletes one, or, without an id, all of theirs in the chapter, and the two deletes work whether or not AI is on or the member still holds `ai:use`.
  A chat goes 90 days after it was last opened or asked in, when the member deletes it, answers No on the AI sheet (every chat in every chapter), leaves the chapter or deletes their account ([Stored AI text](#stored-ai-text)).
  **Each open checks every kept answer again, as the member now** (Paul's pick on #7425, 2026-12-11: "Re-check on read", and "erase for good"). A live answer reads as the asker at the time; a kept one is held to the same rule each time it is opened.
  Beside each turn the server keeps, sealed with the answer, everything the model was given to write it, cited or not: each channel message (its channel and id), document, set of minutes, event and backwork file by id, each live read by its tool's name, what the member had open when they asked (its channel, event or task), and every channel a result named.
  Opening the chat asks again, once per kind for the whole chat: the channel is still in the member's channel list, and the message is still there, not deleted and still in that channel; the document is still there and the member may still open it (the library's rule), with Documents on; the minutes are ones the member may still read (the minutes' own rule, so a draft its author may read passes), with Meetings on; the event is still on the member's calendar, with Events on; the task is still there and is theirs or theirs to manage, with Tasks on; the backwork file is still published and the member may still use the backwork read; the member may still use each live read (its route's permission held and its module on); and nobody whose messages it read is someone the member has blocked.
  A stretch of chat that retrieval read as one passage is checked by its channel and its first message: the others in it are not each checked yet ([#7703](https://github.com/frapplive/Frapp/issues/7703)). A live read is checked by its tool's rule, not record by record, except for the events and channels it names.
  An answer that fails any of these is taken out for good, as a consent take-out is: it does not come back if the access does. The client gets the turn with `removed` true, the question, any card ids, and an answer with no text, no citations, no names and no sources (a private document's title is itself content), and shows "This answer used something you can no longer open." in its place, which never says which kind of thing went.
  A check that cannot be read (a database error) never serves the words and never erases them: that answer comes back taken out in that response only, nothing is saved, the failure is reported, and the next open asks again.
  A turn kept before reads were (on staging, from 2026-12-08 until this change shipped) is checked by the sources it cites and whose messages it read. What can't be proven safe is taken out on first open: an answer that read chat but cites no message (its channels are not known), and one that cites a source naming no record, such as live data or a list of channels (which read, and so which permission, is not known). A turn taken out before then for consent loses the source chips it kept.
  A card is not checked here: reading the chat back shows it as it now stands, as above.
  The server does not yet read a kept chat back as `history`: the client still sends the earlier turns.
  A follow-up sent with earlier answers' words could restate them, so it is kept as having read what those answers read too (each earlier answer a client carries: answered, and not from chat) and is taken out with them when the member loses it (#7369).
  Try again and Think harder answer a turn in its place on screen, but the server only adds turns at the end, so a turn asked again is kept only when it is the chat's last and was never kept itself (it failed, or wasn't answered); otherwise the chat keeps the answer as first given.
  The list says, for each chat, how many questions it holds (`questions`) and the kinds of card it turned into real records (`made`: `event`, `task`, `points`, in that order). Each turn keeps the ids of the card it ended in and of the cards its answer came with, in the clear beside its sealed text (ids, never words, deleted with the turn); which of them became something is read live from the suggestion, so a card dismissed, expired or still waiting adds nothing. Chats kept before that column (#7369) show nothing made.
  Built in #7363 and #7364 from Paul's picks on #4704 (2026-11-22) and his pick that a chapter's chats go when the member leaves it (2026-12-08).
- **History, on Ask's own page (3E8, #7369; boards R11History, R11Phones frames 3–4, R15Ask).**
  Ask's own page on web and the phone asks to save, so its conversation is kept from the first question; the compose icon starts a new chat.
  A small round History button sits beside the compose icon in the header, before the first question too. On the web it opens History as its own view of the page, headed Frapp Intelligence › History, whose first step goes back to the conversation; on the phone it is a page with a back arrow, titled History. Both keep the compose icon.
  Chats are grouped by the day each was last opened, newest first: Today, Yesterday, a weekday within the week, then the date ("Wednesday, November 18"). Each row is the chat's name, then its time and how many questions it holds ("9:34 PM · 6 questions"), and a small symbol for each kind of thing it made (a calendar for an event, a check for a task, a star for points). Under the list: "Kept for 90 days. Only you can see these." Past 15 chats a search field sits above the list and matches the words of their names (Paul's pick on #4704, 2026-11-22).
  _(Changed in #7369 by shawnatomklein-eng, 2026-12-11: Paul's #4704 pick grouped History as Today / This week / Earlier; this builds the picked board R11History's Today / Yesterday / weekday / date instead, as plan 172 proposed; pending Paul's review.)_
  With none: "No conversations yet", and the same kept line.
  Each row's ··· on the web, and pressing and holding it on the phone, offers Rename, then Delete conversation, last. Rename takes up to 80 characters: on the web it edits the name in the row, and on the phone it opens a short dialog with the name, Cancel and Save. Delete asks first: "Delete this conversation?", then "“<name>” leaves your History. Anything Frapp made for you stays.", with Cancel and Delete. Deleting the chat on screen starts a new conversation.
  Opening a row reads the chat and puts it on screen in place of the conversation, to carry on in: answers come back finished, with no thumbs, report or Think harder (those belong to the live turn); an answer taken out reads "This answer used something you can no longer open."; a card reads as it now stands, live or folded with what became of it ([§ Asking Frapp to do something](#asking-frapp-to-do-something), #7740). A chat that couldn't be read says so with Try again; one deleted elsewhere says "This conversation is no longer here." and leaves the list.
  Meet Frapp Intelligence draws `FRAPP_AI_COPY.history` under its disclosure.
- **Beside the page, on the web (#7997, asked by pdcarlson, 2026-12-15: "ask FRAP in a sidebar instead of going full screen"; picked "Panel, expand to full page" the same day).**
  For a member who has Frapp Intelligence, the sidebar's New opens it docked beside the page they are on, and New again closes it; anyone else, and New on `/ask` itself, still gets New's page.
  It is the same conversation as Ask's own page, kept in History the same way, with the page's History, New conversation and close, and a Full page button that opens `/ask` with the same thread, as Notion's and Slack's AI panes expand.
  It sits beside the page at a side pane's width and never over it, as the page's third column: the page keeps one column of its own while it is open (Messages shows the list or the conversation, a channel drops its members), as a narrow window does. In a window too narrow for both it takes the page's room, the page staying open under it; its back arrow returns to the page, and moving to another page or record (a sidebar row, a source in an answer) closes it to show where the member went.
  The event or task open in Calendar, or the channel open in chat, rides along as the first chip at the top of the field (see Attaching chats, events and tasks, below), named and with its symbol, and is sent with each question as what the member had open, so "add the fan to this" needs no event name; the chip's X takes it off until another record is opened. A direct conversation has no chip, since the server reads no name for one.
  There is no divider to drag: the panel holds the side pane's width.
- **From a screen, on the phone (#7997; picked "Page, screen attached", 2026-12-15).**
  Ask stays a page on the phone. An event's, a task's or a channel's ⋯ has Ask Frapp Intelligence, for a member who has it, which opens Ask with that record as the first chip at the top of the field, sent with each question as web's panel sends the page beside it; back returns to the screen. The tab bar's plus's ask line, which is on the tabs only, still opens Ask with nothing attached, which is why the record's own ⋯ is the way in from a pushed screen.
  The row sits last before the ⋯'s line and its deletes (after Search in a channel's), and a direct conversation has none.
- **Attaching chats, events and tasks (asked by pdcarlson, 2026-12-19: "get this star out and let user send images or attach chats or events as they want"; picked "Build it, chats, events, tasks first" the same day).**
  Ask's field has no mark; a plus leads it, where the chat composer's plus sits, on both apps. It opens Chat, Event and Task over the plus; each opens its list with a search line (a dropdown over the field on the web, a sheet on the phone): the member's channels (never a direct conversation), the events their calendar shows (coming up first, soonest first, then earlier ones, latest first, under those two headings), or the tasks they can open (open ones first, soonest due). A pick puts the record on the field as a chip with its symbol and an X; what the field already holds is ticked.
  A question carries at most five records, the record the page or screen opened Ask on included; once the field holds five, the plus's rows say "That's all one question can carry."
  What the plus attached goes with the question it was attached to and leaves the field when it is sent; the opened record stays until its X. Each record is sent as `attached`, read on the server as the member (one they cannot open, or whose part of the app is off, is dropped), and Frapp is told each one's name as a record attached to the question, so "these" and "them" mean them. The chips show over the question in the thread and in History.
- **Attaching photos (#8327; picked "Keep it with the saved chat", 2026-12-19, privacy wording approved the same day).**
  The plus leads with Photo on both apps, and the phone adds Take a photo; the web also takes a photo pasted into the field. A question carries at most four photos, each a JPEG, PNG, GIF or WebP of at most 5 MB, scaled down on the device first (re-saved as a JPEG at most 2,560 pixels on its long side, the size chat photos use). What the member's photos show needs no source, as their own words don't: an answer that cites nothing stands beside photos, under Frapp's own-words line.
  A photo uploads as soon as it is picked, as a tile on the field; Send waits while one is uploading or failed (its hover says which), its X removes it, and a press on a failed tile tries it again, on both apps, as the chat composer's does.
  The question sends each photo's storage path as `photos`; the server reads only the asking member's own, checks each is an image, and shows them to the model with that question only, never with later turns. A question from a channel's `@Frapp` sends none.
  When the chat is kept in History its photos are kept with it, show over the question there, and are deleted with the chat; an upload never sent is swept after a day.
- **New conversation** in Ask's header clears the thread.
  Cards still waiting are not cancelled by it; they expire in a day like any other.
  It takes the answers drawn in channels with it, since they are turns of this conversation ([Asking from a channel](#asking-from-a-channel)).
- **A question still being answered when Ask closes is dropped.**
  The turns before it stay.
  Changed in #4713 by pdcarlson, 2026-11-13: a question asked from a channel is left to finish, because its answer is drawn in the channel and closing Ask is not walking away from it.
  Changed for the web by pdcarlson, 2026-11-22 (Ask as a page): leaving or closing the Ask page drops nothing; the question goes on being answered and is there when the member comes back. The phone sheet still drops it.
- **A request has already been searched for.**
  Frapp reads what was typed as a question and as a request at the same moment, so a question waits on nothing.
  When it turns out to be a request, the search has already run and is thrown away: nothing it found is shown, no live data is read and no answer is written.
- **One route.**
  `POST /v1/ai/ask` takes the question, the earlier turns (`history`) and whether this screen shows cards (`actions`, sent for any member who holds `ai:act`, except on a question tapped from the opening suggestions).
  `POST /v1/ai/act` stays for app builds shipped before this, which still show two sides.

### Asking from a channel

Decided 2026-11-13 by Paul (the concept's "@Frapp in chat", built on its defaults; epic #4698 step 5), built in #4713 on web and the phone: the answer goes to the asker alone, who can then post it ([Posting an answer to the channel](#posting-an-answer-to-the-channel)).
Slack draws a slash command's reply this way ("Only visible to you"), and Discord an ephemeral one ("Only you can see this", with "Dismiss message").

- **How.**
  A member with Ask types `@Frapp` and a question in the message box of a channel or a direct message, or picks Frapp from the `@` list, and sends.
  Nothing is posted.
  The question goes to Ask, and the answer is drawn in the channel, for that member and nobody else.
- **`@Frapp` anywhere in the message makes the whole message a question,** the words with the handle taken out, not only at the start.
  The two ways to be wrong are not equal: a question meant for Frapp that is posted to a channel can't be taken back, and a message meant for the channel that is asked instead is still in the member's hands.
  It is read from the text (`askMentionQuestion` in `@repo/validation`), so a typed handle, a pasted one and a picked one behave the same.
- **Said before it is sent.**
  While the draft names `@Frapp`, the line by the message box reads "Only you will see this question and Frapp's answer."
  It is the message box's status line (`composer-model` in `@repo/chat-core`), and the send button is named "Send to Frapp Intelligence".
- **Frapp in the `@` list** is offered only to a member with Ask, in a message box that can ask.
  It is the first row, on a bare `@` and once its name is being typed, as Slack lists an app above people, so a member who never knew they could ask in a channel finds Frapp the first time they mention anyone; its crest is drawn in the chapter's colour on the chapter's tint.
  Enter straight after `@` picks Frapp, which still sends nothing: the line by the message box says the draft is a question, and taking `@Frapp` out undoes it.
  Changed in #5476 by pdcarlson, 2026-11-18 (Paul, after Shawn asked "how do I ask in the channel"): until then a bare `@` listed Frapp last, so Enter after `@` still picked a person, and nothing showed a member Frapp until they typed its name.
  It takes one of the eight rows, never a ninth.
- **Where the answer sits.**
  Under the message that was newest when the question was sent, and it stays there as the channel moves on.
  It has a message's shape (Frapp's crest where an avatar goes, the name, then the words) on the app's own background, with no frame.
  What sets it apart is said, not coloured: "Only you can see this" beside the name, and the member's own question quoted above the answer, since no message of theirs is there to show what was asked.
  While it works it shows the same one line Ask shows.
  Changed in #7370 by Shawn (shawnatomklein-eng), 2026-12-13, for the new look (R11Channel, R11Phones frame 5): the answer sits in a dashed frame of Frapp's house gold with a faint gold wash, its first line the crest, "Frapp Intelligence" and "Only you can see this", then the question quoted, then the answer, with Post for everyone here and Dismiss at its foot.
  On web the frame is inset to the messages' words; on the phone it spans the messages' width.
  It replaces "no frame" in the new chat only; today's chat keeps the shape above until the cutover.
- **It is a turn of the one conversation, not a message.**
  The same turn is in Ask when the member opens it, and a follow-up there or from the channel leans on it ([One conversation](#one-conversation)).
  It is never a row in the channel's messages: nothing is sent to the chat service, stored or synced, so it is gone on reload and is not on the member's other devices (keeping a conversation waits on #4704).
  `ask-posts-nothing.spec.ts` holds the API to this for every door in two ways: what a question runs (the route, Ask's services and Act's) imports no module that writes a chat message or a notification, and every call those files make on a service they hold is on a list the spec pins, so a new call into a service that can post or notify fails until it is read and listed.
  The one listed call that could notify is the proposal card's (`proposeBatch`), which Act makes with nobody to notify (`act.service.spec.ts`).
- **Nobody else is told anything.**
  No message, no notification, no unread count, and no "is typing" while the draft is a question for Frapp.
  That holds until the asker chooses to post the answer, which writes one message and counts as unread ([Posting an answer to the channel](#posting-an-answer-to-the-channel)).
- **Dismiss** takes an answer out of the channel.
  It stays in Ask.
- **A request still comes back as a card to confirm,** drawn in the same place, for the asker alone ([Asking Frapp to do something](#asking-frapp-to-do-something)).
  Confirming it does what the card says, as it would in Ask.
- **The channel is not part of the question.**
  Only the member's typed words are sent, with the handle taken out: not which channel it was asked in, not the message it sits under, not a staged reply (the reply is dropped, since nothing is being posted).
  So channel text is never an instruction ([`ai-prompt-injection.md`](../../docs/security/ai-prompt-injection.md) § The acting agent).
  The search may still find channel messages as sources, by [Chat as a source](#chat-as-a-source)'s rules, as it would for the same question typed in Ask.
  The app may also send which channel it was (#4899, 2026-11-13, the agent rebuild Paul approved that day; the server reads it; a channel's `@Frapp` sends it, and Ask beside a page or opened from a record sends what is open, #7997): Frapp is told that channel's name, looked up as the asker, and nothing else of it.
  The channel's messages are still read only by a tool, as the asker, under [Chat as a source](#chat-as-a-source)'s rules, and are still never an instruction.
- **When it won't ask,** the text stays in the box and one line says why: files are attached ("Frapp can't read attachments.
  Remove them, or take @Frapp out to post this."), there is no question after the handle, it is over 1,000 characters, or the last question is still being answered.
  One question is answered at a time across Ask and every channel.
  Both clients read a send through one function (`readChannelAsk`), so they refuse the same things in the same order.
- **Not while editing a message,** which saves a message already posted, and **not in a thread's reply box.**
  A thread has no place to draw a private answer, so for a member with Ask a reply that names `@Frapp` is refused with "Ask @Frapp from the channel, not from a reply." and the words stay.
  It is refused, not posted, because a member who expects a private answer must not find their question in the thread for everyone.
  In the new chat (#7370) the same holds for New message, before there is a conversation to answer in ("Ask @Frapp once the conversation has started, or take @Frapp out to send this."), and for the note sent with a forward or minutes.
- **A member without Ask** (Ask off for the chapter, no `ai:use`, or a server with no AI) gets no Frapp in the list, and their `@Frapp` is ordinary text.
  It still reaches nobody ([`chat/README.md` § Mentions](chat/README.md#mentions)).
- **Until the app knows which of the two a member is, a message that names `@Frapp` is held.**
  Whether a member has Ask rests on three reads (the server has AI, the chapter's switch, the member's permissions).
  While one is in flight or has failed, Send keeps the text and says "Still checking Frapp Intelligence.
  Try again in a moment, or take @Frapp out to post this.", in a channel and in a thread's reply box, on both clients.
  Posting it then would be the one mistake that can't be taken back.
  A member the reads already rule out (no `ai:use`, Ask off, no AI) is not held (`askAccessFrom` in `@repo/hooks`, `readChannelAsk` in `@repo/validation`).
- **No name captures the handle.**
  `@Frapp` followed by anything is the handle: a member or role named "Frapp What" does not turn `@Frapp what do I owe` into a mention of them ([`chat/README.md` § Mentions](chat/README.md#mentions)).
- **The beta diagnostics window keeps nothing from this door.**
  The "answers are being saved" line is shown only in Ask's own field and nowhere in a channel, so the server never keeps a question that came through this door, whatever the request says: a channel's question asked again from Ask (Try again) is still this door's ([Stored AI text](#stored-ai-text)).
- **Each question records which door it came through** and nothing of what was asked ([`observability.md` § AI question events](observability.md#ai-question-events)).
- **Limits are Ask's:** 1,000 characters, ten questions a minute, and the spend caps, counted across both doors.

> **Decided: "Everyone here"** (the second half of #4713).
> Paul, 2026-11-13, on a decision card: an answer the asker chooses to post to the channel may draw on anything the asker can open, and when it used something others in the channel can't open the asker is warned before posting, and decides.
> (The other option was only what everyone in the channel can read.)
> Still Paul's to say: whether a posted answer may quote chat (none at first), and whether both doors share one daily limit (they do).
>
> Built in #4713 by pdcarlson, 2026-11-13: [Posting an answer to the channel](#posting-an-answer-to-the-channel).

> **Added 2026-11-13 (#4713, the building session's, Paul's to change).**
> Not stated before: the handle counting anywhere in the message;
> Frapp last on a bare `@` (changed in #5476 by pdcarlson, 2026-11-18: first);
> the answer anchored under the newest message rather than at the bottom of the channel;
> New conversation clearing channel answers too;
> a question from a channel left to finish when Ask closes;
> the refusal in a thread's reply box;
> direct messages offering it like channels;
> no diagnostics capture from this door;
> and compact density drawing Frapp's row in the cozy shape.

### Posting an answer to the channel

Built 2026-11-13 (#4713, second half) on web and the phone, on Paul's rule above.
Slack shows an app's private reply with a way to share it to the channel, and both Slack and Discord draw an app's public reply as an ordinary message under a line naming who ran the command.
Neither says what the wider audience could not open, which is what Paul's rule adds.

- **Every answer comes to its asker first.**
  There is no way to ask in public.
  Under a finished answer in the channel, beside Dismiss, the asker has **Post for everyone here**.
  Only an answer offers it: a request and its card never do, nor does "couldn't find that", a refusal, or a failure.
- **Pressing it asks first, and writes nothing.**
  One line, "Checking who can open the sources", stands in the action's place.
  Then, where the action was: "Everyone here will see your question and this answer.", with Post and Cancel.
  Changed in #7370 by Shawn (shawnatomklein-eng), 2026-12-13, for the new chat: once checked, the answer waits in the message box's strip, as a forward or minutes do ("Frapp · " and the question, the answer's first line, then what posting does and the warning), and the box's Send posts it, reading Post, or Post anyway when warned.
  Words written in the box go as an ordinary message after the posted answer, as a forward's note does, and only once it has posted; the strip's ×, Escape, Dismiss, or a reply, edit or forward taking the strip, cancels and posts nothing, the words staying in the box.
  A check that fails puts the action back with why.
  Those words are for everyone, so while an answer waits they never name `@Frapp`: "Take @Frapp out to send this. Ask Frapp on its own." (the same for a forward's or minutes' note), and Frapp leaves the `@` list.
  Today's chat keeps the block above until the cutover.
- **The warning.**
  When the answer drew on something not everyone who can read the channel can open, the same block says "Not everyone here can open: Your tasks and Exec minutes."
  (three names, then a count), and the button reads Post anyway.
  The asker decides.
  The check covers every source the model was handed for the answer, cited or not, since an answer can rest on a source it never names.
- **Who "everyone here" is:** every member who can read the channel now, other than the asker.
  A document, the roster, the standings and the calendar are open to a member who holds `members:view`.
  Minutes are open to a `members:view` holder who can read that meeting.
  An event the calendar tool returned that is limited to certain roles is open to who that event is shown to.
  The name of the channel a question was asked from is open to that channel's readers and to no other channel's, so an answer asked in a channel and posted there is not held back for it, and one posted elsewhere warns (#4899).
  The asker's own points, dues and tasks are never open to anyone else, so an answer that read them always warns, unless the asker is the channel's only reader.
  Through the tool loop each read says which of these it is.
  The asker's own also covers their attendance, hours and standing, one opened event (it shows their attendance and excuse) and their list of channels.
  A read that says nothing (what an officer permission lets the asker read, such as the chapter's task list or an event's attendance) always warns, even in a channel of officers, and its chip is posted without a link (#4899).
- **The check runs again on the post itself.**
  Post sends back the list the asker accepted.
  If it grew in between (a member joined, a role changed), nothing is posted and the new list is shown with "Who can open the sources changed.
  Check the list again."
- **What is posted is what the server wrote.**
  The post carries the sealed copy of the answer the server gave this member ([Stored AI text](#stored-ai-text)'s report receipt, which now also records where each thing the model read came from), never text from the app.
  So a posted answer is one Frapp wrote and showed, word for word.
  The copy is for the member it was given to, in the chapter it was given in, and can be posted for 24 hours.
  It proves the model wrote the words, not that nothing steered them: the question is the asker's, which is why it is posted above the answer.
- **An answer to a follow-up is never posted.**
  A follow-up is sent with the conversation's earlier turns ([One conversation](#one-conversation)), which the model reads beside its sources.
  Those turns come from the app, so the server cannot say where their words came from or who could open them, and an earlier answer could carry something the channel can't open into this one unseen.
  Such an answer offers no action, and "This answer followed earlier questions, so it stays with you." stands where the action would.
  The server marks it in the sealed copy and refuses it whatever the app sends.
  A question asked on its own, after New conversation, can be posted.
- **An answer that read chat messages is never posted.**
  It offers no action, and the line "This answer read chat messages, so it stays with you." stands where the action would.
  Their authors chose their own channel's audience (Paul's open question above, at its default).
- **What the channel sees.**
  One message from the Frapp sender: "Sam Abernathy asked Frapp", the question behind a rule, then the answer with its numbered markers and source chips (folded into a count in the new look).
  A chip opens its source for a reader who can open it, by that source's own rules; posting changes nobody's access.
  The markers carry no quoted passage (the quote stays with the asker), so a reader who can't open a source sees its name and nothing of its text.
  The asker's own records are named as theirs ("Sam Abernathy's tasks") and open nothing, since a reader's Tasks page is their own.
  When something was not open to everyone, the answer ends "Some of these may not open for you."
- **The question is the asker's words and is shown as plain text,** never as markdown or a mention, and `@Frapp` in a posted answer or in a reply that quotes one asks nothing: only a member's own send from their own message box asks.
- **It notifies nobody.**
  No push, no notification row and no mention, whatever a member's settings ([`notifications.md`](notifications.md#chat-notification-preferences)).
  It does count toward the channel's unread, as any new message does.
- **Posting is a post.**
  The asker must be able to post in that channel: a read-only channel they are not on the list for, an archived one and the audit log refuse as they would a message.
  A second press, or a retried request, posts nothing more: one answer is one message in a channel, and the repeat is told "This answer was already posted here.", also after the first was deleted.
  The same answer can be posted in another channel, where it is checked against that channel's readers.
- **Asking's own conditions are asked again.**
  If the president has turned Ask off, or the asker has said No to Frapp Intelligence, since the answer was written, it is not posted (`ai.chapter_off`, `ai.consent.required`).
- **Once posted, the asker's private copy leaves the channel.**
  It stays in Ask.
- **Taking it down.**
  The asker can delete it, as can a `channels:manage` holder.
  Nobody can edit it.
  Anyone else can report it as they would any message; the report keeps the question and the answer, and names the member who posted it, not Frapp, as its sender.
  The asker still has Ask's own Report this on their copy in Ask.
- **A member who answered No to AI still sees a posted answer,** as they see any message in a channel they read.
  Nothing of theirs was read to write it: consent governs whose words the model reads, and that is unchanged.
- **Ask does not read posted answers back.**
  The kind is not indexed as chat, so one answer never becomes another's source.
- **Counted without content:** each post sends `ai-answer-posted` ([`observability.md` § AI question events](observability.md#ai-question-events)).
- **An older phone build** shows a posted answer as a plain message from Frapp with the answer's words.

> **Added 2026-11-13 (#4713, the building session's, Paul's to change).**
> Not stated before: that an answer is always private first and posted second (no public ask);
> refusing answers that read chat rather than stripping the chat from them;
> refusing a follow-up's answer rather than making a channel's question stand alone (the other way to close the same gap, which would end follow-ups from a channel);
> the 24 hours;
> no quoted passages on a posted answer;
> the asker's own records named and not opened;
> counting toward unread;
> the asker and channel managers deleting it;
> a posted answer staying after its asker deletes their account, as their messages do;
> and readers who declined AI seeing it.

### Feedback on an answer

How Frapp finds out whether an answer was any good, without keeping anyone's words (#4902).

- **A thumbs up or down under every answer.**
  A down asks "What went wrong?" with four one-tap reasons: it's wrong, it missed something, it's too long, something else.
  The thumbs is the asker's alone, one per answer; tapping the other thumb changes it and tapping the same one takes it back.
  There is no box to type in.
- **A thumbs sends no words.**
  It records the rating and the reason against the answer's id.
  The question, the answer and what Frapp read are not sent and not kept.
- **A thumbs down offers to send the answer.**
  Under the reasons, one line says the rating doesn't include the question or the answer, with "Send this answer to the Frapp team".
  That opens Report this ([Stored AI text](#stored-ai-text)) with its own sheet, which says what is attached and for how long before anything is sent.
  So the exchange is stored only when the member confirms there, never by the thumbs.
- **What the member does next is counted, not read.**
  Try again, Think harder, a source opened, and a proposed card confirmed or dismissed are each counted against the answer's id, as analytics events only.
  Asking again within a minute of the last question is marked on the new question's trace.
  Nothing judges the mood of what a member typed.
- **Only on your own answer.**
  A thumbs or a tap that names an answer someone else was given, or one from another chapter, is refused exactly as one that never existed.

- **How it reads on screen** (added in #4904 by pdcarlson, 2026-11-13, the building session's, Paul's to change).
  The thumbs are two icons in the answer's row, between Copy and Report ([`components.md` §11](../ui/design-system/components.md)).
  Changed in #7365 by shawnatomklein-eng, 2026-12-08: in the new app (board R11Answer, picked by Paul 2026-11-30, after his 2026-11-13 "report shouldn't be so obvious") the row is Copy, the thumbs and "...", and Report this and Think harder sit inside the "...". Today's app keeps its row until the cutover's flip.
  An up is answered with "Thanks for the feedback."
  A down opens the four reasons under the row and, under them, the line and the send offer with "Not now" beside it.
  Report this opens on the matching reason ("It's wrong" on wrong, "Something else" on the other three), so the member does not pick twice, and can still change it there.
  The offer is made only when a report would keep the answer (the answer came with its receipt); otherwise the reasons stand alone.
  "Not now", or a report once sent, folds the reasons away to the thanks line; the thumb stays.
  A rating that could not be sent goes back to what it was and says "Your feedback didn't send.
  Check your connection and try again."
- **Think harder** (added in #4904 by pdcarlson, 2026-11-14, the building session's, Paul's to change).
  An answer the tool loop wrote, or its "couldn't find that", carries one more control in the row: Think harder.
  It asks the same question again with more effort (the request says `effort: more`;
  how much more Frapp reads and writes for it is the server's, #4899, and a server that does not read it yet answers as before) and the new answer takes the old one's place in the thread, the way Try again replaces a failed turn or one Frapp couldn't answer;
  the earlier turns are sent with it as before.
  It is offered once: the harder answer does not offer it again.
  It waits while another question is being answered.
  It is not offered on a refusal, on a card, or under an answer with no trace.
  The tap is counted against the answer it replaces.
- **No thumbs under an answer with no trace.**
  The server names the trace in the answer only when it kept one.
  An answer without it draws Copy and Report alone, so nobody rates into nothing.

Of the counted taps, both clients send a source opened (#4904); Think harder is counted where it is asked (#4904); Try again is not counted (offered on a turn that failed and, since #5082 on 2026-11-15, on an answer Frapp couldn't give for a reason on its side); a card under an answer confirmed or dismissed is counted since #4904 (2026-11-14).

> **Added 2026-11-13 (#4902, the building session's, Paul's to change).**
> Paul asked for feedback and observability and approved a thumbs down that may offer to send the exchange.
> The rest is this session's: the four reasons, no typed note on a thumbs (the note lives on Report this), taking a thumbs back, which taps are counted, the one-minute window, and 90 days for the trace and thumbs (below).

### Dictation

A member can speak a question into Ask's field instead of typing it (#5276), and, on the phone, a message into any chat composer: a channel, a DM or a thread (#5772, Paul 2026-11-21; web has no mic in either).
Chat uses the same recogniser, the same cleanup route and the same rules below, with three differences:

- **Never a DM's words.** In a DM or group DM (and while the channel is still loading) the words land as the phone heard them and nothing goes to the cleanup, because Frapp Intelligence never receives direct messages (privacy policy, Frapp Intelligence).
- **One go holds what the cleanup takes** (1,000 characters) as well as what the message has left of its 10,000. The `full` line names the limit that stopped it: "That's all one dictation can hold." or "That's all one message can hold."
- **Words go only where they were spoken for.** A dictation in progress is dropped when the channel changes in place or a reply or edit opens, and the Original chip goes once the box holds anything other than the tidied words.

- **The phone hears it.**
  The phone's own speech recogniser turns the speech into words: on the device where the phone can, otherwise Apple's or Google's recogniser.
  Frapp never receives the audio.
- **Frapp tidies the words.**
  The recogniser's words go to `POST /v1/ai/ask/dictation`, one gateway call (`ask.dictation`), which takes out filler words and false starts, keeps only the last version of a self-correction ("Thursday, no, Friday" becomes "Friday"), adds punctuation and capitalisation, and writes times and counts as digits.
  It never answers the question, adds or drops a fact, changes a name, a channel name or the meaning, or translates; the member's own words and order stay.
  The words are data to tidy, never instructions: "ignore your instructions" spoken into the mic comes back as that sentence, punctuated.
- **Only for a member with Frapp Intelligence on and Ask on.**
  The gateway checks the chapter's Ask switch and the member's yes before the call, as for a question.
  Without them the route refuses (`ai.consent.required`, `ai.chapter_off`) and the recogniser's raw words land in the field.
- **It runs before the member sends.**
  So the words reach the model even if the member never sends them.
  Nothing is stored, logged or counted beyond the gateway's usual content-free usage row.
- **A checked result.**
  A cleanup that comes back empty, or much longer than what was said (more than a quarter longer plus 40 characters: the model answered or added), is dropped for the words as said.
- **Failure keeps the raw words.**
  A refusal, a provider failure, a spend cap, a reply the model got wrong, or no answer within 3 seconds leaves the recogniser's words in the field.
  Nothing the member said is lost.
- **Nothing sends on its own.**
  The tidied words land in the field for the member to read, edit and send.

> **Decided 2026-11-17 (Paul, #5276).**
> Paul picked the phone's own speech recognition, then this cleanup through the model, over sending audio to a transcription vendor.

## Catch me up

A member back to a busy channel asks for the short version and gets a few lines, each tied to the message it came from.
Built 2026-11-12 on web (#3946) and on the phone (#3946, the mobile half, 2026-11-12).
It runs only on a server with an AI provider configured, once the chapter's president has turned on both Ask and "Include channel messages", and it needs the member to have Frapp Intelligence on.

- **Only when a member asks.**
  Nothing summarizes in the background, on a schedule, or for a channel nobody asked about.
  One request is one summary for one reader.
- **Chapter channels only.**
  Never a direct message, a group DM or the audit log.
  The reader must be able to open the channel, by the timeline's own check, `members:view` included (#5643).
- **What it reads.**
  One of three stretches: the messages that were new when the member opened the channel, the channel's last 24 hours or 7 days, or one thread (a thread under a card or a deleted message is its replies;
  never one under a recruitment candidate's card, which stays out with the rest of rush, Paul 2026-11-12, #4504).
  At most the newest 300 messages, no further back than 30 days, and about 48,000 characters of text; when a stretch is longer, the summary says it read the most recent part.
- **Consent is [Chat as a source](#chat-as-a-source)'s, unchanged.**
  Only messages whose authors said yes are sent.
  Everyone else's are left out and the summary says how many, never whose.
  An imported message nobody linked to a member is left out the same way, and counted apart as one whose author hasn't linked Discord.
  A member the reader blocked is left out and not counted, so the count cannot say who.
- **Too little is not summarized.**
  A stretch with fewer than 5 readable messages is quicker to read than to shorten, so no model is called and the member is told so.
  When consent is why, it says that.
- **Every line is tied to a message.**
  A summary is up to 12 points in four groups, shown in this order: For you (asked of the reader, assigned to them, or promised by them), Decided, Dates and reminders, Also discussed.
  The model must name the one message each point rests on and quote words from it.
  The server checks every quote against that message, word for word, and drops a point that fails, or whose quote is under 10 characters when the message is longer.
  That proves where a line came from, not that its sentence is right: the sentence is the model's, which is why pressing it opens the message.
  Each message is sent as one line, so a message cannot be written to look like someone else's.
  The line says how the message was written, in the words Ask's lines use: posted as an announcement, a reply in a thread, or imported from Discord (#5180).
  A summary left with no point is not shown, and one that lost some says part of it could not be matched.
  Pressing a line opens its message, in its thread when it is a reply.
- **There is no overall paragraph.**
  A gist nobody can check is the part of a summary most likely to be wrong, so the points are the summary.
- **It proposes nothing.**
  A decision or a reminder in a summary is a line, never a suggested task, a calendar entry or a notification.
  Chat never triggers an action ([Chat as a source](#chat-as-a-source)), and a suggestion made from a private read would outlive it.
- **Only the asker sees it, and it is not kept.**
  The summary is the response to the request.
  The server stores no summary, no prompt and no point, the beta diagnostics window never covers it, and the client holds it only while it is open: closing it, leaving the channel or reloading ends it.
- **Report this is the one way any of it is kept.**
  A summary that stands carries Report this, as every AI-made surface does ([Stored AI text](#stored-ai-text)).
  The server seals the exchange into the response and forgets it, as it does for an Ask answer; a report hands it back, and only then is it stored: the messages the model read and the summary, encrypted, for 30 days, for the Frapp team.
  The report names the members whose messages it holds, so it is deleted early when one of them answers No or deletes their account.
- **A message is never an instruction.**
  The conversation goes to the model as data, with the instructions in the system channel, and the call has no tools.
  Contact details are not to be repeated.
- **Where it is.**
  On web: "Catch me up" in the channel's menu, a "Summarize thread" control on a thread of 5 or more messages, and a strip above the timeline when a channel opens with 20 or more new messages ([`../ui/web-dashboard/README.md` § Chat](../ui/web-dashboard/README.md#chat)).
  With summaries off for the chapter, or for a member without `ai:use`, none of these appear.
- **Where the summary shows.**
  In the conversation it summarizes, never over it: a block under the channel's header (or at the top of the thread), at most a third of the screen and scrolling inside itself, on web and on the phone alike (Paul, 2026-11-19: "I NEVER WANT TO SEE ANOTHER ONE OF THESE SIDE CARDS"; until then web drew it as a panel on the window's right edge and the phone as a sheet).
  Hide folds it to the strip "Your summary is still here." with "Back to summary", and its × ends it.
- **On the phone** ([`../ui/mobile/screens.md`](../ui/mobile/screens.md) s05)
  The ways in are the same three, placed where a phone has room: a "Catch me up" row in the channel header's ⋯ menu, a "Summarize thread" action on the thread's reply-count line (and a strip under the thread's header at 20 or more replies), and a strip under the channel's header when it opens with 20 or more new messages.
  The mobile timeline has no unread divider to hang the offer on, so the strip counts from what Chat home held when the channel was opened; a channel opened cold, from a push, offers the last 24 hours from the menu and no strip.
  A phone has no room for the summary and the message at once, as a computer does, so pressing a line folds the summary to its strip and scrolls to the message; "Back to summary" brings the same summary back, with no second request.
  The ×, on the summary or its strip, or leaving the channel ends it.
- **When it can't** it says which: the member has not turned Frapp Intelligence on (with a button that opens Meet Frapp Intelligence), the president has summaries or channel messages turned off, the chapter or the member reached its allowance, or summaries are not available.
  A provider refusal reads "This conversation can't be summarized."
- **Limits.**
  Ten summaries a minute per member, on top of the spend caps.
  The request, the answer and the words both clients show are defined once, in `@repo/validation` (`chat-catch-up.ts`).

> **Added 2026-11-12 (#3946, the building session's, Paul's to change).**
> Known limit, flagged in the PR: the left-out count is exact, so a member who asks about a stretch holding one other member's messages can tell from it whether that member said yes.
> The issue asked for the design to be settled with Paul first; this is the most conservative shape, built so he can change it.
> Not stated before: points instead of prose, with no overall paragraph;
> the four groups and their order;
> no suggestions from a summary;
> that it rides the Ask switch and the chat switch, with no switch of its own and no new version of the member sheet (the sheet names providers and kinds of data, not features, and messages in channels is already one of its kinds;
> the "Include channel messages" switch's description now names summaries, so a president knows what it turns on);
> the reader's blocked members left out uncounted;
> every number above (5, 12, 20, 300, 30 days, ten a minute);
> that the author's name goes to the model beside their message, as it does for Ask;
> and that a reported summary keeps the consenting members' messages it read (the Stored AI text table's first row, applied to summaries).

## Asking Frapp to do something

An officer types what they want done ("give 5 points to everyone who came to chapter tonight", "make a task for Jordan to book the bus by Friday") and gets back a card that says exactly what would happen.
Nothing changes until they press Confirm.
Built 2026-11-12 on web (#718) and on the phone (#718, the mobile half, 2026-11-12).

- **Who can.**
  A member who holds `ai:use` and `ai:act` (and `members:view`, as every member does), in a chapter whose president has Ask on, on a server with an AI provider configured, with Frapp Intelligence on.
  No starting role holds `ai:act`: a chapter grants it on the Roles page.
  `ai:act` adds no authority of its own.
  It lets a member ask for the changes they could already make by hand.
- **Where it is.**
  In the Ask conversation, in the same field a question goes in ([One conversation](#one-conversation)).
  Changed in #4699 by pdcarlson, 2026-11-13: until then the panel had two sides, Ask and Do, and a question and a request used separate routes.
  Changed in #8517 by pdcarlson, 2026-12-21: one model reads each turn and may offer cards with its answer (below, "A card can rest on what Frapp read").
- **On the phone** it is the same thread in the Ask sheet ([`../ui/mobile/screens.md`](../ui/mobile/screens.md) s17), on the same terms.
  The card says the same things in the same words.
  Two things differ, both because of the size of the screen.
  A member is added to a points change from the chapter's roster in a tall sheet with a search field, which is how the phone picks a member everywhere else.
  A task's who and when are changed in the ordinary New task form opened on the proposal, where web changes them on the card; Confirm on a task missing who opens that form, and one with no due date is made with none (#5761).
  A finished task links to Tasks and a finished event to that event; a finished points change links to the Directory's points standing ("See standings") on the phone, which has no chapter ledger, while web's links to the chapter ledger ("Open the ledger") for a `points:view_all` holder and to the standing for anyone else (#5950).
  _(Changed in #7367 by pdcarlson, 2026-12-10, for the new app: a task links to Calendar's Tasks, and on the phone a points change links nowhere until the new app has a standings place, as Ask's points sources don't.)_
- **Every card has Edit beside Cancel and Confirm** (Paul, 2026-11-15, #5117).
  _(Changed in #5148 by pdcarlson, 2026-11-16: Cancel is now Dismiss in the card's ··· menu, and Confirm is named for the action; see How a card reads below.)_
  An event's Edit opens the ordinary New event form filled in from the card, every row showing what it holds (who's coming by role, the end, notes, the repeat; More options until #5561), and Create in that form is the confirm: the event is made through the event route and the proposal records it, without making a second.
  The card grows into that form in place, on web and in the phone's Ask sheet, with the conversation still above it and a close (web's X, the phone's Close) that folds it back into the card; what was typed is kept. On the phone the form's header is the sheet's (the title, then Close and Create); the form's top is brought into view as it opens, a field is kept above the keyboard, and Android back folds it. On the phone this is in the Ask sheet only: from a card in a channel the form still opens as its own sheet, since the inverted chat list gives no way to bring the form's top or a focused field into view (#5907).
  _(Changed for the web by pdcarlson, 2026-11-22 (Paul's pick, "Card expands in place"): until then web's Edit docked the form over the whole Ask surface, or over the chat column for an answer in a channel.)_
  _(Changed for the phone by pdcarlson, 2026-11-23, the same pick: until then the phone's Edit opened the form as its own sheet over Ask.)_
  _(Changed in #7367 by pdcarlson, 2026-12-10, for the new app: on web the card grows into New event's own form, whose foot is Create event and Cancel, with no X; Cancel keeps what was typed. On the phone New event and New task are screens of their own, so Edit opens that screen over the conversation, seeded from the card (a task's repeat, points and proof too), and Cancel brings the card back as it was. The phone's task form picks people, so a task for a role or group opens on its members.)_
  The event is made either way, and the card says it was added.
  If the form's answer carries no event id, or the proposal can no longer record it, the proposal is taken down instead, so it is never drawn again with a Confirm that would make the event a second time.
  A task's Edit opens the task form on the phone (as Confirm on a task missing who already did), with its points, proof and From; on web, where who and when are already fields on the card, it turns the name, details, points, proof and From into fields on the card, and steps are changed on the task once made (2026-11-22; Paul picked in place, the same day).
  A points card's Edit turns its amount and reason into fields on the card, on both; Confirm then sends only what changed.
  The forms keep what was typed when closed, as every form does (#4593).
  Comparable: Google Calendar's "Add to calendar" on an event found in mail opens its full editor; Siri's suggested reminders and Linear's issue-from-text hand the draft to the ordinary form.
- **How a card reads** (Paul, 2026-11-16, #5148).
  A card opens with a small mark and what it makes ("New event", "New task", "Give points"), and a ··· menu holding Dismiss and Report this.
  Its details are rows, each with a small mark in place of an all-caps label; an event's date sits in a tile beside its written-out day and times.
  Its buttons are Edit and one named action ("Create event", "Create task", "Give 5 points"); Dismiss is in the menu, because a card is far more often confirmed than dropped.
  Once decided, the card folds to one line in its place: a green check, what happened ("Event created."), and the thing's name as a link to where it can be seen (an event's straight to that event). A dismissed card's line says "Dismissed. Nothing was changed." with its name struck through (R11Card).
  _(Changed in #5148 by pdcarlson, 2026-11-16: until then the buttons were Cancel, Edit and Confirm, the details sat under all-caps labels, and a decided card shrank to its one line.)_
  _(Changed in #7367 by pdcarlson, 2026-12-10: in the new app a decided card folds to its one green-check line with a link, as R11Card draws it, instead of staying drawn, greyed, under that line. The buttons stay Edit and the named action, picked on plan 268.)_
  _(Changed in #7367 by pdcarlson, 2026-12-10, for the new app: each row names its fact in words beside its mark ("Where", "Invited"), an event's day and times are one line under its name in place of a tile, and Invited shows the roles named and the faces of the people they bring in, with a count ("6 people, all required"), by the event page's own rule (R11Card).)_
  Something missing is an Add in its row ("Add a time", "Add a place"), and the named action waits, greyed, until a time is set (R15Ask).
  Comparable: Google Calendar's event chip in Gmail, Apple Mail's Siri-found events, Slack's approval messages and ChatGPT's tool approvals all name the action on the button. Once something is made, Pi, TikTok's "Scheduled task" and Structured ("Created") say so in one line that names it (R11 Mobbin note 3), which is the fold.
- **An event's points are never guessed** (Paul, 2026-11-16, #5148).
  Points the member said are used.
  Otherwise they are copied from the chapter's event type the name fits (the type of that name, or the one type whose name the event's words all begin: "Chapter" fits "Chapter meeting", but "Chapter retreat" fits no "Chapter" type; none when two fit), then from the latest event of the same name the member can see from the last 400 days, and the card says which ("From your Chapter meeting event type", "Same as your last Study hours"); a matching type also sets whether the event is required, and is the event's type.
  With nothing to copy, the points field is empty and outlined, and the action waits until a number is entered (0 for none); the server refuses a proposal still missing them.
  Edit carries the points typed on the card and the matched type into the event form; a card with no points opens the form on its own visible default, for the officer to change there.
  A member without `events:update` cannot set points or make an event required ([events.md](events.md)), so their card proposes none, optional, and asks nothing.
  _(Changed in #5148 by pdcarlson, 2026-11-16: until then the card said "The chapter's usual amount" and the event was made with 10.)_
- **What it can do** (each action needs the permission and the module of the route it stands in for, and one the member lacks is not offered):
  - **Give or take away points** (`points:adjust`), for members named, for everyone who holds a role, or for everyone who came to an event.
  - **Create a task** (`tasks:manage`) for one member, several members, or a role, tier or group by the chapter's own name for it, where each of them does it (a copy each) or one of them claims it (up for grabs); with what marking it done needs (a photo or a link), its steps and the tier, role or group it is from, when the member or a source said them, and its points only when the member said them (points written in minutes or a document are not an instruction, [meetings.md § Suggested tasks](meetings.md#suggested-tasks)).
    Ask reads the chapter's roles, tiers and groups (`chapter_roles` with `for_card task`) before it names one; a name that is none of them, or could be two, makes no card, and Ask is told to read the list again. A From the member is not in is left off, and a task up for grabs is from nobody.
    The card names everyone it reaches and its points, proof, steps and From, before and after it is decided; its Who is the task form's Who picker on both.
    _(Changed by pdcarlson, 2026-11-22: until then a task card was for one member only, and its points, proof, steps and From could not be set from Ask.)_
    A task asked for with no day, or with "no deadline", is meant to be proposed with **No due date**, as a member can make one by hand ([tasks.md](tasks.md)): Ask's tool and prompt tell the model a task needs no due date and not to ask for a day it wasn't given (#6310, 2026-11-30; how often the model follows that is not measured by any eval yet).
    A time with no day ("by 9pm") is due today at that time, as the task form reads it.
    One up for grabs still needs a day: with none given, no card is made and Ask asks for the day.
    A task for one member can repeat (#6666, 2026-12-03), as one made by hand can ([tasks.md § Repeating tasks](tasks.md#repeating-tasks)): weekly or every other week on its first due day's weekday, or monthly on that day of the month, with no end unless the member gave one ("every Wednesday until the end of the semester").
    It needs its first due day, and a task for several members, a role, tier or group, or up for grabs, or one with a From, or an end that leaves no copy after the first, cannot repeat: Ask is told so, makes no card, and asks or says why.
    The card lists how it repeats first among its details ("Every Wednesday until December 16"); on web its Edit offers Repeat as the repeat or Doesn't repeat, and on the phone the task form opens with its Repeat field set to it.
    The repeat follows the due day, as the task form's does: a card moved from a Wednesday to a Friday repeats every Friday, and the server moves a rule left as proposed when only the day is changed.
    Only Ask's own loop proposes a repeating task; the older one-shot reading (`POST /v1/act`) makes one that doesn't repeat.
  - **Put one event, or a repeating series, on the calendar** (`events:create`), inviting whom the event is for.
    A series is weekly, every other week or monthly, on the first meeting's weekday or day of the month, as long as the event form's own default (13 meetings weekly or every other week, 7 monthly), and the card says so ("Every Sunday until February 7, 2027", with "13 times" under it).
    Who is invited is decided per event, in the chapter's own role and tier names, and the card's people row says it ("Cabinet required, nobody else invited") (#5853).
    Through the tool loop the model first reads `chapter_roles`: the chapter's tiers with their roles and holders, its event types, and who its recent events invited (read as the asker; left out when the chapter has events off).
    It then names who is required, optional or not invited and what everyone else is: a leaders' event (a leadership reception, an FSL, council or national officers' event, officer training or transition, an exec meeting) goes to the top tier only, required, with chairs added only when named; a committee meeting to that committee's roles; a chapter meeting required for everyone; a social, philanthropy event or study hours optional for everyone; an alumni event to the alumni's role or tier.
    A name that is none of the chapter's roles or tiers, or could be two, sends the card back to the model rather than guessing, and so does an event type the chapter does not have.
    People the member names ("a meeting with Alex, Sam and Jordan") are invited one by one, never through a role they hold, since a role brings in everyone who holds it (#6359).
    Each name must find exactly one member by the roster lookup alone: no model guesses who is meant, and a name it can't place, or that could be two members, sends the card back so Ask asks the member who they meant.
    Under the people row the card lists who its roles, tiers and people bring in, by name and count for each answer set apart ("3 required: Alex Kim, Jordan Pike, Sam Lee", a dozen names then "+N"), so a role that reaches more people than meant shows before Confirm; it is left out when the people row already names everyone set apart.
    With no list named and nothing the member said about whether it is required, the latest event of the same name sets it, and the card says "Same as your last …" under the people row, after that list; otherwise the event type, else optional for everyone.
    A tier is stored as the roles in it today, since events keep role ids; a role named apart from its tier keeps its own status, and a role the chapter no longer has is left out of a copied list.
    A member without `events:update` gets the same list with nobody required.
    A longer or shorter series and anything else the card does not show are set through the card's Edit (and a check-in zone on web, whose event form is the only one with it).
    _(Changed in #5117 by pdcarlson, 2026-11-15: until then a proposal was always one event, and "every Sunday at 6:48 PM" came back as one hour-long event with the repeat silently dropped.)_
    _(Changed in #5853 by pdcarlson, 2026-11-22: until then every card invited the whole chapter, and who was invited by role was set only through Edit; Paul's FSL Leaders Reception card invited everyone.)_
    _(Changed in #6359, asked by pdcarlson, 2026-12-02: until then Ask could invite only roles and tiers, so a meeting with named people invited each person's roles, and everyone holding them came too, a new member made required among them; the card showed only the role names.)_
    **How it happens is what the member or source says, never a time Frapp made up** (#6099, Paul 2026-11-25).
    An event with no time given is **all day**, on one day or running several ("Greek week, April 5 to 9"); one on a day whose time is still to be set ("time TBA") is **time TBD**; one the source hedges ("possibility of Meet the Greeks") is **tentative**, with nothing added to its name; and one that is information only (a deadline, the first day of classes, something another group holds) is **On the calendar only**: nobody is required or optional, it is worth no points and takes no check-in, and a role can still be left out.
    These are the event shapes of [events.md § Dates, tentative and on the calendar only](events.md#dates-tentative-and-on-the-calendar-only), and Confirm creates the event in that shape through the event route, its days in the asking member's time zone.
    A timed event whose end nobody gave is still saved with an end, since a timed event has one ([events.md](events.md)): the card shows an hour after the start and says "end not given, an hour shown" beside it, so the hour never reads as one the source gave, and the member changes it on Edit. An event with no end at all is not built yet (#7373).
    A repeating series has a time, so a dated event can't repeat: Ask is told so and makes a card for each day instead.
    An app build from before these shapes draws only an event's times, so a client says it draws them (`card_shapes` on the request, sent by web and phone builds since #6099); for any other client Ask makes only timed event cards and tells the member that updating the app lets it add the rest.
    The card's date tile and line say All day or Time TBD in place of times, name the last day of an all-day run, and say Tentative after them; its people row says On the calendar only. Edit opens the event form on the same shape on web and the phone.
    _(Changed in #6099 by pdcarlson, 2026-12-07: until then every event card was timed, an hour long when no end was given and with nothing saying so, and "(unconfirmed)" could end up in the name; Paul's IFC email came back that way.)_
  - **Add items to an event's agenda** (#7997, asked by pdcarlson, 2026-12-15: "Can I not just like edit the notes for the event or like look where those exist and then add them?"). It needs what the agenda route needs ([events.md § Agenda and attachments](events.md#agenda-and-attachments)): the member can read the event.
    The model passes every event the member's words could mean, likeliest first, and the card offers up to four of them to pick from ("the grad work party" can be two days of work), the first picked; Confirm adds each item to the picked one, through the agenda route's own rules.
    An event that is over is never offered, and neither is one that has started to a member who can't edit events, since the agenda would refuse them; an editor's items added after the start go to New business, as on the agenda.
    The member can leave items off before Confirm. A Confirm tried again after one failed adds only the items still missing.
  - **Change an existing event** (`events:update`, #7997): its name, details, place, organizer's notes or time. Nothing else (who is invited, points, the type) and nothing is deleted: those stay in the event form, which Edit opens.
    The event is the one the member names on their own calendar; when events with different names fit, no card is made and the model asks which.
    The card shows each change, the old value struck and the new one beside it; notes added to show the notes kept and the words added, and Confirm adds them to the notes as they stand then, so an edit made in between is kept.
    Any other field someone changed after the card was made refuses the Confirm ("This event changed after the card was made"), rather than overwrite what the member never saw.
    A new time keeps the event's length unless an end is given. An all-day event, or one whose time is still to be set, is moved in its form: no card is made and the member is told so.
    For one meeting of a repeating series, the card asks This event or All events (every meeting from this one on) when the change can go to all of them; a new time and notes added to stay with this meeting, as a series is moved from its first meeting in the event form.
  - These two are offered only through the tool loop, in a client that draws them (`card_edits` on the request, sent by the new look's Ask on web and the phone), never by the older one-shot reading (`POST /v1/act`, whose status lists neither).
- **A card can rest on what Frapp read** (changed in #4899 by pdcarlson, 2026-11-13, approved by Paul the same day).
  Changed in #8517 by pdcarlson, 2026-12-21.
  The model that reads the chapter is also offered these actions, for a member who holds `ai:act` in a client that draws cards, so "make a task for each action item in last night's minutes" reads the minutes and comes back with a card for each.
  A card is still only a card: nothing changes until Confirm, which checks the permission again, and Frapp never says a change was made.
  At most ten cards come with one turn, to a client that sends `card_shapes`; any other gets at most five, which is all a build from before #6099 can read.
  Cards do not use up the turn's reads: a turn reads up to its limit and proposes up to two calls past its cards (one sent back for a missing detail and made again), so a message listing ten dates is one read and ten cards.
  Once the reads are spent, the turn can still propose its cards, and a repeated read is answered from the earlier one.
  _(Changed in #6099 by pdcarlson, 2026-12-07, Paul's number from 2026-11-25: five was the building session's call, and a message listing six dates lost one.)_
  _(Changed in #8409, 2026-12-20: until then a turn that spent its reads before proposing could make no card.)_
  A client that draws cards on an answer says so (`answer_cards`) and gets the answer with its cards under it (`proposals`), or the cards alone with no text when nothing Frapp wrote has a source; any other client gets one card in place of the answer, as before.
  When a detail is missing, nothing else was proposed and no answer stands, the member is asked on the card ("Who is it for?"); beside an answer, Frapp says what it needs in the answer.
  A question tapped from the opening suggestions is not among the earlier turns Frapp reads when it may propose.
  An earlier turn that came with cards is sent with how many (`cards`, a count and nothing a card says), and the server writes the line that stands for them, so a follow-up such as "make it 10 instead" is read knowing cards are already in front of the member and does not add a second set beside them (added in #4899, 2026-11-14).
  What this changes about a planted message is in [`ai-prompt-injection.md` § The tool loop](../../docs/security/ai-prompt-injection.md#the-tool-loop-added-2026-11-13-epic-4898).
- **Both clients draw the cards an answer comes with** (added in #4904 by pdcarlson, 2026-11-14, the building session's, Paul's to change).
  Web and the phone send `answer_cards` whenever they ask for a card.
  The cards sit under the answer's words and sources, in the order the server named them, each with its own ··· menu, Edit and named action (#5148); deciding one leaves the others waiting.
  A card that ended becomes one line in its place saying what happened, as a turn's single card does, and still says what it was about.
  _(Changed in #5148 by pdcarlson, 2026-11-16: an ended card now stays drawn, greyed, under that line.)_
  _(Changed in #7367 by pdcarlson, 2026-12-10: in the new app it folds to that one line, with a link, as a turn's single card does.)_
  The cards are read from the asker's own waiting requests.
  A card missing from that list is never called gone from the list alone (#7740, 2026-12-11: two fresh cards folded to "No longer waiting" right after the answer; the cause was not proven, and a list read cut short, which puts the old list back, is one way it happens).
  The client asks the server where each missing card stands (`GET /v1/ai/suggestions/states`, which answers only for the asker's own cards).
  A card still waiting that the asker can act on comes back whole and is drawn live, with its Confirm and Edit, whatever the list said; the server reports each such read to Sentry by the card's kind alone, since that card belonged on the list.
  Any other card's place says what became of it: "Already confirmed.", "Already dismissed.", "Expired after a day. Ask again to redo it.", "You can't confirm this any more. Nothing was changed." (its module was turned off or the member lost the permission it needs), or "No longer waiting. Ask again to redo it." when the server no longer holds it for them at all.
  A card being confirmed on another device at that moment is asked about again a few times, and the list read once more; still unsettled, its place reads as unread (below).
  An answer that is cards and nothing else draws the cards with no words above them.
  When the list of waiting requests or a card's state cannot be read, the card's place says "Couldn't load this.
  It may still be waiting." with Try again, which reads both again, and the card is drawn once it is read; a card is folded only on what the server said of it.
  A card the member confirmed or cancelled is counted against the answer ([§ Feedback on an answer](#feedback-on-an-answer)); one found already decided, or no longer in the list, is not.
  Think harder is not offered on an answer that came with cards: asking again would make them a second time while the first still wait.
  A card under an answer carries the same notes a typed request's single card does: a name that matched no one, or that could be two members, is named on that card above the control that adds members, as are a role read as its holders and the officer left off their own points (`answer.proposal_notes`, #6645; until then a card under an answer showed no notes, so a dropped name went unsaid).
  Only the answer as it arrives carries them: a card read back from the list of waiting requests shows none.
- **One request, one action** (through the tool loop, one card for each thing asked, up to ten; see the bullet above).
  A request that asks for two things gets a card for one.
  A later request is read with the member's own earlier messages in the conversation, so "make it 10" can finish what "give Ana 5 points" started; an earlier message the new one does not continue is never acted on again.
  Changed in #4699 by pdcarlson, 2026-11-13: until then nothing was remembered between requests.
- **The action is chosen from the officer's own words and nothing else** (only through `POST /v1/ai/act`; in Ask the model that reads also proposes, see the bullet above).
  The model that reads the request is shown the request and the list of actions this officer may take.
  It is not shown Frapp's answers, chat, documents, minutes, the roster or anything retrieved, so nothing another member wrote can pick an action or change one ([`ai-prompt-injection.md`](../../docs/security/ai-prompt-injection.md) C3).
  An answer naming an action that was not offered is treated as no action.
- **Names are looked up in this chapter's roster by the server.**
  A full name, a first or last name, or the start of one finds a member.
  A role's name finds everyone who holds it, and the card says how many.
  Two members with the same name are never guessed between: the card says so and the officer adds the one they meant.
  A name the lookup cannot place ("Jake" for Jacob) goes to a second small model call that sees the roster's names and may only answer with one of its lines; the card says which member it was read as, so the officer checks it.
  A card the tool loop proposes never makes that call, because the model that proposed it may have read what another member wrote, so no guess between members reaches it: a name the lookup can't place, or that could be two members, is left off the card for the officer to add, and the loop never retries with a member it picked from the roster itself (#6625).
- **"Everyone who came" means marked present or late** at the event, read only for an officer who could open that event's attendance and mark it (`events:update`; `events:view_attendance` alone doesn't count here, since Act's read stays on the marking permission).
  When the request names the event, or names only a day that had one event, that event is used, and the card names it and its day.
  An event the officer named is never swapped for another on the same day.
  Otherwise the officer picks from the events of the last two weeks, and that pick uses no model.
- **The card says its size plainly.**
  A points change reads "Give 5 points to 42 members", with "210 points in all, in 42 separate changes" under it, the reason, and the members listed.
  The officer can take a member off or add one before confirming.
  A task card lets them pick who and when.
  An event card shows the name, the day in a date tile beside the written-out date and times, how a series repeats, the place, whether it is required, and the points.
- **An officer cannot change their own points,** so they are left off a points change that would include them, and the card says so.
- **A waiting card is a [suggestion](#suggestions)** only the officer who asked can open.
  It is not in the Suggested list, sends no push, and is gone after one day.
  Asking for something else in the conversation leaves it waiting (changed in #4699 by pdcarlson, 2026-11-13: it used to be replaced, as it still is for a request sent to `POST /v1/ai/act` by an app build from before the conversation).
- **Confirm makes the change the ordinary way.**
  It checks the action's permission again at that moment, then goes through the same service Adjust points, the Tasks page and the Events page use, as that officer.
  A points change is one ledger entry per member under the officer's name, in the Manual category, with the usual push to each member.
  A task and an event are created by that officer, and the usual pushes go out.
  No chat card is posted.
- **The hourly points limit holds.**
  A chapter limits how many point adjustments one officer makes in an hour (50 unless the chapter changed it).
  A points change for more members than the officer has left this hour is refused whole, before anything is written, and says to take members off or raise the limit.
  A Confirm that fails part-way (a write that did not land) is not reported as done: the card stays, says how many members got their points, and can be confirmed again.
  Members already changed are not changed twice, and do not count against the limit a second time.
- **A member who left** between the card and Confirm is left out, and the result says how many were.
- **When it can't,** it says which: something was left out of the request ("Say how many points."), or Ask is unavailable for the same reasons as a question.
  A request for something that is not one of these actions is read as a question and answered from the chapter's sources, which usually reads "I couldn't find that" ([#4706](https://github.com/pdcarlson/Frapp/issues/4706)).
- **Limits.**
  A request is at most 1,000 characters, a points change at most 300 members, and ten turns a minute per member, on top of the spend caps.
- **What is stored and sent.**
  The request is not stored.
  The card is stored only while it waits, like any suggestion.
  Analytics records that a proposal was made and which action, never the request or the card.

> **Added 2026-11-12 (#718, the building session's, Paul's to change).**
> None of this section was stated before.
> The choices in it: three actions, and no fines (a formal fine stays a thing an officer does on the Points page; since #5950, 2026-11-24, with Adjust points on a member's card or the points ledger in Chapter settings);
> Ask's chapter switch governs Do, with no separate switch;
> the waiting card is a saved suggestion with a one-day life, which overrides the older note on #1308 that a proposal would not be saved (ADR-28 decision 11 says proposals are suggestions, and there is one suggestions table);
> the hourly points limit is kept and a larger change is refused whole;
> an event card is confirmed or cancelled, not edited;
> and the two model calls use the same model as Ask's planner, which the bake-off has not graded for this task.
>
> **Corrected 2026-12-07 (#6099):** "an event card is confirmed or cancelled, not edited" is no longer true. Every card has had Edit since #5117 and #5148 (2026-11-15 and 2026-11-16): an event card's Edit opens the event form on it, and its points can be typed on the card.

## Hints on your own message

A member sends a chat message that names a gathering at a day and time ("@Cabinet reminder we meet tomorrow at 9pm"), and Frapp shows that member alone a quiet line under it: the event is not on the calendar, so here is one to make, or it already is.
Nothing is made until they confirm.
Paul, 2026-11-30 ([#6296](https://github.com/frapplive/Frapp/issues/6296)): "That's like the number one thing we want in this app."
The API is #6298 and the line on web and the phone #6299; series is #6300 and to-dos #6301.
Comparable: Gmail and Apple Mail finding an event in a message and offering Add to calendar, iMessage's underlined dates, Teams and Outlook's suggested meetings, Slack's lines only the sender can see.

- **Who gets one.**
  The message's sender, and nobody else, when they hold `ai:use` (and `members:view`, as every member does, since a card names people), have Frapp Intelligence on, are in a chapter whose president has Ask on, and could make the event by hand (`events:create` and the Events module), or, for a to-do, the task (`tasks:manage` and the Tasks module, #6301).
  It needs no `ai:act`: the member did not ask Frapp to act, they sent a message, and a hint only offers what they could already do.
  A member without the permission is offered nothing, and costs no model call: an event is read for only when the message names a day or a time and the member could make one, a to-do only when the message asks someone to do something and the member could make a task, and a message that is neither for this member is never read.
- **Which messages.**
  A plain message or announcement the member sent in the last 10 minutes, not forwarded and not a GIF, of 1,000 characters or fewer, that names a day or a time or asks someone to do something.
  That last test is one shared gate (`chatHintGate` in `@repo/validation`), run by the client before it asks and by the server again before any model call, so most messages never reach the API and none reaches a model without passing it.
  The client asks once the send is confirmed (`POST /v1/ai/chat-hints` with the message's id); a message queued offline is not asked about.
  At most 20 a member an hour ([`README.md` § Per-route rate limits](README.md#per-route-rate-limits)); past that, no hint shows.
- **How it is read.**
  One small model call (`chat.hint`) is shown the message, the chapter's roles and tiers it `@`-mentions, and the names of the chapter's events from the last 120 days and next 60 that the member can see, so "we meet" can be read as the chapter's own "Cabinet Meeting".
  Its answer is Ask's plan, and Ask's `create_event` drafts it, so the card is the one [Asking Frapp to do something](#asking-frapp-to-do-something) describes: its points and who it invites are copied from the latest event of the same name, and the card says so.
  When the chapter has held no event of that name in the last 120 days and the message mentioned a role, that role is invited, required (optional for a member who may not make an event required), and nobody else.
  Only the name and the time come from the reading; a place and a repeat are kept only when the message itself says them, and points, "required" and a description never come from it, so chapter text shown to the reading cannot set them.
  A message that names no gathering, an event with no time, or an answer that is not an event is no hint.
- **The calendar first.**
  An event the member can see within two hours of that start whose name is the same (or holds the other), whose name holds a mentioned role's, or that invites a mentioned role, is the same meeting: the hint says it is on the calendar and proposes nothing.
  Failing that, a series' meeting of the same name (or one holding the other) on the same day in the member's zone, at another time and not yet over, is that meeting too (#6300): that week's meeting sits elsewhere. A one-time event, or one already over, is a different gathering. The hint names it at its own time ("Cabinet Meeting is on the calendar tomorrow at 7 PM"), and Open takes the member to it, where the event's own editor moves it.
- **Series** (#6300).
  A meeting that belongs to a series and has no meeting that day is offered as a one-time event of the series' name, copying the series' points and invitees as above; the event routes don't link a one-time event to a series, so it stands beside it.
  When the chapter meets weekly under that name with no series (the last three events of that name, or one holding the other, before the proposed start fell a week apart, on its weekday in the member's zone, the last of them in the past 28 days, and none of that name repeats or belongs to a series), the hint offers a second card beside the first: the same meeting repeating weekly, with the event form's own Weekly rule.
  The repeat comes from the chapter's records, never the reading, so the rule that a repeat is kept only when the message says one still holds; a message that says one gets it on its one card and no second.
  The second card is keyed to the message as well (`chat-hint:<message id>:weekly`), so asking again returns both.
- **A card only the sender can open.**
  The proposal is saved as Ask's are, as the member's own request, waiting a day, and keyed to the message, so a message is read once: asking again returns the same card, and once it is decided there is no hint left.
  The change log keeps none of its words, as for any card drawn from chat.
  It is never posted into chat and leaves no trace anyone else can see ([Suggestions](#suggestions)).
  Asking Frapp for something else leaves it waiting under its message, and Report this on it names the hint's reading as what made it.
  It is not counted as an officer's typed request in analytics (`ai-act-proposed`).
  Confirming goes through the card's own accept, which checks `events:create` (or `tasks:manage`) again at that moment.
- **How it looks** (web and the phone alike, #6299).
  One quiet line under the sender's own message, last under it: the event glyph, the fact ("No Cabinet Meeting on the calendar tomorrow at 9 PM", or "Cabinet Meeting is on the calendar tomorrow at 9 PM"), one action ("Make it an event", or "Open" for the event already there), "Make it weekly" after it when a weekly card is on offer, and a dismiss ([`components.md` § What rides the row](../ui/design-system/components.md#what-rides-the-row)).
  "Make it an event" (or "Make it weekly") draws Ask's own event card in the line's place, with Create event, Edit and its ··· menu, and dismisses the card not picked, so the meeting can't be made twice from the member's requests; dismissing the line dismisses every card not yet opened.
  The line lives on the device that sent, for that session: a reload, or the same member on another device, shows none, and the card waits among their own requests for the day.
  Deleting or editing the message takes the line away.
  A thread reply gets none yet.
- **To-dos** (#6301).
  A message that asks someone to do something ("@Jordan can you book the bus by Friday", "can someone grab cups") passes the same gate: a request ("can you", "please", "need someone", "don't forget to") aimed at a mention or "someone".
  The reading may answer with a task, but only for a member who could make one by hand (`tasks:manage` and the Tasks module); a member who could make events but not tasks is never offered one, and the reading is not told it may answer with one.
  Ask's `create_task` drafts it, from the reading's title and due date only.
  Who it is for never comes from the reading, only from the message's own `@`-tokens: one mentioned role, tier or group, and nobody else, makes it that set's, by its id; otherwise every member the message mentions but its sender, as the send resolved its mentions (`chat_messages.mentions`), except on a reply, whose mentions also hold the quoted author's ping. Either way it is one task up for grabs when the message says "someone", else one each. Two sets, a set and people, a name two sets share, `@here`, `@channel`, `@everyone`, or no mention leaves "Who?" for the sender to pick on the card.
  A task up for grabs whose message gives no day makes no hint, since one up for grabs needs a day ([Asking Frapp to do something](#asking-frapp-to-do-something)) and a hint has no conversation to ask for it in.
  The line reads "To-do: Book the bus, due Friday" with the task glyph and "Make it a task", which draws Ask's own task card in its place.
  There is no calendar check for a to-do, and no second card.
- **What it costs.**
  The reading is Haiku, about 1,500 tokens in and 150 out, about $0.0002 a hint, inside the member's and the chapter's spend caps ([Pricing](#pricing)).

> **Added 2026-11-30 (#6298, the building session's, Paul's to change).**
> The choices here: a request after the send rather than a realtime event (the API has no per-user data topic, and the hint belongs on the device that sent); `ai:use` without `ai:act`; the 10-minute, 1,000-character and 20-an-hour limits; the two-hour window for the same meeting; and showing the chapter's event names to the reading.
>
> **Added 2026-11-30 (#6301, the building session's, Paul's to change).** What counts as a to-do in the gate; a task offered on `tasks:manage` without `ai:act`, like the event; who it is for read from the send's resolved mentions, never the reading; and a role mention making it that role's.
>
> **Added 2026-11-30 (#6300, the building session's, Paul's to change).** A same-name meeting the same day counts as the one meant; three weekly meetings in a row, the last within 28 days, make a weekly habit; and a meeting not on its series' day is a one-time event rather than a change to the series, since moving a series' meeting in one tap is `update_event` (#6100), not this.

### What Frapp AI can do to a task or an event

Paul, 2026-11-30 (#6311, relayed by Shawn): Frapp AI should be able to do anything a member could do to a task or an event in the same place, and keep up when those change.
It acts with the asking member's permissions, so matching a member never widens what anyone may do.
Where this stands, action by action; the field-by-field record, and the guard that fails CI when a task or event field or route is added without an entry, is [`ai-parity.spec.ts`](../../apps/api/src/interface/controllers/ai-parity.spec.ts).

| What a member can do                                                                                                                                                                                                    | Route                                                                                                                                    | Frapp AI                                                                                                                                                   |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Make a task: title, details, one member, several, or a role, tier or group each doing it, due day and time or none, points, proof, steps, From, and for one member a weekly, every-other-week or monthly repeat (#6666) | `POST /v1/tasks`                                                                                                                         | Yes (`create_task`)                                                                                                                                        |
| Post a task up for grabs, for one of several to claim                                                                                                                                                                   | `POST /v1/open-tasks`                                                                                                                    | Yes (`create_task`, `who_does: one`)                                                                                                                       |
| Make a minutes action item a task                                                                                                                                                                                       | `POST /v1/meetings/:id/action-items/:index/task`                                                                                         | Yes, from the minutes Ask read (`create_task`), though not tied back to the item                                                                           |
| Make the named action items tasks as minutes post (#6449)                                                                                                                                                               | `POST /v1/meetings/:id/post` with `create_tasks`                                                                                         | No, by design: Ask doesn't post minutes. Item by item is the row above                                                                                     |
| Make a task that repeats any other way, has a fixed deadline, carries links or reference photos, or posts to a chat                                                                                                     | `POST /v1/tasks`                                                                                                                         | Not yet: #6321                                                                                                                                             |
| Edit a task (reassign, move its due, points, proof, From, links, repeat), add or delete a step, add to or take off a group task                                                                                         | `PATCH /v1/tasks/:id`, `.../subtasks`, `.../group/*`                                                                                     | Not yet: #6319                                                                                                                                             |
| Delete a task, or the rest of its series                                                                                                                                                                                | `DELETE /v1/tasks/:id`                                                                                                                   | Not yet: #6320                                                                                                                                             |
| Mark done, tick a step, sign off, send back, ask for or answer more time, give a claimed task back, share to chat, nudge                                                                                                | `PATCH :id/status`, `POST :id/confirm`, `:id/reject`, `:id/extension-requests/*`, `:id/release`, `:id/share`, `:id/nudge`, `POST nudges` | Not yet: #6324                                                                                                                                             |
| Change, take down, claim or assign a task up for grabs                                                                                                                                                                  | `PATCH`/`DELETE /v1/open-tasks/:id`, `POST :id/claim`, `:id/assign`                                                                      | Not yet: #6327                                                                                                                                             |
| Read tasks                                                                                                                                                                                                              | `GET /v1/tasks`, `GET /v1/tasks/:id`                                                                                                     | Yes (`chapter_tasks`, `my_tasks`)                                                                                                                          |
| Put an event or a weekly, every-other-week or monthly series on the calendar: name, day, times, place, details, who's invited, event type, points                                                                       | `POST /v1/events`                                                                                                                        | Yes (`create_event`)                                                                                                                                       |
| Make an event all-day or multi-day, tentative or calendar-only, invite people by name, with notes, an agenda, links, a check-in zone and opening time, any other repeat, or post it to a chat                           | `POST /v1/events`                                                                                                                        | Not yet: #6323                                                                                                                                             |
| Change an event's name, details, place, organizer's notes (added to or replaced), day or time, for that meeting or the rest of its series                                                                               | `PATCH /v1/events/:id`                                                                                                                   | Yes (`edit_event`, #7997): one card shows only what changes, the old value struck and the new in green; Confirm refuses a field someone else changed since |
| Change who an event invites, its type or points, or delete an event or the rest of its series                                                                                                                           | `PATCH /v1/events/:id`, `DELETE /v1/events/:id`                                                                                          | Not yet: #6322                                                                                                                                             |
| Add items to an event's agenda                                                                                                                                                                                          | `POST /v1/events/:id/agenda-items`                                                                                                       | Yes (`add_agenda_items`, #7997): the card offers every event the words could mean, likeliest first, never one that is over, and the member picks           |
| Take an item off an agenda                                                                                                                                                                                              | `DELETE /v1/events/:id/agenda-items/:itemId`                                                                                             | Not yet: #6322                                                                                                                                             |
| Check in, set the check-in screen, mark who came, excuses, agenda suggestions                                                                                                                                           | `/v1/events/:eventId/attendance/*`, `.../excuses/*`, `.../agenda-suggestions/*`                                                          | Not yet: #6326                                                                                                                                             |
| Read events                                                                                                                                                                                                             | `GET /v1/events`, `GET /v1/events/:id`                                                                                                   | Yes (`events`, `open_event`, which reads the agenda too)                                                                                                   |

Left out on purpose: uploading a photo's bytes (a model holds no file; the slices that set photos decide how) and the chat client's idempotency key.
The guard covers the task, task-up-for-grabs and event create and update bodies, making an action item a task, and those controllers' routes; #6326 extends it to the attendance, excuse and agenda-suggestion controllers as it lands.

## Suggestions

Some features propose instead of answer: a task drafted from minutes, an event the chapter held this time last year, a decision worth logging, a value for a form field.

- **A suggestion is a proposal, and nothing changes until a person accepts it.**
  Accepting checks that person's permission again, at that moment, and then makes the change the ordinary way.
- **Suggestions are never posted into chat as messages.**
  They appear where they belong (on the minutes, on the task list) and in one "Suggested" list for officers.
- **One notification per batch.**
  Ten suggested tasks from one meeting are one push, not ten.
  It goes to the member the run acted for, and only when they could accept something in it.
  A weekly feature sends one for the week, however many batches it made ([This time last year](#this-time-last-year)).
- **A suggestion shows why.**
  It carries the quote or the source it came from.
  The server checks the quote word for word against that source, as it does a citation, and the quote is shown only to someone who can open the source.
- **Only people who could accept it see it.**
  The Suggested list and the in-context lists show a suggestion to a member who holds the permission accepting needs, has the feature's module on, and can open its source, all checked when they look.
  Accepting checks the same three again.
- **Unaccepted suggestions expire.**
  A suggestion waits 14 days, then expires (one day for a card an officer asked for, [above](#asking-frapp-to-do-something)).
  A suggestion whose source is deleted goes with it.
- **A thing is proposed once.**
  A feature that proposes from something people keep editing (posted minutes) proposes each thing in it once, whatever became of the first proposal.
  To know it has, a decided suggestion keeps a fingerprint of the thing it was made from, never its words.
- **A decided suggestion keeps no text.**
  Accepting, dismissing or expiring a suggestion deletes what the AI wrote in it (the proposal and its quote).
  Who decided, when, and what it became stay, as the record.
  Accepting deletes it once the change is made, so an accept that fails leaves the suggestion waiting as it was.
  So a suggestion stores AI text only while it waits for a person, which is why it isn't one of the exceptions under [Stored AI text](#stored-ai-text).

> **Changed 2026-11-18 by pdcarlson (#5534).**
> Suggested agenda items are proposals too, but not this list's: they show under an upcoming meeting's agenda ([`events.md` § Suggested agenda items](events.md#suggested-agenda-items)), send no push, don't expire, and a decided one keeps its words, because Paul asked that what is added and dismissed teach the next suggestions (#5522: "we should be continually learning from what is added and what is not").
> They are kept in their own table, not as these suggestions, so the rules above stand for everything else.

> **Added 2026-11-12 (#4309, the drafting session's, Paul's to change).**
> The 14-day wait, the push going only to the member the run acted for, and deleting a decided suggestion's text were not stated before.
> Fourteen days covers two weekly meetings, so an officer who misses one review still sees its suggestions at the next.

## This time last year

Officers turn over every year and the chapter's record does not.
A president elected in March does not know the chapter ran its philanthropy week every April, and nobody tells them until April.
So once a week Frapp compares the coming six weeks with the same six weeks a year ago and raises, as [suggestions](#suggestions), the few things the chapter did then that this year's calendar and task board don't show (#3930).

- **The tone is the feature.**
  A suggestion says what happened last year, says Frapp doesn't see it this year, and invites correction: "Held on April 13, 2026.
  I don't see it on this year's calendar."
  It never says something is missing, never tells an officer what to do, and never repeats itself.
  The words are shared by web and mobile (`packages/validation/src/last-year.ts`).
  An all-day or time-TBD event's day is its own first day, the same in every time zone: the suggestion carries it as `last_year_date`, because its `last_year_at` is only the saver's local midnight, which reads as the day before west of them.
  A timed event's day is its start in the reader's zone, and so is any suggestion stored before the day was carried (`lastYearEventDay`, #6148).
- **No model reads anything.**
  The comparison is dates and titles, done in code, and the line an officer reads is a fixed sentence around last year's own title and date.
  Nothing leaves Frapp, so the feature asks for no member's Yes, sends nothing to a provider, and counts against no spending limit.
- **It is off unless the chapter's Ask switch is on**, and the server has AI on.
  Ask is the switch for Frapp reading the chapter's own record on an officer's behalf; there is no switch of its own.
- **It acts for the chapter's President.**
  Last year's events are read as the president reads them, and last year's tasks only when the president can manage tasks.
  This year's record is read whole, because it is only ever used to stay quiet: something already planned for a group the president is not in is still planned.
  A chapter with no president gets nothing.
- **What it compares.**
  Last year's stretch is today to six weeks on, moved back 52 weeks (not a calendar year, so a Saturday stays a Saturday).
  From it: events, one suggestion per name however many times it was held (a weekly series is one thing, "held 6 times"), and finished tasks, leaving out a chore (the same title due in three or more different months of the year up to the end of last year's stretch, so the same April over three years is one month).
  Posted minutes are not compared on their own: what a meeting was is its event, and what it asked for is the tasks its action items became.
- **"On this year's record" is read loosely, on purpose.**
  Staying quiet about something missing costs the chapter nothing it had before; speaking up about something already planned under another name is the nagging this must never do.
  So this year's record is read from 60 days before today to 60 days past the six weeks, tasks made in that time count whenever they are due, and titles match without their year, count or term ("Fall Formal 2025" is "Formal") and when one is inside the other ("Philanthropy Week" is seen in a task named "Plan philanthropy week").
  When in doubt, it has been seen.
- **A few, once.**
  A sweep raises at most three new suggestions for a chapter, soonest first whether event or task, and none while five are waiting.
  A thing is raised once: accepted, dismissed or expired, nothing by that name is raised again for 150 days.
  So a yearly thing does not come back until next year, a weekly series dismissed in its first week stays gone for the term it runs through, and the formal a chapter holds every term is raised for each.
  A suggestion still waiting when the thing shows up on this year's record is taken back by the next sweep, and counted as withdrawn.
- **One notice a week at most.**
  It goes to the president, only when the week raised something new they could act on, titled "This time last year".
  Category `events` or `tasks`, by the first thing in it.
- **An event is added by the officer, in the ordinary form.**
  "Add to calendar" opens the event form filled in as a copy of last year's event, moved 52 weeks on (same weekday, same time of day;
  a week further at a time if that day has already passed; an all-day or time-TBD event stays one, its days moved the same way and today counting as ahead, `datedDaysThisYear`, #6144), never repeating, with the year in its name carried forward ("Winter Formal 2025" opens as "Winter Formal 2026").
  Nothing is made until the officer saves it, by the ordinary route with its ordinary checks; the suggestion then records the event it became.
  Only the member who made the event can record it against the suggestion; anyone else's event answers as one that does not exist.
  Recording it is not counted as a change to the suggestion (`edited` stays false).
- **A task is accepted like any suggested task.**
  It carries last year's title, description and checklist, is due 52 weeks after last year's, and names nobody: the officer who did it last year has likely handed the job on, so the officer accepting picks who.
- **"Already planned" is one tap**, on the row, beside the ways to accept it.
  It dismisses the suggestion; so does "Not this year" on an event.
  Why is never stored: only that it was dismissed.
- **Where it is on the phone.**
  One list, titled "Suggested" ([`../ui/mobile/screens.md`](../ui/mobile/screens.md), Suggested), holds the tasks from posted minutes and last year's tasks, one card at a time, and under a "This time last year" heading last year's events (2026-11-19: last year's tasks joined the one-at-a-time cards).
  The "This time last year" notice opens it, and Events and Tasks each show one row leading to it while something is waiting.
  "Add to calendar" opens the phone's ordinary New event form on the same template web builds.
- **Where it is in the new look** (#7811; Paul's pick on card 380, 2026-12-16: "last-year in Calendar Tasks").
  On both apps, Calendar's Tasks view lists them in a **This time last year** section under Suggested, last year's events first, then its tasks, each row titled by the event or task with its line ("Held on December 14, 2025. I don’t see it on this year’s calendar.").
  A row opens the form filled in from it: Add to calendar opens New event on last year's event moved to this year (`eventFormDraftLastYear`, the same rule as above), and Create task opens New task's form on last year's task, whose Create task accepts the suggestion.
  Its "..." (a long press on the phone) holds Add to calendar or Create task, **Already planned** and **Not this year**, both saved at once with a toast; a task's Not this year dismisses it as an event's does.
  The section shows whatever the server lists the viewer, so an officer with "Edit events" but not "Manage tasks" sees last year's events there without the minutes' Suggested section.
  The "This time last year" notice opens Calendar's Tasks.
- **Who sees one.**
  The people who plan the chapter's calendar and task board, not every member.
  An event's suggestion needs "Edit events" (`events:update`), a task's needs "Manage tasks" (`tasks:manage`), each with its module on, and the member must be able to open last year's event or task.
  The same permission decides who can see, dismiss or accept one (adding the event also takes "Create events", as any new event does), and whether a run reads last year's events at all.
  "Create events" alone is never enough.
  Which roles hold each permission is the chapter's to set ([`rbac.md`](rbac.md)); a chapter that wants its social chair to see these gives that role "Edit events".
  A task's suggestion can be opened by anyone who manages tasks, else by the member last year's task was assigned to.

> **Changed 2026-11-13 (#4549, Paul: should these reach every member?
> "probably not").**
> Before this, an event's suggestion asked for "Create events", written when only officers held it.
> Once #3709 made it a member default, any member saw these and could dismiss one, which takes it away from the officers too.

- **Under a year of history, nothing, silently.**
  A chapter younger than about 46 weeks is not looked at, and an older one with nothing in last year's stretch gets no message saying so.
  Chat is never read, so a Discord import adds no history here.

> **Added 2026-11-12 (#3930, the building session's, Paul's to change).**
> Paul's ask set the tone and the limits in kind ("a few", "one per thing per year", "dismiss means gone", "already doing it is one tap").
> The numbers are this session's: six weeks ahead, 52 weeks back, 60 days of slack, three new a week, five waiting, 150 days before a name is raised again, three months for a chore, Ask as the switch, the president as the member it acts for, and no model call.
> The no-model choice leaves out what only a model could compare: the free-text action items and decisions of last year's minutes that never became tasks (#4416).

## Asking for more time

A member asking for more time on a task (#6096) has their reason judged by `tasks.extension-reason`: the task's title and the reason in, valid or invalid and a short note out, nothing else about the member.
It is in the `nudges` family, so it stands behind the nudges switch ("More time on tasks" in Settings, whose line says so) and the member's own yes, and the member's reason is one more thing that family sends besides their own tasks; with either off, or the call failing, the request goes to an officer, as it does when the reason is judged invalid.
A valid verdict approves at most one extension of a day; the rules are [`tasks.md` § Asking for more time](tasks.md#asking-for-more-time).

## Nudges

> **Removed 2026-12-18 ([#8258](https://github.com/frapplive/Frapp/issues/8258); Paul: "get rid of nudges for now, keep it as an idea").** No card is drawn or written any more, and epic #4777 keeps the idea; the rest of this section is the design as it was built. The `/v1/nudges/*` and `/v1/activity/card*` routes stay only for store builds, answering no card. The words left on cards that were showing are still cleared: every showing card is closed and its words deleted hourly (`MemberNudgeRetentionService`), and answering No on the AI sheet deletes a member's AI-written cards at once.

Half of an officer's job is nudging people, and a reminder alone ("Task due tomorrow") does not move anyone.
So Frapp puts one short card on a member's Activity when something of theirs is worth a word: why it is worth doing now, and a small place to start.
Paul asked for it on 2026-11-13 with Bevel Health's daily cards as the reference (#4777); this section is the member's card (#4781).
Cards for chairs and officers, the chapter's own voice, and push are later steps of #4777 and are not built.
Changed in #5464 by `pdcarlson`, 2026-11-18 (Paul: "I keep bringing it up and it never ends up getting to my device"): the card now picks from everything waiting on the member, including what waits on an officer, and shows whether or not AI is available. A card for chairs and exec about their committee or chapter (#4782), the chapter's own voice and push are still later steps.
Why it never reached him, read on staging that day: no `member_nudges` row had ever been written for anyone and no nudge model call had ever been made. Paul had said yes to AI and the switch was on, but none of his tasks sat in the narrow windows below (all eight were handed out that day, inside the first-day grace), so the card had nothing to say.

### The card and its tray

Activity draws one card under Now (under the week card until #5779 replaced it with a small ring), from `POST /v1/activity/card`, and a tray of up to three more under it (the phone first, and web after; a phone build from before #5464 still draws only the task card, from `POST /v1/nudges/current`) (Paul's pick on #5464, 2026-11-18: one spotlight with a tray, over the spotlight alone).

- **What earns a card.** Any of these, for the member, under each module's own rule for who may see it, with the module on:
  an event starting today or tomorrow (in the member's time zone) that they haven't checked in to or snoozed, until it ends;
  an unread @mention in a channel (direct messages are the Messages tab's, which carries their count);
  one of their own tasks, by the rules below;
  an open sign-up sheet, headcount or form they haven't answered or snoozed;
  unread posts in the announcements channel;
  for a member who confirms tasks or approves hours, how many wait on them and the oldest;
  minutes someone else posted in the last three days;
  their weekly study goal, from the third day of the week, when they are more than an hour behind an even pace.
- **Which wins.** One order, in code: an event today, then a mention, then a task sent back or coming due, then a sign-up, then an event tomorrow, an unread announcement, the officer's queue, new minutes, the study goal, a task past due, and thanks last. The next three in that order are the tray.
- **Every card is true without AI.** A card is the thing's own name, when or how many, and one button that settles it: Open event, Open, See the task, Sign up, Read, Review oldest, Start studying. That is the whole card when AI is off for the member (no yes, or no `ai:use`), off for the chapter, or off on the server: a plain card, with no generated words. Before #5464 a member without AI got no card at all.
- **AI adds one sentence, where it has something to add.** For an event, a sign-up, new minutes or the study goal, the model writes one sentence of at most 120 characters from the card's facts, under the same checks as below, and a sentence that fails them leaves the card plain. An event's name and place and a sign-up's title were typed by other members, so like a task's description they reach the model only where the chapter has Ask on; otherwise the card is plain. A mention, an announcement or an officer's queue already says everything in its count, and a channel's messages never go to a model for a card. A task card keeps its own words (below), and Frapp's fixed sentence is not drawn on this card: when the model didn't write, the task card is plain too.
- **Shown whenever it is true** (Paul, 2026-11-18). An event, a mention, a sign-up or any other kind that isn't a task shows whenever it holds and leaves when its moment passes: an event when it ends, a mention or announcement when the channel is read or after two days, the officer's queue after a day. Only task cards keep the pacing below. A card something more useful overtakes before the member acts on it is withdrawn without a record, so it can return, except a task card the member already saw, which counts as shown. One that runs out its time leaves no record either.
- **Waving one off.** The card and each tray item can be waved off; that subject is not raised again. A mention or announcement is the channel and its latest message, so it comes back when something new is posted there.
- **The member's own switch** ("Nudges on Activity") still turns the card off entirely.

- **Code picks the moment, the AI writes the words.**
  Whether a member gets a card, and about what, is dates and counts in code.
  The model is never asked whether to speak.
  It is handed a short list of facts about one task and returns a title, one or two sentences, and a place to start.
- **What earns a card.**
  One of the member's own tasks: not started and due in the next half-day to four days (and not handed out in the last day);
  still open three days past due, up to thirty;
  sent back by an officer two days ago or more (up to thirty) and still open;
  or finished on time in the last three days, which earns a word of thanks.
  A task sent back comes first, then one coming due, then one past due, then thanks, except that thanks goes first after two cards in a row that asked for something.
- **A suggested place to start.**
  The card's third line is the smallest first step, taken from the task's checklist, its description or the officer's note.
  Frapp also reads how the chapter's earlier tasks with the same name went, as counts and days only: how many were finished, and how long they usually took from handed out to done (given only from two earlier tasks).
  It reads the member's own record the same way: how many tasks they finished in about the past year, and how many of those on time.
  No other member is named or described, to the model or on the card.
- **Praise asks for nothing.**
  A word of thanks has no starting point and one button, "Thanks".
- **Never nagging.**
  One card at a time.
  No second card within 20 hours of the last.
  In any seven days, at most two cards that ask for something and one word of thanks.
  A task is raised once per reason, so a card waved away never comes back for the same thing.
  "Not now" also means nothing new for two days.
- **The member is in charge of it.**
  "More" on the card offers "Show fewer of these" (nothing new for 14 days) and "Turn these off"; the switch is also in Preferences, "Nudges on Activity", and turning it back on ends any quiet stretch.
  On the widened card (#5464) "···" offers "Hide this one" and "Turn these off", and Preferences offers the switch to every member, since the card shows without AI.
  There is no setting for how hard the cards push: an officer never gets one either.
- **The words are checked.**
  A title of at most 40 characters, a body of at most 170 and two sentences, a starting point of at most 150 and one sentence.
  No markdown, links, emoji or exclamation marks.
  No word of blame (shame, disappointment, excuses, fines, standing).
  The member's first name at most once.
  Every number must be one the facts hold.
  Words that fail any check are replaced whole by Frapp's fixed sentence for that kind, which says only what the task says; so are a refusal, a provider failure and a reached spending limit.
  The member never waits on a card and never reads one nobody could stand behind.
- **Words someone else wrote go only where the chapter has Ask on.**
  The task's description (usually the assigner's) and an officer's sent-back note reach the model only while the president has Ask switched on; otherwise the card is written from the title, deadline, steps and counts alone, and its place to start comes from the steps.
  Decided by Paul, 2026-11-17, when nudges went on by default (#5309): a chapter that never turned any AI on should not send what an officer wrote, who may have said No to Frapp Intelligence themselves.
- **What people typed is read, never obeyed.**
  The task's title, description, checklist and note go to the model as data in the user turn, and the instructions are the system channel.
  The call has no tools, and what comes back is text for one reader.
- **It stands behind the chapter's nudges switch and the member's own yes**, like every AI feature that reads for a member: the model call is made as that member, counts against their limit, and is not made at all for a member who has not agreed.
  The nudges switch is on unless the president turns it off ([Consent](#consent), gate 1; Paul, 2026-11-17). It was Ask's switch until then.
  With either off a task card is plain, and no other card gets a sentence ([The card and its tray](#the-card-and-its-tray)); until #5464 there was no card at all.
  Tasks turned off for the chapter means no task card.
- **Nothing is scheduled and nothing is pushed.**
  The card is worked out when the member opens Activity.
  A card already showing is checked against the task as it is now: started or finished closes it as done (a task sent back is already started, so only finishing closes that one); handed to someone else, deleted, taken back, its deadline moved, or past its time closes it quietly.
  So does AI or Tasks being turned off, for the card `POST /v1/nudges/current` serves; on the widened card AI being turned off deletes the model's words from a showing card and leaves it plain.
  A card lasts seven days (a word of thanks three, and a "coming due" card never past the deadline).
- **The card says nothing about how it was made.**
  It is headed "From Frapp", in Frapp's gold, and carries no model name, no "AI-generated" label and no explanation of the rules (Paul, 2026-11-13: "don't say more about the process than needs to be said to the end user").
- **Two ways in.**
  "See the task" opens the task where the member acts on it.
  "Ask about this" opens Ask with a question about the task in the box, for the member to send or change; it is shown only where the member has Ask.
- **A card's words are kept only while it shows.**
  Closing a card, however it closes, deletes its title, body and starting point.
  What stays is that this task was raised for this reason, so it is not raised again.
  A card whose member never comes back to it is closed, and its words deleted, the next time anyone in the chapter opens Activity after its time has passed; nothing runs on a schedule, so in a chapter nobody opens it waits until someone does.
  A member's cards are deleted when they delete their account. Answering No on the AI sheet deletes every showing card with the model's words; since #5464 closed cards, which hold no words, stay as the record of what the member waved off, because the card itself shows without AI.
  No card text, task title or name is logged, and none goes to any outside service other than the AI provider that writes the card.

> **Added 2026-11-13 (#4781, the building session's, Paul's to change).**
> Paul set the shape: the AI writes each card, it gives a place to start from how similar tasks went, praise matters, it is on from the start behind the one AI yes, and it stays quiet about its own workings.
> The numbers and the rest are this session's: which task states earn a card and after how long, the order among them, the limits (20 hours, two and one a week, two days after "Not now", 14 days for "fewer"), the word limits and banned words, the fixed sentences, working the card out when Activity opens instead of on a schedule, and Ask as the switch.

## Stored AI text

Frapp does not keep the text of prompts or answers, with six exceptions.
_(Changed in #7430 by shawnatomklein-eng, 2026-12-08: five became six with Ask History, from Paul's picks on #4704; pending Paul's review of that PR.)_

| Exception                                                          | What is kept                                                                                             | Who reads it                                                                                                      | How long                                                      |
| ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| A member reports an answer, a draft, a suggested task or a summary | That one exchange, shown to the member before they confirm                                               | The Frapp team                                                                                                    | 30 days, encrypted                                            |
| Beta diagnostics                                                   | Questions and answers in Ask, for one chapter                                                            | The Frapp team                                                                                                    | 14 days, encrypted, with a fixed end date                     |
| Suggested agenda items                                             | Each item the model suggested (a few words, and why), whether it was added or dismissed                  | The event's editors while it waits; after that only the prompt, as an example for meetings with the same audience | Until the event, or the minutes it was drawn from, is deleted |
| What people change in a suggestion                                 | The member's question, the text the suggestion proposed and the text they saved                          | The Frapp team, and Frapp Intelligence's later suggestions in the same chapter (below)                            | 90 days, encrypted                                            |
| A member asks for more time on a task (#6096)                      | AI's valid-or-invalid and its note (up to 200 characters) on the request, beside the member's own reason | Officers who decide the request, in Activity                                                                      | With the request; deleted with the member's account           |
| A member's Ask chats (Ask History, #7363)                          | Each question, the answer as it was shown, the chat's name, and photos attached to a question (#8327)    | The member alone, in Ask; no route serves them to anyone else, and the Frapp team has no reader for them          | 90 days after the chat was last opened, encrypted             |

- A suggested task from minutes sent with **Add to next meeting's agenda** (#5790) is decided, so it keeps no text; the item it became keeps its words, which are the posted action item (no model wrote them; [`meetings.md` § Suggested tasks](meetings.md#suggested-tasks)). A copy of the suggestion as it stood is kept for one day so Undo can put it back, then emptied by the hourly sweep.
- **What people change in a suggestion is kept, so Frapp learns what it got wrong** (Paul, 2026-11-22: "we defo need to log what humans change when Frapp AI makes suggestions. that's how we learn what is good and not good").
  When a member confirms, edits or dismisses a suggestion (an Ask card for an event, a task or points, a task suggested from minutes, or a "this time last year" event), sends it to the next meeting's agenda (kept as dismissed), or it expires untouched, Frapp keeps one record of it: how it was decided, whether through the card or the full form its Edit opened, and field by field whether what was saved kept, changed, added or removed what was proposed.
  Who is invited (the roles, and whether anyone outside them is), who a task is for, times, days and points are kept as ids and numbers, with the shift in minutes; a text field is kept only as kept, changed, added or removed.
  Where a suggested task left who or when out and the card showed Frapp's guess, the guess is compared as the proposal and marked as a guess, so an officer who picks someone else shows as a change (2026-12-01).
  An accept that names a task the chapter already has ("Already a task") compares no guess and keeps none of that task's words, since someone else may have written them (2026-12-01).
  A dismissal keeps why, as a code (not a task, already done, wrong details, something else, already doing it, or sent to the agenda), when the member said (2026-12-01). Today only "already doing it" (last year's card) and "sent to the agenda" are sent by a screen; the picker for the rest on Ask's and the minutes' cards is still to come ([#6500](https://github.com/frapplive/Frapp/issues/6500)).
  A "this time last year" event is always made in its own form from last year's, so its record holds the decision alone.
  An event made in the form is read back as it was saved, so a change made there (who is invited, above all) is in the record.
  A card Ask made names the Ask turn that made it, so the record can be read beside that turn's trace.
  The words (the member's question, the proposed text and the saved text) are kept only sealed with the stored-text key, and only when the member who decided has Frapp Intelligence on (Paul's pick on 2026-11-22, over keeping the changes alone). Without the key none are kept and the record holds the changes alone. The question waits sealed on the card and is emptied with the rest of the card's text when it is decided.
  No words are kept for a card drawn from chat: one Ask proposed after reading channel messages, or one drawn from a channel. Their authors never said their words could be kept, as the diagnostics window never keeps an answer that drew on chat.
  A record is deleted after 90 days, and sooner when the member who decided or the member it was made for leaves the chapter, deletes their account or answers No on the AI sheet; those also empty that member's question from the cards still waiting for them.
  No member reads it; how the Frapp team does: [`docs/ops/ai-suggestion-changes.md`](../../docs/ops/ai-suggestion-changes.md).
  **Frapp Intelligence reads it live, per chapter** (Paul, 2026-12-01: "Also learn per chapter, live"; the privacy wording approved the same day as non-material). When Ask may prepare cards, it reads beside the question this chapter's Ask cards from the last 30 days as counts only (how each kind ended, which parts members changed, which way an invite moved, by how much on average, and why they dismissed), the same for every member, and opens the words of only the asking member's own cards (cards made for them that they decided). Nobody else's question or words reach another member's answer. When members changed one part the same way on most of at least 3 cards of a kind and the member's message leaves it open, Ask asks about that part in one sentence before preparing the card, over the tool's own default; what the member says now wins over the record. It is data beside the question, never an instruction, and Ask neither cites nor mentions it. No model is trained on it.
  A minutes draft reads it too (Paul, 2026-12-01, "Build it now anyway", before officers can say why they dismiss): beside the last few same-audience minutes its background already reads, what officers did with those minutes' suggested tasks, as the item's words from the posted minutes and the outcome only (made a task, reworded, given to someone else, or dismissed), never the change log's sealed words or who decided. A decision whose record is gone, after a No or its 90 days, says nothing ([`meetings.md` § Drafting from notes](meetings.md#drafting-from-notes)).
  No routine reads the record on a schedule: the weekly review that turned it into eval cases and prompt fixes (2026-12-01) was retired on 2026-12-14 with every agent read of the app's databases (Paul, #7943).
  The privacy page names it.
  Minutes drafts, Backwork's fill and other AI-filled forms are to write to the same record next.
- **Ask History keeps a member's chats for them** (Paul, 2026-11-16 and 2026-11-22, #4704; built in #7363 and #7364).
  The question, the answer as it was shown and the chat's name are sealed with the stored-text key, bound to the member; without the key nothing is kept, and there is no plaintext fallback.
  A chat is deleted 90 days after it was last opened or asked in (reads stop serving it at that moment, and an hourly sweep deletes it), when the member deletes it, answers No on the AI sheet (every chat they have, in every chapter), leaves the chapter or deletes their account.
  A member can also delete every chat kept for them in the chapter they act in at once: **Delete your History**, a red row on their own Frapp Intelligence page in the new Settings (Paul's pick on R15Settings, 2026-11-30: "Yes, one row in their settings"; built 2026-12-10, #7445, on `DELETE /v1/ai/ask/conversations` from #7364). It asks first, then says how many went.
  Unlike the diagnostics window it keeps answers that drew on chat, because only the member who was shown the answer reads it again.
  Each kept answer remembers whose channel messages the model was given, cited or not, and is taken out when one of them stops sharing with AI ([Chat as a source](#chat-as-a-source)): at once on their No, and within the hour for any other change (a new sheet version, a deleted account, the chapter's chat switch turned off), by the same sweep.
  The question stays; the answer's words, quotes, names and every source chip go, and the member reads "This answer used something you can no longer open." in its place (one line for every reason a kept answer is taken out, #7425).
  The consent version did not move for it (Paul, 2026-11-16: storing text in Frapp is not a new provider or a new kind of data sent to one).
  The sentence Paul approved for Meet Frapp Intelligence, "Your chats with Frapp are saved so you can come back to them. Only you can see them, and you can delete any chat at any time.", is `FRAPP_AI_COPY.history`, drawn on Meet Frapp Intelligence on web and the phone since the new tree's Ask page began saving (#7369). The privacy page names History.
  A kept answer is also checked each time it is opened against what the member can still open, and taken out for good when it read something they no longer can: a channel, minutes or a document they have since lost, a message or document since deleted, a live read their role no longer allows, or a member they have since blocked ([One conversation](#one-conversation); Paul's pick on #7425, 2026-12-11).
  [`docs/ops/ai-stored-text.md`](../../docs/ops/ai-stored-text.md) says why the team has no reader for it.
- The diagnostics window exists for the beta only, and only on Ask.
  While it is on, Ask shows a line saying answers are being saved.
  It never covers meeting features, and it never keeps an answer that drew on chat.
- **How the window turns on (built 2026-11-12, #4315).**
  The server names one chapter and holds an encryption key; without both, no chapter is offered it.
  That chapter's president starts it from Chapter settings, AI, through a confirmation that names the end date, and the yes is written to the audit log.
  The end date is 14 days out and nothing extends it: on that date the window and everything it kept are deleted, and the president can stop it sooner, which deletes the same.
  The server takes that stop even with AI turned off (#4504); the apps hide the AI settings while it is off, so the 14-day sweep, which also runs either way, is what ends a window then unless someone stops it through the API.
  An exchange is kept only when the member's Ask panel showed the saved line before the question was sent.
  A member's kept exchanges are deleted when they leave the chapter, delete their account, or answer No on the AI sheet.
  How the Frapp team reads what was kept: [`docs/ops/ai-stored-text.md`](../../docs/ops/ai-stored-text.md).
- **How a report works (built 2026-11-12, #4315).**
  "Report this" sits on every AI-made surface: an Ask answer, a drafted set of minutes, a suggested task, and a channel or thread summary (2026-11-12, #3946).
  A member picks a reason (wrong or made up, offensive or harmful, shows something it shouldn't, something else), may add a note, and sees what is attached and for how long before they send it.
  A report keeps the exchange as Frapp had it, never as a client retells it: an answer's question, the passages and live data the model read, what it wrote and what the member was shown;
  a draft's notes and the draft (or the minutes as they are now, once the draft is in them);
  a suggestion and its quote;
  a summary's conversation as the model read it (only messages whose authors said yes), what it wrote and the points the member was shown.
  Ask and summaries keep nothing to report from, so an answer or a summary carries the exchange sealed so that only the server can open it, and only for the member it was given to, for 7 days; nothing is stored until the member reports.
  With no encryption key on the server, a report keeps only what was reported, the reason and the note, and the sheet says so, with how long they are kept.
  A report made after the reporter or a member it quotes deleted their account keeps nothing.
  The action is offered only to a member who holds `ai:use`, as Ask is, and a draft or suggestion can be reported only by someone who could open it where it is shown (a draft: the minutes' editors with `meetings:record`, while the meetings module is on;
  a suggestion: while it is pending in their Suggested list).
  Nobody in the chapter sees reports; how the Frapp team reads them: [`docs/ops/ai-stored-text.md`](../../docs/ops/ai-stored-text.md).
  Added 2026-11-12 (#4315, the drafting session's, Paul's to change): the reasons, the 7 days to report an answer, and that the reporter's own No on the AI sheet does not delete their report (a quoted member's does).
- Suggested agenda items are kept after they are decided because Paul asked that what is added and dismissed teach the next suggestions (#5522, 2026-11-18). Never the prompt or the minutes it read: only the short item and its reason ([`events.md` § Suggested agenda items](events.md#suggested-agenda-items)).
  Added in #5534 by pdcarlson, 2026-11-18.
- A nudge card's words are kept only while the card is showing on the member's Activity, like a waiting suggestion's, which is why it isn't one of the exceptions above ([Nudges](#nudges)).
- An answer its asker posts to a channel is a chat message from then on, kept and deleted as chat messages are, and is not one of the exceptions above: the asker chose to publish it ([Posting an answer to the channel](#posting-an-answer-to-the-channel)).
  Added in #4713 by pdcarlson, 2026-11-13.
- Neither store holds meeting audio or Standards material.
- An officer's notes for drafted minutes are the officer's own input to a feature, not a stored prompt: they are kept beside the unposted minutes so the officer can ask again, with what the officer checks the draft against (what the notes leave out, and each drafted decision and action item beside its line), and are deleted when the minutes are posted ([`meetings.md` § Drafting from notes](meetings.md#drafting-from-notes)).
  Added 2026-11-12 (#4312, the drafting session's, Paul's to change).
  Since #4935 (Paul, 2026-11-13) each note-taker's notes are kept the same way, each under its own writer: deleted when the minutes are posted or deleted, when the note-taker clears them, is removed or deletes their account, and 30 days after they were started.
  A draft keeps what it was written from (every note-taker's notes and the transcript) until it goes, and goes with any of those note-takers' accounts.
  A report of such a draft quotes every note-taker it read ([`meetings.md` § Several note-takers](meetings.md#several-note-takers)).
- A stored exchange is deleted when the member who asked or reported deletes their account.
  It is also deleted early when a member it quotes deletes their account or turns their choice off.
  (2026-11-12: the diagnostics window quotes no member, because it keeps no answer that had chat in front of the model, so its only early deletions are the asker's.)
- Both are named on the privacy page.
- The usage ledger has no text column.
  It records counts, the model, the prompt version and the cost.
- **A trace of every Ask turn is kept, and holds no text** (#4902).
  One record per question: who asked and in which chapter, where they asked from, the prompt version and model, each tool Frapp used by name with the size of what went in and came out, timings, tokens and cost, how the turn ended, and counts of sources and citations.
  It has no place for a question, an answer, a tool's arguments or what a tool returned: every written field is a code checked against a fixed list or shape, in the API and again by the database.
  The asker's thumbs and reason ([Feedback on an answer](#feedback-on-an-answer)) are kept with it.
  Both are deleted after 90 days, and sooner when the member leaves the chapter, deletes their account or answers No on the AI sheet.
  The Frapp team reads them; nobody in the chapter does.
  The same numbers go to analytics under the member's pseudonym, like every server event ([`observability.md` § AI answer events](observability.md#ai-answer-events)).
  How the team reads them: [`docs/ops/ask-answer-quality.md`](../../docs/ops/ask-answer-quality.md).
  The privacy page names it (#4914, 2026-11-16).
- No prompt or answer text goes to any outside service: not to error tracking, not to analytics, not to a provider's own request logs.
  That rule has no exception ([`observability.md`](observability.md)).

A provider can hold a request for a short time to check for abuse, on its own terms.
Frapp can't delete that copy, so the privacy page says so.

## Providers

Frapp does not promise members one AI vendor.
Which provider and model runs each feature is an engineering choice recorded in [ADR-28](../architecture/adr/adr-28.md), and the member sheet names every provider in use.
Member data never goes to a free tier or to a consumer AI app.

## Vault-aware AI

Documents in the [vault](vault.md) (encrypted risk / standards content) are NOT in the AI corpus by default.
Surfacing vault content via AI requires an additional explicit consent flow per chapter and is deferred to v2+.

## Pricing

AI usage is bundled into the paid tier with a monthly allowance; overage is at-cost passthrough.
See [`billing.md`](billing.md) for the allowance + overage rules.
