import type { CouncilType } from "./council";

/**
 * Affiliations and PNM records (#5974): a chapter's school link, its link to
 * the school's council, and the council's view of PNMs.
 * `spec/architecture/school-layer.md` § 2.4 and § 2.5,
 * `spec/behavior/council-types.md` § Link offers.
 */

/** A chapter's school link (`school_chapters.status`). */
export const SCHOOL_LINK_STATUSES = [
  "proposed",
  "active",
  "declined",
  "ended",
] as const;
export type SchoolLinkStatus = (typeof SCHOOL_LINK_STATUSES)[number];

/** A chapter's council link (`council_chapters.status`). */
export const COUNCIL_LINK_STATUSES = [
  "proposed",
  "accepted",
  "declined",
  "suspended",
  "ended",
] as const;
export type CouncilLinkStatus = (typeof COUNCIL_LINK_STATUSES)[number];

/** The statuses an officer may move a council link to. */
export const COUNCIL_LINK_DECISIONS = [
  "accepted",
  "declined",
  "suspended",
  "ended",
] as const;
export type CouncilLinkDecision = (typeof COUNCIL_LINK_DECISIONS)[number];

/** The statuses a chapter officer may move a school link to. */
export const SCHOOL_LINK_DECISIONS = ["active", "declined", "ended"] as const;
export type SchoolLinkDecision = (typeof SCHOOL_LINK_DECISIONS)[number];

export const COUNCIL_LINK_SIDES = ["council", "chapter"] as const;
export type CouncilLinkSide = (typeof COUNCIL_LINK_SIDES)[number];

/**
 * Which chapter archetypes a council type is offered as members
 * (council-types.md § Link offers): an explicit map, never
 * `Archetype.council`. `null` is "any archetype". A council can still
 * accept any chapter at its school that asks; the map only decides which
 * chapters it's offered and which councils a chapter is offered.
 */
const COUNCIL_LINK_OFFERS: Readonly<
  Record<CouncilType, readonly string[] | null>
> = {
  ifc: ["ifc", "colony"],
  panhellenic: ["npc", "colony"],
  nphc: ["nphc"],
  mgc: ["mgc", "nphc"],
  other: null,
};

/** Whether a council of this type is offered chapters of this archetype. */
export function councilOffersArchetype(
  type: CouncilType,
  archetype: string | null | undefined,
): boolean {
  const offers = COUNCIL_LINK_OFFERS[type];
  if (offers === null) return true;
  return archetype != null && offers.includes(archetype);
}

// API error codes ------------------------------------------------------------

/** The chapter's school link doesn't name the council's school (or isn't confirmed yet). */
export const AFFILIATION_NO_SHARED_SCHOOL_CODE = "affiliation.no_shared_school";
/** The pair already has a live link, or the chapter already has one to that school. */
export const AFFILIATION_EXISTS_CODE = "affiliation.exists";
/** The link isn't in a state that step applies to, or it isn't this side's step. */
export const AFFILIATION_INVALID_TRANSITION_CODE =
  "affiliation.invalid_transition";
/** No such link for this tenant, or the named tenant isn't one this side can link to. */
export const AFFILIATION_NOT_FOUND_CODE = "affiliation.not_found";
/** Asking to join takes the officer's own confirmed email at the council's school. */
export const AFFILIATION_SCHOOL_UNVERIFIED_CODE =
  "affiliation.school_unverified";

/** A council whose recruitment model is `none` has no PNM records (council-types.md). */
export const COUNCIL_RECRUITMENT_OFF_CODE = "council.recruitment_off";
export const COUNCIL_SEASON_NOT_FOUND_CODE = "council.season_not_found";
export const COUNCIL_SEASON_EXISTS_CODE = "council.season_exists";
export const PNM_NOT_FOUND_CODE = "pnm.not_found";
export const PNM_ALREADY_MERGED_CODE = "pnm.already_merged";
/** Two records with different Frapp accounts are two people. */
export const PNM_TWO_ACCOUNTS_CODE = "pnm.two_accounts";

// Retention (Paul, 2026-11-11, #4218) -------------------------------------------

/**
 * Days after season close a PNM record is kept by default: N in "season
 * close plus N days" (ifc-recruitment.md § Retention and deletion), and its
 * ceiling. A council may set less, never more.
 */
export const PNM_RETENTION_DEFAULT_DAYS = 180;

export const RECRUITMENT_TERM_MAX = 40;

// Copy ------------------------------------------------------------------------------
//
// `COUNCIL_CHAPTERS_COPY` is the council's Chapters page on both apps (web's
// `/chapters`, the phone's `/council-chapters`), and
// `CHAPTER_AFFILIATIONS_COPY` the chapter's School and council in Settings.

/**
 * How a council link reads, from the side looking at it. "Asked to join" is
 * the chapter's request waiting on the council; "Invited" is the council's
 * invitation waiting on the chapter.
 */
export function councilLinkLabel(
  status: CouncilLinkStatus,
  proposedBy: CouncilLinkSide,
): string {
  switch (status) {
    case "accepted":
      return "Member";
    case "suspended":
      return "Suspended";
    case "proposed":
      return proposedBy === "chapter" ? "Asked to join" : "Invited";
    case "declined":
      return "Declined";
    case "ended":
      return "Left";
  }
}

/** The council's Chapters page and section. */
export const COUNCIL_CHAPTERS_COPY = {
  title: "Chapters",
  requests: "Waiting on you",
  members: "Member chapters",
  invited: "Invited",
  /** The same list while the council is pending approval (#8756). */
  invitedHeld: "Waiting to go out",
  invite: "Invite a chapter",
  /** Said once it's sent: the row it adds sits under every member's. */
  inviteSent: "Invite sent",
  inviteHeld: "Invite saved",
  noCandidates: "No other chapters at your school yet.",
  empty: "No chapters yet",
  accept: "Accept",
  decline: "Decline",
  suspend: "Suspend",
  reinstate: "Reinstate",
  remove: "Remove from council",
  cancelInvite: "Cancel invite",
  /** Inviting a chapter that isn't on Frapp yet, by an officer's email (#9071). */
  inviteTitle: (name: string) => `Invite ${name}`,
  officerEmail: "Officer's email",
  sendInvite: "Invite",
  changeEmail: "Change email",
  /** Why Invite is grey. */
  emailNeeded: "Email needed",
  emailUnchanged: "Nothing changed",
  noAccess: "Only your council's members can see its chapters.",
  loadFailedTitle: "Couldn't load your chapters",
  invitesFailedTitle: "Couldn't load your invites",
  actionFailed: "Couldn't update that chapter.",
  inviteFailed: "Couldn't invite that chapter.",
  candidatesFailed: "Couldn't load your school's chapters.",
  candidatesMissing: "Some chapters didn't load.",
  candidatesLoading: "Loading chapters",
  findChapter: "Find a chapter",
  offered: "Suggested",
  others: "Other chapters at your school",
  notOnFrapp: "Not on Frapp yet",
  rowActions: (name: string) => `Actions for ${name}`,
  suspendTitle: (name: string) => `Suspend ${name}?`,
  removeTitle: (name: string) => `Remove ${name} from the council?`,
  declineTitle: (name: string) => `Decline ${name}?`,
  cancelInviteTitle: (name: string) => `Cancel the invite to ${name}?`,
} as const;

/** The chapter's School and council page. */
export const CHAPTER_AFFILIATIONS_COPY = {
  title: "School and council",
  school: "School",
  noSchool: "Your chapter isn't linked to a school yet.",
  pickSchool: "Pick your school",
  proposedSchool: "Is this your school?",
  confirm: "Confirm",
  notOurSchool: "Not our school",
  leaveSchool: "Unlink school",
  councils: "Councils",
  noCouncils: "No council at your school is on Frapp yet.",
  confirmSchoolFirst: "Confirm your school to see its councils.",
  askToJoin: "Ask to join",
  cancelRequest: "Cancel request",
  answerInvite: "Answer",
  leave: "Leave council",
  noAccess: "Only your chapter's officers can see its school and councils.",
  loadFailedTitle: "Couldn't load your school and councils",
  actionFailed: "Couldn't save that.",
  findSchool: "Find your school",
  typeMore: "Type your school's name",
  searching: "Searching",
  searchFailed: "Couldn't search schools. Try again in a moment.",
  rowActions: (name: string) => `Actions for ${name}`,
  unlinkTitle: (school: string) => `Unlink ${school}?`,
  unlinkBody: (school: string) =>
    `This also ends your chapter's council memberships at ${school}.`,
  leaveTitle: (council: string) => `Leave ${council}?`,
} as const;

/** The screens a council notice opens (its `data.target.screen`, #8916). */
export const COUNCIL_NOTICE_SCREENS = {
  /** The chapter's Settings, on School and council. */
  chapter: "council_link",
  /** The council's Chapters. */
  council: "council_chapters",
} as const;

/** Who asked, as the side that answers sees them (#8916). */
export interface CouncilAsker {
  name: string;
  /** What they're called in their chapter; null for none, or a council's invite. */
  title: string | null;
  /** The school address they confirmed; null for a council's invite. */
  school_email: string | null;
}

/** "Morgan Ellis, President", or the name alone. */
export function councilAskerLine(
  asker: Pick<CouncilAsker, "name" | "title">,
): string {
  return asker.title ? `${asker.name}, ${asker.title}` : asker.name;
}

/**
 * What a council and a chapter tell each other, as a notification (#8916):
 * the ask, the reminders after it, and the answer to whoever asked.
 */
export function councilNoticeWords(notice: {
  status: "proposed" | "accepted" | "declined";
  askedBy: CouncilLinkSide;
  council: string;
  chapter: string;
  /** Who took the step; null once their account is gone. */
  by: Pick<CouncilAsker, "name" | "title"> | null;
  reminder: boolean;
  /** The day it was asked, written out. */
  day: string;
}): { title: string; body: string } {
  const { council, chapter } = notice;
  const invite = notice.askedBy === "council";
  const by = notice.by ? councilAskerLine(notice.by) : null;
  switch (notice.status) {
    case "accepted":
      return {
        title: `${chapter} joined ${council}`,
        body: by ? `Accepted by ${by}` : "Accepted",
      };
    case "declined":
      return {
        title: invite
          ? `${chapter} declined your invite`
          : `${council} declined your request`,
        body: by ? `Declined by ${by}` : "Declined",
      };
    case "proposed":
      if (notice.reminder) {
        return {
          title: invite
            ? `${council} is waiting on ${chapter}`
            : `${chapter} is waiting on ${council}`,
          body: `${invite ? "Invited" : "Asked"} ${notice.day}`,
        };
      }
      return invite
        ? {
            title: `${council} invited ${chapter}`,
            body: by ? `Invited by ${by}` : `Invited ${notice.day}`,
          }
        : {
            title: `${chapter} asks to join ${council}`,
            body: by ?? `Asked ${notice.day}`,
          };
  }
}

/**
 * A chapter's request in the council's Needs you, and the question it opens
 * (#8916).
 */
export const COUNCIL_REQUEST_WORDS = {
  row: "Asks to join",
  /** Web's one-line row, where another row says its day. */
  tag: "Request",
  title: (chapter: string) => `Let ${chapter} join?`,
  asked: (day: string) => `Asked ${day}`,
  later: "Not now",
  accept: "Accept",
  decline: "Decline",
  joined: (chapter: string, council: string) => `${chapter} joined ${council}`,
  declined: "Request declined",
} as const;

/** A chapter asking to join, once the officer's school email is confirmed (#8916). */
export const COUNCIL_ASK_WORDS = {
  title: (council: string) => `Ask to join ${council}?`,
  /** What the officer agrees to: the ask carries the address they confirmed. */
  sees: (recruits: boolean) =>
    recruits
      ? "The council will see your school email. Once you join, it sees your officers' names and emails, and everyone on your interest form."
      : "The council will see your school email. Once you join, it sees your officers' names and emails.",
  ask: "Ask to join",
  asked: "Request sent",
} as const;

/**
 * A council's invite in the chapter's Needs you, and the question it opens
 * (#8875). `sees` is what the officer agrees to; one that doesn't recruit
 * sees only the officers (#8921).
 */
export const COUNCIL_INVITE_WORDS = {
  row: "Council invite",
  /** Web's one-line row, where another row says its day. */
  tag: "Invite",
  title: (council: string) => `Join ${council}?`,
  invited: (day: string, by: string | null) =>
    by ? `Invited ${day} by ${by}` : `Invited ${day}`,
  sees: (recruits: boolean) =>
    recruits
      ? "The council sees your officers' names and emails. It also sees everyone on your interest form, how many bids you give and who joins, and can share those with your school."
      : "The council sees your officers' names and emails.",
  later: "Not now",
  join: "Join",
  decline: "Decline",
  joined: (chapter: string, council: string) => `${chapter} joined ${council}`,
  declined: "Invite declined",
} as const;
