import { useEffect, useRef } from "react";
import { useMyReleaseRing } from "@repo/hooks";
import { requestReleaseRing, servedReleaseRing } from "./ring-cookie";

const reloadPage = () => window.location.reload();

/** After this the member may have started something a reload would lose. */
const FIRST_MOMENTS_MS = 3_000;

/**
 * Moves this browser to its member's ring (#7339). The reload that takes is
 * only for the first answer, and only while the shell has just opened. A read
 * that failed or came late, or a ring changed since, moves the browser the
 * next time the app is opened.
 */
export function useFollowReleaseRing(reload: () => void = reloadPage): void {
  const { data: ring, isError, dataUpdatedAt } = useMyReleaseRing();
  const opened = useRef<number | null>(null);
  const settled = useRef(false);
  useEffect(() => {
    opened.current ??= Date.now();
    if (!ring) {
      settled.current ||= isError;
      return;
    }
    const late = Date.now() - opened.current > FIRST_MOMENTS_MS;
    const mayMove = !settled.current && !late;
    settled.current = true;
    if (!mayMove && ring !== servedReleaseRing()) return;
    if (requestReleaseRing(ring)) reload();
    // `dataUpdatedAt`: each fresh answer keeps the cookie two more days.
  }, [ring, isError, dataUpdatedAt, reload]);
}
