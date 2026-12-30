import type {
  CouncilAsker,
  CouncilLinkSide,
  CouncilReviewDecision,
  SchoolPiece,
} from '@repo/validation';
import type { BillingReminder } from '../utils/billing-reminders';
import type { CouncilReviewFacts } from '../entities/council-review.entity';
import type {
  ChatReportReason,
  SharedReportAbout,
} from '../entities/chat-moderation.entity';
import type { ClaimedSuggestionMail } from '../entities/suggestion.entity';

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

export interface SendContactEmailCodeParams {
  /** The address the code proves. */
  to: string;
  /** The six-digit code, the only copy outside the person's inbox. */
  code: string;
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

/**
 * An ask to join a council (#8757): that someone asked, to whoever started
 * it, then that they're in, to whoever asked.
 */
export interface SendJoinRequestEmailParams {
  to: string;
  /** "Sam Staff asked to join Interfraternity Council". */
  title: string;
  /** Its button, and where that goes in the council. */
  open: string;
  councilUrl: string;
}

/** An invite or a request to join, to an officer who can answer it (#8916). */
export interface SendCouncilAskEmailParams {
  to: string;
  /** `council` invited the chapter; `chapter` asked to join. */
  askedBy: CouncilLinkSide;
  councilName: string;
  chapterName: string;
  /** Null once their account is gone. */
  asker: CouncilAsker | null;
  /** The day it was asked, written out. */
  day: string;
  /** Whether joining shows the council the chapter's sign-ups. */
  recruits: boolean;
  reminder: boolean;
  answerUrl: string;
}

/** A council's invite to a chapter that isn't on Frapp yet (#9071). */
export interface SendCouncilChapterInviteEmailParams {
  to: string;
  councilName: string;
  chapterName: string;
  reminder: boolean;
  /** Find your chapter, which lists the invite for this address. */
  setUpUrl: string;
}

/** A new suggestion or a report on the board (#8869), to the team. */
export interface SendSuggestionEmailParams {
  mail: ClaimedSuggestionMail;
  /** The suggestion, or the board for a report of something deleted. */
  url: string;
}

/** Something reported between chapters, to the team. Never what it said. */
export interface SendSharedReportEmailParams {
  reason: ChatReportReason;
  /** Null is a message or a conversation. */
  about: SharedReportAbout | null;
  /** The team's page of reports. */
  url: string;
}

/** What an officer said was missing on the cancel screen (#8877), to the team. */
export interface SendPlanCanceledEmailParams {
  chapterName: string | null;
  comment: string | null;
  /** They took the offer instead. */
  stayed: boolean;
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

/** A date or a failed card on the chapter's plan (#8877), to its officers. */
export interface SendBillingReminderEmailParams {
  to: string;
  chapterName: string;
  reminder: BillingReminder;
  /** Plan and billing on the web. */
  billingUrl: string;
}

/** The marketing site's waitlist confirmation (#7520). */
export interface SendWaitlistJoinedEmailParams {
  to: string;
  /** How many chapters are founding chapters (`FOUNDING_CHAPTER_COUNT`). */
  foundingCount: number;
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
  /** The code for an email a person adds (#8944). Same contract. */
  sendContactEmailCode(params: SendContactEmailCodeParams): Promise<boolean>;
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
  /** An invite or a request to join, and its reminders (#8916). Same contract. */
  sendCouncilAskEmail(params: SendCouncilAskEmailParams): Promise<boolean>;
  /** A council invites a chapter that isn't on Frapp (#9071). Same contract. */
  sendCouncilChapterInviteEmail(
    params: SendCouncilChapterInviteEmailParams,
  ): Promise<boolean>;
  /** The suggestions board's email to the Frapp team (#8869). Same contract. */
  sendSuggestionEmail(params: SendSuggestionEmailParams): Promise<boolean>;
  /** To Frapp's team: a report between chapters. Same contract. */
  sendSharedReportEmail(params: SendSharedReportEmailParams): Promise<boolean>;
  /** A council shares with a school address (#8827). Same contract. */
  sendCouncilSchoolShareEmail(
    params: SendCouncilSchoolShareEmailParams,
  ): Promise<boolean>;
  /** To Frapp's team: a chapter canceled over something missing (#8877). */
  sendPlanCanceledEmail(params: SendPlanCanceledEmailParams): Promise<boolean>;
  /** The chapter's plan needs its officers to know something (#8877). */
  sendBillingReminderEmail(
    params: SendBillingReminderEmailParams,
  ): Promise<boolean>;
  /** An ask to join a council, and its yes (#8757). Same contract. */
  sendJoinRequestEmail(params: SendJoinRequestEmailParams): Promise<boolean>;
  /**
   * "You are on the Frapp waitlist", once per address (#7520). Same
   * contract: never throws, `false` when it didn't go out.
   */
  sendWaitlistJoinedEmail(
    params: SendWaitlistJoinedEmailParams,
  ): Promise<boolean>;
}
