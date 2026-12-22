# The new Frapp's tokens

How to use the colours, sizes, radii, type roles, shadows and motion the live screens draw with, on web, the phone and the desktop app.
`packages/theme/src/tokens.ts` holds every value, with a comment on what each is for. This page holds what that file can't show.
The old text is in Git history at `89bcc2a`.
The components drawn from these tokens are in [`frapp-ui.md`](frapp-ui.md). [`foundations.md`](foundations.md) holds the old theme's values, and never applies to a new screen.

## Where they live

- A value is written once, in `tokens.ts`. The phone reads it through `apps/mobile/frapp/theme.ts`.
- Web reads `packages/theme/src/frapp.css`, which is generated. Never edit it. After changing a token, run `npm run tokens:write -w packages/theme`.
- Neither app gets a token file of its own. When each had one, they disagreed on five values within a day.

## Rules

1. **Named for the job, never the look.** `raised` is a group on a pane, not "grey 2". No token says "Signet".
2. **A closed set.** Tailwind's own palette, sizes and spacing are switched off, so a class that names no token draws nothing: `fr:p-9` is not a class.
3. **A board needs a value no token names: add the token.** Name it for its job, add it to `tokens.ts`, and say so in the PR. Never write the value in a component.
4. **The same name on both apps.** `fr:bg-raised` on web is `color.raised` on the phone, and `fr:text-meta` is `text("meta")`.
5. **Dark only** until after the beta (Paul, 2026-11-30).

## What each group is for

- **Text.** `text-faint` clears 4.5:1 only on a solid surface. Text over glass or straight on the wash takes `text-muted` or stronger. When you put text on a surface it wasn't on before, add the pair to `contrast-pairs.ts` (`apps/web/frapp/gallery/`, `apps/mobile/frapp/ui/`), because the test measures only the pairs listed there.
- **The chapter's colour.** On the phone, read it from `useAccent()`. Never import `accent` from the theme, because that is Frapp's house gold and stays gold in every chapter. On web the `accent-*` classes follow the chapter on their own.
- **House gold** is only for where Frapp speaks as itself. It is not the mark's gold ([`../brand-identity.md` § 2](../brand-identity.md#2-the-mark)).
- **Radius.** A button, a picker and a one-line field are fully round (Paul, 2026-12-14, [#7947](https://github.com/frapplive/Frapp/issues/7947)). A field of several lines takes `control`, and the composer takes `composer`, because a fully round box stretches into a capsule as its text grows.
- **Control fills** (Paul, 2026-12-19, #8315). `fill-control` is the one fill of every control that isn't the main action, with no outline at rest: a quiet button, a dropdown, search, the phone's fields, a switch's track, a toggle chip. `fill-control-pressed` is it pressed or open, `fill-control-hover` under the pointer on web, and `fill-thumb` a switch's held segment over its track. `clear` is the edge a phone control keeps so focus or an error can draw one without moving its words. `field-edge` stays only as web's field underline and the composer's edge; `control-edge` only dashes an empty dropdown ([`frapp-ui.md` § Three looks](frapp-ui.md#three-looks)).
- **Density** is each member's own setting, kept on their account, and it changes spacing only, never corners (Paul, 2026-12-14, #7947).
  - The sets are stored as `soft`, `balanced` and `crisp` and shown as Comfortable, Standard and Compact. Never rename the stored ones, because members' picks are saved under them.
  - No component reads a set. Build to the tokens, and look at a screen in Compact as well as Comfortable.
  - The phone builds its styles once, as it starts, so a pick made there restarts the app.
  - Chat has a density of its own, kept on the device ([`chat/README.md` § Chat density](../../behavior/chat/README.md#chat-density)).
- **Motion** is four classes and nothing outside them. A signature moment marks something the person or their chapter accomplished. It plays once, holds nothing up, and is never for an error, a load or moving between pages. A new one needs Paul's yes before it ships ([#3493](https://github.com/frapplive/Frapp/issues/3493)).

## Where the boards were rounded

The boards are a drawing, not a system: they use 36 font sizes and 29 radii.
Take the token nearest to what a board draws. These are the ones where the nearest isn't obvious, or isn't the answer:

| The boards draw | Take |
| --- | --- |
| Type 15.5 | `body` 15 |
| Type 14.5 and 13.5 | `label` 14 |
| Type 12.5 | `small` 12 |
| A page's or a dialog's title, 20 to 33 | Whatever `PaneHeader`, `Header` or `Dialog` sets it in. A screen never sets its own |
| Weight 800 | `bold` 700 |
| Radius 22 and 24 | `pane` 20 |
| Radius 16 and 18 | `group` 14 |
| An odd spacing (5, 7, 9, 11, 13) | The even step on either side |
| Text at 60% to 82% white | `text-muted`, or `text` when it is the thing being read |
| A field's edge at 18% white, a quiet button's at 26% | No edge since #8315: the control's grey fill (`fill-control`). Web's field underline and an empty dropdown's dashes take `field-edge` and `control-edge`, both 36%, because the boards' own fall short of 3:1 |
| Dialog `#19181d`, sheet `#1a191f` | `raised` |
| Gold `#e8be62` and `#e7c27a` | `house-gold` |
| Glass at 62% | `chrome-glass` 56% |

## What has no token, and why

- Pictures standing in for content on the boards, such as a photo or a document. They are content.
- The phone's bezel and the frames round a board. They are the drawing's own.
- Border widths. They stay Tailwind's and React Native's own (1, 2, 3).
