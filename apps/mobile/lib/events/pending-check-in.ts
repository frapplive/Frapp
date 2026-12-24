import type { CheckInLinkTarget } from "@repo/validation";

/**
 * A check-in link opened while signed out, kept across the sign-in (#4767).
 *
 * The `(app)` gate sends a signed-out member to sign-in, and once signed in
 * the `(auth)` gate sends them on. Without this they land on home and the
 * scan is lost; with it the `(auth)` gate opens the check-in instead, as the
 * web page keeps it through `redirectTo` and `/join` keeps an invite.
 *
 * Memory only, unlike the remembered invite: a scanned code is accepted for
 * about 90 seconds, so the code itself rarely outlives a sign-in that leaves
 * the app. What is worth keeping is the event, so the member lands on its
 * check-in with Scan code one tap away instead of on home, and a sign-in
 * that takes longer than {@link PENDING_CHECK_IN_MS} has moved on.
 */
export const PENDING_CHECK_IN_MS = 15 * 60 * 1000;

let pending: (CheckInLinkTarget & { at: number }) | null = null;

/** Keep `target` for the sign-in the gate is about to send the member to. */
export function rememberPendingCheckIn(
  target: CheckInLinkTarget,
  now = Date.now(),
): void {
  // The gate renders more than once on its way to sign-in: the same link
  // keeps the time it was first kept, so the window can't keep sliding.
  if (pending?.eventId === target.eventId && pending.token === target.token) {
    return;
  }
  pending = { ...target, at: now };
}

/** The check-in to open once signed in, left in place, or null. */
export function peekPendingCheckIn(now = Date.now()): CheckInLinkTarget | null {
  if (!pending) return null;
  if (now - pending.at > PENDING_CHECK_IN_MS) {
    pending = null;
    return null;
  }
  return { eventId: pending.eventId, token: pending.token };
}

/** Forget it: the check-in screen opened, so it has been delivered. */
export function clearPendingCheckIn(): void {
  pending = null;
}
