import { timing } from "@repo/theme/tokens";
import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Whether the viewer's controls have faded, leaving the photo: once a mouse
 * has rested on it for `timing.viewerControlsRest`, as a video player's do.
 * `wake` brings them back, and `moved` also starts the wait again.
 */
export function useResting(open: boolean) {
  const [resting, setResting] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const wake = useCallback(() => {
    window.clearTimeout(timer.current);
    setResting(false);
  }, []);
  /** Over a control, or with a finger, they stay. */
  const moved = useCallback(
    (rests: boolean) => {
      wake();
      if (rests) {
        timer.current = window.setTimeout(
          () => setResting(true),
          timing.viewerControlsRest,
        );
      }
    },
    [wake],
  );
  if (!open && resting) setResting(false);
  useEffect(() => {
    if (open) return () => window.clearTimeout(timer.current);
  }, [open]);
  return [resting, wake, moved] as const;
}
