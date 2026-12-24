import type { CouncilCheckInStart } from "@repo/hooks/council-check-in";

/**
 * A scan kept while its person signs in (#8909), web's `kept-scan.ts`: the
 * pass, since the code has changed by the time they are back, and the scan
 * the `(auth)` gate returns them to. In memory only, a little short of the
 * server's own ten minutes.
 */
const KEPT_MS = 8 * 60_000;

let kept: { start: CouncilCheckInStart; at: number } | null = null;
let signingIn: { path: string; at: number } | null = null;

export function keepScan(start: CouncilCheckInStart, now = Date.now()): void {
  kept = { start, at: now };
}

export function keptScan(
  eventId: string,
  now = Date.now(),
): CouncilCheckInStart | null {
  return kept && kept.start.event.id === eventId && now - kept.at < KEPT_MS
    ? kept.start
    : null;
}

/** They pressed Sign in on the scan at `path`. */
export function returnToScan(path: string, now = Date.now()): void {
  signingIn = { path, at: now };
}

/** The scan to go back to once signed in, left in place, or null. */
export function peekScanReturn(now = Date.now()): string | null {
  return signingIn && now - signingIn.at < KEPT_MS ? signingIn.path : null;
}

/** The scan is open again. */
export function clearScanReturn(): void {
  signingIn = null;
}

export function forgetScans(): void {
  kept = null;
  signingIn = null;
}
