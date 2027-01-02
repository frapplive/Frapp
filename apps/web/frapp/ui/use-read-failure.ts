"use client";

import { actionFailure, useFailureToast } from "@repo/ui/web/failure-toast";
import { useInSight } from "./use-in-sight";

/**
 * Says that a page's read failed while what it kept from before stays up, in
 * an error toast with Try again. Only while the page is in sight: kept under
 * what was opened over it, it would speak of something nobody sees, over a
 * page that says its own failures.
 */
export function useReadFailure(
  unread: { error: unknown; retry: () => void } | null,
  { line, track }: { line: string; track: string },
): void {
  const inSight = useInSight();
  useFailureToast(
    unread && inSight ? actionFailure(unread.error, line) : null,
    { track, retry: unread?.retry },
  );
}
