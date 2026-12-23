/**
 * A chapter's interest form (#5977, `ifc-recruitment.md` § Chapter interest
 * forms; `20261125005308_chapter_interest_forms.sql`). Every table is RLS on
 * with no policies, reached only through the service-role client.
 */
import type { TenantKind } from '@repo/validation';
import type { FormQuestion } from '../utils/form-card-rules';

/** A row of `chapter_interest_forms`. */
export interface ChapterInterestForm {
  id: string;
  chapter_id: string;
  /** The public page is `/f/<slug>`; never reused. */
  slug: string;
  is_open: boolean;
  blurb: string | null;
  /** The chapter's own questions, the chat form card's shape (#3926). */
  questions: FormQuestion[];
  ask_referrer: boolean;
  /** Set when the chapter replaced the form; its slug stops answering. */
  replaced_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

/** A row of `chapter_interest_form_labels`: one QR source label. */
export interface ChapterInterestFormLabel {
  id: string;
  form_id: string;
  label: string;
  created_at: string;
}

export type InterestFormVerificationOutcome =
  'verified' | 'superseded' | 'exhausted' | 'used';

/** A row of `interest_form_verifications`: one code sent from the form. */
export interface InterestFormVerification {
  id: string;
  form_id: string;
  email: string;
  code_salt: string;
  code_hash: string;
  ip_hash: string | null;
  attempts: number;
  expires_at: string;
  closed_at: string | null;
  outcome: InterestFormVerificationOutcome | null;
  proof_hash: string | null;
  proof_expires_at: string | null;
  created_at: string;
}

/** A row of `interest_form_submissions`, with its consent record. */
export interface InterestFormSubmission {
  id: string;
  form_id: string;
  chapter_id: string;
  pnm_id: string | null;
  candidate_id: string | null;
  email: string;
  first_name: string;
  last_name: string;
  preferred_name: string | null;
  class_year: number | null;
  phone: string | null;
  /** Answers keyed by question id, as `normalizeFormAnswers` stores them. */
  answers: Record<string, string | string[]>;
  /** The questions as the form asked them when this was sent. */
  questions: FormQuestion[];
  referrer_text: string | null;
  referrer_user_id: string | null;
  /** When and by whom the chapter confirmed `referrer_user_id` (#5985). */
  referrer_confirmed_at: string | null;
  referrer_confirmed_by: string | null;
  link_candidate_id: string | null;
  source_label: string | null;
  consent_version: string;
  consent_boxes: string[];
  /** The emailed withdraw link's token, hashed; spent by the withdrawal. */
  withdraw_token_hash: string | null;
  withdraw_expires_at: string | null;
  consented_at: string;
  created_at: string;
}

/** What `start_interest_form_code` answers. */
export interface StartInterestFormCodeResult {
  ok: boolean;
  reason?:
    | 'form_closed'
    | 'wrong_domain'
    | 'school_not_verifiable'
    | 'cooldown'
    | 'address_limit'
    | 'ip_limit';
  id?: string;
  expires_at?: string;
  retry_after_seconds?: number;
}

/** What `confirm_interest_form_code` answers. */
export interface ConfirmInterestFormCodeResult {
  ok: boolean;
  reason?: 'no_code' | 'expired' | 'too_many_attempts' | 'wrong_code';
  attempts_left?: number;
  email?: string;
}

/** What `submit_interest_form` answers. */
export interface SubmitInterestFormResult {
  ok: boolean;
  reason?: string;
  submission_id?: string;
  chapter_id?: string;
  pnm_id?: string | null;
  candidate_id?: string;
  candidate_created?: boolean;
  /** They had withdrawn, and signing up again put them back in New (#8610). */
  candidate_reopened?: boolean;
  pushed_up?: boolean;
  council_id?: string | null;
  email?: string;
  display_name?: string;
}

/**
 * What `council_interest_form_state` answers: everything about a council's
 * form (#8802) but the form itself.
 */
export interface CouncilInterestFormState {
  approved: boolean;
  /** Approved, recruiting, and in an open season. */
  takes_signups: boolean;
  /** When the next season opens, while none is open. */
  opens_at: string | null;
  school: { id: string; name: string; domains: string[] } | null;
  /** The chapters it lists, by name. */
  chapters: {
    id: string;
    name: string;
    branding: Record<string, unknown> | null;
    accent_color: string | null;
  }[];
  /** Accepted chapters it can't list, by name: Recruitment is off there. */
  left_off: string[];
}

/** One ticked chapter in `submit_council_interest_form`'s answer. */
export interface CouncilInterestFormPick {
  chapter_id: string;
  candidate_id: string;
  /** New to the chapter: made now, or back after withdrawing. */
  new: boolean;
  /** The first submission the chapter holds for them. */
  first: boolean;
  display_name: string;
}

/** What `submit_council_interest_form` answers. */
export interface SubmitCouncilInterestFormResult {
  ok: boolean;
  reason?: string;
  pnm_id?: string;
  email?: string;
  submitted_at?: string;
  picks?: CouncilInterestFormPick[];
}

/** One PNM `push_up_chapter_form_interests` added to a master list. */
export interface PushedUpPnm {
  pnm_id: string;
  email: string;
  first_name: string;
}

/**
 * One owed push-up email `claim_push_up_emails` handed out for a try
 * (#5985). `council_name` is null when the PNM's registration is gone.
 */
export interface ClaimedPushUpEmail {
  interest_id: string;
  pnm_id: string;
  chapter_id: string;
  email: string;
  first_name: string;
  chapter_name: string;
  council_name: string | null;
  /** Tries so far, this one included. */
  attempts: number;
  /** This is the last try: if it fails, the row stays recorded as not sent. */
  last_try: boolean;
}

/** What `link_interest_form_namesake` answers (#5985). */
export interface LinkInterestFormNamesakeResult {
  ok: boolean;
  reason?: 'not_found' | 'no_namesake' | 'has_bid' | 'vote_running';
  /** The hand-added candidate the form's one was folded into. */
  candidate_id?: string;
}

/** A hand-added candidate a submission offered to link, as the page shows it. */
export interface InterestFormNamesake {
  id: string;
  display_name: string;
}

/** What `push_up_chapter_form_interests` answers. */
export interface PushUpChapterFormResult {
  council_id: string | null;
  pushed: PushedUpPnm[];
}

/** What `preview_interest_form_withdrawal` answers. */
export interface InterestFormWithdrawalPreview {
  ok: boolean;
  reason?: 'bad_token';
  kind?: TenantKind;
  chapter_name?: string;
  /** Whether the address has a school-wide record "everywhere" deletes. */
  at_school?: boolean;
}

export type InterestFormWithdrawalScope = 'chapter' | 'everywhere';

/** What `withdraw_interest_form` answers. */
export interface InterestFormWithdrawalResult {
  ok: boolean;
  reason?: 'bad_token' | 'bad_scope';
  candidates?: number;
}
