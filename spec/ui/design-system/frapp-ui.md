# The new Frapp's components

The components every new screen is composed from, on web and the phone.
The code holds each component's props, sizes and states; this page holds what each one is for and the rules for using it.
The tokens they draw with are in [`tokens.md`](tokens.md).
The new tree may not import a legacy component ([`../cutover.md` § The fence](../cutover.md#the-fence)).

## Where they live

|                                |                                                                                                                       |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| The components                 | `packages/ui/`                                                                                                        |
| Page frames, and what only one app has | `apps/web/frapp/ui/` and `apps/mobile/frapp/ui/`                                                               |
| The words a component shows    | `@repo/validation`, read by both apps, so a word is written once                                                      |
| Every component in every state | The gallery, at `/gallery` on both apps (since the flip any signed-in member can open it; #8191 closes it to members) |
| The values                     | [`tokens.md`](tokens.md) says where                                                                                   |

## Rules

1. **A screen is composed, never styled.**
   A screen places these components and hands them content.
   It never paints a surface, an edge or a state itself.
2. **One component per job.**
   The headings below are the whole set.
   A job none of them does gets a new component here, on both apps, in the PR that needs it, never a one-off inside a screen.
3. **The same on both apps.**
   One name, and the same variants, states, words and order.
   A phone form of a component (a sheet where web has a popover, a long press where web has a right click) is the same component, not a second design.
4. **Words are named, not typed.**
   A word a component shows itself comes from the shared words in `@repo/validation`, never from a string typed in one app.
   Everything else is passed in by the screen, which gives a thing its own word where it has a better one (a status reads Here or Approved, not Done).
5. **Solid floats, glass is chrome.**
   A menu, a popover, a picker, a dialog, a hover word and a toast are solid floating layers.
   Only `Glass` draws glass and only `Wash` draws the wash.
6. **Every state is drawn.**
   Rest, under the pointer, pressed, focused, disabled, pending, and every state the data can be in.
   The gallery shows each one.
   A state no board draws is designed from the tokens and named in the PR that adds it.
7. **Everything is reachable.**
   Every control can be reached by keyboard and shows its focus.
   A floating layer holds focus while it is open and gives it back when it closes, and Escape closes the top one. A hover word is not one of them: it goes on the same Escape as what it is over.
   Holding focus means Tab and Shift+Tab go round its controls and never leave it; where it has none, Tab does nothing (#6673).
   A click outside a popover is the one close that leaves focus where the click put it.

## Edges and heights

Paul, 2026-12-03, from the phone gallery: buttons, labels and what is typed in fields sat at different left edges and heights, and "the phone should always feel aligned correctly" ([#6706](https://github.com/frapplive/Frapp/issues/6706)).
The components hold the four rules below, by token, so a screen that is composed from them is aligned without setting anything itself.
Where a board draws a heading a few points inside its group, this ruling postdates the board and wins.
Paul, 2026-12-19, from the phone's Directory: an Invite of 36 beside a 44 glass button and a Sort pill of 32 beside a Filter of 36 made "4 types of buttons or dropdown shapes. None of which match", the same everywhere in Frapp ([#8315](https://github.com/frapplive/Frapp/issues/8315)).
So the phone has two heights, controls side by side share one, and every control takes one of [§ Three looks](#three-looks); this also postdates the boards and wins.

- **One left edge.**
  On the phone it is `screenInset`: the gutter, the `Header`'s name, a `SectionHeader`, a `Field`'s label and error, a hint line, and the border of every group, field, button, switch and bar.
  A `Screen` adds no inset itself, so a button, a field or a plain line drawn straight in one stands in `AtInset` (`packages/ui/src/edge`), and a group, a heading, an empty line or a failed card in there adds none of its own. Those four never go in a box that has the inset too, which sets them in twice (lint).
  A sheet's edge is 20 from the sheet's side, where its title and what is in it start; its search is in the bar's row at its foot.
  On web a pane's edge is `panePad`, and a `SectionHeader` starts on it with no inset of its own.
  A side pane's edge is its own `sidePanePad` (16), because at 364 wide its rows need the room; it fills and takes `panePad` again when a narrow window gives it the whole width. A `PaneHeader`, compact or not, starts its title on its pane's edge, and `PaneBody` and every body a pane draws itself start there too (`paneEdgeClass` and `usePaneEdge` in `ui/pane.tsx`). A `PaneBody` too narrow for its pane's own edge takes `tight`, the side pane's 16 (a bid vote's names in a narrow window). The one exception is a header folded tight (#7670), whose title starts 16 in to keep its letters ([#6769](https://github.com/frapplive/Frapp/issues/6769), 2026-12-16).
  A dialog's edge is its own padding.
- **One inset inside a box.**
  `controlInset` is where the text, or the symbol before it, starts in a `TextField`, a `TextArea`, a `SearchField` and a `Row` (and the empty line, the error card and the skeleton that stand in for rows), at every size, on both apps.
  A `Picker`'s pill is a button with a chevron (#8315), so at every size its words start where a `Button`'s of that size do.
  A chip, and web's chip-sized pill, keep the chip's own inset.
- **One height per size.**
  On the phone a control is one of two heights (#8315).
  `controlLarge` 44 (`large`, every control's default, and the touch size) is for any control that stands on its own: a header's button, a list's picker, a sheet's buttons, a field, the commit.
  `controlSmall` 32 (`small`) is only for a control inside a row or in a line of chips: a row's Resend, an attendance answer, a filter chip.
  A chip that toggles, and a picked chip, is a control and is 32; a chip that only states something stays `chip` 26.
  The phone's 36 and 26 control sizes are gone, since four heights let any row of three components draw three.
  Web keeps its desktop scale: a control is one of `controlSmall` 32, `control` 36 and `controlLarge` 44 tall, or `chip` 26.
  The composer (48) and the controls in the phone's bar (46) are sized by what they sit in, not by either scale.
  A `Choice`, and web's `ViewSwitch` and `Tabs`, take the outer height of the `Button` of the same size on the same app: the track is the control, and its segments fill it.
  On web a field and a search box are 44, or 36 in a dialog or beside a list's buttons, and a field in a create form's row is 32, the height of the pills in the rows around it; a picker's pill is 32, 36 beside a `base` button or field, or 26 in a dense row.
  **Controls side by side are one height.**
  `frapp/controls-share-a-size` (`packages/eslint-config/ui-rules.js`, tested in `scripts/ui-rules.test.mjs`) fails two sized controls under one parent at two sizes, reading a control with no `size` at its default.
  On the phone it reads any parent; on web only an element whose class lays a flex row, and never the gallery, which lays the sizes side by side on purpose.
  A `size` written as an expression is left to review.
  On the phone a control drawn under 44 still answers a touch across `touch` 44: it takes its reach from `touchReach` (`packages/ui/src/touch`), not a hand-written `hitSlop`, and `touch.spec.tsx` fails any control in the gallery that answers a touch across less than 44 up and down, or side to side where it is a narrow one. On web a control drawn under 44 takes `REACH_CLASS` (`packages/ui/src/focus`, beside `FOCUS_CLASS`): under a coarse pointer an invisible `::before` box centred on it answers across `touch` 44, so nothing moves or looks different (GitHub Primer's coarse-pointer target; Apple's 44 and Material's 48 minimums). `Button`, `IconButton`, `Segments`, the picker's pill, a chip (its toggle and a picked chip's X, which also answers across `controlSmall` 32 for a mouse), `Switch`, `Checkbox` and a field's own buttons take it. A row of small controls opens its gaps under a coarse pointer so no reach covers its neighbour: a wrapping row of chips takes `pointer-coarse:gap-x-2` and `pointer-coarse:gap-y-4.5` (the New message "To" line, active filters, invites, a form's Who, the weekday picker), and the quick reactions open to `gap-3`. A control whose words truncate keeps the clip off itself, on a span inside it or beside it, because `overflow: hidden` would cut its reach. `reach.spec.ts` fails any control in `apps/web/frapp/ui/` or `packages/ui` with neither the reach nor a 44 size, unless its list names it with a reason (a row's full-width target, the month grid's 36 days) (#6940; first on the chip's X, #6674).
  One word names each height: every sized control on both apps takes its `size` from one vocabulary (`ControlSize`, and the phone's two words of it, in `packages/ui/src/control-size`), so the same word is the same height in every component ([#6825](https://github.com/frapplive/Frapp/issues/6825), 2026-12-06).
  Each component takes only the words it draws, and its default is in bold.
  On the phone the vocabulary is `small` and `large` alone (#8315), every component but `SearchField` takes both, and every default is `large`:

  | Word    | Token          | Height | Web                                                                                                                                                         | Phone                                                                                                                                            |
  | ------- | -------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
  | `chip`  | `chip`         | 26     | `Picker`, `DateField`, `TimeField`                                                                                                                          | none                                                                                                                                             |
  | `small` | `controlSmall` | 32     | `Button`, `IconButton`, `MoreMenu`, `ViewSwitch`, **`Choice`**; **`Picker`**, **`DateField`**, **`TimeField`**; `TextField`                                 | `Button`, `IconButton`, `MoreMenu`, `Choice`, `Picker`, `DateField`, `TimeField`, `TextField`                                                    |
  | `base`  | `control`      | 36     | **`Button`**, **`IconButton`**, **`MoreMenu`**, **`ViewSwitch`**, `Choice`, `Tabs` (always); `Picker`, `DateField`, `TimeField`; `TextField`, `SearchField` | none                                                                                                                                             |
  | `large` | `controlLarge` | 44     | **`TextField`**, **`SearchField`**; `Button`, `IconButton`                                                                                                  | **`Button`**, **`IconButton`**, **`MoreMenu`**, **`Choice`**, **`Picker`**, **`DateField`**, **`TimeField`**, **`TextField`**, **`SearchField`** |

  A `Chip` has no `size`: on web it is always `chip`, and on the phone a chip that only states something is `chip` and one that is a control is `small`. A `NumberField` sits in a row, so on the phone it is always `small`; on web it is `small` or `chip`. Both `alignment.spec.tsx` files pin this table.

- **A control in a row is centred on the row,** and the gap on its right is the row's own `controlInset`.
  What scrolls under the phone's floating bar ends with the bar's room (`Screen` adds it; a screen never does).

## Three looks

Every control takes one of three looks, on both apps (Paul, 2026-12-19, [#8315](https://github.com/frapplive/Frapp/issues/8315), with [§ Edges and heights](#edges-and-heights); Revolut Business's Team screen, which draws every control as one grey pill, was the comparable).

- **The white fill** is the screen's one main action (`main-button`, § Button). In the phone's bar that button is filled with the chapter's colour instead (§ Bar), and so is the one that makes what Frapp Intelligence offers ([§ Frapp Intelligence](#frapp-intelligence)).
- **The grey fill** is every other control: a quiet button, a picker's pill, the search box, a text field and a number field, a segmented control's track, a chip that toggles and a picked chip. It is `fillControl` (white at 9%), `fillControlPressed` while pressed or open and, on web, `fillControlHover` under the pointer. It has no outline at rest: a focus or an error draws the edge, which is always there and `clear`, so drawing one moves nothing. A field doesn't change under the pointer, because an empty one's faint words clear 4.5:1 only on the resting fill. A quiet button held back (greyed or pending) keeps the fill with faint words.
- **Glass** is chrome (§ Glass). Among controls it is only the phone's bar (§ Bar); what grows out of the bar is solid (§ Sheet), and nothing at the top of a phone screen is on glass (§ Header), except on the sign-in and founding scenes, whose Back and "..." stand over a drawn sky.

A control that is on takes the chapter's tint with no edge (`quietOn`); the confirming press of a delete is red (`danger`).
A dropdown is a button with a chevron: the same height, fill and weight of words as the button beside it (§ Picker). An empty pill is a dashed `controlEdge` with no fill.
Copy, Share and Close standing alone are a symbol in a grey circle, 44 on the phone: `IconButton`'s `surface="filled"` on both apps (web's was `edge="outlined"` until #8315).
The quiet way on under a main button is words alone, muted and with no fill: `Later` on the screens before the app (§ Stage).
Web draws the same looks at its own heights.

## What the browser draws

What the browser or the operating system would draw on its own is styled once, for the whole new tree, and no screen styles its own (Paul, 2026-12-03, #6721).
On web it is the base layer of `@repo/theme/frapp.css`, written from the tokens by `frapp-css.ts`; on the phone it is set in the shared components.
A component that draws its own (a field's placeholder, a control's focus ring) wins over it.

- **Scroll bars.** Thin and neutral, clear at rest, shown while the pointer is over the region or the focus is in it, never in the chapter's colour (`scrollbar` tokens). A composer that grows with its words (`data-grows`: the chat composer, Frapp Intelligence's field) shows its bar only under the pointer, since it holds the focus the whole time it is typed in. Chromium, Electron and Safari draw them from the `::-webkit-scrollbar` parts and Firefox from `scrollbar-width` and `scrollbar-color`. On the phone the iPhone's indicator is light (`Screen`, `Menu`, `Picker`); Android's follows the dark system theme.
- **The page is dark** (`color-scheme: dark`), so whatever the browser still draws (a check, a popup, autofill) is dark.
- **Selected text and the caret** take the chapter's colour, as the phone's fields do: the highlight is `accent-border`, a step brighter than the tint a selected row or a mention wears, with the words turned white, and the caret `accent-text`. On the phone every field shares one paint (`Field`): the caret and the selection handles in the chapter's colour, and a dark keyboard on iPhone (Android's keyboard follows its own theme). No field adds a bar above the keyboard.
- **Focus.** Every control draws its own ring (`FOCUS_CLASS`; the gallery's keyboard spec holds it). The base layer draws the same white ring on anything that slips through, in every engine, so the browser's outline never shows. It is the keyboard's alone: while a mouse or a finger was the last thing used, nothing draws it (`LastInput`, `packages/ui/src/last-input`), because the browser counts a control a closing menu hands the focus back to as the keyboard's. A control that fills a box which cuts off what leaves it draws the ring just inside its edge (`FOCUS_INSIDE_CLASS`), and one on a card's bright end, where a white ring can't be seen, draws it in the ink written there (`FOCUS_ON_PAPER_CLASS`).
- **Autofill** keeps the field's words, with no yellow or blue behind them in Chromium, Electron or Safari (the field keeps its own fill, drawn from inside while it stays autofilled). Firefox paints its autofill colour with `!important`, which no page can override, so there it shows, drawn dark.
- **Native controls never show.** No number spinner, search-field cross or resize handle; a check or a radio the browser still draws takes the chapter's colour. Lint rejects a native date, time or `<select>`: `DateField` and `Picker` do those jobs.
- **No browser tooltip.** Lint rejects a `title` attribute on an element or a primitive's part (`Popover.Trigger`); a component's own `title` is its heading, so one that forwards its props to the DOM (`Button`, `TextField`) is caught in review. A word on hover is `HoverWord`.
- **The window doesn't bounce or glow** past its top and bottom (sideways, the trackpad still goes back and forward), and a tap on the phone's browser lights nothing.
- **A control's words aren't selected** by a double click or a drag across the window; what is read still is. A face or the chapter's mark can't be dragged out as a picture.
- **The right-click menu** is the app's own wherever a thing has actions (`ContextMenu`, § Menu); elsewhere the browser's stays, so a member can still copy and paste.

## The window

### Window

The app's one frame: the ground, the wash, the space around the edges and the gaps between panes.
It carries the chapter's palette, and every floating layer opens inside it, so a menu or a dialog is drawn in the chapter's colour too.

### Pane

Anything that is read sits on a pane.
A pane is solid and casts no shadow: it floats by the gap around it and its line.
Its narrow width is the page beside chat.

### Glass

Chrome only: the sidebar, headers, and the phone's bar in each of its shapes, the box to write in included.
Never under something that is read, and never inside content: on web, what is read over the composer (a status line) sits on a solid card above its glass; on the phone it stands inside the bar's, in the text colour, with any red kept to its mark.
What is being replied to, changed or forwarded sits inside the composer's box, at its top (#8755): on the sent quote's fill on web, and on a solid surface over the phone's glass, as a waiting card does. That quote ([`packages/ui/src/composer-quote`](../../../packages/ui/src/composer-quote)), the photos, files and GIF waiting for Send ([`waiting-picture`](../../../packages/ui/src/waiting-picture)), the card waiting for it ([`waiting-card`](../../../packages/ui/src/waiting-card)) and why someone timed out, muted or stopped can't write ([`held-line`](../../../packages/ui/src/held-line)) are each drawn from one look on web and the phone.
A photo or file still going up has the same cover in the box as in the message it was sent with ([`upload-cover`](../../../packages/ui/src/upload-cover)): dark with a ring while it goes, dark alone while it waits for a connection, and a retry mark if it didn't go. One that is in has none, so a message's pictures brighten one by one; its words stay dim until it has gone.
Where nothing can blur, or the person asked their device for less transparency, it is near solid.
On an iPhone that has the system's own glass, it is that glass.
On Android it blurs from Android 12, only the target it is handed (`useBlurTarget`, `BlurTarget`), which `Screen` and a conversation give the chrome outside their content; glass with no target, such as the phone's bar, or on an older Android, is near solid (#7834).
On the phone nothing at a page's top is on glass, its name, its "..." and its status mark included. A status mark with no header to stand in floats on it: on a page read past its top, and over the name card atop your Profile or an album's cover (§ StatusMark).

### Wash

The field of colour at the top of the window, behind the glass.
One per window, and no other component draws it.

### PaneHeader

A page's header, in one order: back or the title, the views, search, filter, the one main action, the "..." menu, close.
_Corrected 2026-12-05 ([#6681](https://github.com/frapplive/Frapp/issues/6681)): the "..." menu comes after the main action, as the boards draw it and both apps build it (the [#6445](https://github.com/frapplive/Frapp/issues/6445) contract); this line had them the other way round._
A page's actions live here and never on a row of their own under it.
At the side, 364 wide, the expand and the X always show and the page's name comes before everything else: while any of it is cut, the quiet words beside it go, then the panes' symbols and the views move behind the "...", then the main action drops to its glyph, and last Filter and the search move behind the "..." too. Its controls sit as close as a phone's ([#9526](https://github.com/frapplive/Frapp/issues/9526)).
In a narrow pane the title keeps its room and the actions fold first, search and filter to symbols before anything else gives way. A wider header folds the same way once its views leave the search less room than about six letters.
At any width a page's name is never cut while something beside it can still fold. One thing folds at a time, and only as many as it takes: the quiet line goes, a wide header is drawn as a narrow one, the views become one picker, the main action drops to its glyph, then the side panes' symbols, the views, Filter and last the search move behind one "..." with the page's own "..." last among them. Where the name is the page's own first line and the header says only where its arrow goes, the controls fold for that only in a phone's width, or when they run past the edge. The words where the arrow goes are left out before a button's own words are cut.
A count that opens what it counts is a link after the quiet line (`metaLinks`, Recruitment's `62 open`, then `2 joined` and `23 closed`). While they don't fit beside the title, room is made in this order: the links move into the "...", search folds to its symbol, the main action drops to its glyph, and a quiet line still cut is left out.
At a phone's width (a header below 472 in a pane that fills) the title holds a floor of about six letters and the quiet line beside or under it is left out. The main action and close stay in the row. Only what crowds folds, a control that is on (a kept draft, a Filter with filters on) stays, a lone Filter or search stays where no "..." is drawn, a slot that draws nothing never makes an empty "...", and the "..." wears the on colour while a control behind it is on (Slack's and Discord's phone web keep a conversation's name the same way). _Added 2026-12-16 ([#6763](https://github.com/frapplive/Frapp/issues/6763))._

### SectionHeader

The small, muted, sentence-case title over a group, with its count, at most one plus right after it ([§ AddButton](#addbutton)), and at most one action, drawn as a link in the chapter's colour.
A link with nothing to do right now ("Mark all read" with nothing unread) stays where it is, greyed.
A section that folds shows a chevron after its name.
`size="label"` is for the name of a shelf of rows (a channel category): in the grey a count has, so the rows with something new are what stands out.

## Actions

### Button

[`packages/ui/src/button`](../../../packages/ui/src/button), and a link drawn as one, `ButtonLink`. Left without a size it is 36 on web and 44 on the phone.

- **Main** is the white button, and a surface has one. It names the thing: "Create event", never "Create".
- **Quiet** is every other action, on the grey fill with no outline ([§ Three looks](#three-looks)).
- **Accent** is the main button in the chapter's colour, for making what Frapp Intelligence offers and nothing else.
- **Plain** is muted words with no fill, for the quiet way on under a stack of buttons; it replaces any screen's own transparent override of a quiet button.
- **Danger** is only the confirming press inside a dialog. A destructive entry anywhere else is a menu row.
- A button is sized to its words, never stretched across a page.
- **`size="stage"`** (56) is one of the two or three a page asks its question with, side by side at a thumb: Vote again and Next person, under a [`Ballot`](#ballot).
- **Pending** dims the button where it is. No spinner, and nothing moves.
- **A main action that can't be done yet is greyed, not hidden**: it stays focusable, a press does nothing, and it gives its reason ("Add a title first") under the pointer, on keyboard focus and on a click or tap on web, on a tap on the phone, and to a screen reader as its description whether or not the reason is showing (#6678).

### CopyWordsButton

[`packages/ui/src/copy-button`](../../../packages/ui/src/copy-button). A copy button with words ("Copy the link"), where the button is still on screen after the press: the invite's link.
The button itself says how the copy went, with no toast: **Copied** with a check for two seconds, or **Couldn't copy** in red until it is pressed again (#8554). It keeps the width of its own words meanwhile, so nothing beside it moves. A press that makes a link copies it too, on the same button (`useInviteLink`). Making a link turns off the role's link before it, so the button waits until the links are read, and offers **Try again** when they can't be.
On web the copy starts inside the press and the clipboard waits for the link, since Safari refuses one that starts after a request answers.
A copy from a menu keeps its toast, since the menu closes on the press. `CopyButton` is the icon alone, beside a value that shows or as a header's one button; it turns into the check, and a refusal is a toast, since an icon has no room for the words.

### IconButton

[`packages/ui/src/icon-button`](../../../packages/ui/src/icon-button). A button that is only a symbol, for the symbols people already know.
It always has a label: the name a screen reader says and, on web, the word shown under the pointer.
It is bare, with a fill only under the pointer or a press, except where it stands alone as Copy, Share or Close, or pairs with a worded quiet button: there it takes `surface="filled"`, a circle on the grey fill (#8315). On the phone `surface="glass"` is a round button over a drawn sky ([§ Three looks](#three-looks)).
On web, `IconLink` is the same control as a link, for a symbol that saves a file: a photo viewer's Download, to the photo's signed URL (#6770). A task photo's Download is an `IconButton` instead, because its signed URL is served inline: it fetches the bytes and saves them (`tasks/task-photo-viewer.tsx`). The phone has no link form; its Save is the bar's main button (§ Viewer).

### AddButton

[`packages/ui/src/add-button`](../../../packages/ui/src/add-button). The plus beside a heading, which adds to what the heading names: Resources' Last meeting, Backwork, Files and each folder.
With one thing to add, a press starts it. With more, it opens the list of them, so nobody meets a menu of one. Someone who may add nothing there has no plus.
It stands on the grey fill after a heading's name and count, and is bare (`surface="plain"`) beside a "..." that has none.
A page whose headings carry their own has no main button for the same things. Inside one of them (a folder, a class) its page's main button adds there instead.

### NewButton

The one create control: the main button, worded "New" and the thing.
Every page that creates something uses it, so no two pages word or draw creating differently.
On the phone it is the bar's own button (§ Bar), on a tab and on an opened page.

### FilterButton

The one Filter control for a list.
It shows how many filters are on and opens its filters in a `Popover`.
On the phone a page's filters are the last row of its `ViewWord`'s list instead, and the word says how many are on (§ ViewWord, [#9141](https://github.com/frapplive/Frapp/issues/9141)); a page with no views has the word Filter alone.
The channel list is the one exception (#6670, 2026-12-05): its filters are two toggles and Fold all, one `Menu` for both apps (`channelListFilterMenu` in `@repo/hooks`). On web it opens from a filter symbol at the right end of the line over the list, and from a right click on the list; the symbol wears the chapter's colour while a filter is on and says so in its name ("Filter channels, filters on"). On the phone it opens from the word beside Messages ([#9142](https://github.com/frapplive/Frapp/issues/9142)): Everything, Unread or Not muted, in the chapter's colour while a filter is on, with New channel last for someone who may make one.
A list's filter rows (`FilterRow`, `@repo/hooks/filter-rows`) are built once and drawn by both apps, so they match in wording and order. The filters that are on show as chips under the header, each with an X, and Clear all once there are two (`ActiveFilterChips`). Calendar doesn't do this yet.
A list people switch between all day is a view, not a filter.

### HoverWord

The word behind a symbol or a control: a small ink label ([`packages/ui/src/hover-word`](../../../packages/ui/src/hover-word)).
On web it shows under the pointer and on keyboard focus, and a control can also show it on a press (a greyed main action, § Button); on the phone, on a tap.

- **The look (Paul, 2026-12-14).** Inverted: `text` as its fill and `ground` as its words, so it reads as printed on the screen, not as a pane. The `small` type at medium weight, `radius.hoverWord` (4) in every corner set, tight padding (2 and 8), and an arrow (`size.hoverWordArrow`, 8 wide and half as tall) pointing at what it names. No edge and no shadow. The look it replaced, a bordered `float` box with bold 13px words and a pane's padding, drew the same shape as a button, so a label read as something to press. A `detail` line (who and when) sits under the word at regular weight.
- **The words: name the thing in two to four words, never explain the rule behind it** (Paul, 2026-12-14: "it should just say like this is a required event not like the logic behind it"). "Required event", not "Required: missing it counts as absent"; "Late", not "Late: arrived after check-in closed"; "Actives only · 38", not "Only Actives can open files in this folder"; "Muted", not "Muted: you won't get pushes here"; "Waiting on approval", not "Pending: waiting for an officer to approve". What a rule means belongs in Settings or help, where a person goes to read it.
- **Held in tests.** `hoverWordProblem` in `@repo/validation` (`hover-words.ts`) is the rule: at most four words (a separator such as "·" is not one), no explanation after a colon, no full stop. Both apps' `HoverWord`, and the phone's greyed `Button` and Ask Send, throw its failure in tests only, so the spec of any screen that draws a long word fails and names it. A word that is the thing's own text rather than a label Frapp words (a full time, a name, a quote, who reacted, a channel's own name in the rail) is drawn `verbatim` and not held to it.
- **One exception, the `about` mark** (§ AboutMark): its i opens help a person asked for, a setting's meaning in one sentence, so it is drawn `verbatim`. Every other `AboutMark` (a lock, a hidden eye, on the web only) names its fact like any other hover word.

## Lists

### Row

`Group` and `Row` ([`packages/ui/src/group`](../../../packages/ui/src/group), [`packages/ui/src/row`](../../../packages/ui/src/row)): the compact list row, with a lead, a title, at most one meta line of data (a name, a date, a count; never an explanation) and a trailing slot.

- The whole row opens its thing. It keeps at most the one action done most, in the trailing slot.
- Unread is bold and white, read is grey.
- The title and the meta line each stay on one line and truncate. A row with `wrap`, such as a settings row, gives each up to two.
- What a row's thing is set to ("Fall 2026", a count) is at its end, before the arrow: `value`, and `null` while it has none, when the arrow is there alone. It is never the line under the title. Beside a control of its own it is a `RowValue`. A row that opens a page and has no value says so with a `RowArrow`. The arrow points down where a press picks it beside the row (`PickerRow`'s `shown` on the phone).
- A row of a form is typed where it stands: `TypeRow`, its name first and what is typed at its end, its error under it. `FormRow` is the same row around something picked. Edit profile is a page of them.
- A row is never wrapped in a card; a `Group` is the edge around a set of rows.
- A row with a menu opens it by right click or long press. On the phone, `more` also draws its "..." at the row's end, opening the same menu, so a person can see the menu is there; Resources' files and folders and Frapp Intelligence's All threads carry it (#7900).
- A `Group` with `look="bare"` has no edge: its rows sit on the screen's background, unruled, and a pressed or current row fills a rounded patch of its own.
- `look="ground"` is bare and runs the screen's width: the phone's channels ([#9142](https://github.com/frapplive/Frapp/issues/9142)). A channel is one quiet line, its symbol and its name, until something is new in it. Then its name is bold and white, the last thing said stands under it with who said it, and at the end are when and a dot, or a count where something addresses the member. Slack and Discord leave the last line out and Messages always has it; here it is there only while it is news. Unread only keeps the headings that have something new, shows only the people with something new over them, and ends with "Show all 12".

### Sortable

[`packages/ui/src/sortable`](../../../packages/ui/src/sortable) and [`add-line`](../../../packages/ui/src/add-line): rows a person puts in order (#7283; R15Meetings' agenda), the same component on both apps. Where a row lands and which slide aside is one sum for both ([`drag-list`](../../../packages/ui/src/drag-list)), which web's channel list and the Directory's order drag by too.

- Each row has a grip. A drag by it lifts the row and the rows it passes slide out of its way; on the phone a finger on the grip does it and the screen holds still meanwhile (`packages/ui/src/scroll-lock`).
- Held near the top or the foot of what scrolls, a row scrolls the list, only as far as there are places to put it and what stays over the first of them. Escape puts it back. Every drag and step is recorded as `reorder-ended`.
- A list may move a heading with the rows under it (`onMoveGroup`): web's channel list and the phone's Arrange channels (Paul, 2027-01-01). Only the heading held folds, with a count of the rows that go with it; the others make room for it where it would land, and the list scrolls just enough to show the group once it is dropped.
- The keyboard and a screen reader never need the drag: on web the focused grip's up and down arrows move the row, and Ctrl or ⌘ with `]` and `[` nest it under the row above and bring it out; on the phone each row offers Move up and Move down. Each move says where the row landed ("Spring housing forms, 2 of 4").
- A row's title wraps rather than truncating, since what is ordered is read whole, and its one meta line says where it came from. Its menu is its "..." (on web shown under the pointer and on focus) and a right click or a long press, as `Menu` says.
- On the phone, two more options serve Arrange channels (#7696), which web's `Sortable` doesn't have yet: `grip="handle"` draws the three-line handle at each row's end in place of the grip before it (Paul picked the drawn handle, 2026-12-11), and a `heading` row is drawn in the label type and heard as a header, still with its moves. A list whose rows move only among some of the others says which moves each row offers (`steps`), and a drop that doesn't land the row at its place says where it went.
- `AddLine` is the list's last row: a plus and a line to type into, Enter adds and keeps the caret there. No Add button. What couldn't be added stays on the line. It also ends a `Group` whose rows aren't in an order (a tier's roles, the tags).
- A row that is alone in its kind (a recruitment stage) stays where it is, with no grip, and keeps the room of one.
- Unmovable, it is a list of wrapping rows: with a trailing action (Suggested's Add), or a lead (a recording's timed notes, each led by its time).

### Face

[`packages/ui/src/face`](../../../packages/ui/src/face), and several side by side, [`FaceStack`](../../../packages/ui/src/face-stack): who or what a row is about.
A circle is a person; a rounded square is a thing or a place; a notice (a notification no person is behind) is a thing drawn round, as R10Bell's and R10Phones' `.fk` tiles are (#6672).
A notification's row puts its kind on the person's face as a `badge` (R10Bell's `.kb2`): a small round at the lower right, outside the face's clip, ringed in what the face stands on (`pane`, or `float` in the bell's panel); its fill is the `faceBadge` colour and its round is the `count` size, ring inside.
Which kind wears which mark or symbol is `notificationBadge` and `notificationSymbol` in `@repo/hooks/notification-rows`, and the row itself is [`packages/ui/src/notification`](../../../packages/ui/src/notification), the same on both apps: a press opens what it is about, or reads it, and one that does neither is not a press. A dot is before what is unread; the phone's list also has it white and bold.
The badge is decorative: the row says the kind in words.
Someone at another chapter wears its letters there instead (`chapter`), on its color, as beside each person in a council's job channel. The row names the chapter, so they are decorative too.
Every tile is neutral.
It draws a photo, else the person's initials on their own tint, else a thing's symbol. A photo that is slow, or can't be read, has the initials or the symbol stand in for it.
With neither a name nor a picture it draws the bare shape, never a made-up identity.
At `tiny` (16, `faceTiny`), the size a reply's quote, sent or waiting in the composer, draws beside a name (#8205), it draws the photo or the tint without initials, which can't be read that small; the name beside it says who.
A person who is not around is away (#6680): `away` takes the shared word (`awayWordFor`: Idle, Do Not Disturb, Invisible or Offline; Online and presence not yet loaded are not away).
Their fill and photo fade at `opacity.away`, their initials stay at full strength so they still read at 4.5:1 on every surface a face sits on (the contrast list measures each), and the word joins the name a screen reader hears ("Maya Kim, Idle").
No board draws another member's away face, so the fade is ours. Your own row at the foot of the sidebar keeps a full-strength face with your status in a word under your name, as R10MenuB and R9bStatus draw it (away, the word comes before your own line: "Idle · At practice"); only the collapsed rail, which has no room for the word, dims your face. Both forms put the word in the button's name ("Jordan Hale, Idle, your menu"), since a button's name replaces what is inside it.

### StatusSymbol

Status is a symbol, and its word shows under the pointer, on focus or on a tap.
Late and waiting share the yellow clock and are told apart by the word; two yellow overlapping circles say someone else on the list may be this person (#5985).
The symbols differ by shape as well as colour, because with red-green colour blindness the green, the yellow and the red can look alike.
Never a text pill for a status, and the same status is the same symbol on both apps.
Where the symbol says whose status it is, the symbol stays and the shape sits on its corner: Resources' Drive triangle wears a check, a clock, an exclamation mark or two bars cut out of a filled circle in the state's colour (`DRIVE_STATE_MARK`, Paul, 2026-12-24, [#8631](https://github.com/frapplive/Frapp/issues/8631)).

### StatusMark

The app's own states, as one symbol with the phone header's buttons, bare as they are: the connection, a recording, a vacant presidency the viewer may claim, Restart to update (Paul, 2026-12-15, replacing the pills that floated over the window).
One mark however many states, so a header never gives a row of them its room; it wears the most pressing one's symbol, and a second shows as a dot in its colour on the edge (`also`).
Its name is the states' words. A press on a lone state that lives somewhere goes there (a recording's screen, the presidency's confirm sheet); any other press opens the states beside it (`openBeside`).
The phone's is `apps/mobile/frapp/ui/status-mark.tsx`, gathered by `apps/mobile/frapp/shell/status-marks.tsx`; a screen with no header (your Profile, whose top is your name card, or an album, whose top is its cover), or one read until its header's row is under the clock, floats it in the top corner on a round of glass. Web draws the connection the same way in its sidebar's head (`apps/web/frapp/shell/connection-mark.tsx`), from the same symbol choice (`CONNECTION_SYMBOLS`). A recording under way is a row at the foot of web's sidebar, over the account (`recording-mark.tsx`), because it stays for a whole meeting and its clock needs room.

### ProgressBar

How far along something is, as one bar (`packages/ui/src/progress`). `ProgressSteps` is the same bar in parts, one for each thing to do, and `ProgressRing` a ring.
`then` is a second share drawn after the first in its own colour: a Find a time's "if needed" after its yeses (#9181).
The `frapp` tone is gold, for work Frapp Intelligence is doing (#9546).
The bar is a drawing; the figure beside it says the progress in words.

### AboutMark

What a setting means, or why it can't be changed right now, as a small faint symbol beside it whose words show under the pointer, on focus or on a tap, in place of a caption line under the row (#7899; Paul, 2026-12-14: "Maybe it's an icon, that you hover over and you see something").
`about` is an i in a circle, `lock` a setting held for now, a value the viewer can't change (a name the chapter set, a role out of their reach; its words say why) or, larger beside an album's name, whose album it is, `hidden` an eye struck through saying who else sees a value (a birthday only you see, a field only officers see; #7898), and on the phone `web` a tool that runs on the web only. The value beside a lock is plain text: never a greyed field and never a "Your role can't…" sentence.
It is a button, as `StatusSymbol` is, so the words are its name for a screen reader. It, `LockMark`, `StatusSymbol` and `FactSymbol` are one mark ([`packages/ui/src/word-mark`](../../../packages/ui/src/word-mark)), so they reach, focus and speak alike.

### Emoji

An emoji anyone wrote, drawn as Google's Noto image from Frapp's own server, so it looks the same on every device (#6735).
It is sized to its text (`size-emoji`, 1.25em), keeps the emoji's characters under the image for copying and screen readers, and falls back to the system's glyph when the image can't load.
`EmojiText` draws a string with each emoji in it as one. Frapp's own words and controls still carry no emoji; this is for members' emoji only.
The phone draws its own (`packages/ui/src/emoji`), from the same rules in `@repo/chat-core/emoji-image`. Its images are not shipped in the app: each is fetched once from Frapp's own web address (`EXPO_PUBLIC_APP_URL` and web's `/emoji/<version>/` path) and kept on the phone's disk, so an emoji never seen before draws as the system's glyph while offline (Paul picked fetching over shipping about 21 MB of images, 2026-12-05). React Native has no em, so the phone's `Emoji` is told the type role of its text and sizes itself by `emoji.inText`; while an image loads its place is empty. Unlike web's, the phone's image has no characters under it and is hidden from a screen reader: whatever draws one names itself with the real characters (`accessibilityLabel`), as `Row`, `Header` and a message's row do. The phone's `Row`, `Header` and `SectionHeader` draw an emoji in their title this way (`emojiText`), and `Chip` in its label (a reaction's tab in who reacted, #6627), so every list row, screen title, section title and chip in the new look does (a chat category's name too), not only chat's.

### Emoji picker

Its lines, section names, section symbols and skin tones are one part for web and the phone ([`packages/ui/src/emoji-grid`](../../../packages/ui/src/emoji-grid)); which emoji are frequent is `emojiRanking` in `@repo/chat-core/emoji-frequent`.
How a member reacts and writes an emoji (#6735; Paul picked direction A, "Quick row first", 2026-12-03, from Slack, WhatsApp, X and Substack).
A message's hover toolbar starts with four quick reactions: the member's most used emoji, or `QUICK_REACTIONS` until they have their own. Then comes Add reaction, which opens the picker.
A press on a quick reaction adds it, or takes the member's own back. Only an add counts as a use.
The picker is a solid popover at the popover's own width, 340px (`w-popover`; #6735 sketched about 310), with eight emoji to a line (`chat/emoji-picker.tsx`; its panel `emoji-grid.tsx` loads on first open, so the catalogue stays out of the thread's chunk, which `emoji-picker.spec.tsx` holds).
From the top, it holds:

- the search field, with the skin tone at its end: a hand that opens the six tones (default and five), kept per browser;
- "Frequently used", then every group, eight to a line, under section names that stay on screen while the list scrolls;
- a footer naming the emoji in hand;
- a row of section symbols that jump to a section. They are line glyphs, never emoji, and a symbol pressed during a search ends it.

The keys stay in the search field, as in Slack.
Up and down move the highlight a line, left and right an emoji (they edit the words while a search has some, until up or down moves into the list), Enter picks the highlighted emoji (the first match, straight after typing), and Escape clears the search, then closes.
A screen reader hears each emoji's name: the field points at the highlighted option.
Frequent emoji fade as they age (half again every 14 days, `@repo/chat-core/emoji-frequent`), so this week's emoji overtake last month's. A browser with recents from before starts from them.
A pick is sent in the spelling the message's chips already use (`canonicalEmoji`).
The skin-tone rule (`@repo/chat-core/emoji-skin`) is held to every toned image Noto draws.
On the phone, the reactions under a message are in: a round chip per emoji, drawn in Noto with its count, the chapter's colour where the member's own is among them, and a tap adds theirs or takes it back (#6735, step e1). As on web, a chip joins or leaves a reaction already there and isn't counted toward the member's frequent emoji; a blocked member's reaction is never drawn. A long-press on a chip opens who reacted (#6627, `apps/mobile/frapp/chat/reactors-sheet.tsx`), the rules of [Who reacted](../../behavior/chat/README.md), even where the member can't react; a screen reader gets it as an action on the chip, and on the message's row. The phone keeps the member's frequent emoji and skin tone under the same keys and rules as web (`apps/mobile/lib/chat/emoji-choices.ts`).
A press and hold on a message opens its menu (#6978, § MessageMenu) with, over the message, up to six of the member's frequent emoji (Paul's pick on #6735; web's toolbar keeps four, and a new member sees the same four defaults) and Add a reaction, which opens the picker as a tall sheet (`apps/mobile/frapp/chat/emoji-picker.tsx`): "Frequently used" and every group eight to a line under names that stay on screen, the skin tone at the title's end, the section symbols under the emoji, and the search in the bar's row at the foot. No footer names the emoji in hand, since a touch picks at once, and there are no keys. A pick from either counts as a use only when it adds a reaction, and is sent in the chips' spelling (`reactionPick` in `@repo/chat-core/reaction-spelling`, which web's toolbar reads too). The chips end in a + (#6967, #6735's step e2), as web's do and as Slack and WhatsApp end theirs, that opens the same tall sheet for that message; a pick from it follows the same spelling and use rule (`apps/mobile/frapp/chat/reaction-picker.tsx` holds the rule for both). The + is left out, not held still, where the member can't react, on a message not sent yet, and under a message with no reactions, whose press-and-hold menu adds the first (a thread's rows open the same menu, #7590); a screen reader gets it as an action on the message's row too. The phone loads the catalogue with the conversation, since Metro bundles it whole: a deferred `require` would only put off reading it, not downloading it.

### Chip

A small labelled fact ([`packages/ui/src/chip`](../../../packages/ui/src/chip)).
A chip that states something is squared; one the person picked and can remove is a pill with an X.
A chip that toggles, and a picked chip, is a control: it takes the grey fill with no edge ([§ Three looks](#three-looks)), and on the phone it is `controlSmall` 32 tall, where a chip that only states something stays `chip` 26 (#8315).
The chapter's colour marks a chip that is on.
A row shows the first one or two of a set, such as a member's roles, and then a count.

### DayList

`DaySection`, Calendar first: things filed by day.

- A day's name is a heading over its things, with its date beside it: "Today", "Friday, January 1". A day with nothing on it isn't there, except today.
- An event is a [`Ticket`](#ticket) and a task a [`TaskCard`](#taskcard), one under another in the day's own order. One overdue task is drawn as itself; more are one card that counts them.
- What each day lists, and in what order, is `@repo/hooks/calendar-view`, read by both apps.

### Ticket

An event as a ticket: `Ticket` in [`packages/ui/src/ticket`](../../../packages/ui/src/ticket), drawn from one look on web and the phone. It replaced the event row, and with it the outlines around what is on now and what starts soon.

- The hour stands on a stub in the event type's colour, black on it. The rest is the same colour with the lights down, or grey for an event with no type (`ticket` in `@repo/theme/paper`). Opened, it is the [`EventTicket`](#eventticket).
- One ticket on Calendar, never two, is bigger, in its own colour like the rest (a council's page on the phone leads with the same one, saying who is here): the first event on now (`eventOnAt`, the rule every Now surface reads), or else the first timed one still to start. It says "Now, until 4:00 PM" or "Until 4:00 PM". An all-day event is never it.
- The other tickets leave out when they end, except one that is on now ("Now, until 4:00 PM" leads its line). One that lasts for days says it on any ticket, by its day: "Until Sunday, December 6".
- One that is over is dark all through, its picture faded.
- What a row said with a symbol is a small label on it: Required, or how a required event went (Attended, Missed, Excused). A label's color is never the only thing that says it.
- The picture is picked from the words in the event's name, then from its type's name (`eventPicture`; a memorial or a vigil gets the plain star), and is decoration: a screen reader hears one line, the name, whether it is on now, the hours, the place, the points and the label (`eventTicketLabel`).
- An event posted in a conversation, and one Frapp Intelligence offers to make, is the same ticket on its own (`eventOwnTicket` in `@repo/hooks`): with its day, whoever it is for, and an officer's count of who has checked in. All of a posted one opens the event. One the reader can't open says so on it, with nothing to press, and never that it was deleted.
- `small` is one in web's sidebar and over Messages on the phone, with no picture: what is on or next. On a chapter's, a council's event says whose it is by the letters on its mark ("IFC").
- The ticket holds no press. Each screen puts its link, menu and focus ring around it, and the open event keeps a ring on web.

### TaskCard

A task, the ticket's sibling: `TaskCard` in [`packages/ui/src/task-card`](../../../packages/ui/src/task-card), drawn from one look on web and the phone ([#9143](https://github.com/frapplive/Frapp/issues/9143)). It is the one shape a task has: on the Tasks page, on Calendar, in what needs you, in a conversation, and opened. (Paul, 2026-12-26: "Events have had a consistent look across the board which is good, but tasks, not really.") There is no note, pad or white sheet for one.

- Its end is cream and says whose it is: a box to tick when it is yours, a dashed one when it is anyone's, and a face when it is somebody else's, or several faces at the far end when it was given to many. What isn't a task but waits on you the same way (a poll, a bid vote, a council's invite) is the same card with what kind of thing it is on the cream.
- The rest is charcoal: its name, and one line saying when it is wanted or who is asking. One past its day says so in a warm red. One of your own that is done is struck through.
- One anyone may take has a gold Claim (`take`), and one an officer can sign off from a conversation has Confirm. One that can't be pressed right now is greyed (`held`), and a press says why. Someone who may only see it gets the card with no button.
- Cards stand one under another, never two across. `small` is one in web's sidebar.
- The card holds no press. `PressedTask`, in the same folder, puts its link, its box, its button, its menu and its focus ring over it, and a tick can be undone where it was made.

### EventTicket

An event opened: `EventTicket` in [`packages/ui/src/event-ticket`](../../../packages/ui/src/event-ticket), the same ticket Calendar has, at full size ([#9139](https://github.com/frapplive/Frapp/issues/9139)). It is the top of the event's page on both apps, and what New event and Edit event fill in. Nothing else on the page is paper.

- Its end is the type's colour, with the picture and the name. The rest is the same colour with the lights down, never a white sheet (Paul, 2026-12-26: a white one on a dark page "clashes like nothing else"). Under the tear: the day, the hours, the place, then what it is in printed words ([`Label`](#label)), and what it is about.
- One that is on says "Now, until 8:30 PM", who is here so far as a line that fills, and Recording while a phone records it. One that is over is an [`OpenedDay`](#openedday) instead.
- Its "..." is in its corner on the phone. On web the pane's own row has it.
- A ticket too narrow for the picture beside the name, or a phone with its words set large, leaves the picture out, as Calendar's does.
- On web, someone who may edit the event changes its name, when, where and details on the ticket, where they are read.
- A line on its way is held at its own size (`"coming"`, or `"comingShare"` with the track it will have), so nothing under it moves.

### OpenedTask

A task opened: `OpenedTask`, in the same folder, and `TaskStep` for each of its steps. It is the same card, taller: the top of a task's page and of one up for grabs, and what New task and Edit task fill in.

- Its box is there when it is yours to do, and ticks it as Mark done does; what it waits for (a photo, a link) is under the card. One somebody else has shows their face, done or not. New task and Edit task say it the same way as you pick who it is for: a dashed box while it is up for grabs.
- Then the name, when it is due, who gave it ("Given by you to Ryan Castellano" on one somebody else has), what it is about, and its printed words. One that is late says how late in a word, and its due line is the warm red.
- Its steps are under a line across the card, each with a box, or a bullet on a task nobody has taken. A step that is done is struck through. Someone who may change the task adds one on the last line, and takes one off with the cross at its end. The boxes are faint for someone who may read the steps but not tick them.

### WrittenTask

A task as minutes write it: `WrittenTask`, in the same folder, the card's shape for one that isn't a task yet. Its cream end has the face of whoever it is for, or the dashed one. Who and When are pills under its name, picked in place, and "..." takes it out ([#9147](https://github.com/frapplive/Frapp/issues/9147)). A suggested one, on the meeting's page, has its button there instead.

### DayTicket

A meeting by the day it was held: `DayTicket` in [`packages/ui/src/day-ticket`](../../../packages/ui/src/day-ticket), drawn from one look on web and the phone ([#9147](https://github.com/frapplive/Frapp/issues/9147)). Resources lists meetings as these, New minutes and Link a meeting pick from them, and a meeting's Coming up is them.

- Its stub is the event type's colour with the date on it, or grey for minutes with no meeting. The body is the same colour with the lights down: the name, then what the minutes say in short, a few lines at most.
- Minutes somebody is still writing say whose they are, and have Finish for their writer. A meeting with none has Write, for whoever may start them.
- It never turns from grey to a colour as the page loads: a shape stands in until the type is known.
- Its button is gold where it is what the page is for, and `quiet` where it may be left alone (Add, Open).
- Picked out of a few (`picked`), it has a gold ring and a gold check at its end.
- `PressedMeeting`, in the same folder, puts its press, its button and its "..." over it.

### OpenedDay

The same ticket opened: `OpenedDay`, in the same folder, the top of the page of anything on the calendar that is over, and of minutes being written. It says the name, the day and hours, the place, and who came as faces and a count that opens People. Minutes with no meeting yet have a calendar mark where the day goes, and Link a meeting on the ticket.

Under it, a meeting's page is one page of minutes, with no tabs ([#9147](https://github.com/frapplive/Frapp/issues/9147), Paul, 2026-12-26):

- In short, then what is yours as task cards, then what is coming up, then what was decided. Everything else is a row that opens its own page. On web, In short and Decided stand beside Yours and Coming up while there is room.
- A part with nothing in it isn't there. The last line says who wrote them and who can read them.
- Writing them is the same page with its words typed where they are read, and the bar holds Draft and Post minutes. Posted minutes edit the same way, with Save.

### Points

Lines to read, a dot before each and no box round them: `Points` and `Point` in [`packages/ui/src/points`](../../../packages/ui/src/points). [`BulletBox`](#bulletbox) is the same lines being typed.

### Decision

Something a meeting settled: `Decision` in [`packages/ui/src/decision`](../../../packages/ui/src/decision). A green check is voted through, a cross is voted down and a dash is put off. Its count is a bar and words ("Passed 17 to 1"). When nobody counted, the check is grey and there is no count.

### Adding

The last line of a list being written, a plus and what it adds ("Add a decision"): `Adding` in [`packages/ui/src/adding`](../../../packages/ui/src/adding). `AddMore` beside it is the same line as a press.

### ClassCard

A class in Backwork: `ClassCard` in [`packages/ui/src/class-card`](../../../packages/ui/src/class-card). Its code is on a band in its department's colour, then its name and how many files it has. At the top of the class's own page (`open`) it is wide and says who teaches it too. Two departments share a colour only once there are more of them than colours.

### ScanCode, CodeCard and CodeStage

A code someone scans is drawn one way everywhere: `ScanCode` in [`packages/ui/src/scan-code`](../../../packages/ui/src/scan-code), its squares from `drawQr` in `@repo/formatting/qr`, dark on white whatever it stands on. A sign-up form's has the chapter's photo or letters in its middle. `CodeCard` in [`packages/ui/src/code-card`](../../../packages/ui/src/code-card) is that code on a violet card with what a scan does and its link, and `CodeStage` in [`packages/ui/src/code-stage`](../../../packages/ui/src/code-stage) gives it the whole screen: words over it on a phone, beside it on a laptop. A check-in code has no mark, because it changes every few seconds and has to be read from the back of a room.

### FileTile

What kind of file a row is, in the letters people know it by (PDF, DOC, XLS), or its symbol: `FileTile` in [`packages/ui/src/file-tile`](../../../packages/ui/src/file-tile). Each kind has its own colour everywhere files are listed, except a file of Backwork's, which wears its class's.

### KindTicket, KindBar and KindDay

A kind of thing in a list of kinds, by its color: `KindTicket`, `KindBar` and `KindDay` in [`packages/ui/src/kind-mark`](../../../packages/ui/src/kind-mark), on Settings' Event types and Stages and in your own points and hours. An event type leads with a small ticket in the color its events have, a stage with a bar in the color its prospects have, and a line of points or hours with the day it was, on its kind's color (`pointCategoryColor`).

### ProspectCard and OpenedProspect

Somebody the chapter is getting to know: `ProspectCard` and `OpenedProspect` in [`packages/ui/src/prospect`](../../../packages/ui/src/prospect), drawn from one look on web and the phone ([#9148](https://github.com/frapplive/Frapp/issues/9148)). They are a ticket's shape with a person's initials on the stub, since a prospect has no photo.

- The color is their stage's, the same one on the board, in a list, in the summary and on their page (`rushColumnColour` in `@repo/hooks/rush-people`). Someone closed is grey. The stage's name is always there too: `StageDot` is the color before that name, never in its place.
- A card says one thing under the name: a follow-up that is due, else how long they have been quiet, else how they stand (`rushBoardLine`). `small` is one on web's board. The phone has the bigger one for whoever needs reaching out to, and a row led by `ProspectFace` for everyone.
- `OpenedProspect` is the top of their page: whose they are and their class, what the chapter rates them for a role that sees results ([`packages/ui/src/rating`](../../../packages/ui/src/rating)), and a step for each stage up to their own with what comes next. A press on the steps opens the stages. Once they are closed, why stands there instead.

### Ballot

One person the chapter is voting on, on a card in their stage's color: `Ballot` in [`packages/ui/src/ballot`](../../../packages/ui/src/ballot), drawn from one look on web and the phone ([#9148](https://github.com/frapplive/Frapp/issues/9148); the vote's own rules are in [`rush.md` § Voting on bids](../../behavior/rush.md#voting-on-bids)). A vote shows one person at a time, with the answers under them; everybody in it is beside them on web and a press on the title away on the phone.

- It holds what a member needs to decide: the name, their rating, whose they are, what members say and what the chapter knows. Notes past the second fold, unless only one would.
- In the room it shows how many have voted against how many must, and nothing about how it is going. On a wall it is `large`: its name, its result and its count are read from across the room.
- Once it's over it says how it went in words with a mark (Passed, Not passed, No result), and for whoever may see the count, how the answers split and what it took to pass. A count that is asked for opens under its button. The parts are told apart by shade and by the line under them, never by color alone.
- `BallotSteps` is how far through the names someone is, a part each up to twelve and one bar past that.

### Note and History

What members say about somebody, and what has happened with them: `Note` in [`packages/ui/src/note`](../../../packages/ui/src/note) and `History` in [`packages/ui/src/history`](../../../packages/ui/src/history), on a prospect's page. The two are apart, so what someone said is never lost between logged calls.

- A note has its writer's face and name, its day, and no bubble round it. The newest is last, beside the field where one is written.
- History is a line each with a symbol, the newest first, on one thread. A line that opens something is one press, all of it.
- Either shows its newest five, with Show all for the rest.

### Label

A word printed on a ticket or a task's card: `Label` and `Labels` in [`packages/ui/src/label`](../../../packages/ui/src/label). An event's and a task's facts are words, not symbols (Required, 10 points, Photo needed), and one that went badly is in rust, one that went well in green.

### PaperChip

A pick made on a colored card: `PaperChip` in [`packages/ui/src/paper-chip`](../../../packages/ui/src/paper-chip). A new event's types are a row of them on its ticket, each with its colour, and the one picked has a tick and colours the ticket. Who may read minutes being written is one on their ticket too, whose words go onto a second line before they are cut. A [`NameCard`](#namecard)'s roles are the `small` one.

### ChapterTile

A chapter as a council counts it, on a ticket of its own color: `ChapterTile` in [`packages/ui/src/chapter-tile`](../../../packages/ui/src/chapter-tile), laid out by `ChapterTiles`, drawn from one look on web and the phone ([#9148](https://github.com/frapplive/Frapp/issues/9148)). A council's open event is a wall of them.

- Its letters, its name, and how many of its people are here out of how many it was asked for. The line along the foot fills as they come.
- Full, it lights up whole in its color, so the chapters still short are the dark ones. Where nothing was asked there is only a count, and nothing to fill.
- A chapter is never shown to a council by its picture, only by the letters and the color it picked ([`council-officers.md`](../../behavior/council-officers.md) says what else a council sees).

### SeasonCard

A council's season at the top of its Recruitment: `SeasonCard` in [`packages/ui/src/season-card`](../../../packages/ui/src/season-card), drawn from one look on web and the phone ([#9148](https://github.com/frapplive/Frapp/issues/9148)). It has the term, its numbers, and a line from the first day to the last with today on it and the days for bids marked. A season that is over has no line.

### Wall

The calendar on the wall: `Wall` in [`packages/ui/src/wall`](../../../packages/ui/src/wall), a month in coral with the lights down, under a bright band with its name ([#9143](https://github.com/frapplive/Frapp/issues/9143)). It is on top of Calendar, and there is no Month view beside it. What a page of it holds is `useWallCalendar`, for both apps.

- It shows a week, and the month once its foot is pulled or pressed. On web, where the days have room beside it, it is always the month (`small`).
- A day has a dot for each event in its type's color, and one plain dot for its tasks and birthdays, three at most (`WallDay`). A screen reader hears what is on it.
- Today's number is in peach, and the day picked has a ring drawn by hand. The list starts from the day picked. Turning a page picks nothing, so the list stays put.
- The month and the arrows that turn it share a line at any width. Where that is narrow, Today goes under the month.
- The days are one Tab stop on web, which the arrows move about in.

### Box

`Box` ([`packages/ui/src/box`](../../../packages/ui/src/box)) is the box a task's card and its steps have, and `PaperBox` in `@repo/hooks` is what its press says and does.

### NameCard

Who someone is, on a card in their own color: `NameCard` in [`packages/ui/src/name-card`](../../../packages/ui/src/name-card), drawn from one look on web and the phone ([#9146](https://github.com/frapplive/Frapp/issues/9146), [#9149](https://github.com/frapplive/Frapp/issues/9149)). It leads a member's page and your own Profile, and nothing else on either is a card like it.

- Its color is the one behind their letters (`nameCardColour`), darker than a ticket's, with light words. A photo doesn't change it.
- Their face, their name, then one line: what they go by, else what they study, and the year they graduate ("Economics, 2028"). A year alone says whose it is ("Class of 2028").
- Under it, how they are right now, as a dot and a word. A time out says so there, before anything else would.
- Then their bio, and their first three roles, highest first, each with its color as a dot, and a count of the rest (one more is shown, not counted). Actives and Alumni get no chip, because they say nothing there. The dot is the only color a role brings.
- `around` is what a press does: on your own, the face, the status and the roles each open what changes them. The card holds no press itself.

Under the card: on your Profile, `Figures` ([`packages/ui/src/figures`](../../../packages/ui/src/figures)), one box of up to three numbers that each open their page (`FigureBars` while they load, in the same box). Then `Fact` ([`packages/ui/src/fact`](../../../packages/ui/src/fact)), a label and its value, whose press each app's `FactRow` gives it. Nothing on a fact says "edit", though pressing one of your own does; an arrow means it opens a page.

`Person` ([`packages/ui/src/person`](../../../packages/ui/src/person)) is someone in a row of them, a face over a first name and a line: the officers atop the Directory, over the list of everyone else. Someone an officer still has to see to wears the yellow clock on their face, as their row would.

### Plate

Something officers set up, on a card in its own color: `Plate` in [`packages/ui/src/plate`](../../../packages/ui/src/plate), drawn from one look on web and the phone ([#9150](https://github.com/frapplive/Frapp/issues/9150); Paul, 2026-12-27). It is an event's ticket without the line to tear along: a bright end with the name, over what is set about it on the same color in the dark, a `PlateRow` each. Chapter profile is one, and a council's; so is a role, the join link while it is on, and a semester being ended.

- It takes any color, a chapter's or a role's, and keeps to it as nearly as words on it can be read (`plateOf` in `@repo/theme/paper`). What has no color of its own is `UNCOLORED`.
- What can be changed is changed where it stands: a name is typed over on its line (`SavedOnPlate`), a color is picked beside its pill, and a switch or a pick stands at its row's end. A `Picker`, a `Switch` and a `LockedValue` take the plate's ink by themselves (`packages/ui/src/stands-on`), so a screen puts them on it as they are.
- For whoever can't change it, each value is a fact with its lock, and the name loses its line.
- One plate leads a page, and the rest of the page is rows. A page of settings with no one thing to it has none. Log hours is one too, in service's color, typed and picked where it stands.
- `PlateTile` is something set into it: an address to copy, cut short where it is long, with how long it works under it, or a photo to add.
- `PlatePicks` is a line of picks under the name, for what is mostly picked: Log hours' how long and when.
- `SmallPlate` is the plate as one line of a list, which opens it: the chapter, at the top of the phone's Chapter settings.

### Tally

A number of your own, on its kind's color: `Tally` and `TallyTile` in [`packages/ui/src/tally`](../../../packages/ui/src/tally), drawn from one look on web and the phone ([#9149](https://github.com/frapplive/Frapp/issues/9149); Paul, 2026-12-27). `Tally` leads your Points: the total on its bright end, your place beside it. `TallyTile` is one of two side by side atop your Hours, with a bar under it only where hours are owed.

- Each is read whole, in a sentence ("60 points this semester, 2nd of 23").
- Under them is what they are made of, newest first, each line led by its day ([`KindDay`](#kindticket-kindbar-and-kindday)).

### MessageCard

A card posted in a conversation (a poll, posted minutes, and since #7590 a sign-up, Find a time, a form, points, hours, a role picker, a rush candidate and an announcement, and since #5985 the day's sign-ups; a posted Ask answer is drawn without the frame, as text to read, an event is its own [`Ticket`](#ticket) and a task its own [`TaskCard`](#taskcard)), drawn inside its message under the sender's line (R6Cards, #6450; minutes R15Meetings, #7285).
`ChatCard` (`packages/ui/src/chat-card/`) is the frame: the raised surface with a hairline edge and group corners, no wider than a dialog (`max-w-dialog`, 420), with an event type's colour as a stripe down the left (`plain` for a type with none).
`flush` takes its padding away for a card that is a list (the day's sign-ups): the rows are `Row`s running edge to edge, under a title that keeps the card's own inset.
Every card is made of the same parts, each one look on both, from `@repo/ui`:

- `CardType` is the type line ("Poll · Pick any"), with how it stands after it in its own color ("Service hours · Approved"). `CardTitle` is the member's own words; `CardSentence` is one line that names people, for points and hours; `CardLine` is facts or a state, quiet; `CardQuote` is what someone wrote, behind a rule.
- `CardFoot` is the last line: words, and at its end what it opens (Open on minutes, Export on a sign-up). `CardButtons` is a line of buttons, for what the card does itself, and `CardDone` is what the reader has already done ("You answered").
- `CardThing` is something kept elsewhere: its symbol, its name and one line about it, and says so while it loads, where the reader can't open it, and once it is gone.
- `CardHead` and `CardPart` are a card that is a list: its head with a count, and each part under a hairline. `CardStand` is where a posted event's ticket or a task stands.
- [`ChatChoice`](../../../packages/ui/src/chat-choice) is a row someone picks: a poll's option, or a sign-up's place, over a bar for how full it is. [`ChatOffers`](../../../packages/ui/src/chat-offer) is a list of things to join, a button at each one's end. [`TimeAnswers`](../../../packages/ui/src/time-answers) is a Find a time's times.
- [`ForwardedCard`](../../../packages/ui/src/forwarded-card) is a message sent on: who wrote it, when and where, over what it said.
It is the one place a box goes around content in a list: a card is a thing someone posted, not a row, so "A row is never wrapped in a card" (§ Row) doesn't reach it.
A poll's options each lead with a `ChoiceMark` (#8070): round on a poll that takes one pick, square on one that takes any (`choice_mode: "multi"`), empty as a ring and ticked as the main button's white with a dark tick once the viewer picked it, as a `Checkbox`'s box is drawn; a closed, sending or Polls-off card keeps the marks, dimmed. The card's words, the type line's "Poll · Pick any" among them, are in [`spec/behavior/chat/README.md`](../../behavior/chat/README.md). To a screen reader the options are a radio group or a group of checkboxes named by the question, each its own Tab stop with no arrow keys between them, because a press is a vote.
A Find a time's times (#9181) each have three `AnswerMark`s ([`packages/ui/src/answer-mark`](../../../packages/ui/src/answer-mark)), Yes, If needed and No, under one set of headings: a small round button that fills in its answer's colour when it holds the viewer's. Its touch target is 44 though it is drawn at 32. The time beside them opens who gave which answer, so names never crowd the card.
Web and the phone draw the frame and the lines inside it from that one look, worded from `@repo/chat-core/card-lines` and `CHAT_CARD_WORDS`. Where each card goes is in [`spec/behavior/chat/README.md`](../../behavior/chat/README.md).

### A message

Who sent a message, its words and what can stand in them, each one look on web and the phone ([#9145](https://github.com/frapplive/Frapp/issues/9145)). Cozy leads a run with the face and the byline, Compact puts the name on the words' first line with no face, and Bubbles holds the words in a bubble.

- [`MessageFrame`](../../../packages/ui/src/message-frame) is the row it stands in: the room over it in each density, the room for its face or Compact's time (`MessageLead`), and what marks it. A mention of you is tinted in the chapter's color with a bar, ahead of the light on a message a link just opened. `QuotedMessage` puts the quote a reply answers over the whole row, joined to the face. [`ConversationSkeleton`](../../../packages/ui/src/conversation-skeleton) is the same rows while they load, in the density they will have.
- [`SenderFace`](../../../packages/ui/src/sender-face) is the face beside it, in the season's hat or not. [`Byline`](../../../packages/ui/src/byline) is the name, in the color of the role that marks it, and when; over your own bubble it is the time alone. Where people from several chapters write, a `ChapterTag` follows the name. What doesn't fit beside a long name goes under it, so the name is cut last. `LeadName` is the name where it leads the words themselves, one step above them.
- [`MessageWords`](../../../packages/ui/src/message-words) is what it says, at the size of a page or (`size="row"`) of a list. In it stand `MessageTitle`, `MessageCode`, `MessageLink` and `MessageMention`, in the chapter's color or a role's. Over a picture, or on your own bubble, a fill in the words is solid, so it can be read.
- `MessageMarks` is what marks it: Edited, Pinned, then its flag, red where it is important. They follow the last word, or stand under a message with no words. In a bubble the flag is on the byline instead, since red can't be read on the chapter's color.
- [`Bubble`](../../../packages/ui/src/bubble) holds the words in the Bubbles layout. Its corners are round, except on the speaker's side toward another of the same stack.
- [`PinnedMessage`](../../../packages/ui/src/pinned-message) is one pin in a conversation's list of them: who wrote it and when, the message whole, and who pinned it. On the phone a press goes to it in the conversation, and whoever can unpin it has a menu on it. On web whoever can unpin it goes there from the menu, and anyone else by a press or the arrow on it.
- [`ScheduledCount`](../../../packages/ui/src/scheduled-count) is the line over the box for what its author has waiting to go, "2 scheduled messages · next tomorrow at 9:00 AM", with how many didn't send. It opens the list of them, one row each: when it goes, why it didn't where it didn't, and its words.
- [`RecordPill`](../../../packages/ui/src/record-pill) is an event, a task or a document linked in the words: its name, then a fact or two. Someone who can't open it reads "an event".

### ChannelFact and RoleDot

[`ChannelFact`](../../../packages/ui/src/channel-fact) is a label and its answer, a third and two thirds of the row: a channel's details, and who can see and post in a category. The answer is words, a control centered on the row, or pills under the label. [`RoleDot`](../../../packages/ui/src/role-dot) is a role's color before its name, and an empty ring for one with none.

### Round a message

The lines between messages and under them, and what floats over them, each one look on web and the phone ([#9145](https://github.com/frapplive/Frapp/issues/9145)):

- [`MessageLine`](../../../packages/ui/src/message-line) is one quiet line under a message: what it says, the few words that do something about it, bold (red where one throws something away), and an X where it can be put away. A message that wasn't sent, a photo album offer, the agenda's offer and a hint are all this line. Under your own bubble it stands at that side.
- [`NoteBar`](../../../packages/ui/src/note-bar) is what a conversation has to say over the message box, a line each with its one press, and one X: another phone is still signed in, notifications are off.
- [`ThreadSummary`](../../../packages/ui/src/thread-summary) is the replies a message started: up to three faces, how many, and when the last came.
- [`TypingRow`](../../../packages/ui/src/typing-row) is who is typing, as a message on its way. It takes room only while someone is. Its dots hold still under reduced motion.
- [`DayLine`](../../../packages/ui/src/day-line) is the day the messages under it were sent, `NewLine` where what the reader hasn't read starts, and `DayFloat` the day going by while the messages move.
- [`NewPill`](../../../packages/ui/src/new-pill) points to that line while it is out of view, with Mark as read. [`UnreadPill`](../../../packages/ui/src/unread-pill) does the same for an unread channel in the list.
- [`MessageNotice`](../../../packages/ui/src/message-notice) is one line about the whole conversation at the top of its messages: an important message still unseen, a jump that is looking, messages held back.
- [`ReadMark`](../../../packages/ui/src/read-mark) is whether your last direct message was read: one check for sent, two in the chapter's color for read. `ReadLine` has its word too, under the message, and turns to Read while the conversation is open.
- [`MovedInTile`](../../../packages/ui/src/moved-in) is someone who just joined, their face in a lit room.

### Small marks

Whose something is and how it stands, each one look on web and the phone:

- [`ChapterMark`](../../../packages/ui/src/chapter-mark) is a chapter's picture, or its letters on its color. In a list of other chapters it is `wide`, where its letters are never cut, and on that chapter's own `color` where the reader is told it, as a council is (`markOf`); otherwise it is `neutral`, because the space's own color marks only its own mark. `MarkRow` ([`packages/ui/src/mark-row`](../../../packages/ui/src/mark-row)) is several in a row, and a count of the rest.
- [`ChapterTag`](../../../packages/ui/src/chapter-tag) is the chapter or council someone speaks for, after their name: its letters on its color, then their role there on the same color dark. A role too long for its line is cut before the letters are.
- [`WarnStrip`](../../../packages/ui/src/warn-strip) is an amber strip on top of a page that says what waits, with the one button that answers it: a sign-up form that is closed. On web the button drops under the words where both don't fit.
- [`SaidCard`](../../../packages/ui/src/said-card) is what someone said about something, in their own words on a group's surface: a task sent back, a task handed in, an excuse and how it stands.
- [`UpvoteTile`](../../../packages/ui/src/upvote) is a suggestion's upvote before its row's words, an arrow over the count, in the chapter's color once yours is one of them. `UpvoteButton` is the same on the suggestion's own page.
- [`LiveDot`](../../../packages/ui/src/live-dot) says whether something is being recorded now: red and breathing while it is, gray while paused, amber while it still has to be sent. It holds still under reduced motion.
- [`DoneMark`](../../../packages/ui/src/done-mark) is before each step of getting set up: an empty ring, or a green one with a tick once it is done.
- [`EditBadge`](../../../packages/ui/src/edit-badge) is the pencil on the corner of a picture a press changes: in the chapter's color over your own photo, small and pale over the chapter's mark.
- [`DriveMark`](../../../packages/ui/src/drive-mark) is the Drive symbol in Resources' header with how its copy stands on the corner: a check, a clock, an exclamation mark or, once it has stopped syncing, two red bars.
- [`KindTile`](../../../packages/ui/src/kind-tile) shows or hides one kind of thing on the calendar: its picture, its name and the dot it has on the days, filled while it shows.
- [`Swatch`](../../../packages/ui/src/swatch) is one color to pick, with a ring round the picked one: `whole` in a role's grid, `ticked` for the chapter's color in Settings, `ringed` in the founder's color step. The check is dark on a pale color and white on a dark one.
- [`CompareTable`](../../../packages/ui/src/compare-table) is two records that may be one person, side by side, with what merging drops crossed out: a real table on web, rows that scroll under the two names on the phone.

### Round the page

What the app itself has to say, each one look on web and the phone ([#9152](https://github.com/frapplive/Frapp/issues/9152)):

- [`NoticeStrip`](../../../packages/ui/src/notice-strip) is something to know over a page, with what to do about it: a role being viewed as, a presidency to claim on web, a council still being checked. It is a bar on the ground its app floats it on, and `card` stands it in the page by itself: Get the app in a phone's browser, the phone's notifications being off, and a council still being checked on the phone.
- [`Recap`](../../../packages/ui/src/recap) is While you were away: a line for each thing that happened, red where it asks for you, or the channels with something new where there is no summary. `small` is the one in web's sidebar.
- [`FoldLine`](../../../packages/ui/src/fold-line) is the quiet line that shows the rest of a short list, "Show 3 more", and folds it away.
- [`ReleaseLine`](../../../packages/ui/src/release-line) is one line of What's new, bold where the reader's last update brought it in.
- [`ConversationRow`](../../../packages/ui/src/conversation-row) is one conversation in the list, with its last words. Someone at another chapter has their chapter's letters on their face, and its name is read out after theirs. [`ThreadRow`](../../../packages/ui/src/thread-row) is a thread hanging from the channel or face it is in.
- [`FoundMessage`](../../../packages/ui/src/found-message) is a message a search found, and [`LitWords`](../../../packages/ui/src/lit) marks what was typed in it, as it does wherever a search shows its results.
- [`AlbumTile`](../../../packages/ui/src/album-tile) is an album by its cover, [`PhotoSquare`](../../../packages/ui/src/photo-square) a photo in a grid, and [`AudienceLine`](../../../packages/ui/src/audience-line) who will see photos from a locked channel.

### Frapp Intelligence

A conversation with Frapp Intelligence, drawn from the same looks in web's panel, on the phone's page and in a channel ([#9151](https://github.com/frapplive/Frapp/issues/9151); Paul, 2026-12-26: "It should feel like an AI agent, Claude or Google or anything else"). It is dark all through, with no white card on it.

- **Its light is gold.** It rises from the foot of the page, under the field it is asked in (`askLight`): brightest before the first question, a little less while it thinks, and low after that. The field has the same light round it (`askGlow`).
- **`Crest`** ([`packages/ui/src/crest`](../../../packages/ui/src/crest)) is Frapp's mark on Frapp's own words: large over the greeting, small beside what it is doing, and before the line that says it can be wrong. Its light breathes while Frapp thinks, and holds still under reduced motion. Nothing else on the page moves by itself.
- **The parts of a turn** are in [`packages/ui/src/turn`](../../../packages/ui/src/turn). `Question` is the member's words in a grey bubble, folded at six lines with Show more. The answer has no frame. `ReadStep` is one thing it read, `Source` one place an answer came from, `Offer` the gold edge round what it would make, and `Done` the line once that is made.
- [`IntelligenceMark`](../../../packages/ui/src/intelligence-mark) is its name, wherever it is named. [`AskSuggestion`](../../../packages/ui/src/ask-suggestion) is a question to start with, [`AskSteps`](../../../packages/ui/src/ask-steps) how long it thought and what it read, and [`ChannelTurn`](../../../packages/ui/src/channel-turn) the dark card in a channel. [`DoneLink`](../../../packages/ui/src/done-link) opens what it made, and [`LinkPicture`](../../../packages/ui/src/link-picture) stands before a link.
- While it thinks it says what it is reading, in gold ("Reading your tasks"); then how long it thought, which opens to what it read, a line for each kind of thing.
- A sentence's source is a small gold number after it. The sources themselves fold into a count at the end of the row under the answer, and open in place.
- **What it offers to make is the thing itself:** a task's [`TaskCard`](#taskcard) or an event's [`Ticket`](#ticket), in `Offer`, over Create in the chapter's colour, Edit, and a "..." with Dismiss and Report this. What it still needs is asked in words over the card with the answers to press (`AnswerPills` at `reply`), and Create is greyed until then. Edit is New event's or New task's own form: in the card's place on web, over the conversation on the phone. Once it is made the gold goes and the card stays, with who was told under it. A change to an event strikes what was and shows what would be in green.
- Send is Stop while a question is being answered.
- In a channel the turn is on a dark card with the gold edge and light, saying only you can see it, and an X takes it out of the channel.

## Choosing

### ViewSwitch

A page's views (Members, Alumni) on web, in the page's header and nowhere else. The phone has none, and nor do web's Calendar and Tasks: their views are a `ViewWord`.
The current view sits a step lighter (`fill-thumb`), never the chapter's colour, in a track on the grey fill ([§ Three looks](#three-looks)).
A page with one view draws none, and nothing sits over a list to change what it lists (Paul, 2026-12-01, [#6445](https://github.com/frapplive/Frapp/issues/6445#issuecomment-7301924377)).
The suggestions board's header has a second line, which holds its views and its search, as its drawing does (Paul, 2026-12-23, [#8869](https://github.com/frapplive/Frapp/issues/8869)).

### ViewWord

[`packages/ui/src/view-word`](../../../packages/ui/src/view-word): the view someone is in, as a word with a chevron: on the phone the second line of the page's name, or the first line of a list or a page's sections further down ([#9141](https://github.com/frapplive/Frapp/issues/9141); Things and Notion open a page's views from its name). It is the only way a phone page changes view: nothing there is a row of tabs or a switch. On web it stands beside the page's name, on Calendar and Tasks ([#9143](https://github.com/frapplive/Frapp/issues/9143)).

- A press opens the views beside it, with a check on this one, each one's count, and a line where a name alone doesn't say what it holds.
- The page's filters are the last row of the same list. With any on, the word says so in the chapter's color: "Members · 2 filters".
- A page puts everything that decides what is listed in the one word: Calendar's holds whose it shows, only what is required, and each kind of thing by its picture.
- While another view has something waiting on someone, a dot in the warning color stands after the word.
- A page's sections (an event's Agenda, Notes and People, before it has minutes) are `ViewSections`: the word, and the one section it names. A list shown one part at a time has the word at its own head, in its heading's place: a council's officer roles, the emoji in who reacted.
- Chips narrow what a search found (Find) or what a list holds (Photos); they never stand in for its views.
- With one view and no filter there is nothing to pick, so there is no word. With only a filter the word is Filter, and a press opens it.

### Tabs

[`packages/ui/src/segments`](../../../packages/ui/src/segments), with `ViewSwitch` and `Choice`. Sections inside one page, across its body, on web. The phone's are a `ViewSections` (§ ViewWord).
Tabs change which part of a thing you are looking at; a different list or a different way of seeing the page is a `ViewSwitch`.

### Choice

Two to four short choices that stay visible in a form or a row (attendance: Here, Late, Excused).
Every choice is named, so no control's result is a guess.
Where four of them meet a small phone the room beside the words gives way, never the words.
It never changes a page's view, or what a list shows.

### AnswerPills

A question's answers as separate pills, the one picked in white (`stage` where the page is about the question, `row` in a list, `reply` in a conversation): Yes, No and Abstain on a bid vote (#7674), or the answers to something Frapp Intelligence asks. Another press changes the answer.
Every pill records its press under one name, never its answer, so nothing that leaves the page tells a secret vote's answers apart. Each is its own Tab stop, so no key answers by moving. A choice that isn't secret is a `Choice`.

### RadioGroup

`RadioGroup` and `RadioRow` ([`packages/ui/src/radio`](../../../packages/ui/src/radio)): one of a few, each with a line under it, as rows in one `Group` ("This event" or "All upcoming events") ([#6987](https://github.com/frapplive/Frapp/issues/6987)).
A row is a lead, a title and one meta line; the picked one sits on the held grey with a check at its trailing edge, and the whole row takes the press.

- A screen reader hears one named radio group, and each row as a radio, checked or not, with its line; on the phone a press on a row not yet picked gives the selection tick.
- On web it is one Tab stop: the arrow keys, Home and End move between the rows, and an arrow picks the row it lands on, as a radio group does. Where a pick saves and redraws as it lands (Appearance), the arrows only move and Space or Enter picks (`arrowsPick={false}`).
- Where what a pick looks like says more than words, they are pictures side by side: `pictures`, with a `RadioPicture` each, its name under it and a ring in the chapter's color on the picked one. Appearance's density is (`DensityPicture` in [`packages/ui/src/density-picture`](../../../packages/ui/src/density-picture)).
- Short answers that fit one line beside each other are a `Choice`; a long list is a `Picker`. On web, four answers in a form go on to a second line (`wraps`) where a phone's window can't hold their words in one.

### Menu

[`packages/ui/src/menu`](../../../packages/ui/src/menu): `Menu` and `ContextMenu` draw one list of entries, so a right click on web and a long press on the phone open the same menu as the "..." button, a row's second list included.

- A row that is a choice or a toggle says whether it is ticked to a screen reader, not only by its check (#6675).
- Short: common entries first, a symbol on every row, rare ones last.
- A destructive entry is red, last, and under a line.
- Right click and long press are shortcuts, never the only way to an action.
- On web, the list a row opens stands beside the menu. In a window narrower than `windowRail`, which has no room beside it, the list takes the menu's place under a row that names it and leads back, as Slack's and Linear's do on a phone; Escape and the left arrow lead back too (Paul, 2026-12-25, [#9039](https://github.com/frapplive/Frapp/issues/9039)).
- A row with a menu takes it as `Row`'s `menu` on both apps: on the phone a long press opens it, on web a right click anywhere on the row; the row's "..." (`MoreMenu` in its trailing slot) is the visible way in (#7900). A row whose page has every one of those actions needs none: a role's.
- Where a thing's details are too much for a menu they open beside it, from a row in its "...": a channel's (R6Chat, R15Messages). Only the menu's folder draws the "...".

### Picker

Picks one value ([`packages/ui/src/picker`](../../../packages/ui/src/picker); its pill, [`picker-pill`](../../../packages/ui/src/picker-pill)).
Its rows are the menu's. A web list that is picked from without a pill, or that searches as it is typed in, is made of the same ones ([`option-list`](../../../packages/ui/src/option-list)).
It shows the current value, opens a list with a check on it, and adds a search field once the list is long (`OptionList`'s `search` on web, for every list that opens from a control).
No Save and no title: the pick is the commit.
`MultiPicker` picks any of a list and stays open while they are ticked (a bid vote's roles, #7674).
A filter names itself on its pill while its list reads the plain choices (`says`): "From" over "Anyone", "From Ravi Shah" over "Ravi Shah" (R15Messages).
Its pill is a button with a chevron (#8315): the height, grey fill and weight of words of the button beside it, its words at the button's inset ([§ Edges and heights](#edges-and-heights)); empty, it is a dashed edge with no fill.
A value Frapp guessed is asked: the pill is dashed and reads "Fall 2026?", with a check beside it that agrees (`onAgree`; a Backwork file's term, #9546).
A list can take what isn't on it, offered as its last row while it is typed (`adds`: a class the chapter has no files for yet).
An option can carry a count after its name (how many hold a role a bid vote can go to). On the phone it can carry a line under its name as well, which a search matches too: the Directory's Lists picker shows each list's count.

### Popover

A solid panel under the button that opened it, for a quick list or a filter: [`packages/ui/src/popover`](../../../packages/ui/src/popover). It and the menu stand on one surface, [`packages/ui/src/float`](../../../packages/ui/src/float), and a list's rows in one are the menu's ([`packages/ui/src/menu-row`](../../../packages/ui/src/menu-row)).
Escape or a click outside closes it.
Tab goes round inside it (rule 7); Escape, and a pick in a picker, put the focus back on its button.
It is not a place for a record or a form.
A popover a menu row opens floats from what it is about instead of a button of its own (`anchor`): the composer's GIF picker floats over the field, opened from the plus's GIF row. That menu keeps the focus off its button as it closes (`Menu`'s `onCloseAutoFocus`), so the focus stays in the popover rather than closing it. With no button of its own, a popover says where the focus goes when it closes (the GIF picker puts it back in the field), and a control inside its anchor that toggles it is not a press outside.

A list a field opens as it is typed (the composer's `@`, `+` and `/` lists, only one at a time: [`packages/ui/src/suggest-list`](../../../packages/ui/src/suggest-list)) floats over the field at its width, with the menu's rows, and never takes the focus: the arrows move through it, Enter or Tab picks (Shift+Tab still leaves), Escape closes the list and nothing else, and a click picks without leaving the field. An `@` or `+` list opens only on what the member typed, never on words put in the field for them (an edit, a draft coming back). With nothing to offer it isn't drawn.

### Dialog

Centred, for a short question: rename, confirm, discard.
A record, a long form or anything that scrolls is a pane or a page, not a dialog.
On web its buttons are compact and on the right, and it opens on the first thing to do, not a paragraph.
On the phone the bar asks it: the words grow up out of the bar and the answers share its row, the safe one first, so a question is answered in the same spot it came from ([#9165](https://github.com/frapplive/Frapp/issues/9165)). A tap outside, a drag down on its words, a screen reader's escape and Android's back give the safe answer; once a field in it has had the keyboard up, a tap outside or a drag only puts the keyboard away.
While its answer is being carried out a dialog is `busy`: every way out waits for it, and Cancel is greyed.
A dialog whose pick hands the focus on keeps it from going back to what opened it (`onCloseAutoFocus`, as `Menu` has): Forward to (`chat/forward-picker.tsx`, #6524) puts the cursor in the composer the message then waits above.
Forward to is also the one dialog that holds a list, as Search is: a search line over the conversations to pick from, at a fixed height so it never grows, and the pick is the commit.
A form dialog passes `changed` (or its child calls `useDialogChanged`), so Escape, a click outside and `DialogCancel` ask "Discard your changes?" before losing typed work; confirm dialogs and one-line name dialogs leave it out.

### Viewer

One thing opened large over the whole window, bare on the ground with no dim or frame around it: a sign-up form's code (`recruitment/form-code.tsx`), and photos, through `PhotoViewer` (#8280): a message's photos and videos (`chat/photo-viewer.tsx`, R15Messages "A photo opened large", #6770), an album's (`photos/album-viewer.tsx`, #7694) and a task's proof photo (`tasks/task-photo-viewer.tsx`, #6770), a message's PDF (`chat/file-viewer.tsx`), and the proof on a service hours entry (`profile/proof-viewer.tsx`).
The screen draws what is open and its top bar inside it; the viewer owns the surface, the focus and closing.

- It takes the focus itself on opening, so the arrow keys work at once and the first Escape closes it, not a hover word.
- Escape, the close and a click anywhere that isn't the thing shown or a control close it, the dark beside a photo and the empty bar included (Paul, 2026-12-19, #8280: "I don't like hunting for the x button"). A press that starts on the photo and ends off it, or that moved on the way (a swipe), doesn't. On closing the focus goes back to the thing it was showing.
- The browser's Back closes it too, and leaves the page under it as it was ([History rules](../web-dashboard/README.md#history-rules)). One whose photos have addresses says so with `addressed`, and its address is the step.
- Its keys, presses and right clicks stop at its edge: a right click inside gets the browser's own menu, never the menu of the row it was opened from.
- A PDF hands the focus on to its pages, so the arrows and Page Down read on. A press beside a page doesn't close it, and Fit stops at the page's own size, because a page as wide as the window shows only a few lines.

`PhotoViewer` (`@repo/ui`) is every photo viewer on web and the phone, so they behave as one. A screen hands it the photos, what they are from and what can be done with one, the same way on both; a photo that couldn't load says so, and one that is no longer there closes it. On web (#8280, before and after: <https://claude.ai/artifact/1cG7UVDrw7mLSSAP346VRX>; Google Photos, Slack and Medium were the comparables):

- The top bar: whose and when, or the album's or task's name; "2 of 3"; Copy Image (#8634; not on a video); Download; a "..." for the photo's other actions (in chat, Reply where the member can and Go to message, each run once the viewer has closed and given the focus back; the Pinned pane's holds Go to message); the close at the right edge. Icon buttons as anywhere else on web, never the phone's glass.
- The whole height of each side is the Previous or Next button, its arrow drawn as an icon button in its middle; in a window narrower than 760 (a phone's, a half screen) each side narrows to its arrow so the photo keeps the width. The arrow keys and a sideways swipe step too, all wrapping at the ends.
- A click on the photo zooms in at the pointer, to 2.5 times or the photo's own full size where that is larger, up to 4 (`zoom` in `@repo/theme/tokens`); moving the pointer shows the rest (a finger drags it), and a click again fits it; a press that moved is a drag, never a click. A trackpad pinch, + and −, and the pill of Zoom out and Zoom in at the foot go in steps; 0 or Escape fits it, Escape closing only once it fits. Ctrl or ⌘ with + − 0 stays the browser's own zoom. A new photo, a reopened one, or a window that changes size is fitted.
- Once the mouse rests for two seconds (`timing.viewerControlsRest`) the controls and the pointer fade, leaving the photo; any move or key brings them back. They stay while the pointer is on one, the "..." is open or one has the keyboard's focus; a touch screen keeps them.
- Chat's draws the message's other photos as thumbnails under the photo; an album's and a task's don't.
- A video plays where a photo would show, with the browser's own controls; it doesn't zoom, and a press on it is the player's, never a swipe. It starts by itself only when its tile's Play opened the viewer. Space plays and pauses it, M mutes it and F fills the screen with it. Its tile is its first frame with the round play mark a video link's card has (`PlayMark` in `@repo/ui`) and its length; its thumbnail in the strip has the mark, smaller. The sides and thumbnails say Video where what they lead to is one. Arrows and Space on the focused player are the player's (a seek, the volume); a video it stepped back to waits for its play button.

On the phone (#8280; iOS Photos, WhatsApp and Telegram were the comparables):

- The photo fills the screen on the ground. Its name stands small at the top on no glass (`TopName`: in a chat whose, with when and "2 of 3" on the line under it), with Back before it (§ WayBack), and its actions are the phone's bar at the foot (#9140): two quiet round buttons, and Save, which is what most people open a photo to do. In chat the two are Reply and Share; Copy Image is the one in an album and a task. What the bar has no room for is in the menu the name opens. Share, Copy Image and Save are busy while they run. How a save went shows in a small glass line over the bar, which stays while the bar is hidden. The viewer draws none of the app's status marks: those stay over every layer.
- A swipe pages. A tap hides the name and the bar and leaves the photo; another brings them back. A photo that couldn't load keeps them up, and still drags away.
- Pinch to `zoom.max`, double-tap to `zoom.step` where tapped and again to fit, and a zoomed drag looks around (`ZoomPhoto`, the one home of those gestures, which Resources' photo uses too). Zoomed, the pager holds still until the photo fits.
- Dragging a fitted photo up or down moves it and thins the dark, showing where it came from; past `gesture.dismiss` (100) a selection tick says letting go closes it, and a flick away faster than `gesture.fling` closes it from short of that. Short, or flicked back towards the middle, it springs back.
- A long press opens the same actions as the menu at the finger, with the firm tap a long press has everywhere.

## Forms

### Create forms

A name with no box (`FormTitle`), one line however many it wraps to, then one row for each property, each opening its choices where it is. The same rows in the same order on both apps.
The commit names the thing ("Create event") and sits in the header on web. On the phone it is in the bar, after a worded Cancel (§ Bar); a sheet's form has it at the sheet's foot.
An event's and a task's form is the thing it makes: the name is written on the [ticket](#eventticket) or the [task's card](#openedtask), with a new event's type or a new task's details and steps, and the rows are under it. The ticket takes the type's colour and picture as they are picked. The form's name is only for a screen reader.
On web an event's name, when, where and details change on its page, where they are read. Its whole form, behind the "...", has one Save.

### Field

`Field` gives a control its label and its error (`packages/ui/src/field`); `TextField`, `TextArea`, `SearchField`, `DateField` and `TimeField` are the controls.

- An error shows on leaving the field or on submit, never while typing.
- A screen reader hears an error once, when it appears, on web and on both phones, and again with the control when it lands there ([#6682](https://github.com/frapplive/Frapp/issues/6682)). A date and a time take their `Field`'s label and error the same way, on both apps, and their pill wears the error's edge ([#6906](https://github.com/frapplive/Frapp/issues/6906)).
- No helper line under a control whose label already says it.
- What is typed sits in the middle of its box, as a label beside it does. An iPhone sets a text field's words at the foot of a line taller than the face's own, where it centres a `Text`'s, so on the phone a field of one line takes its type from `entryText` (no line height there; the field centres its words in its own height) and a field of several lines keeps its line height and takes the room above and below its words from `useEntryPad`, which follows the phone's text size (`packages/theme/src/phone/index.ts`). This holds for every `TextInput`: a shared field's look says `typed`, never `text`, for one line (`packages/ui/src/field-control/field-control.spec.tsx`), and `entry-text.spec.ts` reads the styles of each one a screen writes itself and fails on a one-line field that takes `text`, and on a file with a `multiline` field that never takes `useEntryPad`. Web centres a line's words itself. Paul, 2026-12-19: "Text is NOT ALIGNED in any of the text boxes across the entire app" ([#8297](https://github.com/frapplive/Frapp/issues/8297)).
- A text field, a text area, the search field, a number field, a code's boxes, a bullet box and a box of chips (a To) are round and filled, on both apps: the controls' grey fill with no outline at rest, the chapter's colour (`accent-text`) on the edge while one is typed in, and `bad-edge` with an error (`packages/ui/src/field-control`). One line is a pill (`field`), several lines are a box (`control`), and a To, which grows a line at a time, holds the corner it opened with (`field-grows`) and stops at three lines of chips (`field-chips`), scrolling inside with the line being typed in view. What is typed on paper is a line of the paper, with no box (`packages/ui/src/paper-field`; `apps/web/frapp/ui/in-place.tsx` on an event's page). Three things typed in are not fields and draw none: the composers (chat, Frapp Intelligence, a prospect's notes) keep their own box, a create form's name has no box, and Search (⌘K) is itself the box, with a hairline between what is typed and what it found. Changed 2026-12-22 by Paul, who picked "Round and filled on both" once the buttons beside them were; from 2026-12-16 (#8139) web's were a tint with a line under it, Material 3's.
- A date or a time is picked, never typed into a native input, and reads in full words.

### NumberField

A whole number typed in place, at the end of its row (`packages/ui/src/number-field`; [#7573](https://github.com/frapplive/Frapp/issues/7573)): a small right-aligned box at a picker pill's height, `small` (32) on the phone (no 26 control since #8315), with its unit after it in muted words. It replaced the full-width text field stacked under a label that every number in Settings was.

- Digits only, up to `max`'s length, on the number pad on the phone. On web ↑ and ↓ step it within `min` and `max` (from empty, either lands on `min`); there is no native spinner.
- Its name carries its unit ("Needs follow-up after (days)"), since the unit beside it is hidden from a screen reader. Inside a `Field` it takes the field's label and error, as the other controls do.
- On a settings page it is a `SavedNumberRow` (`frapp/settings/saved-field.tsx` on both apps): the row's title says what the number is, a line under it only where the title isn't enough, and it saves on its own as `SavedField` does (Enter or leaving it, a quiet check, Escape puts it back), with what is wrong with the typed value in place of the line, in the destructive tone. Its title and line may take two lines (`Row`'s `wrap`), so a sentence-length title isn't cut short beside the box.
- In a form it keeps the value until the form's own commit: Enter (Done on the phone) is the form's.
- A number that can be negative (a points adjustment) or is a name more than a quantity (a founding year) stays a `TextField`.

### CodeBoxes

An emailed code typed one box a digit (`packages/ui/src/code-boxes`): the interest form's email check (R15Recruit) and every email code a sign-in asks for (`N-PhoneStates` 1, [#6564](https://github.com/frapplive/Frapp/issues/6564)).

- The code fills from the phone's suggestion: `one-time-code` on web and iOS (`textContentType="oneTimeCode"`), `sms-otp` on Android. A paste anywhere fills from the first box, over any digits already there; six digits go at once (`typedCode`, `@repo/validation`). The field over the boxes is faint (`opacity.unseen`), never fully see-through: iOS lets nobody press or paste into a field it can't see ([#9084](https://github.com/frapplive/Frapp/issues/9084)).
- Settings and a council confirm an address with it too, in one dialog or sheet that asks for the address, then the code (`EmailCode`).
- Over the house (`OnHouseProvider`) its boxes, like every field there, are darker, so what is typed reads over the drawing.

### BulletBox

[`packages/ui/src/bullet-box`](../../../packages/ui/src/bullet-box): `BulletBox`, bullets typed where they are read, one line a bullet: the minutes' In short and Announcements ([#7288](https://github.com/frapplive/Frapp/issues/7288)). It has no box round it ([#9147](https://github.com/frapplive/Frapp/issues/9147)): it is [`Points`](#points), and Add a line under them.

- Enter splits the line at the caret into a new bullet under it; Backspace at the start of a line joins it to the one above. A pasted block of lines becomes a bullet each, its markers taken off.
- Its value is the section's text, one bullet a line, blank ones dropped; the line rules are `@repo/validation`'s (`bulletSplit`, `bulletJoinUp`, `bulletLinesOf`, `bulletTextOf`), so both apps split and join the same way.
- A long bullet wraps and its line grows; there is always one line to type in.

### Checkbox

[`packages/ui/src/checkbox`](../../../packages/ui/src/checkbox): `Checkbox`, one thing agreed to or picked, and `Radio`, one answer of several where only one is.

- Its words are its label, and a link among them still opens on web.
- Empty is a ring in `control-mark`; ticked is the main button's white with a dark tick, never the chapter's colour, because a tick is an answer given and not a thing that is on. Over a photo the ring is white on a dark ground, so it reads on any picture (`ChoiceMark`, `on`).
- On web it is the browser's own control drawn by hand, so a keyboard and a screen reader get it for free. On the phone the whole row takes the press, words and all.
- One that can't change now has a faded mark, and its words stay as they are to read.

### Switch

`Switch`, the boards' `.tg`, first needed by a channel's details (R15Messages, #6450).

- One setting that is on or off, and saves the moment it is pressed: no Save beside it.
- On wears the chapter's colour, since a switch that is on is a thing that is on; off is a quiet track.
- It has no words of its own: the row it sits in names it, and `label` says the same to a screen reader.
- On the phone it is the system's own switch in the same colours, read from one look ([`packages/ui/src/switch`](../../../packages/ui/src/switch)), first needed by a channel's details at the top of Members (#7038).
- A viewer who can't change it sees `locked` instead: "On" or "Off" as a `LockedValue`, never a greyed switch. `disabled` is only offline or a save on its way.

### Locked

`LockMark`, `ViewOnly` and `LockedValue` ([`packages/ui/src/locked`](../../../packages/ui/src/locked)): what the viewer can't change, drawn as a fact (Paul, 2026-12-14).

- `LockMark` is the lock alone, a status-size button whose word (`HoverWord`: hover and focus on web, a tap on the phone) says why. Its default word is "Locked for your role" (a hover word: § HoverWord).
- `LockedValue` is a value in words with the lock after it, in a row's trailing place or a field's place. `Switch`, `SavedField` and `SavedNumberRow` draw it through their `locked` prop (a string is the reason); a picker draws it with the picked option's label, or "Not set".
- `ViewOnly` is "View only" with the lock, said once for a part of a page the viewer can only read: a section header's `action`, or the top of the view.
- Never a "Your role can't…" sentence under a form, or a "Locked ·" line on a row.

### UnsavedGuard

`useUnsavedGuard` and `DraftRestored`: never lose someone's work.
Leaving keeps the draft, and the form says so when it opens with one.
Cancel and the X ask first, and only when something would be lost.
A form dialog passes `changed`; a dialog that keeps its draft passes none and shows `DraftRestored`.

## States

### EmptyPlace

A page, a list or a section with nothing in it yet: a picture of its own, one line, and the button that adds the first one (Paul, 2026-12-24, #9088). It is [`packages/ui/src/empty-place`](../../../packages/ui/src/empty-place).

- Its picture is a small night scene with the missing thing outlined in gold. The outline holds a + for someone who can add it, and pressing the picture does what the button does.
- Someone who can't add gets the picture and the line, with no button and no +.
- Pictures, lines and buttons are one table for both apps, `EMPTY_PLACES` ([`empty-places.ts`](../../../packages/validation/src/empty-places.ts)); the drawings are `EMPTY_ART` in `@repo/theme/empty-art`. A new place is a new entry, never a one-off in a screen. How its line reads: [`writing.md` § Empty state pattern](writing.md#4-empty-state-pattern).
- An entry marked `row` is one row of a settings list or a section, inside a `Group`. Every other entry fills its page.
- The header's white button steps aside while the page shows its own, and comes back with the first item. It leaves its room behind, so the views beside it don't slide as the page loads, except in a tight header, where the title takes it. The phone's is in the bar (§ Bar).
- A search or a filter on a page that matched nothing is `NothingFound`: the flashlight, what was typed, and the way back.
- The missing piece drops in the first time a picture is seen, then holds still, and never moves with reduced motion.

### EmptyLine

[`packages/ui/src/empty-line`](../../../packages/ui/src/empty-line). One muted line where the rows would be, with at most one link after it, for what a picture would make light of or crowd:

- something gone, off, offline, or not this person's to open;
- a picker, a menu or a dialog with nothing to pick;
- one quiet section of a page that has other things on it.

### ErrorCard

[`packages/ui/src/error-card`](../../../packages/ui/src/error-card). The only state that is a card. A start that drags borrows it, without the symbol and with nothing to press ([`connection-state.md`](../resilience/connection-state.md#starting-on-a-bad-network)).
It says what happened and what to do in plain words, with one way to try again.
A part that failed to load never reads as empty.

### Skeleton

[`packages/ui/src/skeleton`](../../../packages/ui/src/skeleton). Loading draws the shape of what is loading: the same groups and row heights.
It is still, with no shimmer, and nothing jumps when the content lands.

### Toast

For something that has left the screen ("Deleted"), with at most one action, usually Undo.
A change that can show where it happened shows there, not in a toast.
There is one at a time: a new toast replaces the one showing.
On web it sits at the foot of the window, above the composer where there is one. On the phone it comes down from the top, under the status bar, since the foot of a phone holds the keyboard, the composer and the floating bars (Paul, 2026-12-15, #8045: "a toast that maybe comes down from the top on mobile"; he picked "Everywhere on the phone").

It leaves by itself after five seconds.
On web it waits while it is under the pointer or focused.
On both apps a `long` one stays fifteen seconds and has a Dismiss: its Undo is the way back from a real loss, such as deleted minutes.
On both apps a `lasting` one stays until its Dismiss is pressed, and shows that Dismiss to everyone: for an outcome nobody could piece together later.

A screen reader is told its line and that its action is there, in one sentence both apps build the same way (`toastSpokenLine` in `@repo/validation`): "Deleted. Undo available."
On the phone, with VoiceOver or TalkBack on, a toast that has an action does not leave by itself: it stays until its action is pressed, it is dismissed, or a new toast replaces it, and it carries a Dismiss control (and answers VoiceOver's two-finger scrub) for that.
It stays through one move to another screen, so delete and then back to the list still offers Undo, and comes down on the second move after it appeared, so its action never runs from an unrelated screen long after (#6898). The bound is the moves, not a time limit, since a time limit is what a screen reader user can't beat (WCAG 2.2.1). A `lasting` toast stays through any number of moves.
Without a screen reader the phone shows a Dismiss only on a `long` or `lasting` one; on Android a toast with an action stays as long as the person's "Time to take action" setting asks, and never less than five seconds.

**An error toast** says that something the member did failed (Paul, 2026-12-21, [#8544](https://github.com/frapplive/Frapp/issues/8544); drawn: <https://claude.ai/artifact/89f4F2Ks7GbPN2L4wJJQqP>).
The same toast carries the problem symbol in the bad colour and one line: what failed, then why.
It offers Try again only where trying again can work, and always a Dismiss.
It stays until it is acted on, dismissed or the failure clears, and comes down on the second move to another screen.
It is never also written on the page. These stay where they are:

- **A field that can't be sent as typed**, by the app's check or the server's refusal of what was typed, says so beside the field.
- **A screen or a part of one that couldn't load** keeps its error card (`ErrorCard`).
- **A failed thing still on screen that can be retried** (a photo's tile) keeps its own mark, and the toast says why once.
- **A message that didn't send** says so on its own row, with Retry and Discard.

`useFailureToast` (`@repo/ui`'s `failure-toast`) ties the toast to the screen's own failure state, so it leaves as the state clears; `useFieldFailure` splits a one-field form's failures between the field and the toast.

## Before the app

Signing in, joining, finding and starting a chapter, agreeing to new Terms and picking between chapters all stand on one drawing, the house (Paul, 2026-12-23, #8984; [the drawing he approved](https://claude.ai/artifact/5cBTSSVi8tiiHQi5k3FMv5)). What each asks, and why: [`onboarding.md`](../../behavior/onboarding.md#the-house).

### The house

- `packages/house-scene` draws it, once for both apps: cut paper at night, a street with a house on it, its door, and the room behind. Web paints it on a canvas in the page; the phone runs the same page in a web view, so a change to it goes out over the air.
- The marketing site's Chapters page draws it too. What only that page asks for, such as two houses next to each other, is its `HouseSetting`; what one leaves out is the app's own ([`landing/README.md`](../landing/README.md)).
- A screen says what it wants seen (`HouseView`) and where its own words leave room. The drawing works out how to get there and says when it has. `@repo/hooks/start-house` has the view behind each screen.
- It is decoration: it takes no presses, a screen reader never meets it, and no word or control is ever drawn in it.
- Anything in the room is whole. Nothing is cut by an edge, and nothing covers what it isn't meant to (Paul, 2026-12-21, of the old house: "stuff overlaps in the wrong ways").
- It draws the dark the words stand on, so they keep 4.5:1 over any chapter's color.
- A still picture of it stands in until it is up, when it can't be drawn, and in a shared link's picture (`apps/web/app/join-card/`).

### Stage

`Stage` (`apps/web/frapp/start/stage.tsx`, `apps/mobile/frapp/start/stage.tsx`) is one step over the house: the words at the foot, or on a computer in a column on the left with the house beside them.

- `Says` is a step's title and line, [`Later`](../../../packages/ui/src/start-later) the quiet way on under its main button, [`Refused`](../../../packages/ui/src/refused) what was wrong with a code, on a line that is there before it says anything. A labelled field says it in its label's place (`Field`'s `wrong`), so nothing under the field moves.
- With a phone's keyboard up the step stands on it, and what isn't needed to type (`Aside`) steps away. `FieldRelay` hands the keyboard from one step's field to the next, so it never goes down in between.
- A field and its results never move while someone types: the results lie over the house (`WithResults`).
- [`FindCard`](../../../packages/ui/src/find-card) is what they lie in: a line for each chapter, school, council or invite, with `LinkWords` for a press in a line of words.
- [`MadeRows`](../../../packages/ui/src/made-rows) ticks off what a new chapter gets, [`InviteCard`](../../../packages/ui/src/invite-card) is its link as a chat shows it, and [`FrappLockup`](../../../packages/ui/src/frapp-lockup) is Frapp's crest and name.

## On the phone

The phone has every component above, under the same name.
These are the ones only it has.

### FrappUi

The provider every new phone screen sits inside.
It hands a screen the tokens and the chapter's colour by role, and knows whether the person asked their device for less transparency or less motion, and whether a screen reader is on.
A screen reads the chapter's colour from it, never from the chapter's record.

### Screen

The frame of one phone screen: its header, its content, and what it asks of the bar at its foot (`bar`, § Bar).
Content never sits under the notch, the home indicator or the bar.
`foot` is what a page is answered with, held at a thumb however far its content is read (a bid vote's answers); `bar={null}` leaves the bar out, for a page that has only that to press.
A screen people read and browse (the four tabs, a record's page, a list, the loading screen) is `refreshable`: a pull at the top fetches every read showing again and starts over one that hangs, which is how a member gets past a stuck load on a weak signal. Forms and editors aren't, and a conversation isn't, because its messages arrive live (`PullToRefresh`, #8305).

### Header

The top of a phone screen ([#9141](https://github.com/frapplive/Frapp/issues/9141); Paul, 2026-12-24, of the title beside glass buttons: "It looks off to me"): its name, large and bold on the ground (`pageName`), and under it the view someone is in (§ ViewWord). On an opened page Back is a chevron before the name, on its line (§ WayBack). The page's main button and its search are in the bar (§ Bar).

- It is the first thing in the page, so it goes away under the clock as the page is read, and the clock keeps the ground behind it (`TopShade`), so nothing is read through the island. On an opened page the name comes back small in the middle of that line as its own goes, level with Back, so a page that scrolls only a little is never left without it.
- Nothing in it is on glass or a fill. At the end of the name's row are the "...", a status mark while there is something to say, and at most one symbol about the whole page (Resources' Google Drive).
- An event has its ticket for its top and a task its card (§ EventTicket, § OpenedTask), and no other title. Their "..." is in its corner, and the name comes back small beside Back once its own is past.
- Any other record's own name is its page's, a meeting's say. What it is and when come under it. The name takes as many lines as it needs, and the buttons stay by the first.
- A place has its own picture at the end of its name (`picture`, one of `PICTURES`): a mailbox for Messages, a camera for Photos. A record, a form and the Calendar's own views, whose tickets carry theirs, have none. The narrowest phones and very large words leave it out, so the name keeps the line. A status mark takes its place while there is one, and its room stays, so nothing moves; a symbol of the page's own (Resources' Google Drive) stands before it. A name with a word under it is at the picture's top, and stays there when the word goes (a search looks everywhere); one without sits level with the picture.
- A menu of one row is that row's own button, never a "..." of one; a greyed or a red row keeps its menu.
- A name that opens something has a chevron after it: to the right for a page of its own (Messages atop Chat), down for a pick over this one (the chapter's name, for someone in several). With nothing behind it, it is a plain title.
- A page can have one quiet line under its name (`line`): an open file's "PDF in House". A page about one person leads with their face (`lead`).
- A member's page and your Profile have a name card for their top (§ NameCard) and no other title. A member's "..." is in the card's corner.
- An album has its cover for its top, with its name, its lock, its dates and who added to it on the photo's foot (`ui/poster.tsx`; Paul, 2026-12-25: "make the actual albums a little more special"). An album with no photos has a plain header.

### TopName

The top of a page whose content runs up under the clock: a channel, a direct conversation, Frapp Intelligence and a photo ([#9141](https://github.com/frapplive/Frapp/issues/9141); Messages, WhatsApp and Telegram open a conversation from its name).
The name is small and in the middle, on no glass, with the channel's mark or the person's face before it. A press on it opens the page's menu under its middle, and the chevron says so. A name with nothing behind it has no chevron and isn't a button.
One quiet line can stand under it: the channel's next meeting, which opens the meeting, or the open thread's name in Frapp Intelligence.
A thread of a channel is part of a page, so it has `TopPlace` instead: "Thread in #general" at the start, and its "..." at the end.
Back is before either (§ WayBack).

In a channel, a direct conversation and a thread the messages scroll under it, and under the box to write in, which floats over their foot the same way; the list keeps the room both take at its ends, and a jump places its message in the part that shows (`ConversationFrame`, `ConversationStage`, #7834).
Under the clock and the name the messages blur (`EdgeBlur`): strongest behind the clock, thinning in small steps the whole way down and gone just under the name, so a message is part readable beside it and no line shows where the blur changes or stops (Paul, 2026-12-22, after Messages, Slack and Telegram); where nothing blurs it is a fade of the ground, near solid behind the clock. The foot does the same, mirrored: full from the screen's bottom, behind the keyboard while it is up, to just under the box's top, then thinning over the last stretch and gone by the foot's top, where the newest message rests, rising as the box grows (Paul, 2026-12-17, [#8185](https://github.com/frapplive/Frapp/issues/8185), after Claude's, Instagram's and Timeleft's composers: messages read sharp around and under the box before). A chat background runs under both, behind the messages wherever they are.
New message is a form: a plain `Header` with its To under it, and the box at its foot.

### Bar

The one bar at the foot of the phone (Paul, 2026-12-24, [#9140](https://github.com/frapplive/Frapp/issues/9140)): one piece of glass that takes the shape of where someone is. It stays where it is while the screens change under it.

| Where                                                                                                                  | What it holds                                                                                                                                                 |
| ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A tab's own screen                                                                                                     | The line to ask or find anything, the screen's own button, and the four places under them                                                                     |
| A page opened from there                                                                                               | The line or the page's own search, and the page's button                                                                                                      |
| A page with something to answer                                                                                        | The quiet choices, and the main one. Beside a fact ("38 of 50 here") a choice is only its symbol, and so is the main button where the fact would be cut       |
| A form, or a page being changed                                                                                        | Cancel in words where the line stood, and Save. Beside a fact or a search, Cancel is an X                                                                     |
| A meeting being recorded                                                                                               | The recorder: its level, the time, and Pause                                                                                                                  |
| A page for writing (a conversation, a thread, New message, Frapp Intelligence, a suggestion, a note about the meeting) | The well the words are typed in, and Send (§ DropFoot)                                                                                                        |
| An open file                                                                                                           | The page being read ("Page 3 of 14"), and Save or share, or Open in Google Drive for a file kept there                                                        |
| A photo                                                                                                                | Two quiet actions, and Save (§ Viewer)                                                                                                                        |
| A page inside a tab (your Points, inside Profile)                                                                      | The same as an opened page                                                                                                                                    |
| A page opened from outside the app, before sign-in (a council's check-in)                                              | The page's own button. With none, there is no bar                                                                                                             |

- **The line** reads "Ask Frapp Intelligence" for someone who has it and Search for everyone else, and shortens to "Ask" where the whole of it doesn't fit, or to Search's symbol alone. It is never cut. Words left half typed in the panel wait on it in white, until they are sent or emptied, or the panel is closed by its X.
- **The button** is the one thing most visits to that screen come to do, or the form's commit, for someone who may. It is the one thing in the bar in the chapter's colour. It greys until it can be done and a press says why, and it steps aside while an empty screen draws the same button under its picture. Edit is the button of an event, a task or a posting with nothing else to do there; otherwise it is the first row of the page's "...".
- **The page's own search** is typed in the bar, which rides up on the keyboard. While someone types it has the bar to itself. With words left in it the page's button is back as its symbol, since what it does may be for what was found (Copy emails). Its X, or Android's back, empties it and puts the keyboard away. It says what it searches ("Search 26 members") where that fits, and Search where it doesn't.
- **Cancel** is the only way out the bar holds. In a mode of the page (the Directory's Edit order, giving a role to several) it and Android's back both leave the mode, and the swipe waits until it is over. It asks first when work would be lost, and so does going to a tab from the line on a page that holds unsaved work. A double tap on it, or on the button, is one press, though the page under the thumb has changed by the second.
- **The places** are the four tabs, each with its word, its count on its symbol's corner, and your own face for Profile. The one you are in is white on a lens of the solid held grey, which slides from one to the next.

On a tab, reading down a list folds the bar to one row: the place you are in, the line, and the button as its symbol. Scrolling back up a little, reaching the top or pressing the place opens it again. It never folds while a screen reader is on.
On an opened page it rides on the keyboard, and the field being typed in is scrolled clear of it, so Save is never under either.
A page for writing and a photo draw it themselves, in the same place, so under them the shared one waits below the edge.
It is one height at any text size: its words stop growing at 1.3 times.
With Reduce Motion nothing in it slides or grows: one shape fades into the next.
`BarHost` draws it once, over the whole stack; a screen only says what it needs (`Screen`'s `bar`).

### PasteButton

Paste, in `apps/mobile/frapp/ui/paste-button.tsx`, for a screen that takes something from the clipboard: it reads on its press and never before one.
On an iPhone it is Apple's own button, because any other makes iOS ask first. Its fill is solid, because Apple lets it read only while it can be plainly seen, and its word is Apple's.

### WayBack

Back at the top left of every page opened from another (`@repo/ui`'s `way-back`; Paul, 2026-12-26: "bring back the back button living at the top left consistently"; Messages, Settings and Slack keep theirs there). A plain chevron on no glass, at the page's edge, in the same place whatever the page is: a record, a list, a conversation, an open file, a photo.

- It does what the swipe does, and asks first when work would be lost. It stays put while the page scrolls under it.
- The page's name starts beside it. A page with no name to stand beside (a member's, whose card is its top) gives it a line of its own.
- In a conversation, what is new in the others is a count beside it, as Messages has.
- A form, or a page being changed, has none: its Cancel is in the bar beside Save.
- A photo's is named for the photo ("Close this photo"), not for whose it is.
- An opened page has it without asking, one that failed to load included.

### DropFoot

The bar's shape on a page for writing (`ui/drop-foot.tsx`, `DropWords` in `ui/drop-words.tsx`; Messages, WhatsApp and Telegram were the comparables): the same glass, with a well for the words, and Send in the button's place.
It rides on the keyboard frame by frame and grows upward over the messages, six lines at most, and Send stays at its foot.
Words that don't fit on a line beside Send take the whole width, with the plus and Send in a row under them, until they are sent or emptied (Paul, 2026-12-10, [#7627](https://github.com/frapplive/Frapp/issues/7627): two rows while writing; ChatGPT and Claude do the same).

- The well holds the plus, the words and the mic. The mic stays beside Send while something is written. Dictated words land where the cursor was.
- While it listens, an X before the well throws the words away, and the well shows what is heard, the level and Stop.
- What the words go with stands over them, inside the glass: what is being replied to or changed, photos on their way, a card, the `@` list, what is scheduled. A refusal stands there too.
- A place nobody can write in just now says why in the well ("Only officers can post here"), with no plus, mic or Send.
- With larger text its six lines take more of the screen, up to one and a half times.
- The plus opens the phone's photo library where the keyboard is, and turns into an X (Paul, 2027-01-01, [#9544](https://github.com/frapplive/Frapp/issues/9544); Discord, WhatsApp and Claude were the comparables). The words stay where they are as the one takes the other's place. Camera and GIF sit on it, its arrow or a pull makes it the whole screen, and Done brings it back. Poll, Event, Find a time and Task are pills over the bar while it is open, and only then.
- The library is drawn by the phone, in its own process, so Frapp never sees a photo that wasn't picked and asks for no access. A phone too old for that gets a Photos button beside Camera and GIF, which opens the phone's full-screen picker.
- Each tap in the library puts its picture in the bar at once, before the file has been read, with a count of up to 10. Taking it off in either place takes it off in both.

A meeting's note opens in the same box over the recorder, and an X before the well closes it.

### BarPanel

What the bar opens into: the bar itself grown upward, solid, its line now a field at the foot with the keyboard up.
It stands as tall as what is in it, up to a little under the clock.
With nothing typed its round button is an X; with words typed it becomes the arrow that asks, for someone who may, and the field has its own button to empty it.
A tap outside, Android's back and a screen reader's escape close it too, and keep what was typed.
A page opened over it, from what a search found or by a notification, covers it, and Back finds it as it was left; the line on that page opens another. Going to another tab closes it.
Questions still being read as it opens have their room held, so nothing under them moves.
What it holds is in [`surfaces.md`](../../product/surfaces.md#the-apps-shell).

### Sheet

What someone picks from or fills in: the bar grown open (`Sheet`, on `BarGrown`; Paul, 2026-12-25, [#9165](https://github.com/frapplive/Frapp/issues/9165)). It stands where the bar does, starts as tall as the bar was and grows to what is in it, so what is pressed next is under the thumb that opened it. It goes back to the bar as it closes. A sheet that holds a few sections stays a sheet; a profile or a settings page is a pushed screen (Paul, 2026-12-17, #8192: "more screens means more maintenance").

It is as tall as what is in it, up to a little under the clock. `height="tall"` stands it at its tallest for a list that fills it (the emoji picker). While its list is searched it gets no shorter, so nothing moves under the finger as the rows get fewer.
One never opens on top of another. The second takes the first one's place, growing or shrinking from its height, and the first is back as it was when the second is done. A question a sheet asks (Discard your changes?) does the same.

- **The title**, on two lines when it needs them, with an optional `meta` line under it. A drag anywhere on it pulls the sheet down. One more thing can stand at its end (`titleEnd`: the emoji picker's skin tone). A sheet headed by its own thing (a council's invite) passes it as `head`, which drags the same, and `label` for a screen reader. There is no grabber.
- **The body**, which scrolls, at the sheet's one edge: a field, a line of words, a `Group`, a `SectionHeader` and an `ErrorCard` all start under the title, the last three adding no inset of their own inside it. `edge="flush"` is for rows that reach the sheet's sides and carry the inset inside themselves (a menu's, a picker's, a grid). A long list that scrolls by itself is a `SheetList` in a sheet with `scrolls={false}`, and can open at a given row.
- **The bar's own row**, at the foot, where the bar was: the same height, margin and round buttons, so nothing jumps under the thumb.

| The sheet | Its row |
| --- | --- |
| A form | Cancel, and its `commit` last, red where it destroys. Other things to do with it (`options`) stand over the row |
| A pick | An X last: the pick saves as it is tapped |
| A long list | Its search, then the X. While someone types, the X empties the search |
| Filters | Clear while any is on, how many are left where the page counts them ("12 of 41"), and the X |
| A step inside a sheet (`onStepBack`) | Back, which Android's back takes too; every other way out still closes the sheet |
| A form whose way out is an answer (`aside`) | That answer in Cancel's place: "Not now", "Keep it open" |

A tap outside, a drag down on the title, a screen reader's escape gesture and Android's back close it too. A form passes `changed`, and each of those and Cancel ask "Discard your changes?" first when work would be lost. A form that keeps its draft through a close passes `changed={false}`. While a form is being sent (`busy`), nothing closes it.
It rides on the keyboard, so its row is never under it. With Reduce Motion nothing in it slides or grows: it fades in and out.
The layer host draws one dim, under the top layer that asks for one, so a swap from one sheet to the next doesn't flicker.

A sheet looks lifted off the dim, and every other floating layer off what it sits on, one step lighter than what is under it (`lift` in `tokens.ts`, Paul, 2026-12-18, from the Send in chat board he picked on 2026-12-17): what the bar grows into takes `lift.onDim`, a menu, a bubble beside its control and a toast take `lift.onPage`, and each casts its level's shadow with a 1 px light along its top edge (`liftShine`); a shadow alone (a held row, a colour thumb) has none. The overlay kit reads `lift` (and on web, Find and a file's toolbar, which float on their own); a screen never paints a floating thing by hand. On an iPhone the dim blurs the screen under it as web's does (`glass.scrimBlur`); Android's dim stays plain, since Android blurs only a target it is handed, and so does anyone's with Reduce Transparency on. A menu or a bubble grows out of the control it came from, on `curve.pop`, a small settle past rest; Reduce Motion fades it in place.

### Menu

What can be done with one thing, or a short pick, right beside it (`Menu`; Paul, 2026-12-25, [#9165](https://github.com/frapplive/Frapp/issues/9165)): a symbol on every row, the common actions first and the destructive ones last under a line. It opens from a "..." button, from a row that is one pick, and from a press and hold.

- It opens under the thing, or over it where there is more room.
- A tap outside it, Android's back or a screen reader's escape gesture closes it. It has no edge to swipe down.
- **Held**, what is around the thing goes dark, so the thing is what is left to see beside its menu.
- A row with choices of its own (`submenu`: Remind me's times, Flag's, a task's Due date) puts them in the rows' place, under a row that leads back.
- More rows than fit beside a held thing scroll, so its name stays in view. Such a menu ends in the middle of a row, so it is seen to go on.

A pick of eight or fewer opens beside its pill or its row the same way (`Picker`, `PickerRow`); a longer one opens from the bar with its search.

### LongPress

`LongPress`, a `Row`'s `menu` and `useThingMenu`: a press and hold, with a haptic, opens the same entries the "..." button opens. It is a shortcut, never the only way to them. A row whose whole point is its menu opens it on a tap (`tapsMenu`).
Never the system's action sheet.

### MessageMenu

A held message stays where it was being read, with the member's reactions over it and its menu under it (`chat/message-menu.tsx`). The four done most stand side by side at the menu's head. Only where there isn't room for both does the conversation move, by as little as it takes, and it moves back as the menu closes. A long message keeps at least a third of the room, and never rests under the conversation's header. The conversation holds still while the menu is open: what arrives is drawn once it closes.

### WhenMenu

A message's "when", one component for Send later and Remind me (#8284): a few ready times, a line, then "Pick a day and time", which opens a day and a time of the member's own (`DayAndTime`, which a scheduled message's edit uses too). On web the menu is the control's own and the day and time a dialog (`WhenDialog`). On the phone, beside its control it is a `Menu` that grows from the control and then a bubble in the same place (Send later, beside Send). In a message's menu the times are Remind me's own choices, and the day and time a form from the bar (`WhenSheet`). Either way, leaving a changed day or time asks first. What each asks (its words, ready times, limits and why a time can't be taken) is one object, and the form's own rules one hook, for both apps (`useWhenForm`, `@repo/hooks/when-times`).

### Symbol

The phone's line symbols, asked for by meaning (`back`, `close`, `done`, `waiting`), never by drawing, so one meaning is one symbol on every screen.
