/**
 * The one size vocabulary every sized control takes (#6825): the same word is
 * the same height in every component, so a screen asks a button, a field, a
 * switch and a picker for one height by one name.
 *
 * - `chip` is the `chip` token (26): a chip, or a picker's pill in a dense row.
 * - `small` is `controlSmall` (32): inside a row, or in a line of chips.
 * - `base` is `control` (36): a pointer's own control.
 * - `large` is `controlLarge` (44): a finger's own control, and web's over the
 *   house.
 *
 * Each component takes only the words it draws, as an `Extract` of this type.
 * The table: `spec/ui/design-system/frapp-ui.md` § Edges and heights.
 */
export type ControlSize = "chip" | "small" | "base" | "large";

/**
 * The phone's two (#8315). `large` stands on its own: the touch size, so
 * nothing needs a reach around it. `small` is only ever inside a row.
 *
 * Paul, 2026-12-19, from the Directory: an Invite of 36 beside 44 glass, a
 * Sort pill of 32 beside a Filter of 36, "4 types of buttons or dropdown
 * shapes. None of which match". Four heights let any row of three components
 * draw three, so the phone keeps two, and controls side by side share one
 * (`frapp/controls-share-a-size` in `ui-rules.js`).
 */
export type PhoneControlSize = Extract<ControlSize, "small" | "large">;
