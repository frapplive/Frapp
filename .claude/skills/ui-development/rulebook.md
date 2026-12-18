# The owner's UI rulebook

Every UI ruling Paul has given, from 2026-11-04 to 2026-11-30, as rules you follow without being told
again. He has said most of these more than once, and the reason this file exists is his message of
2026-11-19: "I'M SO SO TIRED OF TELLING YOU THE SAME STUFF EVERY FUCKING TIME AND ITERATING ON EVERY
FUCKING UI CHANGE … it's like a never ending loop of fix one problem and find 4 more that you fix to a
mediocre level."

How to read it:

- The principles and the eight checks every screen passes (P1 to P8) are [`principles.md`](principles.md).
  This file doesn't restate them. It holds the concrete rulings behind them, cited by check id where one
  exists, so a rule here is never weaker than the check it refines.
- **The cutover (2026-12-01).** The app is being rebuilt in a new look in a fenced new tree
  ([`ui-cutover`](../ui-cutover/SKILL.md)). The look is the picked boards in
  `spec/ui/reference/` and the rulings in its `MANIFEST.md`; where a
  picked board draws something differently from a line here, the board wins and the line is fixed in the
  PR that builds that screen. The rulings about behaviour, words, states and process carry over whole.
  The component names below (`PageActions`, `NewButton`, `RowMenu`, `ScreenShell` …) are the legacy
  UI's; the new tree keeps the rule and uses its own component for the job, never an import of these.
  The new tree's components, by job, with the rules each carries, are
  [`spec/ui/design-system/frapp-ui.md`](../../../spec/ui/design-system/frapp-ui.md); a line below that
  cites `components.md` or `foundations.md` cites the legacy design system's page.
  Look rules the new design reversed are marked **Changed (2026-12-01)** with the rule that replaced them.
- This is an index of rulings, one line each. Where a spec under `spec/ui/` owns the detail (sizes,
  row anatomy, motion, copy), the spec is canonical and the line here points at it. When Paul gives a
  new ruling, the PR that acts on it changes the owning spec and adds or edits its line here; if the two
  ever disagree, the spec wins and the disagreement is fixed in that PR (`AGENTS.md` § Spec vs code).
- A rule here beats a pattern already on screen. Legacy code that breaks a rule is debt, not precedent
  (`AGENTS.md` § Tech debt protocol).
- Dates are 2026. A ruling marked **changed** replaced an earlier one; the earlier one is gone, don't
  bring it back.
- Rules marked **lint** are enforced by `packages/eslint-config/ui-rules.js`, and rules marked **test** by
  a component that fails any spec that breaks them. The rest are on you and the
  [review checklist](review-checklist.md).
- When Shawn, Winston or Evan reverse a ruling in a PR (allowed since 11-10 for look and layout), the PR
  edits the line here with "Changed in #N by <login>, <date>", as `AGENTS.md` § ADR discipline says.

## 1. How to work (the process rules)

These cause most of the iterations, so they come first.

1. **Fix the class, not the instance.** When Paul names one problem on one screen, find every screen
   with the same problem, on web and on the phone, and fix them together or file the rest
   ([review checklist § Sibling sweep](review-checklist.md#3-sibling-sweep)). Never fix only the one he
   named. (11-19)
2. **Real use, not the literal ask.** "Looks and sounds good from a high level, but once you actually use
   features as intended, they suck." Frame each feature around who uses it, how often, at real scale,
   and what Discord, iMessage or Google Calendar taught them to expect. Take the inspired intent of what
   Paul says, not the minimum. Walk the flow yourself as a member and as an officer. He can't run
   end-to-end tests on every PR. (11-06)
3. **Three people, every screen:** the average member (about 3 events and 1 or 2 tasks a week), a
   committee chair (plus their committee's meetings, tasks and reviews), and an exec (every committee,
   8 or more tasks, a queue to sign off), plus the member with nothing at all. Capture all of them before
   the PR. (11-13, P5.7 to P5.9)
4. **Research comparables first** and name them in the PR: Slack, Discord, Linear, Notion, Google
   Calendar, Apple's own apps, Vercel; GreekTrack, OmegaFi, GroupSpot for chapter features. (11-12)
5. **High effort, evolve from the baseline.** Start from the existing components and push past them
   where they fall short. Never ship a minimal reskin. (11-19)
6. **Web and phone are one product.** Every UI change lands on both in the same PR, with the same
   structure, options, wording and order: "it must not feel like two systems". Shared words and orders
   live in `@repo/validation` (for example `event-form-rows.ts`). A platform that can't follow yet gets a
   filed issue named in the PR. (11-19, P6)
7. **Be bold.** The old design system was flawed; an existing pattern is not a reason. (11-05)
8. **Stop handing Paul options.** Recommend one and build it. A real decision goes on its own decision
   card with a recommended option, never only in prose. (11-17, 11-19)
9. **Show it.** A visual change gets a before/after page of the real screens (`SKILL.md` § Proposing a
   UI change). A changed documented pattern updates its spec in the same PR. (11-05) *Changed 11-23 by
   Paul: the page comes at planning, as a concept; no screenshots after building, only the agent's own
   look.* *Changed (2026-12-01): a cutover screen's concept is its picked reference board, so it gets no
   page of its own; its PR names the board and every departure from it (Paul, 11-30).*
10. **Don't re-propose what Paul already rejected:** the gray surface ladder (11-11), removing pages
    beside chat (11-12), overlay side cards (11-19), message previews on chat home's channel rows (11-07),
    a switcher over a list or a boxed switch for a page's views (11-24, § 2), and every board the
    reference manifest lists as not exported (11-28 to 11-30).
    *Changed (2026-12-01) by Paul (#6445): in the new app a page's views are a rounded switch in the
    header, as the picked boards draw it (R2Schedule, R2Month, R15Required, R15Profile); the legacy `ViewLabels`
    rule binds legacy screens only; a switcher over a list is still banned.*
11. **One screen at a time in a concept round.** Never start the next screen while Paul reviews the
    current one. (11-28)
12. **Mobbin first.** Before drawing, study how apps people already use handle the screen and its flow,
    many per pattern, and name them in the PR. (11-27, 11-30; principle 31)

## 2. Page layout

- **Page actions live in the page's header, never on a row of their own.** Search, filters, view
  switches, export and the create button sit in the header beside the title, the way Linear, Notion and
  Slack put them. A row of controls under the header is the defect Paul called out on Events, Meetings,
  Service hours, Documents, Points and Directory (the Service hours and Points pages are gone since
  #5950). On web a page renders its actions inside `PageActions`
  (`components/layout/page-actions.tsx`), which since #5686 (merged 11-19) portals them into the page
  header between the title and the close at every width. Only a control that needs the page's width
  stays in the body. (11-19, P8.1)
- **A list opens on the viewer's own items, and nothing sits between the header and the first item at
  rest.** Whose items is the header's view switch and the filters are § Filtering a list's one Filter
  button, so nothing waits under the header until a filter is on; a create row appears only after New
  is pressed. Tasks is the first (#5578; Shawn: "it should default to my tasks, not all tasks").
  (11-19, P8.1)
- **No switcher over a list, and no boxed switch for a page's views.** "I want to never see one of these
  switcher things for channel and messages like this ever again … too intrusive, draw attention", on a
  draft that put a Channels / Messages switch above the channel list. Nothing sits over a list to change
  what it lists: a different list is a different row or page (Messages has its own row). Where one page
  has two or three views (Mine / Everyone's, Documents / Backwork) they are plain words beside the title,
  the current one in the foreground colour and weight and the others muted, with no box, fill or accent,
  and a member with one view sees none. The component is `ViewLabels`, inside `PageViews` on a web page
  header and as `ScreenShell`'s `views` on a phone screen
  ([`components.md` § View labels](../../../spec/ui/design-system/components.md#view-labels-change-a-pages-or-a-lists-view));
  the sweep of the switches already on screen is #5947. **lint** rejects the segmented control in a page
  or screen header; one drawn over a list in the body is the same defect, caught in review.
  (11-24, #5943)
  *Changed (2026-12-01) by Paul (#6445): in the new app a page's views are a rounded switch in the
  header, as the picked boards draw it (R2Schedule, R2Month, R15Required): Calendar's Schedule,
  Month and Tasks, Mine and Whole chapter (Profile's About, Points and Hours were one until Paul
  made them two numbers that open pages, 2026-12-14). It is one small switch,
  the current view on the held grey, never the chapter's colour. The legacy `ViewLabels` rule and its
  lint bind legacy screens only; a switcher over a list is still banned.*
- **One create button, one look, everywhere.** Every "New …" action is the same shared component with
  the same icon, style and wording pattern ("New event", "New minutes", "New task"), on web and phone.
  A filled pill on one page and an outlined button on the next is a defect. On web it is
  `<NewButton thing="event" />` (`components/ui/new-button.tsx`, outlined accent, Paul's pick 11-19), and
  a page's main action that isn't "New" (Log hours, Upload, Adjust points) is
  `<Button variant="action">`; both exist since #5686 (merged 11-19). No lint rule rejects a
  hand-rolled `<Button>New …</Button>` (checked against `packages/eslint-config/ui-rules.js` and
  `apps/web/eslint.config.js`, 2026-12-01), so that one is caught in review. On the phone's pushed
  screens it is the floating glass "+" (`ScreenShell`'s `createAction`); on the four tabs that spot is the
  tab bar's quick-actions "+". Whether the phone moves it into the header is open with Paul (11-19).
  (11-05, 11-19, P8.2) *Changed (2026-12-01), from Paul's 11-27 and 11-28 rulings: one create control
  with one look stays the rule, but on the boards it is the white filled main button (principle 25 and
  § 7's accent line; R2Month's "New event" is the boards' `.btn`), not outlined accent; `NewButton` and
  its outlined-accent style are the legacy tree's.*
- **Every page beside chat can close** (`ToolPageHeader`'s close; Escape too), and its title sits in its
  own 48px header at `lg` (1024px) and wider, paired with chat's channel header (1056px until 11-24,
  #5946). Top-level pages show the title alone, no chapter-name prefix; only Settings pages read
  "Settings › X". (11-05, 11-11)
- **A page beside chat works at every width chat leaves it, down to the 375px floor.** "yikes", on Rush's
  board with chat open: four fixed columns cut the one holding prospects off mid-card, the header's views
  ran under its count and the title vanished. The title and the views keep their room and the actions
  fold first (glyphs, then one View menu); a board's columns share the width and empty ones fold; a table
  drops its least-read columns before its ⋯ scrolls off; a row's title never gives way to its facts.
  The widths to capture are in [`review-checklist.md`](review-checklist.md) § 2. (11-24)
  *Changed 2026-12-16 (#6763): in a header below 472 whose controls still crowd the title, the side
  panes' symbols and then the views go behind the header's "...", so the title keeps its letters; Filter
  stays in the row, and wider, or when nothing crowds, the views keep their room as before.*
- **Keep pages beside chat (the split).** Only Settings, which needs the room, is full width and opens
  its tools inside itself, not in drawers. (11-11, 11-12) *Changed 11-25 by Paul (#6032): both Settings
  pages, Chapter settings and the member's own, take the full width, so a rail stands as a column.*
  *Changed (2026-12-01), Paul 11-30 (1:02 PM and 11:36 AM, `MANIFEST.md` § Rulings after the boards):
  Settings is no longer two pages. On web it is one window over the app holding one list in two
  groups, User and Chapter, with no switch between them; your own menu at the foot of the sidebar
  opens it at User and the chapter's name opens it at Chapter (R12You, R12Member, R12Chair). On the
  phone the same pages are two lists, yours from Profile and the chapter's from the chapter's page
  (R12Phones).* *Changed 2026-12-10 by Paul (#7573): the groups read "Your settings" and "Chapter
  settings", the Chapter group's clusters are named, and no two pages share a name ("Chapter chat",
  "Chapter Intelligence"); `MANIFEST.md` § Rulings after the boards.*
- **No overlay side cards, ever.** "I NEVER WANT TO SEE ANOTHER ONE OF THESE SIDE CARDS." A record or a
  form docks in place (`Panel docked`); a short question is a centred dialog; a quick list is a dropdown
  under its button; a name opens a profile popout; the bell is a popover; Catch me up is inline in the
  channel. (11-12, 11-19)
- **Rare controls a couple of taps away behind `⋯`**, never on the header or the row: settings, mute
  state, rename, move, report. Don't expose everything at once. (11-06, P3.4, P3.5) A rare action
  never gets a loud button: Edit profile lives in the menu, Profile's gear since 12-14. (11-30)
- **A thing has one page, and every action on it lives there**, however you arrive; a row only opens it
  and keeps at most its one most-used action. (11-28, principle 1)
- **Destructive actions never sit in a record's body or footer.** An action aimed at a person lives in
  the header's `⋯`, comes last, and is never offered against yourself. A big red "Remove member" card
  on a profile is the anti-pattern. (11-11)
- **Edit a thing where you're looking at it.** Roles from the member card; who-can chips on the module's
  page; no "go back to Roles" detours, and never the same setting in two places. Roles have one Settings
  page (manual groups were removed, #6290); Directory only reads. (11-07, 11-11, 11-19, P3.7)
  *Paul, 2026-12-16: a record's own words are changed where they are read, never by swapping the page for a form ("I don't want to watch my app redraw the whole screen just to edit the title"), and a hover or a press must show they can be: a fill, a pencil and the part's word (the event page's head, `InPlaceText` on web).*
- **Scope a panel to what opened it.** Chat admin opened on a channel is about that channel, with no
  list of every channel, and reports at the bottom. (11-11)
- **Create forms are a borderless title plus property rows** (Type, When, Repeat, Location, Who's coming,
  Points, Description, Notes for an event), each opening its menu in place, identical on web
  and phone. Create is small in the header. No "More options", no big Cancel/Create footer. (11-19)
  *Changed (2026-12-01): an event's form has no Check-in row, because members no longer check in
  (Paul, 11-30, `MANIFEST.md` § Rulings after the boards; R15Calendar draws the form without it).*
  Changed in #5748 by shawnatomklein-eng, 2026-11-20: on both apps the rows sit in three framed groups
  on the raised surface; on web every clickable value is a quiet chip with the control edge (a chevron on
  a menu), and the phone keeps its row chevrons
  ([`components.md` § Property rows](../../../spec/ui/design-system/components.md#property-rows)).
  *Changed 11-20 by Paul: the phone commit is the floating glass action bar and the web one names the
  thing; see § 9.*
- **Record pages read top-down in the order people use them.** An event is details, then agenda, then
  attendance; a series is one Repeat row and a "Next Friday" link, never a list. (11-19)
  *Changed 11-22 by Paul: a record page also follows its clock. An event shows who's coming before
  check-in opens, leads with check-in and the roster while it's open, and opens on who came after; a
  section nobody can act on yet (a roster a month out) stays off the page.*
  *Changed (2026-12-01), Paul 11-28 and 11-30 (`MANIFEST.md` § Rulings after the boards and the notes
  under Round 3): the page still follows its clock, but there is no RSVP and no member check-in or
  code. Before the event the page shows who is expected and the excuses. While it is on, it leads with
  who is here and who is missing, and the organizer's one main button is Take attendance. Afterwards
  it opens on who came. Attendance is changed through one Edit attendance button with Here, Late and
  Excused.*
- **Long content is scannable:** one meta line, a short summary (3 bullets or fewer), collapsible topic
  rows, a pinned jump bar, sticky title and primary action. "Nothing stands out" is the failure.
  (11-16 to 11-19, minutes)
- **Big things are big.** A surface that scrolls, holds a growing list or shows a whole record is a
  `Panel`, not a cramped dialog. The image viewer is bare and full size, with no card, filename title or
  worded Download. (11-05)
- **A screen that fits never scrolls, and the keyboard never covers what is being typed.** On the
  sign-in screen Paul could drag the page ("I can LITERALLY SCROLL THE PAGE") and the keyboard hid the
  email field ("the classic I can't see what I'm typing"). A screen made of a picture, words and a few
  buttons sizes its picture to the height left over and scrolls only when its content truly can't fit;
  a field sits in `KeyboardAvoidingArea` and anything decorative steps aside while the keyboard is up.
  The onboarding frames do both (`join-frame.tsx` on each app). (12-18)

## 3. Lists and rows

- **Rows, not cards.** Compact, Slack-style one-line rows, "simple and FAST". A card around every row is
  P3.6. Excuses, suggested tasks and channel rows are one clean row each. (11-07, 11-15, 11-19)
- **A row carries the details people decide by, the same on both apps** (Paul, 11-19: "did a better job
  of showing details"): an event its start to end, a task how it repeats, its
  checklist and photos, a study session its zone, a document its effective day. Still one row: the
  facts sit in its muted meta line, in the same words and order on both apps, read through one shared
  helper (`taskRowFacts`, `formatEventRowTime`; an event row reads
  `formatEventRowTime`, which says "All day" or "Time TBD" for a dated event, #6098). A pane too narrow to draw a fact
  still speaks it to a screen reader. (11-19) *Changed (2026-12-01): "Check-in is open" is no longer an
  event row's fact, because members no longer check in and there is no RSVP (Paul, 11-28 and 11-30,
  `MANIFEST.md` § Rulings after the boards); `CHECK_IN_OPEN_LABEL` stays in the legacy tree only.*
- **Chat home's channel rows show no date and no message preview.** Read rows are muted gray, unread
  rows bold white with a pip (11-07, 11-11). The Messages screen's conversation rows are the exception:
  they show the last line and when it was sent, WhatsApp-style (changed in #5519, 2026-11-18;
  `spec/ui/mobile/screens.md`).
- **Every row with actions has a menu:** right-click on web, long-press with a haptic on the phone, in
  Frapp's own glass menu (`ItemActionsMenu`, `GlassMenu`, web `RowMenu`). No hover-only pins. Delete is
  red and last. (11-06, 11-18, P7.4) *Changed (2026-12-01) by Paul (#6445): the rule stands, and the
  glass menu is the legacy phone's; in the new app a menu is a solid floating layer (§ 7).*
- **Reorder by dragging with feel** (the held row lifts and tilts, rows slide apart, a slot shows where it
  lands), on both platforms. Up and down arrows read as cheap: "arrows" were called bad on 11-19. (11-11,
  11-19)
- **Real scale:** 150 members, 109 roles with 28-character names, 38 channels, 4,000 messages in one
  channel. Long names truncate as designed, chips cap at one or two plus a count, lists over about 15 get
  search or grouping, counts stop at 99+. (P5)
- **Find a channel without scrolling.** A folded category keeps its unread and mentioned channels in view,
  and a heading's menu folds or unfolds every category; Find (Cmd/Ctrl+K or Cmd/Ctrl+F) and the phone's
  Search open on Unread, then Recently opened, and match a channel from the first letter. Nothing sits over
  the channel list to do it ([`search.md` § Jump to a channel](../../../spec/behavior/search.md#jump-to-a-channel),
  [`chat/README.md` § Sidebar arrangement](../../../spec/behavior/chat/README.md#sidebar-arrangement)).
  (11-25, #6053)
- **Search results are dated**, and Find is a centred dialog on web. (11-05)
- **A chat reply is linked to what it answers, Discord-style.** A line runs from the reply's face up into
  its quote: the quoted author's small face, their name in their role's colour, and one line of their
  words, which a click or tap jumps to (paging back for an earlier one). Bubbles draws the quote as a
  faint bubble of its own just above the reply's. A reply to a reply quotes the reply it answers, and the timeline stays flat
  ([`chat/README.md` § Reply threads](../../../spec/behavior/chat/README.md)). (12-17, #8205)
- **A ranking shows a tie once and marks your own row.** Eleven members on 0 never read as eleven
  "#3"s: the first of the tied rows carries the place, the rest leave it blank, and each says the tie
  aloud; your own row wears the accent ([`points.md` § Standings](../../../spec/behavior/points.md#standings)).
  Your own place reads "#3 of 23 · 11 tied" everywhere, through `standingPlace`. (11-19, #5579)
- **No made-up school logo.** A school is drawn by its name and short name: no initials on a colored
  tile standing in for its logo, and no real logo either, which is the school's trademark. "Get rid of it
  or make it real." (11-25, #6066)

## 4. Controls and forms

- **lint** **No native date or time input on web.** Use `DateField` and `TimeField`. No field asks for the
  year unless it differs. The phone uses the platform's own picker, never a hand-drawn calendar or time
  chips. Times are not locked to 5-minute steps; an event's end keeps its length when the start moves.
  (11-06, 11-12, 11-16, 11-19)
- **lint** **No native `<select>` on web.** Use `Select` or a `DropdownMenu` that shows its state and
  sticks. (11-06) Which picker for which job: § 9.
- **lint** **No browser `confirm`, `alert` or `prompt`** (`window.`, `globalThis.`, or bare `alert` and
  `prompt`; a bare `confirm` is the usual local name for `useConfirmDialog`'s function, so check that one
  yourself). A destructive step uses `useConfirmDialog`.
- **Never "are you sure" on leaving a form. Keep the draft** (Gmail, Linear): Back, Escape, click-away or
  leaving the page keeps it; Cancel and Save drop it (`useKeptFormDraft`, `useKeptSheetDraft`). (11-13)
  *Changed 11-30 by Paul (11:01 AM): leaving still keeps the draft, and now marks it; Cancel, the X or
  anything else that would throw the draft away asks first ("Discard your changes?"), only when work would
  be lost.*
- **A main action is greyed until its requirement is met**, Mark done until the proof link is added, on
  every screen and platform. (11-28, principle 13)
- **No bare control whose result is a guess.** A choice is named (attendance is Here, Late, Excused);
  one named button opens a section's edit state ("Edit attendance") rather than a verb on every row.
  Known icons (compose, pencil, plus) need no word. (11-28, 11-30, principles 17 to 19)
- **Validate on blur or submit, never per keystroke.** Placeholders never contradict other fields; don't
  ask for the same thing twice. (11-06, P4.5)
- **Text is centred in its box**, inputs and points included: off-centre text was "a common issue ALL
  OVER THE PLACE". (11-06)
- **Words for primary verbs only.** An icon says Download, Copy or Close; pickers and menus carry no
  Cancel and no title. (11-05, P3.6)
- **No heading that names the picked option** when the picked row already shows it in colour
  ("Notifications: every message" over a list whose Every message row is lit). A screen reader gets it
  from the list's name and the row's selected state. (11-30)
- **No helper sentence under a control** whose label already says it: "you don't need to explain how
  each button works." (11-07, P1.2)
- **Show nothing for an option that's off** (quiet hours off shows no times). (11-06)
- **One shared picker per job:** the "Who" picker (people with checkboxes, then groups or roles) and
  "Who's coming" (Everyone else first, then a row per role). Don't build another. (11-12, 11-18)
  *Changed 11-30 by Paul: groups are removed, so the "Who" picker is people, then roles.*
- **Never give a person a raw token, UUID or link to paste.** Offer email entry or the share sheet with a
  copy button. (11-06)
- **A fact is not a control.** What the viewer can't change is drawn as a fact: its value in words ("On",
  "30 days", "Purple", "Not set") with a small lock whose word, on hover, focus or a phone tap, says why.
  Never a greyed field, switch or picker for a permission reason, and never a "Your role can't…" sentence
  under a form or a "Locked ·" row line. A part of a page the viewer can only read says "View only" with the
  lock once, in its section header or at the top. Use `LockMark`, `ViewOnly`, `LockedValue` (`frapp/ui/locked`
  on both apps) and the `locked` prop on `Switch`, `SavedField` and `SavedNumberRow`; `disabled` is only for
  the moment (offline, a save on its way). A fact that needs no reason at all (a count, a date) is plain
  text, not a sentence rewritten each time; a status is a symbol with its word on hover. (Paul, 12-14:
  "there needs to be a clear difference between what is something you change and what's just a fact")

## 5. States

- **Loading draws the loaded layout's shape and colour** (web `page-skeletons.tsx`, phone
  `StateBlock`); no centred spinner, no generic card. (11-05, P4.3)
- **Pending is gray text or a dim in place.** No spinner row, no "sending" line, nothing that moves the
  layout; the typing line is reserved so the chat doesn't jump. (11-06, 11-11, P4.2)
  Changed 2026-12-07 by Paul (#3478): a video uploading in the composer's tray dims its frame and shows a
  ring that fills with what has gone up, since a video's upload runs for minutes; the tile keeps its size.
  Changed 2026-12-17 by Paul (#8179): every photo or file waiting in the composer sits inside the box, grey
  under the scrim with that ring until it is in, then at full brightness; Send stays grey until all are in.
- **Empty states keep the real layout at zero** and put the first action where the first item would go.
  A done state or a search miss is one inline line; a card survives only for errors. Don't "customise the
  shit that was already bad" with nicer copy on the same card. Hide features a member can't use or set
  up. (11-05, P1.3, P1.4) A place with nothing in it yet says what will be there: its glyph on a tile in
  its hue, a short title, one line, and the one action that starts it, not a card (phone
  `place-empty-state.tsx`; web has no shared one yet). (11-19, #5574)
- **Status is a symbol, the word on tap or hover:** a green check circle, a yellow waiting clock, a grey
  dash for excused, a red cross for absent. No text pills for status. (11-30, principle 7) *Added
  (2026-12-01, audit of Stage 0, #6440): late is the same yellow clock as waiting (R7Phones' Late and
  R9bHours' Waiting for approval are one glyph), told apart by its word; while attendance is being
  taken, Late is one of the three named choices and the held one is tinted yellow (R3Attend, R3Phones,
  R15Calendar).*
- **One connection indicator**, the pill in the sidebar's head (in the top bar below `lg`). Never draw your
  own offline notice. (11-06; changed 11-24, #5946)
- **Plain-words errors:** what happened and what to do, never a permission key, status code or raw
  provider error. "Your role can't …". (11-05, 11-06, P2.3)
- **No fake or placeholder identity:** real names and real avatars, never "Member 000000" or an account
  handle. A photo shows as the photo, not a filename and size. (11-06, 11-07, P2.4)

## 6. Words and dates

- **No abbreviations.** "Today", "Tomorrow", the weekday within the week, else "November 14", with the
  year only when it differs. Never "tmrw", "Sun" or "Oct 27" on an event, task or channel row. Format
  through `@repo/formatting`. (11-07) The Messages screen's last-sent time is its own format
  (`formatConversationTime`, #5519).
- **One duration format: "1h 5m".** A study session, a week, service hours and their totals read
  through `@repo/formatting`'s `formatMinutesRounded` on both apps, never "1.1 hrs" or "1.5 h"
  ("The same study session reads '1h 5m' on web and '1.1 hrs' on the phone"). (11-19, #5579)
- **No wall of text.** One line and a Copy button beats a paragraph nobody reads. (11-06, P1)
- **"Frapp", never "Signet",** anywhere a member can see. FIJI chapters never show Greek letters, system
  posts included. (11-04)
- **Push copy works from the lock screen:** who did what, and when, like a calendar invite; never just
  "New event". (11-06)
- **State facts, never narrate directions.** A push, Activity row or status line says what happened and
  what came with it ("Moiz finished: Book the venue", "1 photo · 10 points"), never what to do about it
  ("send it back if something's off", "Confirm to award 10 points"). The screen's own controls are the
  next step. Paul: "Please stop narrating like directions." (11-20, #5732)
- **A record says its state first.** A task, request or submission that someone acted on shows who did it
  and when right under its title ("Moiz Steenhuis marked it done today at 12:05 AM"), with what they sent
  under that, before its fields. History names the actor too. (11-20, #5732)
- **The same moment has the same words on both apps.** Shared strings live in a shared package. (P6.5)
- **Don't invent labels Paul won't use** ("Needs you" was rejected). Use the chapter's words. (11-13)
- **test** **A hover word names the thing in two to four words, never the rule behind it.** "Required
  event", not "Required: missing it counts as absent"; "Late", not "Late: arrived after check-in
  closed"; "Muted", not "Muted: you won't get pushes here". The rule's meaning goes in Settings or help.
  It is drawn as a small ink label (inverted, small type, a 4 corner, an arrow, no edge or shadow) so it
  never reads as a button. Both apps' `HoverWord` throw on a breaking word in tests (`hoverWordProblem`,
  `@repo/validation`); a time, a name or a quote is drawn `verbatim`. Owner:
  `spec/ui/design-system/frapp-ui.md` § HoverWord. Paul: "it should just say like this is a required
  event not like the logic behind it". (12-14)

## 7. Look

- **lint** **No emoji** in anything Frapp draws or writes, mockups and proposal pages included: lint checks
  every string in product source, specs aside. Members' own emoji are their content. (11-05)
- **Compact controls** from the control size scale (Chip 20, Row 28, Small 28, Field 32, List row 32,
  Settings row 36 on a mouse; 44 for touch), through the `h-control-*` tokens, never a literal `h-9`.
  "All the bubbles just feel way too big." (11-05, foundations §9) *Changed 11-26 by Paul: "buttons in
  general have been too big for too long", so the mouse column moved one step denser after Claude,
  Discord, Slack and Linear; labels stay 14 and touch stays 44 (#6115).* *Changed (2026-12-01): the
  scale above is the legacy UI's. The new tree's sizes, radii and type come from the picked boards
  (sidebar rows 40, channel rows 36, body text 15, panes rounded 20) through the new design system's
  tokens (cutover Stage 1); compact still holds, and lint rejects a literal size in the new tree.*
- **Section titles are small, muted and in sentence case**, with a fold chevron after the name: "Pinned ⌄",
  as Claude and Discord draw them. Never bold capitals or letter-spacing. `EYEBROW` in `text-muted` on
  web, `eyebrowStyle` in `muted` on the phone. "can we make the section titles smaller? more like claude
  and discord." (11-26, #6115) *Changed (2026-12-01): the boards keep small, muted, sentence-case
  titles, so the rule stands; `EYEBROW` and `eyebrowStyle` are legacy and the new tree draws its own.*
- **No giant full-width buttons.** A button is sized to its label, from the control size scale, never
  stretched across a profile, card, panel or page body. A person's profile puts Message beside the other
  actions as a compact button (iMessage, Slack and Linear profiles), not a bar under the name. Web and phone
  alike. Full width stays only on single-column sign-in and setup forms (Linear, Notion, Slack sign-in);
  a screen's commit is the floating glass action bar since Paul's call of 11-20 (§ 9), and a sheet's is the
  same centred pill at the sheet's foot (12-17, #8192). "Not a big huge
  button guy." (11-20, #5708)
- **Near-black neutral surfaces**, no warm yellow. On the phone every card sits one surface step down;
  tinted tiles only on You. (11-05, 11-11, 11-13) *Changed 11-30 in #5311 by shawnatomklein-eng, from Paul's
  "there's just a lot of lack of color on the activity page" (11-17): Activity's and the Calendar's lead tiles
  wear their kind's hue (an event its type's), never the state; `foundations.md` § A place's hue.*
  *Changed (2026-12-01): the boards set a near-black ground with Frapp's colour wash at the top behind
  glass chrome, solid raised panes on it (principles 23 and 24); dark only until after the beta (11-30,
  3:22 PM). The phone follows the same rule, so its cards no longer sit a step down: a group on a phone
  board is a pane raised above the ground, as on web. The tab the line above calls You is named
  Profile (Paul, 11-30, 11:50 AM, `MANIFEST.md` § Rulings after the boards).*
- **Every pane and every section has a hairline edge.** The sidebar, the page and chat each meet at a
  full-height `border` line; a page's sections (a summary card, then To do, then a list) are split by a
  hairline or sit in a bordered group, never by a heading and a gap alone. The fill steps stay soft; the
  line does the separating, at `--border` (18% white since 11-20). Phone alike: a section is a
  `ListSection` or a card, each edged. "more hairlines. I cant tell surfaces apart" (11-20) *Changed
  (2026-12-01), from Paul's pick of 11-28: panes no longer meet at a shared line. Each is a solid,
  rounded pane floating with space around the edges and between panes (the gap separates them), edged
  by a faint line; "what I like most is the space around the edges and the general floating feel with
  space between each component" (principle 23).*
- **The accent goes only where `foundations.md` § Where the accent goes allows it.** Scrollbars, mention
  chips, hover fills and icons blend in. (11-05, 11-06) *Changed 11-27 and 11-28 by Paul: the chapter's
  colour marks only what is selected, on or a link, plus the chapter's mark; the main button is white;
  Frapp's gold only where Frapp speaks as itself; an event's colour comes from its type, from a fixed set
  (principle 25).*
- **Mobile chrome is floating glass** (the Bevel direction): glass tab pill, round glass "+", glass back
  capsule; nothing glass inside content; no glows or shadows. (11-05, 11-06) *Changed 11-28 by Paul
  (picked): glass chrome on every platform, not only the phone: the web sidebar, bars, headers and menus
  are glass, and anything read sits on a solid floating pane. Nothing glass inside content still holds.
  A floating layer (a menu, a popover, a dialog) casts a soft dark shadow, as the boards draw it.*
  *Changed (2026-12-01) by Paul (#6445): menus, popovers and dialogs are solid, as the boards draw
  them; glass is the sidebar, bars, headers and the tab bar.* The phone's "glass menu" in § 3 and § 9
  (`GlassMenu`, `ItemActionsMenu`) is the legacy phone's menu, which the new tree does not follow.
- **Nothing the browser or the system draws shows through.** "The scrollbars, and every default component we
  use, need to be styled for our app." Scroll bars, selection, focus, autofill, native controls and tooltips are
  styled once from the tokens for the whole new tree, on web, the desktop app and the phone, never per screen
  ([`frapp-ui.md` § What the browser draws](../../../spec/ui/design-system/frapp-ui.md#what-the-browser-draws)).
  **lint** rejects a `title` tooltip in the new tree. (12-03, #6721)
- **One left edge, one inset inside a control, and one height per size.** A screen has one left edge:
  the gutter, section headings, field labels, hint lines and the borders of groups, fields, buttons and
  bars all start at the same x (the phone's `screenInset`; a web pane's `panePad`, or a side pane's `sidePanePad`, which its
  header and body share, #6769; a sheet's and a dialog's own edge inside them). Inside a box, the text or the symbol before it starts at one inset
  (`controlInset`) in every field, search box, picker and row. Controls side by side are the same
  height: a switch's outer height is its button's. A control in a row is centred on the row, with the
  same gap on its right as the row's words have on the left. What scrolls under a floating bar ends
  with the bar's room, which the phone's `Screen` adds (a screen never sets it). All of it by token, never a number, so every corner-and-spacing set
  draws it, and it is held in the components, never fixed screen by screen: "the phone should always
  feel aligned correctly". Web and the phone alike
  ([`frapp-ui.md` § Edges and heights](../../../spec/ui/design-system/frapp-ui.md#edges-and-heights)).
  (12-03, #6706)
- **"You are here" is a held-grey lens with the chapter's colour on its symbol and word, never a
  coloured fill.** The phone's selected tab sits on a grey lens that fills its slot, an even margin inside
  the bar; every tab keeps its word; Profile is your face over its word; the plus stays its own glass
  circle beside the bar. Web's sidebar marks its current place the same way. "It feels a bit tacky: the
  selected colour barely covers the word Calendar" (12-03, #6707; Slack, WhatsApp and Telegram on iOS 26).
  A selected channel in the channel list keeps the chapter's fill, as the boards draw it.
- **Status colours and shapes match across apps.** (P6.2)
- **Motion comes from the four shared classes** (micro-feedback, standard transition, context shift,
  signature) in `foundations.md` § 11, never a one-off duration or curve. Signature is only for the few
  deliberate fun moments its catalog lists. (11-05, 11-06)
- **Icons are drawn glyphs** from the duotone set, consistent per meaning across the app ("just be
  consistent"). (11-05) *Changed (2026-12-01): consistency stands; the glyphs are the line symbols the
  boards draw, set by the new design system (Stage 1), and reactions and markers are line symbols too
  (principle 10).* *(2026-12-14, Paul: "if you're gonna make the appearance icon a color palette on the
  web, make it a color palette on the mobile device")*: one action is one icon on web and phone. Name it
  by meaning in `packages/theme/src/symbols.ts` and draw it through `S` (web) or `Symbol` (phone); lint
  refuses an icon-set import anywhere else in the new tree, and a new meaning never borrows an icon
  another meaning already uses (#7952).
- **Simplicity to a degree.** A moment that matters (joining, a bid, the first day) gets real art,
  motion and care, drawn in full detail; a bare screen with a gradient and a button is "past that
  degree". (11-30, principle 28)
- **The first screen is the brand's best moment, not a form.** Frapp's crest over the words, a house
  whose lights come on, and only the ways in: no paste row, no fine-print hint, nothing a newcomer has
  to read twice ("This is NOT what the first impression of Frapp should be"). A sign-in button for
  Apple or Google carries that company's own mark. (12-18)
- **A list of things that came along is a sentence, not chips.** Chips read as buttons; three that do
  nothing are the "3 lil pills" Paul called out on Welcome back. Say it in one line. (12-18)

## 8. Navigation and gestures

- **Swipe back on every pushed screen**; Android back closes the top sheet; Escape closes the top layer on
  web. (11-06, P7)
- **Every page has a visible way back, and the sidebar says where you are.** A web page draws its title
  and its X in the page header; a page under a section (a meeting's minutes under Meetings, Bulk upload
  under Backwork) lights that section's sidebar row, and the row then goes back to its list. A phone
  screen draws its back row or a close, never only the swipe. "I'm in a minutes tab under meetings but
  there's no way for me to x out or to go back, nor is meetings selected on the side bar … what is
  allowing stuff like this to slip through?" (11-20). Checked on every route by
  `apps/web/components/layout/every-page-has-a-way-back.spec.ts` and
  `apps/mobile/lib/every-screen-has-a-way-back.spec.ts`: a new page fails there until it has both.
  *Changed (2026-12-01): the rule stands and its examples are the legacy sidebar's. The new sidebar is
  Messages, Calendar, Resources, More (Paul, 11-30, 1:54 PM), there is no Meetings page (minutes are
  on the meeting's page), and the boards light the row a page lives under: an event's page and a
  meeting's page light Calendar (R3Event, R7Meeting), Documents lights Resources (R4Docs), and
  Recruitment, which More holds, lights More (R14Board). The two specs above walk the legacy routes
  for their title, close and sidebar row (`app/(dashboard)` on web, the files directly in `app/(app)`
  on the phone). They can't read the new shell yet, so each also lists every page in the new tree
  (`app/(frapp)` on web, `app/(app)/(frapp)` on the phone) and fails one that isn't named in its
  `NEW_TREE_OWES` with what its stage must add: a new page there fails until it is named, or until
  the walk is taught the new shell. The address spec below holds a new-tree page to the address
  table in the same way.*
  *Changed (2026-12-01, #6446): the phone's walk now reads the new tree's back control. A new phone
  screen passes when the `Header` it hands its `Screen` has `lead="back"` or `lead="close"`; give it
  one rather than a line in `NEW_TREE_OWES`, which is only for a screen with nothing under it to go
  back to. Web's walk still works by the list.*
- **Everything that draws its own back arrow or X has an address; Back does what that arrow does.** A folder, a
  record, an editor, a Settings page or a named view is in the web address's query, so Back, a reload and a shared
  link land on it (Paul, 2026-11-25, #6034; `spec/ui/web-dashboard/README.md` § Addresses). Every route and
  its listed parameters are checked against the spec by `apps/web/components/layout/every-page-has-an-address.spec.ts`.
- **Opening a notification doesn't stack the screen on itself.** (11-07)
- **On a phone, the app is the only way in.** An invite link opened in a phone's browser leads to the app
  (open it, or get it), never to signing in on the web, so a new member signs in once and is asked each
  onboarding question once. "Way too many clicks", after a new member signed in on both the app and the
  browser and was asked his name twice ([`onboarding.md`](../../../spec/behavior/onboarding.md)).
  (11-21)
- **Several sections to fill in is a pushed screen on the phone, not a sheet.** A sheet is for one short
  pick or action over what's under it; a profile or settings page with sections opens as its own screen with
  a back row, on the page background ("not sure a sheet is the move here", on Finish your profile). (11-20)
  *Changed 12-17 by Paul ([#8192](https://github.com/frapplive/Frapp/issues/8192)): a sheet that already
  holds a few sections (Prospect details, New channel, Points adjust) stays a sheet, because "more screens
  means more maintenance". A profile or a settings page is still a screen.*
- **A phone sheet holding a form has no Cancel.** Its commit is one centred pill at the sheet's foot
  (`Sheet`'s `commit`), above the keyboard; a tap outside, a drag down or Back closes it and asks "Discard
  your changes?" first when work would be lost. Its title is in the sheet's head, in the one style, and
  everything in it starts at the sheet's 14 pt edge. (12-17, Paul's picks on the sheets concept, #8192)
  A sheet that only shows something closes by a round glass X in its head, not Done, which is for
  finishing a pick ("Instead of done on info sheets, just show a glass x", 12-17).
- **Standard affordances everywhere:** right-click, long-press, share sheet, pull to refresh, drag a file
  onto chat. As obvious as Discord or iMessage on day one. (11-06, P7)

## 9. One component per job

Paul, 2026-11-20: "there's like 12 different ways of doing dropdowns and menus and settings across the
app … every screen you go to is a different fucking system", and "it's overwhelming to me". The count
that day was 57 patterns on web and 44 on the phone for five jobs. Each job now has one component per
app; build with it, and never draw a sixth way. The anatomy, the variants and the research behind each
are canonical in [`components.md` § 13](../../../spec/ui/design-system/components.md#13-one-component-per-job);
the plan and the screens still to migrate are #5739. A site not yet migrated is debt, not precedent.

- **Picking a value:** web `Select` (or `SearchablePicker` for a long list), phone `OptionSheet`. The
  field shows its current value; search appears past 8 options; no Save or Cancel. `SegmentedChoice` /
  `Segmented` only for 2 to 4 short choices that stay visible inside a form, never to change a page's
  view (§ 2, 11-24), and neutral since 11-24: the held answer is a raised card step, never the accent;
  swatches only for a look (accent,
  background, density). Never a hand-drawn radio list, and never filter chips used as a form picker.
- **lint** (partly) **Acting on a thing:** one action menu. Web: `RowMenu` (right-click plus the row's ⋯) and
  `ActionMenuButton` (a header's ⋯), the same entries. Phone: the glass menu (the legacy phone's; the new app's menu is solid, § 7, 2026-12-01), `useItemMenu` for a row's
  long-press and `openItemMenu` from any other press (a ⋯, a value row, a repeating item's "this one or
  all upcoming"). The phone has no other menu system: no iOS system sheet, no Android dialog list (Paul,
  11-20: the system menus "take up almost the whole screen"). Most used first, at most three groups, Delete red and last and confirmed.
  Right-click and long-press are shortcuts, never the only way in; the screen's main action is a visible
  button, and a menu of one or two items becomes buttons. Never the iOS system action sheet, an Alert
  with three or more buttons, or a bottom sheet of actions. A chat message's long-press sheet with its
  reaction row is the one exception. Lint catches only a hand-drawn ⋯ icon or a `ui/context-menu`
  import on web, and `ActionSheetIOS` or an inline Alert of three or more buttons on the phone; the rest of this rule is checked in review.
- **A chapter's own list of types** (event types, document types) is one Type menu on both apps: find,
  `Create “…”`, and each type's edit view (pencil on its row) inside the menu that applies it. Never a chip
  row, a separate "Edit types" popover, or an explainer header over the list (Paul, 11-22: "yo what is
  this?"; [`components.md` § Type menu](../../../spec/ui/design-system/components.md#type-menu-a-chapters-own-list-of-types)).
- **Settings:** web `SettingsGroup` and `SettingsRow` (`components/shared/settings-row.tsx`), phone
  `ListSection` and `ListRow`. A row is a label, at most one muted line, and one trailing thing: a switch,
  a value that opens the picker, or a chevron. **Settings save on their own** (Paul's pick, 11-20): a
  switch or a pick the moment it changes; typed text on Enter or leaving the field, with a quiet "Saved",
  and Escape puts the old text back. No Save button on a settings page.
- **Filtering a list:** web `FilterMenu` and `ActiveFilterChips` (`components/shared/filter-menu.tsx`):
  search, one Filter button with its count, and the view switch, in the page header; the filters that are
  on show as removable chips under the header, with Clear all once two or more are on (the menu always
  has it). Sort is a row in the menu. Phone: the search field, one Filters chip, and `FilterSheet`
  (`components/filter-sheet.tsx`) with the same rows in the same order ending in "Show 23 members",
  plus `ActiveFilterChips` under the search; both apps draw `FilterRow`s from `@repo/hooks/filter-rows`,
  and a screen on both builds its rows in one shared function (the Directory's
  `directoryFilterRows`, #5739). A list that splits into two or three named sets people switch between all day (Actives /
  Alumni, All / Unread) is a view, not a filter, and its views are the plain labels beside the title
  (§ 2), `ViewLabels` on both apps. *Changed 11-24 by Paul: until then this read "a segmented view switch"; the boxed switch is no
  longer a way to change views.*
  *Changed (2026-12-01) by Paul (#6445): in the new app a page's views are a rounded switch in the
  header, as the picked boards draw it (R2Schedule, R2Month, R15Required, R15Profile); the legacy `ViewLabels`
  rule binds legacy screens only; a switcher over a list is still banned.*
- **Creating and editing:** a borderless title plus property rows (§ 2), on the record itself when
  editing, saved per row. **Phone commit is the floating glass action bar** from task approval
  (`TaskActionBar`; Paul, 11-20: "i like the one for the task approval a lot and how it has options
  embedded"): one labelled pill with its glyph and verb, plus icon buttons for related options, each a
  glyph everyone reads the same or else in the ⋯. In a sheet the same pill and options sit at the
  sheet's foot, solid, not on glass (12-17, #8192). **Web commit is one small labelled button at the
  header's trailing edge** that names the thing ("Create event", never "Create") and, while it can't be
  pressed, is dimmed and says why ("Add a title first"); a long page form also ends with it. A short
  question (rename, report, confirm) is a centred dialog with compact buttons on the right.
- **Ground a new pattern in research, not only in other apps** (Paul, 11-20: "PLEASE REVIEW GOOD UI
  DESIGN RESEARCH BEFORE DOING ANYTHING WITH THE STANDARDS. NOT JUST OTHER UIs"): Apple's Human Interface
  Guidelines, Nielsen Norman Group, Baymard, Material. Name the guideline in the PR beside the apps.
