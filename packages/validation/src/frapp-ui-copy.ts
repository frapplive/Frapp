/**
 * The words the new Frapp's own components show, the same on web and the
 * phone (UI cutover Stage 1, #6445 and #6446; P6.5). A component in either
 * new tree reads its fixed words from here and never types them itself; a
 * screen's own words (a title, a button's verb) are the screen's.
 */
export const FRAPP_UI_COPY = {
  /** A header's way back, its close, and its More: what a screen reader hears. */
  back: "Back",
  /** Back, when the header knows where to: "Back to Calendar". */
  backTo: (place: string) => `Back to ${place}`,
  close: "Close",
  more: "More",
  /** The phone's plus, and web's New. */
  create: "New",
  /**
   * Cancel or the X on a form with changes not saved asks this first
   * (Paul, 2026-11-30). Leaving any other way keeps the draft instead.
   */
  discardChanges: {
    title: "Discard your changes?",
    keep: "Keep editing",
    discard: "Discard",
  },
} as const;
