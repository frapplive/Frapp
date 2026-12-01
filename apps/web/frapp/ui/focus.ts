/**
 * The keyboard focus ring every control in the new tree draws: the boards'
 * white ring, clear of the control, only for the keyboard.
 */
export const FOCUS_CLASS =
  "fr:outline-none fr:focus-visible:outline-3 fr:focus-visible:outline-offset-2 fr:focus-visible:outline-focus";

/** The same ring drawn inside the edge, for a row that fills its group. */
export const FOCUS_INSET_CLASS =
  "fr:outline-none fr:focus-visible:outline-3 fr:focus-visible:-outline-offset-3 fr:focus-visible:outline-focus";
