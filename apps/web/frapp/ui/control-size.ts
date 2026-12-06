/**
 * The one size vocabulary every sized control takes (#6825): the same word
 * is the same height in every component, so a screen asks a button, a
 * field, a switch and a picker for one height by one name.
 *
 * - `chip` is the `chip` token (24 on web): a chip, or a picker pill in a
 *   dense row.
 * - `small` is `controlSmall` (28 on web).
 * - `base` is `control` (32 on web).
 * - `large` is `controlLarge` (40 on web).
 *
 * Web draws the tokens at 90% (#7025); the phone's heights are 26, 32, 36
 * and 44.
 *
 * Each component takes only the words it draws, as an `Extract` of this
 * type. The table: `spec/ui/design-system/frapp-ui.md` § Edges and heights.
 */
export type ControlSize = "chip" | "small" | "base" | "large";
