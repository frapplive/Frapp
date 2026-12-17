# UI specs

Map of the canonical UI specification for Frapp's surfaces. This tree governs what the product looks like and how it is laid out; rules about what the product *does* live in [`../behavior/`](../behavior/README.md).

## The cutover

Since 2026-12-01 the whole app (web, phone, desktop) is being rebuilt in a new look and switched over in one move, the epic [#6440](https://github.com/frapplive/Frapp/issues/6440). The new look comes from Paul's concept canvases, which are frozen in this repo as [`reference/`](reference/MANIFEST.md): one HTML file and one PNG per board, and a manifest that says which boards are **picked** (build them), **context** (read them, don't build them) or **planned** (drawn ahead of a feature that isn't built yet), plus the rulings Paul made after a board was drawn. Boards marked **proposed** are not Paul's: an agent composed them from the new components for screens no canvas draws, as PNGs with no HTML, and none is built until Paul's yes makes it **picked** ([Stage 3H's sheet](reference/MANIFEST.md#stage-3hs-sheet-screens-no-board-draws), added 2026-12-08). Paul said yes to that whole sheet on 2026-12-11, so its boards are **picked**.

The three boards that used to be the visual truth (`signet-design-system.dc.html`, `canvas-screens.dc.html` and `web-framework.dc.html`) were deleted on 2026-12-01 by [#6441](https://github.com/frapplive/Frapp/issues/6441). They described the legacy UI; nothing new is built from them. Legacy specs and code comments still cite them by file and line (`canvas-screens.dc.html:451`), and those citations hold against the commit before the deletion (PR [#6479](https://github.com/frapplive/Frapp/pull/6479), commit `57b5c72`). To read a board as it was:

```bash
git show 57b5c72^:spec/ui/design-system/reference/signet-design-system.dc.html
git show 57b5c72^:spec/ui/design-system/reference/canvas-screens.dc.html
git show 57b5c72^:spec/ui/web-dashboard/reference/web-framework.dc.html
```

A cloud session's clone is shallow; if git can't find the commit, run `git fetch --unshallow` first.

The legacy web app's token record, `spec/ui/web-dashboard/tokens.md`, was deleted on 2026-12-01 by [#6448](https://github.com/frapplive/Frapp/issues/6448): it was the history of a finished rebuild. Of its two open locks, L-09 is tracked as [#2154](https://github.com/pdcarlson/Frapp/issues/2154), and L-03 is the rule [`design-system/foundations.md`](design-system/foundations.md) §5 states (danger text on a dialog, sheet, popover or menu takes `--destructive-text`), open only because nothing stops a new site from breaking it; it goes with the legacy web app. Legacy code cites its locks as "the deleted web token record's L-01" (or L-08); a bare `tokens.md` now means the new [`design-system/tokens.md`](design-system/tokens.md). To read the record as it was:

```bash
git show "$(git log -1 --format=%h -- spec/ui/web-dashboard/tokens.md)^:spec/ui/web-dashboard/tokens.md"
```

Naming: the product is **Frapp**. "Signet" was the legacy design system's internal name and never appears on screen ([`brand-identity.md` § 1](brand-identity.md#1-identity), ADR-25). The cutover retires the name in code too, at its final stage.

## Precedence

1. **Visuals:** a board marked picked in [`reference/MANIFEST.md`](reference/MANIFEST.md), read with the rulings listed there, wins over any written doc in this tree, on every surface: web, phone, desktop and onboarding. If a doc disagrees with a picked board, the doc is wrong and is fixed. A screen no board draws is designed from the principles in the `ui-development` skill (`.claude/skills/ui-development/principles.md`, added by [#6442](https://github.com/frapplive/Frapp/issues/6442)) and the new components ([`design-system/frapp-ui.md`](design-system/frapp-ui.md)), never from the legacy screen it replaces, nor from a behavior line describing that screen (item 2).
2. **Logic:** [`../behavior/`](../behavior/README.md) wins over anything in this tree on what the product does: who may do what, what is saved, what each state means, what a member can reach. UI specs describe presentation; they never override those rules. A board that needs behavior the API doesn't have is checked against the cutover's backend brief before anything is invented.
   A behavior line that says how a screen draws something (a sheet, a form, a size, which file draws it, "on the phone it opens X") binds nothing in the new look, whatever its date (Paul, 2026-12-14, [`spec/behavior/README.md` § Behavior, not layout](../behavior/README.md#behavior-not-layout)). Most of those lines record the legacy app. Keep the intent they carry, such as what the member must still see or do, and draw the screen from the picked board and the `ui-development` skill. Where the line limits what the phone can do, treat that limit as a bug to fix, not a rule to keep.
3. **The marketing site** is built on the new look's tokens from its own approved canvas, which is not committed; [`landing/README.md`](landing/README.md) carries its picks and rules.
4. **The legacy specs** describe the legacy UI: [`mobile/`](mobile/README.md), [`web-dashboard/`](web-dashboard/README.md), and in [`design-system/`](design-system/README.md) the pages under a legacy banner ([`foundations.md`](design-system/foundations.md), [`components.md`](design-system/components.md) and the Signet sections of its README). They bind legacy code only, which nothing has routed to since the cutover's flip (#6460, 2026-12-17). Each says at its top what the cutover's sweep deletes and what it keeps. Where one disagrees with a picked board, the board wins.

## Per-surface rules

Where a UI change belongs is settled by
[`docs/internal/DOCUMENTATION_CONVENTIONS.md` § Where things go](../../docs/internal/DOCUMENTATION_CONVENTIONS.md#where-things-go),
not by the Governs column here. No CI check asserts this table is complete or its statuses current.

| Spec | Governs | Status |
| ---- | ------- | ------ |
| [`reference/`](reference/MANIFEST.md) | The new look: every board from the app and onboarding concept canvases, with its status and Paul's picks | Active, ranks first |
| [`cutover.md`](cutover.md) | The cutover's mechanics: where the new tree lives, the preview switch, the fence, and how the flip moves routes | Active until the flip |
| [`design-system/`](design-system/README.md) | The new UI's design system: [tokens](design-system/tokens.md), [components](design-system/frapp-ui.md), the chapter's colour, icons and writing. The legacy design system's pages sit beside them, each under a legacy banner | Active; its legacy pages are deleted by the cutover's sweep ([#6461](https://github.com/frapplive/Frapp/issues/6461)) |
| [`mobile/`](mobile/README.md) | Legacy mobile app: screen inventory, navigation, interaction patterns | Legacy; deleted or rewritten by the cutover |
| [`web-dashboard/`](web-dashboard/README.md) | Legacy web app: shell, nav, page grammar, per-route decisions, data contracts | Legacy; deleted or rewritten by the cutover |
| [`landing/`](landing/README.md) | Marketing site | Active, on the new look |
| [`brand-identity.md`](brand-identity.md) | Identity: name, tagline, mark and logo rules, house gold | Active |
| [`assets.md`](assets.md) | Logos, icons, asset sync | Active |
| [`resilience/`](resilience/README.md) | Network resilience, loading, empty and error delivery guarantees, message delivery | Active |

## Related trees

- Behavior and logic: [`../behavior/`](../behavior/README.md)
- Product scope and personas: [`../product/`](../product/README.md)
- Architecture: [`../architecture/`](../architecture/README.md)
