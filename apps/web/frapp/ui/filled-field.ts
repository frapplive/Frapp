/**
 * The filled field: how every field a person types in draws, as the phone's
 * do (`apps/mobile/frapp/ui/field.tsx`) and as the buttons and pickers beside
 * it do (`frapp-ui.md` § Three looks): round, in the controls' one grey fill,
 * with no outline at rest. Typing in it draws its edge in the chapter's
 * colour, and an error draws it in the bad one. The edge is always there and
 * clear at rest, so drawing one moves no word.
 *
 * The pointer changes nothing but the cursor: the faint words of an empty
 * field clear 4.5:1 only on the resting fill.
 *
 * Paul, 2026-12-22: "Round and filled on both", for the phone and the web.
 * From 2026-12-16 until then it was a tint with a line under it (#8139).
 *
 * `cn` doesn't merge, so a field takes exactly one of the three corners.
 */

/** One line: a pill, as a button is. */
export const FIELD_LINE_CLASS = "fr:rounded-field fr:border";

/** Several lines: a box, not a stretched capsule. */
export const FIELD_BOX_CLASS = "fr:rounded-control fr:border";

/**
 * Chips and what is typed after them, growing a line at a time (a To): the
 * one-line pill's corner, held as it grows.
 */
export const FIELD_GROWS_CLASS = "fr:rounded-field-grows fr:border";

/**
 * At rest: the fill, and an edge that isn't drawn. Filled in by the browser,
 * the same fill from inside, since autofill's own colour is kept off by
 * clipping the background away (`frapp-ui.md` § What the browser draws).
 */
export const FIELD_REST_CLASS =
  "fr:border-transparent fr:bg-fill-control fr:transition-colors fr:autofill:shadow-field-autofill";

/**
 * At rest over the house (`on-house.ts`): a floor that holds the words over a
 * picture that moves, and a light edge round it.
 */
export const FIELD_ON_HOUSE_CLASS =
  "fr:border-control-edge fr:bg-on-house-field fr:transition-colors fr:autofill:shadow-field-autofill";

/** Typing in it: the chapter's colour on its edge. */
export const FIELD_FOCUS_CLASS = "fr:focus:border-accent-text";

/** The same, for a box whose field is inside it (a search, a To). */
export const FIELD_FOCUS_WITHIN_CLASS = "fr:focus-within:border-accent-text";

/** Something is wrong with what is in it. */
export const FIELD_INVALID_CLASS = "fr:aria-invalid:border-bad-edge";

/** The same over the house, where a faint edge reads as switched off. */
export const FIELD_INVALID_ON_HOUSE_CLASS = "fr:aria-invalid:border-bad";
