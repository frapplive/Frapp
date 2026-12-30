# Messages between chapters

Who can write to whom outside their own chapter, and what each side learns about the other. Approved by Paul on 2026-12-29 ([the drawings and the rules he said yes to](https://claude.ai/artifact/A9amdCRkVgNtYYSuwtwUss)) and being built in steps under [#3740](https://github.com/frapplive/Frapp/issues/3740), so a line here is intent until its step ships. Everything in [Chat rules](README.md) still holds unless this page says otherwise.

It has three parts: one person writing to another, groups, and a channel for each job that a council shares with its chapters.

## Whose conversation it is

- A conversation between chapters belongs to neither. It has no owning chapter, because the side that owned it would get the other's reports and could delete both sides' messages.
- Each person in it speaks for one chapter or council, fixed when they join. That is the chapter on their tag, and the only chapter whose Chat shows the conversation to them.
- A job channel is different. The council owns it, because it really is the council's.
- Reading one needs both a place in the conversation and a live membership with `members:view` in the chapter you speak for. No permission opens it otherwise, `*` included, so no officer can read a member's conversations with another chapter.
- One database rule answers who is in any conversation, and reading, live signals, push and search all use it. A chat route that hasn't been taught about these conversations answers 404, because a forgotten route should refuse and not leak.

## Who can write to whom

| Who writes | To whom | What happens |
| --- | --- | --- |
| An officer | The same job at another chapter | Straight in |
| Exec board | Exec board at another chapter | Straight in |
| A council officer | An officer of a chapter in that council, and back | Straight in |
| An officer | An officer with a different job | A request |
| A council officer | An officer of a chapter or council outside theirs | A request |
| An officer, or a member who can be found | A member who can be found | A request |
| A member with no job | An officer | Can't find them, unless that officer let people find them or asked them first |
| Anyone | A new member, an alum or a prospect, and back | Not possible |
| Anyone | Someone at another school | Not possible |

- **Both chapters must be checked.** Anyone can start a chapter, name it anything and be its President a minute later. Without a check that person could list every officer at the school and write to them.
  - A chapter is checked at a school when an approved council there has it as a member now, or when Frapp has checked it by hand. The check is for that one school, because a chapter can add itself to others.
  - Changing the chapter's name, letters or short name undoes a check by hand, because the tag would then show another chapter's identity.
  - The officers of a chapter that isn't checked are told so. It can't find anyone and nobody finds it.
- **Officer** means doing one of the council's jobs, by the matching in [`council-officers.md`](../council-officers.md#which-role-does-a-job). That matching has to be open to a chapter with no council too.
  - A chapter fills in that matching itself, so a role that more than 10 people hold, or that is matched to more than 3 jobs, doesn't make anyone an officer here. Otherwise one careless match would make a whole chapter findable.
- **Council officer** means holding `council:chapters_manage` in an approved council.
- **A member can be found** only after turning it on, and it is off by default. An officer is found by their job whatever their own switch says, and only by other officers. With their switch on, members who can be found find them too. The switch is kept for each chapter you are in and isn't the school directory's `directory_visibility`, which exists only for someone who has verified a school email.
  - A council's officers find officers and never a member with no job, because the switch says it is for people at other chapters.
  - Settings has the switch only for someone it would let people find, and for as long as it is on, so it can always be turned off. When nobody can find them, as in a chapter that isn't checked, it says so.
  - Leaving the chapter turns it off. Nothing else does: it stays on for someone who becomes an alum, and they are found again if they become a member again. It also counts at a second school once their chapter is checked there. The switch names each school.
  - People in your chapter can tell, because they can add you to a group.
- New members and alumni are left out by a positive test: you hold `MEMBER` or do a job, and hold neither `NEW_MEMBER` nor `ALUMNI`. A custom "Pledge" role with no base role would pass a test for only the last two.
- One rule decides all of this for the finder, a first message, a request and a group.
- Reach is asked only to start. Once two people have a conversation, a lost job or a switch turned off ends nothing.
- Someone who doesn't exist, someone hidden and someone left out all get the same 404.

## What crosses

- Name, photo, class year, chapter, role and bio. A group shows everyone in it to everyone in it, but never their class year or bio, because two of them may not be able to find each other. The role is only one that makes them an officer here, so a member with no job is on a tag by their chapter alone. Never email, phone or birthday, and never the nickname from their own chapter.
- Never whether someone is online, or has the conversation open, so no typing dots either. Read receipts work as they do in a chapter.
- Nobody from another chapter joins the member list, the Directory or a picker of your own chapter's people.
- A chapter's letters on its color, never its logo.
- Officers see which chapters at their school are on Frapp. A member with no job doesn't; they search by name for people who can be found, and find whoever asked them. To them two letters are a whole name, because every pair of letters would list a school in minutes.

## Requests

- A request is its own record and not a conversation. The conversation starts when it is accepted, so nothing about a waiting request reaches the message list, unread counts, search or read receipts.
- It is one message of text, up to 500 characters, with no files. Its links don't open until it is accepted.
- The sender sees "Request sent" and nothing more until it is accepted. Waiting, declined and blocked get exactly the same answer, and no code a sender can reach tells them apart.
- One request for each pair of people, whichever chapter either writes from. A second can't be sent, so a decline is never repeated and never shows. A sender who later gets the same job still sees "Request sent", because opening the conversation would undo the decline and waiting would reveal it.
- The person who got the request can write first while they can still find the sender, which accepts it, even after declining it. It counts from any chapter they write from, and in a conversation the two already have. If each writes to the other, the second message accepts the first.
- An accepted request becomes the conversation's first message, in the chapters it was sent between and at the time it was sent, so an old one doesn't jump to the top.
- Someone sees a request while they are still in the chapter it was sent to, and its sender is still in a checked chapter and can be reached. Otherwise a chapter could take another's name while its request waits, or accepting could start a conversation that the sender's app can't show. It comes back when that is true again, and the sender is never told.
- A block made somewhere else hides a waiting request and isn't an answer to it, so unblocking brings it back. Declining and blocking is an answer, and lifting that block brings back nothing. The sender sees no difference.
- Reporting a request declines it too.
- Someone Frapp has stopped still sees their requests, and can decline or report one but not accept it.
- Leaving a request alone is the way to say "not now". There is no button for it.
- Each side gets one notification: the person asked when it is sent, and the sender when it is accepted. The first names the sender and their chapter and leaves the words out, because they would show on a lock screen before anyone accepted them. Accepting by writing sends only the message's own.
- Each person is sent only what their app can open: someone whose phones can't show a request can't be asked until one of them is updated.

## Limits

Counted by person, not by chapter, in the same step as the write.

| What | Limit |
| --- | --- |
| Requests | 10 a day and 30 a week |
| Requests to one chapter | 3 a week |
| New conversations straight in | 20 a day |
| New groups between chapters | 5 a day |
| Starting any of them | 24 hours after joining the chapter you write from |
| Before the other person's first reply, or in a group before anyone of another chapter writes | Text only, and 3 messages |

- A refusal talks only about the sender's own count or age, never about what someone else did.
- In a group, only words that still name another chapter count as its answer. So a deleted account or chapter can bring the limit back, and never lifts it.
- The last row is there because straight in has no accept step, so without it the closest path would be the least protected.
- A group can be named only once somebody of another chapter has written in it, because its name is on every push.
- Starting a group with the same people goes into the one you already made until another chapter has written in it, because a new one would bring three more messages to people who never answered. Once you have sent three in ones you left, you can't start another with those people until one is answered.

## Groups

- You can add an officer or a member who can be found, if you could write to them straight in or already have a conversation with just the two of you. Being in a group together gives nobody a way to reach anyone.
- From your own chapter you can add the same two kinds of people and nobody else, because a group shows its members to strangers. New members and alumni can never be added.
- Adding someone who blocked you looks like it worked, and they never see the group. Refusing would tell you about the block, and so would anything else that treats them differently: they are listed, counted and mentioned like anyone else. Between two other people in a group, a block hides words as it does in a chapter.
- Everyone is added or nobody is, and a refusal never says who couldn't be. One school has to have checked every chapter in it, because two of them could otherwise be strangers from two schools.
- A group between chapters holds up to 20 people, because writing to a whole exec board takes more than the 10 a chapter's own groups allow.
- Message all on an exec board shows only when it has 2 to 19 people and every one of them can be in a group with you, because writing to part of a board under that name would mislead.
- Who is in it is fixed when it starts. Nobody can be added later, because they would read what was said before to someone who didn't know they'd see it.
- The others see it once its first message is sent, and that is also when a block on whoever made it counts. If someone still in it can't be in one by then, the message isn't sent.
- Anyone in it can name it, clear its name or leave. What someone who left had said stays under their name.
- It takes messages while anyone else has a place in it, someone who never sees it included, because closing it would show that they don't. The last one left keeps it, read only.
- It has no threads, like a direct conversation.
- Three ways to reach someone stay open:
  - Two people who can't write to each other can when a third puts them in a group. That includes someone whose request the other declined. The remedy is blocking or leaving.
  - Leaving doesn't stop whoever made it from starting another with you. Blocking them does, silently.
  - Someone who lifts a block on whoever made it still never sees that group, and a later message to the same people goes into it. Whoever made it can't be told.

## A council's job channels

- One channel for each job, holding every officer who does it in a chapter the council has now, plus the council's officers. Who is in it is worked out on every read and never stored, so an election changes it with nothing to update.
- Someone in two of those chapters is in it once: for the council if they are one of its officers, otherwise for the chapter they joined first.
- A new officer sees what was said before. A chapter that joins or comes back sees nothing from before that day, because the others may have been talking about it.
- It shows once two chapters have someone for the job, because a council would otherwise start with a list of empty channels. It also shows while something you can read was said in it, because a chapter leaving would otherwise hide the others' messages.
- Nobody can rename, move or delete one, officers of the council included. It would take every chapter's messages with it.
- A message can be removed by its sender, by a council officer with `channels:manage`, and by Frapp.
- A chapter's timeouts don't reach here. It isn't that chapter's channel.
- The council also has one announcements channel for its chapters' officers, where only the council posts and they can react. It shows once one chapter has an officer. It is a new channel. The council's own channels stay private, because opening one would hand chapters its history.

## Blocking and reporting

- A block made here is on the person and covers every conversation between chapters. It is silent and works by not delivering, [as in a chapter](README.md#block).
- Blocking someone of the chapter or council you speak for is that chapter's own block, so it hides them there as well. Otherwise you'd be told you won't see their messages and keep seeing them.
- A block made inside any chapter or council counts here too. It would otherwise be undone by writing from somewhere else. So unblocking someone here ends every block on them, wherever it was made.
- A block made here doesn't hide posts on the [suggestions board](../suggestions.md#who-sees-a-name), because that would show whose post is whose.
- Every report goes to Frapp and never to an officer of either chapter, because each would be judging their own. The team gets an email with a link and none of the words.
- The team sees what was reported and nothing else of the conversation. A report on a conversation carries that person's last 10 messages in it, and the form says so. Nobody handles a report about themselves or one they made.
- The team can close a report, remove a message, or stop someone from writing to other chapters for a week or until it is lifted. A stopped person is told, can't be found meanwhile, and keeps their own chapter's chat.
- When 5 of someone's last 10 requests are declined or blocked the team gets an email, which counts only requests sent after the last one. The sender sees nothing, because it would tell them what people chose.
- Nothing screens the words before they send, [as in a chapter](README.md#no-pre-post-content-filter). A stranger's first message is short, plain text and limited instead.

## When someone leaves or changes

| What happens | What it does |
| --- | --- |
| Someone leaves or is removed from their chapter | They lose the conversation at once. The other person keeps it and can't write in it. It comes back if they do. They leave its groups for good. |
| Someone becomes an alum | They keep their conversations and can reply. They can't start one. A request still waiting stays, and can be accepted. |
| Someone gains or loses a job | The role on their tag changes, and so do the job channels they are in. Their conversations stay. |
| A chapter leaves the council or is suspended | Its people leave the job channels. Direct conversations and groups stay. |
| A chapter is deleted | The other side keeps what was said, read only, under the chapter's old name. A request from or to it goes from both lists, and still stops a second. |
| A council is deleted | Its job channels go with it. |
| An account is deleted | Its messages stay under "Deleted User" with no chapter. Its places, requests and block list go. Reports and blocks against it stay. |
| Nobody is left in a conversation | A daily check finds it, and a year later it is deleted for good, with its messages and files. If a check finds somebody in it again first, it stays, and the year starts over once they go. An open report about it, or about the request that started it, keeps it until the report is closed. A group's member who never saw it because of a block still counts, or its going would tell whoever started it. |

## What doesn't work in one

- Forwarding in or out, cards for events, tasks and hours, forms, scheduled messages, reminders, saved messages, Important, albums, link previews, role mentions and chat backgrounds. Each one belongs to a chapter, and here there is none.
- Frapp Intelligence never reads one.

## Reaching people whose app has it

- Until this is promoted, only people on [beta](../release-rings.md) can be reached or are in a job channel. A message would otherwise land on an app with nowhere to show it while the sender is told it was sent.
- Someone whose phones all have an app too old to open a direct conversation can't be found or written to until one of them is updated, and the same goes for groups. Someone who only uses the web can.
