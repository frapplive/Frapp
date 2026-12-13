import { joinShortDate } from "@repo/validation";

/**
 * The bid screen's words that `BID_WORDS` doesn't have yet (Cutover 4.3,
 * #6561). Each is drawn from the picked boards (`M-Bid`, `N-BidStates`, the
 * "Leo bid" lane of `O-Paths`).
 * TODO(#6561): move to BID_WORDS in `@repo/validation`, so web and the phone
 * say them from one place.
 */
export const BID_LOCAL_WORDS = {
  /** Signed in: "You have a bid, Leo." */
  haveBidTitle: (firstName: string | null) =>
    firstName ? `You have a bid, ${firstName}.` : "You have a bid.",
  /** Signed in: "Spring 2027 class · open until February 15". */
  classLine: (className: string | null, expiresAt: string | null) =>
    [
      className ? `${className} class` : "",
      expiresAt ? `open until ${joinShortDate(expiresAt)}` : "",
    ]
      .filter(Boolean)
      .join(" · "),
  /** Signed out: "Dev P., Recruitment chair · open until February 15". */
  extenderLine: (
    extender: string | null,
    role: string | null,
    expiresAt: string | null,
  ) =>
    [
      extender ? (role ? `${extender}, ${role}` : extender) : "",
      expiresAt ? `open until ${joinShortDate(expiresAt)}` : "",
    ]
      .filter(Boolean)
      .join(" · "),
  /** Closed: "Dev P., Recruitment chair", with no date. */
  extenderOnly: (extender: string, role: string | null) =>
    role ? `${extender}, ${role}` : extender,
  /** The plain button in the hold's place under Reduce Motion. */
  accept: "Accept",
  /** What the hold is, for a screen reader: its action accepts. */
  holdHint: "Accepts your bid",
  /**
   * "Ask Dev to reopen" pressed: Frapp has no way to send the ask yet, so it
   * says who can reopen it and shows nobody's contact details.
   */
  askReopenNote: (extender: string | null) =>
    extender
      ? `${extender.split(" ")[0]} can reopen it from the chapter's Recruitment page. Ask them the way you met at rush.`
      : "The chapter's recruitment chair can reopen it from Recruitment. Ask them the way you met at rush.",
  /** Said no: the line that stays. */
  declined: (chapter: string) => `You said no to ${chapter}.`,
  /** A bid answered already, seen again. */
  accepted: (chapter: string) => `You said yes to ${chapter}.`,
  /** `/bid` signed in with nothing waiting. */
  noBidsTitle: "No bids waiting.",
  noBidsLine: "Open the link in your bid email to see it here.",
  /** The link opens no bid (404). */
  unknownTitle: "This bid link doesn't work.",
  /** Wrong account's two ways out. */
  signOut: "Sign in with your rush email",
  /** Paper bid confirm: "Dev P. marked your paper bid · February 10". */
  confirmLine: (recordedBy: string | null, at: string | null) =>
    [
      recordedBy
        ? `${recordedBy} marked your paper bid`
        : "Your paper bid was marked",
      at ? joinShortDate(at) : "",
    ]
      .filter(Boolean)
      .join(" · "),
  /** After "That wasn't me". */
  disowned: (chapter: string) =>
    `Thanks. ${chapter}'s recruitment chair will see it wasn't you.`,
  /** After "Yes, I accepted": the seat waits for the sign-in. */
  confirmedLine: "Your room is saved. Sign in with your rush email to move in.",
  /** A confirm link with nothing to confirm. */
  confirmClosed: "There is nothing to confirm on this link any more.",
  /** The # Rush card's two lines: "Leo Park said yes", "Spring 2027 · 3 of 5". */
  saidYes: (name: string) => `${name} said yes`,
  classCount: (className: string | null, yes: number, of: number) =>
    [className ?? "", of > 0 ? `${yes} of ${of}` : ""]
      .filter(Boolean)
      .join(" · "),
  /** The # Rush card, for a screen reader. */
  rushCardLabel: (line: string) => `${line}. Say welcome`,
} as const;
