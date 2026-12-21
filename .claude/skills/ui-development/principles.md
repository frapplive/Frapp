# What good UI means for Frapp

Drawn from Paul's feedback across the concept rounds and earlier UI threads (2026-11-05 to 2026-11-30). Each principle names where it came from. Agents use it as guardrails, not a cage: inside these lines, make your own calls and put in the extra touches that make a screen feel made for a chapter rather than generated.

The bar, in Paul's words: "as obvious as Discord or iMessage on day one", and "special, not boilerplate everywhere". Ideas that look good from a high level but fail in real use are the failure mode to design against (2026-11-06, 2026-11-28).

This is the one home of Frapp's UI principles. The first part says what good looks like; [The checks](#the-checks-p1-to-p8) turn it into yes/no questions a screen passes or fails, cited by id (`P3.2`) from code, specs and PRs. The concrete rulings behind both, one dated line each, are in [`rulebook.md`](rulebook.md); the look itself is the picked boards in `spec/ui/reference/`, listed in its `MANIFEST.md` ([`spec/ui/README.md`](../../../spec/ui/README.md) has the precedence).

## 1. One home for each thing

1. **A thing has one page, and every action on it lives there.** An event has one page, a task has one page, whoever arrives and however they arrive. Rows only open it; a row keeps at most the one action done most (tick, claim). "I'm so tired of having multiple screens where you can only carry out some actions when you get to the task or event a certain way. Stuff lives on the event or task." (2026-11-28)
2. **Fewer places, not more.** "Why have a tasks, activity and calendar page? Are we trying to confuse the users?" (2026-11-28). Before adding a page, merge into one that exists. One Calendar holds events and tasks; minutes live on the meeting's page; points and hours are tabs on a profile; settings went from 33 stops to 19.
3. **Things that belong together appear together.** "Tasks from this meeting showing up under the meeting is incredible. This is the type of natural integration I love to see." (2026-11-28)
4. **A setting about one thing lives on that thing.** Settings holds what has no better home; search finds the rest. (Settings round, 2026-11-30)
5. **Web and phone are the same product.** Same structure, same options, same words, same order. A change ships on both or it is not done. (2026-11-19)

## 2. Design, don't explain

6. **No walls of text, and no narration.** Show state with a symbol and the data (a check and "12:05 AM"), never a sentence about it, and never directions ("Tap here to mark it done"). No subtitle under a title saying what the page is for. (2026-11-06, 2026-11-20)
   - **Name it the way people already call it** (Paul, 2026-12-15: "we're narrating … please stop"). A label, heading, chip or status is the short noun or standard word members already use: Suggested tasks, Assigned, Unassigned, Draft, Posted, Vacant. Never narrate a state ("Nobody named", "Not posted yet", "Has someone"), and never add a clause after a dot to explain the first one ("7 · In the minutes, not yet tasks"). If a label needs explaining, rename it. Words on a board are drafts: this beats them. A sentence is for an error, a notice or an empty list only.
7. **Status is a symbol, the word is on tap or hover.** A green check circle, a yellow waiting clock, a grey dash for excused, a red cross for absent. No generic text pills. (2026-11-30) *Added (2026-12-01, audit of Stage 0, #6440): late is the same yellow clock as waiting. R7Phones draws Late on a meeting's People tab with the glyph R9bHours draws for Waiting for approval, so the word on tap or hover is what tells them apart; no board draws a separate late symbol.* *Added (2026-12-14, Paul): the word names the thing in two to four words ("Required event", "Late") and never explains the rule behind it, on a small ink label that never looks like a button (`frapp-ui.md` § HoverWord).*
8. **Never expose internals.** No raw links, UUIDs, usernames, native selects, fake data, placeholder text that reads as real. (2026-11-06)
9. **Words are written out.** No abbreviations ("pts", "hrs", "tmrw"). Dates: Today, Tomorrow, a weekday within the week, else the full date. Durations in words. (2026-11-07, 2026-11-20)
10. **No emojis in the product.** Reactions and markers are line symbols. (2026-11-05)

## 3. Quiet by default, loud only where it earns it

11. **Rare actions go in the menu.** A white filled button for something you do once a semester reads as giant whatever its size; Edit profile lives in the menu (Profile's gear since 2026-12-14). (2026-11-30)
12. **No giant full-width buttons.** Buttons are sized to their words. The phone's commit sits in the floating glass action bar. (2026-11-20)
13. **One main action, and it is greyed until it can be done.** Mark done is greyed until the proof link is added. Applies to every screen and platform. (2026-11-28)
14. **Pending is subtle and never moves the layout.** Grey text until sent; no spinner rows. (2026-11-06)
15. **Menus are short.** Common actions first, a symbol on every row, rare and destructive rows last (Report under a line). Long press on the phone is the right click. (2026-11-29, 2026-11-28)
16. **Compact lists.** Slack-style rows: a face or symbol, a title, at most one meta line, and that line holds data (a name, a date, a count), never an explanation. Unread is white, read is grey. Channel rows carry no date or preview. (2026-11-07, 2026-11-11)

## 4. Every control is real

17. **Never a bare, unlabeled control whose result is a guess.** "What does clicking the circle do? Looks nice, is not functional." Attendance has three named choices (Here, Late, Excused). (2026-11-30)
18. **But known icons need no word.** In a chat, the compose icon (pencil on a square) means a new conversation; a bare pencil means edit; a plus means new. Follow what people already know. (2026-11-30)
19. **One named button for a section, not a verb on every row.** "Edit attendance" opens an edit state; rows don't each carry "Mark as came". (2026-11-28)
20. **Every state the app has is reachable on the screen.** If the data can be late, excused, refused, expired or empty, the design shows how: by a symbol or a standard word (principle 6), never a phrase. (2026-11-30)
21. **Never lose someone's work.** Leaving keeps a draft and marks it; Cancel, the X, or anything that would throw a draft away asks first ("Discard your changes?"). (2026-11-30)
22. **Standard affordances everywhere:** right click on web, long press on the phone, share sheet, previews, swipe back on every phone screen, mention highlight. (2026-11-06)

## 5. The look

23. **Space around the edges, things floating with gaps between them.** "What I like most is the space around the edges and the general floating feel with space between each component", like VS Code. (2026-11-28)
24. **Glass chrome, solid floating panes.** Sidebar, bars, headers and the phone's tab bar are glass; a menu, a popover or a dialog is a solid floating layer with a soft dark shadow; anything you read sits on a solid raised pane. (Picked 2026-11-28; menus corrected to solid by Paul, 2026-12-01, #6445: until then this line listed menus with the glass chrome.)
25. **Colour has jobs.** The chapter's colour marks selected, on and links, plus the chapter's mark. The main button is white. Frapp's gold only where Frapp speaks as itself. Colour per event type from a fixed set. (2026-11-27, 2026-11-28)
26. **Dark only until after the beta.** Light mode is drawn and parked. (Picked 2026-11-30)
27. **A viewer gives its space to the content.** A file fills the pane; details hide behind More. (2026-11-28)
28. **Simplicity to a degree.** "I like the simplicity to a DEGREE. You have passed that degree." Bare screens with a gradient and a button are lazy. Where a moment matters (joining, a bid, the first day), it gets real art, motion and care: the house of rooms. (2026-11-30)

## 6. Designed for real people at real scale

29. **Three people on every screen:** an average member, a committee chair, an exec ([§ Three people](#three-people) has their weeks). Plus the empty state and the obvious edge cases. (2026-11-13)
30. **Size for an average chapter of about 50.** Staging's chapter is the small edge case; use it for what real items look like, not for volume. Test at the extremes too ([P5](#p5-built-for-a-real-chapter-not-a-demo) has the counts). (2026-11-28)
31. **Start from what people already use.** Mobbin first, flows not just screens, many per pattern, before drawing anything. "It's singlehandedly allowed us to get to where we are." (2026-11-27, 2026-11-30)
32. **Fix the pattern everywhere.** When something is wrong on one screen, fix every sibling screen on both apps; Paul should never have to name them. (2026-11-19)

## How to use this

- A screen that follows a picked reference board inherits all of this already. A screen with no board is designed from these principles and the new components, never from the legacy screen it replaces.
- When two principles pull against each other, pick, say which you picked and why in the PR.
- New rulings from Paul get added here or to [`rulebook.md`](rulebook.md) in the PR that acts on them: a principle here, a concrete ruling there.

## The checks (P1 to P8)

Yes/no checks every changed screen is walked through at real scale, on both platforms, before its PR opens ([`review-checklist.md`](review-checklist.md) § 4). A failed check is fixed in the change, or filed per [`file-follow-up`](../file-follow-up/SKILL.md) and named in the PR. They came out of Paul's design asks of 2026-11-04 to 2026-11-06 (P1 to P7) and 2026-11-19 (P8), and moved here from `spec/ui/design-system/principles.md` on 2026-12-01 (#6442) with their ids unchanged, because code and specs cite them.

### P1. Design, don't explain

A screen shows what it is through its layout. Words that describe the screen, teach it, or stand in for a missing design are a defect.

| Check | Fails when |
| --- | --- |
| P1.1 | A line under a title restates the title or says what the page is for ("Manage your chapter's events here"). |
| P1.2 | A helper sentence sits under a control whose label, placeholder or glyph already says it. |
| P1.3 | A search, filter or quiet period that matched nothing shows a card instead of one line where the rows would be, or an empty state carries more than its title, a line that says something new, and its first action. Changed in #8480 by stitch, 2026-12-20 (Paul's ask of 2026-12-20): the one exception is an empty day in Month's side pane (`DayPane`), which draws its desk-calendar picture (`DayArt`) above the line and New task / New event buttons. |
| P1.4 | A feature a member will never use here (no permission, module off, not set up and can't be set up by them) shows a page explaining that instead of being hidden. Recoverable states (a lapsed subscription, a permission check that couldn't run) stay visible, disabled, with their reason. |
| P1.5 | A dialog or sheet opens with a paragraph before the first thing to do. |
| P1.6 | A notice or banner stays on screen after the member has acted on it, or after what it reports has cleared. |
| P1.7 | A label, heading, chip, status or meta line narrates a state ("Nobody named", "Not posted yet", "· In the minutes, not yet tasks") where a short standard name would do (principle 6). |

### P2. Never expose internals

The member sees the chapter's words, never the system's.

| Check | Fails when |
| --- | --- |
| P2.1 | A permission key, internal enum or code shows (`events:create`, `IN_PROGRESS`, `ROLE_GATED`, `PRESIDENT`, `chapter.module.disabled`). |
| P2.2 | An id, uuid, hostname, file path, storage key, or a raw filename where the content itself is the point (an image) shows. |
| P2.3 | An error shows its HTTP status, an unmapped server message or a stack, rather than what happened and what to do. |
| P2.4 | A placeholder identity shows: "Member 000000", "Unknown", an account handle where the chapter knows the person's name, an empty avatar where an image exists. |
| P2.5 | A setting names the mechanism, not the outcome ("Enable push channel override" rather than "Notify me about every message"). |
| P2.6 | Branding the chapter has turned off shows (Greek letters for an organization that forbids them, Frapp's gold inside a chapter that picked its own colour). |

### P3. One place for each thing, and only what's needed now

Each action, title and setting appears once, at the depth that matches how often it's used (principles 1, 2 and 11).

| Check | Fails when |
| --- | --- |
| P3.1 | The same action is reachable twice on one screen (a header button and a row button that both create, two closes). |
| P3.2 | A title is drawn twice: in the top bar and again as a heading in the body, or a decorative glyph before a sheet title. |
| P3.3 | A surface has more than one main button (the white filled one, principle 25), or a rare action wears it (principle 11). |
| P3.4 | A setting, or the state a setting is in, sits on a header or a row rather than a couple of taps away behind `⋯`. |
| P3.5 | Every option is out at once: more than about five actions or filters visible in one row, where a menu would hold the rare ones. |
| P3.6 | Chrome is heavier than the job: a card around every list row, a box around media, a worded button whose glyph already says it. |
| P3.7 | Two screens do the same job by different routes, so a member can't tell which is the real one. |

### P4. Controls confirm their state, and nothing jumps

A tap is answered where it happened, at once, and the layout around it holds still.

| Check | Fails when |
| --- | --- |
| P4.1 | A control gives no visible answer within 100 ms of a press (no pressed state, no optimistic change). |
| P4.2 | Pending work adds a row, a spinner or a banner that moves other content. Pending is grey text or a dim in place. |
| P4.3 | Loading draws a different shape from what it becomes (a centred spinner for a list, a skeleton of the wrong height), so the page jumps when data lands. |
| P4.4 | Moving between screens moves chrome that should stay put (a sidebar, a header, a tab bar that changes width or position). |
| P4.5 | A form shows an error while the member is still typing; errors wait for blur or submit. |
| P4.6 | A toggle, filter or selection doesn't show it's on: the member has to remember what they picked. |
| P4.7 | A success is only a toast, when the change itself could show on screen. |

### P5. Built for a real chapter, not a demo

Design for an average chapter of about 50 (principle 30) and check every list, row and label at the extremes below. The counts are Paul's own chapter, imported from Discord and counted with read-only SQL on 2026-11-06, plus the extremes the concept rounds tested at (2026-11-28); recount when real use says otherwise (a local seed at these volumes is [#3646](https://github.com/pdcarlson/Frapp/issues/3646)):

| Thing | Extreme to test at |
| --- | --- |
| Members | 58 imported; plan for 150 |
| Roles | 109 to 112, names up to 28 characters |
| Channels | 38 in 9 categories, up to 61; names up to 24 characters |
| Messages | 21,700 over a year; 4,000 in the busiest channel |
| Message length | median 28 characters, 95th percentile 137, longest 1,940 |
| Documents | 4,000 |
| Mentions and replies | about 1 message in 10 each |

| Check | Fails when |
| --- | --- |
| P5.1 | A long name, title or role label breaks the row: wraps into a second line that wasn't designed, pushes a control off the edge, or overlaps. |
| P5.2 | A list over about 15 items has no way to find one (search, filter, jump, or grouping). |
| P5.3 | A set of chips, badges or avatars has no cap: 10 roles on a member draw 10 chips. Show the first one or two and a count. |
| P5.4 | A long list renders everything at once and stutters, or a long message has no "more" and floods the screen. |
| P5.5 | A count isn't formatted for its size: a raw 21718, or an unread badge that keeps growing instead of stopping at 99+. |
| P5.6 | A picker for a big set (roles, members, channels) is a flat unsorted list. |

#### Three people

Paul, 2026-11-13 ("something we should take into consideration every time we build a UI screen, is how it looks for each demographic of user"): a screen is designed, drawn and checked for the three people who open it, not for one imagined user. A screen sized for the president is empty for most of the chapter, and one sized for a member buries an officer.

| Person | A week holds about |
| --- | --- |
| An average member | 3 events (chapter, one they signed up for, whatever else the chapter requires) and 1 or 2 tasks |
| A committee chair | the same, plus their committee's meetings and tasks, and a few things to review |
| An exec (the president) | "a bunch more": every committee's meeting, 8 or more tasks, and a queue of other people's work to sign off |

A UI PR checks the screen for all three and for the member with nothing at all, and names them.

| Check | Fails when |
| --- | --- |
| P5.7 | The screen was drawn for one person: for an average member it is mostly zeros or empty boxes, or for the president its first screenful is a wall with no order. |
| P5.8 | A number, tile or section that only an officer has is shown to a member as a zero, or what an officer reviews is mixed into what they themselves owe. |
| P5.9 | An obvious state was never drawn: nothing due, everything done, something happening right now, a part that failed to load (it must not read as empty or zero), a module the chapter has off. |

### P6. One product across web and phone

Web and phone are two views of one app (principle 5). A member who uses both should never relearn a name, a colour or an order.

| Check | Fails when |
| --- | --- |
| P6.1 | The same thing has different names on the two (a tab, a status, a button). |
| P6.2 | The same status is a different colour or symbol on the two. |
| P6.3 | The same list sorts or groups differently without a platform reason. |
| P6.4 | A change landed on one platform and the other has no matching change or filed issue. |
| P6.5 | Copy for the same moment differs (empty, error, confirmation). Shared strings live in a shared package. |

### P7. Standard affordances work everywhere

Whatever a member's thumb or keyboard expects from their platform works, on every screen (principle 22).

| Check | Fails when |
| --- | --- |
| P7.1 | Phone: a pushed screen doesn't swipe back, or Android back doesn't go back or close the sheet on top. |
| P7.2 | Phone: content sits under the notch, the home indicator or the tab bar; the keyboard covers the field being typed into. |
| P7.3 | Web: Escape doesn't close the top layer, or a click outside a popover doesn't. |
| P7.4 | A list item that has actions has no long press (phone) or right-click menu (web) to reach them. |
| P7.5 | A touch target is under 44 points, or a pointer target is smaller than the design system's control sizes. |
| P7.6 | A date or time is typed rather than picked with a picker, or text that a member would copy (a code, an address) can't be selected. |
| P7.7 | A list that updates from the server has no pull to refresh (phone), or a link that looks like one doesn't open. |

### P8. Same job, same component

Paul, 2026-11-19, after page actions sat on their own row on some pages and in the header on others, and "New minutes" was a filled pill while "+ New event" was an outlined button: two screens that do the same job draw it the same way, from the same shared component, on both apps. A screen that hand-builds what a shared component already draws is a defect even when it looks close. The rulings behind each check are in [`rulebook.md`](rulebook.md) § 2, § 3 and § 9.

| Check | Fails when |
| --- | --- |
| P8.1 | A page's actions (search, filters, export, create) or its views sit on a row of their own under the header rather than in the page header, unless the control needs the page's full width. In the new app a page's views are a rounded switch in the header, the current view on the held grey and never the chapter's colour (Paul, 2026-12-01, #6445; until then, and still on legacy screens, plain words beside the title, 2026-11-24). A switcher over a list still fails. |
| P8.2 | A create action is drawn by hand instead of the shared create control, or two pages word it differently ("Add event", "+ Create task"). |
| P8.3 | The same kind of row, form, record page or picker is laid out differently on two screens (a different order, a different menu, a card on one and a row on the other). |
| P8.4 | A fix for a pattern landed on the screen it was reported on while sibling screens with the same pattern were neither fixed nor filed (principle 32). |
