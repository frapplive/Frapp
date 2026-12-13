import { joinShortDate } from "@repo/validation";

/**
 * The bid page's words that `BID_WORDS` doesn't have yet (Cutover 4.3,
 * #6561). Every one is a line the boards draw or a state they imply.
 *
 * TODO(#6561): move to BID_WORDS in `@repo/validation`, so the phone's bid
 * screen says the same.
 */
export const BID_PAGE_WORDS = {
  /** Signed in: "You have a bid, Leo." (`M-Bid` 2). */
  haveBid: (firstName: string | null) =>
    firstName ? `You have a bid, ${firstName}.` : "You have a bid.",
  /** "Dev P., Recruitment chair · open until February 15". */
  extendedLine: (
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
  /** "Spring 2027 class · open until February 15". */
  classLine: (className: string | null, expiresAt: string | null) =>
    [
      className ? `${className} class` : "",
      expiresAt ? `open until ${joinShortDate(expiresAt)}` : "",
    ]
      .filter(Boolean)
      .join(" · "),
  /** A closed bid with no date to name. */
  closed: "This bid closed.",
  /** After saying no, or on a link already answered no. */
  saidNo: (chapter: string) => `You said no to ${chapter}.`,
  saidNoLine: "Your answer went to the chapter.",
  /** Already yes, on a second visit. */
  open: (chapter: string) => `Open ${chapter}`,
  /**
   * "Ask Dev to reopen", pressed: no message goes anywhere yet (the API has
   * no ask for a closed bid), so it says who can and how, and nothing more.
   */
  askReopenHint: (extender: string | null) =>
    extender
      ? `${extender} can reopen it from Recruitment. Let them know you'd still like it.`
      : "The chapter can reopen it from Recruitment. Let them know you'd still like it.",
  /** The bid link with no token, signed out. */
  signInTitle: "Open your bid",
  /** Signed in with no open bid for this account's email. */
  noneTitle: "No open bids",
  noneLine: (email: string | null) =>
    email
      ? `There are no open bids for ${email}. A bid goes to the email you gave at rush.`
      : "There are no open bids for this account. A bid goes to the email you gave at rush.",
  /** Wrong account's ways out. */
  signInRush: "Sign in with your rush email",
  /** The link opens no bid (404). */
  goneTitle: "This bid link doesn't work",
  goneLine:
    "Open the newest email from the chapter, or ask them to send it again.",
  /** Your other open bids, when the account has more than one. */
  otherBids: "Your other bids",
  /** Why the yes didn't land. */
  acceptFailed: "Couldn't accept. Try again in a moment.",
  declineFailed: "Couldn't send your answer. Try again in a moment.",
  offline: "You're offline. Reconnect, then try again.",
} as const;

/**
 * The paper bid's confirm page's words beyond `BID_WORDS` (`N-BidStates`,
 * "Paper bid, confirm it").
 *
 * TODO(#6561): move to BID_WORDS.
 */
export const PAPER_BID_WORDS = {
  /** "Dev Patel marked your paper bid · February 10". */
  markedBy: (recordedBy: string | null, at: string | null) =>
    [
      recordedBy
        ? `${recordedBy} marked your paper bid`
        : "Your paper bid was marked accepted",
      at ? joinShortDate(at) : "",
    ]
      .filter(Boolean)
      .join(" · "),
  /** After Yes: the seat waits for the email the chair wrote down. */
  yesTitle: "Your room is waiting.",
  yesLine: "Sign in with the email you gave at rush to move in.",
  signedInGoOn: "Move in",
  /** After That wasn't me. */
  disownedTitle: "Thanks for telling us.",
  disownedLine: (chapter: string) =>
    `${chapter} will see that this wasn't you. Nothing was accepted.`,
  disownFailed: "Couldn't send that. Try again in a moment.",
} as const;
