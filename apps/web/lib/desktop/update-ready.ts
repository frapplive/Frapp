import { useCallback, useEffect, useRef, useState } from "react";
import { desktopBridge } from "@/lib/desktop/bridge";

/** How often the page asks the shell about its updating. */
export const UPDATE_STATUS_POLL_MS = 60_000;

/** The words both apps draw the prompt with (`writing.md`). */
export const RESTART_TO_UPDATE_WORDS = {
  restart: "Restart to update",
  ready: (version: string) => `Version ${version} is ready.`,
  railLabel: (version: string) => `Restart to update to ${version}`,
} as const;

/**
 * What the page offers about the desktop app's own version:
 * - `restart`: a downloaded update waits; offer Restart to update.
 * - `download`: this copy can't bring itself up to date (it doesn't update
 *   itself, or its own updating keeps failing), so offer the download when
 *   a newer version is out (#6593).
 * - `null`: nothing. The copy is current, or is updating itself and has
 *   nothing waiting yet: no prompt before its own updater has looked.
 */
export type DesktopUpdate =
  | { kind: "restart"; version: string; restart: () => void }
  | { kind: "download" }
  | null;

type Status = { updates: boolean; ready: string | null; failing: boolean };

/** Whether this shell reports its updating (a build from 2026-12-03 on). */
export function shellReportsUpdates(): boolean {
  const bridge = desktopBridge();
  return typeof bridge?.updateStatus === "function" && typeof bridge.restartToUpdate === "function";
}

const VERSION = /^\d+\.\d+\.\d+$/;

/** The shell's answer, checked, or `null` for anything malformed. */
export function parseUpdateStatus(value: unknown): Status | null {
  if (typeof value !== "object" || value === null) return null;
  const { updates, ready, failing } = value as Record<string, unknown>;
  if (typeof updates !== "boolean" || typeof failing !== "boolean") return null;
  if (ready !== null && !(typeof ready === "string" && VERSION.test(ready))) return null;
  return { updates, ready, failing };
}

/** What a checked status asks the page to offer (without the press). */
export function promptFor(status: Status | null): "restart" | "download" | null {
  if (status === null) return null;
  if (status.ready !== null) return "restart";
  return !status.updates || status.failing ? "download" : null;
}

/**
 * The desktop app's own updating, for the page's one prompt (Paul,
 * 2026-12-03: "have it update on restart and then always check in the
 * opening process. then our banner can be a simple restart to update
 * prompt"). The shell checks at launch and a few times a day, downloads in
 * the background, installs by itself while its window is put away, and
 * otherwise waits for the press or the next restart. The page asks it now,
 * every minute, when the window comes to the front, and right after a
 * press (which does nothing if what was waiting has since gone).
 *
 * `null` in a browser and in a shell from before this existed.
 */
export function useDesktopUpdate(): DesktopUpdate {
  const [status, setStatus] = useState<Status | null>(null);
  const askRef = useRef<() => void>(() => {});

  useEffect(() => {
    if (!shellReportsUpdates()) return;
    let live = true;
    const ask = (): void => {
      void desktopBridge()!
        .updateStatus!()
        .then((value) => {
          if (live) setStatus(parseUpdateStatus(value));
        })
        .catch(() => {
          // The shell is quitting, or the call failed: say nothing until
          // the next ask works.
          if (live) setStatus(null);
        });
    };
    askRef.current = ask;
    ask();
    const timer = setInterval(ask, UPDATE_STATUS_POLL_MS);
    window.addEventListener("focus", ask);
    return () => {
      live = false;
      askRef.current = () => {};
      clearInterval(timer);
      window.removeEventListener("focus", ask);
    };
  }, []);

  const restart = useCallback(() => {
    desktopBridge()?.restartToUpdate?.();
    askRef.current();
  }, []);

  const prompt = promptFor(status);
  if (prompt === "restart") return { kind: "restart", version: status!.ready!, restart };
  return prompt === "download" ? { kind: "download" } : null;
}
