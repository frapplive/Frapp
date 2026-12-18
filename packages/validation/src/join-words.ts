/**
 * The join flow's words (Cutover 4.2, #6560), the same on web and the phone:
 * the invite in each of its cases, the ways in, Your room, the front door,
 * the account with no chapter yet, and the "moved in" tile in the chapter's
 * channel. Boards: `M-Join`, `N-InviteStates`, `N-WebDesktop` and the
 * "Jordan joining" lane of `O-Paths` (`spec/ui/reference/onboarding/`).
 *
 * Before sign-in a person is never named in full: the sharer is a first
 * name and an initial ("Marcus H."), as the invite card serves them.
 */

import { firstNameOf } from "./name-parts";
import { MINIMUM_AGE } from "./legal";

/** "Marcus" from "Marcus H.", for the shorter lines (`firstNameOf`). */
function firstWord(name: string): string {
  return firstNameOf(name) ?? name.trim();
}

/** "November 28": the day a link was shared, as the boards write it. */
export function joinShortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-US", { month: "long", day: "numeric" });
}

export const JOIN_WORDS = {
  /** The eyebrow over every invite: "Northfield · State University". */
  eyebrow: (chapter: string, school: string | null | undefined) =>
    school?.trim() ? `${chapter} · ${school.trim()}` : chapter,

  /** A live link someone shared. */
  liveTitle: (sharer: string) => `${firstWord(sharer)} saved you a seat.`,
  /** A live link nobody shared: the chapter's mark speaks. */
  noSharerTitle: "There is a seat for you.",
  /** Already in the chapter, signed in. */
  memberTitle: (first: string | null) =>
    first ? `Your room is here, ${first}.` : "Your room is here.",
  /** Any link that doesn't work. */
  expiredTitle: "This link has expired.",

  /** Under the title: "Marcus H., Treasurer · November 28". */
  sharerLine: (sharer: string, role: string | null, sharedAt: string | null) =>
    [role ? `${sharer}, ${role}` : sharer, sharedAt ? joinShortDate(sharedAt) : ""]
      .filter(Boolean)
      .join(" · "),
  /** A dead link's: "From Marcus H. · sent November 21". */
  expiredSharerLine: (sharer: string, sentAt: string | null) =>
    sentAt ? `From ${sharer} · sent ${joinShortDate(sentAt)}` : `From ${sharer}`,
  /** No sharer: "From Northfield · 47 members". */
  chapterLine: (chapter: string, members: number) =>
    `From ${chapter} · ${members} ${members === 1 ? "member" : "members"}`,
  /** Already a member: "Member since November 30 · Fall 2026 class". */
  memberLine: (joinedAt: string | null, className: string | null) =>
    [
      joinedAt ? `Member since ${joinShortDate(joinedAt)}` : "",
      className ? `${className} class` : "",
    ]
      .filter(Boolean)
      .join(" · "),

  /** Over the ways in: "30 of 47 are home. Your room is by the door." */
  homeLine: (home: number, of: number) =>
    `${home} of ${of} are home. Your room is by the door.`,
  /** Already a member: "31 of 47 are home." */
  homeCount: (home: number, of: number) => `${home} of ${of} are home.`,
  /** Joining months later: "Spring 2027 class · 3 of 5 have moved in". */
  classLine: (name: string, movedIn: number, of: number) =>
    `${name} class · ${movedIn} of ${of} have moved in`,
  /** A dead link: "Your room is still here. Marcus can send a fresh link." */
  expiredLine: (sharer: string | null) =>
    sharer
      ? `Your room is still here. ${firstWord(sharer)} can send a fresh link.`
      : "Your room is still here. Ask for a fresh link.",
  /** A dead link's one white button, which opens Messages with the ask typed. */
  textSharer: (sharer: string | null) =>
    sharer ? `Text ${firstWord(sharer)}` : "Ask for a new link",
  /** What "Text Marcus" types into Messages. */
  askText: (chapter: string) => `Can you send me a new ${chapter} link?`,
  /** A dead link's quiet way on: another link in hand. */
  haveLink: "I have a new link",

  /** The ways in, Apple first (App Store Guideline 4.8). */
  apple: "Continue with Apple",
  google: "Continue with Google",
  email: "Email me a code",
  /**
   * The Terms line under the buttons, in pieces so each app links "Terms" and
   * "Privacy Policy" (Paul, 2026-12-12, card 330: "By continuing, you agree
   * to…"). Pressing a button above it is the acceptance (`joinRedeemBody`).
   * The age tail is kept from the approved line (`termsLine`, #5625, #5627):
   * the acceptance it sends covers the Terms' Eligibility section.
   */
  terms: {
    lead: "By continuing, you agree to Frapp's ",
    terms: "Terms",
    middle: " and ",
    privacy: "Privacy Policy",
    tail: ` and confirm you're ${MINIMUM_AGE} or older.`,
  },
  /** Already a member's one button. */
  open: (chapter: string) => `Open ${chapter}`,
  /** Signed in, on a live link: the one press that joins. */
  join: (chapter: string) => `Join ${chapter}`,
  joining: (chapter: string) => `Joining ${chapter}…`,
  /** A laptop's way to the phone instead (`N-WebDesktop`). */
  phoneInsteadTitle: "On your phone instead",
  phoneInsteadLine: "Scan to open this seat in the app.",
  /** A phone's browser: the app is the only way in (2026-11-21). */
  openInApp: (app: string) => `Open in ${app}`,
  getApp: (app: string) => `Get ${app}`,
  phoneLine: (app: string) =>
    `Your seat opens in ${app}, so you sign in once and land in your chapter.`,

  /** The email code's address, inline under the invite (the rest is `EMAIL_CODE_COPY`). */
  emailLabel: "Email",
  back: "Back",

  /** The link that isn't an invite (404). */
  unknownTitle: "This link doesn't open a seat.",
  unknownLine:
    "Check that you copied the whole link, or ask whoever sent it for a new one.",
  pasteLabel: "Invite link",
  pastePlaceholder: "Paste the link",
  pasteOpen: "Open link",
  pasteWrong: "Paste the whole link you were sent.",

  /** Signed in with no chapter (`N-InviteStates`, the gold outline). */
  noChapterEyebrow: "Frapp",
  noChapterTitle: (first: string | null) =>
    first ? `No room yet, ${first}.` : "No room yet.",
  pasteLink: "Paste a link",
  startChapter: "Start a chapter",
  inviteFrom: (sharer: string | null) =>
    sharer ? `Invite from ${sharer}` : "Invite for your email",
  joinInvite: "Join",
  /**
   * Your school's chapters, after the invites (#7767): "Your school · 38
   * members". Each opens Paste a link, since joining takes an invite.
   */
  schoolChapters: "Your school's chapters",
  schoolChapterLine: (members: number) =>
    `Your school · ${members} ${members === 1 ? "member" : "members"}`,
  askForInvite: "Ask a brother for an invite",
  /** Already in a chapter, here for another (the switcher's Join another chapter). */
  anotherTitle: "Join another chapter.",
  anotherLine: (chapter: string) => `You're in ${chapter}.`,

  /**
   * Your room (`M-Join` 2, `N-WebDesktop`'s Web first run). The room shows
   * your photo with your name and class written under it, so it reads as
   * yours (Paul, 2026-12-18: "how do I know this is my room?").
   */
  roomTitle: "Your room",
  roomLine: "Your photo and name, as the chapter sees them.",
  /**
   * Under your name on the room until an officer sets your class: an invite
   * carries none and a member can't set their own (`N-WebDesktop` note 2).
   */
  classSetBy: "An officer sets your class",
  /**
   * Where your room is in the house, under the drawn house of a yes to a
   * bid (the phone's Welcome home). Your room itself carries no such line
   * (Paul, 2026-12-18: "get rid of the narration").
   */
  roomPlace: (className: string | null) =>
    className
      ? `${className} · ground floor, beside the door`
      : "Ground floor, beside the door",
  addPhoto: "Add a photo",
  changePhoto: "Change photo",
  continue: "Continue",

  /** Where the questions are, for a screen reader: the dashes over each. */
  stepOf: (step: number, of: number) => `Step ${step} of ${of}`,

  /**
   * Notifications, on the phone only (the "Jordan joining" lane of
   * `O-Paths`, 4): the chapter on the lock screen, the OS ask, and Not now.
   */
  notifyTitle: (chapter: string) => `${chapter}, on your lock screen`,
  /**
   * What the board's three notifications stand for. Before anything has
   * been sent there is nothing real to show, so they say what arrives, not
   * a message nobody wrote.
   */
  notifySamples: (chapter: string) =>
    [
      { title: chapter, line: "When someone mentions you in chat" },
      { title: "Chapter meeting", line: "A reminder before events you're going to" },
      { title: "Tasks", line: "When a task is yours, or due soon" },
    ] as const,
  turnOnNotifications: "Turn on notifications",
  /** Notifications were turned off in the phone's settings: the ask can't show. */
  openSettings: "Open Settings",
  notNow: "Not now",

  /** The front door (`M-Join` 4), once per person. */
  doorTitle: (first: string | null) =>
    first ? `You're in, ${first}.` : "You're in.",
  goInside: "Go inside",

  /** The room tile in the chapter's channel (`M-Join` 5). */
  movedIn: (name: string) => `${name} moved in`,
} as const;
