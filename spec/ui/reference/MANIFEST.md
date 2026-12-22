# The reference boards

Paul's concept canvases for the new Frapp, frozen in the repo on 2026-12-01 for the UI cutover ([#6440](https://github.com/frapplive/Frapp/issues/6440), exported by [#6441](https://github.com/frapplive/Frapp/issues/6441)). The canvases themselves are Paul's private artifacts; everything a builder needs from them is here. Where a board and a written doc disagree, the board wins and the doc gets fixed ([`../README.md` § Precedence](../README.md#precedence)).

## How to use this

1. Find your screen family in the tables below. Open the PNG and the HTML of every **picked** board for it (a board from [Stage 3H's sheet](#stage-3hs-sheet-screens-no-board-draws) has only its PNG), and read the notes under its row: Paul's words, what is real, how other apps do it, and where the design is weak.
2. Read [Rulings after the boards](#rulings-after-the-boards). Paul kept deciding after some boards were drawn; a ruling there beats the board.
3. Build only what is **picked**. Read **context** boards for the flow and the reasoning, never as a look to copy. Build a **planned** board only when its feature is being built.
4. A state no board draws is designed from the principles in the `ui-development` skill and the new components, and listed in your PR.

| Status | Meaning |
| --- | --- |
| **picked** | Paul picked it or called its screen good. Build it. |
| **context** | Read it, don't build it: a study, a map, an index, a parked look, or an onboarding flow mock whose look was replaced by the house of rooms (its flow and picks still bind). |
| **planned** | Drawn ahead of a feature that is not built yet. Build it with that feature. |
| **proposed** | Composed by an agent from the new components for a screen no board draws, waiting on Paul's one look ([Stage 3H's sheet](#stage-3hs-sheet-screens-no-board-draws)). Never build it until his yes makes it **picked**. |
| not exported | On the canvas but not here: not picked, set aside, or a capture of real members. Never build it. Listed at the end. |

## Files

- `app/<Board>.html` and `app/<Board>.png`, with `app.css` (and `app-light.css` for the parked light board) beside them. Open the HTML straight from disk; it needs no server. It does need the network for its typeface: every board loads Figtree from Google Fonts, and where that host can't be reached (offline, or a sandbox whose allowlist lacks `fonts.googleapis.com` and `fonts.gstatic.com`) the HTML falls back to the system face, so text widths and line breaks shift. Read sizes, wrapping and line breaks from the PNG then, which shows the board in Figtree. The PNG is a 1x render, its colours reduced to a palette to keep the repo small.
- `app/P3H<Board>.png` alone: the boards of [Stage 3H's sheet](#stage-3hs-sheet-screens-no-board-draws), captured from the new tree rather than exported from a canvas, so they have no HTML.
- `onboarding/<Board>.html` and `onboarding/<Board>.png`, with `onb.css` and the walkthrough's frames in `paths/`. On the canvas many onboarding boards play; here each is drawn at its first screen, and [O-Paths](onboarding/O-Paths.html) shows every flow step by step.
- The chapter on every board is the made-up "Northfield" at "State University", and every person is made up. The boards that captured real staging screens are not exported.
- The export and this manifest were generated from the canvases' files by two scripts kept in Paul's project folder (`ui-cutover-2026-12-01/export_reference.mjs` and `build_manifest.py`). Re-export only on Paul's word; a board changed by hand here no longer matches his canvas.

## Rulings after the boards

Paul's later decisions, each never to be re-asked. Where one disagrees with a board, the ruling wins.

**The whole app**

- Built dark only. Light mode is drawn (R15Light) and parked until after the beta (Paul, 2026-11-30, 3:22 PM).
- Groups are removed: the design leaves them off, and their tables, API and screens go at the cutover's sweep (Paul, 2026-11-30).
- Glass chrome, solid floating panes: sidebar, bars, headers and menus are glass; anything read sits on a solid raised pane, with space around the edges and between panes (Paul, 2026-11-28). *Corrected by Paul, 2026-12-01 ([#6445](https://github.com/frapplive/Frapp/issues/6445#issuecomment-7301924377)): menus, popovers and dialogs are solid floating layers with a soft dark shadow, as every board draws them; glass stays for the sidebar, bars, headers and the phone's tab bar.* *Changed in [#7834](https://github.com/frapplive/Frapp/issues/7834) by pdcarlson's pick, 2026-12-13: the phone's composer box is glass too, as R6Phones' `.bar` draws it, keeping a field's edge; a conversation's header is one glass capsule the messages scroll under; what is read over the composer stays on a solid card. Changed 2026-12-14 by Paul's device test and pick: the header is a round glass back, a centred glass pill (mark or face and name) and a round glass More that leads with Search, over a blur under the clock and the header ([`frapp-ui.md` § Header](../design-system/frapp-ui.md#header)).*
- A page's views are a rounded switch in the header, as the boards draw it (R2Schedule, R2Month, R15Required, R15Profile until Paul's 2026-12-14 pick took Profile's switch away); a switcher sitting over a list stays banned (Paul, 2026-12-01, on a decision card, #6445; this changes his 11-24 ruling for the new app).
- The chapter's colour marks only what is selected, on, or a link, plus the chapter's mark. The main button is white. Frapp's gold only where Frapp speaks as itself (Paul, 2026-11-27 and 11-28).
- Status is a symbol, with the word on tap or hover: a green check circle, a yellow waiting clock (Paul, 2026-11-30). *Added 2026-12-01 (audit of Stage 0, #6440), from the boards and the notes under Round 9, second pass: the full set is four symbols. A green check circle (here, approved), a yellow clock (waiting, and late), a grey dash circle (excused) and a red x circle (absent, not approved). Late and waiting are one glyph: R7Phones draws Late on a meeting's People tab exactly as R9bHours draws Waiting for approval, and the word tells them apart.*
- A hover word (the boards' `.tipb`) is a small ink label, inverted with a 4 corner, small type and an arrow at what it names, with no edge or shadow, and it names the thing in two to four words, never the rule behind it ("Required event", not "Required: missing it counts as absent"). The boards draw it as a bordered box with bold words, which read as a button (Paul, 2026-12-14; `spec/ui/design-system/frapp-ui.md` § HoverWord).
- A main action is greyed until its requirement is met, for example Mark done until the proof link is added (Paul, 2026-11-28).
- Unsaved changes: leaving keeps the draft and marks it; Cancel or the X asks first, only when work would be lost (Paul, 2026-11-30, 11:01 AM).
- A rare action never gets a loud button: Edit profile lives in the "..." menu (Paul, 2026-11-30).
- A thing has one page, and every action on it lives there (Paul, 2026-11-28).
- Buttons, pickers, segmented controls and search fields take the control corner (12), not round ends, in every set: the boards draw them as pills, and next to Settings' squared fields a pill read as the old UI (Paul, 2026-12-10, his yes to plan 274 in the console, [#7573](https://github.com/frapplive/Frapp/issues/7573)). What is always round (a face, a count, a dot, a switch, a removable chip) stays round.
  - Changed 2026-12-14 by Paul ([#7947](https://github.com/frapplive/Frapp/issues/7947)): "If you're gonna do a glass surface, all the buttons need to be rounded like the glass." Buttons, the back button, pickers and one-line fields are fully round again, on the phone and the web (his pick of both, 2026-12-14).
- Corners and spacing have no app-wide pick: each member chooses their own set, and the boards' look (panes 20, controls 12, round buttons) is the default, named Soft (Paul, 2026-12-04, 12:03 PM, [#6720](https://github.com/frapplive/Frapp/issues/6720#issuecomment-7418374163): "can we close #6762 and let users just change their own settings as they choose", "maybe we make it a more official setup for toggling around"). The sets: [`tokens.md`](../design-system/tokens.md). *Changed 2026-12-10 by Paul ([#7573](https://github.com/frapplive/Frapp/issues/7573)): Soft squares its buttons too, as the line above says.*
  - Changed 2026-12-14 by Paul ([#7947](https://github.com/frapplive/Frapp/issues/7947)): "really what I wanted out of that was people to be able to customize the density, not the shape of things." The pick is density only (Comfortable, Standard, Compact, carried over from Soft, Balanced and Crisp by position); corners are everyone's.
  - 2026-12-06 ([#6720](https://github.com/frapplive/Frapp/issues/6720), Paul's yes to plan 66 in the console): the pick has its own page, Appearance, on web, the desktop app and the phone, with each set drawn as a small pane, button and field. No board draws it: it follows the 2026-12-04 concept (Telegram, Discord, Claude and Slack on Mobbin) and is built from the new components. It opens from your menu (web) and Profile's "..." (phone, its gear since 2026-12-14) until Settings holds it ([#6456](https://github.com/frapplive/Frapp/issues/6456)).

**The shell**

- Web sidebar: Messages, Calendar, Resources, More. More holds Directory and Recruitment (Paul, 2026-11-30, 1:54 PM: "I think directory should also move into more on web"). Some web boards drawn before then show Directory in the sidebar; the ruling wins.
- Web: Chapter settings and Switch chapter open from the chapter's name atop the sidebar; your own menu at the foot keeps Status, Profile, Settings, What's new, Sign out (Paul, 2026-11-30, 11:36 AM).
  - Changed in #7695 by Shawn's session, 2026-12-11: the chapter's name also ends in Start a council for everyone (today's account menu has it beside Join another chapter), and names Chapter settings Council settings in a council's space; with Start a council always there, the name is always a menu, never a plain label.
- Phone: Directory, Resources and Recruitment live on the chapter's page, opened from the chapter's name; the fourth tab is named Profile (Paul, 2026-11-30, 11:50 AM).

**Calendar, events and tasks**

- One Calendar with tasks inside it; views Schedule, Month and Tasks; an event's colour comes from its type; one page per event or task; one "Edit attendance" button (in the page's ⋯ menu once the event is over, #7976, 2026-12-14); no RSVP; no study approval (Paul, 2026-11-28).
- The organizer takes attendance. No member check-in and no code (Paul, 2026-11-30).
- Required events are a Calendar filter (Paul, 2026-11-30, 2:39 PM), with no count on Profile.

**Resources**

- Keep pins only; stars and descriptions are cut (Paul, 2026-11-28).
- Step into a folder; access per folder is View, Edit and Manage (Paul, 2026-11-28, 2:39 PM).

**Directory, Profile, Settings, Recruitment**

- The Invited list lives in Directory (Paul, 2026-11-30, 2:38 PM).
- Profile has the tabs About, Points and Hours (Paul, 2026-11-30). *Changed 2026-12-14 by Paul (his picks on the phone profile redesign; concept drawn from Telegram, Luma, Discord, BeReal and Reddit on Mobbin): no tabs. Your photo fills the top as a poster, a large circle when you have none, and a press on it opens Change photo. Status is one quiet line with its dot under your name. Points and Service hours are two numbers, each opening its own page with a back arrow. Then one card: Bio, Roles (three, then "and N more", opening the whole list with Add role for an officer), only the facts you have (no pencils, no lock), and the chapter's own fields, where one not yet filled still reads Add because the card is its only editor. "..." becomes a gear holding Edit profile, Set a status and Pick your roles, and on the phone the shell's Settings, Appearance, What's new and Sign out. The same on web and phone.*
- Settings is one list with groups named User and Chapter, no switch; the chapter's thirteen module pages become seven pages with tabs (Paul, 2026-11-30, 1:02 PM). Settings epic #5964 is folded into the cutover. *Changed 2026-12-10 by Paul ([#7573](https://github.com/frapplive/Frapp/issues/7573), his yes to plan 274): the groups read "Your settings" and "Chapter settings", each a real heading with whose it is beside it; the Chapter group's clusters are named General, People, Features and Records instead of split by bare rules; and the chapter's own Chat and Frapp Intelligence pages read "Chapter chat" and "Chapter Intelligence", so no two rows share a name.*
- Only the chair sees a closed bid vote's count (Paul, 2026-11-30, 2:56 PM); the room sees only how many have voted.
- Channels are open to everyone unless protected; alumni are not made read-only by default (Paul, 2026-11-30, 6:53 PM).

**Frapp Intelligence**

- Its working steps collapse to one line, "Thought for 12 seconds" with a caret, above the answer (Paul, 2026-11-29).
- History is a small round button beside the compose icon, no switch; on the phone the page opens with a back arrow (Paul, 2026-11-30, 11:54 AM).
- Ask history is kept 90 days (Paul, 2026-11-30, 8:26 AM).
- An answer is laid out in blocks: paragraphs and lists spaced apart, each list item its own row with its bullet or number in a gutter. A paragraph, line or item carries its source numbers at its end, one per source; the sources fold into a count ("4 sources", led by the first three numbers) at the end of the row under the answer and open in place, as ChatGPT and Perplexity do (Paul, 2026-12-15, two decision cards after "this is really dense and not well spaced"; concept https://claude.ai/artifact/4Qv7deYaNT5tGBoT9nYU8d). R11Answer's chips under the words and a marker after each sentence are replaced.

**Onboarding**

- Direction "A seat saved for you" (4:09 PM), drawn as "The house of rooms" from Frapp's own pieces on every screen (5:12 and 5:25 PM), all on 2026-11-30.
- Each member shares their own copy of the chapter link, so an invite names who sent it (4:18 PM).
- The desktop app's first launch leads with the phone code, sign-in beside it (4:27 PM).
- A yes to a bid goes straight to the seat, with no second invite email (4:48 PM).
- On a new phone, sign-in comes first and the old phone's code sits below it (4:55 PM).
- The first screen is redrawn (Paul, 2026-12-18, on the shipped sign-in: "This is NOT what the first impression of Frapp should be"): Frapp's crest over the words, a gold house lighting up, Apple's and Google's own marks on their buttons, no paste row, no Hide My Email note, and it never scrolls. Welcome back says what came with the member in one line, not chips, under the chapter's mark. Picked as drawn on the concept https://claude.ai/artifact/YHEL9S4sufJuKksgZGkjFE; `M-Phone` 1 and `N-PhoneStates` 1 are superseded where they differ.
- Screens are drawn in full detail, both sides of every code; bare screens are "past that degree" of simplicity (4:28 PM).
- The house of rooms carries across every onboarding screen and the officer checklist (5:25 PM). Each flow was called good on the canvas: joining 6:54 PM, founding 6:58 PM, a bid 7:06 PM, a new phone 7:08 PM, the officer checklist 7:15 PM and the invite cases 7:22 PM, all on 2026-11-30. The new phone, bid, web and desktop cases and the walkthrough were accepted with the rest when the concept was called done (below).
- The house itself is redrawn (Paul, 2026-12-22, on the house of rooms: "so cheap looking and stuff overlaps in the wrong ways all the time"): one house front at dusk that never changes shape, more windows lit as more people are home, no faces ([`frapp-ui.md` § House](../design-system/frapp-ui.md#house)). It stands wherever these boards draw the house of rooms.
- Alumni move out of the house; graduates stay in Directory (7:06 PM, 2026-11-30).
- The front door opens by itself after a short beat, Go inside skips the wait, and it shows once per member, never on a new phone or in a second chapter (2026-12-01, 7:41 PM). On the canvas M-Join and M-Bid play it that way; their first screens here are unchanged by it.
- Counts and dates tell one story: Jordan joins in November as 31 of 47; Leo's bid is in February (open until February 15), so Leo makes 37 of 47; the invite case for someone joining months later shows 3 of 5 in Leo's class (2026-12-01, 7:41 PM). Built, every count comes from the chapter.
- The desktop app's first launch puts the phone code inside the gold outline of the house, with the countdown running round the outline (2026-12-01, 7:41 PM).
- Your room (`M-Join` 2, `N-WebDesktop`'s Web first run) shows your photo at portrait size, filling the room, with a camera badge, and your name as typed and your class written on the room under it; until an officer sets your class the room says so. It carries no line narrating where the room is ("ground floor, beside the door") and no Class box (Paul, 2026-12-18: "why is my profile so small and how do I know this is my room?", "get rid of the narration", then his pick on a decision card; concept https://claude.ai/artifact/8jFsyDgPBbsBcfFYT7uDxC). The boards' place line and Class field are replaced.
- The onboarding concept is done (2026-12-01, 8:21 PM). It is built as Stage 4 of the cutover, which starts once Stage 3 (the web and phone app) is done (2026-12-01, 8:28 PM).

## The app canvas

Paul's "Frapp app concepts" canvas (https://claude.ai/artifact/1QcnDXRrD5VMq4zub1Ss1r, private), rounds 2 to 15, November 28 to 30, 2026. Rows appear in the canvas's own order; the notes under each row sat beside its boards.

### Today, on staging

_Every board in this row is not exported; see [Not exported](#not-exported-not-picked)._

**What is real, and what is assumed** (canvas note `s-data`)

> What the chapter's own data says (staging, read only, November 28)
>
> 16 members. 1 to 3 events a week, nearly all in the evening, so a month grid is mostly empty squares.
>
> 33 open tasks, and 22 of them are overdue. Nearly all came from meeting minutes, 13 of them from one meeting. 8 of 16 members hold none.
>
> A task given to several people is stored once per person: 9 tasks are stored as 28 rows, so the app counts 52 and shows the same sentence up to four times. 4 people hold 43 of those 52 rows.
>
> The average task title is 90 characters. No event has a description.

**How other apps do it (Mobbin)** (canvas note `s-mobbin`)

> What comparable apps do (Mobbin)
>
> Luma and Circle list events down a dated rail with your answer on the row. Neither opens on a month grid.
>
> Todoist, Saturn Calendar, Runna and the Apple Store app put a week strip over a short list of days.
>
> Todoist folds late work into one Overdue group with a single Reschedule. Attio groups tasks by when they are due and shows who holds each.
>
> Meetup, Strava and adidas Running state your attendance on the event itself.

### Round 2: one Calendar, with tasks inside it

| Board | Screen family | Status | Platform | What it shows |
| --- | --- | --- | --- | --- |
| [R2Schedule](app/R2Schedule.html) · [PNG](app/R2Schedule.png) | Calendar, events and tasks | **picked** | Web | Calendar, Schedule, a member |
| [R2Month](app/R2Month.html) · [PNG](app/R2Month.png) | Calendar, events and tasks | **picked** | Web | Calendar, Month, an exec |
| [R2Tasks](app/R2Tasks.html) · [PNG](app/R2Tasks.png) | Calendar, events and tasks | **picked** | Web | Calendar, Tasks, an exec |
| [R2Given](app/R2Given.html) · [PNG](app/R2Given.png) | Calendar, events and tasks | **picked** | Web | Calendar, Tasks, what an exec gave out |

**Paul's words and picks** (canvas note `s-r2-map`)

> One home for each thing
>
> Events: Calendar, on their day.
>
> Tasks: Calendar, on the day they are due. The Tasks view lists the same tasks, as Google Calendar does.
>
> Overdue tasks: one row under Today.
>
> Attendance: the organizer takes it on the event's page (Paul, November 30). Members have nothing to press.
>
> Waiting on an officer: on the thing itself. See round 3 below.
>
> Semester standing: You.
>
> The Activity page and the Tasks page: gone.
>
> Phone tabs: Chat, Calendar, Messages, You.

**How other apps do it (Mobbin)** (canvas note `s-r2-ref`)

> What it borrows (Mobbin)
>
> Google Calendar: Schedule as the first view, a short list of views, and tasks on the calendar with a circle to tick.
>
> Partiful: a month of dots with the chosen day listed below. Apple Calendar does the same; Mobbin did not return it, so that part is from knowing the app.
>
> Todoist and Attio: overdue comes first, as one group.
>
> Asana and Todoist on the web: tasks sit on the calendar by due date.
>
> Left out: Day and Week hour grids. In Mobbin's capture of Google's phone week, the one event reads 'Appoin'.

**What is real, and what is assumed** (canvas note `s-r2-scale`)

> Sized for a chapter of 50
>
> About 12 events in a busy week, 61 open tasks and 27 members holding one are assumed, not measured.
>
> Paul's chapter on staging has 16 members and is the small case.
>
> Taken from real data: task titles average 90 characters, tasks arrive from meetings in batches on one due date, and a task shared by several people should be one row.

**Where it is weak** (canvas note `s-r2-unsure`)

> Where this is weak
>
> A long event name still cuts off in a month cell.
>
> A task shows in Schedule and in the Tasks view. It is one item, but two views to look in.
>
> Excuses no longer wait in Tasks. They sit on their event (round 3 below).
>
> There is no Week view. An officer placing an event may want one.
>
> Under Mine, an event you are not invited to is hidden. Someone may miss an open event.
>
> Nothing here is built or tried on a device.

**How other apps do it (Mobbin)** (canvas note `s-r2-colour`)

> Colour by committee (Paul, November 28)
>
> Each event type carries one colour, picked from eight that hold up on the dark surface. A chapter that wants colour by committee names its types after its committees.
>
> It shows as a thin bar on the event's row, an edge on a month chip, and the dots under a date on the phone. The chapter's own colour still marks only what is selected, on, or a link.
>
> The list of types is both the legend and the filter.
>
> On staging today: roles can already hold a colour, 4 of 40 have one, and two of those are the same pink. Event types hold no colour yet.
>
> Weak point: in a list the type is told by colour alone. The name shows in the filter and on the event's own page.

**Paul's words and picks** (canvas note `s-r2-room`)

> The chapter, November 29, shown these boards after the meeting
>
> "Looks pretty clean." "The UI looks so much better. I like the rounded corners."
>
> The name Calendar. Two members said nobody looking for their tasks would click Calendar. One asked for Activity with the calendar inside it. One asked for two tabs, then said "when people start using it, they'll learn." Paul kept Calendar (Google Calendar holds tasks and events together, and this syncs with it) and said "we can workshop it." Unchanged here. What answers the worry on these boards: the Calendar row carries your count of open tasks, and Schedule opens with your tasks above the day's events.
>
> "I would really like the idea of a dashboard. Everything that has been assigned to you." Schedule and Tasks set to Mine are that page.
>
> "You should be able to look at everything that they've delegated." Added November 30: "Given by you" beside Mine, on the web and the phone. It lists what waits on you, what is still open, what nobody has claimed, and what was done this week.
>
> Tasks anyone can claim. Paul was not sure where they live. They are the last section of Tasks, "Up for grabs": with a Claim button for a member (phone board), and under Given by you for whoever posted them.
>
> Heard from the recording. Speakers are numbered, not named.

### Round 2 on the phone: Calendar takes the place of Activity in the tab bar

| Board | Screen family | Status | Platform | What it shows |
| --- | --- | --- | --- | --- |
| [R2Phones](app/R2Phones.html) · [PNG](app/R2Phones.png) | Calendar, events and tasks | **picked** | Phone | Calendar on the phone |

### Round 3: one page for an event and one for a task, with every action on it

| Board | Screen family | Status | Platform | What it shows |
| --- | --- | --- | --- | --- |
| [R3Event](app/R3Event.html) · [PNG](app/R3Event.png) | Calendar, events and tasks | **picked** | Web | An event while it is on, the organizer |
| [R3EventPast](app/R3EventPast.html) · [PNG](app/R3EventPast.png) | Calendar, events and tasks | **picked** | Web | A committee meeting afterwards, its chair (redrawn November 30 with the minutes tabs) |
| [R3Task](app/R3Task.html) · [PNG](app/R3Task.png) | Calendar, events and tasks | **picked** | Web | A task, an exec |
| [R3Attend](app/R3Attend.html) · [PNG](app/R3Attend.png) | Calendar, events and tasks | **picked** | Web | Taking attendance, the organizer |

**Paul's words and picks** (canvas note `s-r3-rule`)

> The rule (Paul, November 28)
>
> An event has one page and a task has one page. Every action for it is on that page, for whoever is allowed to take it.
>
> Schedule, Month, Tasks, a chat card and a notification all open that same page. None of them holds an action the page lacks.
>
> A row may keep the one thing you do most: tick a task, claim. A choice with two answers (approve or decline, confirm or send back) is made on the page, where both answers sit together.
>
> The page follows the clock. Before an event it shows who is expected and the excuses. While it is on it leads with who is here and who is missing. For the organizer the one white button is Take attendance (Paul, November 30). Afterwards it opens on who came, the minutes and the tasks that came out of it.
>
> The event's type and colour are named at the top, so colour is never the only signal.
>
> Attendance is changed through one Edit attendance button on the roster, not a button on every row (Paul, November 28).
>
> A main action is greyed out until what it needs is there: Mark done waits for the link or the photo (Paul, November 28). The same goes for every form and sheet.
>
> November 30: "A committee meeting afterwards" is redrawn. Its minutes, tasks and people are now tabs on the same page. See round 7.

**What is real, and what is assumed** (canvas note `s-r3-audit`)

> What is split today (read from the code, not yet clicked through)
>
> The Activity page can confirm a task but cannot send it back. Sending back is on the Tasks board, the task panel and the chat card.
>
> The check-in code can only be shown from the phone. The web has no screen for it.
>
> Marking someone present by hand sits with the minutes. The rest of the roster sits with the event.
>
> An event is edited from two different forms, one under Events and one under Minutes.
>
> One event is drawn on about six different surfaces on each app, and one task on six to eight.

**What is real, and what is assumed** (canvas note `s-r3-data`)

> What real use says (staging, November 28, a small sample)
>
> 62 tasks. 55 came from a meeting. 55 need no proof, 5 need a link and 2 a photo. 6 have a description, 1 has points, none repeat. So a task page is a title, a date and people, and a field nobody filled is not drawn.
>
> 36 events. 2 have an agenda, 19 a place, 34 carry points, 12 are required. 12 check-ins in total, 4 of them marked by hand.
>
> No excuse and no request for more time has ever been sent. The data cannot say whether nobody needed them or nobody found them.
>
> The 50 person roster, the counts and the people on these boards are assumed.

**How other apps do it (Mobbin)** (canvas note `s-r3-ref`)

> What it borrows
>
> Luma (Mobbin): the host's check-in screen and the guest list hang off the event, with the count on the same screen.
>
> Asana (Mobbin): a task opens in place beside its list and holds its fields, its people and its history together.
>
> Google Calendar (Mobbin): one sheet for an event, the same from every view.
>
> Slack and Teams approvals: both answers sit side by side on the request. This one is from knowing the apps. Mobbin did not return it.

**Where it is weak** (canvas note `s-r3-unsure`)

> Where this is weak
>
> Two corrections to round 2. I had drawn a Going button and counts of who is going. The app has no such answer today; it is a tracked idea, not built. I had also drawn study hours waiting for approval. Study time is credited automatically and nobody approves it. Both are removed from the round 2 boards.
>
> An officer no longer has one queue for everything. Tasks to answer sit atop Tasks and under Today. An excuse shows on its event. The count on Calendar is the only total.
>
> On the phone the page hides the tab bar, so getting back takes a press.
>
> Early in a meeting, Not here can be 50 rows, so Mark all here is offered and the search sits on top. It needs search, which is not drawn.
>
> Not drawn: the edit forms, a repeating task, removing someone from a shared task, the excuse a member writes.
>
> Service hours that a member logs still wait for an officer's approval. They are not an event or a task, so this model has no home for them yet.

**Paul's words and picks** (canvas note `s-r3-room`)

> The chapter, November 29, on check-in
>
> "Because we're doing check-in this way, we need the projector back."
>
> "I would much rather not have to walk around with the phone and have everyone scan it."
>
> Paul: "That's what I did for Chapter today. I went in and I just clicked through the list. That's so much faster." And: whoever created the event, or has the permission, sees "Take attendance" where Check in is, as big as Check in, and goes down the list of everyone invited.
>
> Checking in by location was raised, the way study hours work. One member asked whether it can tell the room from the building.
>
> Paul picked, November 30 at 8:35 AM: "Organizer only". Members' own Check in and the code are gone from every board. Attendance is only what the organizer ticks.
>
> Drawn November 30: Take attendance is the organizer's one white button, on the web and the phone, and opens everyone invited with those not marked first.
>
> Paul, 8:40 AM, on the first drawing's bare circle: "what does clicking the circle do? how do I mark people excused or late instead of absent or here? looks nice, is not functional." Redrawn: each person has three named choices, Here, Late and Excused. One tap sets it and a tap on the chosen one clears it. Anyone left unmarked counts as absent once the event ends, which is how the app works today. Excused on someone who asked approves their excuse. After the event the same screen opens from Edit attendance.
>
> Borrowed: Partiful's host list (Mobbin) names the action on each row instead of showing an empty box.
>
> Real use agrees: of 12 check-ins on staging by November 28, 4 were already marked by hand.
>
> Where it is weak: an organizer who is not in the room cannot take it, so more than one person needs the permission. An open event with guests who are not members has no list to tick. Location check-in is not drawn. Excused by hand asks for no reason. Late is the organizer's call, not worked out from the clock.

### Round 3 on the phone: the same two pages

| Board | Screen family | Status | Platform | What it shows |
| --- | --- | --- | --- | --- |
| [R3Phones](app/R3Phones.html) · [PNG](app/R3Phones.png) | Calendar, events and tasks | **picked** | Phone | The event page and the task page on the phone |

### Round 4: Documents, sized by the chapter's real Google Drive

_Every board in this row is not exported; see [Not exported](#not-exported-not-picked)._

**What is real, and what is assumed** (canvas note `s-r4-data`)

> The chapter's real Drive (staging, November 28). This one is not a small sample.
>
> 4,172 documents. 4,165 come from one Google Drive, 7 are minutes written in Frapp, none were uploaded.
>
> 642 folders hold files, up to 7 levels down. A folder holds 4 files at the median and 71 at most. Titles average 19 characters.
>
> The oldest file is from 2010. 218 changed in the last year and 20 in the last 30 days, 13 of them receipt photos in one folder.
>
> Every Drive folder is shared with officers only, so a member sees 7 documents.
>
> No document has a type, a description, a pin or a star.
>
> The sync left out 1,348 files and 606 folders.
>
> Folder names, counts, dates and file titles on these boards are the real ones. The chapter's name is replaced.

**How other apps do it (Mobbin)** (canvas note `s-r4-ref`)

> What it borrows (Mobbin)
>
> Google Drive: a home of recent files above the folders, and a folder page with the path across the top.
>
> Proton Drive and Zoho: plain rows with the kind, the place and the date, no cards.
>
> Slack Files: results that say where a file lives.
>
> Apple Files: Recents and Browse as the two ways in on the phone.

### Documents, from a clean slate

| Board | Screen family | Status | Platform | What it shows |
| --- | --- | --- | --- | --- |
| [R4Docs](app/R4Docs.html) · [PNG](app/R4Docs.png) | Resources | **picked** | Web | Documents, an exec |
| [R4Folder](app/R4Folder.html) · [PNG](app/R4Folder.png) | Resources | **picked** | Web | Inside a folder, an exec |
| [R4Search](app/R4Search.html) · [PNG](app/R4Search.png) | Resources | **picked** | Web | A search, an exec |

**Paul's words and picks** (canvas note `s-r4-change`)

> What changes
>
> One name. Resources is the page, and Documents and Backwork are its two views.
>
> It opens on what changed lately, because 20 of 4,172 files moved this month. A burst of uploads to one folder is one row.
>
> The Drive's own top folders are the first level. The wrapper folder that only holds the Drive's name is skipped.
>
> You browse in place: folders, then files, with the path as links.
>
> Search covers everything, and each result says where it lives and when it last changed, because titles like BUDGET and Rush Budget repeat.
>
> Who can see and edit is set on the folder, for everything inside it, at three levels: view, edit, manage (Paul, November 28).
>
> The Drive's state is one row: when it synced, how much is here, what was left out.
>
> Pinned files lead the page for everyone who may see them (Paul, November 28: keep pins only).
>
> Cut: the rail, No folder, the Filters button, document types, stars and descriptions.

**Where it is weak** (canvas note `s-r4-unsure`)

> Where this is weak
>
> I have not seen the officer's Documents page as it is today. The capture is a member's, so the before board undersells what exists.
>
> Folding a burst of uploads into one row needs a rule: same folder, same kind, how many days. Not worked out.
>
> Search today reads titles, plus the uploader and folder names on the web. It does not read inside a file (checked in the code, November 28). With 2,013 PDFs and titles like BUDGET, that limits it, and the concept does not fix that.
>
> A chapter that connects a second Drive would get two sets of top folders mixed together.
>
> The folder named … holds 1,893 files of old class material, 768 of them backwork. The Backwork view has 1 item and cannot see them. Whether Backwork should read that folder is open.
>
> The two pinned files are assumed. Nothing is pinned on staging, and I did not find the bylaws in the Drive by name.

### Documents on the phone

| Board | Screen family | Status | Platform | What it shows |
| --- | --- | --- | --- | --- |
| [R4Phones](app/R4Phones.html) · [PNG](app/R4Phones.png) | Resources | **picked** | Phone | Documents on the phone |

### Documents, continued: folders, menus, opening a file, and who can see and edit

| Board | Screen family | Status | Platform | What it shows |
| --- | --- | --- | --- | --- |
| [R4Inside](app/R4Inside.html) · [PNG](app/R4Inside.png) | Resources | **picked** | Web | Picked: step into a folder. The menu is open on a file |
| [R4File](app/R4File.html) · [PNG](app/R4File.png) | Resources | **picked** | Web | A file opened, second pass: the file takes the pane |
| [R4FileWide](app/R4FileWide.html) · [PNG](app/R4FileWide.png) | Resources | **picked** | Web | The same file at full width, with the chat tucked away |
| [R4Access](app/R4Access.html) · [PNG](app/R4Access.png) | Resources | **picked** | Web | Picked: view, edit and manage on a folder |

**Paul's words and picks** (canvas note `s-r4c-answers`)

> Paul's questions, November 28, answered in order
>
> Folders. You step into a folder and the path across the top takes you back (Paul's pick). The lane not picked, folders opening in place under their parent, stays on the canvas for comparison. A folder tree in a rail beside the list is what the app has today.
>
> Right click. It opens the same menu as the More button on the row. The menu lists only what you may do to that item.
>
> Do we need the More button too. On the web, yes: nothing on screen tells you right click is there, and a keyboard cannot reach it. Drive, Dropbox, Notion and Linear all carry both, with one menu behind them. On the phone the same menu opens with a long press (haptic touch), so phone rows carry no More button.
>
> _Changed in #7900 by pdcarlson, 2026-12-14: phone rows with a menu now show its "..." too (Resources, Ask's History, Recruitment's prospects), opening the same menu as the long press. Paul, 2026-12-14: "Menus are unclear, especially the triple dot menus… stuff should sometimes live there."_
>
> Opening a Drive file. It opens in Frapp, from the copy Frapp keeps, and the file takes the whole pane (second pass, after Paul said the first one wasted its space and had no zoom or scroll). One row holds the name, Open in Google Drive, Download and More. A floating control holds the page, zoom, fit to width and full width. Details sit behind More. Frapp keeps a copy because most members are not on the Drive's own sharing, so a bare link would stop them at Google's request access page. A file that cannot be previewed (a Sheet, a Word file) shows Open in Google Drive as its main button.
>
> Permissions. A folder gets one list of tiers, roles and groups, each at Can view, Can edit or Can manage. Everything inside follows it.
>
> Who edits what. The table on the second row says it line by line.

**What is real, and what is assumed** (canvas note `s-r4c-today`)

> What the app does today (read in the spec and the code, November 28)
>
> A row already has a More menu and the same menu on right click: Star, Pin for the chapter, Who can see, Open in Google Drive, Download, Upload a new version, Delete. Rename and Move exist in the API but have no screen yet.
>
> A Drive file opens in Frapp's own viewer. PDFs and images draw in place. Google Docs and Slides are kept as PDF, Sheets as Excel, and Excel cannot be previewed.
>
> A file or folder that came from Drive cannot be renamed, moved or deleted in Frapp. The next sync would undo it.
>
> Seeing is set per folder: everyone, or a list of tiers, roles and groups. A file follows its folder and can be narrower.
>
> Editing is not per folder. Two chapter-wide permissions cover it: one to upload, one to manage (delete, rename, move, folders, pins, Drive).
>
> Managing documents does not let you see a folder you are not on the list for. The President passes every list. A list always keeps your own tier and the tiers above it.
>
> The phone has no viewer. A tap hands the file to the system share sheet.
>
> On staging 4,165 of 4,172 files come from Drive, so for this chapter nearly all renaming and moving happens in Drive whatever Frapp allows.

**How other apps do it (Mobbin)** (canvas note `s-r4c-ref`)

> How other apps do it
>
> From Mobbin:
> Dropbox Dash, share: one list of who has access, each line with Can view or Can edit, and one line for everyone else. https://mobbin.com/screens/8a353f34-8f05-4af0-9a63-1a9070931822
> n8n and folk, share: a role picker on each line, the owner fixed. https://mobbin.com/screens/41e080c6-bc55-44f7-8111-4d47cec52fb7
> hilos: folders that open in place, in the rail and in the list. https://mobbin.com/screens/1f2a4f64-13aa-46b5-8769-53a7159c18b5
> Base44: the path across the top, plain rows, a More button on every row. https://mobbin.com/screens/e1ffa073-f28e-4f17-b51d-f6c12c18285c
> Descript: Move opens a small folder picker. https://mobbin.com/screens/6850c209-be11-44e8-894c-ac77d82666a2
>
> From my own knowledge, not checked in Mobbin today:
> Google Drive: a folder tree at the left, step into folders in the list, right click and the three dots open one menu, and shared drives have Viewer, Contributor, Content manager and Manager.
> Dropbox: Can view and Can edit.
> Notion: Can view, Can comment, Can edit, Full access.
> Slack: a Drive file shows a preview in Slack and opens in Drive.
>
> The viewer (Mobbin):
> Square: one row of chrome, then the document fills the page. https://mobbin.com/screens/ff3c2be2-17af-4d0d-981f-ba2b18731e34
> Gemini Notebook: zoom buttons float over the content, and one button takes it to full size. https://mobbin.com/screens/af9c1d3b-3ad9-4db3-934b-1eccac821991

**Where it is weak** (canvas note `s-r4c-unsure`)

> Paul picked, November 28 at 2:50 PM
>
> Folders: step into a folder, with the path across the top. The same on web and phone.
>
> Levels: Can view, Can edit and Can manage on each folder.
>
> Where this is weak
>
> Weak: on a folder that comes from Drive, Can edit only covers files added in Frapp. Renaming, moving and deleting Drive files stays in Drive, under Drive's own sharing. For this chapter that is 4,165 of 4,172 files. The level earns its place in a chapter that uploads to Frapp.
>
> Weak: three levels replace two chapter-wide permissions. That is a real change to the rules underneath, not a new screen.
>
> Weak: Frapp's list and Drive's own sharing are two separate lists. Someone can be allowed in Frapp and still be stopped by Google when they press Open in Google Drive.
>
> Not proven: a file's page with a preview on the phone. Today the phone has no viewer. Drawing a PDF there needs a part the app does not have yet.
>
> Assumed: the role, tier and group names in the list, and the group's 6 members.
>
> The viewer's zoom, fit and full width are drawn, not built. Today's web viewer draws PDF pages in a column with no zoom. The page count on the boards is a stand-in.

**Where it is weak** (canvas note `s-r4c-drive`)

> Making Google Docs, Sheets and Slides usable (Paul, November 28, 2:59 PM). Not proven yet.
>
> The idea: the list on a folder in Frapp also sets who can open and edit that folder in Google Drive, using each member's own Google account. Open in Google Drive then lands in the live file with the right access, and nobody needs anyone with the link.
>
> Read in Google's Drive documentation today, not yet run:
>
> An Editor on a My Drive folder may share it with others, unless the owner turned that off. In a shared drive only a Manager may share a folder.
>
> Access flows down from a folder. A subfolder can give someone more, never less, unless the folder is switched to limited access, which an Editor may also do in My Drive.
>
> People are added one at a time, by email address, as viewer, commenter or editor.
>
> What it needs:
>
> 1. Frapp's Drive address becomes an Editor on the chapter's folder. Today it is a Viewer.
> 2. Each member's Google account. Members who sign in with Google have one on file. The rest link one.
> 3. Frapp adds and removes only the access it gave. Sharing the chapter set up by hand in Drive is left alone and shown as a count.
>
> Not known until it is tried on a test folder: whether Google emails each member, what happens with an address that is not a Google account, how fast 50 members across many folders can be written, and whether a school's Google rules block it.
>
> Comparable, from my own knowledge: Microsoft Teams, where a team's members are the file permissions. Google Classroom, which sets Drive access for a class. Slack's Drive app, which offers to share a pasted file with the channel.
>
> Sources: https://developers.google.com/workspace/drive/api/guides/manage-sharing and https://developers.google.com/workspace/drive/api/guides/limited-expansive-access
>
> November 29: Paul gave the go to test this on staging and set the rules for it. They are in the final pass below, and the test has its own thread.

### Every menu, who can do what, and the phone

| Board | Screen family | Status | Platform | What it shows |
| --- | --- | --- | --- | --- |
| [R4Menus](app/R4Menus.html) · [PNG](app/R4Menus.png) | Resources | **picked** | Web | Every menu. Right click and the More button open the same one |
| [R4Levels](app/R4Levels.html) · [PNG](app/R4Levels.png) | Resources | **picked** | Web | Who can do what |
| [R4Phones2](app/R4Phones2.html) · [PNG](app/R4Phones2.png) | Resources | **picked** | Phone | Files and folders on the phone |

### Documents, final pass (November 29): the Drive status symbol, linking Google, and day one

| Board | Screen family | Status | Platform | What it shows |
| --- | --- | --- | --- | --- |
| [R4Sync](app/R4Sync.html) · [PNG](app/R4Sync.png) | Resources | **picked** | Web | Final pass: the Drive status symbol, open on three things that need a look |
| [R4SyncStates](app/R4SyncStates.html) · [PNG](app/R4SyncStates.png) | Resources | **picked** | Web | The symbol's three states, and when a row is marked |
| [R4AccessDrive](app/R4AccessDrive.html) · [PNG](app/R4AccessDrive.png) | Resources | **picked** | Web | The folder's list with Drive sync on |
| [R4Link](app/R4Link.html) · [PNG](app/R4Link.png) | Resources | **picked** | Web | Linking a Google account, asked when Drive is first needed |
| [R4Empty](app/R4Empty.html) · [PNG](app/R4Empty.png) | Resources | **picked** | Web | Resources on day one, for an officer |
| [R4Phones3](app/R4Phones3.html) · [PNG](app/R4Phones3.png) | Resources | **picked** | Phone | The same on the phone |

**Paul's words and picks** (canvas note `s-r4e-paul`)

> Paul, November 29, 1:25 PM, and where each point is drawn
>
> "There could be a status symbol, like a green circle check, like kind of how Drive does it." It sits in the Resources header, beside Upload. It replaces the Google Drive row that sat at the bottom of the Resources page.
>
> "It'll show whether it's syncing, it'll show progress." A ring that fills. It opens on how many changes are done and which folder is being written now.
>
> "A yellow little icon with an exclamation point, if there's an error, and you could dismiss the errors." A yellow mark with a count. Each line has Try again and Dismiss. Three kinds are drawn, the three you named: a file that could not be copied, a folder whose access was not updated in Drive, and members with no Google account linked.
>
> "Prompting users to link their account with Google at the right time." Asked the first time someone presses Open in Google Drive without one, on the web and on the phone. Not at sign-up. Not now goes back to the copy in Frapp.
>
> "Sync from Frapp to Google", "assuming they have it set". One switch, Access in Drive follows Frapp, shown in the panel and living in Drive settings.
>
> "A warning you could dismiss if somebody's address is not linked." The third line in the panel, and a note beside the group on the folder's own list.
>
> "The file view. Perfect, it takes the whole pane." Left as it was.
>
> Added without being asked: Resources on day one, for an officer and for a member.

**What is real, and what is assumed** (canvas note `s-r4e-rules`)

> How the sync works, by Paul's rules of November 29. Not built and not proven yet.
>
> 1. One direction. Frapp writes to Google Drive. Sharing done by hand in Drive is never read back into Frapp's lists.
>
> 2. The chapter turns it on. Off, Frapp only copies files, as it does today.
>
> 3. Changes are queued. A change to a folder's list in Frapp, or the first sync of a Drive folder, queues the writes to Drive. The symbol shows the queue moving.
>
> 4. A narrower folder inside a broader one uses Drive's limited access.
>
> 5. Then a check. Frapp compares Drive with what the lists say it should be. A difference is queued again or becomes a line under the yellow mark.
>
> 6. A member needs a linked Google account. Schools are assumed to be on Outlook, so a school address does not count.
>
> My assumptions inside this, to confirm during the build:
>
> Can view becomes Viewer in Drive. Can edit and Can manage both become Editor, because managing the list is a Frapp matter.
>
> Dismiss hides a line for every officer who sees the symbol. The line returns if the same thing fails again.
>
> Only people who can manage the Drive connection see the symbol.
>
> The test on staging now has its own thread, Prove Drive access sync works, starting on a throwaway folder. Still unknown until it runs: whether Google emails each member, addresses that are not Google accounts, how fast the writes go, and school Google rules.

**How other apps do it (Mobbin)** (canvas note `s-r4e-ref`)

> How other apps show sync state and its errors
>
> Google Drive for desktop. A green check when a file is synced, turning arrows while it syncs, and a warning that opens a list of what failed. From my own knowledge, not a capture.
>
> Monarch. Each syncing step shows a spinner that turns into a green check.
> https://mobbin.com/screens/6ed10632-59b2-4ed0-b745-e71364d6e253
>
> Base44. A results dialog lists each issue as its own row with a label.
> https://mobbin.com/screens/89946769-4d5e-4396-8667-e4523690e0ce
>
> Intercom. Content sources carry a status column.
> https://mobbin.com/screens/c89d7221-ad0b-41e6-9abf-fbc7c9055d9f
>
> Productboard. Three health states, each with its own colour and word.
> https://mobbin.com/screens/001bbc8a-c97e-490b-8ba3-ce7a25d27394
>
> Taken: one symbol with three states and a list behind it, and issues as rows with their own actions.
>
> Left out: a status on every row. With 4,172 files, a green check on each would be noise, so a row is marked only while it is updating or has a problem.

**Where it is weak** (canvas note `s-r4e-unsure`)

> Where the final pass is weak, and what is left for the build
>
> Weak points
>
> The issue lines and their numbers are examples: 3 issues, 4 members, 37 of 54 changes. The folder and file names are real.
>
> "Too large to copy" and "Google Drive turned the change down" are likely reasons, not failures I have seen. The real list of errors comes out of the staging test.
>
> The moment to ask for a Google account is my choice: the first time Drive is needed. The other option is earlier, when someone is first given Can edit on a Drive folder.
>
> Google's own sign-in screens are not drawn, nor what happens when someone picks a Google account already linked to another member.
>
> Day one reuses the current chapter's sidebar. A new chapter's would be emptier.
>
> Left for the build, not drawn
>
> Backwork reading the Drive's backwork folder.
>
> The rule for folding a burst of uploads into one row.
>
> Search inside the text of files. Today it matches titles only.
>
> A viewer on the phone. Today the phone hands the file to the share sheet.
>
> Rename and Move in the menu. Today they exist in the API only.
>
> Whatever the Drive test turns up.

**Where it is weak** (canvas note `s-r4e-minutes`)

> Added November 30: why the November 29 minutes were hard to find
>
> They were posted. A meeting that repeats files its minutes one folder down, in "Minutes / Chapter". Today the Minutes folder lists only the files sitting directly in it, so the newest minutes are out of sight unless you use the folder tree on the web or the Folder filter on the phone. The row is also titled just "Chapter", the same as the November 15 minutes.
>
> Already covered here: with "Step into a folder" (your pick, November 28), an opened folder shows its subfolders in the list, so "Chapter" would be right there under Minutes.
>
> Not covered yet, left for the build: a minutes row should carry its meeting's date in the title, "Chapter, November 29", so two meetings of one series never read the same.
>
> Found by another thread on staging, not re-checked by me.

### Round 6: Messages and chat, first pass (November 29): a channel, the menu on a message, a thread, cards and the composer

| Board | Screen family | Status | Platform | What it shows |
| --- | --- | --- | --- | --- |
| [R6Chat](app/R6Chat.html) · [PNG](app/R6Chat.png) | Messages and chat | **picked** | Web | Chat by itself: a channel, with members beside it |
| [R6Menu](app/R6Menu.html) · [PNG](app/R6Menu.png) | Messages and chat | **picked** | Web | One short menu on a message: five rows with symbols, and More for the rest |
| [R6Thread](app/R6Thread.html) · [PNG](app/R6Thread.png) | Messages and chat | **picked** | Web | A thread takes the right pane |
| [R6Cards](app/R6Cards.html) · [PNG](app/R6Cards.png) | Messages and chat | **picked** | Web | An event, a poll and a task in a channel |
| [R6Composer](app/R6Composer.html) · [PNG](app/R6Composer.png) | Messages and chat | **picked** | Web | The composer, state by state |

**Paul's words and picks** (canvas note `s-r6-paul`)

> Paul, November 29, 1:37 PM: picked "Messages and chat" as the next screen.
>
> Your earlier chat rulings, and where each one is kept
>
> "Sections A to Z, no recency sort" (November 6). Kept on every channel list.
>
> No previews and no times on channel rows; direct messages on their own screen, newest first, with the last line (November 7). Kept: The channel list at four sizes, and Messages.
>
> Read rows grey, unread white and bold with a white dot (November 11). Kept.
>
> A folded heading keeps its unread channels in view (your pick, November 25). Kept, and it is what makes 61 channels fit.
>
> A member list on the right, grouped by role, as Discord has it (your ask, November 5). Kept, and it can now be closed.
>
> The plus holds Photo, GIF, Poll, Event, Task and nothing else (November 20). Kept: The composer, state by state.
>
> @ is for people, then roles; + links an event, task or document (November 22). Kept.
>
> One check for sent, two for read, in direct messages only (November 18). Kept: Messages.
>
> Chat lines are short and lower case, the way people text (November 28). Kept.

**What is real, and what is assumed** (canvas note `s-r6-real`)

> What is real on these boards, and what is assumed
>
> Real, counted on staging on November 29. I read counts and shapes only, never what anyone wrote.
>
> 61 channels in 11 categories. Only 9 are open to everyone, so a new member sees 9 and an exec sees 61. The names on the boards are the real ones.
>
> 20,660 messages came over from the chapter's Discord, plus 75 written in Frapp.
>
> Half of all messages are 29 characters or shorter. Nine in ten are under 96.
>
> About 1 message in 12 is a reply that quotes another. About 1 in 12 carries a photo or file.
>
> A normal day last year: 43 messages across 4 channels. A busy day: 122 across 7. The peak: 449.
>
> A channel on an active day: 6 messages from 3 people. A busy one: 31 from 8.
>
> Nobody has used a thread, a poll, an event card or a task card in chat yet, and no reactions are stored.
>
> Three committees have two channels each, an imported one beside a new one: Recording, Treasurer and Corresponding.
>
> Assumed: the people, what they say, 47 members with 6 on Cabinet and 8 chairs, the unread counts, who is online, and "Northfield" in place of the chapter's name.

**How other apps do it (Mobbin)** (canvas note `s-r6-ref`)

> Where each idea comes from
>
> Slack on the web. A channel beside a thread in a right pane, and a reply count under the first message.
> https://mobbin.com/screens/eec357bf-bb41-4bd8-b95d-bf292b6607e9
> https://mobbin.com/screens/f3021ad4-32a2-4ade-9532-3692ac0f4fec
>
> Slack, a direct message with a side pane.
> https://mobbin.com/screens/fd0407b0-2598-4d7a-b155-616b385c2ccb
>
> Discord on the web. Categories that fold, header icons, members on the right.
> https://mobbin.com/screens/5b5e8e91-98f6-4a6a-907b-cedc8bdce250
>
> Discord on the phone. Categories and unread dots.
> https://mobbin.com/screens/aab9290e-2073-402e-b289-02d9a2f81a6e
>
> Slack on the phone. Press and hold opens a sheet with reactions across the top.
> https://mobbin.com/screens/512c983c-9998-43d2-acbe-aa852485ee79
>
> Expensify. A task and a reply count inside a conversation.
> https://mobbin.com/screens/b844de9d-8523-493e-b439-a912e7a097e8
>
> Contra. A list of conversations beside the open one.
> https://mobbin.com/screens/434df7ed-3a2e-44e5-952a-0516be6b9070
>
> Fresha. A composer in one row with its menu above it.
> https://mobbin.com/screens/1d390c94-22b5-436f-adc9-de12f688c802
>
> Left out: Slack's row of formatting buttons over the field. Half of this chapter's messages are under 30 characters, so the field stays one row.

**Where it is weak** (canvas note `s-r6-unsure`)

> Where this pass is weak
>
> The menu on a message had 11 rows. Redrawn on your note of 7:51 PM: five rows, then the rest behind More on the web and a scroll on the phone. The web opens a second menu where the phone scrolls, so the two are not quite the same gesture.
>
> "Reply" and "Reply in a thread" sit next to each other, and nobody on staging has used a thread. Two kinds of reply may be one too many.
>
> The plus button makes a new poll, event or task. Typing + links one that exists. One sign, two jobs.
>
> Members takes a quarter of the window. It is there because you asked for it, but on an ordinary night most of the list is offline.
>
> The reactions are drawn as line symbols because nothing here may show an emoji. The real picker is not drawn.
>
> Not drawn yet: search inside chat, the pinned list, a read-only channel, a channel with nothing in it, making a channel, a group conversation, a new message, GIFs, send later (the app has it today, on a split send button), a photo opened large, the density setting, light mode.
>
> Not captured: a busy channel as an officer sees it today. My staging account sees only empty channels, so the before board shows an empty one.

### The channel list from 2 channels to 61, direct messages, and the phone

| Board | Screen family | Status | Platform | What it shows |
| --- | --- | --- | --- | --- |
| [R6Side](app/R6Side.html) · [PNG](app/R6Side.png) | Messages and chat | **picked** | Web | The channel list at four sizes |
| [R6DMs](app/R6DMs.html) · [PNG](app/R6DMs.png) | Messages and chat | **picked** | Web | Messages: direct conversations |
| [R6Phones](app/R6Phones.html) · [PNG](app/R6Phones.png) | Messages and chat | **picked** | Phone | Messages and chat on the phone |

*Changed 2026-12-06 in #6993 (Paul's design review, notes 107 and 113 on the console): the phone's channel header has no Members symbol. The channel's title opens its members (#6979), and a right chevron after it says so, as Discord marks "# intros >". The header keeps search and More, and Pinned is inside More, as web's direct conversations hold it.*

*Changed 2026-12-06 in #7038 (plan 109, Paul's yes): that screen is titled with the channel and opens on its details (web's details pane, R15Messages: what it is for, Notifications, Pinned to the top of your list, then the channel's own facts), with Members as the section under them. A channel's More gets no Details row, since the title already opens them. The details are read-only, as on web; an officer's edits come with the channel's settings (#6450).*

*Changed 2026-12-13 in #7833 (Paul's ask and picks, 2026-12-13): the details are no longer read-only. On web and the phone an officer (`channels:manage`) changes the name, description, who can see and who can post (role pills in each role's colour, with a + and an X), the category, the default notifications and the channel settings in place, each change saved at once with Undo; Delete sits last. A member sees the same facts, and the roles as read-only pills. The Made row is gone.*

*Changed 2026-12-14 in #7899 (Paul's overnight go): the details are a screen of their own (`/x/channel-details`), with Members a row there, and the channel's More is the full channel menu, led by Channel details (Edit channel for `channels:manage`). Delete left the details for that menu's last row.*

*Changed 2026-12-06 in #7037 (plan 125, Paul's yes): the plus's Poll, Event and Task forms are pushed screens over the conversation, since a form with several sections to fill in is not a sheet (`frapp-ui.md` § Sheet). Each mirrors web's form, its words and rows in web's order, with its commit ("Create poll") in the floating action bar, greyed with its reason as web's header button is. The X asks before discarding; a swipe back or Android's back keeps the draft, and the plus row then reads "Draft". As on web, the plus draws no footer lines. A thread's reply has a plus that opens the GIF picker itself, as web's does. Poll is built; Event and Task follow (4g3).*

*Corrected 2026-12-06 in #7090 (plan 137, Paul's yes): Event and Task are built too. All three forms are on the phone.*

**Paul's words and picks** (canvas note `s-r6-fb`)

> Paul, November 29, 7:51 PM, on the phone's press and hold sheet
>
> "if this could be shorter, showing a scrollable menu hiding some of the less common stuff. show icons for the options. hide report further down."
>
> Shorter. The sheet was 60 percent of the screen and is now 37. The message you pressed stays lit above it.
>
> Scrollable. Reactions stay put. Under them: Reply, Reply in a thread, Forward, Copy text, Save. A scroll brings Pin to the channel, Remind me, Mark unread from here and Copy link.
>
> Symbols. Every row has one, on the phone and on the web.
>
> Report. Last, under a line, at the end of the scroll.
>
> The web menu follows: the same five rows, then More, which opens the same rest with Report last.
>
> Carried to Documents too, so no menu in the app is the odd one out: every row on "Every menu" and on the phone's file sheet now has its symbol.
>
> My guess, not data: which five come first. I took the order Slack and Discord use. Staging has 75 messages written in Frapp, too few to rank by use.
>
> "show me the plus icon menu?" (7:54 PM). Drawn on the phone board as "The plus, pressed": Photo, GIF, Poll, Event, Task in a small menu over the plus, the same five as the web. No sheet, so nothing covers the conversation.
>
> Not drawn: the menu on your own message, where Edit and Delete belong.

**What is real, and what is assumed** (canvas note `s-r6-how`)

> What changes from today
>
> Chat by itself is three panes: the list, the conversation, and one pane on the right. The right pane holds Members, and a thread takes its place. With a page open, chat sits in that right pane, as on every earlier board.
>
> The header keeps four things: Search, Pinned, Members, More. The channel's description is off the header, and where it goes is not drawn yet.
>
> The composer is one row: plus, the field, emoji, send. Send is grey until there is something to send. GIF moves into the plus, where your November 20 list already has it.
>
> The wallpaper no longer sits behind the words.
>
> *Changed 2026-12-03 by Paul's pick on #6450: backgrounds stay behind messages, as today.* (Drawn on the phone's new chat in #6851, step 4a3b.)
>
> Nothing here changes who can see or post in a channel.

**Paul's words and picks** (canvas note `s-r6-scale`)

> How the list holds at every size
>
> Day one, 2 channels: no categories at all.
>
> A new member, 9 channels: everything open, nothing to scroll.
>
> An exec, 61 channels: Pinned first, every category folded, and a folded category still shows its unread channels. That is 12 headings and 8 channels in place of 61 rows. The pill at the bottom says what is unread further down.
>
> Unread only is one press away for a heavy day.
>
> Sized for about 50 members. The 61 channels are this chapter's real count, which is more than most chapters will have.

### Round 7: Meetings and minutes, first pass (November 30): the minutes live on the meeting's own page

| Board | Screen family | Status | Platform | What it shows |
| --- | --- | --- | --- | --- |
| [R7Meeting](app/R7Meeting.html) · [PNG](app/R7Meeting.png) | Meetings and minutes | **picked** | Web | A meeting afterwards, a member: Summary |
| [R7Notes](app/R7Notes.html) · [PNG](app/R7Notes.png) | Meetings and minutes | **picked** | Web | The same page: Notes |
| [R7Draft](app/R7Draft.html) · [PNG](app/R7Draft.png) | Meetings and minutes | **picked** | Web | The draft before it is posted, the note-taker: Tasks |
| [R7Find](app/R7Find.html) · [PNG](app/R7Find.png) | Meetings and minutes | **picked** | Web | Resources: minutes as one dated list, an exec |

*Built 2026-12-10 (#7302, #7284): R7Find's All | Chapter | Cabinet | Committees sits in the header's Filter, as the 2026-12-01 ruling on switches over a list asks (above), each option with its count, and the exec type reads Frapp's own word, Exec. Its rows say "action items", the minutes' own word until they become tasks, and leave out the board's "Posted by", "Written by hand" and "Started … at", which no list read carries yet. The series folders stay as rows under the list, so their menu stays in reach.*

*Added 2026-12-16 (#5680): each posted or draft row carries the TL;DR's first line under its facts, on web and the phone, past what R7Find draws, at Paul's ask.*

**Paul's words and picks** (canvas note `s-r7-paul`)

> Paul, November 30, 8:48 AM: picked "Meetings and minutes" as the next screen.
>
> The idea in one line: the minutes live on the meeting's own page in Calendar, under four tabs. Summary, Notes, Tasks, People.
>
> Summary is for the member who wants to know what is theirs and what happened: your tasks from the meeting, the meeting in six lines, the dates coming up.
>
> Notes is the record: decisions with the vote, what was tabled, announcements, the discussion by topic, the transcript.
>
> Tasks is every task the meeting made, with who has it.
>
> People is who came, with Edit attendance for whoever ran it.
>
> It follows your November 28 rule: one page for an event, with everything on it. An event that is not a meeting keeps the page from round 3, with no tabs.
>
> Finding them. A past meeting stays on its day in Calendar and its row says "Minutes posted". Resources keeps the Minutes folder, now as one list with the date in every title, newest first. That is for the morning you could not find November 29's.
>
> The round 3 board "A committee meeting afterwards" is redrawn to match.

**What is real, and what is assumed** (canvas note `s-r7-real`)

> What is real here, and what is assumed
>
> Real, counted on staging on November 30 across the chapter's 8 posted meetings (November 15 to 29). Only the counts and shapes are used. The wording on the boards is made up.
>
> A recorded meeting's minutes run about 28,000 characters: 6 lines in short, 2 to 5 dates, 6 to 16 decisions, 18 to 28 action items, 2 tabled, about 12 announcements, 17 to 20 discussion topics.
>
> Minutes written by hand run 470 to 3,400 characters.
>
> Recorded minutes were posted 1 to 3 hours after the meeting ended.
>
> November 29: 18 action items, none with a name on it, and none became a task.
>
> Old business, new business and officer reports are empty in all 8.
>
> 3 of the 8 have a transcript.
>
> Assumed: a chapter of 50 with 43 at the meeting, 34 sets of minutes in a semester, and 11 of 18 action items arriving with a name.
>
> What the app does today (the spec, and staging): since November 24 there is no Meetings page and posted minutes are rows in Resources. Minutes start from typed notes, a recording uploaded on the web, or the phone's recorder. A draft is its author's until posted. After posting, action items are offered as tasks one at a time. Tabled items roll onto the next meeting's agenda.

**How other apps do it (Mobbin)** (canvas note `s-r7-ref`)

> How other apps do it
>
> Voicenotes (Mobbin, web): a note with its action items as a checklist and the recording one tap away.
> https://mobbin.com/screens/cc99d654-2539-4e95-a714-b2636dfec849
>
> Brainly (Mobbin, iPhone): "Generating your notes" shown as a short list of steps. The drafting state borrows this.
> https://mobbin.com/screens/5dcf2f0b-0988-470d-b180-52b26ec69833
>
> stoic. and 5 Minute Journal (Mobbin, iPhone): a recorder that is a timer, a moving line and one button to stop.
>
> Partiful (Mobbin): the host's list for marking who came, used in round 3.
>
> Granola, Otter and Notion's meeting notes are the models the spec names. Mobbin did not return them, so this is from memory and not looked up today: summary first, the transcript behind a tab, and a person on each action item.
>
> What changes from today
> The minutes move onto the event's page.
> Tasks are set in the draft as one list, before posting, with a name and a date on each line.
> "TL;DR" becomes "In short".
> The three sections that are always empty are left out until they hold something.
> Every title in Resources carries its date.

**Where it is weak** (canvas note `s-r7-unsure`)

> Where this pass is weak
>
> Paul picked, November 30 at 9:08 AM: tabs on the meeting's page. Not picked: one long page with no tabs, and minutes on a page of their own.
>
> Still true of the tabs: a meeting now has four views where an event had one page.
>
> Decisions sit under Notes, not Summary. If the votes are what members come back for, they should move up.
>
> Action items with no name stay in the minutes and do not become tasks. On November 29 that was all 18. The other choice is to send them to Up for grabs. I did not, because 18 tasks nobody owns would bury that list.
>
> When one person takes attendance and records, as on November 29, the page has two main actions. Only the note-taker alone is drawn.
>
> Not drawn: writing minutes by hand, uploading a recording on the web, editing a posted set, the transcript's own view, the discussion opened by topic, a member asking for minutes, the card a channel gets when minutes are posted, a meeting with no minutes, adding to the agenda, light mode.
>
> Not checked: whether the names in a draft can be matched to members well enough for 11 of 18 to arrive with someone on them. Today none do.
>
> The before board blurs the chapter's own words on purpose, because this page is shared by link.

### Meetings and minutes on the phone: finding them, reading them, and the note-taker's path from Record to Post

| Board | Screen family | Status | Platform | What it shows |
| --- | --- | --- | --- | --- |
| [R7Phones](app/R7Phones.html) · [PNG](app/R7Phones.png) | Meetings and minutes | **picked** | Phone | Meetings and minutes on the phone |

### Round 8: Directory and a member's page, first pass (November 30): one list, and a member opens beside it

| Board | Screen family | Status | Platform | What it shows |
| --- | --- | --- | --- | --- |
| [R8Dir](app/R8Dir.html) · [PNG](app/R8Dir.png) | Directory | **picked** | Web | Directory, a member |
| [R8Member](app/R8Member.html) · [PNG](app/R8Member.png) | Directory | **picked** | Web | A member, opened beside the list |
| [R8Office](app/R8Office.html) · [PNG](app/R8Office.png) | Directory | **picked** | Web | Directory, sorted by office |
| [R8Bulk](app/R8Bulk.html) · [PNG](app/R8Bulk.png) | Directory | **picked** | Web | An exec gives a role to several members |
| [R8Exec](app/R8Exec.html) · [PNG](app/R8Exec.png) | Directory | **picked** | Web | An exec opens a new member |

**Paul's words and picks** (canvas note `s-r8-paul`)

> Paul, November 30, 9:14 AM: picked "Directory and a member's page" as the next screen.
>
> The idea in one line: one list of the chapter, and a member opens beside it.
>
> The list. Search is always showing. One picker sorts and groups: name, office, pledge class, most points, most service hours. Filter stays as its own button. A row is a face, a name and one line: the office they hold if they hold one, then their pledge class. No checkbox, email, join date or "0 points" on a row.
>
> A member. On the web a member opens in the pane on the right, where the chat sits. That is the same place a thread opens in round 6. The list stays put, so going down the list is one click each. On the phone a tap opens the member's page. In both, the small card is gone. Paul picked this on November 30 at 9:29 AM: open beside the list. It replaces the November 19 pick (a small card first, then View profile).
>
> The page reads like a contact: Message, Call and Text, then facts as plain lines, then roles as chips (three, then "5 more"), then Points with their place in the chapter.
>
> Officers. Invite sits in the header. Giving one role to several members is a mode from the More menu, so the checkboxes exist only while it is on. A new member shows what is missing, with the button that fixes it beside it.
>
> Groups do not appear on these boards. Pledge class, graduating year and major are plain facts on the page, which is what a member asked for on Sunday. Paul picked this on November 30 at 10:07 AM: leave groups off. That covers the drawing only. Taking groups out of the app is still a separate go.

**What is real, and what is assumed** (canvas note `s-r8-real`)

> What is real here, and what is assumed
>
> Real, counted on staging on November 30. Counts and shapes only. Every name on the boards is made up.
>
> 26 members: 24 actives and 2 alumni. 9 have a photo. 2 have a bio. 7 have a graduating year, 6 a major, 5 a phone number and 6 a birthday (4 share it). None have a city or a company. 20 have a pledge class, across 8 classes. 11 have a number in their class.
>
> 64 roles. 47 are held by someone and 17 by nobody. 17 are held by exactly one person, which is why "sorted by office" reads as a list of who holds what. A member holds 1 to 14 roles, with 7 or 8 in the middle. Role names run to 28 characters.
>
> No groups made by hand. The only groups are the automatic ones: 8 by pledge class, 6 by class year, 5 by major.
>
> 8 extra profile fields, with 11 answers between all members. So More details is short for most members and absent for many.
>
> Most members read "0 points" today.
>
> Assumed: a chapter of 47 actives (yours is 24, and the design is sized for about 50), 212 alumni, every points number, and that most alumni fill in little.

**How other apps do it (Mobbin)** (canvas note `s-r8-ref`)

> How other apps do it
>
> Meetup, members of a group (Mobbin): counts on the tabs, and a row with the person's role and the date they joined.
> https://mobbin.com/screens/4c1e6181-830e-4a1a-adc9-9d339c1d62e3
>
> Basecamp, everyone on the account (Mobbin): everyone in one list.
> https://mobbin.com/screens/1c4bcf79-c416-4094-8a88-f5a2a2f86091
>
> Contra, contacts (Mobbin, web): people as a table of rows.
> https://mobbin.com/screens/11a5cf28-1382-47ab-9af3-68d017011331
>
> Slack, a profile on iPhone (Mobbin): the person, then their actions, then their details.
> https://mobbin.com/screens/b7998e2c-6502-4968-a4b9-32c59fa7f6fc
>
> Airbnb, a profile (Mobbin): facts about a person as plain lines, one fact a line.
> https://mobbin.com/screens/13370e1b-2464-4197-8471-04c0ba5787dc
>
> Slack on a computer opens a profile in the pane on the right and keeps the conversation where it was. That is from use, not from a Mobbin capture.
>
> Today's app: a row opens a small card, and View profile on the card opens a page. Sort, Filter and List or Grid are three controls. Standings are sorts of this list (your November 24 ruling), which this keeps.

**Where it is weak** (canvas note `s-r8-unsure`)

> Where this pass is weak
>
> Opening a member in the right pane hides the chat until it is closed. In a narrow window there is no right pane, so the member's page would take the middle as it does on the phone. That is not drawn.
>
> A row's one line shows a single office. A member with 8 roles shows one, and the rule for which one (highest tier first) is not proven against your real roles. 25 of your 64 roles sit in no tier.
>
> Sorted by office has the same problem. It groups by tier, and with 47 roles in use the list is long, so chairs and committees are cut to a few with Show all.
>
> Giving a role to several members is behind the More menu. An officer who does it often has one more press than today.
>
> Points on a member's page shows their place in the chapter to everyone. Some chapters may not want that.
>
> A photo is rare (9 of 26), so most of the list is initials.
>
> Left out on purpose, say if you want them back: the grid view, and the sort Fewest points. Sorting by pledge class orders each class by number, which stands in for fraternal order.
>
> Not drawn: the Filter sheet, the full list behind "5 more", Edit name and graduation year, pending members, removing a member, an alumnus's page, search results, empty states and light mode. Your own profile and editing it belong to the next screen, You and standing.

### Directory on the phone: the list, a member's page, the sort picker, a chair's committee, alumni and a new member

| Board | Screen family | Status | Platform | What it shows |
| --- | --- | --- | --- | --- |
| [R8Phones](app/R8Phones.html) · [PNG](app/R8Phones.png) | Directory | **picked** | Phone | Directory and a member on the phone |

### Round 9: You and standing, first pass (November 30). SET ASIDE: at 10:24 AM Paul asked to rethink the page entirely. The second pass is the next row down.

_Every board in this row is not exported; see [Not exported](#not-exported-not-picked)._

**Paul's words and picks** (canvas note `s-r9-paul`)

> Paul, November 30, 10:10 AM: called the Directory good and picked "You and standing" as the next screen.
>
> The idea in one line: You is one page. Who you are, how you stand this semester, and your profile, in that order.
>
> This semester is one list. A line is a measure, its number and what it is out of: Points with your place, Required events, Service hours, Study hours. A bar shows only where there is something to aim at. There is no separate All time frame. All time is a choice of period inside Points.
>
> A line opens beside the page, as a member does in the Directory. On the web it takes the pane on the right. On the phone it is a page. Points shows every line behind the number. Service hours shows your log and Log hours. Study hours shows your sessions.
>
> A zero is one quiet line, not a card. A measure the chapter does not use has no line: no study zones means no Study hours, and no dues collected here means no Dues.
>
> A main button stays grey until its requirement is met (your November 28 rule). Log hours waits for proof. Start studying waits until you are inside a study zone.
>
> Your profile reads the way the Directory shows it. Edit turns the lines you can change into fields, and the pane beside it shows what your chapter will see. A birthday set to Only you is not there.
>
> On the phone, You is the tab: who you are, This semester, then Directory, Resources and Settings.

**What is real, and what is assumed** (canvas note `s-r9-real`)

> What is real here, and what is assumed
>
> Real, counted on staging on November 30. Counts and shapes only. Every name and number on the boards is made up.
>
> Points: 14 entries in all, the first on November 18. 7 of 26 members have any. Their totals are 40, 40, 21, 10, 10, 10 and 1. 12 entries are for attendance and 2 for service. An entry is 1 to 20 points, with 10 in the middle. No fines yet.
>
> Service hours: 2 entries, both approved, one hour each, from 2 members. The chapter has set one goal: 5 service hours a semester for everyone.
>
> Study hours: no sessions, and no study zones set up.
>
> Dues: no invoices. Dues are off for the beta.
>
> Attendance: 28 marked here, 1 late, 5 excused.
>
> No semester has been closed yet, so "This semester" is everything so far.
>
> So today most of your members would see the second phone: three lines, mostly zero. The first phone is a member in a chapter of 47 that uses all four measures, which is assumed. So are the study goal of 6 hours a week, the fine, the points given by hand, and the dues amounts.

**How other apps do it (Mobbin)** (canvas note `s-r9-ref`)

> How other apps do it
>
> BitePal, today (Mobbin, iPhone): each measure is a line with its number, and a small ring at the end of the line.
> https://mobbin.com/screens/a293713d-ead0-4d61-8ef9-fb19cabe2c54
>
> Google Health, today (Mobbin, iPhone): a number with what it is out of, such as "4 of 5".
> https://mobbin.com/screens/59bc2882-bb6b-4964-aaa7-00defb0b42a4
>
> WHOOP, profile (Mobbin, iPhone): a person's page that leads with their figures for a chosen period.
> https://mobbin.com/screens/81da7418-4a4e-462e-9ed8-599a1ef6b3b0
>
> Grab and talabat, points history (Mobbin, iPhone): the balance on top, then one line per entry with what it was for, the date, and the signed amount at the end.
> https://mobbin.com/screens/f28cd7d2-e7d8-42a3-8cba-0746daec79d1
> https://mobbin.com/screens/6f446c6b-5b39-42bf-81ef-3a9915529c1f
>
> Today's app: the web Profile has an All time frame and a This semester frame, and a number opens in place of the page. The phone's You has a points figure by the title, rings, a list of places, then details.
>
> Your rulings this keeps: standing is shown on the person (November 24), no stat cards for zeros (November 17), goals set by officers for each role (November 12).

**Where it is weak** (canvas note `s-r9-unsure`)

> Where this pass is weak
>
> Bars replace the rings the phone has today. A line with a bar is shorter than a ring and reads the same on the web and the phone, but the rings may be the part members like. The card was withdrawn when this pass was set aside.
>
> Required events is new as a page. Its list of the events that counted (here, late, excused, missed) is not drawn.
>
> Last week is one line and shows Sunday to Tuesday, as today. It is only on the web board.
>
> The pane that shows what your chapter sees is new. It answers "who can see my birthday", but it is one more thing to build.
>
> On the web, Study hours can only list sessions, because a session needs the phone's location. The web gives no way to start one.
>
> Roles you can give yourself moved from a list of switches to Add role. Your chapter has five such roles, so a short list of switches may be clearer. It is not drawn opened.
>
> Nothing here is different for an officer. Approving hours belongs with tasks in Calendar, and giving or taking points belongs on a member's page in the Directory. Neither is drawn yet. Chapter settings would be one more row at the foot of You on the phone.
>
> Not drawn: Required events opened, Study hours on the web, a study session running, an entry that was not approved with its reason, the period picker opened, Export, More details, the photo menu, status (Online, Away), a failed read, light mode.

### Round 9, second pass: Profile (November 30). Your own member page, redrawn after a proper Mobbin study, then again after Paul's 10:48 AM notes: Edit profile is in the menu, status sits under your name, states are symbols, and leaving with changes asks first.

| Board | Screen family | Status | Platform | What it shows |
| --- | --- | --- | --- | --- |
| [R9bBeside](app/R9bBeside.html) · [PNG](app/R9bBeside.png) | Profile | **picked** | Web | Profile, with its menu open |
| [R9bStatus](app/R9bStatus.html) · [PNG](app/R9bStatus.png) | Profile | **picked** | Web | Setting your status |
| [R9bRecord](app/R9bRecord.html) · [PNG](app/R9bRecord.png) | Profile | **picked** | Web | The Points tab |
| [R9bHours](app/R9bHours.html) · [PNG](app/R9bHours.png) | Profile | **picked** | Web | The Hours tab, with states as symbols |
| [R9bEdit](app/R9bEdit.html) · [PNG](app/R9bEdit.png) | Profile | **picked** | Web | Editing your profile, in the same pane |
| [R9bLeave](app/R9bLeave.html) · [PNG](app/R9bLeave.png) | Profile | **picked** | Web | Cancel with a change not saved asks first |
| [R9bDraft](app/R9bDraft.html) · [PNG](app/R9bDraft.png) | Profile | **picked** | Web | Coming back to a draft that was kept |

**Paul's words and picks** (canvas note `s-r9b-paul`)

> Paul, November 30, 10:24 AM: "I want to rethink what we show on the you page entirely. First of all it looks really ugly and the "This semester" doesn't really show much of importance and it might even just confuse users or show misinformation. "You" should probably become "Profile"? Idk, it's not the worst ever, but I think we could do a LOT better with rethinking this all."
>
> Paul, 10:30 AM: "are you using Mobbin to the best of your ability. it's singlehandedly allowed us to get to where we are." The honest answer was no: the first pass searched a few single screens after the idea was already set. This pass studied first, then drew.
>
> The idea in one line: this is your member page, the same page everyone else sees of you. Theirs has Message, Call and Text under the name. Yours has your status there, and Edit profile is in the menu.
>
> What is on its face: your photo, your name, your pledge class, the roles you hold, a few facts, your bio. Nothing scored.
>
> Points and Hours are tabs on the profile, as on the meeting's page. A tab shows only when the chapter uses it. This follows your November 24 pick that standing is a fact about a person, shown on the person.
>
> A goal is a plain sentence, and it shows only because this chapter set one. No bars, no rings, no "0 of".
>
> Things that need you (an entry that was not approved, dues) belong to notifications and the Calendar, which come with the shell pieces.
>
> On the web the profile opens beside, as you picked for members at 9:29 AM. Editing happens in the same pane.
>
> The phone boards label the tab "Profile". That changes your earlier tabs pick, so it is on a card.

**Paul's words and picks** (canvas note `s-r9b-p2`)

> Paul, November 30, 10:48 AM: "tabs is ok, but the giant "Edit Profile" button is pissing me off. why not put that in the ... menu? also, how do users edit their status?
>
> also big note, across all pages, there should be a protection from leaving an open tab, hitting cancel, or opening something that would close any open tab with unsaved changes. just a simple confirmation to prevent frustration would be good to look into please.
>
> maybe a green check circle or a yellow waiting symbol instead of the generic AI status pills? what you think about that? in general we can do this" and then: "tap or hover to see more sorta deal".
>
> 1. Edit profile is in the menu on every board. No button for it sits on the page.
>
> 2. Status. Today on the web it is in the menu on your name at the foot of the sidebar (Online, Idle, Do Not Disturb, Invisible, and "Set a custom status"). On the phone it is a Status row on You. Here it sits under your name on your own page. Pressing it opens the same choices and the custom line. The menu has "Set a status" too, and the foot of the sidebar keeps it on the web.
>
> 3. Symbols. What I think: yes. A check in a green circle is approved, a clock in a yellow circle is waiting, an x in a red circle is not approved. Hovering on the web or pressing on the phone shows the word, who and when. The shapes differ, so colour is never the only signal. This is now the rule for every screen.
>
> On older boards the attendance marks are symbols now too: a grey dash circle for excused, a red x circle for absent, a yellow clock for late (the event page in round 3, and the People tab on the Meetings phones in round 7). "Happening now", "Required" and "Draft" stay as words, because they describe the thing and are not a result. Say so if you want those changed too.
>
> 4. Changes not saved. Paul, November 30, 11:01 AM, picked "Ask only when it would be lost". This is now the rule for every form in the app.
>
> Leaving keeps your draft, as your November 13 ruling says: going back, pressing Escape, or opening something else that takes the pane. The draft is marked, so you know it was kept: the row that opens the form says Draft, and the form says "Draft restored" with Discard beside it when you come back.
>
> Cancel and the X ask first: "Discard your changes?" with Keep editing and Discard. Anywhere a draft cannot be kept asks the same way.
>
> What this changes from today: Cancel throws the draft away without asking, and edit sheets on pushed phone screens do not keep a draft yet.
>
> Not picked: ask every time, and leave it as it is.

**What is real, and what is assumed** (canvas note `s-r9b-real`)

> What is real here, and what is assumed
>
> Real, counted on staging on November 30. Counts and shapes only. Every name and number on the boards is made up.
>
> Profiles are mostly empty: of 26 members, 9 have a photo, 7 a graduating year, 6 a major, 5 a phone. This is why a missing fact is drawn as Add in its own place, and why the photo has its own button.
>
> Points: 7 of 26 members have any. Service hours: 2 entries, and one goal set (5 hours a semester). Study hours: none, and no study zones. So for most members a page that leads with these would be a page of zeros, which is the misinformation you named.
>
> Already in the app today: the bio, the birthday with the choice to share it, the roles, and members seeing their own points history plus everyone's standing.
>
> Assumed: a chapter of 47 actives. The Hours tab joining service and study hours is new. Hiding a tab the chapter does not use is new.

**How other apps do it (Mobbin)** (canvas note `s-r9b-ref`)

> How other apps do it. Mobbin study, November 30: about 60 screens and 4 flows, chat and community apps first.
>
> 1. Your own page is the same page as anyone's. Only the buttons change.
> Discord, your own (iPhone): https://mobbin.com/screens/086c88c7-508d-4e5d-8168-d68a7c1f44b9
> Discord, another member, with Message and Call where yours has Edit Profile (iPhone): https://mobbin.com/screens/c4693695-c09a-45f1-91ca-feccaefd10b6
> hilos, your profile in the right panel with Edit profile (web): https://mobbin.com/screens/9712f16e-ab10-44e8-9062-9bab0d4e5988
>
> 2. On the web, chat apps open a profile in a panel on the right.
> Slack (web): https://mobbin.com/screens/95802da6-cc05-4700-80ec-5fcf6714ecb5
> Circle (web): https://mobbin.com/screens/796e60e7-464f-4c71-8560-567572717222
> Aboard, a people list with the person beside it under a colour band (web): https://mobbin.com/screens/93484c7a-b4e5-4a1b-b807-fe22e33ad634
>
> 3. A short header, then small tabs. A score sits behind a tab or a press, not on the face.
> Circle: About, Posts, Comments, Spaces, and the activity score behind "View score" (link above).
> Discord, About Me, Activity, Mutual Friends (web): https://mobbin.com/screens/ec4947a8-facd-44f3-8cba-a97970d7e295
> Quo, Details and Notes (iPhone): https://mobbin.com/screens/5bbde933-f170-44fc-93c6-290406469f58
> Microsoft Teams, Overview and Contact (web): https://mobbin.com/screens/009526d0-446c-43a8-b40c-181af6d6984a
>
> 4. Facts are a short labelled list, and a missing one is an Add in its place.
> Telegram (iPhone): https://mobbin.com/screens/da1998dd-24a2-4655-8ba0-aab9af83204a
> Skype, "Add birthday" (web): https://mobbin.com/screens/ad687e6b-7467-4ecd-bed7-075fdb9e28ed
> Duolingo, an empty profile with one card to finish it (iPhone): https://mobbin.com/screens/64ee7bc1-2fbd-4f2d-a5e1-8c27805ba882
>
> 5. Editing: Cancel or X on the left, Save on the right, the photo with a camera badge, labelled fields below.
> Slack (iPhone): https://mobbin.com/screens/efde3912-0968-4eff-9a79-dab411040d21
> Citizen (flow): https://mobbin.com/flows/8c976d5f-c16a-4916-aa0b-f6d95e979038
> Reddit (flow): https://mobbin.com/flows/74faf2d3-70f5-4902-a1a1-61778210d364
> Greg (flow): https://mobbin.com/flows/96d2f417-3272-46c4-8f07-f740ce9598a5
> Discord (flow): https://mobbin.com/flows/b92484ae-63c1-4a10-b41a-5166549c2503
>
> 6. The tab's name. "Profile": TikTok, Beli, Mammoth, Greg, OpenTable. "You": Discord, Reddit, Citizen.
> TikTok: https://mobbin.com/screens/d4c34cac-6633-4308-831f-bf265109caeb
> Beli: https://mobbin.com/screens/aaa8cc34-89a1-419e-948b-80aa6218cf3b
>
> Where the boards do not follow them: Discord, Duolingo and Mammoth put Settings behind a gear at the top right. Settings is a named row here, as Telegram and WhatsApp do it. Discord and hilos make Edit profile a full-width button. Ours is sized to its words.
>
> Earlier references from this round: Partiful, OpenTable, Upwork, Plane, incident.io.
>
> Added after Paul's 10:48 AM notes.
>
> 7. Leaving with changes not saved. On the web the best ones offer three ways out: keep editing, discard, save.
> Customer.io: https://mobbin.com/screens/25eb3dc6-8fb5-4b98-a213-7503d661e8ab
> OpenAI Platform: https://mobbin.com/screens/27ee1460-45f9-4307-a0f3-da5ce1b4a250
> Salesforce: https://mobbin.com/screens/ff8c986b-e12e-4bee-8b31-53740c045b5f
> Spellbook, two ways out: https://mobbin.com/screens/93208797-f739-4fd7-85e2-f32d88bb353f
> On the phone, Brex asks to go back or discard: https://mobbin.com/screens/888f0752-1292-4533-ba0c-bd6b10305834
> Notion Mail and Givingli offer Save draft or Discard, which is the nearest to keeping drafts: https://mobbin.com/screens/609a0ba1-36d1-4326-8735-a548bb4da0c2 and https://mobbin.com/screens/f3e0489d-a8d3-4459-9e67-9f5c3a30df1d
>
> 8. Setting a status (flows).
> Discord, press your name on You, then pick the status and type the line: https://mobbin.com/flows/3c432816-dff7-4289-9bb8-f33255d3a614
> WhatsApp, a bubble by your photo on You: https://mobbin.com/flows/c295a79b-54b0-474d-9a0b-db6fc871135b
> Gmail: https://mobbin.com/flows/2da542db-2450-4014-864c-9acffa089363
>
> 9. States as symbols. To be straight about it: most apps I found keep a word, as a pill or beside a dot (Notion, Quo, Remote). Asana's check in a circle per task is the nearest to symbol only.
> Asana: https://mobbin.com/screens/04f565e9-e2d7-4dc0-bbda-35d6d8fb8200
> Remote, a dot with the word Approved: https://mobbin.com/screens/92e1401e-19be-45e5-a2c0-9738e4e94bbb
> Notion: https://mobbin.com/screens/8d6dcf3b-3197-4244-86b6-f901f7df6079

**Where it is weak** (canvas note `s-r9b-unsure`)

> Where this pass is weak
>
> A symbol alone hides the word. "Not approved" is the state a member most needs to read, and here they have to hover or press to learn it. Most apps on Mobbin keep a word. If it reads unclear, the fix is a word beside the red one only.
>
> With Edit profile in the menu, a new member finds it through the Add in each empty fact and the button on the photo, not through a button named Edit.
>
> Points and hours are one press away. A member who watches their standing has to press a tab to see it.
>
> Nothing on this page says an entry was not approved or dues are due. That leans on notifications, which are not drawn yet.
>
> Required events had a line in the first pass and has no home here. It may belong to the Calendar.
>
> The Hours tab joins service hours and study hours. The study hours half is not drawn.
>
> On the phone, Directory, Resources and Settings sit under a tab named Profile. Where they live is a shell question for the next screen.
>
> On someone else's page the Points tab would show their total and place only, since members see only their own history. An officer's view of it is not drawn.
>
> The member's page in round 8 is not redrawn with the tabs yet. One phone here shows how it would look.
>
> Not drawn: the custom status dialog on the web, Points on the phone, the photo menu, the full list of roles, an alumnus, a narrow window, light mode.

### Profile on the phone: the tab, its menu, setting your status, a new member, the Hours tab, a member from the Directory, editing, and closing with changes not saved

| Board | Screen family | Status | Platform | What it shows |
| --- | --- | --- | --- | --- |
| [R9bPhones](app/R9bPhones.html) · [PNG](app/R9bPhones.png) | Profile | **picked** | Phone | Profile on the phone |

### Round 10: the shell (November 30). Search, notifications, New, the chapter's menu and your menu, first pass, drawn after a Mobbin study of about 80 screens and 6 flows.

| Board | Screen family | Status | Platform | What it shows |
| --- | --- | --- | --- | --- |
| [R10Find](app/R10Find.html) · [PNG](app/R10Find.png) | Shell | **picked** | Web | Search, before you type |
| [R10FindTyped](app/R10FindTyped.html) · [PNG](app/R10FindTyped.png) | Shell | **picked** | Web | Search, typed |
| [R10Bell](app/R10Bell.html) · [PNG](app/R10Bell.png) | Shell | **picked** | Web | Notifications, from the bell |
| [R10New](app/R10New.html) · [PNG](app/R10New.png) | Shell | **picked** | Web | New (the same page as round 11's start, updated) |
| [R10ChapterWeb](app/R10ChapterWeb.html) · [PNG](app/R10ChapterWeb.png) | Shell | **picked** | Web | The chapter's menu, from its name (picked) |
| [R10MenuB](app/R10MenuB.html) · [PNG](app/R10MenuB.png) | Shell | **picked** | Web | Your menu, yours only |

**Paul's words and picks** (canvas note `s-r10-paul`)

> Paul, November 30, 8:46 AM: "what are the remaining areas we should concept? settings? the last thing we will do is the onboarding flow, but that's big and I want all of the screens done first."
>
> Paul, 11:06 AM: "profile is good for now. thanks for your help."
>
> Paul, 11:15 AM, on the card "Start the shell pieces next, or something else?": Start the shell pieces.
>
> Earlier calls of yours that this round keeps, as the app's spec records them:
>
> November 24: "a universal new button which opens a chat with Frapp Intelligence". New still opens on the question, with what it starts under the field.
>
> Changed in #8548 by pdcarlson, 2026-12-21: New on web opens `/new` (the greeting and six actions) for everyone and no longer opens Frapp Intelligence; Frapp Intelligence has its own row and threads atop the chat list, and its start view drops the six actions (boards R10New and R11Start are superseded on New opening FI).
>
> November 19: "can we move chapter settings into one place? the chapter thing on the top left?" On the phone the chapter's name stays that door. It grows from a menu of two into the chapter's page.
>
> November 16: "maybe a system wide search somewhere else (instead of the threads button?)". Search stays its own thing. It only offers to hand the question to Frapp Intelligence.
>
> Four tabs on the phone: Chat, Calendar, Messages and yours.
>
> Paul, 11:33 AM: "ok so if chapter settings lives under the chapter in mobile, it should live under the chapter on web? or under "More" on the nav?"
>
> My answer: under the chapter on the web too. The chapter's things open from the chapter's name, yours from you. Not under More, which is a leftover drawer that holds only Recruitment today and is not in this sidebar.
>
> Paul, 11:36 AM, on the card "Open Chapter settings from where on the web?": The chapter's name.
>
> So the name atop the sidebar is a button on every web board on this canvas now. It opens Chapter settings and Switch chapter. Your menu at the foot keeps Status, Profile, Settings, What's new and Sign out.
>
> This returns to your November 19 call above and reverses the one from November 24: "copy the entire Claude sidebar system where the user lives at the bottom and we have a menu with more settings for the user and organization". The board with both in the one menu stays here, marked not picked.
>
> Paul, 11:50 AM, on the card "Move Directory, Resources and Recruitment to the chapter's page on the phone?": Move them to the chapter's page.
>
> Paul, 11:50 AM, on the card "Name the fourth phone tab Profile or You?": Profile.
>
> Both are what the phone board here already draws: the chapter's name opens the chapter's page with Directory, Resources and Recruitment above Chapter settings and Switch chapter, and the fourth tab is Profile with only Settings left on it.
>
> Paul, 11:40 AM, on the card "Call the shell good and start Frapp Intelligence's page next?": Start Frapp Intelligence's page. The shell is good for now.
>
> Changed November 30, 1:54 PM, on your call: More is back in the web sidebar and holds Directory and Recruitment. Chapter settings still opens from the chapter's name.

**What is real, and what is assumed** (canvas note `s-r10-today`)

> What is real here, and what is assumed
>
> Real, from the app today (staging and the spec, November 30):
>
> Web. New opens Frapp Intelligence's page. Search opens a dialog, also on Ctrl or Cmd K. The bell drops a list. Your menu is at the sidebar's foot and, since November 24, holds Chapter settings and Switch chapter too; the chapter's name above is only a label. What opens first is the last channel you read (drawn in round 6, not redrawn).
>
> Changed in #8548 by pdcarlson, 2026-12-21: Web New opens `/new` for everyone; Frapp Intelligence opens from its own row and threads atop the chat list, Search, and an event/task/channel `⋯` menu.
>
> Phone. Chat opens first. Search and the bell are rounds in Chat's title row. The chapter's name opens a menu of Chapter settings and Switch chapter. Directory, Resources and Recruitment are rows on the You tab. The plus opens Frapp Intelligence and up to nine quick actions.
>
> Search today shows unread and recently opened channels before you type, and searches after three letters.
>
> The channel names and categories are the chapter's real ones (staging, November 29).
>
> Assumed: every person, message, event, file and count on these boards. "14 prospects", "3 new" and each notification row are made up to show the shape. A notification that carries Approve and Decline is my proposal; today a notification only opens something.

**How other apps do it (Mobbin)** (canvas note `s-r10-ref`)

> How other apps do it. Mobbin study, November 30: about 70 screens and 6 flows, chat and community apps first.
>
> 1. On the web, search is a dialog in the middle, opened from a Search row in the sidebar.
> Claude: https://mobbin.com/screens/34fc112f-9de9-44ed-9f79-0808c005fca0
> Langdock: https://mobbin.com/screens/ccc23b42-9e5c-4e43-bc47-89f37bcf9ae7
> Quo: https://mobbin.com/screens/0e206b9d-d05e-4222-8e79-144a662010d7
>
> 2. It is never empty before you type, and chips narrow it.
> Zoom, recent searches with Top results, Contacts, Channels, Messages, Files: https://mobbin.com/screens/0fb8d124-739c-4436-a2a0-c9a8fbfd1c9c
> Slack on the phone, Recent first, then tabs with counts and From, In, Date: https://mobbin.com/flows/e5840d85-9c53-4961-b481-f9279f0e6b7b
> Slack, filtering results: https://mobbin.com/flows/1644fd96-18ad-4a05-b3d6-a7e514765e96
> Otter on the phone: https://mobbin.com/screens/6667a4b7-be1e-4dfa-b078-051143e7bdcd
>
> 3. A typed search offers the assistant as a row.
> Expensify, "Ask Concierge": https://mobbin.com/screens/51d00872-9f64-4262-aab4-5209c14aa47c
>
> 4. Notifications are one inbox, and a row can carry its action.
> Linear, list with the item beside it (web): https://mobbin.com/screens/18c6955a-c42f-4cc1-9aa2-0276456720fb
> Workable, Approve and Reject on the row (web): https://mobbin.com/screens/206a61d4-bf58-4bca-b9b6-8226d88ffc66
> Slack, Activity with All, DMs, Mentions, Threads (iPhone): https://mobbin.com/screens/728c0f6b-6328-46cc-b0e2-275bd622bfbc
> BFF, a kind badge on the picture (iPhone): https://mobbin.com/screens/af3870fa-9115-4464-b92b-732b97fad502
> Discord, a button on the row (iPhone): https://mobbin.com/screens/63151772-ef49-4b5b-b5d7-a07e664f895a
>
> 5. New is a short list of named things. Only assistants lead with a question.
> Dovetail, New in the sidebar (web): https://mobbin.com/screens/df67a965-0370-433c-8bfd-305be88e5424
> Google Drive (iPhone): https://mobbin.com/screens/e32039c8-b7e3-4a62-8a41-c706657c4f91
> Linear, a question first (web): https://mobbin.com/screens/37054da5-16ca-474e-88a7-7d49e339d1bc
>
> 6. Chat apps open on the chat list.
> GroupMe: https://mobbin.com/screens/b7d0c046-4350-483c-8bcc-b3da044819ac
> Slack Home, tiles above the list: https://mobbin.com/screens/88b48179-4bd1-40ae-8c56-0c978ffe835c
>
> 7. On the phone, a group's own page holds its places.
> GroupMe, Members, Gallery, Calendar, Polls, Settings: https://mobbin.com/screens/c9c9fe50-6e6e-41e1-acd9-72954d2dba4b
> WhatsApp, a community's page: https://mobbin.com/screens/00ba5477-2914-4bdc-a8e6-e2d95503e41f
> Slack, a More tab of three rows instead: https://mobbin.com/screens/d94e3e83-3200-4770-bb09-85ea0b6e1a5f
> Nextdoor, a drawer from your picture instead: https://mobbin.com/screens/4e6ef4c3-a9b5-4a54-a33b-1c68a091a873
>
> Limits: stills only. Slack's own New sheet and Discord's inbox on the web were not found.
>
> 8. On the web, the group's name atop the sidebar opens the group's menu, and you are at the foot. Seven more screens, November 30, 11:35 AM.
> hilos, the workspace's name with an arrow at the top: https://mobbin.com/screens/07a7b64a-71fa-4139-b71e-52df63cc393a
> v0, the team's name at the top: https://mobbin.com/screens/16574884-090d-44b4-94cd-5054fc2c42a6
> Plane, the workspace's name at the top (you are top right there): https://mobbin.com/screens/567b285a-8208-4b65-b8fb-fd37b2c11237
> Whop: https://mobbin.com/screens/435a761c-b61c-404b-8a35-29f900bbd91b
> Your own menu at the foot. Hootsuite: https://mobbin.com/screens/155a6fa5-52e6-466e-b3b3-6333eb747dd6
> Riverside: https://mobbin.com/screens/8f9565b6-f982-4763-af5b-2a738579542c
> WhatsApp on the web: https://mobbin.com/screens/d8ce8bea-839e-44e1-925b-807ecbd16c96
> Discord and Slack split it the same way (the server's or workspace's name opens its settings, you are at the foot or the corner). That is from my own knowledge of them; the search did not return those two screens.

**Where it is weak** (canvas note `s-r10-unsure`)

> Where this pass is weak
>
> The chapter's name as a door is easy to miss. A small arrow is all that says it opens, and a new member may not find Resources behind it.
>
> The chapter's menu on the web holds two things. A member of one chapter with no officer rights has nothing in it, so for them the name should stay a plain label. That case is not drawn. Officers who learned the foot menu last week have to relearn where Chapter settings is.
>
> On the web the name opens a menu and on the phone a page. With Directory, Resources and Recruitment on the chapter's page on the phone (picked 11:50 AM), the two no longer hold the same things, because on the web those stay in the sidebar.
>
> Resources is opened most days and is still two presses away on the phone, as it is today.
>
> The bell and Calendar's Tasks both hold what is waiting on you. An approval could be answered in either, and how one clears the other is not drawn.
>
> New keeps your November 24 call: the question first. The study says most apps make New a short list of named things. If members rarely type there, the six buttons cost one more look than a plain menu would.
>
> "Ask Frapp Intelligence" in search is for members who have it. What the rest see in its place is not drawn.
>
> Today's search also finds Backwork and Settings. They are not on these boards.
>
> The bell shows a dot, where today it shows a number in gold. A dot cannot say 3 from 30.
>
> Not drawn: no results, an empty inbox, the Unread view, clearing one notification, the status choices under your menu, a member of one chapter (no Switch chapter), the narrow window, light mode, the desktop app's frame.
>
> The before capture is from the test account, which has no Frapp Intelligence, so today's New page shows less than an officer sees.
>
> Update, 1:54 PM: on the web Directory and Recruitment moved under More. Resources is the one place that is in the web sidebar and on the phone's chapter page.

### The shell on the phone: what opens first, the chapter's page, Profile once those rows move, search, notifications and the plus

| Board | Screen family | Status | Platform | What it shows |
| --- | --- | --- | --- | --- |
| [R10Phones](app/R10Phones.html) · [PNG](app/R10Phones.png) | Shell | **picked** | Phone | The shell on the phone (the chapter's page and the tab named Profile, both picked) |

### Round 11: Frapp Intelligence's own page (November 30). Before you ask, an answer, a request and its card, History, and asking from a channel. First pass, after a Mobbin study of 42 screens and 6 flows.

| Board | Screen family | Status | Platform | What it shows |
| --- | --- | --- | --- | --- |
| [R11Start](app/R11Start.html) · [PNG](app/R11Start.png) | Frapp Intelligence | **picked** | Web | Before you ask |
| [R11Answer](app/R11Answer.html) · [PNG](app/R11Answer.png) | Frapp Intelligence | **picked** | Web | A question answered. History and a new conversation are two small buttons |
| [R11Card](app/R11Card.html) · [PNG](app/R11Card.png) | Frapp Intelligence | **picked** | Web | A request: the card waits for Confirm |
| [R11History](app/R11History.html) · [PNG](app/R11History.png) | Frapp Intelligence | **picked** | Web | History, opened from the small button, with the path back |
| [R11Channel](app/R11Channel.html) · [PNG](app/R11Channel.png) | Frapp Intelligence | **picked** | Web | Asked from a channel: yours alone until you post it |

**Paul's words and picks** (canvas note `s-r11-paul`)

> Paul, November 30, 12:04 PM, on my worry that the two buttons carry no word: "when in a chat interface it's pretty fucking obvious to the user that a notepad icon with a pencil takes you to a new chat. or a + icon. idk. look at what other services do if needed." And: "pencil implies edit btw".
>
> You are right on both. I looked: ChatGPT, Grok, TikTok and Delphi all use the pencil on a square with no word, and Booking.com puts a clock with an arrow beside a plus, the same pair as here. The bare pencil I drew means edit, and this canvas already uses it for Rename. A new conversation is now the pencil on a square on every board, the older working-line boards included. Links are on the purple note.
>
> Paul, November 30, 12:03 PM: "history should show were it came from: Frapp Intelligence > History, or is that like an anti-pattern?"
>
> Not an anti-pattern. A two-step path is what Resources already does inside a folder on this canvas, and it says more than a bare arrow. On the web the header now reads Frapp Intelligence, an arrow, History, and the first step is the way back. On the phone the title bar has no room for both, so it keeps the back arrow and the title History, which is how a phone says the same thing.
>
> Changed in #8548 by pdcarlson, 2026-12-21: History is titled All threads ("Frapp Intelligence › All threads" on web, its first step the wordmark, with a worded New thread button), and on the phone both All threads and New thread sit together in one right glass pill of the floating header before the first question too.
>
> Paul, November 30, 11:56 AM, on the first pass: "I think history could be a little less prominent? maybe just a little circle button next to a pencil icon for new convo? would clean up the whole thing"
>
> Done on every board here. The Conversation and History switch is gone. The header holds two small round buttons, History and a pencil for a new conversation, then the X. History opens as its own view with an arrow back to the conversation. The first pass with the switch stays at the end of the row, marked replaced. The thread that builds History has your note too.
>
> Paul, 11:54 AM, on the card "Open Frapp Intelligence on the phone as a page or a sheet?": A page with a back arrow.
>
> Paul, November 30, 11:40 AM, on the card "Call the shell good and start Frapp Intelligence's page next?": Start Frapp Intelligence's page.
>
> Your words this round is built on:
>
> November 30, to the thread "Fix Frapp AI event creation and show Ask history": "I really wish I could see my /ask history in frapp. I just went through a very rough convo where it messed up my request even after being specific." Your picks there, 8:26 AM: kept 90 days, only you see it, the same list on web and phone, delete any conversation. That thread designed History (its page: https://claude.ai/artifact/BCyh8ufzrsr8WQZnqD7VF7) and its card is still open with you. These boards redraw its list in the new look. How you reach it changed with your 11:56 AM note above.
>
> November 29: "this chain of thinking for frapp is insane and not easy to read. this is not what I want", then "just make it a carrot above and say, thought for X seconds <carrot>". One line above every answer.
>
> November 24: "a universal new button which opens a chat with Frapp Intelligence". New opens this page.
>
> Changed in #8548 by pdcarlson, 2026-12-21: superseded on New opening FI; web New opens `/new` and Frapp Intelligence opens from its own row atop the chat list, Search, and `⋯` menus.
>
> November 22: "rethink the chat UI for frapp AI in the web. Currently too small and not smooth." You picked a page with chat beside it. Kept.
>
> November 17: "You don't have to write it there at the top every single time." A greeting, no instructions.
>
> November 13: "all proposed cards show up as proposed cards and can be acted on as such". The card is a turn in the conversation. The suggestions come from your own account, "not just be like some presets". And "report shouldn't be so obvious": Report is in the answer's menu.
>
> November 16: Cancel on a card went into its menu. Kept: Confirm and Edit on the card, Dismiss and Report under the three dots.

**What is real, and what is assumed** (canvas note `s-r11-today`)

> What is real here, and what is assumed
>
> Real, from the app today (spec and code, November 30): New opens this page. It greets you by name, has one field for a question or a request, six things to start, and up to four suggestions read from your own account (your next event, your open tasks, the last minutes, one request). The conversation is one centred column with chat beside it. A request comes back as a card with Confirm and Edit. Under an answer: the sources, Copy, Report and a thumbs up or down. Asked in a channel with @Frapp, the question and answer are yours alone, with Dismiss and "Post for everyone here". Nothing is kept past a reload.
>
> What these boards change from today. Each is a proposal:
>
> 1. History, reached from a small round button in the header (your 11:56 AM note). The list is the other thread's design.
> 2. Report moves from its own icon into the answer's three dots. Copy and the thumbs stay out.
> 3. An event card's Invited row shows the role and every person it brings in. That is what went wrong Sunday night, filed this morning as issue #6359.
> 4. A card you confirmed folds to one line with a green check and a link.
> 5. A small symbol on a History row when that conversation made something.
> 6. On the phone it is a page with a back arrow (picked 11:54 AM). Today it is a sheet from the plus.
>
> Corrected: round 10 titled this page "New". For a member who has Frapp Intelligence the app titles it "Frapp Intelligence", so that board now matches this one, and its suggestions are the kinds the app really offers.
>
> Assumed: every person, question, answer, event and count. The before capture is the test account, which has no Frapp Intelligence, so the conversation shown there is your own capture from November 29.

**How other apps do it (Mobbin)** (canvas note `s-r11-ref`)

> How other apps do it. Mobbin study, November 30: 42 screens and 6 flows.
>
> 1. The answer is plain text in one column, your question a bubble on the right. Under it a quiet row: copy, thumbs, more, and the sources.
> ChatGPT: https://mobbin.com/screens/73833b79-1dd5-4354-8fc4-a2e99c33a75e
> Sana: https://mobbin.com/screens/67047d63-2ae6-44e0-a2a2-8d6989a14819
> Remote: https://mobbin.com/screens/49c17891-842e-4895-8ee5-4b3201db3879
> Gemini Notebook, numbered markers in the text: https://mobbin.com/screens/b102da47-7fa9-4356-8b85-493a5eab06e7
> Perplexity on the phone, "10 sources": https://mobbin.com/screens/fe1aa2bb-e46b-45b2-ac6f-e2cb4916cbf1
>
> 2. "Thought for X seconds" with a caret is now the common line.
> Customer.io, also "5 references": https://mobbin.com/screens/0d286da9-2d15-46e3-a450-3c989c9925c0
> Otter: https://mobbin.com/screens/a0113422-842d-44ec-b75b-bcc2c76d3116
> ChatGPT on the phone: https://mobbin.com/screens/3eaf4e44-fdce-48bc-965b-b194ed9c43ac
> v0 on the phone: https://mobbin.com/screens/e180ae62-64e2-40eb-a851-dba120707fba
> Bevel: https://mobbin.com/screens/190268cc-f8d8-4ad6-aa2f-af64e5fd7177
>
> 3. Something made is a card in the conversation that names the thing and its facts.
> Pi, a reminder: https://mobbin.com/screens/3c29f038-8523-487b-8386-a65515a5d242
> TikTok, "Scheduled task": https://mobbin.com/screens/0682a6c3-4c22-47a3-a82f-ee71fa386d29
> Structured, marked Created with Edit, Undo and Show: https://mobbin.com/screens/b9d89e7d-49f0-47bd-bcb1-2b8fe9007e0a
> Me+: https://mobbin.com/screens/a7140369-d870-40e8-9469-d81db5cd2e9c
> Zapier, "Action Complete": https://mobbin.com/screens/cb65c41e-e7b6-4bd9-af40-cd92d768e90d
> Most of these make the thing at once and offer Undo. Frapp asks first, which is your rule.
>
> 4. History on the web is a column beside the conversation, or one control in the header.
> Customer.io, a column headed "Stored for 30 days" (link above)
> Fireflies, a column with Today and Yesterday: https://mobbin.com/screens/6b5f4381-db22-4306-b80c-c6d991866fd9
> Lindy: https://mobbin.com/screens/111149e0-4dff-4de8-b3c1-0f7d032ff105
> Otter, History and New Chat in the header (link above)
> Grok on X, a History panel: https://mobbin.com/screens/e420c3d7-1aad-4c3e-920f-0d6679941450
> Canva, rename and delete in the row's menu: https://mobbin.com/screens/8395f271-f5d9-46a4-9a4a-aeb20685e1b0
>
> 5. History on the phone is a list by day, opened from the header.
> Gemini: https://mobbin.com/flows/bcd5f7fe-b68b-48af-8cd8-7e390d74331c
> Microsoft Copilot: https://mobbin.com/flows/c2f03bb2-db50-4ddd-a4c3-f14357a45b8b
> Klook: https://mobbin.com/flows/88b959c8-4e73-4749-94b0-5da64ca6a015
> WHOOP: https://mobbin.com/screens/3e76058d-ebe2-4f57-a310-8ea74834b0b9
> Raycast, Today and This Week: https://mobbin.com/screens/95efcfa0-8d13-4f05-a150-8e3b2a16d0a4
> Tiimo: https://mobbin.com/screens/6cabcad9-a60f-49c6-a3ef-3b5540303565
>
> 6. A new conversation is a symbol with no word, most often a pencil on a square. Fourteen more screens, November 30, 12:05 PM.
> ChatGPT on the phone: https://mobbin.com/screens/10f190d9-afcf-456a-b86b-ceadedcc14ab
> Grok on the phone: https://mobbin.com/screens/ffae3303-20cb-443f-8dcb-b9cad46a78cd
> TikTok's assistant: https://mobbin.com/screens/ccfbc6dd-339b-4a90-b5e3-3f2c83020f04
> Delphi on the web: https://mobbin.com/screens/99e9fbbc-9af0-4b2c-967e-01b9df3fb4ea
> Booking.com, a clock with an arrow for history beside a plus: https://mobbin.com/screens/3a8dab04-3c68-418a-9146-a6c061751eef
> Voicenotes on the web, a plus: https://mobbin.com/screens/67d70fbc-5b27-4bf4-ad71-57642585c132
> With a word instead. DoorDash, "Chats": https://mobbin.com/screens/4fbbe5c4-e614-4170-a996-1ab1a0d73ed0
> Fabric, "New chat": https://mobbin.com/screens/e3f54683-04e3-4a2a-a9be-15ba7ed9a558
>
> Not found: Slack's and Discord's own assistants. The three web flows that came back were about building a custom assistant, not asking one, so the web side leans on single screens.

**Where it is weak** (canvas note `s-r11-unsure`)

> Where this pass is weak
>
> I called the two wordless buttons a weak point. The study says otherwise for a new conversation (see the purple note, 6), so that is withdrawn. The clock with an arrow is rarer: of fourteen screens only Booking.com uses it, and two apps write a word instead (DoorDash "Chats", Fabric "New chat").
>
> History is now one press further away and easy to miss for a member who does not know conversations are kept. Nothing on the start view says so.
>
> Opening History replaces the conversation instead of dropping a list from the button, the way the bell does. A dropped list would keep the conversation in view. I drew the full view because each row has its own menu and an officer who asks often may have dozens of rows.
>
> The path on the web makes the header's title a link in one view and plain text in the other. Web and phone also say it differently: a path on the web, a back arrow on the phone.
>
> Before you ask anything the pencil is hidden, because there is nothing to start over from. The header then has one lone button beside the X.
>
> The page is titled Frapp Intelligence and the button that opens it says New.
>
> The Invited row shows six faces for a role of six. A role of thirty needs a count and a way to open the list. Not drawn.
>
> A confirmed card folded to one line loses its details unless you open the event.
>
> Report under the three dots is two presses. That follows your "report shouldn't be so obvious", but a thumbs down now has nothing beside it for "this was wrong and someone should look".
>
> The dashed gold frame on the private answer in a channel is the only dashed frame in the app.
>
> Not drawn: the first-time "What can you do?" exchange, turning Frapp Intelligence on (I would do that with onboarding), a member without it, a limit reached, an answer drawn from chat that is not kept, a card with something missing (Confirm greyed out until it is filled), Edit opened in place, renaming, deleting (which asks first), an empty History, dictation, Catch me up, light mode.

### Frapp Intelligence on the phone: an answer, a request, History, and the answer you get in a channel

| Board | Screen family | Status | Platform | What it shows |
| --- | --- | --- | --- | --- |
| [R11Phones](app/R11Phones.html) · [PNG](app/R11Phones.png) | Frapp Intelligence | **picked** | Phone | Frapp Intelligence on the phone, a page with a back arrow (picked) |

### Round 12: Settings, rethought (November 30). How it is organized today, where everything would go, and the window for a member, a committee chair and an exec. First pass, after listing every setting in the app and a Mobbin study of about 55 screens and 8 flows.

| Board | Screen family | Status | Platform | What it shows |
| --- | --- | --- | --- | --- |
| [R12Map](app/R12Map.html) · [PNG](app/R12Map.png) | Settings | **context** | Any | Where everything goes: 33 stops become 19 (the map of where every setting goes; read it, the pages are on the other Settings boards) |
| [R12You](app/R12You.html) · [PNG](app/R12You.png) | Settings | **picked** | Web | One list, User and Chapter (picked): an officer, on Notifications |
| [R12Member](app/R12Member.html) · [PNG](app/R12Member.png) | Settings | **picked** | Web | A member: only the five pages under User |
| [R12Chapter](app/R12Chapter.html) · [PNG](app/R12Chapter.png) | Settings | **picked** | Web | Chapter: Points and hours, one of seven pages with tabs (picked) |
| [R12Chair](app/R12Chair.html) · [PNG](app/R12Chair.png) | Settings | **picked** | Web | A committee chair: User, and only their own area under Chapter |
| [R12Search](app/R12Search.html) · [PNG](app/R12Search.png) | Settings | **picked** | Web | Search settings, typed |

**Paul's words and picks** (canvas note `s-r12-paul`)

> Paul, November 30, 1:02 PM: "call it "User" and "Chapter"? Idk if I'm a switch fan as much as u."
>
> Done on every board. The window is one list with two groups, User and Chapter, and no switch. The name under each label says whose it is: yours, and Northfield's. The switch version stays below the phones, marked not picked.
>
> Picked on the cards, 1:02 PM: "One list with both" and "Seven pages with tabs".
>
> Paul, November 30, 12:41 PM: "now to settings? this one will take some deep research and a rethink in the way we have our settings organized as well. make sure it makes sense to the user."
>
> How I read it: the lists themselves change, not only their look. The test for every page name was whether a member, a committee chair or an officer would look for it under that word.
>
> The rules these boards follow:
>
> 1. Two groups in one list, named for whose they are: User and Chapter. One window on the web. Your menu at the foot opens it at User, the chapter's name opens it at Chapter.
> 2. A page is named for what you came to change, in the words the sidebar already uses. No "Modules".
> 3. A setting about one thing stays on that thing: a conversation, a folder, a channel. Settings shows what you changed there, and Search settings finds it.
> 4. No page for one switch.
> 5. You see only what you can change. A member has five pages. A chair has those and their own area. An exec has all nineteen.
>
> Changed in #7900 by `pdcarlson`, 2026-12-14: a page is also listed for whoever can read it or holds one of its tools (a treasurer with `billing:view`, a config reader, a points chair), as today's rail did, and shows them facts, not controls (Paul's overnight go: "full exposure of all the tools that need to be exposed for the right users").
> 6. The same pages, words and order on the web and the phone.
> 7. No grey line under a row. The label says what it does and the row shows what it is set to.
>
> Earlier calls of yours that these boards keep: all of settings in one large window (November 28); two doors, yours and the chapter's (November 10); the chapter's door is the chapter's name on the web and the chapter's page on the phone (November 30); officer tools stay inside Chapter settings on their feature's page (November 12); a row shows its value and saves at once (November 20); Search settings (November 19).
>
> One earlier call these boards go against, and you picked it: one row per module becomes seven pages, each named for a place in the sidebar, with a tab for each module inside.

**What is real, and what is assumed** (canvas note `s-r12-today`)

> What is real here, and what is assumed
>
> Real, from the app's code and spec on main today:
>
> Your Settings has 7 pages: Notifications, Chat, Linked apps, Frapp Intelligence, Account, Blocked members, My invoices (hidden while dues are off).
>
> Chapter settings has 22: Chapter, Semester, Privacy, AI, Plan and billing, Logs; Roles, Pledge class, Member fields; and 13 modules (Chat, Announcements, Events, Points, Service hours, Study zones, Tasks, Polls, Meetings, Documents, Backwork, Reports, Recruitment). Events, Tasks, Polls, Documents and Backwork hold only a switch and "Who can".
>
> Four more live outside both: School and council, event types (inside New event), join links (in Directory), and connecting Google Drive (in Resources).
>
> Every row label on the Points and Recruitment boards is today's wording ("Adjustments per officer each hour", "Flag adjustments of", "Needs follow-up after", "Bids expire after", Stages, Tags, Interest form, Sign-ups, New member role). Cozy, Compact and Bubbles are the real density names.
>
> Assumed or new:
>
> Every number (10, 50, 100, 3 days, 7 days, 6 stages, 9 tags, 2 blocked) and who holds each "Who can" row.
>
> "Conversations you changed" is new. Today nothing lists what you muted.
>
> The notification rows are reworded so they need no grey line under them. "Every message" replaces "All messages", to match the word on a channel.
>
> What a recruitment chair may change is my guess. Today's rules decide it by permission.
>
> What I could not check: the test account is a plain member, so the chapter's side is read from the code, not captured. I could not open issue 5964 itself from here, so what the Settings redo has built is taken from the merged commits and the spec.
>
> Building this is not this thread's work. The Settings build belongs to the other team's epic, so these boards are yours to carry over.

**How other apps do it (Mobbin)** (canvas note `s-r12-ref`)

> How other apps do it. Mobbin study, November 30: about 55 screens and 8 flows.
>
> 1. Two sides, always labelled: yours and the organization's. Either one window with labelled groups, or two doors.
> Height, one window, three groups: https://mobbin.com/screens/702460c5-4280-4f21-9901-2a2bbd65b3d2
> Calendly, My account, Features, Admin: https://mobbin.com/screens/508fa61e-243b-4b48-85a7-b5a3ebca8387
> Quo: https://mobbin.com/screens/d7532bbc-bcb5-4a7c-93c3-e8d41f6da66e
> folk, Account, Features, Organization: https://mobbin.com/flows/fe981e6a-05ea-436b-9cab-1617530aff37
> Slack, the workspace's name holds both doors: https://mobbin.com/flows/f58f051a-5c4d-48cd-a125-87ad528ca84f
> Slack, Preferences is yours alone: https://mobbin.com/screens/e58461ed-87f9-441f-b9fa-409bf788f621
>
> 2. The organization's pages are named for the thing (Members, Roles, Billing), five to eight of them, never for how the product is built.
> Circle: https://mobbin.com/screens/154ac707-b718-45e7-b8e3-64cc929fbb37
> ElevenLabs: https://mobbin.com/screens/3edee100-e7ec-4970-935e-8ead6d794bd6
> Coda, the log and the AI page are tabs of settings: https://mobbin.com/flows/c1db6442-e898-43a8-83ed-b104c123e3e2
>
> 3. On the phone a group's settings live on the group's own page, and yours on your tab.
> WhatsApp, group permissions from the group's page: https://mobbin.com/flows/993d416b-0231-47d4-b3e2-773bdc8047f9
> WhatsApp, your tab: https://mobbin.com/screens/ecefc036-5e92-4062-afbd-ba0c1017357e
> Telegram: https://mobbin.com/screens/d1dbed8c-9d7f-410e-943f-91d0268bb2de
> GroupMe, a group's settings: https://mobbin.com/screens/958de929-72b0-4df0-81ab-c83d7efc1b39
> Microsoft Teams, Settings is a tab on the community: https://mobbin.com/screens/c4fc941e-0b30-42d6-b608-a79ae4e7fd01
>
> 4. Who may do what is written as a plain question or "Members can", with the answer on the row.
> Framer: https://mobbin.com/flows/5517219b-f927-4a05-a809-8f341cef588c
> Clubhouse: https://mobbin.com/flows/09772c98-0e73-4e3b-ae9a-730a4ca9d311
> Insight Timer, "Who can post?": https://mobbin.com/screens/9086eb2a-4edc-44c3-8265-f9d08998ab83
>
> 5. A row shows what it is set to. Detail is one press in. The destructive thing is last.
> Podia, label, value, Edit: https://mobbin.com/screens/a93ae602-2cf4-44a4-8681-4df8819e0f6b
> GroupMe, yours: https://mobbin.com/screens/c3cbb499-b837-4200-89f0-a8170006a818
> Discord: https://mobbin.com/screens/52f66890-52d6-4c55-aba4-4c9ab13f7ef0
>
> 6. A search field over the list when it is long.
> Braintrust: https://mobbin.com/screens/0df5a2ce-0066-4d12-9288-96b029d29a3e
>
> Where these boards differ from the study: most of these apps keep one grey line under a group of rows. Your rule is none, so the labels carry it. And no app I found merges its own modules the way the seven feature pages do; that part is my reasoning, not a convention.

**Where it is weak** (canvas note `s-r12-unsure`)

> Where this pass is weak
>
> Thirteen module pages into seven (picked) reverses your one row per module call, and the other team has just built those thirteen pages in the new row shape. The tabs keep each module's page whole, so it is a regrouping more than a rebuild, but it is still work on something freshly finished.
>
> Some merges are judgment. Study zones could sit under Calendar. Polls could stay its own page. Reports and Privacy share a page mostly because neither earns one.
>
> Officer tools still open from Settings (your November 12 call). A treasurer goes to Settings to read the ledger, which is not a setting. The third way in, Settings in a place's three dots, softens it and is my proposal, not drawn.
>
> For a member the window is mostly empty: five pages, three or four rows each. A smaller window for a member would fit better and would break "one window".
>
> One list is nineteen rows for an exec. It fits the window without scrolling, with thin lines between the clusters instead of four more labels. A chapter that turns Dues on adds a row.
>
> "User" is the word software uses about people more than a word people use about themselves. It pairs cleanly with Chapter, so I drew it as you said; "You" was my first pick.
>
> Under Chapter a chair has a single row.
>
> The phone keeps two lists, one from Profile and one from the chapter's page, where the web has one list.
>
> "Nudges from Frapp Intelligence" and "Sign-ups" may not say enough without a line under them.
>
> "Who can" sits on each feature's page and again under Roles and permissions: two views of one thing, as today.
>
> Not drawn: Linked apps, Account, your Frapp Intelligence page, Chapter profile, Semester, Roles and permissions, Members and invites, the other six feature pages, Logs, Reports and data, the list behind "Conversations you changed", a search with no results, an unsaved change, light mode.

### Settings on the phone: yours from Profile, the chapter's from the chapter's page

| Board | Screen family | Status | Platform | What it shows |
| --- | --- | --- | --- | --- |
| [R12Phones](app/R12Phones.html) · [PNG](app/R12Phones.png) | Settings | **picked** | Phone | Settings on the phone: two lists, the same pages |

### Round 13: Recruitment, a study with no drawings (November 30). What it does today, how other apps run a pipeline of people, and the six questions that decide its shape. Nothing here is a design.

| Board | Screen family | Status | Platform | What it shows |
| --- | --- | --- | --- | --- |
| [R13Study](app/R13Study.html) · [PNG](app/R13Study.png) | Recruitment | **context** | Any | Recruitment, a study: today, other apps, and what decides the shape (a study with no drawings; read it for why Recruitment is shaped the way it is) |

**Paul's words and picks** (canvas note `s-r13-paul`)

> Paul, November 30, 1:13 PM: "Settings good. Not sure how recruitment will need to be shaped yet, so idk"
>
> Picked on the card, 1:13 PM: "Study Recruitment, draw nothing".
>
> How I read it: you want to see the ground before deciding, so this is one page of facts and questions. No screen is drawn, and none will be until you say how it should be shaped.
>
> Questions 1, 2 and 3 are on cards in the thread. Each has a "Not sure yet" answer.

**What is real, and what is assumed** (canvas note `s-r13-today`)

> Where the first column comes from.
>
> Real: what Recruitment does today is read from the app's own spec and code as merged on November 30, on web and phone. Winston built it in three parts this month, under the recruitment epic you approved on November 23.
>
> Real: the use numbers are counts from staging on November 30. I read counts only, no names, notes or words.
>
> Real: "about three prospects for each member" and "enter names at night so the committee can talk in the morning" come from the chapter's recruitment meeting of November 19.
>
> Assumed: every other number. They are the spec's picture of a busy chapter, to confirm with the council.
>
> Not shown: a capture of today's screen. With three prospects on staging it would show almost nothing, and they are real people.
>
> Corrected November 30, 1:50 PM: the first column listed the sign-up form as planned. It is built (November 24), and the board now says so.

**How other apps do it (Mobbin)** (canvas note `s-r13-ref`)

> How other apps do it. Mobbin study, November 30: 15 screens and 4 flows.
>
> 1. Board and list of the same people
> Homerun: https://mobbin.com/screens/80dfe542-7c1b-4303-a449-b4f465d615fe
> Deputy, stages as tabs with counts: https://mobbin.com/screens/3bcf9259-a363-4744-bbb1-a464e3b17b82
> Wrangle: https://mobbin.com/screens/217f6b20-a73f-4dd5-a932-86813c26f73d
> Twenty: https://mobbin.com/screens/b4ca148d-0555-4928-877c-8f2ee3115856
> Wellfound: https://mobbin.com/screens/53577255-3be2-4b57-8be6-a97a6810cad2
>
> 2. A card says very little
> Juicebox: https://mobbin.com/screens/0c03339a-adfd-4ceb-81c2-d55c869b320f
>
> 3. A person's page is one timeline
> HubSpot: https://mobbin.com/screens/344a79cd-4663-471c-b710-dd920abd0718
> Outseta: https://mobbin.com/screens/236c0fe5-1da4-47f2-9d30-50c4f6499594
> Salesforce: https://mobbin.com/screens/68810f1d-68e6-4a93-9257-1f654ad00356
> Attio: https://mobbin.com/screens/f5a0eb36-47fe-4f4d-9bd6-d4d1b11a8ef5
> Zoho CRM: https://mobbin.com/screens/e1a5b857-6011-49b4-87a8-5e8f0ae53cf2
> Calendly: https://mobbin.com/screens/1550336d-24c8-42f6-9403-94bfdb342316
>
> 4. One button for the next stage, a quieter no
> Workable, moving a candidate: https://mobbin.com/flows/01e4df7f-92af-42e2-a127-e9cc20c6d229
> Remote: https://mobbin.com/flows/67e27c61-b27c-4619-9ad8-b49ea8183bd6
> Wellfound: https://mobbin.com/flows/b9352bc9-9039-471b-af6e-307a15f75353
>
> 5. Opinions on the person, apart from the stage
> Workable, a candidate's page: https://mobbin.com/flows/97cb8a79-3512-465d-a2b6-6c9d3e9fef7a
>
> 6. On a phone
> Attio, columns swiped sideways: https://mobbin.com/screens/a84efb46-b3c6-45c2-a707-edfdf6654ab7
> Jira, chips over a list: https://mobbin.com/screens/af81eee3-c1ca-488b-921f-6ac2f6645e4f
> Mesh, note, contact, remind: https://mobbin.com/screens/704aafd7-ad60-4b22-9629-790d900be828
>
> 7. Fraternity tools, from their own pages and store listings
> ChapterBuilder, as one fraternity describes it: https://sigmapi.org/features/how-chapterbuilder-is-changing-chapter-recruitment/
> PNMPulse: https://sourceforge.net/software/product/PNMPulse
> Greek Connect: https://apps.apple.com/us/app/id1576086717

**Where it is weak** (canvas note `s-r13-unsure`)

> Where this study is thin.
>
> 1. The fraternity tools are known only from what they say about themselves. I did not use one, and Mobbin has none of them.
>
> 2. Hiring apps are the nearest thing Mobbin has, and hiring is not rush. A company decides with a few reviewers. A chapter decides with everyone in a room.
>
> 3. Nobody has run a rush on what is built. Three prospects on staging say nothing about what works at 60.
>
> 4. The numbers for a busy chapter are assumed.
>
> 5. I leaned on every question, and my leans come from other apps, not from watching your chapter rush. You have run one. Where my lean reads wrong to you, yours wins.
>
> 6. The council's side and the prospect's own side are a second product inside this one. This page lists them and does not study them.

### Round 14: Recruitment, built and planned (November 30). What is built, redrawn in the new look. Then what is planned and not built yet: the vote in the room, prospects on an event's attendance and the council's side. First pass. What a member sees first is still open, so both views are drawn and neither is chosen.

| Board | Screen family | Status | Platform | What it shows |
| --- | --- | --- | --- | --- |
| [R14Board](app/R14Board.html) · [PNG](app/R14Board.png) | Recruitment | **picked** | Web | The chair's board: six stages, closed prospects behind a link |
| [R14List](app/R14List.html) · [PNG](app/R14List.png) | Recruitment | **picked** | Web | The list: giving today's sign-ups to recruiters (giving many at once is planned) |
| [R14Prospect](app/R14Prospect.html) · [PNG](app/R14Prospect.png) | Recruitment | **picked** | Web | A member's own prospects, one opened beside the list |
| [R14Summary](app/R14Summary.html) · [PNG](app/R14Summary.png) | Recruitment | **picked** | Web | The summary |
| [R14Signups](app/R14Signups.html) · [PNG](app/R14Signups.png) | Recruitment | **picked** | Web | Sign-ups: the form, its codes and today's names in one view |

**Paul's words and picks** (canvas note `s-r14-paul`)

> Paul, November 30, 1:27 PM, picked on three cards.
>
> "Also what is planned", for how far the drawings go. This round draws what is built in the new look and, ahead of Winston's build, the vote in the room, prospects on an event's attendance and the council's side.
>
> "Both ways", for how the chapter decides. A member rates and votes on a prospect any time (right column of the prospect board). The chair can also run a vote in the room, one name at a time on every phone (the vote board and the fourth phone).
>
> "Not sure yet", for what a member sees first. Nothing here chooses. The member's list has a switch, Yours and Everyone, and the chair's board is its own view. Which one opens first is yours to call when you are ready. I will not ask again until you raise it.
>
> Kept from earlier picks: on the phone Recruitment lives on the chapter's page (11:50 AM), a status is a symbol, one main button, no loud button for a rare action, a main action is greyed until it can be used.
>
> Paul, 1:54 PM, three more cards and a note.
>
> "Leave it under More", for where Recruitment lives on the web. And in your words: "I think directory should also move into more on web". Done on every web board on this canvas, not only these: the sidebar is Messages, Calendar, Resources and More. More holds Directory and Recruitment and is lit while one of them is open. The first board shows it open.
>
> "Only how many have voted", for what the room sees during a vote. As drawn.
>
> "Loose ends first", for what comes next. I read that as Recruitment being good for now.

**What is real, and what is assumed** (canvas note `s-r14-today`)

> What is real here, and what is assumed
>
> Built today, from the app's spec and code on main, November 30: the board, the list, the summary, a prospect's page (stage, owner, follow-up, bid, rating, vote, tags, notes, logged contacts), and the sign-up form with its link and codes. A confirmed bid emails an invite to join.
>
> Correction to round 13: the study listed the sign-up form as planned. It is built (November 24). The study board is fixed.
>
> Planned and not built, drawn ahead of Winston's build: giving many prospects to recruiters at once, the vote in the room, prospects on an event's attendance, the council's side. Where the plan has its own words I kept them: Yes, No and Abstain; anonymous; the chair opens it on Bid ready prospects; a vote that passes does not extend the bid by itself; the council sees interest as counts, not which chapters.
>
> Not drawn: eligibility beyond its symbol, what the prospect sees after signing up, bid day. The prospect's side from bid to joining goes with onboarding.
>
> The before board: the test account's role cannot open Recruitment on staging, so the capture is one sentence. Its seven findings come from the spec and code, not from a screen I looked at.
>
> Assumed numbers: 64 open prospects, 8 recruiters, 47 members, 31 sign-ups at one table, a council with 412 students. Staging has 3 prospects and no rush has run on it. Every person and date on these boards is made up. The chapter is Northfield.

**How other apps do it (Mobbin)** (canvas note `s-r14-ref`)

> How other apps do it. Mobbin, November 30, added for this round: 19 screens. The pipeline, timeline and next-stage references are on round 13's purple note.
>
> 1. Guests at an event
> Partiful, search and a Check in button on each row: https://mobbin.com/screens/a64a9d46-6bd7-4ee7-8de3-c02d11a7bfa6
> Luma, tabs with counts, list or scan: https://mobbin.com/screens/714cff52-5dbc-4a9b-82da-fb910da4e4dc
> Meetup: https://mobbin.com/screens/2b7526ff-16f4-47c3-89a1-d2410d78c760
> Taken: prospects are a tab with a count, found by first name, one button on each row, a check when done.
>
> 2. A code to scan
> Shopify, several named links, each with its own code: https://mobbin.com/screens/f199ffad-a67f-45aa-a1e2-43b7d2514f13
> Typeform: https://mobbin.com/screens/8bab3828-75fb-406e-87fe-702175441f7e
> Zoom: https://mobbin.com/screens/99902ce3-df8a-4fd8-88fe-e73d0337cc15
> Flodesk: https://mobbin.com/screens/609ee657-1884-4cb2-9ddc-97463c0829a5
> Taken: each code has a name and its own count, and opens large.
>
> 3. A public form
> Luma, who it is for, your details, their questions, one tick, one button: https://mobbin.com/screens/1ae2e047-7101-407c-b404-fe9c279c8512
> Nike: https://mobbin.com/screens/bce5f126-2a69-4e7b-812e-5f5fd41fd772
> Taken: the chapter's name on top, one screen, one tick.
>
> 4. A live vote
> Clubhouse, votes counted, change your vote, end the poll: https://mobbin.com/screens/e1a4b640-360a-477d-9c34-85359e60de87
> Instagram: https://mobbin.com/screens/36fcf448-b74c-4977-8eda-8e66e8f7eafc
> Microsoft Teams: https://mobbin.com/screens/a8f52e8d-5403-4917-94e1-7c6e676dc7eb
> Circle: https://mobbin.com/screens/ddc32d84-fb60-4fc8-bd0b-9c05b34d64af
> Not found: any app that runs a vote on a list of people from the front of a room. That board is my own design.
>
> 5. An overview for the council
> Maze, dates on top and stage tabs with counts: https://mobbin.com/screens/faad282f-5ce4-44ea-acd0-d50b8e231f56
> Deel, counts on top, filter chips, a table: https://mobbin.com/screens/69aff800-d27f-4b29-b4dc-ee3d1e98579e
> Employment Hero: https://mobbin.com/screens/28d12727-c5e7-41b5-a885-ee14a3e91e4e
> Lyssna: https://mobbin.com/screens/8618fcfc-b609-43f5-b08a-b51c77e57cbf
> Taken: the season's dates as a strip, numbers on top, chips that filter the table.

**Where it is weak** (canvas note `s-r14-unsure`)

> Where this round is weak
>
> 1. On the web Recruitment now sits under More with Directory (your picks at 1:54 PM). More holds two things, and in rush every member opens one of them daily, two presses away. The web and the phone also differ: the phone keeps Directory, Resources and Recruitment on the chapter's page, and the web keeps Resources in the sidebar.
>
> 2. A prospect's page reads like a conversation, oldest at the top. The apps on Mobbin put the newest first. I chose the chat order because it matches the rest of Frapp. A long history then has to be scrolled.
>
> 3. No comparable app runs the vote in the room, so that board is my own design. You picked "Only how many have voted" at 1:54 PM, which is how it is drawn.
>
> 4. Closed is a link, not a column. A chair who reopens people often would miss it.
>
> 5. A board card shows one symbol, and two things can be true at once: a follow-up due and a bid waiting.
>
> 6. The council's side is one page of a larger product. Chapters, Rules and Reports are tabs with nothing drawn behind them.
>
> 7. Giving many at once, the vote, event attendance and the council page are ahead of the build. Winston has not seen these and may shape them differently.
>
> 8. The prospect's sign-up page is drawn after the email check. The check itself and the page to withdraw are not drawn.
>
> 9. Not drawn: light mode, a chapter with no prospects yet, the board in a small window, a prospect with a bid out, a closed prospect, the chair's board on the phone.
>
> 10. What a member sees first is still open, so neither view is tuned as a home.

### Planned and not built yet, drawn ahead of Winston's build

| Board | Screen family | Status | Platform | What it shows |
| --- | --- | --- | --- | --- |
| [R14Vote](app/R14Vote.html) · [PNG](app/R14Vote.png) | Recruitment | **planned** | Web | The vote in the room, on the chair's screen (planned) (drawn ahead of the build; build it only when its feature is built) |
| [R14Attend](app/R14Attend.html) · [PNG](app/R14Attend.png) | Recruitment | **planned** | Web | Prospects on an event's attendance (planned) (drawn ahead of the build; build it only when its feature is built) |
| [R14Council](app/R14Council.html) · [PNG](app/R14Council.png) | Recruitment | **planned** | Web | The council's side: every student in recruitment (planned) (drawn ahead of the build; build it only when its feature is built) |

### Recruitment on the phone, from the chapter's page

| Board | Screen family | Status | Platform | What it shows |
| --- | --- | --- | --- | --- |
| [R14Phones](app/R14Phones.html) · [PNG](app/R14Phones.png) | Recruitment | **picked** | Phone | Recruitment on the phone |

### Round 15: the loose ends (November 30). Every state the earlier notes named as not drawn, one screen at a time: a list first, then a sheet for each screen with its phones. Then empty states and light mode. You picked "Loose ends first" at 1:54 PM.

| Board | Screen family | Status | Platform | What it shows |
| --- | --- | --- | --- | --- |
| [R15List](app/R15List.html) · [PNG](app/R15List.png) | Every screen | **context** | Any | The loose ends, listed by screen (the index of the loose-ends pass; each state is drawn on its own sheet) |

**Paul's words and picks** (canvas note `s-r15-paul`)

> Paul, November 30, 1:54 PM, picked on the card: "Loose ends first".
>
> The card said: I draw the undrawn states on the screens you called good, then empty states and light mode, before onboarding.
>
> How I read it: Recruitment is good for now, and onboarding still comes last.
>
> The list is every "not drawn" line from the orange notes on this canvas, sorted by screen. About sixty go in this pass. A few are left for the build because they follow a pattern already drawn, and two wait for onboarding. Tell me if any of those should be drawn, or if anything on the list should be dropped.

**Where it is weak** (canvas note `s-r15-unsure`)

> Where this pass is weak
>
> 1. It is wide. Sixty states in one pass means each gets one drawing, not a round of its own. A state that turns out to matter can get its own round after.
>
> 2. The sheets show each state alone, as the pane or dialog it lives in, not inside the whole window. That keeps the pass readable, and it hides how a state sits beside chat.
>
> 3. Phones are drawn where the phone differs. Where a state is the same list or dialog at phone width, it is not drawn twice.
>
> 4. Light mode comes last, so every sheet before it is dark only.

### Calendar, events and tasks: the missing states

| Board | Screen family | Status | Platform | What it shows |
| --- | --- | --- | --- | --- |
| [R15Calendar](app/R15Calendar.html) · [PNG](app/R15Calendar.png) | Calendar, events and tasks | **picked** | Web and phone | Calendar: new event, new task, repeats, finding a name, off a task, asking to be excused |

**What is real, and what is assumed** (canvas note `s-r15-cal-today`)

> What is real here
>
> The fields are the ones the app stores today: an event has a name, a type, a start and end, a place, who is invited (everyone, roles or people), whether it is required, points, details and a repeat. A task has people, a due date, a repeat, proof (None, Photo or Link), points and details.
>
> Behind "More options" on an event: tentative, show on the calendar only, links and files. I kept them off the first view because the form already felt long.
>
> Asking to be excused exists today: a member writes a reason and the organizer approves or declines. Round 3 drew the organizer's side.
>
> People, dates and the event are made up.

**How other apps do it (Mobbin)** (canvas note `s-r15-cal-ref`)

> How other apps do it. Mobbin, November 30: 15 screens.
>
> 1. A new event
> Nextdoor, the name large and first, start and end as a date and a time: https://mobbin.com/screens/34c4294a-d515-4248-bedb-0f5450e985c9
> WhatsApp, short rows, Cancel and Send on top: https://mobbin.com/screens/c7df3b97-12ee-425c-ba4d-26f949d70d1d
> Lex, name, details, then one line for when: https://mobbin.com/screens/9ca2c5ff-a79c-4fe3-af4d-ee39404baeb4
> Microsoft Teams, a row each for people, when, repeat and place: https://mobbin.com/screens/5ea1e5bf-a94d-48e1-8dd0-e38be2a20bb5
> Dialpad, "Do not repeat" as one picker in the form: https://mobbin.com/screens/24c63e25-1e6d-4dea-a01f-e830432e2bcd
> Taken: the name first and large, when as date and times on one line, repeat as one picker, Cancel and the main button on top.
>
> 2. A repeat
> Amie, every 1 week, a chip for each day, ends never: https://mobbin.com/screens/1d81aebb-00b2-41ef-91af-d0231a8506be
> Plane, the schedule as chips inside the new item: https://mobbin.com/screens/6f14f6b7-059c-4985-9f17-62331b2a9453
> 7shifts, "One-time (Does not repeat)" as the first choice: https://mobbin.com/screens/342dd587-9613-4ab4-987d-22c500e7b0e6
> Jobber: https://mobbin.com/screens/e43cb3b3-a612-4f96-a283-d1139b7e6c5f
> Taken: Amie's small panel, with the days written out.

**Where it is weak** (canvas note `s-r15-cal-unsure`)

> Where this sheet is weak
>
> 1. The event form shows nine things at once. You have said the app feels overwhelming. A shorter first view (name, when, who) with the rest behind "More options" is the alternative. I kept place, required and points up because most events set them.
>
> 2. Days written out make the repeat panel three rows of chips. Short day names would fit one row and break your no-abbreviations rule.
>
> 3. On the phone each row opens its own picker, and those pickers are not drawn.
>
> Answered in #7976 by pdcarlson, 2026-12-14: every row is either a pick row, whose value opens a bubble right under it (people search, day and time, a short menu, Repeats' menu growing into Custom), or a type row typed in place. The row's name never shrinks; a value that does not fit moves under the name.
>
> 4. Taking someone off a task does not ask first. It is undone by adding them back, so I left out the question. Their proof, if they sent one, would go with it.
>
> 5. Editing is "this same form" and is not drawn filled in.

### Messages and chat: the missing states

| Board | Screen family | Status | Platform | What it shows |
| --- | --- | --- | --- | --- |
| [R15Messages](app/R15Messages.html) · [PNG](app/R15Messages.png) | Messages and chat | **picked** | Web and phone | Messages: your own message, search, pinned, details, new channel, new message, a photo, send later |

**What is real, and what is assumed** (canvas note `s-r15-msg-today`)

> What is real here
>
> Read from the app's own spec on main today, not from staging.
>
> A member can edit and delete their own messages. An edited message is marked, and a deleted one keeps its place in the conversation. Officers who manage channels can delete anyone's message and are the ones who pin.
>
> A channel has a name, a description, a category, who can see it and who can post in it. A channel where only some roles post is what the app calls read-only, and anyone who reads it can still reply in a thread.
>
> A group conversation holds up to ten people, and people cannot be added after it starts. A name typed into a new message finds the conversation you already have first.
>
> Send later exists today, on a split send button. A line above the box counts what is waiting and opens the list, and a message that could not send stays there with why.
>
> One gap in the app today: the web's pinned list only shows pins from the part of the conversation already loaded. The phone shows all of them. The drawing shows all of them.
>
> People, messages, dates and counts are made up.

**How other apps do it (Mobbin)** (canvas note `s-r15-msg-ref`)

> How other apps do it. Mobbin, November 30: 24 screens.
>
> 1. Search inside a conversation
> Slack, the box offers "in this channel" as a chip: https://mobbin.com/screens/a76efa2c-9d1b-4a6a-81c6-68997794a92c
> Microsoft Teams, From and Date as filters, the match highlighted: https://mobbin.com/screens/fc9646cb-d761-4914-9fb2-7640c8055fae
> Whop, a count of results: https://mobbin.com/screens/021acfd1-2648-4390-973d-6f9fea2aa9fe
> Telegram: https://mobbin.com/screens/213d237a-5089-4c4d-b63c-1f35c076ea9d
> Taken: the scope as a chip you can remove, two filters, the match lit, a count.
>
> 2. The pinned list
> Whop, a pane beside the conversation: https://mobbin.com/screens/131fc96a-b6fb-4a9e-b994-8441d04d67bb
> hilos, the same, and the message marked in the stream: https://mobbin.com/screens/e45b43bb-c5a0-422d-8e8e-4b83c0602e9d
> Discord, a line in the conversation when something is pinned: https://mobbin.com/screens/782279a1-8da8-4043-af4d-5c7a8514a104
> Taken: a pane beside, each pin as the whole message with who pinned it.
>
> 3. A new channel
> Zoom, name, private or public, people, the rest folded: https://mobbin.com/screens/d586217d-0367-41f6-8024-c141f3f6e975
> Discord, a name and one switch: https://mobbin.com/screens/1634f527-7c52-4dcd-95f4-8b20ccd4d9c7
> Dialpad, name, an optional description, a switch: https://mobbin.com/screens/ed892174-80b7-414e-a59f-ae215d1b81eb
> Taken: a short dialog, name first, the description optional.
>
> 4. Send later
> Slack, a few ready times and "Custom time": https://mobbin.com/screens/e4c95ccf-5b2f-4acb-872b-a9f6e5caa881
> Dialpad, a small dialog with a day and a time: https://mobbin.com/screens/9b81f4cd-5fc6-4c2a-a83d-9ad7a065635c
> Telegram: https://mobbin.com/screens/b5948d6a-c867-413f-9430-340b444fca37
> Taken: three ready times, then pick your own.
>
> 5. Editing your own message
> Messenger, a strip over the box that says "Edit message", a check to save: https://mobbin.com/screens/848c8448-6865-406b-a7f0-1fa156d4c644
> Fanatics Live, the same: https://mobbin.com/screens/6d7574fb-1ae4-4bd9-857c-e8170f63754c
> Apple Messages edits inside the bubble: https://mobbin.com/screens/f9bbc7ed-4922-4276-bf7f-b3ca7377450d
> Taken: the strip over the box, because it works the same on the web and the phone.
>
> 6. A photo opened large
> Meetup, "2 / 11", arrows, Download on top: https://mobbin.com/screens/7b251dec-16e0-49e5-8e1d-7cf33a3426dc
> Telegram, who sent it on top: https://mobbin.com/screens/dc734112-61e8-4094-a2f8-c51458fafc83
> WhatsApp, a reply box under the photo: https://mobbin.com/screens/a6525b2c-b6ff-4b1e-b47f-3ca9318742ed
> Taken: who and when, which one of how many, arrows. Not taken: replying from the viewer.

**Where it is weak** (canvas note `s-r15-msg-unsure`)

> Where this sheet is weak
>
> 1. Delete on your own message is two presses away, inside More, so the menu keeps the shape it has on anyone else's message. Slack puts Delete on the first menu, last. If you delete often, it belongs there.
>
> 2. Editing happens in the box at the bottom, not on the message itself. Slack and Discord edit on the message on the web. I chose the box so the web and the phone work the same. What you were halfway through writing has to be set aside and come back, and that is not drawn.
>
> 3. On the phone, Search, Pinned and Members sit behind the channel's name. That is two presses to search, and a name is an easy door to miss. It is the same doubt as the chapter's name in the shell.
>
> 4. A group conversation cannot take new people, because the app does not allow it today. Most chat apps do. Allowing it is a change to how the app works, not a drawing.
>
> 5. The new channel dialog leaves out the rarer settings the app has (always formal, the chapter's default channel). They would sit in editing a channel, which is this dialog again and is not drawn.
>
> 6. The photo viewer has no zoom buttons, no video and no reply.
>
> 7. Not drawn: the From and Date pickers in search, "Pick a day and time", a search with nothing found (it comes with empty states), and the emoji and GIF pickers, which the list leaves out.
>
> 8. Thirteen states on one sheet. Each got one drawing.

### Meetings and minutes: the missing states

| Board | Screen family | Status | Platform | What it shows |
| --- | --- | --- | --- | --- |
| [R15Meetings](app/R15Meetings.html) · [PNG](app/R15Meetings.png) | Meetings and minutes | **picked** | Web and phone | Meetings: no minutes yet, writing by hand, editing, the transcript, the card in a channel, the agenda |

**What is real, and what is assumed** (canvas note `s-r15-mtg-today`)

> What is real here
>
> Read from the app's own spec on main today, not from staging.
>
> A member who cannot open minutes that are still a draft sees "Draft" (12-15: was "Not posted yet", renamed by the naming principle) and can ask for them once. That pings whoever is writing them. It is built.
>
> Minutes come four ways today: drafted from typed notes, from a recording uploaded on the web, from a recording made on the phone, or written by hand. Posting asks nothing first and tells everyone the meeting invited.
>
> Posted minutes can be edited, from the three dots. The transcript is its own page. A voice is "Speaker 2" until an officer names it by hand, and nothing about a voice is kept between meetings. The audio is deleted when the minutes post. The transcript stays.
>
> A link to minutes dropped in a channel never carries their words, because a channel can hold people the meeting did not invite.
>
> An agenda belongs to one meeting, up to 30 short lines. People who can edit the event add, order and remove lines on its page. Under it, Suggested offers what earlier minutes tabled or sent on, then a few ideas.
>
> One difference from today: the app offers a tabled matter under Suggested and waits for a press. Round 7 drew tabled matters as already on the next agenda, and this sheet keeps that.
>
> People, wording and numbers are made up.

**How other apps do it (Mobbin)** (canvas note `s-r15-mtg-ref`)

> How other apps do it. Mobbin, November 30: 12 screens.
>
> 1. A transcript
> Amie, a time, who spoke, then the words, "Speaker 2" for a voice with no name: https://mobbin.com/screens/c660e4c0-f122-428b-949d-8980d57b4527
> Fireflies, a find box on top, the speaker's name opens a small menu: https://mobbin.com/screens/8811b213-0e9a-42a7-b078-ef73eb6275da
> Grain, search the transcript: https://mobbin.com/screens/f1457763-0ec7-41e2-9327-f522249c9d90
> Lightfield: https://mobbin.com/screens/e19e1501-342e-4929-b079-2af68df911ff
> Taken: time, speaker, words, a search box on top, a voice without a name as a small menu.
> Not taken: playing the audio beside it. The app deletes the audio when minutes post.
>
> 2. An agenda
> 15Five, a list of points, who added each, "Add another talking point" as the last line: https://mobbin.com/screens/f399341d-6357-40e4-bcf2-4e64e5d20e21
> Aboard, "New topic" as a button: https://mobbin.com/screens/807f3148-2ba7-435b-aeb6-151d816b8088
> Coda, a plain numbered list: https://mobbin.com/screens/ad47cd22-19a9-4a31-aed5-765d965d86e0
> Tana, ideas for the agenda offered in a box beside it: https://mobbin.com/screens/26f8aad9-9550-48d9-ac73-861a7795579f
> Taken: who added each line, adding as the list's last line, ideas kept apart from the agenda itself.
>
> 3. A meeting with no notes yet
> Amie, an empty tab with one grey line where you would write: https://mobbin.com/screens/b2b306a1-09af-4b4b-99b2-6c31be5fc330
> Zoom, a blank page and three ways to start under it: https://mobbin.com/screens/66530ce6-2a28-4743-a1a2-417e347c77a2
> Aboard: https://mobbin.com/screens/5584704c-1ad0-47b6-af20-1491a7ddb6b6
> Hotjar: https://mobbin.com/screens/c78b2ed3-4824-47ae-9c6f-41a57bde826f
> Taken: one box to write in and the other ways to start beside it, with no drawing or pep talk.

**Where it is weak** (canvas note `s-r15-mtg-unsure`)

> Where this sheet is weak
>
> 1. The same minutes have two shapes: four tabs to read, one page to write. Someone reading Notes and pressing Edit lands on a page that looks different. Editing inside the tab you are on is the alternative, and it means hopping tabs to write a whole set.
>
> 2. Writing by hand as rows and pickers is heavier than a blank page. The hand-written minutes on staging are short, 470 to 3,400 characters. A plain page with headings may suit a secretary better.
>
> 3. Saving an edit to posted minutes tells nobody. That is my choice, not yours. If the wording of a decision changes, people who read the first version do not find out. Telling them only when a decision or task changes is the alternative.
>
> 4. The card in a channel is a plain link with a name and a day. It protects people the meeting did not invite, and it gives nobody a reason to open it.
>
> 5. The transcript cannot be checked by ear after posting, because the audio is gone by then. Naming a voice is not drawn opened.
>
> 6. Suggested puts a second list under the agenda. On the phone it sits below the fold.
>
> 7. Not drawn: uploading a recording on the web, the drafting steps on the web (round 7 drew them on the phone), a Standards meeting (by hand only, never recorded), deleting minutes, and Tabled, Announcements and Discussion opened in the editor.

### Directory: the missing states

| Board | Screen family | Status | Platform | What it shows |
| --- | --- | --- | --- | --- |
| [R15Directory](app/R15Directory.html) · [PNG](app/R15Directory.png) | Directory | **picked** | Web and phone | Directory: filters, nothing found, pending members and invites, an alumnus, removing a member |

**Paul's words and picks** (canvas note `s-r15-dir-pick`)

> Paul, November 30, 2:38 PM, picked on the card: "In Directory, as an Invited list".
>
> The card asked where officers see who was invited and has not joined yet. The option said: a third list beside Actives and Alumni, only for people who can invite. Chapter settings keeps a link to it.
>
> What it changes: the sheet stands as drawn. The Members and invites page in Chapter settings no longer keeps its own waiting list. I redraw that page with the link when the Settings sheet of this pass is drawn.

**What is real, and what is assumed** (canvas note `s-r15-dir-today`)

> What is real here
>
> Read from the app's own spec on main today, not from staging.
>
> Search already looks at name, email and the chapter's own fields, and a name looks through actives and alumni at once.
>
> The filters that exist: role (typed to find one, "No base role" first for the people who give roles), pledge class, graduating year, status (Active has finished setting up, Pending has not), and for officers the phone app (Any, Notifications on, Not reachable, Web only). Groups exist as a filter too. You picked to leave groups off, so it is not drawn.
>
> Invites exist: addresses become chips, a role is picked, a bad address turns red and holds Send, and a link per role lasts 7 days. The list shows who is waiting plus who joined or ran out in the last 14 days, and a row's menu copies the link, sends again or takes the invite back.
>
> Removing exists: only someone ranked below you, never yourself, cut off on their next request, points kept. Time out of chat exists.
>
> An alumnus holds the Alumni role and fills in their own graduating year, city and company.
>
> Assumed: 47 actives, 212 alumni, every name and address, and the numbers on each chip.

**How other apps do it (Mobbin)** (canvas note `s-r15-dir-ref`)

> How other apps do it. Mobbin, November 30: 13 screens.
>
> 1. Who has not joined yet
> Slack, a Pending tab, Resend and Revoke on the row: https://mobbin.com/screens/021cbd0f-98e0-4a73-84c6-ef1a335747f2
> Midday, Members beside Pending Invitations, three dots per row: https://mobbin.com/screens/478a5a79-2f93-4be7-b3aa-71b0bbff3473
> Krea AI, a status per invite, Cancel and Copy link, the invite box under the list: https://mobbin.com/screens/bb421ef5-0798-47d7-a355-95524bd944ba
> 1Password, "Waiting on user", a menu of Resend and Delete: https://mobbin.com/screens/abe40bad-1db6-416a-9412-ef8ce5f85318
> Upwork: https://mobbin.com/screens/5abf7555-7313-4a73-9319-f485694637f5
> Taken: waiting people as their own tab beside the members, the actions in the row's menu, the status as a mark on the row.
>
> 2. Filters
> Deel, one panel of groups, Reset and Show results: https://mobbin.com/screens/00000829-ab33-4d35-9d70-7107333dbb86
> Juicebox, what is applied shows as chips on top: https://mobbin.com/screens/79f087d9-0c15-431f-9ffd-42783c3bd913
> Aboard, chips apply as you pick, Add filter: https://mobbin.com/screens/52590119-0bf9-4556-9903-620efe3b54d4
> 7shifts, pickers above the list: https://mobbin.com/screens/8d650445-d9db-4a4a-a2fa-c0dcb84fce2c
> Taken: one small panel, applied as you press, and what is on shows as a chip you can take off. Not taken: Deel's Show results button, because a list of 47 can simply narrow.
>
> 3. Removing someone
> Deputy: https://mobbin.com/screens/a88043ed-bb51-4cf5-9c5f-ee050577cc3a
> Krea AI, "This cannot be undone": https://mobbin.com/screens/3c18bf1b-d244-498e-96dd-00d51cc92db8
> Bonsai: https://mobbin.com/screens/5b4cbb52-c232-4bfa-9ffd-4dafa18fa355
> Whop, "will no longer have access and will need to be reinvited": https://mobbin.com/screens/55f6ab14-1e42-437d-94b6-e0fa5c5e7de1
> Taken: the person's name in the question, one sentence on what they lose and what stays, a red button named for the act.

**Where it is weak** (canvas note `s-r15-dir-unsure`)

> Where this sheet is weak
>
> 1. Settled at 2:38 PM: the waiting list lives here, in Directory, and Chapter settings links to it.
>
> 2. The remove dialog says "what they posted stays in the record". The spec promises only that points are kept. I have not checked what happens to their messages, so that sentence is a guess until someone reads the code.
>
> 3. The filter has no Apply. On a phone with a slow connection a list that jumps on every press can feel twitchy. Done on the phone sheet only closes it.
>
> 4. Five filters in one panel is a lot for a member who only wants a pledge class. Pledge class as chips outside the panel may serve them better.
>
> 5. Search across actives and alumni shows two short lists. With 212 alumni a common name gives a long second list, and I drew only the short case.
>
> 6. Not drawn: the pledge class and graduating pickers on the phone, the time out of chat dialog, giving a role, an invite that fails to send, a member who is on leave.
>
> 7. Dark only, one drawing per state.

### Profile: the missing states

| Board | Screen family | Status | Platform | What it shows |
| --- | --- | --- | --- | --- |
| [R15Profile](app/R15Profile.html) · [PNG](app/R15Profile.png) | Profile | **picked** | Web and phone | Profile: study hours, an entry not approved, logging hours, required events, another member's points, a status with an end, the photo menu |

**What is real, and what is assumed** (canvas note `s-r15-pro-today`)

> What is real here
>
> Read from the app's own spec on main today, not from staging.
>
> Service hours: an entry has a day, hours and minutes, what you did, and proof. Proof is required when the chapter asks for it, which is the default. An officer approves it or says no with an optional comment, and you are told with their words. An entry cannot be edited. A waiting one can be withdrawn.
>
> Study: a session starts and runs on the phone only. The web lists your sessions and starts nothing. A session ends early when you leave the place or the app. There is no approval, as you ruled.
>
> Required events: the app already counts the ones that held you to them this semester, "9 of 11". Today that number opens Events.
>
> Points: someone who may adjust points adds or takes away with a reason, and the reason is required.
>
> Status: Online, Idle, Do Not Disturb or Invisible, plus one line of up to 80 characters. Do Not Disturb runs for 1 hour, 8 hours, until tomorrow or until turned off. A line clears in 30 minutes, 1 hour, 4 hours, today (the default) or when you clear it.
>
> Staging on November 30: 2 service entries, one goal of 5 service hours, no study sessions, points for 7 of 26 members. So every number and name on this sheet is assumed.

**How other apps do it (Mobbin)** (canvas note `s-r15-pro-ref`)

> How other apps do it. Mobbin, November 30: 14 screens.
>
> 1. A status with an end
> Slack, one line, then "Remove status after" with 30 minutes, 1 hour, 4 hours, Today: https://mobbin.com/screens/174ec472-ef7a-427c-969a-d6ba5bb55e18
> Campsite, ready-made lines each with its own length: https://mobbin.com/screens/ad1431c1-dfa0-4550-adba-3d9be21c35a6
> ClickUp: https://mobbin.com/screens/7339030f-2aba-4f8a-b67f-0f076f9e0ebe
> GitLab, "Clear status after" as a time: https://mobbin.com/screens/d92a24fa-f5a3-4392-b038-5a04c523b743
> Taken: one line and one choice of when it clears, in one small window. Not taken: Campsite's ready-made lines, which would be a list to keep up.
>
> 2. Changing a photo
> Clay, Upload new picture beside Delete: https://mobbin.com/screens/21999088-bc88-4ff1-915f-bd0e4cd07463
> 15Five: https://mobbin.com/screens/370abb8b-5367-4bf4-97dc-c9d97ca3ee94
> Reddit: https://mobbin.com/screens/23dcc645-f9c9-4979-9f42-1292a684e310
> Ferndesk: https://mobbin.com/screens/8add2dbd-dd7d-4b8e-a636-db045e5d260a
> Taken: two acts only, upload and remove. Most of these give the photo a whole window. A menu is enough for two rows.
>
> 3. Being told no, with a reason
> Airwallex, the reviewer types why: https://mobbin.com/screens/68f1a7f7-0e87-49a9-a9a9-6ec913167bf0
> Oyster, the request's facts above the reason: https://mobbin.com/screens/6ff73093-4225-4afa-a549-19298e447583
> Acctual, "We will notify the team of your reason": https://mobbin.com/screens/c152185e-2e8c-446f-bfbe-aa2eda311246
> Taken: the facts of the entry, then the reviewer's own words under their name. These are all the reviewer's side. I found no good capture of the other side, the person reading the no.
>
> 4. Hours toward a goal
> Strava, a weekly goal as a number and bars: https://mobbin.com/screens/1c996718-ab94-4247-85b3-80885bab44c9
> Gentler Streak, a summary on top and the sessions under it: https://mobbin.com/screens/81ddb60b-a773-448c-b64a-92cef5221268
> timespent: https://mobbin.com/screens/3fdbe7ea-0c04-4d6b-b3c6-4d42dcf44ea7
> Taken: the number first, the sessions under it. Not taken: rings and bars, which you turned down on the first Profile pass.

**Where it is weak** (canvas note `s-r15-pro-unsure`)

> Where this sheet is weak
>
> 1. Settled at 2:39 PM: required events open from the Calendar, as a filter, and Profile carries no count. The three drawings of it on this sheet are kept and marked not picked. The filter is on the sheet below.
>
> 2. "Log it again" starts a new entry from the old one. The app has no such thing today. The honest version of today is that you start from nothing.
>
> 3. Two numbers on the Hours tab bring back a little of the scoreboard you turned down. Service shows "3 of 5" because the chapter set a goal. Study shows a bare 6.5 because there is none.
>
> 4. A study row with a grey symbol says "Ended early". Whether a member reads that as a penalty I cannot tell from a drawing.
>
> 5. Adjust sits beside the number on a member's Points tab. It is a rare act with a visible button. It could go in the three dots instead.
>
> 6. The status chip grows long: "Do Not Disturb until 3:00 PM". On a narrow pane it may wrap.
>
> 7. Not drawn: cropping a photo after choosing it, a photo that is too large, the semester picker and Export on Points, the list of your own fines, a session running right now, the officer's view of someone's Hours.
>
> 8. Dark only, one drawing per state.

### Required events, as a Calendar filter

| Board | Screen family | Status | Platform | What it shows |
| --- | --- | --- | --- | --- |
| [R15Required](app/R15Required.html) · [PNG](app/R15Required.png) | Calendar, events and tasks | **picked** | Web and phone | Calendar: the Required filter, off and on, on the web and the phone |

**Paul's words and picks** (canvas note `s-r15-req-pick`)

> Paul, November 30, 2:39 PM, picked on the card: "The Calendar, as a filter".
>
> The card asked where a member's required events open from. The option read: "Profile carries no count. Calendar gets a Required filter that also shows past events with the same symbols." I had recommended Profile.
>
> What it changes: the "Required events 9 of 11" row leaves About, and the Required events page leaves Profile on the web and the phone. The Calendar gains one chip on the web and one row in the phone's filter sheet.

**What is real, and what is assumed** (canvas note `s-r15-req-today`)

> What is real here
>
> Read from the app's own spec on main, not from staging.
>
> The app already counts the required events that held you to them this semester, and today that number opens Events. An event is required by a switch on the event. The organizer takes attendance, as you picked, so every symbol here comes from the organizer: attended, excused or missed.
>
> The filter row and the phone's "Shown on Calendar" sheet are the ones you called good on November 28. Nothing in them moved. One chip and one row were added.
>
> The events and names are assumed, and match the Profile sheet above so the two can be compared.

**How other apps do it (Mobbin)** (canvas note `s-r15-req-ref`)

> How other apps do it. Mobbin, November 30: 8 screens.
>
> 1. A list of events, narrowed
> Cal.com, Upcoming and Past as two tabs over one list of bookings: https://mobbin.com/screens/f2d9ff95-23a4-4827-8233-9d0789e0091c
> Confluence, a list of days with the kinds of event ticked beside it: https://mobbin.com/screens/a93b5cc6-7abb-4bbf-8576-0603cf8d1cbd
> Apple, one line that says what is filtered, with Filter beside it: https://mobbin.com/screens/efb24f4c-8f64-43ce-a22e-f466b96ec847
> Assembly, a Filter menu over a calendar: https://mobbin.com/screens/7e64d7e5-d804-4aac-81ed-11cf2df778b9
> Taken: the filter that is on stays in sight as a chip you can clear. Not taken: Cal.com's separate Past tab. One more tab on Calendar for one filter is too much.
>
> 2. What you went to
> Waking Up, History with a filter chip and a small "Played" mark on the row: https://mobbin.com/screens/5a5148ff-fa07-423f-a52f-d8931ad2edbe
> Open, a small check under each class taken: https://mobbin.com/screens/59c4b2fa-94b6-4fa2-8ac4-17e15ac863a1
> Bloom: https://mobbin.com/screens/b2b4bbac-5fea-485d-9940-fdb41d02ce86
> Insight Timer: https://mobbin.com/screens/a0a9ebb6-2328-4180-8089-451811759eeb
> Taken: one small symbol at the end of the row. None of these show a miss, since nothing in them is required. The red symbol for missed is ours.

**Where it is weak** (canvas note `s-r15-req-unsure`)

> Where this sheet is weak
>
> 1. Time runs two ways. A schedule runs forward. With Required on, the list runs forward and then, under "Earlier this semester", backward. The other way is to keep one direction and scroll up for the past, which hides the past from anyone who does not think to scroll.
>
> 2. There is no count now, anywhere. "Did I hit my number" has no answer on one line. If you want one, it would sit beside "Earlier this semester".
>
> 3. Required with Whole chapter is not drawn. For an officer it could show how many came to each one. For a member it shows the same list as Mine.
>
> 4. "Required" and "8 event types shown" are two filters in one row that work differently, a chip and a link.
>
> 5. Month with Required on is not drawn. It would show the same symbols on the days.
>
> 6. A semester with nothing required yet is now on the empty states sheet below.
>
> 7. Dark only.

### The shell: the missing states

| Board | Screen family | Status | Platform | What it shows |
| --- | --- | --- | --- | --- |
| [R15Shell](app/R15Shell.html) · [PNG](app/R15Shell.png) | Shell | **picked** | Web and phone | The shell: search with nothing found, the bell with nothing new, the chapter's name by who you are, a narrow window, the desktop app's frame |

**What is real, and what is assumed** (canvas note `s-r15-shl-today`)

> What is real here
>
> From your picks and the app's spec, not from staging.
>
> The search window, the bell's list and the chapter's name as a button are the shell you called good at 11:40 AM. This sheet adds only what those boards left out.
>
> The menu behind the chapter's name holds Chapter settings and Switch chapter, your 11:36 AM pick. Chapter settings shows only to someone who may open it, and Switch chapter only to someone in more than one chapter. So a plain member of one chapter has nothing behind the name.
>
> The app never slides a card over the page. That is a standing rule of yours, so a narrow window cannot solve itself with an overlay.
>
> The desktop app is the web app inside its own window. Another thread is building it. I have not read what frame it built, so the two strips here are a proposal, not a record.
>
> Assumed: every name, the search words, and the widths where the columns fold (about 1,040 and 720).

**How other apps do it (Mobbin)** (canvas note `s-r15-shl-ref`)

> How other apps do it. Mobbin, November 30: 14 screens.
>
> 1. A search that finds nothing
> Navattic, one plain line that repeats the word: https://mobbin.com/screens/2ab2536f-f8d5-4bf9-acee-2193a8b14186
> Fireflies, the filters stay on top of the empty result: https://mobbin.com/screens/a8a084d0-6099-4cdd-819d-98151efa5184
> AirOps: https://mobbin.com/screens/02e4621f-9d25-4ecc-9638-b842bde28d66
> Render, with a Reset search button: https://mobbin.com/screens/0da9bd06-539f-41e1-aa94-a8c78368e69a
> Taken: the word repeated, the kinds left in place. Not taken: "try another keyword" advice, which tells people what to do.
>
> 2. Notifications with nothing in them
> Manus, the tabs stay and the list says it is empty: https://mobbin.com/screens/af819f9f-b36e-4233-a206-45a0b91d2379
> Loom, "No new notifications available": https://mobbin.com/screens/09f57966-5d7d-4855-bdd8-684ea1e92993
> Expedia, a picture and a button: https://mobbin.com/screens/86c287b0-e268-4ce6-a9f3-f43f2be47108
> Teachable, a paragraph of explanation: https://mobbin.com/screens/705ff783-5197-4daa-8fbe-6d181e6defa0
> Taken: Manus and Loom, a few words and nothing else. Not taken: the picture, the button and the paragraph.
>
> 3. A sidebar folded to icons
> Substack, an icon rail, then the list, then the conversation: https://mobbin.com/screens/7002a897-2502-459f-b439-1f139d95eb9f
> X: https://mobbin.com/screens/ab610dda-d7d4-46a5-8371-2b23d4dc650e
> Contra: https://mobbin.com/screens/32c3f657-131f-4ea3-9e23-7e8426f25041
> Strut, a panel that floats over the page, which your rule forbids: https://mobbin.com/screens/52ecf7cd-d93d-4070-a6c8-8326c6621f4e
>
> 4. A top strip in a desktop-style window
> Dialpad, back, forward and search in the top strip: https://mobbin.com/screens/d6cce7ac-4cbe-4331-8e31-1f6619d7c896
> Productboard, search in the middle of the top strip: https://mobbin.com/screens/b8561821-2e25-472e-85c4-a8fee4be1e1b
> Mobbin holds web and phone screens only, so these are browser apps that look like desktop ones. It has no capture of a real desktop window frame.

**Where it is weak** (canvas note `s-r15-shl-unsure`)

> Where this sheet is weak
>
> 1. The folded sidebar hides the channel list. In a chat app the channels are the thing people switch between most, and here they are one press away. Slack keeps the channel list and drops everything else instead. I am least sure of this drawing.
>
> 2. A menu with one row, for an officer in one chapter, is an odd thing to open. Going straight to Chapter settings on a press would be quicker, but then the same button does two different things for two people.
>
> 3. A member in one chapter gets a plain label. Most members are that member, so most people never learn the name is a door, and the day they get a role it changes under them.
>
> 4. The desktop strip costs 40 pixels of height on every screen and holds only two arrows. Slack puts search there. I left search where you picked it, in the sidebar, so it is not in two places.
>
> 5. On Windows the strip has no name or mark in it. Windows users expect one in a window's top bar.
>
> 6. "Nothing yet" for someone new adds one line of explanation, which sits close to your rule against copy that explains.
>
> 7. Not drawn: the chapter list that Switch chapter opens, no connection, a page that fails to load, the New menu for a member who can make nothing, a window between the two widths with a pane open.
>
> 8. Dark only, one drawing per state.

### Frapp Intelligence: the missing states

| Board | Screen family | Status | Platform | What it shows |
| --- | --- | --- | --- | --- |
| [R15Ask](app/R15Ask.html) · [PNG](app/R15Ask.png) | Frapp Intelligence | **picked** | Web and phone | Frapp Intelligence: the first time, a member without it, a limit, a card with something missing, editing a card, a read that fails, an empty History, deleting a conversation |

**What is real, and what is assumed** (canvas note `s-r15-ask-today`)

> What is real here
>
> Read from the app's own spec on main today.
>
> The first time: Meet Frapp Intelligence shows at a member's first use. It says what it does in three short lines, names the companies in one line that also says Continue confirms you are 18 or older, links the privacy policy, and has a prominent Continue and a quiet underlined Not now. Not answering counts as no.
>
> A member without it: with it off for the chapter, or for a member who may not use it, there is no entry anywhere and nothing says so.
>
> When it cannot answer it says which: it is off for you (with a button back to Meet Frapp Intelligence), the chapter or you reached the allowance, or "Frapp couldn't answer because of a problem on its end." with Try again. Nothing found reads "I couldn't find that in your chapter's documents, minutes or records." with Think harder. Both sentences here are the app's own.
>
> Cards: every card has Edit, and on the web the card opens in place, your pick of November 22. Today, Confirm on a task missing who or when opens the form.
>
> History is kept 90 days, your pick this morning.
>
> Assumed: the wording of the two allowance lines and of the delete dialog, and every name and question.
>
> Fixed while drawing this: the event card on the round 11 boards had its rows knocked out of place by a style I added in round 14, at 1:49 PM. It is right again on those boards.

**How other apps do it (Mobbin)** (canvas note `s-r15-ask-ref`)

> How other apps do it. Mobbin, November 30: 16 screens.
>
> 1. A limit reached
> Emergent, a line in the conversation and a button to buy more: https://mobbin.com/screens/821ee5aa-8dbc-4885-ac84-265a17a7cc9b
> Klaviyo, a usage panel with how much is used and when it ends: https://mobbin.com/screens/16a19718-2429-4873-b583-0d473e84ce94
> Intercom: https://mobbin.com/screens/a505d7df-d526-4d40-ae66-a7d1f8f96e7f
> Braintrust: https://mobbin.com/screens/79a4d9cb-9a04-4da2-b934-87b5c2228c9b
> Taken: the line sits in the conversation where the answer would be, and says when it starts again. Not taken: a meter, since a member cannot buy more.
>
> 2. An answer that failed
> Obvious, one grey line with Retry on the right: https://mobbin.com/screens/0f5a43f5-12a4-4bab-b79a-2c90f83a7ce8
> Lightfield, the steps it finished stay, then the error with Retry: https://mobbin.com/screens/99d01dcd-a6c6-4a51-8e61-b202b1fe08af
> Zoho CRM, a red box and a support address: https://mobbin.com/screens/a14af107-a391-4ad4-b84c-c0b55b0adf9d
> Perk, a plain sentence when nothing was found: https://mobbin.com/screens/dd154cd6-e461-46c9-8cb3-38f6ddbc489e
> Taken: Obvious, quiet and one button. Not taken: red.
>
> 3. Something missing before it can act
> Midday asks in a sentence and waits for a reply: https://mobbin.com/screens/45abccf4-d75d-44af-bb37-e6be055bc762
> Perplexity, a small picker over the composer, one question at a time: https://mobbin.com/screens/501351fa-f2ca-490a-93db-3bbda5d591a1
> Unify: https://mobbin.com/screens/eb0a7d62-597b-44ef-a6cc-4807476300ea
> Emergent: https://mobbin.com/screens/99a1a63e-01dc-4310-b836-f110b0fc30a3
> Not taken: all four ask questions back. Ours shows the card with what it has and an Add where a fact is missing, so there is no second round of typing.
>
> 4. Deleting a conversation
> Pi, names the chat in the sentence: https://mobbin.com/screens/789872b1-0fe9-43d0-a60e-7bb2d0522e97
> Google Gemini: https://mobbin.com/screens/8f3eb58a-4d29-49e8-b7d2-db835afd61f1
> Origin: https://mobbin.com/screens/7ed7c033-bdcb-49a3-92b9-06b7dae8dac0
> Microsoft Teams, says what is not deleted: https://mobbin.com/screens/9f46aa51-9435-44b3-afb1-2a35163180ef
> Taken: Pi's naming and Teams' line on what stays.

**Where it is weak** (canvas note `s-r15-ask-unsure`)

> Where this sheet is weak
>
> 1. The words on Meet Frapp Intelligence are legal copy. I wrote three lines so the shape could be judged. They are not the app's lines and should not be read as a proposal to change them.
>
> 2. A card with something missing shows a greyed Create event. Today the button opens the form instead. Greyed follows your rule that a main action waits for its requirement, but a greyed button gives a member nothing to press, and the two Adds are small.
>
> 3. A member without Frapp Intelligence sees a page called New with four buttons and a lot of empty space. It is honest, and it looks unfinished.
>
> 4. "You have used today's allowance" does not say how much that was or how close you were. A member meets the limit with no warning.
>
> 5. When the chapter's allowance runs out, an officer learns it the same way a member does. Nothing tells the president earlier.
>
> 6. Editing in place makes the card tall. With a long agenda it will push the composer off the bottom of the pane.
>
> 7. Not drawn: turning it off again in Settings, an answer where part could not be matched, a task card with something missing, a card that failed to create, renaming a conversation, a History with a search.
>
> 8. Dark only, one drawing per state.

### Settings: the missing pages

| Board | Screen family | Status | Platform | What it shows |
| --- | --- | --- | --- | --- |
| [R15Settings](app/R15Settings.html) · [PNG](app/R15Settings.png) | Settings | **picked** | Web and phone | Settings: Account, Linked apps, your Frapp Intelligence page, Chapter profile, Members and invites, Semester, an unsaved change, Roles and permissions, Logs, Reports and data |

**Paul's words and picks** (canvas note `s-r15-set-pick`)

> Paul, November 30, 2:56 PM, picked on the card: "Yes, one row in their settings".
>
> The card asked whether a member can delete all their Frapp Intelligence History at once. The option read: "As drawn: Delete your History sits on the member's Frapp Intelligence page in Settings and clears every conversation now."
>
> What it changes: nothing is redrawn. The red row on "Your Frapp Intelligence page" is no longer a guess.

**What is real, and what is assumed** (canvas note `s-r15-set-today`)

> What is real here
>
> Read from the app's own spec on main today, not from staging.
>
> Account: how you sign in (email, Google, Apple), with Link on one you have not added and Unlink behind the three dots while another way in is left. Then Sign out and Delete account. Deleting removes your name, email, photo and details, and keeps what you posted under "Deleted User".
>
> Linked apps: Google Calendar, Calendar apps (a link you copy) and Discord. The app already marks each with a green check, a grey circle, or red once the sign-in has ended.
>
> Chapter profile: since November 28 each field saves when you leave it, with a quiet "Saved" and no Save button. The rest are rows that open their own pages.
>
> Semester: the page to start a new one already keeps what you typed when you go back.
>
> Roles: tiers, then roles, then one switch for each permission. A switch you may not give is greyed with the reason. A role in a tier shows On or Off and can be set to "Same as the tier".
>
> Logs: newest first under day headings, 50 at a time with Show older, filtered by Kind, Person and When.
>
> Reports: Attendance, Points, Member roster and Service hours. Export asks for CSV, Excel or Copy for Google Sheets.
>
> Mine, not the app's: "Delete your History" (you confirmed it at 2:56 PM), the Draft mark on a row, and the pages as round 12 merged them (Members and invites, Reports and data).
>
> Every name, count, tier and permission label on this sheet is assumed.

**How other apps do it (Mobbin)** (canvas note `s-r15-set-ref`)

> How other apps do it. Mobbin, November 30: 12 screens.
>
> 1. Linked accounts
> Luma, a tile for each account with a check when linked and a plus when not: https://mobbin.com/screens/8634f778-63a3-472e-8d0a-357ea5e53e54
> Coda, "Sign in again" on an account whose sign-in ended: https://mobbin.com/screens/8c9b4a22-2d88-4a27-b78c-51892a141f97
> Attio: https://mobbin.com/screens/288d76c3-b7b9-4812-8304-2bd83ce4f0c4
> Wrangle, a red Disconnect on the row: https://mobbin.com/screens/f04f816b-2775-4a84-8ffd-ce8c6269f049
> Taken: a check when linked, one plain button when not, and Coda's way with an ended sign-in. Not taken: Wrangle's red button on the row's face. A rare act goes behind the three dots.
>
> 2. Roles and what they may do
> Zoho CRM, switches for one profile, grouped by part of the product: https://mobbin.com/screens/39b34795-f9a4-437e-82be-a1bace2527a5
> Teachable, roles with how many hold each: https://mobbin.com/screens/8990ea9c-0399-45f0-ab10-2b4d3bd0004c
> Remote, areas with view and edit: https://mobbin.com/screens/f7eb7a55-21fc-48f4-868d-cf8c4cd28a68
> StackAI, every role against every permission in one grid: https://mobbin.com/screens/4a80b0e2-e462-407e-8842-d0fd15510391
> Taken: Zoho's grouped switches and Teachable's counts. Not taken: StackAI's grid, which you turned down for switches on November 12.
>
> 3. A record of who changed what
> Discord, one sentence for each entry, filtered by person and by action: https://mobbin.com/screens/335d4d28-4d0f-48b8-bdda-43386205bfb0
> PlanetScale, a filter added by actor: https://mobbin.com/screens/eaf5cae5-3c85-4468-9cc1-87a78f8df057
> Cloudflare: https://mobbin.com/screens/fa5520ff-fda8-435f-b65b-bf910991fab4
> Fibery: https://mobbin.com/screens/96626867-28de-4fa1-b7ec-4fb2d2e4510c
> Taken: Discord's sentence. Not taken: tables with codes and addresses, which are for engineers.

**Where it is weak** (canvas note `s-r15-set-unsure`)

> Where this sheet is weak
>
> 1. The words on "Delete your account?" are a placeholder. They are about deleting data, so they are yours to set. One press on the red button deletes. I did not check what today's confirmation says.
>
> 2. Settled at 2:56 PM: "Delete your History" stays as drawn. What its confirmation says is not drawn. It would follow "Delete this conversation?" on the Frapp Intelligence sheet.
>
> 3. Roles and permissions is the longest page in Settings. Three tiers with some of their roles is already 14 rows, and "4 more" hides roles behind a press.
>
> 4. A role set apart from its tier is told only by the colour of its value. Colour alone is weak. Hover could add "Set for this role".
>
> 5. "Draft" on the Semester row is a word, not a symbol. I kept it a word on purpose, as I told you this morning.
>
> 6. Logs filters differently on the web (one Filter button) and the phone (three chips). That is how the app has it today.
>
> 7. Another team is building Settings now under issue 5964. Several of these pages rework what they just built.
>
> 8. Not drawn: Plan and billing, the other six feature pages, Blocked members, "Conversations you changed", confirming a presidency transfer, deleting a tier or a role, what is behind Join link, and the phone's Chapter profile, Semester and Reports.
>
> 9. Dark only.

### Recruitment: the missing states

| Board | Screen family | Status | Platform | What it shows |
| --- | --- | --- | --- | --- |
| [R15Recruit](app/R15Recruit.html) · [PNG](app/R15Recruit.png) | Recruitment | **picked** | Web and phone | Recruitment: a bid out, waiting to confirm, accepted, expired, rescinding, closing with a reason, the closed list, the chair's phone board, the email check, the page to withdraw |

**Paul's words and picks** (canvas note `s-r15-rec-pick`)

> Paul, November 30, 2:56 PM, picked on the card: "Only the chair sees the count".
>
> The card asked what members see after a bid vote closes. The option read: "Members see that the chapter voted to extend a bid, or not. The chair sees the numbers. I redraw the line in the prospect's thread."
>
> What it changes: the line in a prospect's thread reads "The chapter voted to extend a bid" for a member, with no numbers. The chair sees the same line with the yes and no beside it and a small lock. Both are the first two tiles, and the chair's phone has the lock too.

**What is real, and what is assumed** (canvas note `s-r15-rec-today`)

> What is real here
>
> Read from the app's own spec on main today. The test account still cannot open Recruitment on staging, so nothing here is from staging.
>
> Bids: a bid is none, extended, accepted, declined, expired or rescinded. Extending opens it for the chapter's bid days. Recording a yes waits, as "Waiting to confirm", until the prospect confirms with one press from an email or a chair confirms for them. Confirming sends the invite to join with the new member role. Rescinding takes a reason of up to 200 characters. A bid past its day expires by itself.
>
> Closing: a member picks one of four reasons, the four in the dialog. Three more are set by the app: Accepted elsewhere, Withdrew, Deleted their information.
>
> The sign-up page asks for the email first and sends a six digit code. Nothing else on the form appears until the code is in.
>
> The page to withdraw opens from a link in every confirmation email. It offers one choice of two, then a confirmation. Someone who deletes everything is renamed "Withdrawn prospect" on the chapter's side.
>
> The prospect's page to confirm a bid reads "Recorded by ..., waiting to be confirmed" with "Confirm I accepted". Opening it confirms nothing.
>
> Counts: today one permission, "See how many votes a prospect has and their average rating", shows or hides a prospect's counts, and the seeded Member role holds it. The vote in the room is planned, not built, so its line in the thread is new.
>
> Mine, not the app's: the strip where the follow-up strip was, one main button that records the answer, Reopen, Closed as a list with reason chips, and the chair's board on the phone as one stage at a time.
>
> Every name, date and number is assumed, and matches the round 14 boards.

**How other apps do it (Mobbin)** (canvas note `s-r15-rec-ref`)

> How other apps do it. Mobbin, November 30: 14 screens.
>
> 1. A code from your email
> Medium, "Check your inbox" and six boxes: https://mobbin.com/screens/edc803b8-9a1f-4992-8d99-e8bf22bbe96a
> Rivian: https://mobbin.com/screens/52446272-ef9f-47a8-9663-655cb5504ef4
> TikTok, "Resend code" with seconds left: https://mobbin.com/screens/f54da070-37b2-413b-bb38-ea7b1bc03108
> Mercedes-Benz, a second panel for no code received: https://mobbin.com/screens/093ef320-1b94-48f5-98de-6eb4b5f2949f
> Taken: six boxes under the address, and a resend that waits. Not taken: Mercedes' panel of explanation.
>
> 2. Closing someone with a reason
> Wellfound, Fail opens a list of reasons: https://mobbin.com/screens/1229140b-783f-41e9-9b4c-9891344bea5b
> Salesforce, stages marked open, won or lost: https://mobbin.com/screens/3b8567cc-56c2-4033-9cdb-356be20ca566
> Taken: the reason is picked at the moment of closing, from a short fixed list. Wellfound offers eleven. The app has four.
>
> 3. A board on a phone
> Jira Cloud, one column on screen with dots for the rest: https://mobbin.com/screens/30cedb2a-4578-438b-b426-af02741951e0
> monday.com, one column: https://mobbin.com/screens/8baa25ec-d6f7-4931-bc64-4d24de988dad
> ClickUp: https://mobbin.com/screens/88fe2f6d-d009-4105-8bae-addf4c6a266f
> KOHO, a plain list with a filter: https://mobbin.com/screens/3394a898-c011-4cb3-9dc9-80a65af8eacb
> Taken: one column at a time. Not taken: swiping past dots. Chips carry each stage's count and jump straight to it.
>
> 4. Leaving, or deleting what a service holds
> Brilliant, "What would you like to do?" as two choices, then Continue: https://mobbin.com/screens/de477b1b-bdf5-4a69-b05c-b42dfbb935aa
> Substack, a confirmation that names what stops: https://mobbin.com/screens/f246a611-702d-4610-9088-6fb490e8dd4f
> HubSpot: https://mobbin.com/screens/d040c7cf-6b85-4d2d-b862-bc3b0f716a2f
> Reddit: https://mobbin.com/screens/d2a2320e-34f3-4e54-be4c-ffa999325331
> Taken: one choice of two, then one confirmation that says what is deleted. Not taken: asking why they are leaving.

**Where it is weak** (canvas note `s-r15-rec-unsure`)

> Where this sheet is weak
>
> 1. The words on the withdraw and delete pages, and on "Record that Oscar accepted?", are placeholders. They are privacy words, so they are yours. I did not check them against what is built.
>
> 2. Settled at 2:56 PM: only the chair sees the count. Still open beside it: the board's "17 votes" and the star rating are a different count, how many members voted for or rated a prospect before any bid vote. Today a permission most members hold shows those. They are left as drawn. Also, "the chair" here means whoever may manage Recruitment, which can be more than one person.
>
> 3. "Record an answer" hides Accepted and Declined one press away. Two buttons would be faster on bid day and louder every other day.
>
> 4. The phone board shows one stage at a time. The whole pipeline at a glance is gone, and the chips' counts are the only overview.
>
> 5. Reopen is mine. Today a closed prospect comes back by being moved to another stage.
>
> 6. Winston is building Recruitment and has not seen these.
>
> 7. Not drawn: a declined bid, a rescinded bid on the prospect's page, the invite that could not go out, hidden stages, two prospects with one name. Eligibility and bid day wait for the council's build. What a prospect sees after signing up comes with onboarding.
>
> 8. Dark only.

### Empty states: a chapter on its first day

| Board | Screen family | Status | Platform | What it shows |
| --- | --- | --- | --- | --- |
| [R15Empty](app/R15Empty.html) · [PNG](app/R15Empty.png) | Every screen (empty states) | **picked** | Web and phone | Empty states |

**What is real, and what is assumed** (canvas note `s-r15-emp-today`)

> What is real here
>
> Read from the app's own writing rules on main today, not from staging.
>
> The app already has seven rules for an empty screen, and this sheet follows them:
> 1. Keep the real layout. Nothing is swapped for a picture in the middle.
> 2. One line where the first item goes. On the web the line ends in a link.
> 3. Zero is data. A number shows as 0, not as a blank.
> 4. A feature that is not set up is hidden, not shown empty.
> 5. First-run steps belong to the officer's setup checklist, not to each screen.
> 6. A channel opens with its start: "Welcome to" and "This is the start of".
> 7. A done state, a search with no match and a blocked state are one line.
>
> Words that are the app's today: "Nothing scheduled yet." and the two channel lines.
>
> Mine: every other line, the link at the end of each line on the phone (today the phone names the plus instead), "Invite members" on the channel start, and the conversation start for one person.
>
> Already drawn, so not repeated here: Resources with nothing in it (round 4), the bell and search (the shell sheet), History (the Frapp Intelligence sheet).
>
> The chapter on these tiles is one day old with one member, the president. The two Profile tiles are a member in their first week. Every name is assumed.

**How other apps do it (Mobbin)** (canvas note `s-r15-emp-ref`)

> How other apps do it. Mobbin, November 30: 10 screens.
>
> 1. A list with nothing in it, on the web
> Relume, a band where the projects go, "Your team has no shared projects" and one line: https://mobbin.com/screens/23818241-9645-4709-aa69-f4519b11b415
> Twenty, the table keeps its column headings over "No workflow runs yet": https://mobbin.com/screens/4dfdf831-6986-4008-9c84-313b412c3167
> hilos, a filter that matches nothing, with Clear filters: https://mobbin.com/screens/3b2ad1e9-5b64-447a-9ce4-5cd630794b41
> Dropbox Dash, a picture of what will be there beside the line: https://mobbin.com/screens/32bbd518-33f2-487e-afc1-0f4b3dd6d38e
> GitBook, a drawing and two lines in the middle: https://mobbin.com/screens/45b72e8a-dea7-430d-b57b-2e4270491e64
> Taken: Relume's and Twenty's way, where the page keeps its shape and the line sits where the first row goes. Not taken: Dash's and GitBook's drawings. Eight empty screens with eight drawings is a lot to look at on day one.
>
> 2. No conversations, on the phone
> Lex, the line sits at the top where the first conversation goes: https://mobbin.com/screens/2040fef2-b12f-4ef0-bcb9-3ac2c981aab3
> Bluesky Social, "Nothing here" under an icon, with the plus still at the foot: https://mobbin.com/screens/0eab6f61-f6f8-453b-a7af-42f5c43708ed
> XChat, an icon and "No Messages" in the middle: https://mobbin.com/screens/82f6a846-5a6d-401f-aa47-be87089e5a17
> Lugg, an icon, a line and a button in the middle: https://mobbin.com/screens/3558c973-561f-4abf-b503-d4edeadcb1d8
> adidas, an empty page and one wide button at the foot: https://mobbin.com/screens/db57ee14-374a-41a7-8d0c-904e8a276817
> Taken: Lex's place for the line. Not taken: the icon in the middle, which most of them use, and adidas's wide button.

**Where it is weak** (canvas note `s-r15-emp-unsure`)

> Where this sheet is weak
>
> 1. It is plain. A new president opens eight screens and reads eight grey lines. Most apps studied put an icon or a drawing there. The app's rule says not to, and I followed it. If day one should feel warmer, this is where.
>
> 2. Each line's link repeats a button already in the header (New event, Invite, New prospect). The rule asks for the link. It is one more thing on the page.
>
> 3. On the phone the line ends in a link too. Today the phone's line names the plus button. I changed it because you ruled out directions in copy on November 20.
>
> 4. "Invite members" on the channel start, "Invite alumni" and "Share the sign-up form" are mine.
>
> 5. Recruitment's line has two links, Add a prospect and Share the sign-up form. One would be cleaner. I could not choose which comes first.
>
> 6. "Search actives" over a list of one person is odd. The rule says keep the layout, so it stays.
>
> 7. Not drawn: the sidebar with no direct messages, Month with no events, a meeting with no agenda or minutes, a channel's pinned list, Sign-ups with no codes, Logs and Reports with nothing in them. The officer's setup checklist comes with onboarding.
>
> 8. Dark only.

### Light mode: a record for after the beta

| Board | Screen family | Status | Platform | What it shows |
| --- | --- | --- | --- | --- |
| [R15Light](app/R15Light.html) · [PNG](app/R15Light.png) | Every screen (light mode) | **context** | Web and phone | Light mode (light mode, drawn and parked until after the beta (Paul, November 30, 3:22 PM); the cutover is dark only) |

**Paul's words and picks** (canvas note `s-r15-lgt-pick`)

> Paul, November 30, 3:22 PM, picked on the card: "Later, after the beta".
>
> The card asked whether Frapp gets a light appearance. The option read: "The cutover stays dark only. The light sheet stays on the canvas as a record and comes back once the beta has shipped."
>
> What it changes: nothing is redrawn. The cutover plan carries one appearance, dark. This sheet is a record of how light would look, not part of the plan.

**What is real, and what is assumed** (canvas note `s-r15-lgt-today`)

> What is real here
>
> The app has one appearance today, dark, and its own design rules say so on purpose: the page tells the device it is dark so that a device set to light does not draw light controls on it. So a light appearance is new. Nothing here exists in the app, and drawing it commits to nothing.
>
> How this sheet was made: the seven screens are the boards you already called good, recoloured by one rule set, not redrawn. That is the point of it. If the look holds in light with only the colours turned over, the build is a second set of colour values and not a second design.
>
> The rule set: the window is a pale grey with the same colour at the top. Panes are white. Cards are one step greyer than the pane. Text is near black. The main button turns from white to black. The chapter colour and the status colours keep their hue and darken until they read on white. Glass is frosted white.
>
> Assumed: every value in the table. They were picked by eye and by contrast, and none is in the design system yet.

**How other apps do it (Mobbin)** (canvas note `s-r15-lgt-ref`)

> How other apps do it. Mobbin, November 30: 15 screens.
>
> 1. A chat app in light, on the web
> hilos, a pale grey sidebar against a white conversation: https://mobbin.com/screens/fa2677be-6086-456b-8b67-1da2556d755e
> Campsite, three near-white columns split by hairlines: https://mobbin.com/screens/ac6fd24d-9514-4807-8481-bbeed9d6901b
> Microsoft Teams, grey around a white conversation: https://mobbin.com/screens/28282615-8f6b-4579-9c04-3b35510fdcd2
> Zoom, the sidebar stays dark while the rest is light: https://mobbin.com/screens/b406ef2d-c5dc-47d5-916f-9359feeadc85
> ClickUp, a dark rail beside light columns: https://mobbin.com/screens/c9546902-ceb4-41b0-8cb4-2df75268fda7
> Taken: hilos' and Teams' way, a tinted window with a white pane on it, which is our floating pane already. Not taken: Zoom's dark sidebar in a light window. It is two looks at once.
>
> 2. A group chat in light, on the phone
> Messages, round white glass buttons floating over a white conversation: https://mobbin.com/screens/8c98bccd-943b-4cc0-851a-e0b08c285efe
> GroupMe: https://mobbin.com/screens/ea70b54b-20ac-4395-b79b-0f680664bb9f
> Discord: https://mobbin.com/screens/353309d9-b6c5-4737-8c21-f0a0772b6482
> Lex: https://mobbin.com/screens/e1466f3c-8662-403c-8ee3-6a070b7f8c55
> Abode, colour kept at the foot of a white screen: https://mobbin.com/screens/77080f4a-9b04-4cec-8adb-a14f35d00e4f
> Taken: Messages' white glass over the content. Ours keeps the colour at the top, which none of these do.
>
> 3. Where the choice is made
> IKEA, Light, Dark and Automatic, with Automatic as the default: https://mobbin.com/screens/a51d9d2c-d4d3-4832-816e-585a6b4dee69
> Google Arts and Culture, System default first: https://mobbin.com/screens/5fa7b97d-f083-48c8-a52a-0575df0d15f6
> QuestMobile: https://mobbin.com/screens/0df9cce8-c669-4b7c-a3bd-f289479a2801
> Ubank, three small pictures of the app to choose from: https://mobbin.com/screens/2722da19-149a-4215-bea9-9f71fb17b7b3
> PlayStation, a list that also holds colour themes: https://mobbin.com/screens/884e79d8-48e9-48e2-94ea-c096277bed57
> Taken: three choices with the device's own setting first. Not taken: Ubank's pictures and PlayStation's themes. The chapter's colour is already the theme.

**Where it is weak** (canvas note `s-r15-lgt-unsure`)

> Where this sheet is weak
>
> 1. It is a recolour by rule, not a design pass. I looked at every screen and fixed the glass, the shadows and the phone's frame by hand. I did not tune each screen.
>
> 2. The colour at the top is the look's signature. In dark it glows. In light, on the web, the panes cover most of it and it shows only at the edges and through the sidebar. On the phone it reads as a grey purple and is heavier than I would like.
>
> 3. Initials on pale avatar tints are faint for some colours, yellow and green most.
>
> 4. Photos are grey placeholders here. Real photos would carry the conversation and may fix or worsen the balance.
>
> 5. Only one chapter colour is shown, Northfield's blue. A gold or a red chapter in light is untested. The app's colour engine is built for dark and would need a light side.
>
> 6. Soft shadows appear under the panes. The app's rule is no drop shadows, because in dark a lighter surface is the lift. White on pale grey needs something, so I broke the rule here.
>
> 7. This is the largest piece of new work in the loose ends. Every screen, every state and every chapter colour would be checked twice from then on.
>
> 8. Not drawn in light: Settings, Recruitment, Meetings, dialogs, menus on the web, the sign-in pages and the desktop app's frame.

### Frapp Intelligence: its chain of steps, made readable (November 29)

| Board | Screen family | Status | Platform | What it shows |
| --- | --- | --- | --- | --- |
| [R6AskSteps3](app/R6AskSteps3.html) · [PNG](app/R6AskSteps3.png) | Frapp Intelligence | **picked** | Web | Third pass, as Paul put it: "Thought for 12 seconds" and a caret, above the answer |

**Paul's words and picks** (canvas note `s-r6c-paul`)

> Paul, November 29, on Frapp Intelligence
>
> 7:59 PM, on his capture: "this chain of thinking for frapp is insane and not easy to read. this is not what I want"
>
> 8:19 PM, on the first try: "still too much space being taken up"
>
> 8:22 PM, on the second pass: "just make it a carrot above and say, thought for X seconds"
>
> Third pass, drawn as you said
>
> While it works: "Thinking", a ring and a caret.
>
> Answered: "Thought for 12 seconds" and a caret, above the answer. One small grey line.
>
> The caret opens what it read, one short row per kind, and closes it again.
>
> Under the answer the row is back to what it has today: the sources and the two icons.
>
> What this replaces: the step list you picked on November 17 ("we write instead of show").
>
> This is a drawing. The app still shows the list. No thread is working on Frapp Intelligence right now, so a build starts once you say yes.

**What is real, and what is assumed** (canvas note `s-r6c-rules`)

> The rules behind the third pass
>
> One line, above the answer. "Thinking" while it works, "Thought for 12 seconds" after. Seconds are written out.
>
> The caret is the only way into the detail. Closed is how it starts, every time.
>
> Opened, what it read is grouped by kind. Four sets of minutes are one row, "4 meetings".
>
> Looking up where to look is not shown. Finding nothing is not shown.
>
> One gold thing: the ring while it works, until the answer's source marks.
>
> Same words and rows on web and phone.
>
> Assumed on the board: the question, the answer, 12 seconds, and the counts for events and tasks. The meeting names and the channel are the ones in your capture.

**How other apps do it (Mobbin)** (canvas note `s-r6c-ref`)

> How other assistants show their work
>
> Braintrust. One line above the answer: "Used 5 tools", with the time. Nothing else until it is opened.
> https://mobbin.com/screens/e21177fa-80a1-42b8-8b3c-3019db5d787e
>
> YouTube Music. One line with a ring while it thinks.
> https://mobbin.com/screens/262a01eb-8290-493e-88b3-595db4f95a6a
>
> DoorDash. One word, "Thinking", in place of the answer.
> https://mobbin.com/screens/d07c2fbc-d5fe-42f9-aec9-10284f4922c0
>
> Pi. Sources as one small control under the answer that opens a list.
> https://mobbin.com/screens/8fbd56fa-2291-45ba-9f1d-0c138b22c8a8
>
> ChatGPT shows "Thought for 12s" with a caret that opens its reasoning. From my own knowledge, not a capture. This is the pattern Paul named.
>
> Taken in the third pass: one line with the time and a caret, as Braintrust and ChatGPT do.

**Where it is weak** (canvas note `s-r6c-unsure`)

> Where the third pass is weak
>
> The line says how long, not what. Someone who wants to know what the answer rests on has to open the caret, or read the source chips.
>
> A long time reads badly. "Thought for 48 seconds" tells the member it was slow. Past a minute it would need "1 minute".
>
> Opened, the rows push the answer down by about four lines. That is by the member's own tap, but it does move.
>
> The rows give counts, not names. Which four meetings is not shown.
>
> Not drawn: the rest of the Frapp Intelligence page in the new look, a read that fails, and a card being worked out.

### Parked, a future note: settings in one large window

_Every board in this row is not exported; see [Not exported](#not-exported-not-picked)._

**Paul's words and picks** (canvas note `s-r5-what`)

> Paul's note, November 28: open all of settings in one large window, the way Cloudflare's dashboard does.
>
> A. One window, one list. Your own settings first, then the chapter's, under two plain labels. A member sees only the first group. Closing it returns you to exactly where you were.
>
> B. The same window, with Modules as a page of 14 rows instead of 14 more lines in the list. Each module opens in the window with a back arrow, as the right side of Cloudflare's does.
>
> C. The other lane, for comparison: settings as a full page, with the sidebar swapped for the settings list and a way back.
>
> On the phone there is no room for a window, so the same list is a full screen.
>
> The list is the real one: 7 personal pages, 9 chapter pages and 14 modules, 30 in all. The right side of each board is a stand-in. Only the shell is the subject.

**How other apps do it (Mobbin)** (canvas note `s-r5-ref`)

> What it borrows
>
> Cloudflare (Paul's capture): a window nearly the size of the app, two labelled groups in one list, a back arrow and a close at the top of the right side.
>
> Calendly, Replit and Searchable (Mobbin): one settings window with account and workspace groups in a single list.
>
> Plane and hilos (Mobbin): a smaller window. It gets tight once a page holds a table.
>
> incident.io and Productboard (Mobbin): the full page lane, with a way back to the app and a search over every setting.

**Where it is weak** (canvas note `s-r5-unsure`)

> Which I would pick, and where it is weak
>
> A with B's modules page. The window is wider than today's settings pane, keeps your place and matches the floating look. Thirty lines in one list is too many, and a page of modules keeps the list at 17.
>
> For a member the window is mostly empty: 7 short pages in a frame built for 30.
>
> The widest pages (roles, chapter logs, billing) were not drawn in the window. They decide whether it is wide enough.
>
> A link to one setting has to open the window on top of whatever page you were on. That must be built on purpose.
>
> There is no before board. Today's settings were not captured for this note.
>
> The settings build is epic 5964, with another team's coordinator. This is a concept for Paul to carry there.

### Round 1, set aside: Activity, from a clean slate: what do I owe, and what is next

_Every board in this row is not exported; see [Not exported](#not-exported-not-picked)._

**Paul's words and picks** (canvas note `s-activity`)

> What changed in Activity
>
> One list in time order. Events and tasks sit under the day they happen. The next event is drawn larger in its place, so nothing shows twice.
>
> It stops at seven days. Anything later lives in Calendar.
>
> An empty section is not drawn.
>
> Overdue work folds into one row and can be moved in one step.
>
> Tasks are grouped by the meeting that created them. A task shared by four people is one row.
>
> State sits on the row: Going, Required, Check-in is open.
>
> Round is something you press. Squared is a state.

### Round 1, set aside: Calendar, from a clean slate: what is the chapter doing, and when

_Every board in this row is not exported; see [Not exported](#not-exported-not-picked)._

**Paul's words and picks** (canvas note `s-calendar`)

> What changed in Calendar
>
> The list comes first, because the chapter runs 1 to 3 events a week.
>
> Month is one press away. It is for officers placing events, where the empty days are the point.
>
> No tasks, no legend, no hour grid. A birthday sits on its day.
>
> An event you are not invited to says who it is for.
>
> The chapter's colour marks only today, your own answer and links. The main button is white.

### Round 1, set aside: On the phone

_Every board in this row is not exported; see [Not exported](#not-exported-not-picked)._

**Where it is weak** (canvas note `s-gaps`)

> Not drawn yet
>
> Light mode.
>
> The phone's current screens were not captured, because there is no simulator here. The 'today' row is web only.
>
> People and the chapter name are invented. Event names, times, counts and task wording follow the real chapter.

## The onboarding canvas

Paul's "Frapp onboarding concepts" canvas (https://claude.ai/artifact/PhKfuX5or5JTtKJZWEUhDf, private), November 30 to December 1, 2026. Boards marked "plays" are interactive on the canvas; the copy here is their first screen, drawn statically. [O-Paths](onboarding/O-Paths.html) walks every flow screen by screen.

### Round 1: the overview

| Board | Screen family | Status | Platform | What it shows |
| --- | --- | --- | --- | --- |
| [Main](onboarding/Main.html) · [PNG](onboarding/Main.png) | Onboarding | **context** | Every platform | Round 1: joining from an invite (flow mock: its flow and picks bind, its look was superseded by the house of rooms) |

### Four directions, each plays: press Play on a phone

| Board | Screen family | Status | Platform | What it shows |
| --- | --- | --- | --- | --- |
| [A-Seat](onboarding/A-Seat.html) · [PNG](onboarding/A-Seat.png) | Onboarding | **context** | Phone | A · A seat saved for you (plays) · PICKED by Paul, 4:09 PM (flow mock: its flow and picks bind, its look was superseded by the house of rooms) |

**Note** (canvas note `nA`)

> A · What moves
> Faces drift slowly on the invite. The empty seat pops in last. After the two steps, your photo travels up into the seat on the settle curve (900 ms) and a single ring pulses out once. Then the chat: 'Jordan Reyes is here', and replies arrive one by one.
>
> Where it is weak
> A chapter link is made by an officer, so 'Marcus saved you a seat' names whoever made the link, not whoever posted it in the group chat. Which faces show needs a rule (pledge class first, then the inviter).

**Note** (canvas note `nC`)

> C · What moves
> The count ticks up live while you look at the invite, and each new face lands in its seat. Your face lands in the next free seat with a ring, and the count turns over. In the chat a thin meter stays under the title until everyone is in, then goes away for good.
>
> Where it is weak
> It is strongest on moving day and weakest for the one new member who joins in March, when the grid is almost full and the meter is gone. That later case needs its own ending (likely A's).

**Note** (canvas note `nD`)

> D · What moves
> The invite sheet rises over the chapter's chat, blurred. Join, and the sheet grows into the room (360 ms). 'Jordan Reyes is here' rises in, then waves from Dev, Tyler and Marcus. The setup card docks above the message box a beat later.
>
> Where it is weak
> It changes the 11-19 pick of two screens after joining. Showing the chat blurred before sign-in shows the chapter's messages to anyone with the link, so the blur would need to be a drawing, not real messages. The least 'special' of the four.

### Round 2: the picked direction, case by case

| Board | Screen family | Status | Platform | What it shows |
| --- | --- | --- | --- | --- |
| [A-States](onboarding/A-States.html) · [PNG](onboarding/A-States.png) | Onboarding | **context** | Phone | A · The other cases (round 2) (flow mock: its flow and picks bind, its look was superseded by the house of rooms) |

### The other side of the seat: bringing the chapter in

| Board | Screen family | Status | Platform | What it shows |
| --- | --- | --- | --- | --- |
| [F-BringThemIn](onboarding/F-BringThemIn.html) · [PNG](onboarding/F-BringThemIn.png) | Onboarding | **context** | Phone | Founder's side: bringing the chapter in (round 2) (flow mock: its flow and picks bind, its look was superseded by the house of rooms) |

### Round 3: the founder creates the chapter

| Board | Screen family | Status | Platform | What it shows |
| --- | --- | --- | --- | --- |
| [G-Found](onboarding/G-Found.html) · [PNG](onboarding/G-Found.png) | Onboarding | **context** | Phone | Founder creates the chapter (plays) · round 3 (flow mock: its flow and picks bind, its look was superseded by the house of rooms) |

**Note** (canvas note `nG`)

> What happens
> 1. Find your chapter. The directory search shows every Northfield, and which ones are already on Frapp, so nobody founds a second copy. Not listed adds it by hand.
> 2. The colour. Tapping a swatch recolours a small live chat (the mark, the selected channel, a mention) on the standard curve. Logo is optional. The chapter's Terms line sits under the button as a placeholder.
> 3. Northfield is open. The signature moment: twelve empty seats pop in one by one, the founder's face lands in the middle, then the seeded channels rise in.
> 4. Bring them in. It opens on the founder's own copy of the link, with GroupMe first. Later skips straight to the chat.
> 5. The chat. Seats sit at the top until people come in (Dev and Tyler arrive in the prototype), above the officer setup checklist (2 of 5).
>
> Kept from today: directory first, colour and Terms, the seeded channels, notifications (same screen as a member's, not redrawn), ends on chat.
> Dropped: the separate chat display step. PICKED by Paul 4:23 PM: it stays in Settings.
>
> Where it is weak
> The ring has no total at the start, since nobody knows the chapter's size until a roster is pasted, so it reads 'Just you so far'. The checklist steps are my guesses, not decided.

### Round 4: laptop, web and desktop, with what each code holds

| Board | Screen family | Status | Platform | What it shows |
| --- | --- | --- | --- | --- |
| [H-WebDesktop](onboarding/H-WebDesktop.html) · [PNG](onboarding/H-WebDesktop.png) | Onboarding | **context** | Web and desktop | Round 4, redrawn: every code, both sides · desktop code first PICKED 4:27 PM (flow mock: its flow and picks bind, its look was superseded by the house of rooms) |

### Round 5: a new member who accepts a bid

| Board | Screen family | Status | Platform | What it shows |
| --- | --- | --- | --- | --- |
| [I-Bid](onboarding/I-Bid.html) · [PNG](onboarding/I-Bid.png) | Onboarding | **context** | Phone | A bid, accepted (plays) · round 5 · straight to the seat, PICKED by Paul 4:48 PM (flow mock: its flow and picks bind, its look was superseded by the house of rooms) |
| [I-BidStates](onboarding/I-BidStates.html) · [PNG](onboarding/I-BidStates.png) | Onboarding | **context** | Phone, email and the room's screen | A bid: the email, the other answers, and the chapter's side · round 5 (flow mock: its flow and picks bind, its look was superseded by the house of rooms) |

**Note** (canvas note `nI`)

> What happens (press Play)
> 1. The notification. Frapp speaks in gold: Northfield has a bid for you.
> 2. Your recruitment page. The bid waits as a sealed envelope in the chapter's colour, with the chapter's mark as the seal. It breathes and catches the light. Other chapters getting to know you sit below, quieter.
> 3. The bid. The card rises out of the envelope: who extended it, the brothers who got to know you and where (from the contacts members logged), and the class with 4 seats taken and yours outlined. One line says accepting ends the others, under the one-yes-per-season rule.
> 4. Hold to accept. A press-and-hold fills the button in the chapter's colour (1.3 s), because a yes closes other chapters' bids and can't be a stray tap.
> 5. The moment. The colour floods out from the button, the card flips to your class card with your seat filled, a ring and sparks go out once. Welcome to Northfield, Leo.
> 6. Your seat, filled in from the rush sign-up, with pledge class and the New member role already set. Then notifications.
> 7. The class's own channel, with Your first week pinned, and the class welcoming you.
>
> Leo Park, Spring 2027 class, so Jordan's moving-day story stays separate.
>
> Where it is weak
> The prospect's own page, accept in the app and the one-yes rule are planned, not built (ifc-recruitment.md). Which brothers 'got to know you' needs contacts logged, and staging has none yet. A class channel made on its own is my idea, not a decision. The faces and event names are invented.

### Round 6: coming back on a new phone

| Board | Screen family | Status | Platform | What it shows |
| --- | --- | --- | --- | --- |
| [J-NewPhone](onboarding/J-NewPhone.html) · [PNG](onboarding/J-NewPhone.png) | Onboarding | **context** | Phone | Back on a new phone (plays) · round 6 · sign-in first, PICKED by Paul 4:55 PM (flow mock: its flow and picks bind, its look was superseded by the house of rooms) |
| [J-States](onboarding/J-States.html) · [PNG](onboarding/J-States.png) | Onboarding | **context** | Phone | Back on a new phone: the other cases · round 6 (flow mock: its flow and picks bind, its look was superseded by the house of rooms) |

**Note** (canvas note `nJ`)

> What happens (press Play)
> 1. First launch on the new phone, in gold because no chapter is known yet. Sign-in comes first, because Apple and Google are one tap on a phone you own. Use your old phone sits under it for anyone who signed in with an email code. Joining a chapter? Paste stays, as today.
> 2. Sign in with Apple, the system's own sheet.
> 3. The moment. The chapter's colour floods in, the faces drift back from the edges, and your own face lands in the middle seat with one ring: Your seat was kept, Jordan. No setup, because your name, photo and choices live on your account.
> 4. Notifications, the only question, because each phone asks for itself.
> 5. Brothers opens at a line showing where you left off and on which device. One card says this iPhone is signed in and the old one still is, with Sign it out.
>
> Where it is weak
> Where you left off needs read positions synced across devices, which I haven't checked. The signed-in devices list isn't built. The Apple private-address case is real (#5775) but my screen only explains it; it can't merge the two accounts.

### Round 7: the invite screen at final quality, three art directions. Everything above this line is a flow mock.

_Every board in this row is not exported; see [Not exported](#not-exported-not-picked)._

**Note** (canvas note `nL`)

> Which level is this?
> These three are the final look, drawn to ship quality. Every board above is a flow mock: it settles what happens, not how it looks. Whichever look you pick, I redraw those flows in it.
>
> What each one does when you sign in
> 1. The house. A night sky, and the chapter house with its windows lighting one by one as you watch. 30 of 47 are home. Your window, second floor in the middle, is dark with a faint outline. Sign in and it flickers on, a figure appears in it, and warm light flares out. Your light is on, Jordan.
> 2. The letter. A heavy cream card on a dark desk: deckled edges, paper grain, the chapter's N blind-embossed in a shield with a foil sheen in the chapter colour, and a wax seal in the chapter colour. Sign in and the seal cracks in two and falls away, and your name inks itself onto the Member line. Number 31.
> 3. The composite. The class photo wall in a wooden frame under a picture light, a pewter title plate, and illustrated portraits in oval mats. One frame is empty and breathing. Sign in and a camera flash fires, your portrait develops in the empty frame, and J. REYES is engraved under it.
>
> Rules kept
> Only the chapter's own mark (the N), no Greek letters, no real insignia. The chapter colour carries the seal, foil and ties. No gold, because gold stays Frapp's own voice. Fictional people only.
>
> Where each is weak
> The house: the house is a generic drawing. A chapter with its own house photo would want theirs, and many chapters have no house.
> The letter: the most formal of the three, which may feel stiff to an 18-year-old. It works with every chapter because it needs nothing but the mark.
> The composite: it needs to know your class before you sign in. An officer's invite knows it, but a shared chapter link doesn't, so that case would show the whole chapter wall instead. The portraits are drawn stand-ins until members add photos.
>
> My pick: the letter, because it works for every chapter on day one, and the seal and ink carry the most ceremony per second. The house is the warmest, and the right choice if you'd rather it feel like home than like an honour.

### Round 8: the house, redrawn in Frapp's own look (Paul picked the house at 5:12 PM)

| Board | Screen family | Status | Platform | What it shows |
| --- | --- | --- | --- | --- |
| [L-House2](onboarding/L-House2.html) · [PNG](onboarding/L-House2.png) | Onboarding | **picked** | Phone | FINAL LOOK · The house, in Frapp's own look (plays: tap any sign-in button) |

**Note** (canvas note `nL2`)

> What changed from the first house
> The first house was a storybook drawing. This one is built from Frapp's own pieces, since Frapp's design system already calls the app "the chapter's house". Each room is a rounded square, like every place in Frapp. Each person is a circle, with a real photo or initials when there's no photo yet. The chapter's mark sits in the gable, and the chapter colour shows up only on your room. The type is Figtree, and the panel is the phone's glass.
>
> What it shows
> One floor per class, oldest at the top. The newest class lives on the ground floor, by the door. 30 of the chapter's 47 members are on Frapp, so 30 rooms are lit and 16 are dark. Your room is beside the door, outlined in the chapter colour and breathing.
>
> What plays
> The rooms flick on one by one as the screen opens. When you sign in, your face drops into your room with a ring in the chapter colour, a ripple in the same colour passes through the rooms around yours, and your floor's label brightens. 31 of 47 are home.
>
> Where it is weak
> The faces are small: 26 points. The house sits a little left of centre to make room for the floor labels. Before you sign in, Frapp knows the chapter's classes but not yours, so your room is on the ground floor because that's where new members live. If an officer's roster says otherwise, your room moves there after you sign in. Showing members' faces to someone who hasn't signed in yet is what the seat screen you picked already does.

### Round 9: the house of rooms, carried across. Flow 1 of 6: joining from an invite (PICKED 5:25 PM)

| Board | Screen family | Status | Platform | What it shows |
| --- | --- | --- | --- | --- |
| [M-Join](onboarding/M-Join.html) · [PNG](onboarding/M-Join.png) | Onboarding | **picked** | Phone | FINAL LOOK · Joining from an invite, in the house of rooms (plays end to end) |

**Note** (canvas note `nM`)

> What happens (sign in, then Continue at each step)
> 1. The invite. The house of rooms. Sign in, your room lights with your face, and a ripple in the chapter colour runs through the rooms around it.
> 2. Your room. The camera moves in to your own room, now big, with the classmate next door and the front door beside you. Your photo goes in the room (tap it to see it with a photo). Your name comes from your Apple account. Continue sits in the glass bar.
> 3. Northfield on your lock screen. The house shrinks to the top of the screen. As each sample notification arrives, the room it came from pulses in the chapter colour: Marcus's room, then the chapter's mark in the gable for the meeting, then Dev's room. Each notification's icon is the sender's room.
> 4. You're in, Jordan. The front door, close up, with your room lit beside it. Go inside: the door swings open and warm light floods the screen.
> 5. # Brothers. The light fades into chat, where "Jordan Reyes moved in" sits in a room tile like the rest of the house, and the chapter answers.
>
> What stays from your earlier picks
> Two steps after sign-in (your room, then notifications), the welcome moment, no tour, the Terms line under the buttons, and a seat saved by the member who shared the link.
>
> Where it is weak
> The door moment adds one tap before chat. It replaces the welcome card, so the count of screens stays the same. The photo step shows a drawn stand-in for your photo. "Moved in" is new wording for the system message in chat; today it reads "is here".
>
> Next, one at a time: the founder building the house, a yes to a bid, a new phone, then the officer's first-day checklist.

### Flow 2 of 5: the founder creates the chapter, in the house of rooms (go 6:54 PM)

| Board | Screen family | Status | Platform | What it shows |
| --- | --- | --- | --- | --- |
| [M-Found](onboarding/M-Found.html) · [PNG](onboarding/M-Found.png) | Onboarding | **picked** | Phone | FINAL LOOK · The founder builds the house (plays end to end) |

**Note** (canvas note `nF`)

> What happens (tap the State University result, then follow the buttons)
> 1. Find your chapter. Frapp speaks here, so this step is in Frapp's gold: an empty plot drawn as a dashed gold outline of a house, above the search.
> 2. Northfield's colour. The house stands, all rooms dark. Each swatch you tap repaints the chapter's mark in the gable, and Add a logo puts your logo there. Open Northfield, with the chapter Terms line under it.
> 3. Northfield is open. The roof settles, the rooms appear one by one, and then a single room lights with your face and a ring in the chapter colour. Its floor label, Spring 2025, fades in. The seeded channels sit below as chips.
> 4. Bring them in. The share sheet's link preview is the house itself: Marcus's lit room and an empty room in the chapter colour beside it. It goes to GroupMe with one line of message.
> 5. They are moving in. Back at the house, rooms light as people tap the link (Dev, Tyler, Chris, Owen, Eli), each with a ring, and each new class's floor label appears. One line under the house names who just moved in, and the count goes up. Later skips straight here with only your room lit.
>
> What stays from your picks
> The chat display step stays out (4:23 PM). Billing is off for the beta, so it ends at the chapter. Each member's link names them (4:18 PM).
>
> Where it is weak
> Floors are labelled by class, so a member who never sets a class has no floor. I'd put them on the ground floor until they do. The link preview image would need to be drawn on our server for each chapter. The officer's first-day checklist (flow 5) picks up right after Open Northfield.

### Flow 3 of 5: a yes to a bid, in the house of rooms (go 6:58 PM)

| Board | Screen family | Status | Platform | What it shows |
| --- | --- | --- | --- | --- |
| [M-Bid](onboarding/M-Bid.html) · [PNG](onboarding/M-Bid.png) | Onboarding | **picked** | Phone | FINAL LOOK · A yes to a bid, in the house of rooms (plays: tap the notification, then hold) |

**Note** (canvas note `nB`)

> What happens (tap the notification, then press and hold the white button)
> 1. The lock screen. Northfield: You have a bid, Leo. Your room is ready.
> 2. The bid. The house, with a new ground floor for the Spring 2027 class. Two rooms are lit (classmates who already said yes), two are dashed (bids still out), and one is outlined in the chapter colour: Leo's. Under it are the brothers who met Leo and where, then the one-yes rule in one line. Hold to accept fills in the chapter colour over 1.3 seconds. Say no sits under it.
> 3. Welcome home, Leo. Leo's room lights with Leo's face and a ring in the chapter colour. 3 of 5 in Spring 2027 have said yes.
> 4. Your room, filled in from the rush sign-up (name and photo), with Continue.
> 5. The front door, close up, the same as when joining from an invite. Go inside.
> 6. # Spring 2027, the class channel, with Your first week pinned at the top and "Leo Park moved in" in a room tile.
>
> What stays from your picks
> Straight to the seat (4:48 PM): a yes moves Leo in on the spot, with no second invite email. Hold to accept and the one-yes rule come from round 5.
>
> Where it is weak
> The house now has 8 classes, so the oldest class (Fall 2023) has left the drawing. In the real app, the house would grow a floor or drop the alumni floor, and I haven't decided which. Notifications are skipped here because Leo turned them on at rush sign-up. If not, the same step as when joining goes after Your room.

### Flow 4 of 5: back on a new phone, in the house of rooms (go 7:06 PM)

| Board | Screen family | Status | Platform | What it shows |
| --- | --- | --- | --- | --- |
| [M-Phone](onboarding/M-Phone.html) · [PNG](onboarding/M-Phone.png) | Onboarding | **picked** | Phone | FINAL LOOK · Back on a new phone, in the house of rooms (plays end to end) |

**Note** (canvas note `nP`)

> What happens (follow the buttons)
> 1. First launch. Frapp doesn't know the chapter yet, so this screen is Frapp's gold: the house as a dashed gold outline. Sign-in comes first in the glass panel (your 4:55 PM pick), with Use your old phone and Paste above it.
> 2. Sign in with Apple, the system's own sheet.
> 3. Welcome back, Jordan. The outline fills in as Northfield's house: the rooms light up, and your room beside the door lights last with a ring in the chapter colour. Three chips show what came with you: your name and photo, your channels, your settings.
> 4. Notifications on this iPhone, the only question, because each phone asks for itself. It's the same step as when joining, with the rooms pulsing as their notifications arrive.
> 5. # Brothers opens where you left off, with the card saying this iPhone is signed in and the old one still is.
>
> Picks it follows
> Sign-in first, old phone below (4:55 PM). Alumni move out of the house (7:06 PM) doesn't change this flow, because Jordan is in the newest class.
>
> Where it is weak
> The other cases (an emailed code, the old phone approving, a wrong account, two chapters, away 41 days) are still drawn only as flow mocks on the board above. They'd take the same house treatment once you're happy with this one.

### Flow 5 of 5: the officer's first-day checklist, in the house of rooms (go 7:08 PM)

| Board | Screen family | Status | Platform | What it shows |
| --- | --- | --- | --- | --- |
| [M-Setup](onboarding/M-Setup.html) · [PNG](onboarding/M-Setup.png) | Onboarding | **picked** | Phone | FINAL LOOK · The officer's first-day checklist, in the house of rooms (plays: tap each line) |

**Note** (canvas note `nS`)

> What happens (tap a line, then the white button on its sheet)
> The checklist card sits at the top of chat home, seen only by officers. Above the five lines is the chapter's own house, and each finished line adds a part to it:
> 1. Bring them in: the lit rooms. Already done, because members joined.
> 2. Give your exec their roles: the exec's rooms get a ring in the chapter colour. The sheet only offers roles at your own level or below, per your 11-20 rule.
> 3. Schedule the first event: the front door and porch light up warm for the weekly meeting.
> 4. Upload the bylaws: a foundation stone slides in under the house, marked BYLAWS 2026.
> 5. Add a study zone: a dashed ring in the chapter colour is drawn on the ground around the house.
> When the fifth line is done, the finished house fills the screen: Northfield is set up. The card is gone for good and can come back from Settings.
>
> What's new against today's app
> Give your exec their roles is a line I added. Today's list (setup-checklist.ts) has invite, event, study zone, the bylaws document and dues. Dues stay off because billing is off for the beta.
>
> Where it is weak
> The house in the card is small (scaled to fit the card). The ring, porch, stone and zone are my picks for what each line looks like; they could be anything that reads at a glance.

### Remaining cases, group 1 of 4: invites (go 7:15 PM)

| Board | Screen family | Status | Platform | What it shows |
| --- | --- | --- | --- | --- |
| [N-InviteStates](onboarding/N-InviteStates.html) · [PNG](onboarding/N-InviteStates.png) | Onboarding | **picked** | Phone | FINAL LOOK · The other invite cases, in the house of rooms |

### Remaining cases, group 2 of 4: new phone (go 7:22 PM)

| Board | Screen family | Status | Platform | What it shows |
| --- | --- | --- | --- | --- |
| [N-PhoneStates](onboarding/N-PhoneStates.html) · [PNG](onboarding/N-PhoneStates.png) | Onboarding | **picked** | Phone | FINAL LOOK · New phone cases, in the house of rooms |

**Note** (canvas note `nP2`)

> Where it is weak
> 1. Screens 2 and 3 are the rare path. Since your 4:55 PM pick most people on a new phone just sign in, so the code is for someone with the old phone in hand.
> 2. The two houses on the chooser are small; at five chapters they would need a list.
> 3. The devices page says "near Columbus, Ohio". That needs a check that we may show a rough location from the sign-in address; without it the row shows only the last-used date.
> 4. The four ringed faces only mean something if you remember the house from before. The count in the header carries it either way.

### Remaining cases, group 3 of 4: bids (go 7:22 PM)

| Board | Screen family | Status | Platform | What it shows |
| --- | --- | --- | --- | --- |
| [N-BidStates](onboarding/N-BidStates.html) · [PNG](onboarding/N-BidStates.png) | Onboarding | **picked** | Phone, email and the room's screen | FINAL LOOK · Bid cases, in the house of rooms |

**Note** (canvas note `nB2`)

> Where it is weak
> 1. The picture of the house in the bid email is new server work: one image per bid, drawn when the bid is sent.
> 2. The projector shows how many in the class are still undecided to the whole room. Names stay hidden, but the count is public. The chair could turn it off.
> 3. Paper bid confirm works only if the rush email Leo gave matches the account used to sign in. Anyone else lands on Wrong account.
> 4. Say no is two taps plus a sheet; that is on purpose, but it is slower than Hold to accept.

### Remaining cases, group 4 of 4: web and desktop (go 7:22 PM)

| Board | Screen family | Status | Platform | What it shows |
| --- | --- | --- | --- | --- |
| [N-WebDesktop](onboarding/N-WebDesktop.html) · [PNG](onboarding/N-WebDesktop.png) | Onboarding | **picked** | Web and desktop | FINAL LOOK · Web and desktop, in the house of rooms |

**Note** (canvas note `nW2`)

> Where it is weak
> 1. Signing in on the web with the phone as the key is new work; today the web signs in by Apple, Google or email only.
> 2. The web Your room dialog lets the member type a class. It should probably be read-only and come from the invite, with a Wrong class? link to an officer.
> 3. Fixed 12-01: the desktop code now sits inside the gold outline of the house, with the countdown running round the outline. The cost: the outline only reads as a house at this size, so a small window would drop it.
> 4. Frames are drawn at 1000 by 625; real laptop screens are wider, which leaves more empty sky on each side.

### Pulling it together: every path, start to finish (go 7:50 PM)

| Board | Screen family | Status | Platform | What it shows |
| --- | --- | --- | --- | --- |
| [O-Paths](onboarding/O-Paths.html) · [PNG](onboarding/O-Paths.png) | Onboarding | **picked** | Every platform | FINAL LOOK · Walkthrough: every path through onboarding, in the house of rooms |

**Note** (canvas note `nO`)

> Fixed 12-01 (your pick, "Fix the weak spots first")
> 1. The door no longer costs a tap: it opens by itself after a short beat, Go inside skips the wait, and it shows once per member (never on a new phone or in a second chapter). Plays that way on the Join and Bid boards.
> 2. Counts and dates now tell one story. Jordan joins in November as 31 of 47. Leo's bid is in February (open until February 15), when six more brothers are home, so Leo makes 37 of 47. The invite case for someone joining in March shows Leo's lit room and 3 of 5.
> 3. The desktop first launch now has the house: the code sits in its gold outline.
>
> Still weak
> 4. Motion is described here, not played. The flow boards above play it.
> 5. No real member has walked any of it yet. Before building, Evan could walk a brother through the joining path on a phone and time it.
> 6. The founder's path ends on a share sheet. If nobody taps the link that night, the house stays nearly empty the next day, which is why Bring them in stays the first line of the officer checklist.

## Stage 3H's sheet: screens no board draws

Added 2026-12-08 ([#7423](https://github.com/frapplive/Frapp/issues/7423), step 0 of [#6458](https://github.com/frapplive/Frapp/issues/6458)). Not from Paul's canvas: each screen is composed from the new tree's real components with made-up content, served behind the preview switch at `/gallery?sheet=<screen>` on web and `/x/gallery?sheet=<screen>` on the phone, and captured there (the sheets are gone: the phone's once Arrange channels was built, #7696, and the web's last, Backwork upload, in #8191 once its screen was built): web at 1280 inside the real shell with the local demo chapter (renamed Northfield for the captures) in the sidebar, Get the app at 390 in a phone-width browser, the phone at 390 through Expo's web build. There is no HTML: open the PNG, or the live page. Grey tiles stand in for photos. The phone captures are react-native-web, so they lack the iPhone's system font and its Liquid Glass.

Each row names two comparable apps. They were named from knowledge; Mobbin was not reachable from the session that drew the sheet, so none was checked there.

(2026-12-11: the phone's half of the sheet is gone, as Arrange channels, its last screen, was built in #7696; the phone captures stay here.)

Paul said yes to the whole sheet as drawn on 2026-12-11, with five answers recorded on [#6458](https://github.com/frapplive/Frapp/issues/6458): Photos is a row under More on web and on the chapter's page on the phone; a council home and Start a council are web only; Arrange channels on the phone drags by a handle on channels and category headings, without the line "Everyone in the chapter sees this order"; What's new is a full page with search, from web's foot menu and the phone's Profile; Backwork upload keeps today's name boxing. Every row is **picked**. Each screen's build step is a sub-issue of #6458, and each deletes its frames from the gallery sheet.

| Board | Screen family | Status | Platform | What it shows | Comparable apps |
| --- | --- | --- | --- | --- | --- |
| [P3HPhotos](app/P3HPhotos.png) | Photos | **picked** (Paul's yes to the sheet, 2026-12-11) | Web | Albums as a grid of covers, search and New album. Its row under More is not drawn: the shell's More has no Photos row until the build adds it | Google Photos' Albums, GroupMe's Gallery |
| [P3HAlbum](app/P3HAlbum.png) | Photos | **picked** (Paul's yes to the sheet, 2026-12-11) | Web | One album: every photo, Add photos, Rename, Change cover and Delete album in "..." | Google Photos' album, Apple Photos' shared album |
| [P3HPhoneChapter](app/P3HPhoneChapter.png) | Photos | **picked** (Paul's yes to the sheet, 2026-12-11) | Phone | Photos as a row on the chapter's page | Discord's server menu, GroupMe's group page |
| [P3HPhonePhotos](app/P3HPhonePhotos.png) | Photos | **picked** (Paul's yes to the sheet, 2026-12-11) | Phone | Albums two to a line, New album as the plus | Google Photos' Albums, GroupMe's Gallery |
| [P3HPhoneAlbum](app/P3HPhoneAlbum.png) | Photos | **picked** (Paul's yes to the sheet, 2026-12-11) | Phone | Photos three to a line, Add photos in the floating bar | Google Photos' album, Apple Photos' shared album |
| [P3HCouncil](app/P3HCouncil.png) | Council | **picked** (Paul's yes to the sheet, 2026-12-11) | Web | A council's Chapters: Requests with Accept, Members, Invited; Invite a chapter. Since #8570 (Paul, 2026-12-21) a row is the mark and the name, with "Suspended" marked, and the header's line is the school alone | Slack's workspace members, Discord's server members |
| [P3HStartCouncil](app/P3HStartCouncil.png) | Council | **picked** (Paul's yes to the sheet, 2026-12-11) | Web | Start a council in one short form, Start greyed until the Terms are ticked | Slack's create a workspace, Discord's create a server |
| [P3HWhatsNew](app/P3HWhatsNew.png) | What's new | **picked** (Paul's yes to the sheet, 2026-12-11; built in #7693) | Web | Every change under its day with its area, as the dialog draws them, and a search | Linear's changelog, Notion's What's new |
| [P3HPhoneWhatsNew](app/P3HPhoneWhatsNew.png) | What's new | **picked** (Paul's yes to the sheet, 2026-12-11; built in #7693) | Phone | The same, on a pushed screen from Profile | Linear's changelog, Notion's What's new |
| [P3HError](app/P3HError.png) | System pages | **picked** (Paul's yes to the sheet, 2026-12-11; built in #7693) | Web | The error card in the pane (built today by `FrappError`) | Linear's error page, Notion's error page |
| [P3HNotFound](app/P3HNotFound.png) | System pages | **picked** (Paul's yes to the sheet, 2026-12-11; built in #7693) | Web | One line and Go to Messages, the shell kept | Linear's not found, Notion's not found |
| [P3HLoading](app/P3HLoading.png) | System pages | **picked** (Paul's yes to the sheet, 2026-12-11; built in #7693) | Web | The header at once, the body as the still shape of its rows | Linear, Slack |
| [P3HPhoneError](app/P3HPhoneError.png) · [P3HPhoneNotFound](app/P3HPhoneNotFound.png) · [P3HPhoneLoading](app/P3HPhoneLoading.png) | System pages | **picked** (Paul's yes to the sheet, 2026-12-11; built in #7693) | Phone | The same three on the phone | Linear's and Slack's iOS apps |
| [P3HPhoneArrange](app/P3HPhoneArrange.png) | Arrange channels | **picked** (Paul's yes to the sheet, 2026-12-11; built in #7696, `apps/mobile/frapp/chat/arrange-screen.tsx`, on the kit's `Sortable` as one list rather than a group per category) | Phone | Channels under their categories, each with a handle to drag; saves as it moves | Slack's and Discord's phone sidebars, iOS's own list reorder |
| [P3HBackworkUpload](app/P3HBackworkUpload.png) | Backwork upload | **picked** (Paul's handoff note 307, 2026-12-09: "follow that sheet"; built in #7305) | Web | The files with a state each, the one in hand described beside them; Publish greyed until all are | Google Drive's and Dropbox's upload panels |
| [P3HDiscord](app/P3HDiscord.png) | Discord import | **picked** (Paul's yes to the sheet, 2026-12-11; built in #7697) | Web | The first step: how it comes over, and what does | Slack's importer, Notion's import |
| [P3HDiscordChannels](app/P3HDiscordChannels.png) | Discord import | **picked** (Paul's yes to the sheet, 2026-12-11; built in #7697) | Web | The channels step: merged or new, who reads it, one needing attention holds Continue | Slack's importer, Notion's import |
| [P3HPhoneNotifications](app/P3HPhoneNotifications.png) | Notification settings | **picked** (Paul's yes to the sheet, 2026-12-11; built in 3F, `apps/mobile/frapp/settings/notifications-screen.tsx`, which also keeps a quiet-hours line, a time zone row, Conversations and a line under Nudges the board doesn't draw) | Phone | Push, quiet hours, then the chapter's: chat level and one switch per kind, Nudges on Activity last. Push's unavailable state and the saving and retry lines keep today's words and are not drawn | Slack's and Discord's iOS notification settings |
| [P3HShellNotices](app/P3HShellNotices.png) | Shell notices | **picked** (Paul's yes to the sheet, 2026-12-11; built in #7693) | Web | Get the desktop app (Download, or Open in the desktop app for an account that has it) and Role preview as glass bars | Slack's and Notion's desktop prompts; Discord's "View server as role" |
| [P3HGetTheApp](app/P3HGetTheApp.png) | Shell notices | **picked** (Paul's yes to the sheet, 2026-12-11; built in #7693) | Web, a phone's browser | Get the app as its main button, Open the app beside it, and a close | Notion's and Slack's mobile web banners |

## Not exported, not picked

These boards are on the canvases but not in the repo. Never build them, and never go looking for them.

| Canvas | Board | What it was | Why it is not here |
| --- | --- | --- | --- |
| app | BeforeActivity | Activity today | staging capture with real members' names |
| app | BeforeCalendar | Calendar today | staging capture with real members' names |
| app | BeforeDocuments | Documents today | staging capture with real members' names |
| app | R4Tree | Not picked: folders open in place | folders that open in place, not picked (step into a folder was) |
| app | BeforeMessages | Chat today | staging capture with real members' names |
| app | BeforeMinutes | Minutes today | staging capture with real members' names |
| app | BeforeDirectory | Directory today | staging capture with real members' names |
| app | BeforeYou | Your profile today | staging capture with real members' names |
| app | R9You | You, a member | first Profile pass, set aside at 10:24 AM on November 30 |
| app | R9Points | Your points, opened beside | first Profile pass, set aside at 10:24 AM on November 30 |
| app | R9Service | Service hours, with Log hours open | first Profile pass, set aside at 10:24 AM on November 30 |
| app | R9Edit | Editing your profile | first Profile pass, set aside at 10:24 AM on November 30 |
| app | R9Empty | You, a new member | first Profile pass, set aside at 10:24 AM on November 30 |
| app | R9Phones | You and standing on the phone | first Profile pass, set aside at 10:24 AM on November 30 |
| app | R9bProfile | The other way: a page of its own (not picked) | Profile as a page of its own, not picked |
| app | BeforeShell | The shell today | staging capture with real members' names |
| app | R10Menu | Your menu as today, with the chapter rows (not picked) | your menu with the chapter rows, not picked |
| app | BeforeAskPage | Frapp Intelligence's page today | staging capture with real members' names |
| app | R11HistorySwitch | History behind a switch (first pass, replaced 11:56 AM) | History behind a switch, replaced at 11:56 AM on November 30 |
| app | BeforeSettings | Settings today | staging capture with real members' names |
| app | R12Switch | The switch between two sides, first pass (not picked) | Settings switch between two sides, not picked |
| app | BeforeRecruit | Recruitment today | staging capture with real members' names |
| app | BeforeAsk | Frapp Intelligence today | staging capture with real members' names |
| app | R6AskSteps2 | Second pass, set aside: a "What it read" control under the answer | second pass at the working steps, set aside |
| app | R6AskSteps | First try, set aside as still too tall: a line above the answer that opens into rows | first try at the working steps, set aside as too tall |
| app | R5SetA | A. One window, one list | parked settings window (November 28); Settings was redrawn in round 12 |
| app | R5SetB | B. The same window, modules as a page | parked settings window (November 28); Settings was redrawn in round 12 |
| app | R5SetC | C. The other lane: a full page | parked settings window (November 28); Settings was redrawn in round 12 |
| app | R5Phones | Settings on the phone | parked settings window (November 28); Settings was redrawn in round 12 |
| app | Main | Activity, a member | round 1 Activity and Calendar, set aside for round 2 |
| app | ActivityChair | Activity, a committee chair | round 1 Activity and Calendar, set aside for round 2 |
| app | ActivityExec | Activity, an exec | round 1 Activity and Calendar, set aside for round 2 |
| app | Calendar | Calendar, the list | round 1 Activity and Calendar, set aside for round 2 |
| app | CalendarMonth | Calendar, the month | round 1 Activity and Calendar, set aside for round 2 |
| app | PhonesActivity | Activity on the phone | round 1 Activity and Calendar, set aside for round 2 |
| app | PhonesCalendar | Calendar on the phone | round 1 Activity and Calendar, set aside for round 2 |
| onboarding | B-Card | B · Your member card (plays) · not picked | direction B, your member card, not picked |
| onboarding | C-MovingDay | C · Moving day (plays) · not picked | direction C, moving day, not picked |
| onboarding | D-StraightIn | D · Straight into the room (plays) · not picked | direction D, straight into the room, not picked |
| onboarding | L-House | FINAL LOOK · Art direction 1: The house (plays: tap any sign-in button) | art direction 1, the storybook house, redrawn as the house of rooms |
| onboarding | L-Letter | FINAL LOOK · Art direction 2: The letter (plays: tap any sign-in button) | art direction 2, the letter, not picked |
| onboarding | L-Composite | FINAL LOOK · Art direction 3: The composite (plays: tap any sign-in button) | art direction 3, the composite, not picked |
