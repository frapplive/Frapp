/**
 * Addresses Frapp holds that a person can't be written to at. `users.email`
 * is what sign-in gave: with Apple's Hide My Email that is a relay which
 * refuses mail from anyone but its own app, and an Apple sign-in that sent no
 * address at all gets a placeholder (`users.email` is never null).
 */
const APPLE_RELAY_HOST = "privaterelay.appleid.com";
export const PLACEHOLDER_EMAIL_HOST = "users.invalid";

/** The part after the last `@`, in lower case; empty without one. */
function emailHost(email: string | null | undefined): string {
  const address = email?.trim() ?? "";
  const at = address.lastIndexOf("@");
  return at < 0 ? "" : address.slice(at + 1).toLowerCase();
}

/** Apple's Hide My Email (#5775): the address is a relay Apple made up. */
export function isApplePrivateRelay(email: string | null | undefined): boolean {
  return emailHost(email) === APPLE_RELAY_HOST;
}

/** The stand-in `AuthService` stores for a sign-in that gave no address. */
export function isPlaceholderEmail(email: string | null | undefined): boolean {
  return emailHost(email) === PLACEHOLDER_EMAIL_HOST;
}

/** `ok`: can be written to. `hidden`: Apple's relay. `none`: no address. */
export type EmailReach = "ok" | "hidden" | "none";

export function emailReach(email: string | null | undefined): EmailReach {
  if (isApplePrivateRelay(email)) return "hidden";
  return emailHost(email) === "" || isPlaceholderEmail(email) ? "none" : "ok";
}

/** What stands in for an address Apple's Hide My Email keeps. */
export const HIDDEN_BY_APPLE = "Hidden by Apple";

/** The address, trimmed, where a person can be written to at it; else `null`. */
export function writableEmail(email: string | null | undefined): string | null {
  return emailReach(email) === "ok" ? (email?.trim() ?? null) : null;
}
