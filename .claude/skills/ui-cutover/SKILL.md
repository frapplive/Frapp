---
name: ui-cutover
description: >
  The UI cutover (epic #6440): the whole app is being rebuilt in a new look in a fenced new tree and
  switched over in one move. Says where the new look is defined (the reference boards), what the fence
  allows, which stage the work is in and how to tell what's done, and why legacy UI is frozen. Use when
  building or changing any UI, touching theme tokens, chapter colours or brand assets, working in
  apps/web/frapp or apps/mobile/frapp, or editing anything under spec/ui/.
---

# The UI cutover

Since 2026-12-01 the whole app (web, phone, desktop) is being rebuilt in a new look, on `main`, in a
fenced new tree, and switched over for everyone in one flip PR. Members on staging never see a
half-old, half-new app: until the flip, only Paul and the testers on the allowlist see the new app,
through a preview switch. The tracker is the epic
[#6440](https://github.com/frapplive/Frapp/issues/6440); this skill is deleted with the legacy UI at
Stage 5.

## Where the truth is

1. **The look:** the picked boards in `spec/ui/reference/`, read with the rulings in
   `spec/ui/reference/MANIFEST.md` (which beat the boards they postdate). A board marked context is read,
   never built; a board not exported is never built.
   [`spec/ui/README.md` § Precedence](../../../spec/ui/README.md) has the full order.
2. **The principles and rulings:** [`ui-development`](../ui-development/SKILL.md), its
   [`principles.md`](../ui-development/principles.md) and [`rulebook.md`](../ui-development/rulebook.md),
   and the self-review in [`review-checklist.md`](../ui-development/review-checklist.md).
3. **The new design system:** the tokens
   ([`tokens.md`](../../../spec/ui/design-system/tokens.md), values in `packages/theme/src/tokens.ts`)
   and the components ([`frapp-ui.md`](../../../spec/ui/design-system/frapp-ui.md), code in
   `apps/web/frapp/ui/` and `apps/mobile/frapp/ui/`, each landing with its Stage 1 brief, #6445 and
   #6446). The code holds every value; the two pages hold
   what each thing is for and its rules. `foundations.md` and `components.md` in the same folder are
   the legacy design system's and bind legacy code only.
4. **Behaviour:** [`spec/behavior/`](../../../spec/behavior/README.md) and the API. A board that needs
   behaviour the API doesn't have goes to the cutover's backend brief (B0) before anything is invented.
5. **Your brief:** each sub-issue of the epic is one brief with its acceptance criteria as a checklist,
   and the epic's body opens with "Read this first", which every cutover agent reads.

Paul's concept canvases are his private artifacts; nothing an agent needs is only there.

## The fence

- New UI lives only in the new tree: web `apps/web/frapp/`, phone `apps/mobile/frapp/`, each with its own
  routes. The exact paths, the route prefix, the preview switch and how the flip moves routes are in
  `spec/ui/cutover.md` (written by [#6443](https://github.com/frapplive/Frapp/issues/6443)).
- The new tree never imports legacy UI and draws from its own tokens only. The flip can then delete
  legacy whole, and the new look can't drift one unnamed value at a time, which is how the old one came
  apart. CI holds it with three checks (imports, the token lint, the new tree's CSS). What each one
  catches, and what it leaves to review, is stated once, in
  [`spec/ui/cutover.md` § The fence](../../../spec/ui/cutover.md#the-fence): read it before importing
  anything from outside the new tree or writing a value by hand.
- Something the new tree needs that only legacy has (a helper buried in a component) moves to a shared
  package in the PR that needs it; it is never imported across the fence.

## Legacy is frozen

From Stage 1, legacy UI gets bug fixes only (Paul, 2026-11-30). A new UI idea, a polish pass or a
redesign goes into the new tree, for the screen's family, not onto the legacy screen. Legacy specs
(`spec/ui/mobile/`, `spec/ui/web-dashboard/`, and the pages of `spec/ui/design-system/` under a legacy
banner) bind legacy code only. Each says at its top what the sweep deletes and what it keeps.

## Stages, and how to tell what's done

| Stage | Delivers | Gate |
| --- | --- | --- |
| 0 Ground | The reference boards and manifest; principles and rulebook; the fence; the preview switch | Paul sees an empty new shell on staging with the switch on |
| 1 Foundation | New tokens (no Signet), the accent engine renamed, web and phone components and galleries, the shell on web, phone and desktop, the design-system spec rewritten | Paul's one look at both galleries |
| 2 Pilot | Messages and chat, and the lessons written into later briefs | Acceptance criteria |
| 3 Families | Calendar with events, tasks and attendance; meetings; Resources; Directory and Profile; Frapp Intelligence; Settings; Recruitment; then the screens no board draws, after one sheet Paul looks at | Paul walks the app with the switch on |
| B0 Backend | The additive API changes the picks need | Tests and the shipped-builds contract check |
| 4 Onboarding | The house of rooms, every flow, the emails | Every flow plays end to end on staging |
| 5 Flip, sweep | One flip PR with redirects, then the sweep PR that deletes every legacy file, the Signet name and every removed feature ([the sequence](../../../spec/ui/cutover.md#how-the-flip-moves-routes)) | Paul's go on a decision card |

The epic is the only status record: no status files, no tables in docs. A brief is done when its
sub-issue's checkboxes are ticked in the issue and the issue is closed by its merged PR; a stage is done
when every sub-issue in it is closed and its gate line is true. Read the epic's sub-issues
(`gh api repos/frapplive/Frapp/issues/6440/sub_issues`) to see where things stand before starting.

## Cutover deletes what it replaces

When the new tree takes over at the flip, everything legacy goes: a screen's route in the flip PR
itself, and its components, tokens and spec in the sweep PR right after. Which PR removes what, and
the order the preview table is dropped in, is
[`spec/ui/cutover.md` § How the flip moves routes](../../../spec/ui/cutover.md#how-the-flip-moves-routes),
the one place that sequence is written; nothing keeps two live implementations of one job past it.
Outside the cutover the same holds for any rebuild: delete the superseded code in the same change,
unless a flag mid-rollout or a documented migration window is the stated reason to keep both. Confirm
real consumers before extending anything, and keep one token set per tree: no second spelling of a value
the tree's tokens already name
([`AGENTS.md` § Tech debt protocol](../../../AGENTS.md#tech-debt-protocol)).

## Naming

The product is **Frapp**, and everything a member sees says Frapp
([ADR-25](../../../spec/architecture/adr/adr-25.md),
[`brand-identity.md` § 1](../../../spec/ui/brand-identity.md#1-identity)). "Signet" was the legacy
design system's internal name: it never appears on screen, the new tree doesn't use it in names, and
Stage 5 removes it from the code. FIJI chapters never see Greek letters.

## The landing

The marketing site is not part of the cutover's fence. It keeps its own boards in
[`spec/ui/landing/reference/`](../../../spec/ui/landing/reference/README.md), which bind `apps/landing`,
and [`spec/ui/landing/README.md`](../../../spec/ui/landing/README.md) carries its decisions.
