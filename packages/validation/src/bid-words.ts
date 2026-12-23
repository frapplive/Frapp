/**
 * A yes to a bid, in the house (Cutover 4.3, #6561): the words the bid email,
 * the bid page (web and the phone), the paper-bid confirm, bid night and the
 * # Rush card share. `spec/behavior/ifc-recruitment.md` § Bids owns the
 * behavior; these are its words.
 *
 * Prospect-facing, so they say "bid" and the chapter's name, never the
 * chapter's own word for recruitment (`ifc-recruitment.md` § Words used
 * here). Before sign-in a member is never named in full: the extender is a
 * first name.
 */

import { firstNameOf } from "./name-parts";
import { joinShortDate } from "./join-words";

/**
 * The bid email's footer: "This bid comes from the members of Northfield."
 * Paul picked the sentence on 2026-12-13 (plan 365) with "brothers", and on
 * 2026-12-22 asked for no wording that assumes a fraternity (#8818). Nothing
 * asks for a reply: a prospect texts the member who gave the bid (Paul,
 * 2026-12-14).
 */
export function bidEmailFooter(chapter: string): string {
  return `This bid comes from the members of ${chapter}.`;
}

/**
 * The pinned "Your first week" message in a class's own channel, in Paul's
 * words (picked 2026-12-13, plan 365).
 */
export const FIRST_WEEK_MESSAGE =
  "Welcome home. This week: add a photo, meet your new member educator, and come to chapter. Ask anything here.";

/** The path a bid link opens, its token in the fragment (`/bid#<token>`). */
export const BID_PATH = "/bid";

/**
 * The paper bid's confirm link on the web, its token in the fragment
 * (`/recruitment/confirm#<token>`): the email a chair's paper bid sends.
 */
export const BID_CONFIRM_PATH = "/recruitment/confirm";

/**
 * A class's own chat channel name, as channel names are written: lower
 * case, words joined by hyphens ("Spring 2027" → "spring-2027"). The API
 * names the channel it makes on a class's first yes with this
 * (`bid-welcome.service.ts`), and the clients find that channel by it when
 * a yes carries no channel id.
 */
export function classChannelName(className: string): string {
  const slug = className
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 100);
  return slug || "new-class";
}

/** "February 10, 9:14 PM", in this device's time; "" for a bad date. */
function dayAndTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const time = date.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
  return `${joinShortDate(iso)}, ${time}`;
}

/** "Dev Patel, Recruitment chair", or the name alone. */
function withRole(name: string, role: string | null): string {
  return role ? `${name}, ${role}` : name;
}

/** "Leo" from "Leo Park", or the name as given when it has one word. */
function first(name: string): string {
  return firstNameOf(name) ?? name.trim();
}

/**
 * A rush email as the bid page shows it before sign-in: the first letter,
 * bullets, and the whole domain ("l•••@state.edu"), so the prospect knows
 * which inbox to sign in with and nobody else learns the address. Null for
 * no address.
 */
export function maskRushEmail(email: string | null | undefined): string | null {
  const clean = email?.trim().toLowerCase();
  if (!clean) return null;
  const at = clean.lastIndexOf("@");
  if (at <= 0) return null;
  const local = clean.slice(0, at);
  return `${Array.from(local)[0]}•••${clean.slice(at)}`;
}

export const BID_WORDS = {
  /** The bid email's subject: "Northfield is offering you a bid". */
  emailSubject: (chapter: string) => `${chapter} is offering you a bid`,
  /**
   * The email's line: "Leo, the people you met at Northfield saved you a room
   * in the Spring 2027 class." Without a class: "…saved you a room."; with no
   * chapter name to say, "the people you met". Never "brothers" or "rush": a
   * sorority and a co-ed chapter send this email too (#8818).
   */
  emailLine: (
    firstName: string | null,
    chapter: string | null,
    className: string | null,
  ) =>
    `${firstName ? `${firstName}, the` : "The"} people you met${chapter ? ` at ${chapter}` : ""} saved you a room${className ? ` in the ${className} class` : ""}.`,
  /** The email's one button, and the bid page's eyebrow action. */
  openBid: "Open your bid",
  /**
   * The words for the bid email's picture of the house, for a mail app
   * that shows no images and for a screen reader (#6566): "Northfield's
   * house: 30 of 47 are home, and a room waiting for you in the Spring 2027
   * class."
   */
  emailHouseAlt: (
    chapter: string,
    { home, total }: { home: number; total: number },
    className: string | null,
  ) =>
    `${chapter}'s house: ${home} of ${total} are home, and a room waiting for you${className ? ` in the ${className} class` : ""}.`,
  /** Under the button: "Open until December 20 · Dev". */
  openUntil: (expiresAt: string | null, extender: string | null) =>
    [
      expiresAt ? `Open until ${joinShortDate(expiresAt)}` : "",
      extender ? first(extender) : "",
    ]
      .filter(Boolean)
      .join(" · "),

  /** The bid page's title: "Leo, your room is ready." */
  readyTitle: (firstName: string | null) =>
    firstName ? `${firstName}, your room is ready.` : "Your room is ready.",
  /**
   * Signed out: "Sign in with l•••@state.edu". The chapter's word for
   * recruitment is never said to a prospect, so its email for them is "the
   * email the chapter has for you" (the form's, or one an officer typed).
   */
  signInWith: (masked: string | null) =>
    masked
      ? `Sign in with ${masked}`
      : "Sign in with the email the chapter has for you",
  /** Signed in: "You have a bid, Leo." (`M-Bid` 2). */
  haveBid: (firstName: string | null) =>
    firstName ? `You have a bid, ${firstName}.` : "You have a bid.",
  /**
   * Who extended it: "Dev Patel, Recruitment chair · open until February
   * 15", or with no date (a closed bid) "Dev Patel, Recruitment chair".
   */
  extendedLine: (
    extender: string | null,
    role: string | null,
    expiresAt: string | null,
  ) =>
    [
      extender ? withRole(extender, role) : "",
      expiresAt ? `open until ${joinShortDate(expiresAt)}` : "",
    ]
      .filter(Boolean)
      .join(" · "),
  /** Signed in: "Spring 2027 class · open until February 15". */
  classLine: (className: string | null, expiresAt: string | null) =>
    [
      className ? `${className} class` : "",
      expiresAt ? `open until ${joinShortDate(expiresAt)}` : "",
    ]
      .filter(Boolean)
      .join(" · "),
  /** The long press that accepts. */
  holdToAccept: "Hold to accept",
  /** The plain button in the hold's place under Reduce Motion. */
  accept: "Accept",
  /** What the hold does, for a screen reader. */
  holdHint: "Accepts your bid",
  /** Under it, the one-acceptance rule. */
  oneYes: "One yes: accepting ends your other bids this season.",
  /** The quiet way out. */
  sayNo: "Say no",
  sayNoTitle: (chapter: string) => `Say no to ${chapter}?`,
  sayNoLine: (extender: string | null) =>
    extender
      ? `${first(extender)} will see your answer. A note is up to you.`
      : "The chapter will see your answer. A note is up to you.",
  noteLabel: (extender: string | null) =>
    extender ? `Note to ${first(extender)} (optional)` : "Note (optional)",
  keepOpen: "Keep it open",

  /** The paper bid's confirm page. */
  confirmTitle: "Is this you saying yes?",
  confirmYes: "Yes, I accepted",
  disown: "That wasn't me",
  /** "Dev Patel marked your paper bid · February 10, 9:14 PM". */
  markedBy: (recordedBy: string | null, at: string | null) =>
    [
      recordedBy
        ? `${recordedBy} marked your paper bid`
        : "Your paper bid was marked accepted",
      at ? dayAndTime(at) : "",
    ]
      .filter(Boolean)
      .join(" · "),
  /** After Yes: the seat waits for the email the chair wrote down. */
  confirmedTitle: "Your room is waiting.",
  confirmedLine: (masked: string | null) =>
    `To move in, sign in with ${masked ?? "the email the chapter has for you"}.`,
  moveIn: "Move in",
  /** After That wasn't me. */
  disownedTitle: "Thanks for telling us.",
  disownedLine: (chapter: string) =>
    `${chapter} will see that this wasn't you. Nothing was accepted.`,
  disownFailed: "Couldn't send that.",
  /**
   * The chair's side (#6561): a recorded yes the prospect disowned, as a
   * quiet line on the prospect's bid ("Leo said it wasn't them"), and the
   * note a prospect left with their no, which only `rush:manage` reads.
   */
  disownedFlag: (name: string) => `${first(name)} said it wasn't them`,
  declineNote: (note: string) => `Their note: “${note.trim()}”`,
  /** A confirm link with nothing left to confirm. */
  confirmClosed: "There is nothing to confirm on this link any more.",

  /** A closed bid. */
  closedOn: (date: string) => `This bid closed on ${joinShortDate(date)}.`,
  closedLine: (extender: string | null) =>
    extender
      ? `Your room is still here. ${first(extender)} can reopen it.`
      : "Your room is still here. The chapter can reopen it.",
  /** A closed bid with no date to name. */
  closed: "This bid closed.",
  /** Its one button (plan 365, default 4: replaces "Text Dev"). */
  askReopen: (extender: string | null) =>
    extender ? `Ask ${first(extender)} to reopen` : "Ask the chapter to reopen",
  /**
   * "Ask Dev to reopen", pressed: Frapp has no way to send the ask yet, so
   * it says who can reopen it and shows nobody's contact details.
   */
  askReopenHint: (extender: string | null) =>
    extender
      ? `${first(extender)} can reopen it. Ask them directly.`
      : "The chapter can reopen it. Ask a member you know there.",

  /** After saying no, or a link already answered no. */
  saidNo: (chapter: string) => `You said no to ${chapter}.`,
  saidNoLine: "Your answer went to the chapter.",
  /** A bid answered yes, seen again. */
  saidYesTo: (chapter: string) => `You said yes to ${chapter}.`,
  /** Already yes, on a second visit, signed in. */
  openChapter: (chapter: string) => `Open ${chapter}`,
  /** `/bid` signed in with nothing waiting for this account's email. */
  noneTitle: "No open bids",
  noneLine: (email: string | null) =>
    email
      ? `There are no open bids for ${email}. A bid goes to the email the chapter has for you.`
      : "There are no open bids for this account. A bid goes to the email the chapter has for you.",
  /** Your other open bids, when the account has more than one. */
  otherBids: "Your other bids",
  /** The link opens no bid (the API's 404 says the same). */
  goneTitle: "This bid link doesn't work",
  goneLine:
    "Open the newest email from the chapter, or ask them to send it again.",
  /** Wrong account's way out. */
  signInRush: "Sign in with another email",
  acceptFailed: "Couldn't accept.",
  declineFailed: "Couldn't send your answer.",

  /** Signed in as someone other than the bid's rush email. */
  wrongAccountTitle: "Wrong account",
  wrongAccountLine: (masked: string | null) =>
    masked
      ? `This bid is for ${masked}. Sign in with that email, or ask the chapter to send it to this one.`
      : "This bid is for another email. Sign in with that one, or ask the chapter to send it to this one.",

  /** Joined: "Welcome home, Leo." */
  welcomeHome: (name: string | null) =>
    name ? `Welcome home, ${first(name)}.` : "Welcome home.",
  /** "4 of 12 in Spring 2027 have said yes." */
  classYes: (yes: number, of: number, className: string | null) =>
    `${yes} of ${of}${className ? ` in ${className}` : ""} ${yes === 1 && of === 1 ? "has" : "have"} said yes.`,

  /** Bid night, for the chair. */
  bidNight: "Bid night",
  /** "Northfield · Bid night". */
  bidNightEyebrow: (chapter: string) => `${chapter} · Bid night`,
  /** The chair turned the screen off (the API's 403). */
  bidNightOffTitle: "Bid night is off",
  bidNightOffLine:
    "The recruitment chair turned it off in Recruitment settings.",
  /** No `rush:manage`: the screen is the chair's to put up. */
  bidNightNotYoursTitle: "Bid night is for whoever runs recruitment",
  bidNightNotYoursLine: "Ask your recruitment chair to put it on the screen.",
  /** No class picked for bids yet. */
  bidNightUnnamed: "New members",
  /** The address under the code, as the room reads it: "frapp.live/bid". */
  bidNightAddress: (url: string) =>
    url.replace(/^https?:\/\//, "").replace(/\/$/, ""),

  sayWelcome: "Say welcome",
  /** The # Rush card's title: "Leo Park said yes". */
  saidYes: (name: string) => `${name} said yes`,
  /** Its line: "Spring 2027 · 3 of 5", or "3 of 5" with no class. */
  classCount: (className: string | null, yes: number, of: number) =>
    [className ?? "", of > 0 ? `${yes} of ${of}` : ""]
      .filter(Boolean)
      .join(" · "),
  /** The card, for a screen reader: "Leo Park said yes, Spring 2027 · 3 of 5. Say welcome". */
  rushCardLabel: (line: string) => `${line}. Say welcome`,

  /** The # Rush card's plain text: "Leo Park said yes · Spring 2027 · 4 of 12". */
  rushCard: (name: string, className: string | null, yes: number, of: number) =>
    [`${name} said yes`, className ?? "", `${yes} of ${of}`]
      .filter(Boolean)
      .join(" · "),
} as const;
