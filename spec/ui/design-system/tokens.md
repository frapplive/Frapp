# The new Frapp's tokens

The values the new UI tree draws with: every colour, size, radius, type role, shadow and motion class, on web and the phone, and on the desktop frame (moved off the legacy theme by the shell brief, #6447).
The code holds the values; this page holds what they are for, the rules for using them, and where the reference boards were rounded to get them.
Written in Stage 1 of the UI cutover ([#6444](https://github.com/frapplive/Frapp/issues/6444), epic [#6440](https://github.com/frapplive/Frapp/issues/6440)).
The components built from these tokens are in [`frapp-ui.md`](frapp-ui.md).
The legacy UI's tokens are in [`foundations.md`](foundations.md) and bind legacy code only, until the cutover's sweep deletes both ([#6461](https://github.com/frapplive/Frapp/issues/6461)).

## Where they live

| | |
| --- | --- |
| The one source | `packages/theme/src/tokens.ts`, exported as `@repo/theme/tokens` |
| Web (and the desktop frame from #6447) | `@repo/theme/frapp.css`, a Tailwind 4 `@theme` block plus the base layer that styles what the browser would draw on its own ([`frapp-ui.md` § What the browser draws](frapp-ui.md#what-the-browser-draws)), both generated from the source by `packages/theme/src/frapp-css.ts` |
| The phone | `apps/mobile/frapp/theme.ts`, which re-exports the source and adds a font family per weight, tracking in points and a shadow as a style |
| What holds them together | `packages/theme/src/tokens.spec.ts`: the committed CSS must equal what the source renders, the theme must compile as a closed set, and every text colour must clear 4.5:1 where it is used |

A value is written once, in `tokens.ts`.
After changing one, run `npm run tokens:write -w packages/theme` to rewrite `frapp.css`.
Neither app has a token file of its own: Stage 0 gave each app one (`apps/web/frapp/frapp.css`, `apps/mobile/frapp/theme.ts`), and within a day the two disagreed on five values, which is why Stage 1 moved them to one source.

## Rules

1. **Named for the job, never the look.** `raised` is a group on a pane, not "grey 2". No token says "Signet".
2. **A closed set.** The theme opens with `--*: initial`, so Tailwind's own palette, type scale, radii and spacing are gone, and the spacing scale lists its steps one by one. A class or a key that is not a token does not exist: `fr:p-9` is not a class and `space[9]` is a type error. Lint rejects a raw colour, an arbitrary value or a bare size anywhere in the new tree ([`../cutover.md` § The fence](../cutover.md#the-fence)).
3. **A board needs a value no token names: add the token.** Name it for its job, add it to `tokens.ts`, and say so in the PR. Never write the value in a component.
4. **The same name on both apps.** `fr:bg-raised` on web is `color.raised` on the phone; `fr:text-meta` is `text("meta")`.
5. **Dark only** until after the beta (Paul, 2026-11-30).

## What each group is for

- **Surfaces** step up by luminance: `ground` (the window), `pane` (anything read), `raised` (a group, a card, a dialog, a sheet), `held` (selected or held down), `float` (a menu or a popover). Text and lines are white at an alpha, so they sit correctly on all of them.
- **Lines and fills.** `line` edges a pane and rules rows; `line-strong` edges a floating layer or a picture; `field-edge` underlines web's text and search fields and edges the composer at rest; `control-edge` dashes an empty picker's pill and edges a role's dot that has no colour (a quiet button had it as an outline until #8315); `control-mark` rings an empty check, and edges a field under the pointer or a search that holds a value. `fill-control` (white at 9%) is the one fill of every control that isn't the main action, with no outline at rest: a quiet button, a picker's pill, the search box, the phone's fields, a segmented track, a chip that toggles or is picked ([`frapp-ui.md` § Three looks](frapp-ui.md#three-looks); Paul, 2026-12-19, #8315). `fill-thumb` (14%) is a switch's held segment, laid over that track, a clear step lighter on every surface. `fill-control-pressed` (15%) is that control pressed or open, and `fill-control-hover` (12%) under the pointer on web. `clear` is no colour: the edge a phone control keeps so a focus or an error draws one without moving its words, and a `plain` button's fill. `fill-field`, `fill-hover` and `fill-active` are the washes the rest take: web's filled text fields and the composer, a row or a bare control under the pointer, and a press.
- **Text** has four levels: `text`, `text-muted` (meta lines, section titles), `text-faint` (counts, timestamps, placeholders), `text-off` (cannot be used). `text-faint` clears 4.5:1 only on a solid surface, so text over glass or straight on the wash takes `text-muted` or stronger: the sidebar's section headings and the phone's section header counts do (#6679). Web's list in `apps/web/frapp/gallery/contrast-pairs.ts` and the phone's in `apps/mobile/frapp/ui/contrast-pairs.ts` measure each.
- **Status** is `ok`, `warn`, `bad`, drawn as a symbol's colour, each with a wash and an edge for the rare boxed state.
- **The chapter's colour** (`accent-*`) marks only what is selected, on or a link, plus the chapter's mark. Its seven roles come from the accent engine ([`accent-engine.md`](accent-engine.md)) at runtime; the defaults are the house gold run through the same engine. Web's shell sets a chapter's palette on its own element, and each class reads it there (the theme's accent block is `@theme inline` for that reason). The phone's provider (`FrappUi`, `apps/mobile/frapp/ui/provider.tsx`) reads the palette through `useChapterAccent` in `@repo/hooks` and hands the roles to components as `useAccent()`, so a phone component reads a role from there and never from the token module; the default shows only while no palette is loaded or stored (#6446).
- **The main button** is white (`main-button`). The states no board draws are tokens too: a filled button under the pointer, held down, and held back (`main-button-off`, a solid grey and not an opacity, so a button that stays focusable keeps a whole focus ring). **House gold** only where Frapp speaks as itself.
- **Redaction** (`redaction`, added 2026-12-09 with Backwork's bulk upload, #7305) is the black box drawn over a page to hide a name before it uploads: the black the flattener burns in, so what is drawn is what the file gets. Nothing else is drawn in it.
- **Event types** take one of eight fixed colours (`event-*`). The keys are stored with the type (`event_types.color_key`) and listed in the API's contract, and `EVENT_TYPE_COLOR_KEYS` in `@repo/validation` is held to them by a test ([`events.md` § Event types](../../behavior/events.md#event-types)): add a key in both places, never rename one.
- **Glass** (`chrome-glass*`) is for chrome only: the sidebar, bars, headers, the tab bar. Only the Glass primitive draws it. On the phone it has four modes (`apps/mobile/frapp/ui/glass.tsx`): the system's own glass on iOS 26, the recipe's blur on an older iPhone, the near-solid fill on Android until #3545 measures its blur, and an opaque `float` surface whenever Reduce Transparency is on. **The wash** is the field of colour at the top of the window; only the Wash primitive draws it.
- **Space** is a closed scale on a 2px grid, keyed like Tailwind's (four px to the step). **Sizes** have jobs: the window's inset and gaps, row and control heights, icons, faces, and the width or height one component needs (a menu, a dialog), added with that component (web's in #6445, the phone's in #6446). `tokens.ts` is the list.
- **Radius**: panes 20, groups 14, controls 12. A chip is 8. A button (worded or a symbol, the clear button in a search field and the back button included), a picker, a segmented control and a bar of buttons take `button`, and a one-line field (a text field, a number field, a search field) takes `field`; both are fully round, on the phone and the web (Paul, 2026-12-14, [#7947](https://github.com/frapplive/Frapp/issues/7947): "all the buttons need to be rounded like the glass"; his pick of phone and web together). Paul squared them to the control corner on 2026-12-10 ([#7573](https://github.com/frapplive/Frapp/issues/7573)); #7947 put the boards' pills back. The composer, and Ask's one-row box, take `composer`: half the one-line box as drawn (25: the composer's 48 and its edge), so one line is the same pill, but the corner stops there as a long draft grows, and the box becomes a rounded rectangle whose words keep one line's inset with its buttons on the bottom row, as iMessage, Slack, WhatsApp and Telegram draw theirs (#7560, 2026-12-10; until then it took `field` and stretched into a capsule). Send, and the plus at the composer's start, take `send`: concentric with the box they sit flush in, the box's corner less its 6px inset (`space[1.5]`), never under 4 (`sendRadius`), and never more than half the button, so on Soft they are circles (36 on both apps since #7626; the phone's composer drew them at 32 until then) and on Balanced and Crisp they are 4 (Paul, 2026-12-10, [#7599](https://github.com/frapplive/Frapp/issues/7599); until then web's and the phone's Ask Send took `button` and web's read blocky in the round box, while the phone's composer drew circles in every set). Ask's Send takes it in both its boxes, so Send is one shape wherever it is drawn (`ui/send-button.tsx` on each app). A field of several lines takes `control`: a box, not a stretched capsule. `full` is kept for what is always round: a face, a count, a dot, a switch, a chip and the cross on it. Corners are the same for everyone: a member's density changes none of them.
- **The composer's anatomy** (`composerAnatomy`, #7626, 2026-12-11): every size, gap, colour and glyph of the chat composer, once for both apps. The box is 48 inside its edge; the plus and Send are a control (36) across, 6 in from the edge, so they sit flush in its corners; the parts in the box are 10 apart; the words start 20 in when no plus comes first, are set in `bodyLarge` (16 on 22, a point over a message's, since #7627: Paul found the new composer "feels smaller than the old one"), and sit centred in a control's height (7 above and below a line) until the field grows, when they and the buttons keep to its foot. The field grows to six lines (146, `fieldMax`) and then scrolls. On the phone the box is one row at rest and two while the member writes (#7627, Paul's shape C, 2026-12-10, after Slack's phone composer): the words across the top and, 4 under them (`rowGap`), the plus at the start and the camera, the mic and Send at the end. It goes to two rows on focus, not on the keyboard (a hardware keyboard never raises the soft one), past one line of the member's own words (a placeholder that wraps never counts, Paul 2026-12-14) (and stays two until the words get shorter, since the wider field would fit them on one), or with a reply, an edit, a forward or minutes over the field, or photos waiting in the box; a status line or a dictation notice doesn't stack it. Web stays one row and grows. The mic (#7628) and the camera (#6503) are the phone's only, a control across in the muted glyph colour. Send is the main button's fill and glyph colour while ready and `fill-active` with `text-off` while grey (Paul, 2026-11-28), an up arrow, and a check while it saves an edit. The parts over the box are 8 apart. Photos waiting sit inside the box over the words (#8179, 2026-12-17): 64 squares (`uploadTile`) 8 apart (`uploadGap`), each with a 28 ring (`uploadRing`, a 2.5 line) while it uploads. On the phone the composer also owns its edges: 10 over its first part, and under the box 8 above the keyboard while it is up, or the home bar's inset (at least 8) while it is down. Web's stylesheet gets `--spacing-composer-*` from it; the phone's `theme.ts` re-exports it. What shows when is the composer model (`@repo/chat-core/composer-model`).
- **Density is a member's own setting** (#7947; Paul, 2026-12-14: "what I wanted out of that was people to be able to customize the density, not the shape of things"). It began on 2026-12-04 as corners and spacing (#6720: no app-wide set, "let users just change their own settings as they choose"); since #7947 a set changes spacing only, and corners are everyone's (above). There are three sets, each a step tighter than the last, in `shapeSets` (`packages/theme/src/tokens.ts`), stored under their old names so a member's pick carried over by position:

  | Shown as | Stored as | Web: window inset and pane gap, pane padding | Phone: screen inset |
  | --- | --- | --- | --- |
  | Comfortable (the default) | `soft` | 12, 28 | 14 |
  | Standard | `balanced` | 8, 24 | 12 |
  | Compact | `crisp` | 6, 20 | 10 |

  The pick is kept on the member's account (`user_settings.shape`, `GET` and `PATCH /v1/settings`), so it follows them to every device. Web and the desktop app write the set over the stylesheet's spacing variables and redraw at once; the phone builds its styles when it starts, so a pick made there restarts Frapp, and one made on another device is drawn the next time Frapp opens. No component reads a set: build to the tokens, and check a screen in Compact as well as Comfortable. A member picks on the **Appearance** page (2026-12-06, #6720): one group, Density, where each set is a row with a small drawing of a pane holding a button and a field with that set's room around and between them, its name, a plain line, and a check on the member's pick (the account's set: on the phone that can be a set picked elsewhere and not drawn until Frapp next opens). On web the arrow keys, Home and End move between the sets and Space or Enter picks, so stepping past a set never saves it. The drawing reads the set's numbers from `shapeSets`, so the three differ whichever set the page is drawn in. On web and the desktop app it is `/settings/appearance` (`apps/web/frapp/settings/appearance.tsx`), opened by the Appearance row of your menu at the foot of the sidebar; on the phone it is a pushed screen (`apps/mobile/frapp/settings/appearance-screen.tsx`), opened from Profile → the gear (its "..." until 2026-12-14) and, in the preview, the gallery's "...". Since 2026-12-10 (3F10, [#7452](https://github.com/frapplive/Frapp/issues/7452)) it is a page of Settings under User (Your settings since #7573) on both, after Chat: `/settings/appearance` in the window on web, `/x/settings-page?page=appearance` on the phone.
- **Type** is twelve roles in Figtree (the twelfth, `timer`, is a recording's running clock, #7282). A role sets size, line height, tracking and a default weight; a component changes only the weight, and only where one line has two states (an unread row is bold). Display titles are light (300).
- **Shadows**: a pane casts none. It floats by the gap around it, its line and its luminance. Only a layer above the page casts one (`bar`, `float`, `dialog`), as the boards draw it. The one exception is light, not shadow: the house of rooms' `roomGlow` and `doorGlow`, the glow a lit room and its door throw (#6559).
- **Motion** is four classes and nothing outside them: `micro` (120ms), `standard` (220ms), `context` (360ms), `signature` (900ms, once per flow). A bare `fr:transition-*` is the micro class. The house of rooms' own timings (`house.stagger`, `flicker`, `ring`, `wave`, `breathe`) are its signature moment and its ambient breath, each listed in [`README.md` § 7](README.md#7-motion-and-feedback); nothing else reads them.
- **The house of rooms** (#6559): its colours are the `house…` entries of `color` (a lit room's core, glass, edge and glow; a dark room; the body, roof and door; grey for an expired invite; the blueprint's line), and its geometry and timings are the `house` group: a room is 32 with a 5 gap and a 9 corner, the body's inset is 12, and the stagger, flicker, ring, wave and breath are its motion. The house is drawn at the boards' size and scaled as one piece, so no screen reads these but the house itself. `roomGlow` and `doorGlow` in `shadow` are its light, the only two that sit on the page.
- **What the browser or the system draws** (`scrollbar`, #6721): the scroll bar's width, inset and two thumb colours on web, and the iPhone's scroll indicator. They are not theme variables, so no class can name them: `frapp-css.ts` writes them into the base layer of `frapp.css`, and the phone's `Screen`, `Menu` and `Picker` set the indicator ([`frapp-ui.md` § What the browser draws](frapp-ui.md#what-the-browser-draws)).

## Where the boards were rounded

The boards' stylesheets (`spec/ui/reference/app/app.css`, `onboarding/onb.css`) are a drawing, not a system: they use 36 font sizes and 29 radii.
Each was lifted onto a scale; anything within a pixel or two of a step took the step.

| The boards draw | The token | Why |
| --- | --- | --- |
| Type 15.5 (sidebar and channel rows, messages) | `body` 15 | One reading size. The half pixel does not survive a non-retina screen. |
| Type 14.5 (menu rows, settings rows) | `label` 14 | Pairs with the 14 section titles and buttons beside them. |
| Type 13.5 (links, segment labels, small buttons) | `label` 14 | These are pressed, so they take the larger neighbour. |
| Type 12.5 (counts, timestamps, group labels) | `small` 12 | Keeps a visible step below the 13 meta line. |
| Type 10.5 (tab labels) | `caption` 11 | |
| Titles 27 (a pane), 30 (an event's page), 33 (a phone screen), 23 (a panel dialog: R4's access and link dialogs; R15's first-time intro draws 24) | `display` 28, `display-large` 32, `display-large` 32, `display-small` 24 | Three display sizes on a 4px rhythm, all light. `display-small` is also the title of a phone form opened with a close button. |
| Lead rows 21 and 22 | `heading` 22 | |
| Dialog titles 20 semibold (the confirm and short-question dialogs on R9b and R15, web and phone) | `heading` 22 | The `Dialog` component in both apps sets its title in `heading` (#6677). These dialogs override the base `.dlg h2` rule in `app.css` (23 light). The panel dialogs above keep it, and are not built yet. |
| Line heights 21 and 23 on 15px text | 22 | One line height per size. |
| Weight 800 (the chapter's mark) | `bold` 700 | One heavy weight; the phone registers one face per weight. |
| Radius 22 and 24 (a dialog, a large window) | `pane` 20 | A dialog is a pane that floats. |
| Radius 16 and 18 (a popover, cards) | `group` 14 | |
| Radius 11 and 13 | `control` 12 | |
| Radius 9 (menu rows, small tiles) | `tile` 10 | |
| Radius 7 and 6 (a swatch, an event in a month) | `chip` 8 or `mark` 6, whichever is nearer | |
| Radius 2, 3 and 4 (meters, stripes, scroll thumbs) | `bar` 3 | |
| Radius 28 and 30 (the top of a phone sheet) | `sheet` 30 | |
| Spacing 5, 7, 9, 11, 13 | The even step either side | The drawing is on a 2px grid everywhere else. |
| Spacing 22 and 26 | 20, 24 or 28 | The scale goes in fours above 20. |
| Control heights 30 and 34 | `control-small` 32 | |
| Control height 38 (a field in a dialog) | `control` 36 | |
| Control heights 42 and 46 | `control-large` 44 | Also the smallest touch target. |
| Composer 50 | `composer` 48 | |
| Menu row 34 | `menu-row` 36 | |
| Channel row 31 (a long list) | `nav-row-dense` 32 | |
| White lines at 8%, 9% and 10% | `line` 9% | |
| White edges at 12% to 20% | `line-strong` 16% | |
| A field's edge, `.fld` at white 18% (about 1.75:1) | `field-edge` 36% | A step away from the boards, not a rounding: a field's edge clears 3:1 on every surface, as [foundations.md § A control's edge clears 3:1](foundations.md#3-borders--hairlines) asks. The boards' value fell short (#6684, 2026-12-05). |
| A quiet button's outline, `.btn.gh` at white 26% (about 2.3:1) | `control-edge` 36% | The same step for a quiet button: its outline clears 3:1 on every surface (#6912, 2026-12-16). The phone sheet's grabber keeps 26% as `sheet-grabber`, because it is a fill, not an edge. Since #8315 (2026-12-19) a quiet button has no outline, and the value is kept for an empty picker's dashed edge. |
| White fills at 4.5% to 6% | `fill-hover` 5% | |
| White fills at 7% to 14% | `fill-active` 10% | |
| Text at 60% to 82% white (sidebar rows, icon buttons, tab labels) | `text-muted` 66%, or `text` when it is the thing being read | Four text levels, not nine. |
| Dialog `#19181d`, sheet `#1a191f` | `raised` `#1c1b21` | Two channels of difference. |
| Viewer wells `#0e0d11`, `#0a090c` | `ground` | |
| Gold `#e8be62` (app boards), `#e7c27a` (onboarding boards) | `house-gold` `#e7c86b` | The accent engine's own house gold, so there is one gold. |
| Glass fill at 62% on some boards | `chrome-glass` 56% | The measured recipe the phone has shipped since 2026-11-05. |
| Motion 140ms, 300ms, 520ms (the legacy scale) | 120, 360, 900 | The onboarding boards state the four classes. |

## What has no token, and why

- **The onboarding house's art** (the rooms, windows, lamplight, the warm glows): about 200 one-off colours and gradients that belong to one illustration. Stage 4 builds it as art, with its own palette beside it.
- **Pictures standing in for content** on the boards (photo and document placeholders, the page inside the file viewer): they are content, not chrome.
- **The phone's bezel and the board frames** (`.fone`, `.bo`, `.bf`): the drawing's own furniture.
- **Border widths** stay Tailwind's and React Native's own (1, 2, 3): they have never been how a look drifts.
