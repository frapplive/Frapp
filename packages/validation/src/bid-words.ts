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
 * The bid email's footer, in Paul's words once he writes them (plan 365,
 * default 5). Until then the email carries this placeholder, so nobody ships
 * words he hasn't approved without seeing it.
 */
export const BID_EMAIL_FOOTER_PLACEHOLDER = "[Footer in Paul's words]";

/**
 * The pinned "Your first week" message in a class's own channel, in Paul's
 * words once he writes them (plan 365). The placeholder until then.
 */
export const FIRST_WEEK_PLACEHOLDER = "[Your first week, in Paul's words]";

/** The path a bid link opens, its token in the fragment (`/bid#<token>`). */
export const BID_PATH = "/bid";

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
   * The email's line: "Leo, the brothers you met at rush saved you a room in
   * the Spring 2027 class." Without a class: "…saved you a room."
   */
  emailLine: (firstName: string | null, className: string | null) =>
    `${firstName ? `${firstName}, the` : "The"} brothers you met at rush saved you a room${className ? ` in the ${className} class` : ""}.`,
  /** The email's one button, and the bid page's eyebrow action. */
  openBid: "Open your bid",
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
  /** Signed out: "Sign in with your rush email, l•••@state.edu". */
  signInWith: (masked: string | null) =>
    masked ? `Sign in with your rush email, ${masked}` : "Sign in with your rush email",
  /** The long press that accepts. */
  holdToAccept: "Hold to accept",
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

  /** A closed bid. */
  closedOn: (date: string) => `This bid closed on ${joinShortDate(date)}.`,
  closedLine: (extender: string | null) =>
    extender
      ? `Your room is still here. ${first(extender)} can reopen it.`
      : "Your room is still here. The chapter can reopen it.",
  /** Its one button (plan 365, default 4: replaces "Text Dev"). */
  askReopen: (extender: string | null) =>
    extender ? `Ask ${first(extender)} to reopen` : "Ask the chapter to reopen",

  /** Signed in as someone other than the bid's rush email. */
  wrongAccountTitle: "Wrong account",
  wrongAccountLine: (masked: string | null) =>
    masked
      ? `This bid is for ${masked}. Sign in with that email, or ask the chair to send it to this one.`
      : "This bid is for another email. Sign in with your rush email, or ask the chair.",

  /** Joined: "Welcome home, Leo." */
  welcomeHome: (name: string | null) =>
    name ? `Welcome home, ${first(name)}.` : "Welcome home.",
  /** "4 of 12 in Spring 2027 have said yes." */
  classYes: (yes: number, of: number, className: string | null) =>
    `${yes} of ${of}${className ? ` in ${className}` : ""} ${yes === 1 && of === 1 ? "has" : "have"} said yes.`,

  /** Bid night, for the chair. */
  bidNight: "Bid night",
  sayWelcome: "Say welcome",

  /** The # Rush card's plain text: "Leo Park said yes · Spring 2027 · 4 of 12". */
  rushCard: (
    name: string,
    className: string | null,
    yes: number,
    of: number,
  ) =>
    [`${name} said yes`, className ?? "", `${yes} of ${of}`]
      .filter(Boolean)
      .join(" · "),
} as const;
