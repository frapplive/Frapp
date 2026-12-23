import type {
  ChapterInterestForm,
  ChapterInterestFormLabel,
  ClaimedPushUpEmail,
  ConfirmInterestFormCodeResult,
  CouncilInterestFormState,
  InterestFormSubmission,
  InterestFormVerification,
  InterestFormWithdrawalPreview,
  InterestFormWithdrawalResult,
  InterestFormWithdrawalScope,
  InterestFormNamesake,
  LinkInterestFormNamesakeResult,
  PushUpChapterFormResult,
  StartInterestFormCodeResult,
  SubmitCouncilInterestFormResult,
  SubmitInterestFormResult,
} from '../entities/interest-form.entity';
import type { FormQuestion } from '../utils/form-card-rules';

export const INTEREST_FORM_REPOSITORY = 'INTEREST_FORM_REPOSITORY';

/** What an officer may change on the live form. */
export type InterestFormPatch = Partial<{
  is_open: boolean;
  blurb: string | null;
  questions: FormQuestion[];
  ask_referrer: boolean;
}>;

/** The chapter's place, for the public page and the consent text. */
export interface InterestFormPlace {
  /** The chapter's active schools, oldest link first. */
  schools: { id: string; name: string; domains: string[] }[];
  /** Its accepted, verified council at one of them, or null. */
  council: { id: string; name: string } | null;
}

/** What a verified person's form is filled with: their last answers. */
export interface InterestFormPrefill {
  first_name: string;
  last_name: string;
  preferred_name: string | null;
  class_year: number | null;
  phone: string | null;
}

/**
 * Interest forms (#5977, `ifc-recruitment.md` § Chapter interest forms).
 * An officer's reads and writes are keyed by the chapter; the public page's
 * by the form, whose slug it found. Codes, the submission and the push-up
 * run in the database functions, so each holds in one transaction.
 */
export interface IInterestFormRepository {
  /** The chapter's live form, or null. */
  findLiveForm(chapterId: string): Promise<ChapterInterestForm | null>;
  /**
   * Creates the chapter's live form. When another request made it first (the
   * one-live index), answers that one.
   */
  createForm(
    chapterId: string,
    slug: string,
    actor: string,
    isOpen: boolean,
  ): Promise<ChapterInterestForm>;
  updateForm(
    formId: string,
    chapterId: string,
    patch: InterestFormPatch,
  ): Promise<ChapterInterestForm>;
  /**
   * Retires the live form and opens its replacement at `slug` with the same
   * settings and labels. Null when the chapter had no live form.
   */
  replaceForm(
    chapterId: string,
    slug: string,
    actor: string,
  ): Promise<ChapterInterestForm | null>;
  /** The form at a slug, live or replaced; null for none. */
  findBySlug(slug: string): Promise<ChapterInterestForm | null>;

  findLabels(formId: string): Promise<ChapterInterestFormLabel[]>;
  /** Null when the form already has the label. */
  addLabel(
    formId: string,
    label: string,
  ): Promise<ChapterInterestFormLabel | null>;
  /** Whether a label of this form was removed. */
  removeLabel(formId: string, labelId: string): Promise<boolean>;

  /**
   * The recruitment contacts role from the Recruitment settings
   * (`rush_settings.contacts_role_id`, #6293), or null for none.
   */
  findContactsRoleId(chapterId: string): Promise<string | null>;

  findPlace(chapterId: string): Promise<InterestFormPlace>;

  startCode(params: {
    formId: string;
    email: string;
    codeSalt: string;
    codeHash: string;
    ipHash: string | null;
    ttlSeconds: number;
    windowSeconds: number;
    maxPerAddress: number;
    maxPerIp: number;
    cooldownSeconds: number;
  }): Promise<StartInterestFormCodeResult>;
  /** Deletes an open code whose email didn't go out. */
  discardCode(formId: string, verificationId: string): Promise<void>;
  /** The address's newest code on the form, open or closed. */
  findLatestCode(
    formId: string,
    email: string,
  ): Promise<InterestFormVerification | null>;
  confirmCode(params: {
    formId: string;
    verificationId: string;
    codeHash: string;
    proofHash: string;
    proofTtlSeconds: number;
    maxAttempts: number;
  }): Promise<ConfirmInterestFormCodeResult>;
  /** The details last given for this address at this chapter or school. */
  findPrefill(
    chapterId: string,
    schoolIds: string[],
    email: string,
  ): Promise<InterestFormPrefill | null>;

  submit(params: {
    formId: string;
    verificationId: string;
    proofHash: string;
    firstName: string;
    lastName: string;
    preferredName: string | null;
    classYear: number | null;
    phone: string | null;
    answers: Record<string, string | string[]>;
    referrerText: string | null;
    sourceLabel: string | null;
    consentVersion: string;
    consentBoxes: string[];
    withdrawTokenHash: string;
    withdrawTtlSeconds: number;
  }): Promise<SubmitInterestFormResult>;
  /** A council's form but the form itself; null when it isn't a council. */
  findCouncilState(councilId: string): Promise<CouncilInterestFormState | null>;
  /** The listed chapters a verified address is already interested in. */
  findCouncilPicks(councilId: string, email: string): Promise<string[]>;
  /** The whole submission of a council's form, in one transaction. */
  submitToCouncil(params: {
    formId: string;
    verificationId: string;
    proofHash: string;
    firstName: string;
    lastName: string;
    preferredName: string | null;
    classYear: number | null;
    phone: string | null;
    chapterIds: string[];
    /** Unticked: withdrawn from, unless they joined. */
    leftChapterIds: string[];
    sourceLabel: string | null;
    consentVersion: string;
    consentBoxes: string[];
    withdrawTokenHash: string;
    withdrawTtlSeconds: number;
  }): Promise<SubmitCouncilInterestFormResult>;

  previewWithdrawal(tokenHash: string): Promise<InterestFormWithdrawalPreview>;
  withdraw(
    tokenHash: string,
    scope: InterestFormWithdrawalScope,
  ): Promise<InterestFormWithdrawalResult>;

  pushUpChapter(chapterId: string): Promise<PushUpChapterFormResult>;

  /**
   * The owed push-up emails that are due, up to `limit`, each claimed for
   * one try (its count raised, its next try pushed back) so one replica
   * sends it (#5985).
   */
  claimPushUpEmails(limit: number): Promise<ClaimedPushUpEmail[]>;

  /** Clears what the chapter owes these PNMs: the push-up email went. */
  markPushUpEmailed(chapterId: string, pnmIds: string[]): Promise<void>;

  /**
   * The hand-added namesake a candidate's submission offered to link, while
   * it is still one: hand-added, in the chapter, and linked to nobody (no
   * PNM, and no submission pointing at it).
   */
  findNamesakeOffer(
    chapterId: string,
    candidateId: string,
  ): Promise<InterestFormNamesake | null>;

  /**
   * A candidate and the hand-added one its form offers, with the member
   * each is linked to, if any.
   */
  findProspectPair(
    chapterId: string,
    candidateId: string,
  ): Promise<{ id: string; user_id: string | null }[]>;

  /** Folds the form-created candidate into its offered namesake. */
  linkNamesake(
    chapterId: string,
    candidateId: string,
  ): Promise<LinkInterestFormNamesakeResult>;

  /** "Not the same person": the candidate's submissions offer no link. */
  dismissNamesake(chapterId: string, candidateId: string): Promise<void>;

  /**
   * Confirms or dismisses the member a submission's referrer text named.
   * Answers false when the submission names nobody (any more).
   */
  confirmReferrer(
    chapterId: string,
    submissionId: string,
    actorId: string,
  ): Promise<boolean>;
  dismissReferrer(chapterId: string, submissionId: string): Promise<boolean>;

  /** When a candidate first signed up: their oldest submission still stored. */
  findFirstSubmission(
    chapterId: string,
    candidateId: string,
  ): Promise<{ id: string; created_at: string } | null>;

  /** A candidate's newest submission at the chapter, or null. */
  findLatestSubmission(
    chapterId: string,
    candidateId: string,
  ): Promise<InterestFormSubmission | null>;
}
