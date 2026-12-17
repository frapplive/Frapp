/**
 * The filled field: how every text field in the new tree draws, Material 3's
 * filled text field (Paul, 2026-12-16: "a material 3 style UI where clicking
 * on it shows the box in a different tint and a line under it in the
 * chapter's accent"; then "Yes, every field"). A tint with rounded top
 * corners and a line under it, never an outline or a ring:
 *
 * - at rest, the faint tint and a line at `field-edge`, which clears 3:1
 *   (`foundations.md` § 3), so a resting field is still easy to find;
 * - on hover, a little more tint and a stronger line;
 * - typing in it, the held tint and the line in the chapter's colour;
 * - wrong, the line in the bad colour.
 *
 * The search field draws the same way, so a keyboard sees where it is.
 */

/**
 * The shape alone: rounded top corners and a line under it. The event page's
 * in-place lines (`in-place.tsx`) use it bare, since they rest untinted and
 * take the tint only when pointed at or typed in.
 */
export const FILLED_SHAPE_CLASS =
  "fr:rounded-t-chip fr:border-0 fr:border-b-2";

/** The field at rest: the faint tint and the field's edge under it. */
export const FILLED_FIELD_CLASS = `${FILLED_SHAPE_CLASS} fr:border-field-edge fr:bg-fill-field fr:transition-colors`;

/** A little more tint and a stronger line under the pointer. */
export const FILLED_HOVER_CLASS =
  "fr:hover:border-control-mark fr:hover:bg-fill-hover";

/** Typing in it: the held tint and the chapter's colour under it. */
export const FILLED_FOCUS_CLASS =
  "fr:focus:border-accent-primary fr:focus:bg-fill-active";

/**
 * Under the pointer, for a box whose field is inside it. The stylesheet puts
 * `hover` after `focus-within`, so a plain hover would hide the chapter's
 * line while the pointer rests on a box being typed in; this one stands
 * aside while the focus is inside.
 */
export const FILLED_HOVER_WITHIN_CLASS =
  "fr:not-focus-within:hover:border-control-mark fr:not-focus-within:hover:bg-fill-hover";

/** The same, for a box whose field is inside it (a recipients box). */
export const FILLED_FOCUS_WITHIN_CLASS =
  "fr:focus-within:border-accent-primary fr:focus-within:bg-fill-active";

/** Something is wrong with what is in it. */
export const FILLED_INVALID_CLASS = "fr:aria-invalid:border-bad-edge";
