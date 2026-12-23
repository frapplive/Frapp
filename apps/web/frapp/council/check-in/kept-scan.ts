import type { CouncilCheckInStart } from "@repo/hooks/council-check-in";

/**
 * A scan's pass, kept in this tab while someone signs in (#8909): the code
 * they scanned has changed by the time they are back. The server's own limit
 * is ten minutes; this stops a little short of it, so what is kept still works.
 */
const KEPT_MS = 8 * 60_000;
const slot = (eventId: string) => `frapp:council-scan:${eventId}`;

export function keepScan(start: CouncilCheckInStart): void {
  try {
    window.sessionStorage.setItem(
      slot(start.event.id),
      JSON.stringify({ at: Date.now(), start }),
    );
  } catch {
    // No storage: signing in ends at "That code has changed", and a new scan.
  }
}

export function keptScan(eventId: string): CouncilCheckInStart | null {
  if (typeof window === "undefined") return null;
  try {
    const kept = JSON.parse(
      window.sessionStorage.getItem(slot(eventId)) ?? "null",
    ) as { at: number; start: CouncilCheckInStart } | null;
    return kept && Date.now() - kept.at < KEPT_MS ? kept.start : null;
  } catch {
    return null;
  }
}
