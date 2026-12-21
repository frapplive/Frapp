/**
 * The words of the two sections over the channel list (#8304, #8301), read
 * by the phone's Chat tab and web's sidebar: Now, or Up next while nothing
 * is on, and Needs you. They name things and say when; they never tell the
 * member what to do with a row.
 *
 * `spec/behavior/activity.md` § Needs you on Channels.
 */

/**
 * The first segment of the React Query key Needs you is cached under
 * (`useNeedsYouRead` in `@repo/hooks`). Chat-core invalidates it when the
 * member answers a card, so the card's row leaves at once.
 */
export const NEEDS_YOU_QUERY_ROOT = "needs-you";

/** What a card in chat asks for, by its kind. */
export const NEEDS_YOU_ASK_NAMES = {
  poll: "Poll",
  signup: "Sign-up",
  headcount: "Headcount",
  form: "Form",
} as const;

export type NeedsYouAskKind = keyof typeof NEEDS_YOU_ASK_NAMES;

export const CHANNELS_HOME_WORDS = {
  upNext: "Up next",
  now: "Now",
  needsYou: "Needs you",
  /** The green half of an event that is on: "Until 8:30 PM". */
  until: (clock: string) => `Until ${clock}`,
  /** The member's own mark on it, once it is taken. */
  checkedIn: (clock: string | null) =>
    clock ? `Checked in ${clock}` : "Checked in",
  /** Said of web's folded channel list while something is on. */
  eventOn: "event on now",
  /** "Poll in social", "Sign-up in a direct message". */
  askIn: (kind: NeedsYouAskKind, place: string) =>
    `${NEEDS_YOU_ASK_NAMES[kind]} in ${place}`,
  directMessage: "a direct message",
  closes: (day: string) => `closes ${day}`,
  reminder: "Reminder",
  /** Whose message, and where: "Jordan Park in exec". */
  whoIn: (who: string, place: string) => `${who} in ${place}`,
  showMore: (count: number) => `Show ${count} more`,
  showLess: "Show less",
  /** Reminders still to come, on one quiet line. */
  remindersSet: (count: number) =>
    count === 1 ? "1 reminder set" : `${count} reminders set`,
  /** A poll, sign-up or form's menu. */
  open: "Open",
  hide: "Hide",
  hidden: "Hidden",
  /** A reminder's menu. */
  openMessage: "Open message",
  remindLater: "Remind me later",
  done: "Done",
  /** The tick on a due reminder and the X on one to come, spoken in full. */
  doneWith: (title: string) => `Done: ${title}`,
  clearReminder: "Clear reminder",
  clearReminderOf: (title: string) => `Clear reminder: ${title}`,
  failed: "Couldn't save that. Try again.",
} as const;
