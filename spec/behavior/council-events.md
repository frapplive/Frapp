# Council events rules

What someone changing a council's calendar or its scan check-in has to know and cannot get from the code or the tests. The code owns the limits and the words. Built in [#8909](https://github.com/frapplive/Frapp/issues/8909) on Paul's go, 2026-12-23.

## Why it isn't an event

- A council event has its own tables and never writes to `events`. A chapter's event belongs to one chapter and carries points, required roles, a series and minutes. A council's is counted per chapter, and the people who come belong to other tenants.
- So nothing here earns points, marks anyone absent, or reaches the chapter's attendance.
- This is the one place people check themselves in (Paul, 2026-12-23): whoever runs a council event may not know who is coming from each chapter. A chapter's own events keep the organizer marking who came ([`events.md` § Check-In](events.md#check-in)).

## What a council asks for

- An event asks each chapter for anyone who can come, a number of people, a percent of its members, or certain roles. A percent counts the members who aren't alumni, rounded up.
- No chapters picked means every chapter in the council, including one that joins later. An event for the council's own people asks nobody for anything.
- A chapter that leaves the council stays on an event it was picked for by name, and on any event once check-in has opened, so nobody at the door is turned away and the count stays whole.
- What each chapter has to send is fixed when check-in first opens. Otherwise a percent would move with the roster, and a chapter that was full could fall short a week later.
- The semester's record counts only events that asked for someone, used check-in and have ended, so an event nobody scanned at makes no chapter look absent.
- A council sees who came by name, like a sign-in sheet (Paul, 2026-12-23), at events of every kind. Everyone in the council reads the counts; names, links and changes need `council:calendar_manage`.

## The code

- The council's link never changes, so it can go on a slide. The code on the page it opens keeps changing, so a photo of it stops working soon after it is taken.
- An officer can hold up the same changing code on their own phone (Show the code, [#9148](https://github.com/frapplive/Frapp/issues/9148)). It reads the slide link's page, so it closes with check-in and is never the still picture.
- The page is public, because the computer in the room is often nobody's own. Its key is separate from the event's id, which chapters can read, so nobody in a chapter can work the link out.
- The picture of the code is for a room with no internet. It can't change, so a photo of it works for as long as check-in is open. That is the price of having it.
- Someone in the room can still send the code to a friend, who has a short time to use it. Checking location would stop that by asking everyone for theirs, so it isn't done.

## Checking in

- A code works only while an officer has check-in open. It closes by itself some time after the event, in case nobody does it.
- A scan is traded at once for a pass that belongs to that event. Signing in or filling in the form can take longer than a code lasts, and only a pass checks anyone in. The phone app opens a scan before sign-in and before anyone has a chapter, and comes back to it after.
- A member of one of the event's chapters is checked in with nothing to fill in, for their own chapter. Someone in two of them counts for the first, never both.
- Anyone else gets a short form: a name, a chapter, and a role where the event asks for roles. It needs no account.
- A typed name gives way when the same person signs in and scans. Only a typed name can be taken off the list, because a member's own scan is theirs.
- Installed phone apps from before this shipped don't know the code and open Calendar instead.

## In a chapter

- The event shows in each chapter's own Calendar and home, so members never open a second place. It isn't under Calendar's Required filter, which is the absence sweep's rule.
- Whoever holds `events:update` picks who goes and who fills each role. Everyone in the chapter reads it.
- **No council route reads who a chapter picked.** It is the chapter's own planning, and a council learns only who came.
- A role is filled by the person the chapter chose for it, else by whoever holds the chapter's own role for that job ([`council-officers.md` § Which role does a job](council-officers.md#which-role-does-a-job)). The person chosen is kept for the next event that asks for that role, until the chapter matches a role to it.
- A role nobody fills shows in Needs you for whoever can choose, until the event is over.
- Someone who leaves the chapter drops out of who is going.

## Deleting

- Deleting an event deletes its sign-in sheet, and the app says so first.
- When an account is deleted, its picks and roles go. Its rows on a sheet stay under "Deleted User", so what a chapter sent still adds up.
- A typed name belongs to no account, so only an officer of the council can remove it.
