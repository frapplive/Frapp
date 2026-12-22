import { useState } from "react";

/**
 * A list that shows its first `shown`, then Show all N under it, and Show
 * fewer once opened. Shared by the event page's lists (#7585): the minutes'
 * sections, Take attendance's groups and the People list. `cuts` is whether
 * the list is long enough to fold at all; by default a list longer than
 * `shown`, and the minutes pass their own rule (`minutesPreviewCuts`, which
 * shows a list one longer than the preview whole).
 */
export function useShownRows<T>(
  rows: readonly T[],
  shown: number,
  words: { showAll: (count: number) => string; showFewer: string },
  cuts: boolean = rows.length > shown,
): {
  visible: readonly T[];
  cuts: boolean;
  /** Every row shows, after Show all. */
  open: boolean;
  /** Show all N or Show fewer, whether or not the list folds. */
  label: string;
  toggle: () => void;
  /** Folds the list again, as a new filter does. */
  fold: () => void;
} {
  const [open, setOpen] = useState(false);
  return {
    visible: open || !cuts ? rows : rows.slice(0, shown),
    cuts,
    open,
    label: open ? words.showFewer : words.showAll(rows.length),
    toggle: () => setOpen(!open),
    fold: () => setOpen(false),
  };
}
