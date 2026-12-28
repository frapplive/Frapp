# `@repo/ui`

The components both apps draw. Each is one folder, so what it looks like, what it decides and both drawings of it are changed in one place.

This is where a shared component goes from now on. Most still have a file in each app's `frapp/ui/`; each moves here in its own change, and its two old files go in the same one.

## A component's folder

| File                  | Holds                                                                                 |
| --------------------- | ------------------------------------------------------------------------------------- |
| `chat-card.model.ts`  | What it is given, and what that decides (which words, which state). Plain TypeScript. |
| `chat-card.look.ts`   | How it is drawn: its parts, and the styles of each, by token name.                    |
| `chat-card.states.ts` | Every state it can be in, and the parts both drawings must show in it.                |
| `chat-card.web.tsx`   | The web drawing. `import { ChatCard } from "@repo/ui/web/chat-card"`                  |
| `chat-card.phone.tsx` | The phone drawing. `import { ChatCard } from "@repo/ui/phone/chat-card"`              |
| `chat-card.css`       | The look as CSS. Generated: `npm run looks:write -w packages/ui`.                     |
| `chat-card.spec.tsx`  | Draws every state on both sides.                                                      |

- A folder is named for the thing, in one or two plain words, and every file starts with that name. Parts are named for what they hold (`stripe`, `facts`), never how they look.
- Both drawings export the same name and take the same props, except what a press does (`href` on web, `onPress` on the phone).
- A drawing holds no `if` about the data that the other would have to repeat. That goes in the model.
- The phone's file is `.phone.tsx`, never `.native.tsx`. Metro picks `.web` and `.native` files by itself, and for `expo export --platform web` it would pick web's drawing for the phone app.
- What every control shares and nothing draws is a folder too, with only the files it needs: a press's recorded name (`press-name`), the keyboard's ring (`focus`), a finger's reach (`touch`), what a control stands on (`stands-on`), whether a box has already given its screen's inset (`edge`), the words for a control's height (`control-size`), what every field is filled and edged with (`field-control`), what floats over a page (`layer`), what a floating panel is made of (`float`), the dark round a thing held down (`held`), how much room the window has (`window-form`), how something moves (`motion`), where the phone's keyboard is (`keyboard`), whether a key press is typing (`text-entry`).
- Nothing here reads data. A screen passes it in; hooks stay in `@repo/hooks`. A part calls only the ones about the page itself: what it records, and the one main button it takes.

## A drawing

Pictures are data, in `packages/theme/src/art/`: whole scenes for empty places in `empty/`, single things in `pictures/`. `src/drawing/` turns either into SVG on both sides, so a picture is drawn once and never exported per app.

A symbol is `Symbol`, named for what it means: `<Symbol name="edit" />`. The names are in `packages/theme/src/symbols.ts`. To add one, name its Lucide icon there and run `npm run symbols:write -w packages/theme`, which copies the icon's line.

## A look

- The keys are React Native's style names, and `text` and `textWeight` for a type role and its weight, from the closed list in [`src/look/look.ts`](src/look/look.ts). The values are names of tokens in `packages/theme/src/tokens.ts`. Anything else is a type error.
- A key the list doesn't have is added there, in `web-css.ts`, in `phone.ts` and in `look.spec.ts`, in the change whose component needs it.
- Later wins: a part's own style, then each option in the order `variants` lists the variants.
- `hover`, `press`, `focus` and `open` are the variants of a control that is being used (`LIVE` in `look.ts`). Web passes the pick all along and its rule waits for the browser: the pointer over it, the press, it or the field inside it being typed in, or what it opens being open or it being on. The phone passes the pick while it is so. List them last, so they win.
- A part is a box, words, or a shape inside a drawing. One that names a `text` role, in its own style or an option's, holds words: a `Text` on the phone and a plain block on web. One line that is typed in names its role with `typed` instead, which leaves an iPhone to centre it. One that names a `fill` or a `stroke` is a shape. `look.ts` says which keys each takes.
- On web a box lays out as a React Native view does, a column whose children stretch. A child that should keep its own width asks for it (`fr:self-start`).
- The chapter's own color is `accent.primary` and its other roles. Web reads it as a variable. The phone's drawing reads the look with `chapterLook`, a hook, in place of `phoneLook`; [`src/around/`](src/around/around.phone.tsx) is what it reads it from, with what someone asked their phone for.
- `paper` cuts a box from paper: a flat color with light falling across it. Its colors are in `packages/theme/src/paper.ts`.
- How a screen arranges its parts is not a look. It stays in the screen, as `fr:` classes on web and a `StyleSheet` on the phone. On web a caller's class wins over the look.

`npm run check:dep-cruiser` holds the edges: a look or a model runs on neither platform, the two drawings never import each other's side, and each app imports only its own.
