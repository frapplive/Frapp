import { useEffect, useRef } from "react";

/**
 * Opens something once when an address asks for it (New's `?new=1`, a
 * one-shot mark) and the member may open it, then calls `onOpened` so the
 * page drops the mark: a reload or Back doesn't open it again. `asked` may
 * turn true late (the permission list reads after the page draws), and the
 * open runs then. Both apps' Profile use it for Log hours (3D7, #7439).
 */
export function useOpenWhenAsked(
  asked: boolean,
  open: () => void,
  onOpened?: () => void,
): void {
  const latest = useRef({ open, onOpened });
  useEffect(() => {
    latest.current = { open, onOpened };
  });
  useEffect(() => {
    if (!asked) return;
    latest.current.open();
    latest.current.onOpened?.();
  }, [asked]);
}
