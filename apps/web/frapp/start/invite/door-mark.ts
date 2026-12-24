import { JOIN_MARK_MS } from "@repo/hooks/join-mark";

/** The invite whose door was gone in at here, and when. */
const KEY = "frapp.invite-door";

/**
 * That this browser went in at an invite's own door, by a way in or by
 * Continue. Apple and Google take the page away and a reload starts it over,
 * and whoever comes back to that invite is in its room. It never joins anyone:
 * that is a press on Join.
 */
export function rememberDoor(token: string): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ token, at: Date.now() }));
  } catch {
    // Storage is off: they come back to the door, and Continue.
  }
}

export function wentIn(token: string): boolean {
  try {
    const kept = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as {
      token?: unknown;
      at?: unknown;
    } | null;
    if (kept?.token !== token || typeof kept.at !== "number") return false;
    const since = Date.now() - kept.at;
    return since >= 0 && since < JOIN_MARK_MS;
  } catch {
    return false;
  }
}

export function forgetDoor(): void {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // Nothing was kept.
  }
}
