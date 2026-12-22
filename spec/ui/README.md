# UI specs

Map of the canonical UI specification for Frapp's surfaces. This tree governs what the product looks like and how it is laid out; rules about what the product *does* live in [`../behavior/`](../behavior/README.md).

## The cutover

The whole app was rebuilt in a new look, which has been the app since 2026-12-17 (epic [#6440](https://github.com/frapplive/Frapp/issues/6440)). The look comes from Paul's concept canvases, frozen in [`reference/`](reference/MANIFEST.md): one HTML file and one PNG per board, and a manifest that says which boards are **picked** (build them), **context** (read them, don't build them) or **planned** (drawn ahead of a feature that isn't built yet), plus the rulings Paul made after a board was drawn. Boards an agent composed have only a PNG and are **proposed** until Paul says yes ([Stage 3H's sheet](reference/MANIFEST.md#stage-3hs-sheet-screens-no-board-draws) is picked, 2026-12-11).

Old boards and pages are in Git history, and some code comments still cite them. A cloud session's clone is shallow, so run `git fetch --unshallow` first if git can't find the commit:

```bash
git show 57b5c72^:spec/ui/design-system/reference/signet-design-system.dc.html
git show 57b5c72^:spec/ui/design-system/reference/canvas-screens.dc.html
git show 57b5c72^:spec/ui/web-dashboard/reference/web-framework.dc.html
git show d12b766:spec/ui/design-system/components.md
```

Naming: the product is **Frapp**. "Signet" was the legacy design system's internal name and never appears on screen ([`brand-identity.md` § 1](brand-identity.md#1-identity), ADR-25). The sweep ([#6461](https://github.com/frapplive/Frapp/issues/6461)) retires the name in code too.

## Precedence

1. **Visuals:** a board marked picked in [`reference/MANIFEST.md`](reference/MANIFEST.md), read with the rulings listed there, wins over any written doc in this tree, on every surface: web, phone, desktop and onboarding. If a doc disagrees with a picked board, the doc is wrong and is fixed. A screen no board draws is designed from the principles in the `ui-development` skill (`.claude/skills/ui-development/principles.md`, added by [#6442](https://github.com/frapplive/Frapp/issues/6442)) and the new components ([`design-system/frapp-ui.md`](design-system/frapp-ui.md)), never from a behavior line describing the screen (item 2).
2. **Logic:** [`../behavior/`](../behavior/README.md) wins over anything in this tree on what the product does: who may do what, what is saved, what each state means, what a member can reach. UI specs describe presentation; they never override those rules.
   A behavior line that says how a screen draws something (a sheet, a form, a size, which file draws it, "on the phone it opens X") binds nothing in the new look, whatever its date (Paul, 2026-12-14, [`spec/behavior/README.md` § Behavior, not layout](../behavior/README.md#behavior-not-layout)). Keep the intent they carry, such as what the member must still see or do, and draw the screen from the picked board and the `ui-development` skill. Where the line limits what the phone can do, treat that limit as a bug to fix, not a rule to keep.
3. **The marketing site** is built on the new look's tokens from its own approved canvas, which is not committed; [`landing/README.md`](landing/README.md) carries its picks and rules.
4. **One old page is left,** [`foundations.md`](design-system/foundations.md). It holds the old theme's values, which a few pieces at the root of each app still draw with, and goes with them. Never design from it.

## Per-surface rules

Where a UI change belongs is settled by
[`docs/internal/DOCUMENTATION_CONVENTIONS.md` § Where things go](../../docs/internal/DOCUMENTATION_CONVENTIONS.md#where-things-go),
not by the Governs column here. No CI check asserts this table is complete or its statuses current.

| Spec | Governs | Status |
| ---- | ------- | ------ |
| [`reference/`](reference/MANIFEST.md) | The new look: every board from the app and onboarding concept canvases, with its status and Paul's picks | Active, ranks first |
| [`cutover.md`](cutover.md) | Where the new tree lives, the fence between it and old code, and the sweep that deletes the old code | Active until the sweep |
| [`design-system/`](design-system/README.md) | The design system: [tokens](design-system/tokens.md), [components](design-system/frapp-ui.md), the chapter's colour, icons, writing, and the standards for states, gates and accessibility | Active |
| [`mobile/`](mobile/README.md) | Rules for the phone app that its code and tests don't show | Active |
| [`web-dashboard/`](web-dashboard/README.md) | Rules for the web app that its code and tests don't show | Active |
| [`landing/`](landing/README.md) | Marketing site | Active, on the new look |
| [`brand-identity.md`](brand-identity.md) | Identity: name, tagline, mark and logo rules, house gold | Active |
| [`assets.md`](assets.md) | Logos, icons, asset sync | Active |
| [`resilience/`](resilience/README.md) | Network resilience, loading, empty and error delivery guarantees, message delivery | Active |

## Related trees

- Behavior and logic: [`../behavior/`](../behavior/README.md)
- Product scope and personas: [`../product/`](../product/README.md)
- Architecture: [`../architecture/`](../architecture/README.md)
