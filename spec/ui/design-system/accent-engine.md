# Chapter accent engine rules

What someone changing `packages/chapter-theme`, or what the API stores and serves from it, could break without a test failing.
The code and its specs are the record of the pipeline, the steps and the measured contrast.
The old text is in Git history at `d12b766`.

## 1. Pipeline

- A chapter has one accent input, a single hex seed. There is no second brand colour and no per-chapter palette by hand.
- The seed itself never paints UI. Only the generated roles paint, because only they are held to a contrast floor. The seed may be shown as data, such as a swatch in the colour picker.
- Only the API runs the generator. Clients read the stored palette, because a client that generated its own would paint an engine version nobody recorded.

## 2. Role map

- Components name roles, never steps of the scale, because a role has moved to another step before.
- `accent-primary` is a fill, held to 3:1 only. Accent-coloured text and icons use `accent-text`, the role held to 4.5:1.

## 3. Default seed

- A chapter with no accent runs the house seed through the same pipeline, and its palette is stored like any other. It is not a missing palette and not a hand-written one.
- The seed and the mark's gold hold the same value but are separate roles. The engine may recolour the seed. The mark never changes with it.

## 4. Caching and persistence

- Bump `CHAPTER_PALETTE_ENGINE_VERSION` in the same change as anything that alters the output for any seed, because the hourly sweep recomputes only rows behind the running version.
- The spec that catches a forgotten bump covers a fixed list of seeds, so a change that moves only a seed outside it passes unbumped. Widen the list when you touch code for one hue or one input form.
- A stored row's keys do not say whether it is current. Only its version stamp does, and an empty stamp means stale.
- Every writer replaces the whole map and stamps it in the same write. A palette edited by hand is overwritten by the next recompute.
- Any config PATCH that writes `branding` clears the stamp and recomputes, colours or not, because that write can put an older seed back under a palette that was stamped current.
- **Engine rollback:** the sweep only moves a row forward, so that two API versions running during a deploy don't rewrite each other's rows. Rolling the API back therefore leaves rows on the newer engine's palette. Either revert the engine change and bump the version again, or, with the older code live, run `update public.chapters set theme_palette_engine_version = null where theme_palette_engine_version > <the live version>;`.
- Clearing a stamp is always safe, because it only puts the row back in the sweep's queue. Setting one by hand never is, because it marks a palette current without deriving it.

### Two key sets

- The API stores and serves every role twice with equal values, as `--accent-*` and as `--signet-accent-*`. Phone builds already in the stores read the old keys and can't be changed, and without them they paint every chapter house gold.
- `npm run check:api-breaking:shipped` can't see a dropped key, because the contract types `theme_palette` as a free-form object. Only `chapter-palette.spec.ts` holds the old set in place.
- The old keys go once every build in `apps/mobile/store/shipped-builds.json` reads `--accent-*` ([#6519](https://github.com/frapplive/Frapp/issues/6519)). Delete the bridge and bump the engine version in one change, so the sweep takes the old keys out of stored rows.
- Read a stored palette through `readChapterAccent`. It takes one complete set or returns nothing, because a mix of the two could pair a label from one engine with a fill from another.
- `failedContrastChecks` still names roles by their old keys, for the old Settings accent tab. That tab is deleted, so the renaming can go with the sweep ([#6461](https://github.com/frapplive/Frapp/issues/6461)).

## 5. Never derived from the accent

- The unread dot and count. They take the main button's colour, never the chapter's. An @mention and the row that mentions you do take the accent.
- Success, warning, danger and info.
- Backgrounds, borders and the neutral text colours. A chapter's colour reaches a surface only through an accent role.
- Frapp's mark. The one exception, Paul's, is the one-colour crest on Frapp Intelligence (#4702).
  Changed in #8548 by Paul, 2026-12-22: nothing uses that exception now ([`brand-identity.md`](../brand-identity.md)).

## 7. Open decision

- Settled: `branding.colors.accent` is the seed, and `chapters.accent_color` mirrors it on every write. Never add a third place to read the accent from.

## 8. Validation

- Contrast is guaranteed when the palette is made, so no client re-checks it or swaps in another colour.
- The fill and its hover shade are held to 3:1 on every surface, not only under a label, because a switch, a tab underline and a picked poll option have no other cue for their state.
- The pressed shade is not held to that floor, because it shows only while the pointer is down. Never use it as a lasting state.

## 9. On the new UI's surfaces

- The engine still derives against the old look's surfaces. On the new ones its contrast is measured by `engine.spec.ts`, not guaranteed, and the hover shade on `held` has almost no room (3.04:1).
- Deriving against the new surfaces changes what chapters paint, so it is Paul's decision and a new engine version.
