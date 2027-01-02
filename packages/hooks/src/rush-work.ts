import { statusOf } from "@repo/api-sdk";
import { localIsoDate } from "@repo/formatting";
import {
  rushDayInSentence,
  rushInstantInSentence,
  rushPastDayInSentence,
} from "./rush-dates";
import {
  RUSH_BID_STATE_WORDS,
  rushAddedByLine,
  rushClosedReasonLabel,
} from "./rush-pipeline";
import type { Notice } from "./use-failure-line";
import type { RushPipelineCandidate } from "./use-rush-pipeline";
import { isRushCandidateStale, isRushWorkOpen } from "@repo/validation";

/**
 * The words and orders for a prospect's work (#5934, `rush.md` § Contacts,
 * owner and follow-ups), shared by web's page and panel and the phone's list
 * and prospect screen so both say the same thing: the header counts, a row's
 * follow-up mark, the last-contact, owner and follow-up lines, the contact
 * history's lines, and the plain-word refusals.
 * The rules themselves (what is due, what is stale) are `@repo/validation`'s,
 * which the API reads too; this only words them.
 */

type WorkCandidate = Pick<
  RushPipelineCandidate,
  | "closed_reason"
  | "bid_state"
  | "created_at"
  | "last_contact_on"
  | "follow_up_on"
  | "follow_up_note"
  | "follow_up_user_id"
  | "follow_up_user_name"
  | "owner_id"
  | "owner_name"
>;

/**
 * How a screen says a refused recruitment write: called with what didn't
 * happen, it returns the error handler (web's and the phone's `failed.ts`).
 */
export type RushWriteFailed = (title: string) => (error: unknown) => void;

/** How a screen says a write: a refused one, and one that offers an Undo. */
export type RushWriteSays = {
  failed: RushWriteFailed;
  /** The app's `tellNoticeAs`. */
  tell: (notice: Notice) => void;
};

/** What a row's mark says, and how loudly. */
export type RushRowMark = {
  label: string;
  /** `due`: a follow-up today or past; `stale`: nobody has reached them. */
  tone: "planned" | "due" | "stale";
};

/**
 * A row's follow-up mark: the follow-up's day when one is set ("Follow-up
 * Thursday"), else "Needs follow-up" when the prospect has gone the chapter's
 * stale days without a contact; nothing on a closed prospect.
 */
export function rushRowMark(
  candidate: Pick<
    WorkCandidate,
    | "closed_reason"
    | "bid_state"
    | "created_at"
    | "last_contact_on"
    | "follow_up_on"
  >,
  staleDays: number,
  today: string,
  /** In a Closed stage, which a board knows by its column. */
  closed = false,
): RushRowMark | null {
  if (closed || !isRushWorkOpen(candidate)) return null;
  if (candidate.follow_up_on) {
    return {
      label: `Follow-up ${rushDayInSentence(candidate.follow_up_on, today)}`,
      tone: candidate.follow_up_on <= today ? "due" : "planned",
    };
  }
  return isRushQuiet(candidate, staleDays, today)
    ? { label: "Needs follow-up", tone: "stale" }
    : null;
}

/**
 * Left too long: nobody has reached them in the chapter's stale days, and
 * nobody has set a day to.
 */
export function isRushQuiet(
  candidate: Parameters<typeof isRushCandidateStale>[0] &
    Pick<WorkCandidate, "follow_up_on">,
  staleDays: number,
  today: string,
): boolean {
  return (
    !candidate.follow_up_on && isRushCandidateStale(candidate, staleDays, today)
  );
}

/** "Contacted Monday", or "No contact logged yet". */
export function rushLastContactLine(
  candidate: Pick<WorkCandidate, "last_contact_on">,
  today: string,
): string {
  return candidate.last_contact_on
    ? `Contacted ${rushPastDayInSentence(candidate.last_contact_on, today)}`
    : RUSH_NO_CONTACT_YET;
}

/** "Bid given Monday", or "Bid given" when nobody recorded the day. */
export function rushBidGivenLine(
  candidate: Pick<RushPipelineCandidate, "bid_extended_at">,
  today: string,
): string {
  return dated(RUSH_BID_STATE_WORDS.extended, candidate.bid_extended_at, today);
}

/**
 * "Bid vote passed today": how the chapter's latest vote on them went, until
 * somebody is in touch after it. `null` with none, or once they were.
 */
export function rushVotedLine(
  candidate: Pick<RushPipelineCandidate, "bid_votes" | "last_contact_on">,
  today: string,
): string | null {
  // `?.`: a list kept on this device from before the field carries none.
  const closed = candidate.bid_votes?.filter((vote) => vote.closed_at) ?? [];
  const last = closed.sort((a, b) => (a.closed_at! < b.closed_at! ? 1 : -1))[0];
  if (!last) return null;
  const day = localIsoDate(new Date(last.closed_at!));
  if (candidate.last_contact_on && candidate.last_contact_on > day) return null;
  return dated(
    last.result === "passed" ? "Bid vote passed" : "Bid vote didn't pass",
    last.closed_at!,
    today,
  );
}

/** "Joined today", or "Joined" when nobody recorded the day. */
export function rushJoinedLine(
  candidate: Pick<RushPipelineCandidate, "bid_answered_at">,
  today: string,
): string {
  return dated(RUSH_BID_STATE_WORDS.accepted, candidate.bid_answered_at, today);
}

function dated(word: string, at: string | null, today: string): string {
  return at ? `${word} ${rushInstantInSentence(at, today)}` : word;
}

export const RUSH_NO_CONTACT_YET = "No contact logged yet";

/**
 * Who a follow-up is for, said only when it isn't the viewer: "For Chris".
 * `null` for the viewer's own, or with none set.
 */
export function rushFollowUpFor(
  candidate: Pick<
    WorkCandidate,
    "follow_up_on" | "follow_up_user_id" | "follow_up_user_name"
  >,
  viewerId: string | null,
): string | null {
  if (!candidate.follow_up_on || !candidate.follow_up_user_id) return null;
  if (candidate.follow_up_user_id === viewerId) return null;
  return `For ${candidate.follow_up_user_name ?? "a former member"}`;
}

/**
 * Members for an owner or follow-up picker: named ones only, by name, the
 * viewer first, so assigning yourself is the first row. A blank name would
 * draw an empty row.
 */
export function rushMemberOptions<
  M extends { user_id: string; display_name: string },
>(roster: readonly M[] | undefined, viewerId: string | null): M[] {
  const named = (roster ?? []).filter((m) => m.display_name.trim() !== "");
  const sorted = [...named].sort((a, b) =>
    a.display_name.localeCompare(b.display_name),
  );
  const me = sorted.find((m) => m.user_id === viewerId);
  return me ? [me, ...sorted.filter((m) => m !== me)] : sorted;
}

/** `CreateRushCandidateDto.display_name`'s cap, as web's form holds it. */
export const RUSH_PROSPECT_NAME_MAX = 200;

/** The add-prospect sheet's words, as web's New prospect dialog says them. */
export const RUSH_ADD_PROSPECT = {
  title: "New prospect",
  field: "Name",
  commit: "Add prospect",
  missing: "Add a name first",
} as const;

export const RUSH_ADD_FAILED = "Couldn't add them.";

/** What a refused add says: a name the chapter already has is a 409. */
export function rushAddProspectProblem(
  error: unknown,
  name: string,
): string | null {
  if (statusOf(error) === 409) {
    return `${name} is already on the list. Add something to tell them apart, like a last initial.`;
  }
  return null;
}

/**
 * What a refused owner change says, in plain words (`rush.md` § Contacts,
 * owner and follow-ups): someone claimed them first (409), the member picked
 * can't work prospects (400), or someone already owns them (403).
 */
export function rushOwnerProblem(error: unknown): string | null {
  switch (statusOf(error)) {
    case 409:
      return "Someone else claimed them first.";
    case 400:
      return "That member's role can't work prospects. Their role needs “Add and work prospects” first.";
    case 403:
      return "Someone already owns this prospect. Someone who manages recruitment can reassign them.";
    default:
      return null;
  }
}

/**
 * Whether a prospect's row or card says someone else on the list may be them
 * (#5985). Not once the work is over: nobody is about to reach out twice.
 */
export function rushMayBeDuplicate(
  candidate: Pick<
    RushPipelineCandidate,
    "possible_duplicate_id" | "closed_reason" | "bid_state"
  >,
): boolean {
  // `!=`: a list kept on this device from before the field carries none.
  return candidate.possible_duplicate_id != null && isRushWorkOpen(candidate);
}

/**
 * A card's or a row's quiet line, under the name (R14Board): when they joined
 * ("Joined today"), why they were closed ("Said no to a bid"), when they were
 * given a bid ("Bid given Monday"), else how the chapter voted on them ("Bid
 * vote passed today"), else the last logged contact ("Contacted yesterday"),
 * else how they got here ("Signed up today", "Added by Finn Gallagher").
 */
export function rushCardLine(
  candidate: Pick<
    RushPipelineCandidate,
    | "bid_state"
    | "bid_extended_at"
    | "bid_answered_at"
    | "bid_votes"
    | "closed_reason"
    | "last_contact_on"
    | "created_by_name"
    | "created_at"
    | "origin"
  >,
  today: string,
): string {
  if (candidate.bid_state === "accepted") {
    return rushJoinedLine(candidate, today);
  }
  const closed =
    candidate.closed_reason == null ? null : rushClosedReasonLabel(candidate);
  if (closed) return closed;
  if (candidate.bid_state === "extended") {
    return rushBidGivenLine(candidate, today);
  }
  const voted = rushVotedLine(candidate, today);
  if (voted) return voted;
  if (candidate.last_contact_on) return rushLastContactLine(candidate, today);
  return candidate.origin === "pnm"
    ? `Signed up ${rushInstantInSentence(candidate.created_at, today)}`
    : rushAddedByLine(candidate);
}

/**
 * The words a prospect's fields go by, wherever they are named: the List's
 * columns, the Filter's rows and the prospect's property rows (#6457), so
 * one screen never names one field two ways.
 */
export const RUSH_FIELD_WORDS = {
  stage: "Stage",
  owner: "Owner",
  followUp: "Follow-up",
  noOwner: "No owner",
  you: "You",
  /** An owner whose name the read no longer has. */
  formerMember: "A former member",
  /** Takes a prospect nobody has. */
  claim: "Claim",
} as const;

/**
 * Recruitment's page words in the new look (R14Board, R15Empty, #7360):
 * web's page now, and the phone's screens when 3G7 builds them, so both say
 * the same thing.
 */
export const RUSH_BOARD_WORDS = {
  board: "Board",
  list: "List",
  summary: "Summary",
  signups: "Sign-ups",
  views: "Recruitment views",
  search: "Search prospects",
  noOwner: RUSH_FIELD_WORDS.noOwner,
  open: "Open",
  more: "More for",
  prospect: "prospect",
  rating: (average: string) => `Rated ${average} of 5`,
  /** The header's counts: "62 open", then links to "2 joined", "23 closed". */
  openCount: (open: number) => `${open} open`,
  joinedCount: (joined: number) => `${joined} joined`,
  closedCount: (closed: number) => `${closed} closed`,
  noMatch: "No prospects match.",
  /** The list, when nobody is still in play. */
  noneOpen: "No open prospects.",
  seeClosed: (closed: number) => `See the ${closed} closed`,
  off: (term: string) => `${term} is off for this chapter.`,
  cantSee: (term: string) =>
    `Your role can't see the ${term.toLowerCase()} list.`,
  cantLoad: "Couldn't load prospects",
  cantOpen: (term: string) => `Couldn't open ${term}`,
  loading: "Loading prospects",
  /** Over the lines that say why there is no prospect to name. */
  record: "Prospect",
  /** A `?prospect=` the list doesn't hold: removed, or never this chapter's. */
  gone: "This prospect isn't on the list any more.",
} as const;
