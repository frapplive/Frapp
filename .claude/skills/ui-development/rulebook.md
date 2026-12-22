# The owner's UI rulebook

Paul's UI rulings, written as rules to follow without being told again. He has given most of them
more than once, and repeating them is what this file exists to stop. Each line is the rule as it
stands now. Who said it and when is in git history, not here.

How to read it:

- The principles and the eight checks every screen passes (P1 to P8) are [`principles.md`](principles.md).
  This file holds the concrete rulings behind them.
- The look is the picked boards in `spec/ui/reference/`, with the rulings in its `MANIFEST.md`.
  Where a board draws something differently from a line here, the board wins, and the PR that builds
  the screen fixes the line. The component for each job, and the rules it carries, is in
  [`spec/ui/design-system/frapp-ui.md`](../../../spec/ui/design-system/frapp-ui.md).
- Where a spec under `spec/ui/` or `spec/behavior/` owns the detail, the spec is canonical and the
  line here points at it. A new ruling changes the owning spec and adds or edits its line here.
- A rule here beats a pattern already on screen. Code that breaks a rule is debt, not precedent.
- **lint** marks a rule `packages/eslint-config/ui-rules.js` enforces, and **test** a rule a component
  or spec enforces. The rest is on you and the [review checklist](review-checklist.md).
- These are heuristics with a reason behind each. When a case isn't covered, follow the reason, not
  the nearest wording.
- Shawn, Winston or Evan may change a look or layout ruling in a PR. The PR edits the line here and
  adds "Changed in #N by <login>, <date>", as `AGENTS.md` § ADR discipline says.

## 1. How to work (the process rules)

These cause most of the iterations, so they come first.

1. **Fix the class, not the instance.** When Paul names one problem on one screen, find every screen
   with the same problem, on web and on the phone, and fix them together or file the rest
   ([review checklist § Sibling sweep](review-checklist.md#3-sibling-sweep)).
2. **Real use, not the literal ask.** Frame each feature around who uses it, how often, at real scale,
   and what Discord, iMessage or Google Calendar taught them to expect. Take the intent of what Paul
   says, not the minimum. Walk the flow yourself as a member and as an officer.
3. **Three people, every screen:** the average member (about 3 events and 1 or 2 tasks a week), a
   committee chair (plus their committee's meetings, tasks and reviews), and an exec (every committee,
   8 or more tasks, a queue to sign off), plus the member with nothing at all (P5.7 to P5.9).
4. **Research comparables first** and name them in the PR: Slack, Discord, Linear, Notion, Google
   Calendar, Apple's own apps; GreekTrack, OmegaFi, GroupSpot for chapter features.
5. **High effort.** Start from the existing components and push past them where they fall short. Never
   ship a minimal reskin.
6. **Web and phone are one product.** Every UI change lands on both in the same PR, with the same
   structure, options, wording and order. Shared words and orders live in `@repo/validation`, shared
   logic in `@repo/hooks`. A platform that can't follow yet gets a filed issue named in the PR (P6).
7. **Be bold.** An existing pattern is not a reason.
8. **Recommend, don't hand over options.** Recommend one and build it. A real decision goes on its own
   decision card with a recommended option.
9. **Show it at planning.** A visual change gets a concept page of the real screens when it is planned
   (`SKILL.md` § Proposing a UI change), not screenshots after building. A screen a picked board
   draws needs no page; its PR names the board and every departure from it.
10. **Don't re-propose what Paul rejected:** a grey surface ladder, removing pages beside chat, overlay
    side cards, message previews on chat home's channel rows, a switcher over a list, and any board the
    reference manifest lists as not exported.
11. **One screen at a time in a concept round.** Don't start the next while Paul reviews the current one.
12. **Mobbin first.** Before drawing, study how apps people already use handle the screen and its flow,
    and name them in the PR.

## 2. Page layout

- **Page actions live in the page's header**, never on a row of their own: search, Filter, the view
  switch, export and the create button sit beside the title (Linear, Notion, Slack). Only a control
  that needs the page's width stays in the body (P8.1).
- **A list opens on the viewer's own items, and nothing sits between the header and the first item.**
  A create row appears only after New is pressed.
- **No switcher over a list.** A different list is a different row or page. A page's two or three views
  are one small rounded switch in the header, the current view on the held grey, never the chapter's
  colour.
- **One create control, one look.** Every "New …" action is the same component with the same icon and
  wording ("New event", "New task"): the white filled main button. A phone screen's create is its
  header's or tab bar's "+".
- **Every page beside chat can close** (its X, and Escape). Top-level pages show the title alone.
- **A page beside chat works at every width chat leaves it, down to 375px.** The title and the views
  keep their room and the actions fold first; a board's columns share the width and empty ones fold;
  a table drops its least-read columns first; a row's title never gives way to its facts. When the
  header still crowds the title, the side panes' symbols and then the views go behind the header's ⋯.
  Widths to check: [`review-checklist.md`](review-checklist.md) § 2.
- **Pages sit beside chat.** Settings is the exception: on web, one window over the app with "Your
  settings" and "Chapter settings" as two groups and no two pages sharing a name; on the phone, two
  lists, yours from Profile and the chapter's from the chapter's page.
- **No overlay side cards, ever.** A record or a form docks in place; a short question is a centred
  dialog; a quick list is a dropdown under its button; a name opens a profile popout.
- **Rare controls sit behind ⋯**, never on the header or the row: settings, mute, rename, move, report.
  A rare action never gets a loud button (P3.4, P3.5).
- **A thing has one page, and every action on it lives there**, however you arrive. A row only opens it
  and keeps at most its one most-used action.
- **Destructive actions never sit in a record's body or footer.** An action aimed at a person lives in
  the header's ⋯, comes last, and is never offered against yourself.
- **Edit a thing where you're looking at it,** and never the same setting in two places (P3.7). A
  record's own words are changed where they are read, never by swapping the page for a form; a hover
  or press shows they can be (a fill, a pencil and the part's word).
- **Scope a panel to what opened it.** Chat admin opened on a channel is about that channel.
- **Create forms are a borderless title plus property rows**, each opening its menu in place, in framed
  groups, identical on web and phone. No "More options" row.
- **Record pages read top-down in the order people use them, and follow the clock.** Before an event
  it shows who is expected and the excuses; while it is on, who is here and who is missing, with Take
  attendance as the organizer's one main button; afterwards, who came. A section nobody can act on yet
  stays off the page.
- **Long content is scannable:** one meta line, a short summary, collapsible topic rows, a sticky title
  and main action. "Nothing stands out" is the failure.
- **Big things are big.** A surface that scrolls, holds a growing list or shows a whole record is a
  pane, not a cramped dialog. The image viewer is bare and full size.
- **A screen that fits never scrolls, and the keyboard never covers what is being typed.** A screen of a
  picture, words and a few buttons sizes the picture to the height left and scrolls only when it truly
  can't fit; a field sits in `KeyboardAvoidingArea` and decoration steps aside while the keyboard is up
  (the onboarding frames, `join-frame.tsx`, do both). (12-18)

## 3. Lists and rows

- **Rows, not cards.** Compact one-line rows. A card around every row is P3.6.
- **A row carries the details people decide by, in its muted meta line,** in the same words and order
  on both apps through one shared helper (`taskRowFacts`, `formatEventRowTime`). A pane too narrow to
  draw a fact still speaks it to a screen reader.
- **Chat home's channel rows show no date and no preview.** Read rows are muted, unread rows bold with a
  pip. Messages' conversation rows are the exception: last line and when, WhatsApp-style.
- **Every row with actions has a menu:** right-click on web, long-press with a haptic on the phone, in
  Frapp's own menu. No hover-only controls. Delete is red and last (P7.4).
- **Reorder by dragging with feel** (the row lifts, rows slide apart, a slot shows where it lands).
  Never up and down arrows.
- **Real scale:** 150 members, 109 roles with 28-character names, 38 channels, 4,000 messages in one
  channel. Long names truncate, chips cap at one or two plus a count, lists over about 15 get search or
  grouping, counts stop at 99+ (P5).
- **Find a channel without scrolling.** A folded category keeps its unread and mentioned channels in
  view; Find and the phone's Search open on Unread, then Recently opened
  ([`search.md` § Jump to a channel](../../../spec/behavior/search.md#jump-to-a-channel)).
- **Search results are dated.** Find is a centred dialog on web.
- **A chat reply is linked to what it answers, Discord-style**: the quoted author's face, name and one
  line, which jumps to the original ([`chat/README.md`](../../../spec/behavior/chat/README.md)).
- **A ranking shows a tie once and marks your own row**, through `standingPlace`
  ([`points.md` § Standings](../../../spec/behavior/points.md#standings)).
- **No made-up school logo.** A school is its name and short name; no initials tile, no real logo.

## 4. Controls and forms

- **lint** **No native date or time input, and no native `<select>`, on web.** Use the date, time and
  picker components. No field asks for the year unless it differs. The phone uses the platform's own
  date picker. Times aren't locked to 5-minute steps; an event's end keeps its length when the start
  moves.
- **lint** **No browser `confirm`, `alert` or `prompt`.** A destructive step uses the confirm dialog.
- **Leaving a form keeps the draft** (Gmail, Linear). Cancel, the X or anything that would throw work
  away asks "Discard your changes?" first, and only when work would be lost.
- **A main action is greyed until its requirement is met**, on every screen and platform.
- **No bare control whose result is a guess.** A choice is named (attendance is Here, Late, Excused);
  one named button opens a section's edit state rather than a verb on every row. Known icons need no
  word.
- **Validate on blur or submit, never per keystroke.** Don't ask for the same thing twice (P4.5).
- **Text is centred in its box**, inputs included. On the phone a field never takes `text()` alone:
  one line takes `entryText`, several take `useEntryPad` (2026-12-19; `frapp-ui.md` § Field).
- **Words for primary verbs only.** An icon says Download, Copy or Close; pickers and menus carry no
  title (P3.6). Cancel is a word wherever the platform writes one: beside an iPhone search field,
  after a form sheet's title (Paul, 2026-12-19, retiring the rule that forbade it).
- **No heading that names the picked option** when the picked row already shows it.
- **No helper sentence under a control** whose label already says it (P1.2).
- **Show nothing for an option that's off.** A control that can never work, or that only says a
  feature is off or coming soon, is left out, not drawn disabled (App Review 2.1).
- **One shared picker per job:** "Who" (people, then roles — used by events, tasks, and a channel's Who can see and Who can post, with people turned off on categories) and "Who's coming" (Everyone else first,
  then a row per role). Don't build another.
- **Never give a person a raw token, ID or link to paste.** Offer email entry or the share sheet.
- **A fact is not a control.** What the viewer can't change is drawn as a fact: its value in words
  with a small lock whose word says why. Never a greyed control for a permission reason, never a
  "Your role can't…" sentence under a form. A read-only part of a page says "View only" once.
  `disabled` is only for the moment (offline, a save on its way)
  ([`frapp-ui.md` § Locked](../../../spec/ui/design-system/frapp-ui.md#locked)).

## 5. States

- **Loading draws the loaded layout's shape** (skeletons); no centred spinner (P4.3).
- **Pending is grey text or a dim in place.** Nothing moves the layout. An upload in the composer dims
  its tile under a ring that fills, and Send stays grey until everything is in (P4.2).
- **Empty states keep the real layout at zero** and put the first action where the first item would go.
  A done state or a search miss is one inline line; a card is only for errors. A place with nothing yet
  says what will be there and offers the one action that starts it. Hide features a member can't use
  (P1.3, P1.4).
- **Status is a symbol, its word on hover or tap:** a green check, a yellow clock (waiting, and late),
  a grey dash for excused, a red cross for absent. No text pills for status.
- **One connection indicator.** Never draw your own offline notice.
- **Plain-words errors:** what happened and what to do, never a permission key, status code or raw
  provider error (P2.3).
- **A failed action is an error toast, never a line on the page**
  ([`frapp-ui.md` § Toast](../../../spec/ui/design-system/frapp-ui.md#toast), which has what stays in place).
- **No fake or placeholder identity:** real names and faces; a photo shows as the photo (P2.4).
- **A failed load is never a zero.** A count or total that couldn't be read shows a dash and says
  so, and a part that couldn't be read is never drawn as empty.
- **A failed refresh keeps what's on screen** and says it is the last that loaded. The error state is
  only for having no data at all.
- **No source, nothing drawn.** A value with no data behind it is left out, never a placeholder.
- **No count, no bar:** never "0 of 0".

## 6. Words and dates

- **No abbreviations.** "Today", "Tomorrow", the weekday within the week, else "November 14", with the
  year only when it differs. Format through `@repo/formatting`.
- **One duration format: "1h 5m"** (`formatMinutesRounded`), on both apps.
- **No wall of text.** One line and a Copy button beats a paragraph.
- **"Frapp" everywhere a member can see.** FIJI chapters never see Greek letters.
- **Push copy works from the lock screen:** who did what, and when.
- **State facts, never narrate directions.** A push or status line says what happened ("Moiz finished:
  Book the venue"), never what to do about it. The screen's controls are the next step.
- **A record says its state first:** who acted and when, under its title, before its fields.
- **The same moment has the same words on both apps**, from a shared package (P6.5).
- **Use the chapter's words.** Don't invent labels Paul won't use.
- **test** **A hover word names the thing in two to four words, never the rule behind it** ("Required
  event", not what missing it means), drawn as a small ink label
  ([`frapp-ui.md` § HoverWord](../../../spec/ui/design-system/frapp-ui.md#hoverword)).

## 7. Look

- **lint** **No emoji** in anything Frapp draws or writes. Members' own emoji are their content.
- **Compact.** Sizes, radii and type come from the tokens, never a literal (**lint** in the new tree).
  Buttons are sized to their label; no full-width buttons except on single-column sign-in and setup
  forms. A screen's or a sheet's commit is one centred pill.
- **Section titles are small, muted and in sentence case**, never bold capitals or letter-spacing.
- **A near-black ground with Frapp's colour wash at the top, glass chrome, and solid raised panes** with
  space around and between them, each edged by a faint line. Dark only for now.
- **The chapter's colour marks only what is selected, on, or a link,** plus the chapter's mark. The main
  button is white. Frapp's gold only where Frapp speaks as itself. An event's colour comes from its
  type.
- **Glass is the chrome only:** the sidebar, bars, headers and the tab bar. Menus, popovers and dialogs
  are solid with a soft shadow. Nothing glass inside content.
- **Nothing the browser or the system draws shows through:** scroll bars, selection, focus, autofill and
  tooltips are styled once from the tokens (**lint** rejects a `title` tooltip;
  [`frapp-ui.md` § What the browser draws](../../../spec/ui/design-system/frapp-ui.md#what-the-browser-draws)).
- **One left edge, one inset inside a control, one height per size,** all by token and held in the
  components, never fixed screen by screen
  ([`frapp-ui.md` § Edges and heights](../../../spec/ui/design-system/frapp-ui.md#edges-and-heights)).
- **"You are here" is a held-grey lens with the chapter's colour on its symbol and word,** never a
  coloured fill. A selected channel keeps the chapter's fill, as the boards draw it.
- **Status colours and shapes match across apps** (P6.2).
- **Motion comes from the shared motion tokens**, never a one-off duration or curve. Signature motion
  only for the few moments that earn it.
- **One action is one icon on web and phone,** named by meaning in `packages/theme/src/symbols.ts`. A new
  meaning never borrows another's icon (**lint** refuses an icon-set import elsewhere in the new tree).
- **Simplicity to a degree.** A moment that matters (joining, a bid, the first day) gets real art,
  motion and care.
- **The first screen is the brand's best moment, not a form:** the crest over the words, a house whose
  lights come on, and only the ways in, with nothing a newcomer reads twice. A sign-in button for Apple
  or Google carries that company's mark. (12-18)
- **A list of things that came along is a sentence, not chips.** Chips read as buttons. (12-18)

## 8. Navigation and gestures

- **Swipe back on every pushed screen**; Android back closes the top sheet; Escape closes the top layer
  on web (P7).
- **test** **Every page has a visible way back, and the sidebar lights where you are.** A web page draws
  its title and X; a phone screen draws its back or close, never only the swipe
  (`every-page-has-a-way-back.spec.ts`, `every-screen-has-a-way-back.spec.ts`).
- **test** **Everything that draws its own back or X has an address,** so Back, a reload and a shared
  link land on it (`every-page-has-an-address.spec.ts`).
- **Going back finds the page as it was left:** view, month, filters, search and scroll, on web and
  phone. Keep them with `useKeptView`, not `useState`
  ([§ Coming back to a page](../../../spec/ui/web-dashboard/README.md#coming-back-to-a-page)). (12-22)
- **Opening a notification doesn't stack the screen on itself.**
- **On a phone, the app is the only way in.** An invite link in a phone's browser leads to the app
  ([`onboarding.md`](../../../spec/behavior/onboarding.md)).
- **A profile or settings page is a pushed screen on the phone; a short pick or action is a sheet.**
  A sheet that already holds a few sections stays a sheet: more screens is more maintenance.
- **Every phone sheet has one head: the title first, the way out after it.** A pick or info sheet
  has the round glass X there, never Done: a pick saves as it is tapped. A form has a quiet Cancel
  in the chapter's colour in the same place, never before the title and never an outlined button,
  and commits with one centred pill at its foot. A form that already words its way out ("Not now",
  "Keep it open"), or a step inside one with its own way back, has no Cancel. The grabber closes
  every sheet for assistive technology and takes no tap from a finger; a tap outside, a drag down,
  escape or Back closes it too, asking "Discard your changes?" first on a changed form.
- **A floating layer takes its look from the overlay kit** (`lift` in `tokens.ts`): one step lighter
  than what it sits on, with the light along its top edge. Never paint a fill, edge or shadow on
  something that floats by hand.
- **Standard affordances everywhere:** right-click, long-press, share sheet, pull to refresh, drag a
  file onto chat (P7).

## 9. One component per job

There were once 57 patterns on web and 44 on the phone for five jobs, and Paul called the app
overwhelming for it. Each job has one component per app, listed in
[`frapp-ui.md`](../../../spec/ui/design-system/frapp-ui.md). Build with it, and never draw another way.

- **Picking a value:** the picker. The field shows its value; search appears past 8 options; the tap is
  the choice, so it needs no Save. A segmented choice only for 2 to 4 short choices inside a form, neutral, never the accent.
  Never a hand-drawn radio list or filter chips used as a picker.
- **Acting on a thing:** one action menu, the same entries from right-click, long-press and the ⋯.
  Most used first, at most three groups, Delete red, last and confirmed. Right-click and long-press are
  shortcuts, never the only way in; a menu of one or two items becomes buttons. Never a system action
  sheet or an alert with three or more buttons (**lint**, partly). The menu opens anchored to what was
  pressed, except where the phone shows it as a short sheet headed by its thing (`MenuSheet`); the
  cases are in [`frapp-ui.md` § MenuSheet](../../../spec/ui/design-system/frapp-ui.md#menusheet).
- **A chapter's own list of types** is one Type menu: find, `Create "…"`, and each type's edit view
  inside the menu. Never a chip row or a separate "Edit types".
- **Settings save on their own:** a switch or pick the moment it changes, typed text on Enter or leaving
  the field with a quiet "Saved", Escape restores. A row is a label, at most one muted line, and one
  trailing thing. No Save button on a settings page.
- **Filtering a list:** search, one Filter button with its count, and the view switch in the header;
  active filters as removable chips under it, with Clear all once two are on; the phone's filter sheet
  has the same rows in the same order, built by one shared function (`@repo/hooks/filter-rows`). A list
  people switch between all day is a view, not a filter.
- **Creating and editing:** a borderless title plus property rows (§ 2), saved per row when editing. The
  phone's commit is the floating pill with its verb and related icon buttons; the web's is one small
  button at the header's trailing edge naming the thing ("Create event"), dimmed with its reason until
  it can be pressed. A short question is a centred dialog with compact buttons on the right.
- **Ground a new pattern in design research, not only in other apps:** Apple's Human Interface
  Guidelines, Nielsen Norman Group, Baymard, Material. Name the guideline in the PR beside the apps.
