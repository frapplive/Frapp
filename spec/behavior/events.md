# Events and attendance rules

What someone changing events, the calendar or attendance has to know and can't get from the code or its tests, which are the record of everything else. The old text is in Git history at `c731e38`.

## Event Creation
- Points and Required belong to `events:update` holders. A create from anyone else is saved lowered (no points, nobody required), never refused, because every client sends a point value and installed builds copy a type's "required" into the form, so a refusal could never be fixed by the member.
- The edit and delete routes ask only for `members:view`, because a route permission can't say "or made this event". The service decides. Whoever made an event may edit and delete it (Paul, 2026-12-16).
- The refusal reads the same for an event that is missing, hidden from the caller or someone else's, so it never confirms that a hidden event exists.
- Once an officer has put points or Required on an event, its maker can't change who it reaches or delete it, because deleting erases attendance. A maker's change to a whole series is checked against every meeting it would write.
- Repeating events:
  - The old tokens (`WEEKLY` and so on) are still accepted, and still sent when they make the same meetings, because installed phone builds read only tokens.
  - A full rule names its own time zone. Chapters keep none. A token is stepped in the zone of the request that saves it, then the saver's stored zone, then the creator's, then UTC. The request comes first because the stored zone lags after a trip.
  - A series change never touches a meeting that has started, by the server's clock and the stored start, because attendance is deleted with its event. There is deliberately no "this and past".
  - When the first meeting has started, a series change splits it off and gives the rest a new first meeting, because the first meeting is the template the others are rebuilt from. The series' id changes on purpose. The old id keeps pointing at the meeting that happened.
  - Clients send only the fields that changed, because "All upcoming" writes every field it is sent onto every meeting.
  - Installed builds send the whole event back, so compare values, not which fields arrived. A rebuild nobody asked for deletes meetings that hold excuses. For the same reason a series save from a later meeting drops the times it sends.
  - When an edit rebuilds the meetings, write the later ones first and the first one last, because a retry compares against the first one.
  - Deleting or detaching the first meeting must name a successor, because the database only clears the link and the rest would stop being a series.
- Who an event is for:
  - One rule, `eventAttendanceFor`, answers for reads, check-in, the absence sweep, pushes, reminders and calendar feeds. Don't write a second version. A reminder that reads it differently would send a hidden event's name to people who can't see it.
  - A person's own answer beats every role. Among roles, the strongest answer wins.
  - `others_invited` null keeps the old meaning (everyone is invited unless some roles are required), for old rows and old builds. An event that names a tier always writes it, because a tier nobody is in would otherwise open the event to everyone.
  - Picked tiers are stored as picked, and the database turns them into role ids. An event that has ended keeps the audience it had.
  - Someone who isn't invited gets a 404 on every read, never a 403. `events:update` holders are exempt, so they can find what they need to edit.
  - Deleting a role takes it off its members but leaves its id on events. An id that matches nobody is expected.
- <a id="limited-event-in-chat"></a>An event that leaves anyone out, whoever [everyone leaves out](#who-everyone-leaves-out) included, never posts its details card to chat, because Realtime sends the card to every reader of the channel. It posts a mention, and each reader's app draws it from that reader's own access. An edit that narrows the audience rewrites the cards already posted.
- Accepted: a push already on someone's phone can't be taken back when the audience narrows.
- Sharing or inviting never changes who can read a channel.

## Who everyone leaves out
- An event for everyone doesn't invite whoever the roles' Events for everyone switches leave out, or members with no base role ([`rbac.md` § Included in](rbac.md#included-in)).
- The switches are read when the event is made, and the answer is stored on it: `excluded_role_ids`, and `no_base_role` with `base_role_ids`. Every later check reads the event alone, so flipping a switch changes only events made after. Don't read the switches anywhere else.
- The API writes the answer, not the form, so an event made in chat, from a suggestion or on an older phone build leaves out the same people.
- An event that wasn't for everyone and is opened to everyone reads the switches then. Any other edit keeps who it was for.
- Every meeting of a repeating event is for the same people as the first. A duplicate is a new event and reads the switches.
- Naming a role, its tier or a person as Required or Optional invites them, and the same goes for members with no base role.
- A member who makes an event for everyone that would leave them out is invited to it by name, or they couldn't open, change or delete it. The same holds when they edit it. An officer's edit can still take them off by name. An `events:update` holder isn't added, because they see every event.
- Someone left out sees "Private event" where the event is shared in a channel they read, with no name, day or place. It shows nowhere else: not on Calendar, in search, in a link, in a notification, in a calendar feed or in Frapp Intelligence. `events:update` holders still see every event.
- A chat notification still names the event for whoever it invites.
- Events from before the switches (#8816) keep who they were for. Their alumni see them, and are held to nothing: not required, never absent, no check-in. `unheld_role_ids` says so on the event, and is empty on later ones.

## Dates, tentative and on the calendar only
- The days of an all-day event have no time zone. Its `start_time` and `end_time` are the saving request's midnights, stored only so that range reads find the event. Never show them, and never send a "starts soon" reminder from them.
- A save that sends times without `timing` makes the event a timed one, because only builds from before all-day events send that.
- An event on the calendar only takes no attendance, carries no points and requires nobody, and it counts neither way in anyone's standing. It can still invite someone by name, which is how its maker keeps it when a switch leaves them out.

## Agenda and attachments
- Once the meeting starts the agenda is locked, except check-offs, Tabled marks and New business (Paul, 2026-11-20).
- Checking off before the start is stopped by the apps only, because a check-off is part of saving the whole list.
- Who added an item, where it was tabled from and which message it came from are kept by the server under the item's id. Never take them from a client.
- An installed build saves the whole agenda and attachment list without the fields it doesn't know. The server keeps what the save left out. A release that adds an agenda field or an attachment kind must do the same for the builds before it.
- A file uploaded from an event is opened by whoever the event invites ([`chapter-docs.md` § Event files](chapter-docs.md#event-files), #7974).
- An agenda and its attachments belong to one meeting. A series save never copies them to the others, and a rebuilt meeting takes over the ones it replaces.
- A meeting's notes are its own too. Saving new ones changes that meeting alone, so a save that also changes Repeat or On the calendar only, which are the whole series', is refused until the notes are saved on their own.
- Each save names the agenda version it was edited from, and a stale one is refused. Saves from builds that send no version are written as sent. Accepted: an officer on an old build can still drop an item a member just added.
- Anyone invited adds to the agenda directly (Paul, 2026-12-11). A direct message can't be put on an agenda, because everyone invited would read it.

## Shows in a channel
- The match between an event and a channel is worked out on each read, never stored. Several matches, or none, show nowhere until someone picks. An event open to the whole chapter matches nothing, and direct messages never match.
- Only `events:update` holders pick the channel, because every member may create events.
- The reader's own access to the event decides what they see, whichever channel it shows in.

## Suggested agenda items
- Suggestions are drawn only from the minutes of events with the same audience, and never from Standards, because everyone invited reads the agenda. A meeting everyone could see also counts for a later one for everyone that leaves some out, so a chapter's meetings still follow each other after a role is switched out. Never the other way round.
- Each suggestion keeps the audience it was written for and is dropped when the event's audience changes.
- Tabled items need no AI and still show when AI is off.
- Adding a suggestion reuses its id as the item's id, so adding it twice makes one item.

## Event types
- A type's color is stored, not worked out from its place in the list, so reordering or deleting types changes nobody's color.

## Check-In
- Attendance is the organizer's to take, and members don't check themselves in (Paul, 2026-11-30). The check-in, code and host-screen routes stay only for installed phone builds. Don't build on them. A council's event is the exception: people scan in to it themselves, on routes of its own ([`council-events.md`](council-events.md), Paul, 2026-12-23).
- For those builds:
  - A code works once per member, not once, because the whole room scans the same one.
  - A valid code isn't enough where the event has a drawn zone or a host screen that knows where it is. The member's location is checked too, because a code can be forwarded.
  - The locations sent by host screens are deleted after the window closes and are never served.
- The check-in window still matters without check-in. It decides when marks can be set and when an unmarked member counts as absent.
- <a id="start-now"></a>Start now moves only how early the window opens, not the start time, because a new start would move the series, the reminders and everyone's calendar.

## Attendance Management
- <a id="take-attendance"></a>Whoever holds `events:update` takes attendance. The event's maker may too while it carries no points, or when nobody in the chapter holds the permission, because someone must always be able to (Paul, 2026-12-02). `organizerTakesAttendance` is that rule for both the button and the routes. A session that counts study hours is stricter ([`study-hours.md` § A session a host marks](study-hours.md#a-session-a-host-marks)).
- Late earns the same points as Here, and organizers mark themselves and earn like anyone (Paul, 2026-12-02).
- A mark, its points and the member's excuse move in one database transaction. The ledger only gains rows. Undoing a mark adds a reversing row.
- Clearing a mark after check-in has closed leaves an ABSENT row for someone the event required, because the absence sweep runs once per event and won't come back.
- A maker without `events:update` can't mark themselves Excused or change an ABSENT that someone else set.
- A member whose role no longer fits the event stays on the list while they have a mark, so a mark is never hidden from whoever could clear it.
- <a id="who-came"></a>`events:view_attendance` reads who came to any event its holder can see (Paul, 2026-11-24). It never shows an excuse's reason, because that is the member's, and it writes nothing.
- Changing an event's points later doesn't change what was already paid.
- Setting a status through the older `PATCH` route moves no points.

## Excuses
- An excuse goes to the event's maker. If the maker sent it, left or can't see the event, it goes to `events:update` holders. Nobody without `events:update` decides their own.
- Approving never overwrites Here, Late or an absence that an officer set.
- A Here mark leaves a waiting excuse in place, off the list, because clearing a mistaken tap has to bring it back.
- An organizer's Excused mark approves the excuse, and clearing it puts the excuse back to waiting with no push (Paul, 2026-12-02).
- When a series is rebuilt, excuses move to the meeting that replaces theirs. Members whose meeting has no replacement are told to ask again.
- Accepted: if the rebuild commits but its answer is lost, those members aren't told.

## Calendar Integration

### Calendar subscription
- The link is the whole credential, so its route has no sign-in. The token travels in the query, never the path, because request logs keep paths and drop queries.
- A link that was reset, or whose member left or lost `members:view`, answers with an empty calendar, not an error, because calendar apps keep their old copy when a fetch fails. An unknown token is a 404.
- Rate-limit only failed lookups, because Google and Apple fetch everyone's links from shared addresses.
- The database holds a hash of the token, for lookups, and a sealed copy, to show the link again (Paul, 2026-11-19). After an old sealing key is dropped, links sealed with it keep working until their member next asks to see the link. Then the old one stops and a new one replaces it.
- Reset cuts the old link off before it makes a new one, so a leaked link stops even when the server can't make another.

### Google Calendar
- Frapp asks Google only for the right to manage calendars it made itself (`calendar.app.created`), so it can never read a member's own events.
- Google's redirect connects nothing. The signed-in app finishes the sign-in, and only for the member who started it, so sending someone your sign-in link can't attach their account to yours.
- Accepted: an app on that person's phone that claims `frapp://` could still get around this, because a custom scheme can't be proven ours.
- If the member deletes Frapp's calendar in Google, that counts as disconnecting. Don't make it again.
- Don't revoke Google's access while another connection uses the same account, because Google revokes the whole account at once.
- The subscription link and the Google sync read one list, so the two always agree.

### The withdrawn `.ics` download
- Files exported before it was withdrawn carry `frapp://event-details?id=`, so that address must keep opening the event for good.
