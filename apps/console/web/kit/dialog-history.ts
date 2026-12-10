import { useEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router";

import { isOutside } from "../back.js";

/**
 * A dialog over a page keeps the browser's history the way a person reads it (#7405): opening it, and each step of a
 * setup, is one entry (so Back steps back through the steps), and closing it steps back over all of them to the page
 * under it, so Back from that page goes where it would have before the dialog. `depth` is how many entries the dialog
 * has added. A dialog opened from outside (a link, a reload) never had the page behind it, so closing it takes its place.
 */
export function useDialogHistory(base: string) {
  const navigate = useNavigate();
  const location = useLocation();
  const kept = location.state as { depth?: number; rooted?: boolean; jumped?: boolean } | null;
  const depth = kept?.depth ?? 0;
  // Opened from the page under it: closing steps back over every entry it added. Opened from outside, it never had that page behind it.
  const rooted = kept?.rooted === true;
  const home = () => void navigate(base, { replace: true, state: isOutside(location) ? { outside: true } : null });
  // Closing a dialog opened from outside steps back over its steps first; once back on its first entry, the page takes it.
  const homing = useRef(false);
  useEffect(() => {
    if (!homing.current || depth > 0) return;
    homing.current = false;
    home();
  });
  return {
    depth,
    /** Opens a dialog from the page under it, as one more entry. */
    open: (href: string) => void navigate(href, { state: { depth: 1, rooted: true } }),
    /** The dialog's next step, as one more entry, so Back steps back to this one. */
    next: (href: string) => void navigate(href, { state: { depth: depth + 1, rooted } }),
    /**
     * A step back inside the dialog: the entry before, when the dialog added it, else the step's own address in this one's
     * place. A jump along the step bar replaces its entry (`jumped`), so the entry before it is not the step before.
     */
    back: (href: string) => void (depth > 1 && !kept?.jumped ? navigate(-1) : navigate(href, { replace: true, state: kept })),
    /** Closes it, back to the page under it. */
    close: () => {
      if (rooted && depth > 0) return void navigate(-depth);
      // Opened from outside: step back over the entries its steps added, then put the page in the first one's place.
      // Put in its place, the page keeps the dialog's word that nothing of the app is before it (web/back.ts), so its own Back goes home.
      if (depth > 0) {
        homing.current = true;
        return void navigate(-depth);
      }
      home();
    },
    /** Moves within the dialog without a new entry (its steps' own links), marked as a jump. */
    stay: { ...kept, jumped: true },
  };
}

/** A line a dialog closed with, for the page it steps back to (which draws afresh, so it cannot be handed as state). */
let carried: { at: string; words: string } | null = null;
export const carryLine = (at: string, words: string) => void (carried = { at, words });
/** The line carried to `at`, taken once. */
export function takeLine(at: string): string | null {
  if (carried?.at !== at) return null;
  const words = carried.words;
  carried = null;
  return words;
}
