import { localIsoDate } from "@repo/formatting";
import {
  RUSH_BID_WAITING_TO_CONFIRM,
  canExtendRushBid,
  formatRushDay,
  isInviteEmail,
} from "@repo/validation";
import type { RushPipelineAccess } from "./rush-pipeline";
import type { RushPipelineCandidate } from "./use-rush-pipeline";

/**
 * A prospect's bid in words (#5973, `spec/behavior/ifc-recruitment.md`
 * § Bids), shared by web's board, list and panel and the phone's list and
 * prospect screen, so both apps say the same thing: the badge, the panel's
 * line, and which actions the viewer gets. The rules (which states an action
 * takes) are the API's and `@repo/validation`'s; this only words them.
 */

/** The bid fields a prospect's bid words read. */
export type RushBidCandidate = Pick<
  RushPipelineCandidate,
  | "user_id"
  | "bid_state"
  | "bid_extended_at"
  | "bid_extended_by_name"
  | "bid_expires_at"
  | "bid_acceptance_recorded_at"
  | "bid_acceptance_recorded_by_name"
  | "bid_confirm_emailed"
  | "bid_answered_at"
  | "bid_answered_by_name"
  | "bid_answered_via"
  | "bid_rescind_reason"
  | "bid_invite_sent"
>;

/** A recorded acceptance still waiting for the PNM or an officer. */
export function rushBidWaiting(
  candidate: Pick<RushBidCandidate, "bid_state" | "bid_acceptance_recorded_at">,
): boolean {
  return (
    candidate.bid_state === "extended" &&
    candidate.bid_acceptance_recorded_at !== null
  );
}

export type RushBidBadge = {
  label: string;
  /** `out`: open; `waiting`: needs confirming; `done`: accepted; `ended`. */
  tone: "out" | "waiting" | "done" | "ended";
};

/**
 * The badge a card or row wears: "Bid extended", "Waiting to confirm",
 * "Accepted", or how an answered bid ended. Nothing before a bid.
 */
export function rushBidBadge(
  candidate: Pick<RushBidCandidate, "bid_state" | "bid_acceptance_recorded_at">,
): RushBidBadge | null {
  switch (candidate.bid_state) {
    case "extended":
      return rushBidWaiting(candidate)
        ? { label: RUSH_BID_WAITING_TO_CONFIRM, tone: "waiting" }
        : { label: "Bid extended", tone: "out" };
    case "accepted":
      return { label: "Accepted", tone: "done" };
    case "declined":
      return { label: "Declined", tone: "ended" };
    case "expired":
      return { label: "Bid expired", tone: "ended" };
    case "rescinded":
      return { label: "Rescinded", tone: "ended" };
    default:
      return null;
  }
}

/**
 * `formatRushDay` inside a sentence: "Last contacted today", "Follow-up
 * tomorrow". Weekdays and months keep their capital.
 */
export function rushDayInSentence(day: string, today: string): string {
  const said = formatRushDay(day, today);
  return said === "Today" || said === "Yesterday" || said === "Tomorrow"
    ? said.toLowerCase()
    : said;
}

/** An ISO time's day on this device, inside a sentence: "today", "Monday". */
export function rushInstantInSentence(iso: string, today: string): string {
  return rushDayInSentence(localIsoDate(new Date(iso)), today);
}

/**
 * Whether a bid is still out: extended, and not past its day. The hourly
 * sweep flips an expired bid's state up to an hour late, so its time is
 * read too.
 */
export function rushBidOpen(
  candidate: Pick<RushBidCandidate, "bid_state" | "bid_expires_at">,
  now: Date = new Date(),
): boolean {
  return (
    candidate.bid_state === "extended" &&
    (candidate.bid_expires_at === null ||
      new Date(candidate.bid_expires_at) > now)
  );
}

/**
 * The prospect's bid as one or two lines, state first (rulebook § 6):
 * - "Bid extended November 24 by Chris" / "Expires December 1"
 * - "Recorded by Chris, waiting to be confirmed" / "Emailed them to confirm.
 *   It expires December 1." (or "No email, so someone who manages
 *   recruitment confirms it.")
 * - "Accepted, confirmed by them November 25" / "by Dana" (and "No invite
 *   went out. Invite them from Members." when one was owed and wasn't sent)
 * - "Declined, recorded by Chris", "Rescinded by Dana: Grades came back",
 *   "Bid expired December 1"
 * `null` before a bid.
 */
export function rushBidLines(
  candidate: RushBidCandidate,
  today: string,
): { title: string; detail: string | null } | null {
  const answered = candidate.bid_answered_at
    ? rushInstantInSentence(candidate.bid_answered_at, today)
    : null;
  const expires = candidate.bid_expires_at
    ? rushInstantInSentence(candidate.bid_expires_at, today)
    : null;
  switch (candidate.bid_state) {
    case "extended": {
      if (rushBidWaiting(candidate)) {
        const by = candidate.bid_acceptance_recorded_by_name;
        return {
          title: by
            ? `Recorded by ${by}, waiting to be confirmed`
            : "Acceptance recorded, waiting to be confirmed",
          detail: candidate.bid_confirm_emailed
            ? `Emailed them to confirm.${expires ? ` It expires ${expires} if nobody does.` : ""}`
            : `No email, so someone who manages recruitment confirms it.${expires ? ` It expires ${expires} otherwise.` : ""}`,
        };
      }
      const sent = candidate.bid_extended_at
        ? rushInstantInSentence(candidate.bid_extended_at, today)
        : null;
      const by = candidate.bid_extended_by_name;
      return {
        title: `Bid extended${sent ? ` ${sent}` : ""}${by ? ` by ${by}` : ""}`,
        detail: expires ? `Expires ${expires}` : null,
      };
    }
    case "accepted": {
      const who =
        candidate.bid_answered_via === "pnm"
          ? "by them"
          : candidate.bid_answered_by_name
            ? `by ${candidate.bid_answered_by_name}`
            : null;
      return {
        title: `Accepted${who ? `, confirmed ${who}` : ""}${answered ? ` ${answered}` : ""}`,
        // False only when an invite was owed and none went out (no email, or
        // nobody who confirmed could invite to the role); null needs none.
        detail:
          candidate.bid_invite_sent === false
            ? "No invite went out. Invite them from Members."
            : null,
      };
    }
    case "declined":
      return {
        title: `Declined${candidate.bid_answered_by_name ? `, recorded by ${candidate.bid_answered_by_name}` : ""}${answered ? ` ${answered}` : ""}`,
        detail: null,
      };
    case "rescinded":
      return {
        title: `Rescinded${candidate.bid_answered_by_name ? ` by ${candidate.bid_answered_by_name}` : ""}${answered ? ` ${answered}` : ""}`,
        detail: candidate.bid_rescind_reason,
      };
    case "expired":
      return {
        title: `Bid expired${answered ? ` ${answered}` : ""}`,
        detail: null,
      };
    default:
      return null;
  }
}

/** The bid actions a viewer gets on a prospect, in the order they show. */
export interface RushBidActions {
  /** Extend (`rush:bid`), from no bid or an expired one. */
  extend: boolean;
  /** Record an acceptance or a decline (`rush:bid`), on an open bid. */
  recordAcceptance: boolean;
  recordDecline: boolean;
  /** Confirm a recorded acceptance (`rush:manage`). */
  confirm: boolean;
  /** Take back an open bid (`rush:manage`). */
  rescind: boolean;
}

/**
 * Which bid actions to offer. Nobody acts on a bid to themself, and nothing is
 * offered on an expired open bid the hourly sweep hasn't reached yet.
 */
export function rushBidActions(
  candidate: Pick<
    RushBidCandidate,
    "user_id" | "bid_state" | "bid_acceptance_recorded_at" | "bid_expires_at"
  >,
  access: Pick<RushPipelineAccess, "bid" | "manage">,
  viewerId: string | null,
  now: Date = new Date(),
): RushBidActions {
  const self = viewerId !== null && candidate.user_id === viewerId;
  const open = rushBidOpen(candidate, now);
  const waiting = open && candidate.bid_acceptance_recorded_at !== null;
  const may = (allowed: boolean) => allowed && !self;
  return {
    extend: may(access.bid) && canExtendRushBid(candidate.bid_state),
    recordAcceptance: may(access.bid) && open && !waiting,
    recordDecline: may(access.bid) && open,
    confirm: may(access.manage) && waiting,
    rescind: may(access.manage) && open,
  };
}

/** Words both apps use for the bid actions and their dialogs. */
export const RUSH_BID_WORDS = {
  extend: "Extend bid",
  recordAcceptance: "Record acceptance",
  recordDecline: "Record decline",
  confirm: "Confirm acceptance",
  rescind: "Rescind bid",
  acceptanceTitle: "Record their acceptance",
  acceptanceEmailLabel: "Their email",
  acceptanceEmailHint:
    "Frapp emails them a link to confirm with one tap. Only Frapp sees it.",
  acceptanceLinkedHint: "Leave it empty to use their Frapp account's email.",
  rescindTitle: "Rescind the bid",
  rescindReasonLabel: "Why",
  /** The acceptance dialog's line, today's built wording (#5932 is Paul's). */
  acceptanceLine: (name: string) =>
    `It waits until ${name} confirms it from the email, or someone who manages recruitment does.`,
  declineQuestion: (name: string) => `Record that ${name} declined?`,
  declineLine:
    "This ends the bid. If they change their mind, extend a new one once it's answered.",
  rescindQuestion: (name: string) => `Rescind ${name}'s bid?`,
  rescindLine: "The bid ends, and the reason stays on their record.",
  rescindReasonMissing: "Say why the bid is rescinded",
  /** The Rescind button's hover word while the reason is blank. */
  rescindReasonNeeded: "Reason needed",
  recorded: "Acceptance recorded",
  recordedEmailed: (name: string) => `${name} was emailed a link to confirm.`,
  recordedNotEmailed: "Someone who manages recruitment confirms it.",
  confirmed: (name: string) => `${name} accepted`,
  // The seat (#6561): no invite email goes out; they join from their bid.
  confirmedInvited: "Their room is saved. They join from their bid.",
  confirmedNotInvited: "No invite went out. Invite them from Members.",
  failed: {
    extend: "Couldn't extend the bid",
    accept: "Couldn't record the acceptance",
    decline: "Couldn't record the decline",
    confirm: "Couldn't confirm the acceptance",
    rescind: "Couldn't rescind the bid",
  },
} as const;

/**
 * The new look's words for the bid on a prospect (R15Recruit): the header's
 * one main button and its menu. The dialogs keep `RUSH_BID_WORDS`, today's
 * built wording.
 */
export const RUSH_BID_STRIP_WORDS = {
  recordAnswer: "Record an answer",
  accepted: "Accepted",
  declined: "Declined",
  extendAgain: "Extend again",
  confirm: "Confirm",
  reopen: "Reopen",
  close: "Close prospect",
} as const;

/**
 * The symbol a bid's strip wears (R15Recruit): a yellow clock while it is
 * out or waiting to be confirmed, the green check once accepted, a grey dash
 * once it ended any other way. `null` before a bid.
 */
export function rushBidStatus(
  candidate: Pick<RushBidCandidate, "bid_state">,
): "waiting" | "done" | "excused" | null {
  switch (candidate.bid_state) {
    case "extended":
      return "waiting";
    case "accepted":
      return "done";
    case "declined":
    case "expired":
    case "rescinded":
      return "excused";
    default:
      return null;
  }
}

/**
 * The header's one main bid action (R15Recruit), or `null` when the bid has
 * none for this viewer and the header keeps its stage move:
 * - `confirm` once an acceptance waits for it (`rush:manage`);
 * - `answer`, "Record an answer" with Accepted and Declined, on an open bid;
 * - `extendAgain` on an expired bid.
 * Extending a first bid stays in "..." (it is rarer than the next stage).
 */
export function rushBidMain(
  candidate: Pick<RushBidCandidate, "bid_state">,
  actions: RushBidActions,
): "confirm" | "answer" | "extendAgain" | null {
  if (actions.confirm) return "confirm";
  if (actions.recordAcceptance || actions.recordDecline) return "answer";
  if (actions.extend && candidate.bid_state === "expired") return "extendAgain";
  return null;
}

/**
 * What is wrong with the email typed into Record their acceptance, or `null`
 * when it can be sent: empty is fine (a linked member's account email, or a
 * chair, confirms it), anything else must be an address the API's
 * `@IsEmail()` takes (the same zod check `isInviteEmail` makes).
 */
export function rushAcceptanceEmailProblem(value: string): string | null {
  const typed = value.trim();
  if (!typed) return null;
  return isInviteEmail(typed) ? null : "Check the email address";
}
