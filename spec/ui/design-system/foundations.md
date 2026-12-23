# Design Foundations

The values of the old theme (named Signet inside the code), which only [a few pieces at the root of each app](../cutover.md#the-new-trees-own-root) still draw with. Never design from this page: the live screens' values are in [`tokens.md`](tokens.md).
The old text is in Git history at `89bcc2a`.

`packages/theme/src/signet.spec.ts` reads the tables here and some of the sentences, so a value changes in three places at once: here, `packages/theme/src/signet.ts` and `packages/theme/src/signet.css`. A surface also changes in `packages/chapter-theme/src/engine.ts`. The reasons behind a value are in the comments of the two theme files. This page is deleted with the theme, in [the sweep](../cutover.md#the-sweep-pr). The section numbers are cited from code.

---

## 1. Sources & Scope

- A page loads one theme's stylesheet, `signet.css` or `frapp.css`. The two never mix on one page.
- The theme is dark only, on purpose.

---

## 2. Surface Ladder (Neutrals)

| Token          | Value     | Role                                                             |
| -------------- | --------- | ---------------------------------------------------------------- |
| `--background` | `#0B0A0D` | App background, base of the ladder                               |
| `--surface-1`  | `#151419` | Raised surface — nav bars, input fills, other-party chat context |
| `--card`       | `#1F1D25` | Cards and list rows                                              |
| `--popover`    | `#2A2830` | Elevated surface — sheets, popovers, menus (the "elevated" step) |

- The chapter accent engine measures against these surfaces. Changing one changes the palette of every chapter in the live app, so it needs a new engine version ([accent engine § 4](accent-engine.md#4-caching-and-persistence)) and Paul's yes.
- The steps are soft on purpose, and the hairline does the separating (Paul, 2026-11-19 and 2026-11-20). Don't widen them to make surfaces stand apart.
- On the phone a card on the page takes `--surface-1`, not `--card`, because two steps up was "almost too much contrast" (Paul, 2026-11-12). `apps/mobile/lib/surfaces.ts` decides it.

---

## 3. Borders & Hairlines

| Token            | Value                   | Role                                                                                              |
| ---------------- | ----------------------- | ------------------------------------------------------------------------------------------------- |
| `--border`       | `rgba(255,255,255,.18)` | Default hairline — pane edges, card edges, section and row dividers, tab rules                    |
| `--input`        | `rgba(255,255,255,.20)` | The quiet edge: frames, wells, drop slots, anything meant to recede. Also a neutral fill          |
| `--control-edge` | `rgba(255,255,255,.40)` | The edge that identifies a control: a field, a select, the Secondary button, a switch's off track |

- A border is white at a low alpha, never a fixed hex, because an opaque border tuned for one surface breaks on the others.
- A control's edge clears 3:1 on its own fill and on every surface it sits on (WCAG 1.4.11), because a field's fill alone is too close to the page to show where to press. The live screens hold the same floor where they draw an edge: a composer's (`field-edge`) and an empty dropdown's (`control-edge`). Their grey controls draw none at rest (Paul, #8315, and 2026-12-22 for web's text fields), so there the label and the words, at 4.5:1, say where to press ([`frapp-ui.md` § Three looks](frapp-ui.md#three-looks)).

---

## 4. Text Ladder

| Token                | Value     | Role                                            |
| -------------------- | --------- | ----------------------------------------------- |
| `--foreground`       | `#F5F5F5` | Primary text                                    |
| `--muted-foreground` | `#C4C4C4` | Secondary text                                  |
| `--muted`            | `#A8A8A8` | Muted text — placeholders, timestamps, metadata |
| `--disabled`         | `#6B6B6B` | Disabled text                                   |

- `--muted` is muted text, not a fill, whatever its name suggests to someone who knows ShadCN.
- `--disabled` is under 4.5:1 on purpose. WCAG exempts disabled controls.

---

## 5. Semantic Colors

| Token                      | Value                      | Use                                                            |
| -------------------------- | -------------------------- | -------------------------------------------------------------- |
| `--success`                | `#4BC262`                  | Paid, confirmed, checked-in, inside-zone                       |
| `--warning`                | `#e5a000`                  | Pending, at-risk, degraded                                     |
| `--destructive`            | `#FF665C`                  | Errors, overdue, destructive actions                           |
| `--success-foreground`     | `#0A0A0A`                  | Ink on a solid `--success` fill. White there is 2.28:1         |
| `--warning-foreground`     | `#0A0A0A`                  | Ink on a solid `--warning` fill                                |
| `--destructive-foreground` | `#0A0A0A`                  | Ink on a solid `--destructive` fill                            |
| `--info`                   | `#2f81f7`                  | Informational status only, never a brand or accent color       |
| Mention/DM red             | `#E5484D`                  | "You were addressed": mention badges and DM indicators         |
| `--mention-chip`           | `#2D2617`                  | Fill of the `@Name` chip inside a message body                 |
| `--mention-chip-text`      | `#EED7A8`                  | The handle drawn on that fill                                  |
| `--success-tint`           | `rgba(75, 194, 98, 0.13)`  | `--success` at 13% alpha                                       |
| `--warning-tint`           | `rgba(229, 160, 0, 0.13)`  | `--warning` at 13% alpha                                       |
| `--destructive-tint`       | `rgba(255, 102, 92, 0.13)` | `--destructive` at 13% alpha. Its text is `--destructive-text` |
| `--destructive-tint-hover` | `rgba(255, 102, 92, 0.2)`  | A danger tint's hover: `--destructive` at 20% alpha            |
| `--info-tint`              | `rgba(47, 129, 247, 0.13)` | `--info` at 13% alpha. Its text is `--info-text`               |

- A tint is a token, never an alpha utility such as `bg-success/[.13]`, because Tailwind's fallback in an older browser is the solid hue, and the label on it disappears.
- A tint over anything but a surface above, such as a toast over the page, takes an opaque base under it, because the tint is 87% see-through.
- Text in a semantic hue takes its lifted tone where there is one. The solid stays the fill and the border:

| Text token           | Value     | Lifts                               | Measured on `--card` / `--popover` |
| -------------------- | --------- | ----------------------------------- | ---------------------------------- |
| `--destructive-text` | `#FF958A` | `--destructive` (5.27 / 4.53 solid) | 7.15 / 6.14                        |
| `--info-text`        | `#61A7FF` | `--info` (4.04 / 3.47 solid)        | 6.11 / 5.25                        |

- An unread channel carries no number. Only what addresses the member does, a mention or a direct message (Paul, 2026-11-07). This holds on the live screens too.

---

## 6. Accent Slot (Per Tenant)

The tokens above are fixed; the accent family — `--primary`, `--primary-hover`, `--primary-foreground`, `--ring`, `--accent-subtle`, `--accent-border`, `--accent-text` — is resolved per chapter from a single seed hex by the accent engine. Components read these roles, never the seed hex. Pipeline, scale-step mapping, caching, and the default house-gold seed are owned by [`accent-engine.md`](accent-engine.md).

### A place's hue (2026-11-12)

No live screen draws these hues, but the shared packages still give event types and folders one by this rule.

- A hue from the role palette (`ROLE_COLOR_PALETTE` in `@repo/validation`) names a kind of thing, never a state.
- One hue never stands for two kinds on one screen.
- The palette leaves out gold and red on purpose, so a tile is never taken for the accent, a mention or an error.

---

## 7. Typography

Figtree, at the weights in this table only:

| Style    | Size / line | Weight |
| -------- | ----------- | ------ |
| display  | 32          | 700    |
| headline | 24          | 700    |
| title    | 18          | 600    |
| body     | 16 / 25     | 400    |
| label    | 14          | 600    |
| caption  | 12.5        | 400    |

A size comes from this table. Arithmetic on a role (`tokens.type.section - 2`) is as wrong as a raw number.

### Aligning a row (2026-11-06)

Paul's bar is that nothing in a row sits higher or lower than its neighbours.

- A row with an icon in it centers every item. An icon has no baseline, so a baseline row lines up on its bottom edge and drops the text beside it.
- A row of text only aligns baselines, which is what makes two sizes read as one line.
- Two sizes that are far apart, beside an icon, go in a baseline row of their own, and that row is centered with the icon.
- A control's glyph is drawn, never typed. A character such as `‹` sits low in the line and changes size with the type.

### Amendment: the three marketing type roles (landing only)

Nothing draws these now. The test reads this table to keep the three out of the theme.

| Role                | Desktop                            | Phone                               | Used by                     |
| ------------------- | ---------------------------------- | ----------------------------------- | --------------------------- |
| `--text-hero`       | 72 / 74 · 700 · tracking `-0.02em` | 40 / 44                             | The hero H1                 |
| `--text-display-lg` | 48 / 52 · 700 · tracking `-0.02em` | 32 / 37 (the locked `display` role) | Section H2s                 |
| `--text-lead`       | 20 / 30 · 400                      | 18 / 27                             | Hero and closing paragraphs |

### Type tokens

| Token                    | Value    | Role                                            |
| ------------------------ | -------- | ----------------------------------------------- |
| `--text-display`         | `32px`   | display size                                    |
| `--text-display-weight`  | `700`    | display weight                                  |
| `--text-headline`        | `24px`   | headline size                                   |
| `--text-headline-weight` | `700`    | headline weight                                 |
| `--text-title`           | `18px`   | title size                                      |
| `--text-title-weight`    | `600`    | title weight                                    |
| `--text-body`            | `16px`   | body size, the floor for paragraph text         |
| `--text-body-weight`     | `400`    | body weight                                     |
| `--text-body-line`       | `25px`   | body line height, the only one the scale states |
| `--text-label`           | `14px`   | label size                                      |
| `--text-label-weight`    | `600`    | label weight                                    |
| `--text-caption`         | `12.5px` | caption size                                    |
| `--text-caption-weight`  | `400`    | caption weight                                  |

---

## 8. Radius

| Surface                   | Radius                 |
| ------------------------- | ---------------------- |
| Controls, inputs, buttons | 12                     |
| Cards                     | 14 standard · 16 large |
| Sheets + AI answer card   | 20                     |
| Badges / chips            | 8–10                   |
| Sidebar / nav item        | 10                     |
| Avatars                   | 50% (circle)           |

---

## 9. Spacing & Touch Targets

- **4px grid.** Steps: 4 / 8 / 12 / 16 / 24 / 32 / 48.
- Touch targets MUST be ≥ 44px. Buttons run 44–48px tall. Tab bar items are 50px tall, inside the 62px floating bar (§15).
- On web a mouse gets the `--control-*` heights and a finger gets 44. Only the height changes with the pointer, never the padding, because a `pointer-coarse:` padding class survives a caller's own `px-0` or `pl-9`.

| Token                    | Value  | Role                                              |
| ------------------------ | ------ | ------------------------------------------------- |
| `--space-xs`             | `4px`  | the grid unit                                     |
| `--space-sm`             | `8px`  | inside a component                                |
| `--space-md`             | `12px` | control padding                                   |
| `--space-lg`             | `16px` | between components                                |
| `--space-xl`             | `24px` | between sections                                  |
| `--space-2xl`            | `32px` | major section breaks                              |
| `--space-3xl`            | `48px` | page-level separation                             |
| `--touch-min`            | `44px` | the touch floor, honored on web as well as mobile |
| `--touch-button`         | `44px` | standard button height on touch                   |
| `--control-chip`         | `20px` | the Chip step on a mouse                          |
| `--control-row`          | `28px` | the Row step on a mouse                           |
| `--control-small`        | `28px` | the Small step on a mouse                         |
| `--control-field`        | `32px` | the Field step on a mouse                         |
| `--control-list-row`     | `32px` | the List row step on a mouse                      |
| `--control-settings-row` | `36px` | the Settings row step on a mouse                  |

---

## 10. Elevation & Focus

- A higher surface is a lighter one. This theme has no shadows.
- **Focus ring:** a 3px spread of the accent ring color (`--ring`, accent step 8) at ~25% opacity, with the control border switching to the accent text step (`--accent-text`, accent step 11). One recipe everywhere — inputs, buttons, and focus-visible keyboard navigation.

---

## 11. Motion

The durations and curves in `packages/theme/src/motion.ts` were carried over from an older theme and never chosen for this one. The live screens' motion is in [`tokens.md`](tokens.md).

---

## 12. Scrollbars

| Token                     | Value                    | Role                                          |
| ------------------------- | ------------------------ | --------------------------------------------- |
| `--scrollbar-width`       | `6px`                    | gutter width, and height for a horizontal bar |
| `--scrollbar-thumb`       | `rgba(255,255,255,0.12)` | the thumb at rest                             |
| `--scrollbar-thumb-hover` | `rgba(255,255,255,0.22)` | the thumb under the pointer                   |
| `--scrollbar-track`       | `rgba(0,0,0,0)`          | the track, which paints nothing               |

The bar is neutral and never takes the chapter's colour (Paul, 2026-11-05).

---

## 14. Native controls

The theme declares `color-scheme: dark`, and never `light dark`, because someone whose device is in light mode would get light controls on a dark page.

---

## 15. Glass

Glass is for what floats over content, never a sheet, a card or an input, which stay solid so their text keeps its measured contrast (Paul, 2026-11-05).
