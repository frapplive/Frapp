import { useCallback, useEffect, useState } from "react";
import { desktopBridge } from "@/lib/desktop/bridge";

/** How often the page asks the shell whether an update is waiting. */
export const UPDATE_READY_POLL_MS = 60_000;

/** A waiting update the page can offer, or `null`. */
export type DesktopUpdateReady = { version: string; restart: () => void };

/** Whether this shell says when an update is waiting (a build from 2026-12-03 on). */
export function shellOffersRestart(): boolean {
  const bridge = desktopBridge();
  return typeof bridge?.updateReady === "function" && typeof bridge.restartToUpdate === "function";
}

/** A plain `1.2.3` version the shell named, or `null` for anything else. */
export function parseReadyVersion(value: unknown): string | null {
  return typeof value === "string" && /^\d+\.\d+\.\d+$/.test(value) ? value : null;
}

/**
 * The desktop app's downloaded update, waiting for a restart (Paul,
 * 2026-12-03: "have it update on restart and then always check in the
 * opening process. then our banner can be a simple restart to update
 * prompt"). The shell checks at launch and a few times a day, downloads in
 * the background, installs on its own while the window is put away, and
 * otherwise waits; this is how the page learns one is waiting, asked now,
 * every minute and whenever the window comes back to the front.
 *
 * `null` in a browser, in a shell from before this existed, and while
 * nothing is waiting: the page then shows no prompt at all.
 */
export function useDesktopUpdateReady(): DesktopUpdateReady | null {
  const [version, setVersion] = useState<string | null>(null);

  useEffect(() => {
    if (!shellOffersRestart()) return;
    let live = true;
    const ask = (): void => {
      void desktopBridge()!
        .updateReady!()
        .then((value) => {
          if (live) setVersion(parseReadyVersion(value));
        })
        .catch(() => {
          // The shell is quitting; the next ask settles it.
        });
    };
    ask();
    const timer = setInterval(ask, UPDATE_READY_POLL_MS);
    window.addEventListener("focus", ask);
    return () => {
      live = false;
      clearInterval(timer);
      window.removeEventListener("focus", ask);
    };
  }, []);

  const restart = useCallback(() => desktopBridge()?.restartToUpdate?.(), []);
  return version === null ? null : { version, restart };
}
