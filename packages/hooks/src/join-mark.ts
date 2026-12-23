/**
 * What a sign-in started from an invite goes on to do once it is back
 * (#5625): `join` the chapter, or `ask` the sender for a new link. Each app
 * keeps it as a mark beside the invite, in its own store
 * (`apps/web/lib/auth/join-visit.ts`,
 * `apps/mobile/lib/onboarding/invite-token.ts`).
 */
export type JoinThen = "join" | "ask";

/**
 * How long a tap on a way in stays good for: a sign-in round trip, not a
 * day. An abandoned sign-in leaves its mark behind; past this, signing in
 * some other way shows the card instead of joining on its own.
 */
export const JOIN_MARK_MS = 30 * 60 * 1000;

/** A kept or typed `then`, or null for anything else. */
export function joinThenOf(value: unknown): JoinThen | null {
  return value === "join" || value === "ask" ? value : null;
}
