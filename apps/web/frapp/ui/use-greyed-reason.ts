"use client";

import { useRef, useState } from "react";

/**
 * Whether a greyed control's reason shows, for its `HoverWord`'s `open` and
 * `onOpenChange`: on hover and keyboard focus as any word does, and on a
 * press too (principle 13). A tap in Safari brings no hover and no focus,
 * only a click, so the open is the control's own, not the tooltip's (#6972).
 * `Button` and `SendButton` share it.
 *
 * - `reason`: the word that shows, or null (or undefined) while there is
 *   none. A new reason closes the word an old press opened, and a reason met
 *   closes it.
 * - `keep`: the control has a word of its own when no reason is set (a
 *   folded button's name), so the word stays open on hover once its reason
 *   is met; it still closes when a reason comes or goes.
 *
 * The control spreads `pressed` into its `onPointerDown` and calls `say` in
 * its `onClick` while greyed.
 */
export function useGreyedReason(
  reason: string | null | undefined,
  keep = false,
) {
  const [saying, setSaying] = useState(false);
  // Met, then unmet again later: the old press doesn't show the new reason.
  const [sayingFor, setSayingFor] = useState(reason);
  if (sayingFor !== reason) {
    setSayingFor(reason);
    if (saying) setSaying(false);
  }
  if (saying && !reason && !keep) setSaying(false);

  // The tooltip closes on a press; a press on a greyed control is asking for
  // the reason, so that one close is not taken. Only the close the press
  // itself makes, in the same event, is skipped.
  const pressing = useRef(false);
  return {
    open: saying,
    onOpenChange: (next: boolean) => {
      if (!next && pressing.current) return;
      setSaying(next);
    },
    /** From the control's `onPointerDown`. */
    pressed: () => {
      if (!reason) return;
      pressing.current = true;
      queueMicrotask(() => {
        pressing.current = false;
      });
    },
    /** From the control's `onClick` while greyed: show the reason. */
    say: () => {
      if (reason) setSaying(true);
    },
  };
}
