"use client";

import { useEffect } from "react";

/** Keeps a laptop from dimming while people queue at it, where it can. */
export function useScreenAwake() {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let live = true;
    const hold = () => {
      if (document.visibilityState !== "visible") return;
      void navigator.wakeLock
        ?.request("screen")
        .then((held) => {
          if (live) lock = held;
          else void held.release();
        })
        // Refused on a low battery: the screen dims as it would have.
        .catch(() => undefined);
    };
    hold();
    // The browser lets go whenever the tab is hidden.
    document.addEventListener("visibilitychange", hold);
    return () => {
      live = false;
      document.removeEventListener("visibilitychange", hold);
      void lock?.release();
    };
  }, []);
}
