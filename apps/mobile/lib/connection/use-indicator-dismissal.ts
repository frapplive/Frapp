import { useCallback, useEffect, useState } from "react";

/**
 * `spec/ui/resilience/connection-state.md` § One indicator: "User can
 * manually dismiss (it reappears if state hasn't changed after 30s)". The
 * reappearance is the point: dismissing acknowledges the message, it does
 * not fix the network, and a member who then loses a write deserves to have
 * been told again.
 */
export const INDICATOR_REAPPEAR_AFTER_MS = 30_000;

/**
 * The phone's rule for dismissing the connection pill, read by today's pill
 * (`components/network-banner.tsx`) and the new tree's
 * (`frapp/shell/status-pills.tsx`), so the two can't drift.
 *
 * `said` is what the pill says now (its whole sentence), or `null` when it
 * has nothing to say. A dismissal is of that sentence: something new to say
 * shows again at once, and the same thing shows again after
 * {@link INDICATOR_REAPPEAR_AFTER_MS}.
 */
export function useIndicatorDismissal(said: string | null): {
  dismissed: boolean;
  dismiss: () => void;
} {
  const [dismissedFor, setDismissedFor] = useState<string | null>(null);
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
