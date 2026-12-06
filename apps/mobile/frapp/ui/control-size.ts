/**
 * The one size vocabulary every sized control takes (#6825), the same as
 * web's: the same word is the same height in every component, so a screen
 * asks a button, a field, a switch and a picker for one height by one name.
 *
 * - `chip` is the `chip` token (26): a chip, or a picker pill in a dense row.
 * - `small` is `controlSmall` (32).
 * - `base` is `control` (36).
 * - `large` is `controlLarge` (44), the touch size.
 *
 * Each component takes only the words it draws, as an `Extract` of this
 * type. The table: `spec/ui/design-system/frapp-ui.md` § Edges and heights.
 */
export type ControlSize = "chip" | "small" | "base" | "large";
