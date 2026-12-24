/**
 * Over the composer of a member who has just signed in on a phone or a browser
 * (`chat/signed-in-card.tsx` in both apps): their other phone is still signed
 * in, and on the phone, notifications are off.
 */

/** "iPhone 13", from the devices list, or null when it couldn't tell. */
function named(label: string | null | undefined): string | null {
  const name = label?.trim();
  return name && name !== "Unknown device" ? name : null;
}

export const SIGNED_IN_CARD_WORDS = {
  label: "Just signed in",
  stillSignedIn: (label: string | null | undefined) =>
    `Your ${named(label) ?? "other phone"} is still signed in`,
  signOut: "Sign it out",
  signedOut: (label: string | null | undefined) =>
    `Your ${named(label) ?? "other phone"} is signed out.`,
  signOutFailed: "That didn't sign it out.",
  notificationsOff: "Notifications are off on this phone",
  turnOn: "Turn on",
  openSettings: "Open Settings",
  dismiss: "Dismiss",
} as const;
