# Study hours rules

What someone changing study hours has to know and can't get from the code or its tests, which are the record of everything else. Rebuilt from the ground up on 2026-12-22 (Paul, #8758). The version before it, with study zones, a location check and points, is in Git history at `8e927c9f`.

## What an hour is
- An hour comes from one of two places: a host marks who came to a session, or a member runs their own timer. Nothing else makes one. Hours earn no points, though a session's event can carry points for coming, as any event can.
- `study_hours_counted` in the database is the one definition of what counts. Every total, list and answer reads through it, so no two screens can disagree. Don't count hours anywhere else.
- A session counts in the week it started in, even when it runs past midnight on Saturday.

## A session a host marks
- A session is a Calendar event whose type has Counts as study hours on. It has no table of its own, so invitations, reminders and changes work as for any event.
- "The host marks who came" (Paul, 2026-12-22). Here and Late give the whole session until the host changes the time beside a name. Not here, Excused and a cleared mark give none. An event set by day has no length, so it gives one hour.
- Only `events:update` or `geofences:manage` holders take attendance at one, and once it carries points only `events:update`, because marking someone Here pays them out. Whoever made the event can't, unless nobody in the chapter holds `events:update`, because any member can create an event and would be marking their own hours.
- An organizer may mark themselves, as at any event ([`events.md` § Take attendance](events.md#take-attendance)).
- A check-in from an old phone build gives no hours, because no host gave them.
- The minutes are kept on the mark, so changing the event's length or type later changes nobody's hours.
- The #8758 migration gave every chapter a type that counts, named Study where it had none. A chapter made since starts with no event types (#5776), so its officers make one.

## On your own
- The timer is for studying alone: Start and Stop, on the phone and the web. It asks for no location and earns no points, because nobody saw it (Paul, 2026-12-22).
- The server keeps the time. A member can close the app, lose signal, or start on the phone and stop on the web.
- It stops itself at 3 hours, so a timer someone forgot counts 3 hours and no more. Nothing sweeps for it: every read works out the end, and the row is settled the next time the member touches the timer. A new read must do the same, or a forgotten timer would count nothing.
- A running timer counts nothing until it stops. A member has one at a time, and Start while one runs answers with that one.
- Nobody approves these hours. Instead a `geofences:manage` holder sees them and can take a session off, and a member can take off their own. The row stays, marked removed.
- A session that earned points under the old timer can't be taken off, because its points would stay behind.
- Alumni can't start one. They can stop one that was running when they became alumni.

## Who owes hours
- Whoever holds Manage study hours sets how many hours each person owes: any amount, every week or once by a day (Paul, 2026-12-22). There is no goal by role and no chapter default.
- The permission's key is still `geofences:manage`, from when it covered study zones, because roles store the key.
- No reason is asked for and no grades are stored.
- **Every week** counts that week alone. Hours over the amount don't carry into the next.
- **Once by a day** counts from the start of the week it was set to the end of its day, and leaves the list by itself once that week is over.
- A change starts with the current week, and hours already done that week still count. Weeks that are over keep what was owed then. Correcting a "once" before its day changes the one amount.
- A member is told by push when someone else sets or changes their hours. Nobody is told when they are ended.

## Weeks and semesters
- A week runs Sunday to Saturday in the time zone of whoever is looking, because Frapp keeps no zone for a chapter. The app sends it with each read.
- A semester starts where the rollover says ([`semester-rollover.md` § Historical Data](semester-rollover.md#historical-data)).

## Who sees what
- What someone owes and how much of it they've done is for that member and `geofences:manage` holders, and no other officer (Paul, 2026-12-22). The table has no policy, so only the API can read it, and every read that names another member asks for the permission.
- A host without the permission marks a session without seeing who owes hours.
- Someone who leaves the chapter drops off the list. Their amount is kept in case they come back, and goes when they delete their account.

## From before
- No saved session was deleted. Each still counts in its member's hours, and its points stay in the ledger. One left running when this landed was closed with the minutes it had.
- The `study_geofences` table and the `finish_study_session` function are still in the database, unused. Dropping them is a separate change that needs Paul's yes.
- Phone builds up to 0.20.0 still draw the old Study screen. They are told the chapter has no study zones, so they offer no Start. A pause, resume or heartbeat from one changes nothing, and setting the weekly study goal is refused with a line that says where hours are set now. Delete those routes once production's minimum mobile version is above 0.20.0.
