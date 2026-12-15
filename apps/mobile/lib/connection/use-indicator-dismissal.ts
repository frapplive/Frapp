import { useCallback, useEffect, useState } from "react";

/**
 * `spec/ui/resilience/connection-state.md` § One indicator: the member can
 * dismiss the pill, and "it reappears if what it says hasn't changed after
 * 30s, and at once when it says something new". The reappearance is the
 * point: dismissing acknowledges the message, it does not fix the network,
 * and a member who then loses a write deserves to have been told again.
 */
export const INDICATOR_REAPPEAR_AFTER_MS = 30_000;

/**
 * The phone's rule for dismissing today's connection pill
 * (`components/network-banner.tsx`). The new tree's status mark
 * (`frapp/shell/status-marks.tsx`) covers nothing, so it has no dismiss;
 * this goes with today's pill at the cutover's sweep.
 *
 * `said` is what the pill says now (its whole sentence), or `null` when it
 * has nothing to say. A dismissal is of that sentence: something new to say
 * shows again at once, and the same thing shows again after
 * {@link INDICATOR_REAPPEAR_AFTER_MS}. A dismissal ends the moment the pill
 * says anything else, nothing included: a phone that recovers and later goes
 * offline again is told at once, not kept quiet by the old dismissal.
 */
export function useIndicatorDismissal(said: string | null): {
  dismissed: boolean;
  dismiss: () => void;
} {
  const [dismissedFor, setDismissedFor] = useState<string | null>(null);
  // Adjusted while rendering, React's pattern for state that follows a prop:
  // the pill moved on from what was dismissed, so the dismissal is spent.
  if (dismissedFor !== null && dismissedFor !== said) setDismissedFor(null);
  const dismissed = said !== null && dismissedFor === said;

  useEffect(() => {
    if (!dismissed) return;
    const timer = setTimeout(
      () => setDismissedFor(null),
      INDICATOR_REAPPEAR_AFTER_MS,
    );
    return () => clearTimeout(timer);
  }, [dismissed]);

  const dismiss = useCallback(() => setDismissedFor(said), [said]);
  return { dismissed, dismiss };
}
