/**
 * The words and the marks of three of User's pages in the new Settings
 * (3F3, #7445; R15Settings): Linked apps, your Frapp Intelligence page and
 * Account. Web draws them in `apps/web/frapp/settings/` and the phone in
 * `apps/mobile/frapp/settings/`, the same rows in the same order under these
 * words, so the two never say different things.
 *
 * What each linked-app row's state is stays in `linked-apps.ts`, which
 * today's pages read too; the moved copy below (`GOOGLE_CALENDAR_WEB`,
 * `CALENDAR_LINK_COPY`, `GOOGLE_CALENDAR_CONNECT_COPY`,
 * `DISCORD_LINK_FAILURE_COPY`) is what today's web and phone rows said in
 * their own files, now said once for both trees.
 */

import { CONTACT_EMAILS_MAX, DELETE_ACCOUNT_WORDS } from "@repo/validation";

/** Google Calendar on the web, which Open Google Calendar opens. */
export const GOOGLE_CALENDAR_WEB = "https://calendar.google.com/calendar/r";

/** What connecting and disconnecting Google Calendar says, both trees and both apps. */
export const GOOGLE_CALENDAR_CONNECT_COPY = {
  connectedTitle: "Google Calendar connected",
  /** Web's line under it. */
  connectedLine: "Your events show up there within a minute.",
  /** The phone's line under it, which also carries your tasks. */
  connectedLinePhone:
    "Your chapter's events and your tasks show up there within a minute.",
  notConnectedTitle: "Google Calendar wasn't connected",
  openFailed: "Couldn't open Google.",
  disconnected: "Google Calendar disconnected.",
  disconnectFailed: "Couldn't disconnect.",
} as const;

/**
 * The private calendar link's words (`spec/behavior/events.md` § Calendar
 * subscription): copying it, the apps it opens in, and making a new one.
 */
export const CALENDAR_LINK_COPY = {
  resetTitle: "Reset your calendar link?",
  resetLine: "Your current link stops working.",
  resetConfirm: "Reset link",
  resetDone: "Link reset. Subscribe again to keep your calendar.",
  resetFailed: "Couldn't reset your link.",
  loadFailed: "Couldn't get your link. Try again in a moment",
} as const;

/** Unlink Discord asks first, on web and the phone alike. */
export const DISCORD_UNLINK_COPY = {
  title: "Unlink Discord?",
  line: "Your imported messages go back to your Discord name.",
  confirm: "Unlink",
} as const;

/** What a failed Discord link or unlink says when the server says nothing better. */
export const DISCORD_LINK_FAILURE_COPY = {
  confirm: "Couldn't link your Discord account.",
  start: "Couldn't start linking your Discord account.",
  unlink: "Couldn't unlink your Discord account.",
} as const;

/** Settings › Linked apps in the new look (R15Settings). */
export const LINKED_APPS_WORDS = {
  googleCalendar: "Google Calendar",
  calendarApps: "Calendar apps",
  calendarAppsLine: "Apple Calendar and others, by link",
  discord: "Discord",
  connect: "Connect",
  reconnect: "Reconnect",
  linking: "Linking…",
  copyLink: "Copy link",
  /**
   * An expired Google sign-in (R15Settings, Coda's "Sign in again"). The
   * status read carries no date it ended, so the row says only that it did.
   */
  ended: "Sign-in ended",
  openGoogleCalendar: "Open Google Calendar",
  disconnect: "Disconnect",
  unlink: "Unlink",
  addApple: "Add to Apple Calendar",
  addOutlook: "Add to Outlook.com",
  addOutlookWork: "Add to Outlook for school or work",
  /** The ⋯'s Reset link, as the board words it. */
  newLink: "Make a new link",
  googleLoadFailed: "Couldn't load your Google Calendar connection",
  discordLoadFailed: "Couldn't load your Discord link",
  more: (name: string) => `More for ${name}`,
} as const;

/** Settings › Account in the new look (R15Settings). */
export const ACCOUNT_PAGE_WORDS = {
  signIn: "Sign in",
  session: "Session",
  signOut: "Sign out",
  /** Today's words for it, which are Paul's to change (`legal.ts`). */
  deleteAccount: DELETE_ACCOUNT_WORDS.action,
  signInLoadFailed: "Couldn't load how you sign in",
  /** The emails you share, one of them preferred (#8944). */
  contactEmails: "Contact emails",
  contactEmailNone: "None yet",
  contactEmailAdd: "Add email",
  /** Add email's hover word at the most there can be. */
  contactEmailsFull: `${CONTACT_EMAILS_MAX} emails added`,
  contactEmailPreferred: "Preferred",
  contactEmailPrefer: "Make preferred",
  contactEmailRemove: "Remove",
  contactEmailField: "Email",
  contactEmailPlaceholder: "you@example.com",
  contactEmailSendCode: "Send code",
  contactEmailConfirm: "Confirm",
  contactEmailSaved: "Email added",
  contactEmailRemoveTitle: "Remove this email?",
  contactEmailRemoved: "Email removed",
  contactEmailSendFailed: "Couldn't send the code",
  contactEmailConfirmFailed: "Couldn't check the code",
  contactEmailPreferFailed: "Couldn't change the preferred email",
  contactEmailRemoveFailed: "Couldn't remove the email",
  contactEmailsLoadFailed: "Couldn't load your emails",
  /** The ⋯ beside a sign-in method or an email. */
  more: (label: string) => `More for ${label}`,
} as const;

/** Your Frapp Intelligence page in the new look (R15Settings). */
export const INTELLIGENCE_PAGE_WORDS = {
  /**
   * The red row (Paul, November 30, 2:56 PM on R15Settings: "Yes, one row
   * in their settings"). Its confirm follows Ask's "Delete this
   * thread?", as the board's note says.
   */
  deleteHistory: "Delete your threads",
  deleteHistoryTitle: "Delete your threads?",
  /**
   * `DELETE /v1/ai/ask/conversations` deletes the chats kept in the chapter
   * the member acts in (#7364), so the line names the chapter's.
   */
  deleteHistoryLine: (chapter: string | null | undefined) =>
    `Every thread you've had with Frapp in ${chapter || "this chapter"} is deleted. This can't be undone.`,
  deleteHistoryConfirm: "Delete",
  deleted: (count: number) =>
    count === 0
      ? "You had no threads"
      : `Deleted ${count} ${count === 1 ? "thread" : "threads"}`,
  deleteFailed: "Couldn't delete your threads.",
  /** The officer's door to the chapter's switches. */
  chapterRow: "What the chapter has on",
  chapterValue: (on: number, of: number) => `${on} of ${of}`,
  /** How many are on, when that couldn't be read. */
  chapterValueUnknown: "—",
} as const;
