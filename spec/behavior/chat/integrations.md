# Chat integration rules

What someone changing a slash command, a chat card or the plus menu has to know and can't get from the code or its tests: who may write which card, what a lost answer means, and what was left out on purpose. The code and its tests are the record of the rest. The old text is in Git history at `c731e38`.

## Slash command catalog
- Hiding a command is a courtesy. The server checks the module and the permission again on every write.
- The phone has no slash commands, by choice. `/title` is the exception, because it only rewrites the words into a heading.
- A form or a command that posts straight to its own route is refused while offline, because only a chat message has an outbox to wait in.

## The composer's + menu
- The plus holds Photo, GIF, Poll, Event and Task (Paul, 2026-11-20: anything more was "a little overwhelming"). A new kind of card doesn't get a row by default.
- Sign-up sheets, forms and role pickers can't be made from chat any more, but the ones already posted keep working. Don't remove their cards or routes as dead code.
- A row the role can't use is left out and one line says so. A row that can't work this second is greyed with the reason.

## Slash command dispatch
- For a command that writes a record, the saved record is the truth. A card that fails to post is logged, and the record is never rolled back.
- `card_posted` has three answers. Only an explicit `false` means the card failed. When it is missing, say the card's fate is unknown, never that it failed.
- Never offer Retry, or say "failed", once the record is saved, because the person would run it again and write it twice. Points can't be taken back.
- An answer that never arrives, a 5xx, and a 408, 499 or 460 all mean "we don't know". Only a clear refusal from the API means nothing was saved.
- A points retry sends the same request with the same key. Typing the command again is a new adjustment and gets a new key, because two equal grants can both be meant.
- A refusal of a points retry says nothing about the first try, so the row stays.
- A points request waiting for an answer is remembered under the officer who sent it, because another officer's Retry would write the points under their own name.
- `/task`, `/event` and `/hours` don't resend yet, though their routes already accept a repeated key (#3984).
- A repeated key counts only for the member who made the record. Anyone else gets a 409.
- A repeated create posts no second card and tells nobody again, because the card could land in a channel the request never named, or show an event whose audience has shrunk since.

## Server-originated kinds (anti-forgery)
- A card that says something happened, such as points given or a task made, is written only by the server after it happened. The send route refuses those kinds from a client.
- Add a new kind like that to `SERVER_ONLY_KINDS`. `system_originated` never goes on the request body, because it is what lets the server past that check.
- The recruitment sign-ups card is one a day per channel and stores the day and no names. Each reader's app fills it from their own recruitment read, so a reader without `rush:view` sees nobody and a deleted prospect leaves nothing in chat (#5985).
- The writers of system notices, imported messages and posted Ask answers don't use the send route, so a check added only there doesn't cover them.

## Announcement gating
- The announcement card is refused anywhere but the announcements channel, and never quietly turned into plain text, because its look is the chapter's official voice.
- The card and the push use the same test for that channel, so they can't disagree.

## Vote-change (UPSERT semantics)
- A member has one vote row per poll, changed in place.
- Voting on the card is open to every reader, and voting through the polls route also asks who may post. The difference isn't settled (#5384).

## Sign-up sheet cards
- The server rebuilds a card's payload from the fields it knows, because a later claim, answer or vote trusts what was stored. This holds for every card a client can post.
- A claim is counted under a lock on the card, so two people can't both take the last spot.
- Names are shown on purpose, and a blocked member's claim is shown too, because hiding it would draw a full slot as open.
- Closing is decided by the server under the same lock. An app's clock never decides it.
- A sign-up isn't a kind of poll, because turning polls off, or making them anonymous, must not touch it.

## Form cards
- Answers are private to the member and the form's creator. They live in their own table, which no client can read and Realtime doesn't carry. Never put an answer on the card or in `chat_message_actions`, because the whole channel reads both.
- `channels:manage` can close a form but can't read its answers, because they were written to its creator.

## Role picker cards
- Only someone who may manage roles can post one, and it lists only roles marked as non-chapter business, because the card hands them out.
- The card stores nothing per member. Each reader's buttons come from their own roles.

## Find a time cards
- Names are shown on purpose, because who is free is the point.
- It isn't a kind of poll, for the same reasons as a sign-up.
- Schedule and Close write only while the card links no event, so a late Close can't erase the link and two Schedules can't both win.
- A client can't send the scheduled time or event with the card.

## Rich-message renderer registry
- A task, event, hours or recruitment card is a snapshot from when it was made and is never rewritten. Its live state is read from the record.
- Draw no status and no button until that read lands, because the snapshot's status is always its first one. Someone who can't read the record sees the snapshot alone, never a made-up status.
- A card button isn't optimistic and `actOnCard` doesn't drop a second tap, so a new card guards against one itself (#1499).
- An announcement card draws the message's text, not its payload, because the text is what the push showed.

## The team's Dev log channel
- It is a tool for the people who build Frapp, not a feature. It lived on staging only (Paul, 2026-11-16: "move, not copy"), and nothing posts to it since staging stopped being deployed (#7643). The route goes next.
- The route takes facts, and the server writes the sentence and every link. A request can't name a channel, a sender or an address.
- Titles lose their brackets and links before they are posted, because anyone can title an issue in a public repository.
- Its posts are ordinary text, not system notices, because a notice draws no links.
