/**
 * The phone's two control heights (#8315; one vocabulary since #6825):
 *
 * - `large` is `controlLarge` (44): every control that stands on its own,
 *   a header's button, search, a list picker, Filter, a sheet's buttons, a
 *   field, a commit. The touch size, so nothing needs a reach around it.
 * - `small` is `controlSmall` (32): only a control inside a row or in a
 *   line of chips (a row's Resend, an attendance answer, a filter chip).
 *
 * Paul, 2026-12-19, from the Directory: an Invite of 36 beside 44 glass, a
 * Sort pill of 32 beside a Filter of 36, "4 types of buttons or dropdown
 * shapes. None of which match". Four heights let any row of three
 * components draw three, so the phone keeps two, and controls side by side
 * share one (`frapp/controls-share-a-size` in `ui-rules.js`). Web keeps its
 * desktop scale (`apps/web/frapp/ui/control-size.ts`). The table:
 * `spec/ui/design-system/frapp-ui.md` § Edges and heights.
 */
export type ControlSize = "small" | "large";
