/**
 * Back on a new phone or browser (Cutover 4.6, #6564), the same on web and
 * the phone: Welcome back with what came with you, the long-away variant,
 * the "Signed in on this iPhone" card in the first channel, and "Your
 * chapters" at sign-in for a member of several. Boards: `M-Phone`,
 * `N-PhoneStates` and the "Jordan, new phone" lane of `O-Paths`
 * (`spec/ui/reference/onboarding/`).
 */

import { firstNameOf } from "./name-parts";

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** What came with the member to the new phone or browser. */
export type CameWithYou =
  | "profile"
  | "photo-less-profile"
  | "channels"
  | "settings";

const CAME: Record<CameWithYou, string> = {
  profile: "Your name and photo",
  "photo-less-profile": "Your name",
  channels: "Your channels",
  settings: "Your settings",
};

export const WELCOME_BACK_WORDS = {
  /** "Welcome back, Jordan." */
  title: (name: string | null | undefined) => {
    const first = firstNameOf(name);
    return first ? `Welcome back, ${first}.` : "Welcome back.";
  },
  /**
   * What came with the member, as one sentence over Continue (`whatCameWithYou`
   * in `@repo/hooks`): "Your name and photo, your channels and your settings
   * came with you." They were three chips until Paul, 2026-12-18 ("Why are
   * there 3 lil pills at the bottom"): they read as buttons that did nothing.
   */
  cameWithYou: (came: readonly CameWithYou[]) => {
    const parts = came.map((thing, index) =>
      index === 0 ? CAME[thing] : CAME[thing].replace(/^Your/, "your"),
    );
    if (parts.length === 0) return null;
    const list =
      parts.length === 1
        ? parts[0]
        : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
    return `${list} came with you.`;
  },
  /** Welcome back's one button: on to Notifications, or the channel. */
  next: "Continue",

  /** "41 days away · 4 new faces in the house". */
  awayLine: (days: number, newFaces: number) =>
    newFaces > 0
      ? `${plural(days, "day", "days")} away · ${plural(newFaces, "new face", "new faces")} in the house`
      : `${plural(days, "day", "days")} away`,
  /** The long-away card's rows: the count is drawn on its own, large. */
  announcements: (count: number) =>
    count === 1 ? "announcement" : "announcements",
  latest: (title: string) => `Latest: ${title}`,
  events: (count: number) =>
    count === 1 ? "event this week" : "events this week",
  tasks: (count: number) => (count === 1 ? "task for you" : "tasks for you"),
  /** For a screen reader, the card as one sentence. */
  missedLabel: "While you were away",
  catchUp: "Catch me up",
  skip: "Go to Messages",
} as const;

export const SIGNED_IN_CARD_WORDS = {
  /** "Signed in on this iPhone 17", from the devices list's own label. */
  phoneTitle: (label: string | null | undefined) => {
    const named = label?.trim();
    return named && named !== "Unknown device"
      ? `Signed in on this ${named}`
      : "Signed in on this phone";
  },
  browserTitle: "Signed in on this browser",
  /** "Your iPhone 13 is still signed in." */
  stillSignedIn: (label: string) => `Your ${label} is still signed in.`,
  /** The card with no other phone to name. */
  plain: "Your messages, channels and settings are here.",
  signOut: "Sign it out",
  signedOut: (label: string) => `Your ${label} is signed out.`,
  signOutFailed: "That didn't sign it out. Try again.",
  dismiss: "Dismiss",
} as const;

export const CHAPTER_STREET_WORDS = {
  eyebrow: "Your chapters",
  /** "Where to, Jordan?" */
  title: (name: string | null | undefined) => {
    const first = firstNameOf(name);
    return first ? `Where to, ${first}?` : "Where to?";
  },
  members: (count: number) => plural(count, "member", "members"),
  /** "12 new": unread across the chapter's channels. */
  unread: (count: number) => `${count} new`,
  open: (chapter: string) => `Open ${chapter}`,
  another: "Join another chapter",
} as const;
