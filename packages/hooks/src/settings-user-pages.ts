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
  copied:
    "Link copied. Paste it where your calendar app adds a calendar by URL.",
  copyFailedTitle: "Copy failed",
  copyFailedLine: "Try again, or add it to a calendar app instead.",
  resetTitle: "Reset your calendar link?",
  resetLine:
    "Calendars using your current link will go empty at their next update. Subscribe again with the new link afterwards.",
  resetConfirm: "Reset link",
  resetDone: "Link reset. Subscribe again to keep your calendar.",
  resetFailed: "Couldn't reset your link.",
  loadFailed: "Couldn't get your link. Try again in a moment",
} as const;

/** Unlink Discord asks first, on web and the phone alike. */
export const DISCORD_UNLINK_COPY = {
  title: "Unlink Discord?",
  line: "Your imported Discord messages go back to showing your Discord name. You can link again any time.",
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
  contactEmailNeeded: "Email needed",
  contactEmailSendCode: "Send code",
  contactEmailCode: "6-digit code",
  contactEmailCodeNeeded: "Code needed",
  contactEmailConfirm: "Confirm",
  contactEmailResend: "Send a new code",
  contactEmailAnother: "Use another email",
  contactEmailSaved: "Email added",
  contactEmailRemoveTitle: "Remove this email?",
  /** Send code's hover word while the last code is too recent. */
  contactEmailWait: "Wait to resend",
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
} as const;

/**
 * The marks of the outside accounts the two pages list, and of the one outside
 * site an answer's links name. Trademarks, drawn in
 * their owners' colours, never theme tokens (`iconography.md` §3); Apple's
 * takes the text's colour. Path data only, so web's SVG and the phone's
 * react-native-svg draw the same artwork.
 */
export const BRAND_MARKS = {
  google: {
    viewBox: "0 0 48 48",
    paths: [
      {
        fill: "#EA4335",
        d: "M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z",
      },
      {
        fill: "#4285F4",
        d: "M46.98 24.55c0-1.57-.15-3.09-.43-4.55H24v8.51h12.8c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.14z",
      },
      {
        fill: "#FBBC05",
        d: "M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z",
      },
      {
        fill: "#34A853",
        d: "M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z",
      },
    ],
  },
  apple: {
    viewBox: "0 0 24 24",
    paths: [
      {
        fill: null,
        d: "M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.333-4.401-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.794-.688 3.56-1.701",
      },
    ],
  },
  discord: {
    viewBox: "0 0 24 24",
    paths: [
      {
        fill: "#5865F2",
        d: "M20.317 4.37a19.79 19.79 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.211.375-.445.865-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.74 19.74 0 0 0 3.677 4.37a.07.07 0 0 0-.032.028C.533 9.046-.32 13.58.099 18.058a.082.082 0 0 0 .031.056 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.042-.106 13.1 13.1 0 0 1-1.872-.892.077.077 0 0 1-.008-.128c.126-.094.252-.192.372-.291a.074.074 0 0 1 .078-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.009c.12.099.246.198.373.292a.077.077 0 0 1-.007.128 12.3 12.3 0 0 1-1.873.891.077.077 0 0 0-.041.107c.36.698.772 1.363 1.225 1.993a.076.076 0 0 0 .084.029 19.84 19.84 0 0 0 6.002-3.03.077.077 0 0 0 .032-.055c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.029ZM8.02 15.331c-1.182 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418Zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418Z",
      },
    ],
  },
  /** A Drive file's link in a Frapp Intelligence answer (#8555). */
  googleDrive: {
    viewBox: "0 -4.65 87.3 87.3",
    paths: [
      {
        fill: "#0066DA",
        d: "m6.6 66.85 3.85 6.65c.8 1.4 1.95 2.5 3.3 3.3l13.75-23.8h-27.5c0 1.55.4 3.1 1.2 4.5z",
      },
      {
        fill: "#00AC47",
        d: "m43.65 25-13.75-23.8c-1.35.8-2.5 1.9-3.3 3.3l-25.4 44a9.06 9.06 0 0 0 -1.2 4.5h27.5z",
      },
      {
        fill: "#EA4335",
        d: "m73.55 76.8c1.35-.8 2.5-1.9 3.3-3.3l1.6-2.75 7.65-13.25c.8-1.4 1.2-2.95 1.2-4.5h-27.502l5.852 11.5z",
      },
      {
        fill: "#00832D",
        d: "m43.65 25 13.75-23.8c-1.35-.8-2.9-1.2-4.5-1.2h-18.5c-1.6 0-3.15.45-4.5 1.2z",
      },
      {
        fill: "#2684FC",
        d: "m59.8 53h-32.3l-13.75 23.8c1.35.8 2.9 1.2 4.5 1.2h50.8c1.6 0 3.15-.45 4.5-1.2z",
      },
      {
        fill: "#FFBA00",
        d: "m73.4 26.5-12.7-22c-.8-1.4-1.95-2.5-3.3-3.3l-13.75 23.8 16.15 28h27.45c0-1.55-.4-3.1-1.2-4.5z",
      },
    ],
  },
} as const satisfies Record<
  string,
  { viewBox: string; paths: readonly { fill: string | null; d: string }[] }
>;

export type BrandMarkName = keyof typeof BRAND_MARKS;
