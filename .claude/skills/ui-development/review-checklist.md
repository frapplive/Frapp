# UI self-review, before the PR opens

Paul reviews every UI PR on his phone and on staging, and every problem he finds that this checklist
would have caught costs a round trip. A UI PR doesn't open until each step below is done, and its body
carries the evidence under a **UI self-review** heading. A step that can't be done (no phone build in a
sandbox) says so in the body with what was done instead; it never silently drops.

Run it on every screen the PR touches, and on every sibling the sweep finds.

## 1. Compare against the board

1. Find the screen's family in `spec/ui/reference/MANIFEST.md`
   and open the PNG and the HTML of every **picked** board for it, plus the notes under its row and the
   manifest's § Rulings after the boards, which win over a board.
2. Run the screen (web with the preview switch on, `spec/ui/cutover.md`; the phone per the same page)
   and look at it beside its board, at the board's width. Check the layout, the order, the words, the
   symbols and every control the board draws. Anything that differs is either fixed or a deliberate
   departure named in the PR with its reason.
3. A state or width no board draws (loading, an error, empty, 375px, a long name) is designed from
   [`principles.md`](principles.md) and the new components, and listed in the PR.

This look is for you. Paul doesn't want a screenshot gallery (11-23); the PR says in words what you
compared and what differs. A legacy bug fix with no board compares the screen before and after instead.

## 2. Three people and empty

Check the screen as each person it is drawn for ([`principles.md` § Three people](principles.md#three-people)),
at an average chapter of about 50 and at the extremes in P5:

| | Web (1440 wide, and the narrowest width it is shown at) | Phone (iPhone size) |
| --- | --- | --- |
| Average member | required | required |
| Committee chair | required | required |
| Exec | required | required |
| Nothing at all (new member, empty chapter) | required | required |

The seeded demo chapter signs in as the exec
([`demo-data.md`](../../../docs/guides/demo-data.md)); read the member and chair layout from the screen's
role gates where you can't sign in as them, and say so in the PR. If the phone can't run in the sandbox
(Expo Go needs a device), use the phone's browser render where `spec/ui/cutover.md` says it works, or
read its layout code, and say which.

## 3. Sibling sweep

The rule Paul wrote this for: never fix only the screen he named (principle 32, P8.4).

1. Name the defect as a pattern, not a place: "page actions on a row under the header", not "Events
   has a toolbar".
2. Find every instance on both apps, in the new tree and in legacy. Grep for the component or class
   that draws it, list the routes, and look at the screens that do the same job (every list page, every
   create form, every record page).
3. Fix every instance this PR's screens own. For one another open PR is changing, message that thread
   or note it on its PR. For the rest, file one issue per pattern
   ([`file-follow-up`](../file-follow-up/SKILL.md)) listing every file. A legacy instance is filed only
   if it is a bug; legacy look is replaced by the cutover, not polished.
4. Put the table in the PR body: pattern, every place found, and fixed here / held by #N / filed as #N.

A pattern that a syntax tree can see goes into lint (`packages/eslint-config/ui-rules.js`, or the new
tree's own rules) so it can't come back.

## 4. Walk the principles and the rulebook

Go through [`principles.md`](principles.md) (the 32 principles, then the P1 to P8 checks by id) and
[`rulebook.md`](rulebook.md) section by section against the running screen. In the PR, list only what
failed and how it was fixed or filed, by id or rulebook section. The questions that catch the most:

- **One home:** does every action on this thing live on its one page, and does a row only open it? (1, P3)
- **Main action:** is there one, is it white, and is it greyed until it can be done? Is every rare
  action in the "..." menu? (11, 13, P3.3)
- **Parity:** does the phone have the same structure, options, wording and order as web, in this PR or
  its paired PR? (5, P6)
- **Three people:** does the member's screen look intentional and not empty, and is the exec's first
  screenful ordered? (29, P5.7 to P5.9)
- **States:** loading in the loaded shape, pending in place, empty with the first action, an error in
  plain words, the failed part not reading as zero, every state the data has reachable? (14, 20, P1.3,
  P4, P5.9)
- **Status and controls:** status as a symbol with its word on tap or hover; no bare control whose result
  is a guess; a draft never lost? (7, 17, 21) Every hover word names the thing in two to four words,
  never the rule behind it (rulebook § 6; its specs fail otherwise)?
- **Rows:** compact rows not cards, long names at real scale, a long-press and right-click menu? (16,
  P3.6, P5, P7.4)
- **Words:** no explaining line, no abbreviation, no internal, no emoji, the same words on both apps?
  (6 to 10, P1, P2, P6.5)
- **No browser or OS default shows:** no system scroll bar, highlight, focus outline, autofill colour,
  native control or `title` tooltip, on web, the desktop app or the phone; each is styled once
  ([`frapp-ui.md` § What the browser draws](../../../spec/ui/design-system/frapp-ui.md#what-the-browser-draws)),
  never by the screen. (#6721)
- **Edges and heights:** hold a vertical guide down the screen's left edge. Do every heading, label,
  hint and the border of every group, field, button and bar start on it, and the text inside every
  field, search box, picker and row at one inset? Are controls side by side one height (lint:
  `frapp/controls-share-a-size`), every phone control 44 unless it sits inside a row or a line of
  chips (32), and a control in a row centred with the row's own gap? Does the last row clear a floating bar? A screen never
  sets these itself: a miss is fixed in the component
  ([`frapp-ui.md` § Edges and heights](../../../spec/ui/design-system/frapp-ui.md#edges-and-heights)). (#6706)
- **Look:** glass only on chrome (sidebar, bars, headers, the tab bar; a menu, a popover or a dialog
  is solid), read things on solid floating panes with space between them, the chapter's colour only
  on selected, on and links? (23 to 25) Is every control white (the one main action), the grey fill
  with no outline, or a phone header's and the tab bar's round glass, and is every dropdown drawn as
  the button beside it ([`frapp-ui.md` § Three looks](../../../spec/ui/design-system/frapp-ui.md#three-looks))? (#8315)

## 5. Use it as a member would

Do the task the screen exists for, end to end, as a member and as an officer, the way Paul will on
staging: create the thing, find it again, edit it, delete it, at real-scale data. Note anything that
took more taps than the comparable app (named in the PR) would.

## 6. Mechanical gates

- `npm run lint -w apps/web` and `npm run lint -w apps/mobile` pass, which runs the UI rules and, in the
  new tree, the token-only rules.
- `npm run check:dep-cruiser` passes: nothing in the new tree imports legacy UI.
- `npm run check-types` and the touched specs pass.
- A loading state uses the shared `Skeleton` (or `HoldContent` beside a shape of its own), so the
  screen's click-to-content time stays true, and a move that adds a read or a page request is in
  `scripts/request-budgets.json` (`REQUEST_BUDGET_RECORD=1`, [`quality-gates.md` § Request
  budgets](../../../docs/ci-cd/quality-gates.md#request-budgets)).
- A What's new line only if members see the change (`packages/validation/release-notes/`). Since
  #8023 (2026-12-15) the new look is every member's default, so a new-tree change members see now
  carries one; the default flip itself announced the new look with its one-time notice instead.

## What goes in the PR body

```
## UI self-review
- Screens and the boards they build: <screen: board, board>
- Compared beside the board on web / phone: yes (or what was done instead); departures: <each, and why>
- States and widths no board draws, and how they were designed: <list>
- Checked as member / chair / exec / empty, web and phone: yes (or what was done instead)
- Comparable apps (Mobbin): <names and what each does>
- Sibling sweep: <table>
- Principle, check or rulebook failures found and fixed: <ids>, or none
- Filed: #N, #N
- To see it on staging: <steps with the preview switch on>
```
