import type { CouncilReviewDecision, SchoolPiece } from '@repo/validation';
import type { HouseCounts } from '@repo/validation/house';
import type { CouncilReviewFacts } from '../entities/council-review.entity';

export const EMAIL_PROVIDER = 'EMAIL_PROVIDER';

export interface SendInviteEmailParams {
  /** Recipient address. */
  to: string;
  /** Full `${origin}/join?token=…` URL the recipient redeems. */
  joinUrl: string;
  /**
   * Name of the role the invite grants, shown in the email body. Null when
   * it grants only the chapter's Everyone role, which joins as nobody in
   * particular, so the email names no role (as the invite card does).
   */
  role: string | null;
  /** How many days the invite works for, written out in the email. */
  validDays: number;
  /** The chapter's name, for the subject and body. Null drops it. */
  chapterName?: string | null;
  /** Who sent the invite, by display name. Null drops it. */
  inviterName?: string | null;
}

export interface SendSchoolCodeEmailParams {
  /** The school address the code proves. */
  to: string;
  /** The six-digit code, the only copy outside the person's inbox. */
  code: string;
  /** The school's name, for the subject and body. */
  schoolName: string;
  /** How many minutes the code works for, written out in the email. */
  validMinutes: number;
}

export interface SendInterestFormCodeEmailParams {
  /** The address the PNM typed on the form. */
  to: string;
  /** The six-digit code. */
  code: string;
  /** The chapter whose form asked for it. */
  chapterName: string;
  validMinutes: number;
}

export interface SendInterestFormReceiptEmailParams {
  to: string;
  chapterName: string;
  /** The public form, so the person can find it again. */
  formUrl: string;
  /** The council their details also went to, or null for none. */
  councilName: string | null;
  /** "Withdraw or delete my info": the single-purpose link (#5977). */
  withdrawUrl: string;
}

export interface SendCouncilFormReceiptEmailParams {
  to: string;
  councilName: string;
  /** The chapters they picked, by name; empty for none. */
  chapterNames: string[];
  /** The council's form, where they can change their picks. */
  formUrl: string;
  /** "Withdraw or delete my info": the single-purpose link (#5977). */
  withdrawUrl: string;
}

export interface SendInterestFormPushedUpEmailParams {
  to: string;
  chapterName: string;
  councilName: string;
}

/** A council waiting on the Frapp team's check (#8756), to the team. */
export interface SendCouncilWaitingEmailParams {
  review: CouncilReviewFacts;
  /** The review page, its token in the fragment so no server logs it. */
  reviewUrl: string;
}

/** The team's answer, to the person who started the council (#8756). */
export interface SendCouncilDecisionEmailParams {
  to: string;
  decision: CouncilReviewDecision;
  councilName: string;
  schoolName: string;
  /** Chapter invites that went out with the approval. */
  invitesSent: number;
  councilUrl: string;
}

/** What a council started sharing, to the school address it added (#8827). */
export interface SendCouncilSchoolShareEmailParams {
  to: string;
  councilName: string;
  /** Who added the address, or null once their account is gone. */
  sharedBy: string | null;
  pieces: SchoolPiece[];
  pageUrl: string;
}

/** The marketing site's waitlist confirmation (#7520). */
export interface SendWaitlistJoinedEmailParams {
  to: string;
  /** How many chapters are founding chapters (`FOUNDING_CHAPTER_COUNT`). */
  foundingCount: number;
}

export interface SendBidConfirmEmailParams {
  /** The PNM's address, as the member who recorded the acceptance gave it. */
  to: string;
  /** The one-tap page, its token in the fragment so no server logs it. */
  confirmUrl: string;
  /** The chapter's name, for the subject and body. */
  chapterName: string;
  /** Who recorded the acceptance, by display name. Null drops it. */
  recorderName: string | null;
  /**
   * Whole days until the bid expires if nobody confirms it ("in 7 days"),
   * not a date, which would need the PNM's time zone; null for a bid with no
   * expiry, which drops the line.
   */
  expiresInDays: number | null;
}

/** A bid's link to the prospect (#6561, `ifc-recruitment.md` § Bids). */
export interface SendBidEmailParams {
  /** The rush email: a verified PNM's school address, else a linked account's. */
  to: string;
  /** `<origin>/bid#<token>`, the token in the fragment so no server logs it. */
  bidUrl: string;
  chapterName: string;
  /** The prospect's first (or preferred) name; null drops it. */
  firstName: string | null;
  /** The class the bid saves a room in; null drops it. */
  className: string | null;
  /** When the bid closes, ISO; null drops the date. */
  expiresAt: string | null;
  /** Who extended it, by first name; null drops it. */
  extenderFirstName: string | null;
  /**
   * The chapter's house as the bid page draws it, read as the bid goes out,
   * for the email's picture (#6566). Null or absent sends no picture.
   */
  house?: BidEmailHouse | null;
}

/** What the bid email's picture of the house is drawn from (#6566). */
export interface BidEmailHouse {
  /** Who is home (`bidHouseCounts`), your window kept for you. */
  counts: HouseCounts;
  /**
   * The chapter's mark, best first: its short name, then its
   * initials. The picture draws the first its font can.
   */
  marks: string[];
  /** The chapter's colour, solid, and the colour on it; null for Frapp's gold. */
  accent: { primary: string; onPrimary: string } | null;
}

/**
 * Transport for transactional invite email. Delivery is best-effort per
 * address: implementations must never throw, and report success/failure via
 * the return value so a bulk send can report which addresses actually went
 * out without failing the whole batch.
 */
export interface IEmailProvider {
  sendInviteEmail(params: SendInviteEmailParams): Promise<boolean>;
  /**
   * The school-email one-time code (#5929). Same contract: never throws,
   * `false` when the code didn't go out.
   */
  sendSchoolCodeEmail(params: SendSchoolCodeEmailParams): Promise<boolean>;
  /** The interest form's one-time code (#5977). Same contract. */
  sendInterestFormCodeEmail(
    params: SendInterestFormCodeEmailParams,
  ): Promise<boolean>;
  /** The confirmation after an interest-form submission (#5977). */
  sendInterestFormReceiptEmail(
    params: SendInterestFormReceiptEmailParams,
  ): Promise<boolean>;
  /** The confirmation after signing up on a council's form (#8802). */
  sendCouncilFormReceiptEmail(
    params: SendCouncilFormReceiptEmailParams,
  ): Promise<boolean>;
  /**
   * A form submitter's details went to the council once the chapter's link
   * was accepted (`ifc-recruitment.md` § Before the chapter's council link
   * is accepted).
   */
  sendInterestFormPushedUpEmail(
    params: SendInterestFormPushedUpEmailParams,
  ): Promise<boolean>;
  /**
   * A recorded bid acceptance's one-tap confirmation (#5973). Same contract:
   * never throws, `false` when it didn't go out.
   */
  sendBidConfirmEmail(params: SendBidConfirmEmailParams): Promise<boolean>;
  /**
   * A bid's link, "Open your bid" (#6561). Same contract: never throws,
   * `false` when it didn't go out.
   */
  sendBidEmail(params: SendBidEmailParams): Promise<boolean>;
  /**
   * A council to check, to the Frapp team (#8756). Same contract: never
   * throws, `false` when it didn't go out.
   */
  sendCouncilWaitingEmail(
    params: SendCouncilWaitingEmailParams,
  ): Promise<boolean>;
  /** The team's answer about a council (#8756). Same contract. */
  sendCouncilDecisionEmail(
    params: SendCouncilDecisionEmailParams,
  ): Promise<boolean>;
  /** A council shares with a school address (#8827). Same contract. */
  sendCouncilSchoolShareEmail(
    params: SendCouncilSchoolShareEmailParams,
  ): Promise<boolean>;
  /**
   * "You are on the Frapp waitlist", once per address (#7520). Same
   * contract: never throws, `false` when it didn't go out.
   */
  sendWaitlistJoinedEmail(
    params: SendWaitlistJoinedEmailParams,
  ): Promise<boolean>;
}
