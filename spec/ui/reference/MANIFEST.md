# The reference boards

This page indexes Paul's concept boards for Frapp's look and holds the rulings he made after they were drawn.
The old text is in Git history at `89bcc2a`.

## How to use this

The boards' look shipped on 2026-12-17. For a screen that is built, the screens in `apps/web/frapp` and `apps/mobile/frapp` are the record of how it looks now. Open a board to see the look Paul picked, to check a state, or to build something still planned. Later rulings beat a board.

1. Find your screen in the tables below and open the board's PNG and HTML.
2. Read [Rulings after the boards](#rulings-after-the-boards) for that screen.
3. Design a state no board draws from the [rulebook](../../../.claude/skills/ui-development/rulebook.md) and the existing components, and list it in your PR.

| Status       | Meaning                                                                                                          |
| ------------ | ---------------------------------------------------------------------------------------------------------------- |
| picked       | Paul picked it. Built, unless its row says otherwise.                                                            |
| context      | A study, a map, a parked look, or an onboarding flow mock whose look was replaced. Read it, don't copy its look. |
| superseded   | Picked, then replaced by a later ruling. Don't build it.                                                         |
| **planned**  | Picked or drawn, but not built. Build it only with the issue its row names.                                      |
| proposed     | Drawn by an agent and waiting for Paul's yes. Don't build it. None today.                                        |
| not exported | Not picked, or a capture with real members. Don't build it.                                                      |

A code comment that cites a canvas note, such as `s-r4-data`, means a note in the old text.

## Files

- Boards are `<Board>.html` and `<Board>.png` in `app/` and `onboarding/`. The `P3H` boards have only a PNG.
- The HTML loads Figtree from Google Fonts. Without network access its sizes and line breaks are wrong, so read those from the PNG.
- An onboarding board shows only its first screen. [O-Paths](onboarding/O-Paths.html) shows every step.
- The chapter and the people on every board are made up.
- Don't edit a board by hand, and export again only when Paul says so. The canvases are his private artifacts, and an edited copy no longer matches them.

## Rulings after the boards

Paul's decisions that a board doesn't show or shows differently. Don't ask them again. Rulings on glass, buttons, corners, headers and status symbols are in [`frapp-ui.md`](../design-system/frapp-ui.md) and [`tokens.md`](../design-system/tokens.md).

### The whole app

- Dark only until after the beta (2026-11-30).
- Turned down: a ladder of grey surfaces, and removing the pages beside chat.
- Controls are two heights on the phone (44 standing alone, 32 inside a row or a line of chips) and three looks on both apps: white for the one main action, a grey fill with no outline for every other control, and glass only for a phone header's round buttons and the tab bar. This replaces the boards' outlined quiet buttons and pills (2026-12-19, #8315).
- An empty page or list is a picture of its own, a short joke and the button that adds the first one ([`frapp-ui.md` § EmptyPlace](../design-system/frapp-ui.md#emptyplace)). This replaces the one-line empties and their words on R15Empty, R4Empty and every other board, and the desk calendar on an empty day (2026-12-24, #9088).

### Navigation

- The web sidebar has Messages, Calendar, Resources and More. More holds Directory, Recruitment and Photos (2026-11-30, Photos 2026-12-11). Some boards still draw Directory in the sidebar.
- On the web, what belongs to the chapter opens from its name at the top, and what is yours opens from the menu at the foot (2026-11-30).
- On the phone, Directory, Resources, Recruitment and Photos are on the chapter's page. The fourth tab is named Profile (2026-11-30, Photos 2026-12-11).

### Calendar and meetings

- The name stays Calendar, though members asked for Activity (2026-11-29).
- Its views are Schedule, Month and Tasks. There is no week or day view, and no RSVP (2026-11-28).
- Required is a filter with no count, here or on Profile (2026-11-30).
- On the web a task or an event opens beside the list, not as a whole page (2026-12-16).
- Attendance is marked in the event's People tab, so R3Attend's separate page is replaced (2026-12-14). Take attendance goes away once everyone is marked (2026-12-15).
- Minutes live on the event's page, and recording starts there and nowhere else (2026-12-15).

### Messages and chat

- Chat backgrounds stay behind messages, though no board draws them (2026-12-03).
- Threads are listed under their channel. There is no Threads list (2026-12-17).
- Officers edit a channel's details in place (2026-12-13). On the phone they are a screen of their own, opened from the channel's title or its More, which replaces the Members symbol on R6Phones (2026-12-14).

### Directory, Profile and Settings

- Invited people are listed in Directory (2026-11-30).
- On the phone the Directory picks its list from one Lists dropdown with each list's count, first in the row under the search, then Filter, which holds Sort. This replaces the switch under the header and the Sort pill (2026-12-19, #8315). Web keeps its switch in the header.
- A member opens as a card floating beside what you pressed, in chat and in Directory. It replaces the side pane on R8Member and R8Exec and the page on R8Phones (2026-12-17).
- Profile has no tabs. Your photo is a poster at the top, Points and Service hours are two numbers that each open a page, and one card holds the rest. A gear replaces "...". This replaces the layout on R9bBeside, R9bRecord, R9bHours, R9bPhones and R15Profile (2026-12-14).
- Study hours were rebuilt, so the Study half of R15Profile, R15Empty and R9bRecord and the Study hours tab on R12Chapter and R12Phones no longer hold. A host marks who came to a session, the timer runs on the web and the phone, your study hours are a third number at the top of Profile, and study zones, points for studying and the weekly goal are gone (2026-12-22, #8758). What it does now: [`study-hours.md`](../../behavior/study-hours.md).
- On the web, Settings is one list with no switch between two sides (2026-11-30). On the phone it is two lists: yours opens from Profile, the chapter's from the chapter's page. On the web its groups are "Your settings" and "Chapter settings", where the boards say User and Chapter. The chapter's own pages are "Chapter chat" and "Chapter Intelligence", so no two rows share a name (2026-12-10).

### Recruitment

- During a bid vote the room sees only how many have voted. Afterwards only the chair sees the count (2026-11-30).
  - _Changed in #7674 by pdcarlson, 2026-12-22:_ afterwards the count is for whoever the chapter lets run a vote or see who voted.
- A chapter votes on bids by its own rules, in the room or over a day, and the one-tap vote is gone (2026-12-22, #7674; [`rush.md` § Voting on bids](../../behavior/rush.md#voting-on-bids)). This replaces the votes counted on R14Board, R14Prospect, R14Phones and R15Recruit. What Start a vote opens, a vote over a day and the settings are on no board; Paul approved drawings of them that day, which aren't exported.
- Frapp sends no bid and takes no answer to one. A member marks a prospect Bid given, Said no or Joined, and invites them with the normal invite (2026-12-22, #8823; [`rush.md` § Bids](../../behavior/rush.md#bids)). This replaces Bid extended, Bids out and Accepted on R14Board, R14List, R14Prospect, R14Summary, R14Phones and R15Empty, Bids expire after on R12Chair and R12Phones, Send bids on R15Settings, and the path of someone who gets a bid on O-Paths.
- What a member sees first is still open. The board is today's default. Paul said he will raise it, so don't ask (2026-11-30).

### Frapp Intelligence

- The working steps fold to one line above the answer, "Thought for 12 seconds" (2026-11-29).
- History is a small button beside new conversation, not a switch (2026-11-30).
  Changed in #8548 by Paul, 2026-12-22: the two buttons are now All threads and New thread, and on the phone they share one glass pill. Every "conversation" with Frapp on the boards is a thread. These are the member's own threads with Frapp, so a channel's threads still have no list.
- An answer's sources fold into a count under it, which replaces the chips on R11Answer (2026-12-15).
- Ask opens beside the page, with Full page to widen it (2026-12-15).
  Changed in #8548 by Paul, 2026-12-22: Full page is gone ("full page is not right for this"). On the web New, a thread and All threads all open in the panel beside the page.
- New is only New: on the web it is the things the member may start, whether or not they have Frapp Intelligence, with no question field and no greeting. This replaces R10New, and the six things to start leave R11Start (2026-12-22, #8548).
- Frapp Intelligence has a row in the chat list with the member's latest threads under it, three on the web and two on the phone. The row starts a new thread (2026-12-21, #8548).
- Where the boards draw a star for Frapp Intelligence, its wordmark goes instead ([`brand-identity.md` § 2](../brand-identity.md#2-the-mark)) (2026-12-21, #8548).

### Resources and Google Drive

- Planned: a member is asked for a Google account the first time they press Open in Google Drive, never at sign-up (2026-11-29).

### Onboarding

- Every screen before the app was redrawn as the house in cut paper (Paul, 2026-12-23, #8984: [the drawing he approved](https://claude.ai/artifact/5cBTSSVi8tiiHQi5k3FMv5), [`frapp-ui.md` § Before the app](../design-system/frapp-ui.md#before-the-app)). It wins over every board of the onboarding canvas, and the rulings that shaped those boards went with them.
- A yes to a bid goes nowhere in Frapp: someone given one joins from the normal invite (#8823, 2026-12-22).
- Founding has no chat display step (2026-11-30).
- Planned: on a new phone, sign-in comes first and the old phone's code sits below it (2026-11-30).
- Planned: the desktop app's first launch leads with the phone code, with sign-in beside it (2026-12-01).

## The app canvas

### Shell and every screen

| Board                                                                  | Screen                                                           | Status  |
| ---------------------------------------------------------------------- | ---------------------------------------------------------------- | ------- |
| [R10Find](app/R10Find.html) · [PNG](app/R10Find.png)                   | Search, before you type                                          | picked  |
| [R10FindTyped](app/R10FindTyped.html) · [PNG](app/R10FindTyped.png)    | Search, typed                                                    | picked  |
| [R10Bell](app/R10Bell.html) · [PNG](app/R10Bell.png)                   | Notifications, from the bell                                     | picked  |
| [R10New](app/R10New.html) · [PNG](app/R10New.png)                      | New                                                              | picked  |
| [R10ChapterWeb](app/R10ChapterWeb.html) · [PNG](app/R10ChapterWeb.png) | The chapter's menu, from its name                                | picked  |
| [R10MenuB](app/R10MenuB.html) · [PNG](app/R10MenuB.png)                | Your menu                                                        | picked  |
| [R10Phones](app/R10Phones.html) · [PNG](app/R10Phones.png)             | The shell on the phone                                           | picked  |
| [R15Shell](app/R15Shell.html) · [PNG](app/R15Shell.png)                | Nothing found, an empty bell, a narrow window, the desktop frame | picked  |
| [R15Empty](app/R15Empty.html) · [PNG](app/R15Empty.png)                | Empty states on every screen                                     | picked  |
| [R15List](app/R15List.html) · [PNG](app/R15List.png)                   | List of the states drawn in round 15                             | context |
| [R15Light](app/R15Light.html) · [PNG](app/R15Light.png)                | Light mode, parked until after the beta (#4641)                  | context |

### Calendar, events and tasks

| Board                                                            | Screen                                             | Status |
| ---------------------------------------------------------------- | -------------------------------------------------- | ------ |
| [R2Schedule](app/R2Schedule.html) · [PNG](app/R2Schedule.png)    | Calendar, Schedule                                 | picked |
| [R2Month](app/R2Month.html) · [PNG](app/R2Month.png)             | Calendar, Month                                    | picked |
| [R2Tasks](app/R2Tasks.html) · [PNG](app/R2Tasks.png)             | Calendar, Tasks                                    | picked |
| [R2Given](app/R2Given.html) · [PNG](app/R2Given.png)             | Tasks you gave out                                 | picked |
| [R2Phones](app/R2Phones.html) · [PNG](app/R2Phones.png)          | Calendar on the phone                              | picked |
| [R3Event](app/R3Event.html) · [PNG](app/R3Event.png)             | An event while it is on                            | picked |
| [R3EventPast](app/R3EventPast.html) · [PNG](app/R3EventPast.png) | A meeting afterwards                               | picked |
| [R3Task](app/R3Task.html) · [PNG](app/R3Task.png)                | A task                                             | picked |
| [R3Attend](app/R3Attend.html) · [PNG](app/R3Attend.png)          | Taking attendance                                  | picked |
| [R3Phones](app/R3Phones.html) · [PNG](app/R3Phones.png)          | Event and task on the phone                        | picked |
| [R15Calendar](app/R15Calendar.html) · [PNG](app/R15Calendar.png) | New event, new task, repeats, asking to be excused | picked |
| [R15Required](app/R15Required.html) · [PNG](app/R15Required.png) | The Required filter                                | picked |

### Meetings and minutes

| Board                                                            | Screen                                      | Status |
| ---------------------------------------------------------------- | ------------------------------------------- | ------ |
| [R7Meeting](app/R7Meeting.html) · [PNG](app/R7Meeting.png)       | A meeting: Summary                          | picked |
| [R7Notes](app/R7Notes.html) · [PNG](app/R7Notes.png)             | A meeting: Notes                            | picked |
| [R7Draft](app/R7Draft.html) · [PNG](app/R7Draft.png)             | A draft before it is posted                 | picked |
| [R7Find](app/R7Find.html) · [PNG](app/R7Find.png)                | Minutes in Resources                        | picked |
| [R7Phones](app/R7Phones.html) · [PNG](app/R7Phones.png)          | Meetings on the phone                       | picked |
| [R15Meetings](app/R15Meetings.html) · [PNG](app/R15Meetings.png) | No minutes yet, editing, transcript, agenda | picked |

### Resources

| Board                                                                  | Screen                                | Status                                                       |
| ---------------------------------------------------------------------- | ------------------------------------- | ------------------------------------------------------------ |
| [R4Docs](app/R4Docs.html) · [PNG](app/R4Docs.png)                      | Resources, the top level              | picked                                                       |
| [R4Folder](app/R4Folder.html) · [PNG](app/R4Folder.png)                | Inside a folder                       | picked                                                       |
| [R4Inside](app/R4Inside.html) · [PNG](app/R4Inside.png)                | Inside a folder, a file's menu open   | picked                                                       |
| [R4Search](app/R4Search.html) · [PNG](app/R4Search.png)                | A search                              | picked                                                       |
| [R4File](app/R4File.html) · [PNG](app/R4File.png)                      | A file open                           | picked                                                       |
| [R4FileWide](app/R4FileWide.html) · [PNG](app/R4FileWide.png)          | A file at full width                  | picked                                                       |
| [R4Access](app/R4Access.html) · [PNG](app/R4Access.png)                | A folder's access list                | picked                                                       |
| [R4Levels](app/R4Levels.html) · [PNG](app/R4Levels.png)                | What View, Edit and Manage allow      | picked                                                       |
| [R4Menus](app/R4Menus.html) · [PNG](app/R4Menus.png)                   | Every menu                            | picked                                                       |
| [R4Empty](app/R4Empty.html) · [PNG](app/R4Empty.png)                   | Day one                               | picked                                                       |
| [R4Sync](app/R4Sync.html) · [PNG](app/R4Sync.png)                      | The Drive status symbol, open         | picked; the access lines are **planned** (#6598)             |
| [R4SyncStates](app/R4SyncStates.html) · [PNG](app/R4SyncStates.png)    | The symbol's three states             | picked; the access lines are **planned** (#6598)             |
| [R4AccessDrive](app/R4AccessDrive.html) · [PNG](app/R4AccessDrive.png) | A folder's list with Drive sync on    | **planned** (#6598)                                          |
| [R4Link](app/R4Link.html) · [PNG](app/R4Link.png)                      | Linking a Google account              | **planned** (#6598)                                          |
| [R4Phones](app/R4Phones.html) · [PNG](app/R4Phones.png)                | Resources on the phone                | picked                                                       |
| [R4Phones2](app/R4Phones2.html) · [PNG](app/R4Phones2.png)             | Files and folders on the phone        | picked                                                       |
| [R4Phones3](app/R4Phones3.html) · [PNG](app/R4Phones3.png)             | Drive status and day one on the phone | picked; the access and linking parts are **planned** (#6598) |

### Messages and chat

| Board                                                            | Screen                                                  | Status |
| ---------------------------------------------------------------- | ------------------------------------------------------- | ------ |
| [R6Chat](app/R6Chat.html) · [PNG](app/R6Chat.png)                | A channel                                               | picked |
| [R6Menu](app/R6Menu.html) · [PNG](app/R6Menu.png)                | A message's menu                                        | picked |
| [R6Thread](app/R6Thread.html) · [PNG](app/R6Thread.png)          | A thread                                                | picked |
| [R6Cards](app/R6Cards.html) · [PNG](app/R6Cards.png)             | Event, poll and task cards                              | picked |
| [R6Composer](app/R6Composer.html) · [PNG](app/R6Composer.png)    | The composer                                            | picked |
| [R6Side](app/R6Side.html) · [PNG](app/R6Side.png)                | The channel list                                        | picked |
| [R6DMs](app/R6DMs.html) · [PNG](app/R6DMs.png)                   | Direct messages                                         | picked |
| [R6Phones](app/R6Phones.html) · [PNG](app/R6Phones.png)          | Messages and chat on the phone                          | picked |
| [R15Messages](app/R15Messages.html) · [PNG](app/R15Messages.png) | Search, pinned, details, new channel, photo, send later | picked |

### Directory

| Board                                                               | Screen                                          | Status |
| ------------------------------------------------------------------- | ----------------------------------------------- | ------ |
| [R8Dir](app/R8Dir.html) · [PNG](app/R8Dir.png)                      | Directory                                       | picked |
| [R8Office](app/R8Office.html) · [PNG](app/R8Office.png)             | Sorted by office                                | picked |
| [R8Member](app/R8Member.html) · [PNG](app/R8Member.png)             | A member                                        | picked |
| [R8Exec](app/R8Exec.html) · [PNG](app/R8Exec.png)                   | A new member, as an exec                        | picked |
| [R8Bulk](app/R8Bulk.html) · [PNG](app/R8Bulk.png)                   | A role for several members                      | picked |
| [R8Phones](app/R8Phones.html) · [PNG](app/R8Phones.png)             | Directory on the phone                          | picked |
| [R15Directory](app/R15Directory.html) · [PNG](app/R15Directory.png) | Filters, invites, an alumnus, removing a member | picked |

### Profile

| Board                                                         | Screen                                     | Status |
| ------------------------------------------------------------- | ------------------------------------------ | ------ |
| [R9bBeside](app/R9bBeside.html) · [PNG](app/R9bBeside.png)    | Profile                                    | picked |
| [R9bStatus](app/R9bStatus.html) · [PNG](app/R9bStatus.png)    | Setting your status                        | picked |
| [R9bRecord](app/R9bRecord.html) · [PNG](app/R9bRecord.png)    | Points                                     | picked |
| [R9bHours](app/R9bHours.html) · [PNG](app/R9bHours.png)       | Hours                                      | picked |
| [R9bEdit](app/R9bEdit.html) · [PNG](app/R9bEdit.png)          | Editing your profile                       | picked |
| [R9bLeave](app/R9bLeave.html) · [PNG](app/R9bLeave.png)       | Cancel with unsaved changes                | picked |
| [R9bDraft](app/R9bDraft.html) · [PNG](app/R9bDraft.png)       | Back to a kept draft                       | picked |
| [R9bPhones](app/R9bPhones.html) · [PNG](app/R9bPhones.png)    | Profile on the phone                       | picked |
| [R15Profile](app/R15Profile.html) · [PNG](app/R15Profile.png) | Study hours, logging hours, the photo menu | picked |

### Settings

| Board                                                            | Screen                                                | Status  |
| ---------------------------------------------------------------- | ----------------------------------------------------- | ------- |
| [R12You](app/R12You.html) · [PNG](app/R12You.png)                | Your settings                                         | picked  |
| [R12Member](app/R12Member.html) · [PNG](app/R12Member.png)       | A member's settings                                   | picked  |
| [R12Chapter](app/R12Chapter.html) · [PNG](app/R12Chapter.png)    | Chapter settings                                      | picked  |
| [R12Chair](app/R12Chair.html) · [PNG](app/R12Chair.png)          | A committee chair's settings                          | picked  |
| [R12Search](app/R12Search.html) · [PNG](app/R12Search.png)       | Settings search                                       | picked  |
| [R12Phones](app/R12Phones.html) · [PNG](app/R12Phones.png)       | Settings on the phone                                 | picked  |
| [R15Settings](app/R15Settings.html) · [PNG](app/R15Settings.png) | Account, linked apps, semester, roles, unsaved change | picked  |
| [R12Map](app/R12Map.html) · [PNG](app/R12Map.png)                | Map of where each setting went                        | context |

### Recruitment

| Board                                                            | Screen                               | Status                                                                                                                                                                                                     |
| ---------------------------------------------------------------- | ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [R14Board](app/R14Board.html) · [PNG](app/R14Board.png)          | The board                            | picked                                                                                                                                                                                                     |
| [R14List](app/R14List.html) · [PNG](app/R14List.png)             | The list                             | picked; the checkboxes and giving many at once are **planned**                                                                                                                                             |
| [R14Prospect](app/R14Prospect.html) · [PNG](app/R14Prospect.png) | A prospect beside the list           | picked                                                                                                                                                                                                     |
| [R14Summary](app/R14Summary.html) · [PNG](app/R14Summary.png)    | The summary                          | picked                                                                                                                                                                                                     |
| [R14Signups](app/R14Signups.html) · [PNG](app/R14Signups.png)    | Sign-ups, the form and its codes     | picked                                                                                                                                                                                                     |
| [R14Phones](app/R14Phones.html) · [PNG](app/R14Phones.png)       | Recruitment on the phone             | picked; the vote (4) differs as R14Vote does; Prospects on attendance (5) is **planned** (#7674)                                                                                                           |
| [R15Recruit](app/R15Recruit.html) · [PNG](app/R15Recruit.png)    | Bids out, accepted, expired, closing | closing and the vote's result line are picked, the line in new words: "voted to give Oscar a bid" or "voted not to" (#7674); the bids are superseded (#8823)                                               |
| [R14Vote](app/R14Vote.html) · [PNG](app/R14Vote.png)             | The bid vote, on the chair's screen  | picked; the chips say the chapter's own rules, such as "67% to pass" and "Anonymous", the bar marks the quorum, and a name has no count of events, because attendance isn't recorded for prospects (#7674) |
| [R14Attend](app/R14Attend.html) · [PNG](app/R14Attend.png)       | Prospects on an event's attendance   | **planned** (#7674)                                                                                                                                                                                        |
| [R14Council](app/R14Council.html) · [PNG](app/R14Council.png)    | A council's view of every student    | **planned** (#7674)                                                                                                                                                                                        |
| [R13Study](app/R13Study.html) · [PNG](app/R13Study.png)          | A study, no drawings                 | context                                                                                                                                                                                                    |

### Frapp Intelligence

| Board                                                            | Screen                                        | Status |
| ---------------------------------------------------------------- | --------------------------------------------- | ------ |
| [R11Start](app/R11Start.html) · [PNG](app/R11Start.png)          | Before you ask                                | picked |
| [R11Answer](app/R11Answer.html) · [PNG](app/R11Answer.png)       | An answer                                     | picked |
| [R11Card](app/R11Card.html) · [PNG](app/R11Card.png)             | A request waiting for Confirm                 | picked |
| [R11History](app/R11History.html) · [PNG](app/R11History.png)    | History                                       | picked |
| [R11Channel](app/R11Channel.html) · [PNG](app/R11Channel.png)    | Asked from a channel                          | picked |
| [R6AskSteps3](app/R6AskSteps3.html) · [PNG](app/R6AskSteps3.png) | The working steps, folded                     | picked |
| [R11Phones](app/R11Phones.html) · [PNG](app/R11Phones.png)       | Frapp Intelligence on the phone               | picked |
| [R15Ask](app/R15Ask.html) · [PNG](app/R15Ask.png)                | First time, no access, a limit, a failed read | picked |

## The onboarding canvas

| Board                                                                                   | Screen                                                      | Status                                                                |
| --------------------------------------------------------------------------------------- | ----------------------------------------------------------- | --------------------------------------------------------------------- |
| [O-Paths](onboarding/O-Paths.html) · [PNG](onboarding/O-Paths.png)                      | Every path, step by step                                    | superseded (#8984)                                                    |
| [L-House2](onboarding/L-House2.html) · [PNG](onboarding/L-House2.png)                   | The invite, in the house                                    | superseded (#8984)                                                    |
| [M-Join](onboarding/M-Join.html) · [PNG](onboarding/M-Join.png)                         | Joining from an invite                                      | superseded (#8984)                                                    |
| [M-Found](onboarding/M-Found.html) · [PNG](onboarding/M-Found.png)                      | Founding a chapter                                          | superseded (#8984)                                                    |
| [M-Bid](onboarding/M-Bid.html) · [PNG](onboarding/M-Bid.png)                            | A yes to a bid                                              | superseded (#8823)                                                    |
| [M-Phone](onboarding/M-Phone.html) · [PNG](onboarding/M-Phone.png)                      | Back on a new phone                                         | superseded (#8984); Use your old phone is **planned** (#6565)         |
| [M-Setup](onboarding/M-Setup.html) · [PNG](onboarding/M-Setup.png)                      | The officer's first-day checklist                           | **planned** (#6563)                                                   |
| [N-InviteStates](onboarding/N-InviteStates.html) · [PNG](onboarding/N-InviteStates.png) | Other invite cases                                          | superseded (#8984)                                                    |
| [N-PhoneStates](onboarding/N-PhoneStates.html) · [PNG](onboarding/N-PhoneStates.png)    | New phone cases                                             | superseded (#8984); 2 and 3 are **planned** (#6565)                   |
| [N-BidStates](onboarding/N-BidStates.html) · [PNG](onboarding/N-BidStates.png)          | Bid cases                                                   | superseded (#8823)                                                    |
| [N-WebDesktop](onboarding/N-WebDesktop.html) · [PNG](onboarding/N-WebDesktop.png)       | Invite and first run on the web, sign-in on web and desktop | superseded (#8984); signing in with your phone is **planned** (#6565) |
| [Main](onboarding/Main.html) · [PNG](onboarding/Main.png)                               | Overview, round 1                                           | context                                                               |
| [A-Seat](onboarding/A-Seat.html) · [PNG](onboarding/A-Seat.png)                         | A seat saved for you                                        | context                                                               |
| [A-States](onboarding/A-States.html) · [PNG](onboarding/A-States.png)                   | Other cases of the seat                                     | context                                                               |
| [F-BringThemIn](onboarding/F-BringThemIn.html) · [PNG](onboarding/F-BringThemIn.png)    | Bringing the chapter in                                     | context                                                               |
| [G-Found](onboarding/G-Found.html) · [PNG](onboarding/G-Found.png)                      | Founding                                                    | context                                                               |
| [H-WebDesktop](onboarding/H-WebDesktop.html) · [PNG](onboarding/H-WebDesktop.png)       | Web and desktop codes                                       | context                                                               |
| [I-Bid](onboarding/I-Bid.html) · [PNG](onboarding/I-Bid.png)                            | A bid                                                       | superseded (#8823)                                                    |
| [I-BidStates](onboarding/I-BidStates.html) · [PNG](onboarding/I-BidStates.png)          | Bid cases                                                   | superseded (#8823)                                                    |
| [J-NewPhone](onboarding/J-NewPhone.html) · [PNG](onboarding/J-NewPhone.png)             | A new phone                                                 | context                                                               |
| [J-States](onboarding/J-States.html) · [PNG](onboarding/J-States.png)                   | New phone cases                                             | context                                                               |

The device list on N-PhoneStates draws a rough location. Don't show one ([`onboarding.md`](../../behavior/onboarding.md)).

## Stage 3H's sheet: screens no board draws

Captured from the app's own components, not from a canvas. Paul had said yes to all of them by 2026-12-11, and all are built.

| Board                                                                                                                              | Screen                               | Status                                                                                                  |
| ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| [P3HPhotos](app/P3HPhotos.png)                                                                                                     | Photos                               | picked                                                                                                  |
| [P3HAlbum](app/P3HAlbum.png)                                                                                                       | An album                             | picked                                                                                                  |
| [P3HPhoneChapter](app/P3HPhoneChapter.png)                                                                                         | Photos on the chapter's page, phone  | picked                                                                                                  |
| [P3HPhonePhotos](app/P3HPhonePhotos.png) · [P3HPhoneAlbum](app/P3HPhoneAlbum.png)                                                  | Photos and an album, phone           | picked                                                                                                  |
| [P3HCouncil](app/P3HCouncil.png)                                                                                                   | A council's Chapters                 | picked                                                                                                  |
| [P3HStartCouncil](app/P3HStartCouncil.png)                                                                                         | Start a council                      | superseded (#8757): a track of the house, in the same drawing as the rest of the screens before the app |
| [P3HWhatsNew](app/P3HWhatsNew.png) · [P3HPhoneWhatsNew](app/P3HPhoneWhatsNew.png)                                                  | What's new                           | picked                                                                                                  |
| [P3HError](app/P3HError.png) · [P3HNotFound](app/P3HNotFound.png) · [P3HLoading](app/P3HLoading.png)                               | Error, not found, loading            | picked                                                                                                  |
| [P3HPhoneError](app/P3HPhoneError.png) · [P3HPhoneNotFound](app/P3HPhoneNotFound.png) · [P3HPhoneLoading](app/P3HPhoneLoading.png) | The same, phone                      | picked                                                                                                  |
| [P3HPhoneArrange](app/P3HPhoneArrange.png)                                                                                         | Arrange channels, phone              | picked                                                                                                  |
| [P3HBackworkUpload](app/P3HBackworkUpload.png)                                                                                     | Backwork upload                      | picked                                                                                                  |
| [P3HDiscord](app/P3HDiscord.png) · [P3HDiscordChannels](app/P3HDiscordChannels.png)                                                | Discord import                       | picked                                                                                                  |
| [P3HPhoneNotifications](app/P3HPhoneNotifications.png)                                                                             | Notification settings, phone         | picked                                                                                                  |
| [P3HShellNotices](app/P3HShellNotices.png)                                                                                         | Desktop app and role preview notices | picked                                                                                                  |
| [P3HGetTheApp](app/P3HGetTheApp.png)                                                                                               | Get the app, in a phone's browser    | picked                                                                                                  |

- Start a council is on web and the phone (Paul, 2026-12-23, #8757). It was on the web only.
- A row on a council's Chapters is the mark and the name, with "Suspended" marked. The school is said once, in the header (2026-12-21).
- Arrange channels has no line saying that everyone sees the order (2026-12-11).

## Not exported, not picked

Don't propose these again:

- Folders that open in place. You step into a folder.
- One long meeting page, or minutes on a page of their own.
- Your menu holding the chapter's rows.
- History behind a switch, or Settings behind a switch between two sides.
- A line above an answer that opens into rows, or a "What it read" control under it.
- Separate Activity and Calendar pages.
- Onboarding as a member card, a moving day, straight into the room, a letter, a class composite or a storybook house.

Boards named `Before...` were captures of staging with real members' names, so they were never exported.
