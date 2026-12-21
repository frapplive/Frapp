import { useCallback, useRef, useState } from "react";

/**
 * The unsaved-changes guard's state, shared by web and phone: runs `leave`
 * at once when nothing would be lost, or holds it until the member chooses
 * Keep editing (`keep`) or Discard (`discard`).
 */
export function useLeaveGuard({ changed }: { changed: boolean }): {
  /** True while the "Discard your changes?" ask is open. */
  leaving: boolean;
  /** Runs `leave` now, or after Discard when there is work to lose. */
  attempt: (leave: () => void) => void;
  /** Drops the pending leave and keeps the work open. */
  keep: () => void;
  /** Closes the ask and runs the pending leave once. */
  discard: () => void;
} {
  const [leaving, setLeaving] = useState(false);
  const pending = useRef<(() => void) | null>(null);

  const attempt = useCallback(
    (leave: () => void) => {
      if (changed) {
        pending.current = leave;
        setLeaving(true);
      } else {
        leave();
      }
    },
    [changed],
  );

  const keep = useCallback(() => {
    pending.current = null;
    setLeaving(false);
  }, []);

  const discard = useCallback(() => {
    const leave = pending.current;
    pending.current = null;
    setLeaving(false);
    leave?.();
  }, []);

  return { leaving, attempt, keep, discard };
}
