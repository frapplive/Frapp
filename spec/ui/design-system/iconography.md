# Iconography

The rules for icons that the code can't show. `packages/theme/src/symbols.ts`, the one component that draws it on both apps (`packages/ui/src/symbol/`) and their tests are the record of the rest. The old text, which mapped the old look's icons screen by screen, is in Git history at `d12b766`.

---

## 3. Color Usage

- Never tell a status by an icon's colour alone, because with red-green colour blindness the green, the yellow and the red can look alike. Change the shape too, and give it a word. `StatusSymbol` does both ([`frapp-ui.md` § StatusSymbol](frapp-ui.md#statussymbol)).
- A star that is on is filled in (`starred`), not only recoloured. Tried as a change of colour alone, it read as the empty star in another colour (2026-11-11).
- Another company's logo (Google, Apple, Discord) is a trademark. Draw its owner's artwork with `BrandMark` ([`packages/ui/src/brand-mark`](../../../packages/ui/src/brand-mark)), in its owner's colours, never in a token or the chapter's colour. Apple's has no colour of its own, so it takes the text's, or the button's it sits in.

---

## 4. Accessibility

- A control that is only an icon takes its label on the control, not on the icon. `Symbol` is hidden from a screen reader, except web's when it is given a `label`.
- An icon beside its words is hidden from a screen reader, or the row is read twice.
- An icon that carries meaning has a contrast of at least 3:1 with what is behind it ([`README.md` § 6](README.md#6-accessibility-baseline-release-gate)).
- A control that is only an icon answers a touch across 44, however small it is drawn.

---

## 6. Semantic Intent Map

- `symbols.ts` is the map: one name for each meaning, and one icon for each name on both apps (Paul, 2026-12-14). Give a new meaning its own name there first, then run `npm run symbols:write -w packages/theme`, which copies the icon's line from Lucide. Never borrow a name because its picture is close.
- When both apps have the same action, use the same name on both. Nothing compares which name each app's screen picked.
- The picked boards draw the sidebar and tab icons in two tones. The live ones are plain lines, because the two-tone set (`packages/theme/src/nav-glyphs.ts`) is old theme code the new screens can't import (settled for web on 2026-12-02). Only the marketing site still draws it.
