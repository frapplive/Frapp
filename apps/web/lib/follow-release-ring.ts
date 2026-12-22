import { useEffect, useRef } from "react";
import { useMyReleaseRing } from "@repo/hooks";
import { requestReleaseRing } from "./ring-cookie";

const reloadPage = () => window.location.reload();

/**
 * Moves this browser to its member's ring (#7339). Only the first answer
 * after the shell opens counts: the reload it needs comes in the load's first
 * moments, before there is anything to lose. A ring changed later is picked
 * up the next time the app is opened. A read that fails changes nothing.
 */
export function useFollowReleaseRing(reload: () => void = reloadPage): void {
  const { data: ring } = useMyReleaseRing();
  const settled = useRef(false);
  useEffect(() => {
    if (!ring || settled.current) return;
    settled.current = true;
    if (requestReleaseRing(ring)) reload();
  }, [ring, reload]);
}
