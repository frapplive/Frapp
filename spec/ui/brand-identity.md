# Frapp brand identity

The product's name, its mark and the brand decisions every other UI page inherits.
The old text is in Git history at `89bcc2a`.
Tokens are in [`design-system/tokens.md`](design-system/tokens.md), and a chapter's colour is in [`design-system/accent-engine.md`](design-system/accent-engine.md).

---

## 1. Identity

| Fact | Value |
| --- | --- |
| Name | **Frapp** (since 2026-09-23). "Signet" is retired as a product name. |
| Tagline | "Ask your chapter anything." |
| Positioning | The AI-first operating system for Greek life: [`../product/positioning.md`](../product/positioning.md) |
| Lane | Dark-first, warm, **consumer** (Notion / Cash App), with de-Google guardrails. Not Linear/Vercel technical. |

**Naming rule (binding).** This is the one canonical statement. Other docs link here.

- **Everything a user can see says Frapp:** UI copy, email, notifications, OS permission prompts, store listings, the landing and legal pages, and marketing. The store listing is `Frapp: Chapter Hub`, because plain "Frapp" is taken.
- **"Signet" is the old design system's internal name.** It never appears in user-visible text, and the new tree never uses it. [The sweep](cutover.md#the-sweep-pr) removes it from the code and renames the mark's files. The mark itself does not change.
- **"Legacy Frapp" means the retired pre-Signet visuals and code** (bone, bronze, Geist, `#2563EB`), not the product name.
- **Code identifiers are frapp permanently:** the repo and package names (`@repo/*`); `frapp.live` and its subdomains, including `app.frapp.live` and `api.frapp.live`, the API origin every mobile binary bakes in; the `frapp://` scheme; the Expo slug `frapp`; the Sentry org `frapp-live`; and `live.frapp.mobile` as both the iOS bundle id and the Android package, which the stores fix on the first upload.
- **The staging variant has its own three names** (Paul, 2026-11-13, [#2511](https://github.com/frapplive/Frapp/issues/2511)): the home-screen name `Frapp Staging`, the scheme `frapp-staging://`, and `live.frapp.mobile.staging` as its iOS bundle id and Android package. They are as permanent as the production ones. Everything else is shared: the Expo slug, the EAS project and the Sentry org. No new build of it goes out: staging is gone (Paul, 2026-12-21, [#7643](https://github.com/frapplive/Frapp/issues/7643)), and beta testing happens in Frapp itself ([release rings](../behavior/release-rings.md)). The names stay taken.

---

## 2. The mark

The shipping mark is **locked emblem B**: an abstract crest with a neck break, gold on charcoal. Treat it as a crest, never as a dog, seal, or mascot in marketing copy. Its files, and how to change them, are in [`assets.md`](assets.md).

Frapp has three golds, and they are not interchangeable:

| Colour | Value | Where |
| --- | --- | --- |
| Mark gold | `#DDB844` | The mark. The single-colour phone icons and the iPhone's light icon differ on purpose ([`assets.md` § 7](assets.md#7-mobile-expo-rasters)) |
| Mark field | `#1A1A1A` | The charcoal behind the mark |
| House gold | `#EFB63B` | The push notification icon and the billing provider's branding. Gold/amber, never brown-bronze |
| The live screens' `house-gold` token | `#e7c86b` | Where Frapp speaks as itself inside the app |

The default chapter seed has the same value as the mark's gold but is a separate role ([accent engine § 3](design-system/accent-engine.md#3-default-seed)).

The mark and logo **MUST NOT** take the chapter accent, ever. Chapter theming recolors product UI. The brand itself never retints.

> **One exception, Paul's, 2026-11-13 ([#4702](https://github.com/frapplive/Frapp/issues/4702)): the crest as the icon for Frapp Intelligence takes the chapter accent**, because there it is an icon and not the brand's signature. No live screen draws it today: Frapp Intelligence's symbol is a sparkle (`ask` in `packages/theme/src/symbols.ts`). The mark everywhere else stays the fixed gold on charcoal.
>
> Changed in #8548 by Paul, 2026-12-22: Frapp Intelligence is drawn as its name, a wordmark with no icon, so nothing uses this exception. "Frapp" is semibold in the text colour and "Intelligence" is light in `house-gold`, never the chapter's accent. A settings or menu row, which has to have a symbol, takes a plain one. The sparkle now means only something Frapp suggested (`suggested` in `symbols.ts`).

### Banned logo vocabulary

Binding for any future mark exploration:

- No blue.
- No serif.
- No checkmark.
- No literal signet ring or wax seal.
- No hexagon, swirl, or gradient, the generic-AI-startup look.

### The mascot

The mascot idea is a **seal (the animal)**, never a wax seal, a signet ring, or a stamp. It is **not commissioned**. The trademark searches it waited on are done, and whether a seal survives the rename to Frapp is a new decision for Paul. Until he makes it, commission nothing, and do not generate or restyle assets toward it. The shipping crest is not the mascot.

---

## 3. Decisions recorded as of this doc

- The UI typeface is **Figtree**, a humanist rounded sans that fits the warm consumer lane. **Geist was considered and rejected.** Don't swap the typeface as part of other work.

---

## 4. Direction map

Frapp is dark, warm and consumer-grade, and its look is drawn rather than described: a near-black ground with a wash of colour at the top, glass for chrome only, solid panes that float with space around them, a white main button, light display titles, and the chapter's colour only on what is selected, on or a link.
Each fact below has one home.
Link it, never restate it.

| Topic | Its one home |
| --- | --- |
| How every screen looks | The picked boards in [`reference/`](reference/MANIFEST.md), read with the rulings in the manifest |
| What good UI means for Frapp, and Paul's rulings | [`rulebook.md`](../../.claude/skills/ui-development/rulebook.md) |
| A colour, a size, a radius, a type role, a shadow, a duration | `packages/theme/src/tokens.ts`; what each is for and the rules for using it: [`design-system/tokens.md`](design-system/tokens.md) |
| A component: what it is for and its rules | The code in `packages/ui/`, or for one not moved there yet `apps/web/frapp/ui/` and `apps/mobile/frapp/ui/`; [`design-system/frapp-ui.md`](design-system/frapp-ui.md) |
| A chapter's colour | [`design-system/accent-engine.md`](design-system/accent-engine.md) |
| Icons | [`design-system/iconography.md`](design-system/iconography.md) |
| Voice | [`design-system/writing.md`](design-system/writing.md) |
| The mark's files and how they reach each app | [`assets.md`](assets.md) |
| Where the new UI lives, the fence, the sweep | [`cutover.md`](cutover.md) |
| The marketing site | [`landing/README.md`](landing/README.md) |
