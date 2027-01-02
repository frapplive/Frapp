import { randomBytes, randomInt } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  COUNCIL_FORM_COPY,
  COUNCIL_RECRUITMENT_OFF_CODE,
  councilFormConsentText,
  INTEREST_FORM_AGREE_BOX,
  INTEREST_FORM_AGREE_LABEL,
  INTEREST_FORM_BLURB_MAX_LENGTH,
  INTEREST_FORM_CODE_LENGTH,
  INTEREST_FORM_CODE_MAX_ATTEMPTS,
  INTEREST_FORM_CODE_RESEND_SECONDS,
  INTEREST_FORM_CODE_TTL_SECONDS,
  INTEREST_FORM_CODE_WINDOW_SECONDS,
  INTEREST_FORM_CODES_PER_ADDRESS,
  INTEREST_FORM_CODES_PER_IP,
  INTEREST_FORM_CONSENT_VERSION,
  INTEREST_FORM_CONSENT_VERSIONS,
  INTEREST_FORM_LABEL_PATTERN,
  INTEREST_FORM_LABELS_MAX,
  INTEREST_FORM_PHONE_MAX_LENGTH,
  INTEREST_FORM_PHONE_MIN_LENGTH,
  INTEREST_FORM_PROOF_TTL_SECONDS,
  INTEREST_FORM_QUESTIONS_MAX,
  INTEREST_FORM_REFUSAL,
  INTEREST_FORM_REFUSAL_COPY,
  INTEREST_FORM_SETTINGS_COPY,
  INTEREST_FORM_WITHDRAW_COPY,
  INTEREST_FORM_WITHDRAW_TTL_SECONDS,
  interestFormWithdrawUrl,
  INTEREST_FORM_COPY,
  interestFormConsentText,
  interestFormPath,
  interestFormSensitiveLine,
  interestFormSensitiveTopic,
  isPlainSchoolEmail,
  normalizeInterestFormLabel,
  schoolRateLimitedLine,
  schoolWrongDomainLine,
  type ConsentRun,
  type TenantKind,
  runsRecruitment,
} from '@repo/validation';
import { chapterCardMarkText } from '#domain/utils/chapter-card-mark';
import { EMAIL_PROVIDER } from '#domain/adapters/email.interface';
import type { IEmailProvider } from '#domain/adapters/email.interface';
import { SystemPermissions } from '#domain/constants/permissions';
import type { Chapter } from '#domain/entities/chapter.entity';
import type {
  ChapterInterestForm,
  ChapterInterestFormLabel,
  CouncilInterestFormState,
  InterestFormSubmission,
  InterestFormWithdrawalScope,
} from '#domain/entities/interest-form.entity';
import {
  CHAPTER_REPOSITORY,
  type IChapterRepository,
} from '#domain/repositories/chapter.repository.interface';
import {
  INTEREST_FORM_REPOSITORY,
  type IInterestFormRepository,
  type InterestFormPatch,
  type InterestFormPlace,
  type InterestFormPrefill,
} from '#domain/repositories/interest-form.repository.interface';
import {
  USER_REPOSITORY,
  type IUserRepository,
} from '#domain/repositories/user.repository.interface';
import {
  normalizeFormAnswers,
  normalizeFormQuestions,
  type FormQuestion,
} from '#domain/utils/form-card-rules';
import { resolveAppOrigin } from '../../infrastructure/email/invite-link.util';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import { EMAIL_SEND_CONCURRENCY } from './email-send-pool';
import { NotificationService } from './notification.service';
import { hashCodeIp, hashSchoolCode } from './affiliation/school.service';
import { RbacService } from './rbac.service';
import { RushSignupsCardService } from './rush-signups-card.service';
import {
  ConflictError,
  InvalidInputError,
  NotAllowedError,
  NotFoundError,
  RateLimitedError,
  UnavailableError,
} from '#domain/errors/domain-error';
import { mapWithConcurrency } from '#domain/utils/map-with-concurrency';

/** The officer's view of the form on the Recruitment module page. */
export interface InterestFormSettingsView {
  /** False for an NPHC chapter, which never gets a form. */
  offered: boolean;
  form: {
    id: string;
    slug: string;
    path: string;
    is_open: boolean;
    blurb: string | null;
    questions: FormQuestion[];
    ask_referrer: boolean;
    updated_at: string;
  } | null;
  labels: { id: string; label: string; path: string }[];
}

/** The council's form on its Recruitment page (#8802). */
export interface CouncilFormSettingsView {
  form: { id: string; slug: string; path: string; is_open: boolean };
  labels: { id: string; label: string; path: string }[];
  approved: boolean;
  /** Whether the page takes sign-ups now: approved, open, and in season. */
  takes_signups: boolean;
  /** When the next season opens, while none is open. */
  opens_at: string | null;
  /** How many chapters it lists. */
  chapters: number;
  /** Accepted chapters it can't list, by name: Recruitment is off there. */
  left_off: string[];
}

/** What the public page reads: the form's public fields only. */
export interface PublicInterestFormView {
  slug: string;
  /** Whose form it is; `chapter` below is the council for a council's. */
  kind: TenantKind;
  is_open: boolean;
  /** When a council's sign-ups open, while they aren't; null otherwise. */
  opens_at: string | null;
  /** The chapters a council's form lists to pick from; empty for a chapter's. */
  chapters: {
    id: string;
    name: string;
    mark_text: string | null;
    accent_color: string | null;
  }[];
  chapter: {
    name: string;
    university: string;
    mark_text: string | null;
    accent_color: string | null;
  };
  blurb: string | null;
  questions: FormQuestion[];
  ask_referrer: boolean;
  /** The source label from the QR code, when the form has it. */
  source_label: string | null;
  verify: {
    /** The school whose address the code goes to; null for any address. */
    school_name: string | null;
    domains: string[];
  };
  consent: {
    version: string;
    runs: ConsentRun[];
    agree_label: string;
  };
}

export interface InterestFormCodeSent {
  email: string;
  expires_at: string;
  resend_after_seconds: number;
}

export interface InterestFormVerified {
  email: string;
  /** Spent once by the submission; good for `INTEREST_FORM_PROOF_TTL_SECONDS`. */
  proof: string;
  prefill: InterestFormPrefill | null;
  /** The chapters on a council's form they already picked, on any form. */
  chapter_ids: string[];
}

export interface InterestFormSubmitInput {
  proof: string;
  first_name: string;
  last_name: string;
  preferred_name?: string | null;
  class_year?: number | null;
  phone?: string | null;
  answers?: Record<string, unknown>;
  /** The chapters ticked on a council's form. */
  chapter_ids?: string[];
  /** The ones they had picked before and unticked. */
  left_chapter_ids?: string[];
  referrer?: string | null;
  source_label?: string | null;
  agree: boolean;
  /** The version of the consent text the page showed. */
  consent_version?: string;
}

export interface InterestFormSubmitted {
  chapter_name: string;
  /** The chapters a council's form gave their details to, by name. */
  chapters: string[];
}

/** A candidate's newest form submission, as the chapter reads it. */
export interface CandidateFormView {
  submitted_at: string;
  email: string;
  first_name: string;
  last_name: string;
  preferred_name: string | null;
  class_year: number | null;
  phone: string | null;
  source_label: string | null;
  referrer_text: string | null;
  referrer_suggestion: { user_id: string; display_name: string } | null;
  /** Whether a member confirmed `referrer_suggestion` (#5985). */
  referrer_confirmed: boolean;
  /**
   * A hand-added candidate of the same name the chapter is asked to link
   * (`rush:add`), while it still can be; null for none.
   */
  namesake: { candidate_id: string; display_name: string } | null;
  answers: { question: string; answer: string }[];
}

/**
 * A salted SHA-256, hex: the code with its row's salt, a proof with its
 * verification's id. #5929's school code hash, one rule for both.
 */
export const hashInterestFormSecret = hashSchoolCode;

/** The IP the form's ceilings count by, hashed (`hashCodeIp`'s caveat holds). */
export function hashInterestFormIp(ip: string | undefined): string | null {
  return hashCodeIp(ip, 'interest-form-ip');
}

/** Chapters told at once about one council sign-up: a few database trips each. */
const TELL_CONCURRENCY = 8;

/** Owed push-up emails one sweep tick tries, across every chapter. */
export const PUSH_UP_EMAIL_RETRY_BATCH = 50;

/** The namesake offer is gone: linked, dismissed, or the row removed since. */
function namesakeGone(): ConflictError {
  return new ConflictError({
    code: INTEREST_FORM_REFUSAL.noNamesake,
    message: 'That prospect is no longer offered as the same person.',
  });
}

/**
 * Nobody answers about themself, as with notes and follow-ups: not on a
 * prospect they are linked to, nor on the sign-up it may be the same as.
 */
function refuseSelf(
  prospects: readonly { user_id: string | null }[],
  actorId: string,
): void {
  if (prospects.some((prospect) => prospect.user_id === actorId)) {
    throw new NotAllowedError("You can't answer this about yourself");
  }
}

/** A form slug: 10 characters a printed QR code and a phone both read cleanly. */
const SLUG_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
const SLUG_LENGTH = 10;

const SLUG_DIGITS = '23456789';

/**
 * Always holds a digit, so analytics never mistakes the slug for a screen
 * name (`SCREEN_SEGMENT` in `@repo/observability`'s `analytics-path.ts`
 * keeps an all-letter segment) and records `/f/[id]`.
 */
export function mintInterestFormSlug(): string {
  const chars: string[] = [];
  for (let i = 0; i < SLUG_LENGTH; i += 1) {
    chars.push(SLUG_ALPHABET[randomInt(0, SLUG_ALPHABET.length)]);
  }
  chars[randomInt(0, SLUG_LENGTH)] =
    SLUG_DIGITS[randomInt(0, SLUG_DIGITS.length)];
  return chars.join('');
}

/** `<verification uuid>.<43-character secret>`; anything else is refused before the database. */
const PROOF_SHAPE =
  /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.([A-Za-z0-9_-]{43})$/;
const SLUG_SHAPE = /^[a-z0-9]{8,32}$/;

function rateLimited(code: string, message: string): RateLimitedError {
  return new RateLimitedError({ code, message });
}

function formNotFound(): NotFoundError {
  return new NotFoundError({
    code: INTEREST_FORM_REFUSAL.notFound,
    message: INTEREST_FORM_COPY.notFoundBody,
  });
}

function formClosed(): ConflictError {
  return new ConflictError({
    code: INTEREST_FORM_REFUSAL.closed,
    message: INTEREST_FORM_COPY.closedBody,
  });
}

/** The words on a council's page while it takes no sign-ups. */
function councilFormClosed(): ConflictError {
  return new ConflictError({
    code: INTEREST_FORM_REFUSAL.closed,
    message: COUNCIL_FORM_COPY.closedTitle,
  });
}

function isCouncil(tenant: Chapter): boolean {
  return tenant.kind === 'council';
}

/**
 * Whether the tenant has a form at all. A council's also needs approval and
 * an open season before it takes anyone (`interest_form_chapter_ok`), which
 * its page says rather than answering 404.
 */
function hasForm(tenant: Chapter | null): tenant is Chapter {
  if (!tenant) return false;
  return isCouncil(tenant)
    ? runsRecruitment(tenant.recruitment_model)
    : chapterTakesInterest(tenant);
}

/** Whether the chapter may take interest at all (`interest_form_chapter_ok`). */
function chapterTakesInterest(chapter: Chapter | null): chapter is Chapter {
  return (
    !!chapter &&
    (chapter.kind ?? 'chapter') === 'chapter' &&
    chapter.org_archetype !== 'nphc' &&
    chapter.enabled_modules?.rush !== false
  );
}

/**
 * A chapter's interest form (#5977, `spec/behavior/ifc-recruitment.md`
 * § Chapter interest forms), and a council's (#8802, § The council's form),
 * which is the same page with chapters to tick: its settings for `rush:manage`, the public
 * page at `/f/<form-slug>`, the one-time code that comes first,
 * the submission, and telling the chapter.
 *
 * The code is #5929's pattern (six digits, salted hash, ceilings counted by
 * the database under locks), keyed on the form rather than an account,
 * since a PNM has none. A matched code mints a proof, `<id>.<secret>`; the
 * submission spends it once, so every submission is one verified address's
 * own, and the per-address and per-IP code ceilings are the submission
 * ceilings too. Everything the submission writes happens in
 * `submit_interest_form`, one transaction; the push and inbox item, and the
 * emails, follow it and never fail it.
 */
@Injectable()
export class InterestFormService {
  private readonly logger = new Logger(InterestFormService.name);

  constructor(
    @Inject(INTEREST_FORM_REPOSITORY)
    private readonly forms: IInterestFormRepository,
    @Inject(CHAPTER_REPOSITORY) private readonly chapters: IChapterRepository,
    @Inject(USER_REPOSITORY) private readonly users: IUserRepository,
    @Inject(EMAIL_PROVIDER) private readonly email: IEmailProvider,
    private readonly rbac: RbacService,
    private readonly notifications: NotificationService,
    private readonly config: ConfigService,
    private readonly signupsCard: RushSignupsCardService,
  ) {}

  // The chapter's side ---------------------------------------------------------

  /**
   * The form's settings. The form exists as soon as the Rush module is on
   * (§ Every chapter has one), so the first read writes it, closed.
   */
  async getSettings(
    chapterId: string,
    actor: string,
  ): Promise<InterestFormSettingsView> {
    const chapter = await this.chapters.findById(chapterId);
    if (!chapterTakesInterest(chapter)) {
      return { offered: false, form: null, labels: [] };
    }
    const form = await this.liveForm(chapter, actor);
    return this.settingsView(form);
  }

  /**
   * The council's form (#8802). Written open on the first read: a season's
   * dates, not a switch, decide when it takes sign-ups.
   */
  async getCouncilSettings(
    councilId: string,
    actor: string,
  ): Promise<CouncilFormSettingsView> {
    const form = await this.offeredForm(councilId, actor);
    const [{ labels }, state] = await Promise.all([
      this.settingsView(form),
      this.councilState(councilId),
    ]);
    return {
      form: {
        id: form.id,
        slug: form.slug,
        path: interestFormPath(form.slug),
        is_open: form.is_open,
      },
      labels,
      approved: state.approved,
      takes_signups: form.is_open && state.takes_signups,
      opens_at: state.opens_at,
      chapters: state.chapters.length,
      left_off: state.left_off,
    };
  }

  async updateSettings(
    chapterId: string,
    actor: string,
    input: {
      is_open?: boolean;
      blurb?: string | null;
      questions?: unknown[];
      ask_referrer?: boolean;
    },
  ): Promise<InterestFormSettingsView> {
    const form = await this.offeredForm(chapterId, actor);
    const patch: InterestFormPatch = {};
    if (input.is_open !== undefined) patch.is_open = input.is_open;
    if (input.ask_referrer !== undefined) {
      patch.ask_referrer = input.ask_referrer;
    }
    if (input.blurb !== undefined) {
      const blurb = input.blurb?.trim() ?? '';
      if (blurb.length > INTEREST_FORM_BLURB_MAX_LENGTH) {
        throw new InvalidInputError(
          `The blurb can be at most ${INTEREST_FORM_BLURB_MAX_LENGTH} characters`,
        );
      }
      patch.blurb = blurb || null;
    }
    if (input.questions !== undefined) {
      patch.questions = this.checkQuestions(input.questions);
    }
    const updated = Object.keys(patch).length
      ? await this.forms.updateForm(form.id, chapterId, patch)
      : form;
    return this.settingsView(updated);
  }

  async addLabel(
    chapterId: string,
    actor: string,
    raw: string,
  ): Promise<InterestFormSettingsView> {
    const form = await this.offeredForm(chapterId, actor);
    const label = normalizeInterestFormLabel(raw);
    if (!INTEREST_FORM_LABEL_PATTERN.test(label)) {
      throw new InvalidInputError({
        code: INTEREST_FORM_REFUSAL.invalidLabel,
        message: 'Name the code with letters or digits, such as tabling-quad.',
      });
    }
    const labels = await this.forms.findLabels(form.id);
    if (labels.length >= INTEREST_FORM_LABELS_MAX) {
      throw new InvalidInputError({
        code: INTEREST_FORM_REFUSAL.tooManyLabels,
        message: `A form can have at most ${INTEREST_FORM_LABELS_MAX} QR codes.`,
      });
    }
    const added = await this.forms.addLabel(form.id, label);
    if (!added) {
      throw new ConflictError({
        code: INTEREST_FORM_REFUSAL.labelExists,
        message: `The form already has a ${label} code.`,
      });
    }
    return this.settingsView(form);
  }

  async removeLabel(
    chapterId: string,
    actor: string,
    labelId: string,
  ): Promise<InterestFormSettingsView> {
    const form = await this.offeredForm(chapterId, actor);
    const removed = await this.forms.removeLabel(form.id, labelId);
    if (!removed) throw new NotFoundError('No such QR code');
    return this.settingsView(form);
  }

  /**
   * Replaces the form: its slug and every printed code stop answering, and
   * a new slug takes their place with the same settings and labels.
   */
  async replace(
    chapterId: string,
    actor: string,
  ): Promise<InterestFormSettingsView> {
    await this.offeredForm(chapterId, actor);
    const next = await this.forms.replaceForm(
      chapterId,
      mintInterestFormSlug(),
      actor,
    );
    return this.settingsView(
      next ?? (await this.offeredForm(chapterId, actor)),
    );
  }

  /** A candidate's newest form submission, for the candidate's page. */
  async candidateForm(
    chapterId: string,
    candidateId: string,
  ): Promise<CandidateFormView | null> {
    const submission = await this.forms.findLatestSubmission(
      chapterId,
      candidateId,
    );
    if (!submission) return null;
    // The questions as the PNM saw them: an officer may have since retitled,
    // retyped or removed one, and the answers belong to the asked words.
    const questions = submission.questions ?? [];
    const [referrer, namesake] = await Promise.all([
      submission.referrer_user_id
        ? this.users.findById(submission.referrer_user_id)
        : Promise.resolve(null),
      this.forms.findNamesakeOffer(chapterId, candidateId),
    ]);
    return {
      submitted_at: submission.created_at,
      email: submission.email,
      first_name: submission.first_name,
      last_name: submission.last_name,
      preferred_name: submission.preferred_name,
      class_year: submission.class_year,
      phone: submission.phone,
      source_label: submission.source_label,
      referrer_text: submission.referrer_text,
      referrer_suggestion: referrer
        ? { user_id: referrer.id, display_name: referrer.display_name }
        : null,
      referrer_confirmed:
        referrer !== null && !!submission.referrer_confirmed_at,
      namesake: namesake
        ? { candidate_id: namesake.id, display_name: namesake.display_name }
        : null,
      answers: answerLines(questions, submission),
    };
  }

  /**
   * "Same person": folds the form-created candidate into the hand-added one
   * of the same name its submission offered (§ What a submission does, 3).
   * Answers the candidate that remains, the hand-added one.
   */
  async linkNamesake(
    chapterId: string,
    candidateId: string,
    actorId: string,
  ): Promise<{ candidate_id: string }> {
    refuseSelf(
      await this.forms.findProspectPair(chapterId, candidateId),
      actorId,
    );
    const result = await this.forms.linkNamesake(chapterId, candidateId);
    if (result.ok && result.candidate_id) {
      return { candidate_id: result.candidate_id };
    }
    if (result.reason === 'not_found') {
      throw new NotFoundError('Prospect not found');
    }
    if (result.reason === 'has_bid') {
      // The link keeps the other prospect's marks, so this one's would be lost.
      throw new ConflictError({
        code: INTEREST_FORM_REFUSAL.namesakeHasBid,
        message:
          'This prospect was given a bid or joined. Undo that before linking them.',
      });
    }
    if (result.reason === 'vote_running') {
      throw new ConflictError({
        code: INTEREST_FORM_REFUSAL.namesakeInVote,
        message:
          'The chapter is voting on one of them. Link them once the vote ends.',
      });
    }
    throw namesakeGone();
  }

  /** "Not the same person": the offer goes, and both candidates stay. */
  async dismissNamesake(
    chapterId: string,
    candidateId: string,
    actorId: string,
  ): Promise<void> {
    refuseSelf(
      await this.forms.findProspectPair(chapterId, candidateId),
      actorId,
    );
    if (!(await this.forms.findNamesakeOffer(chapterId, candidateId))) {
      throw namesakeGone();
    }
    await this.forms.dismissNamesake(chapterId, candidateId);
  }

  /**
   * Confirms or dismisses the member the newest submission's "Who referred
   * you?" text named (§ Fields). Dismissing keeps the text.
   */
  async decideReferrer(
    chapterId: string,
    candidateId: string,
    actorId: string,
    decision: 'confirm' | 'dismiss',
  ): Promise<void> {
    const pair = await this.forms.findProspectPair(chapterId, candidateId);
    refuseSelf(
      pair.filter((prospect) => prospect.id === candidateId),
      actorId,
    );
    const submission = await this.forms.findLatestSubmission(
      chapterId,
      candidateId,
    );
    if (!submission) throw new NotFoundError('Prospect not found');
    const changed =
      decision === 'confirm'
        ? await this.forms.confirmReferrer(chapterId, submission.id, actorId)
        : await this.forms.dismissReferrer(chapterId, submission.id);
    if (!changed) {
      throw new ConflictError({
        code: INTEREST_FORM_REFUSAL.noReferrer,
        message: 'The form names no member as the referrer any more.',
      });
    }
  }

  /**
   * After a chapter's council link is accepted or a season opened: the chapter's form PNMs join the master list, and each
   * is emailed that their details went to the council (§ Before the
   * chapter's council link is accepted). Never throws: the step that
   * triggered it has already happened.
   */
  async pushUpChapter(chapterId: string): Promise<number> {
    try {
      const result = await this.forms.pushUpChapter(chapterId);
      if (!result.council_id || result.pushed.length === 0) return 0;
      const [chapter, council] = await Promise.all([
        this.chapters.findById(chapterId),
        this.chapters.findById(result.council_id),
      ]);
      // An email that doesn't go out here stays owed, and the sweep tries
      // it again (`retryPushUpEmails`).
      if (chapter && council) {
        const sent = await mapWithConcurrency(
          result.pushed,
          EMAIL_SEND_CONCURRENCY,
          (pnm) =>
            this.email.sendInterestFormPushedUpEmail({
              to: pnm.email,
              chapterName: chapter.name,
              councilName: council.name,
            }),
        );
        await this.clearOwedPushUpEmails(
          chapterId,
          result.pushed.filter((_, i) => sent[i]).map((pnm) => pnm.pnm_id),
        );
        const failed = sent.filter((ok) => !ok).length;
        if (failed > 0) {
          this.logger.warn(
            `${failed} of ${sent.length} push-up emails did not go out (chapter ${chapterId}); each is tried again`,
          );
        }
      }
      return result.pushed.length;
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'interest-form-push-up',
        message: `Could not push chapter ${chapterId}'s form PNMs up to its council`,
        error,
      });
      return 0;
    }
  }

  /**
   * The push-up emails still owed (#5985, item 6): each due one is claimed
   * for a try (one replica sends it) and, once it goes, cleared. A try that
   * fails is tried again later by the claim's back-off; after the last it is
   * left owed, as the record, and reported. Returns how many went and how
   * many didn't.
   */
  async retryPushUpEmails(
    limit = PUSH_UP_EMAIL_RETRY_BATCH,
  ): Promise<{ sent: number; failed: number }> {
    const claimed = await this.forms.claimPushUpEmails(limit);
    if (claimed.length === 0) return { sent: 0, failed: 0 };
    const sent = await mapWithConcurrency(
      claimed,
      EMAIL_SEND_CONCURRENCY,
      (owed) =>
        // No council left to name (its season or registration is gone):
        // nothing true to say, so nothing is owed.
        owed.council_name === null
          ? Promise.resolve(true)
          : this.email.sendInterestFormPushedUpEmail({
              to: owed.email,
              chapterName: owed.chapter_name,
              councilName: owed.council_name,
            }),
    );
    const byChapter = new Map<string, string[]>();
    claimed.forEach((owed, i) => {
      if (!sent[i]) return;
      byChapter.set(owed.chapter_id, [
        ...(byChapter.get(owed.chapter_id) ?? []),
        owed.pnm_id,
      ]);
    });
    for (const [chapterId, pnmIds] of byChapter) {
      await this.clearOwedPushUpEmails(chapterId, pnmIds);
    }
    const failed = claimed.filter((_, i) => !sent[i]);
    const gaveUp = failed.filter((owed) => owed.last_try).length;
    if (failed.length > 0) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'interest-form-push-up-email-retry',
        message: `${failed.length} of ${claimed.length} owed push-up emails did not go out${gaveUp > 0 ? `; ${gaveUp} reached the last try and stay recorded as not sent` : '; each is tried again later'}`,
      });
    }
    return { sent: claimed.length - failed.length, failed: failed.length };
  }

  /**
   * Clears the push-up emails that went. Never throws: the emails are out,
   * and a clear that fails only means the sweep sends them once more, so it
   * is reported as that, not as a failed push-up.
   */
  private async clearOwedPushUpEmails(
    chapterId: string,
    pnmIds: string[],
  ): Promise<void> {
    try {
      await this.forms.markPushUpEmailed(chapterId, pnmIds);
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'interest-form-push-up-email-clear',
        message: `${pnmIds.length} sent push-up emails were not cleared (chapter ${chapterId}); the sweep will send them again`,
        error,
      });
    }
  }

  // The public page --------------------------------------------------------------

  async getPublic(
    slug: string,
    sourceLabel?: string | null,
  ): Promise<PublicInterestFormView> {
    const { form, chapter } = await this.publicForm(slug);
    const [state, chapterPlace, labels] = await Promise.all([
      isCouncil(chapter) ? this.councilState(chapter.id) : null,
      isCouncil(chapter) ? null : this.forms.findPlace(chapter.id),
      this.forms.findLabels(form.id),
    ]);
    const place = chapterPlace ?? councilPlace(state);
    const label = sourceLabel ? normalizeInterestFormLabel(sourceLabel) : '';
    const school = place.schools[0] ?? null;
    const isOpen = form.is_open && (state === null || state.takes_signups);
    return {
      slug: form.slug,
      kind: chapter.kind ?? 'chapter',
      is_open: isOpen,
      // Nothing to wait for on a form that was stopped, or a council Frapp
      // hasn't approved.
      opens_at:
        form.is_open && state?.approved && !isOpen ? state.opens_at : null,
      chapters:
        isOpen && state
          ? state.chapters.map((listed) => ({
              id: listed.id,
              name: listed.name,
              mark_text: chapterCardMarkText({
                name: listed.name,
                branding: listed.branding ?? undefined,
              }),
              accent_color: listed.accent_color,
            }))
          : [],
      chapter: {
        name: chapter.name,
        university: chapter.university,
        mark_text: chapterCardMarkText(chapter),
        accent_color: chapter.accent_color,
      },
      blurb: form.blurb,
      questions: isOpen && !state ? form.questions : [],
      ask_referrer: form.ask_referrer && !state,
      source_label: labels.some((row) => row.label === label) ? label : null,
      verify: {
        school_name: school?.name ?? null,
        domains: place.schools.flatMap((row) => row.domains),
      },
      consent: {
        version: INTEREST_FORM_CONSENT_VERSION,
        runs: state
          ? councilFormConsentText({
              council: chapter.name,
              school: school?.name ?? chapter.university,
            })
          : interestFormConsentText(consentNames(chapter, place)),
        agree_label: INTEREST_FORM_AGREE_LABEL,
      },
    };
  }

  async startCode(
    slug: string,
    rawEmail: string,
    ip: string | undefined,
  ): Promise<InterestFormCodeSent> {
    const { form, chapter } = await this.publicForm(slug);
    if (!form.is_open) throw closedFor(chapter);
    const email = rawEmail.trim().toLowerCase();
    if (!isPlainSchoolEmail(email)) {
      throw new InvalidInputError({
        code: INTEREST_FORM_REFUSAL.invalidEmail,
        message: INTEREST_FORM_COPY.notAnEmail,
      });
    }

    const code = randomInt(0, 10 ** INTEREST_FORM_CODE_LENGTH)
      .toString()
      .padStart(INTEREST_FORM_CODE_LENGTH, '0');
    const salt = randomBytes(16).toString('hex');
    const result = await this.forms.startCode({
      formId: form.id,
      email,
      codeSalt: salt,
      codeHash: hashInterestFormSecret(salt, code),
      ipHash: hashInterestFormIp(ip),
      ttlSeconds: INTEREST_FORM_CODE_TTL_SECONDS,
      windowSeconds: INTEREST_FORM_CODE_WINDOW_SECONDS,
      maxPerAddress: INTEREST_FORM_CODES_PER_ADDRESS,
      maxPerIp: INTEREST_FORM_CODES_PER_IP,
      cooldownSeconds: INTEREST_FORM_CODE_RESEND_SECONDS,
    });

    if (!result.ok || !result.id || !result.expires_at) {
      switch (result.reason) {
        case 'form_closed':
          throw closedFor(chapter);
        case 'wrong_domain': {
          const place = await this.placeOf(chapter);
          throw new InvalidInputError({
            code: INTEREST_FORM_REFUSAL.wrongDomain,
            message: schoolWrongDomainLine(
              place.schools[0]?.name ?? 'school',
              place.schools.flatMap((row) => row.domains),
              email,
            ),
          });
        }
        case 'school_not_verifiable':
          throw new ConflictError({
            code: INTEREST_FORM_REFUSAL.unavailable,
            message: INTEREST_FORM_REFUSAL_COPY.unavailable,
          });
        case 'cooldown':
          throw rateLimited(
            INTEREST_FORM_REFUSAL.cooldown,
            schoolRateLimitedLine(result.retry_after_seconds ?? 30),
          );
        default:
          // address_limit, ip_limit: one sentence for both, so the refusal
          // doesn't say whose ceiling it is.
          throw rateLimited(
            INTEREST_FORM_REFUSAL.rateLimited,
            schoolRateLimitedLine(
              result.retry_after_seconds ?? INTEREST_FORM_CODE_WINDOW_SECONDS,
            ),
          );
      }
    }

    const sent = await this.email.sendInterestFormCodeEmail({
      to: email,
      code,
      chapterName: chapter.name,
      validMinutes: Math.round(INTEREST_FORM_CODE_TTL_SECONDS / 60),
    });
    if (!sent) {
      await this.forms.discardCode(form.id, result.id).catch(() => undefined);
      this.logger.warn(
        `Interest form code email did not go out (form ${form.id})`,
      );
      throw new UnavailableError({
        code: INTEREST_FORM_REFUSAL.sendFailed,
        message: INTEREST_FORM_REFUSAL_COPY.sendFailed,
      });
    }
    return {
      email,
      expires_at: result.expires_at,
      resend_after_seconds: INTEREST_FORM_CODE_RESEND_SECONDS,
    };
  }

  /**
   * Checks a typed code. On a match, answers the proof the submission
   * spends and, only now, the details this address last gave (verify
   * first: a stranger who types someone's address learns nothing).
   */
  async confirmCode(
    slug: string,
    rawEmail: string,
    rawCode: string,
  ): Promise<InterestFormVerified> {
    const { form, chapter } = await this.publicForm(slug);
    if (!form.is_open) throw closedFor(chapter);
    const email = rawEmail.trim().toLowerCase();
    const latest = await this.forms.findLatestCode(form.id, email);
    if (!latest) {
      throw new InvalidInputError({
        code: INTEREST_FORM_REFUSAL.noCode,
        message: INTEREST_FORM_REFUSAL_COPY.noCode,
      });
    }
    const secret = randomBytes(32).toString('base64url');
    const result = await this.forms.confirmCode({
      formId: form.id,
      verificationId: latest.id,
      codeHash: hashInterestFormSecret(latest.code_salt, rawCode.trim()),
      proofHash: hashInterestFormSecret(latest.id, secret),
      proofTtlSeconds: INTEREST_FORM_PROOF_TTL_SECONDS,
      maxAttempts: INTEREST_FORM_CODE_MAX_ATTEMPTS,
    });
    if (!result.ok) {
      switch (result.reason) {
        case 'expired':
          throw new InvalidInputError({
            code: INTEREST_FORM_REFUSAL.expired,
            message: INTEREST_FORM_REFUSAL_COPY.expired,
          });
        case 'too_many_attempts':
          throw rateLimited(
            INTEREST_FORM_REFUSAL.tooManyAttempts,
            INTEREST_FORM_REFUSAL_COPY.tooManyAttempts,
          );
        case 'wrong_code':
          throw new InvalidInputError({
            code: INTEREST_FORM_REFUSAL.wrongCode,
            message: INTEREST_FORM_REFUSAL_COPY.wrongCode,
          });
        default:
          throw new InvalidInputError({
            code: INTEREST_FORM_REFUSAL.noCode,
            message: INTEREST_FORM_REFUSAL_COPY.noCode,
          });
      }
    }
    const place = await this.placeOf(chapter);
    const [prefill, chapterIds] = await Promise.all([
      this.forms.findPrefill(
        chapter.id,
        place.schools.map((row) => row.id),
        email,
      ),
      isCouncil(chapter) ? this.forms.findCouncilPicks(chapter.id, email) : [],
    ]);
    return {
      email,
      proof: `${latest.id}.${secret}`,
      prefill,
      chapter_ids: chapterIds,
    };
  }

  async submit(
    slug: string,
    input: InterestFormSubmitInput,
  ): Promise<InterestFormSubmitted> {
    const { form, chapter } = await this.publicForm(slug);
    if (!form.is_open) throw closedFor(chapter);
    if (input.agree !== true) {
      throw new InvalidInputError({
        code: INTEREST_FORM_REFUSAL.consentRequired,
        message: INTEREST_FORM_REFUSAL_COPY.consentRequired,
      });
    }
    const proof = PROOF_SHAPE.exec(input.proof ?? '');
    if (!proof) throw badProof();
    const [, verificationId, secret] = proof;

    // Checked on the trimmed value, as stored: a phone counts digits.
    const phone = input.phone?.trim() || null;
    if (
      phone &&
      (phone.replace(/\D/g, '').length < INTEREST_FORM_PHONE_MIN_LENGTH ||
        phone.length > INTEREST_FORM_PHONE_MAX_LENGTH)
    ) {
      throw new InvalidInputError({
        code: INTEREST_FORM_REFUSAL.invalidAnswers,
        message: INTEREST_FORM_COPY.phoneInvalid,
      });
    }

    // The emailed "Withdraw or delete my info" link's token: only its hash
    // is stored, and spending it deletes the row that holds it.
    const withdrawToken = randomBytes(32).toString('base64url');
    const sent = {
      formId: form.id,
      verificationId,
      proofHash: hashInterestFormSecret(verificationId, secret),
      firstName: input.first_name.trim(),
      lastName: input.last_name.trim(),
      preferredName: input.preferred_name?.trim() || null,
      classYear: input.class_year ?? null,
      phone,
      sourceLabel: input.source_label?.trim() || null,
      consentVersion:
        input.consent_version ?? INTEREST_FORM_CONSENT_VERSIONS[0],
      consentBoxes: [INTEREST_FORM_AGREE_BOX],
      withdrawTokenHash: hashWithdrawToken(withdrawToken),
      withdrawTtlSeconds: INTEREST_FORM_WITHDRAW_TTL_SECONDS,
    };
    if (isCouncil(chapter)) {
      return this.submitToCouncil(
        chapter,
        form,
        {
          ...sent,
          chapterIds: [...new Set(input.chapter_ids ?? [])],
          leftChapterIds: [...new Set(input.left_chapter_ids ?? [])],
        },
        withdrawToken,
      );
    }

    const checked = normalizeFormAnswers(form.questions, input.answers ?? {});
    if ('error' in checked) {
      throw new InvalidInputError({
        code: INTEREST_FORM_REFUSAL.invalidAnswers,
        message: checked.error,
      });
    }
    const result = await this.forms.submit({
      ...sent,
      answers: checked.answers,
      referrerText: form.ask_referrer ? input.referrer?.trim() || null : null,
    });
    if (!result.ok || !result.candidate_id || !result.email) {
      throw this.submissionRefused(result.reason, chapter, form);
    }

    const name = result.display_name ?? input.first_name;
    const isNew =
      result.candidate_created === true || result.candidate_reopened === true;
    await this.tellChapter(chapter.id, result.candidate_id, {
      title: isNew ? 'New sign-up' : 'Sign-up updated',
      body: isNew
        ? `${name} filled in your sign-up form.`
        : `${name} sent your sign-up form again.`,
    });
    await this.cardSignUp(
      chapter.id,
      result.candidate_id,
      result.submission_id,
    );
    const council = result.council_id
      ? await this.chapters.findById(result.council_id).catch(() => null)
      : null;
    await this.email.sendInterestFormReceiptEmail({
      to: result.email,
      chapterName: chapter.name,
      formUrl: `${resolveAppOrigin(this.config)}${interestFormPath(form.slug)}`,
      councilName: council?.name ?? null,
      withdrawUrl: interestFormWithdrawUrl(
        resolveAppOrigin(this.config),
        withdrawToken,
      ),
    });
    return { chapter_name: chapter.name, chapters: [] };
  }

  /**
   * A council's form (#8802): the person joins the council's list, and lands
   * in New at each chapter they ticked. A chapter hears of someone new to it,
   * not of a form sent again; the council's own list is where its officers
   * look, so they get no push per sign-up.
   */
  private async submitToCouncil(
    council: Chapter,
    form: ChapterInterestForm,
    sent: Parameters<IInterestFormRepository['submitToCouncil']>[0],
    withdrawToken: string,
  ): Promise<InterestFormSubmitted> {
    const state = await this.councilState(council.id);
    const result = await this.forms.submitToCouncil(sent);
    if (!result.ok || !result.email || !result.picks) {
      throw this.submissionRefused(result.reason, council, form);
    }
    const names = new Map(state.chapters.map((c) => [c.id, c.name]));
    // Every ticked chapter, one the council only invited so far included.
    const chapters = sent.chapterIds
      .flatMap((id) => names.get(id) ?? [])
      .sort((a, b) => a.localeCompare(b));
    const origin = resolveAppOrigin(this.config);
    const at = new Date(result.submitted_at ?? Date.now());
    await Promise.all([
      mapWithConcurrency(result.picks, TELL_CONCURRENCY, async (pick) => {
        if (pick.new) {
          await this.tellChapter(pick.chapter_id, pick.candidate_id, {
            title: 'New sign-up',
            body: `${pick.display_name} picked your chapter on the ${council.name} form.`,
          });
        }
        if (pick.first) await this.signupsCard.addSignUp(pick.chapter_id, at);
      }),
      this.email.sendCouncilFormReceiptEmail({
        to: result.email,
        councilName: council.name,
        chapterNames: chapters,
        formUrl: `${origin}${interestFormPath(form.slug)}`,
        withdrawUrl: interestFormWithdrawUrl(origin, withdrawToken),
      }),
    ]);
    return { chapter_name: council.name, chapters };
  }

  /** Why the database refused a submission, as the page is told. */
  private submissionRefused(
    reason: string | undefined,
    tenant: Chapter,
    form: ChapterInterestForm,
  ): ConflictError | InvalidInputError {
    switch (reason) {
      case 'bad_proof':
        return badProof();
      case 'form_closed':
        return closedFor(tenant);
      case 'chapters_changed':
        return new ConflictError({
          code: INTEREST_FORM_REFUSAL.chaptersChanged,
          message: INTEREST_FORM_REFUSAL_COPY.chaptersChanged,
        });
      case 'consent_outdated':
        return new InvalidInputError({
          code: INTEREST_FORM_REFUSAL.consentRequired,
          message: INTEREST_FORM_REFUSAL_COPY.consentRequired,
        });
      default:
        // `wrong_domain`, `not_at_school`, `school_not_found`: the school
        // changed between the code and the submission.
        this.logger.warn(
          `Interest form submission refused (${reason ?? 'unknown'}, form ${form.id})`,
        );
        return new ConflictError({
          code: INTEREST_FORM_REFUSAL.unavailable,
          message: INTEREST_FORM_REFUSAL_COPY.unavailable,
        });
    }
  }

  // The withdraw link ----------------------------------------------------------------

  /**
   * What the link's page shows before the choice (§ The PNM's own view):
   * the chapter, and whether "everywhere" reaches a school-wide record. The
   * token reads nothing else.
   */
  async previewWithdrawal(
    token: string,
  ): Promise<{ kind: TenantKind; chapter_name: string; at_school: boolean }> {
    if (!WITHDRAW_TOKEN_SHAPE.test(token)) throw badWithdrawToken();
    const result = await this.forms.previewWithdrawal(hashWithdrawToken(token));
    if (!result.ok || !result.chapter_name) throw badWithdrawToken();
    return {
      kind: result.kind ?? 'chapter',
      chapter_name: result.chapter_name,
      at_school: result.at_school === true,
    };
  }

  /**
   * Withdraws the address from the chapter, or deletes its recruitment
   * information everywhere (`withdraw_interest_form`, one transaction). The
   * token is spent either way.
   */
  async withdraw(
    token: string,
    scope: InterestFormWithdrawalScope,
  ): Promise<void> {
    if (!WITHDRAW_TOKEN_SHAPE.test(token)) throw badWithdrawToken();
    const result = await this.forms.withdraw(hashWithdrawToken(token), scope);
    if (!result.ok) throw badWithdrawToken();
  }

  // Internals ---------------------------------------------------------------------

  /**
   * A push and an inbox item to `rush:manage` holders and the recruitment
   * contacts role; a holder of the role without `rush:view` is skipped
   * (§ What a submission does, 5). Best-effort: the submission stands.
   */
  private async tellChapter(
    chapterId: string,
    candidateId: string,
    words: { title: string; body: string },
  ): Promise<void> {
    try {
      const receivers = await this.receivers(chapterId);
      if (receivers.length === 0) return;
      await this.notifications.notifyMembers(chapterId, receivers, {
        ...words,
        priority: 'NORMAL',
        category: 'members',
        data: { target: { screen: 'rush', candidateId } },
      });
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'interest-form-notify',
        message: `Could not tell chapter ${chapterId} about a form submission`,
        error,
      });
    }
  }

  /**
   * Puts a sign-up on its day's card (#5985), at the time the database
   * stored it, so one made just before midnight goes on the day both apps
   * list it under. Only a prospect's first stored submission is a sign-up:
   * sending the form again changes answers, not who signed up, while one
   * who withdrew, whose submissions are deleted, signs up anew. Never
   * throws: the submission stands without the card.
   */
  private async cardSignUp(
    chapterId: string,
    candidateId: string,
    submissionId: string | undefined,
  ): Promise<void> {
    try {
      const first = await this.forms.findFirstSubmission(
        chapterId,
        candidateId,
      );
      if (!first || first.id !== submissionId) return;
      await this.signupsCard.addSignUp(chapterId, new Date(first.created_at));
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'interest-form-signups-card',
        message: `Could not read chapter ${chapterId}'s new sign-up for its card`,
        error,
      });
    }
  }

  /**
   * `rush:manage` holders, and the members holding the Recruitment settings'
   * contacts role (#6293; a Group until then, #5973) who hold `rush:view`.
   */
  private async receivers(chapterId: string): Promise<string[]> {
    // One chapter-wide resolve answers all three: who manages recruitment,
    // who can view it, and who holds the contacts role.
    const [roleId, access] = await Promise.all([
      this.forms.findContactsRoleId(chapterId),
      this.rbac.getChapterMemberAccess(chapterId),
    ]);
    const holds = (granted: ReadonlySet<string>, permission: string) =>
      granted.has('*') || granted.has(permission);
    return [
      ...new Set(
        access
          .filter(
            ({ permissions, role_ids }) =>
              holds(permissions, SystemPermissions.RUSH_MANAGE) ||
              (roleId !== null &&
                role_ids.includes(roleId) &&
                holds(permissions, SystemPermissions.RUSH_VIEW)),
          )
          .map(({ user_id }) => user_id),
      ),
    ];
  }

  private async settingsView(
    form: ChapterInterestForm,
  ): Promise<InterestFormSettingsView> {
    const labels = await this.forms.findLabels(form.id);
    return {
      offered: true,
      form: {
        id: form.id,
        slug: form.slug,
        path: interestFormPath(form.slug),
        is_open: form.is_open,
        blurb: form.blurb,
        questions: form.questions,
        ask_referrer: form.ask_referrer,
        updated_at: form.updated_at,
      },
      labels: labels.map((row: ChapterInterestFormLabel) => ({
        id: row.id,
        label: row.label,
        path: interestFormPath(form.slug, row.label),
      })),
    };
  }

  private checkQuestions(raw: unknown[]): FormQuestion[] {
    if (raw.length > INTEREST_FORM_QUESTIONS_MAX) {
      throw new InvalidInputError({
        code: INTEREST_FORM_REFUSAL.invalidQuestions,
        message: `A form can have at most ${INTEREST_FORM_QUESTIONS_MAX} questions of your own.`,
      });
    }
    const checked = normalizeFormQuestions(raw);
    if ('error' in checked) {
      throw new InvalidInputError({
        code: INTEREST_FORM_REFUSAL.invalidQuestions,
        message: checked.error,
      });
    }
    for (const question of checked.questions) {
      const words = [
        question.title,
        ...(question.options ?? []).map((option) => option.label),
      ].join(' ');
      const topic = interestFormSensitiveTopic(words);
      if (topic) {
        throw new InvalidInputError({
          code: INTEREST_FORM_REFUSAL.sensitiveQuestion,
          message: interestFormSensitiveLine(topic),
        });
      }
    }
    return checked.questions;
  }

  private async liveForm(
    tenant: Chapter,
    actor: string,
  ): Promise<ChapterInterestForm> {
    return (
      (await this.forms.findLiveForm(tenant.id)) ??
      (await this.forms.createForm(
        tenant.id,
        mintInterestFormSlug(),
        actor,
        isCouncil(tenant),
      ))
    );
  }

  private async councilState(
    councilId: string,
  ): Promise<CouncilInterestFormState> {
    const state = await this.forms.findCouncilState(councilId);
    if (!state) throw formNotFound();
    return state;
  }

  /** The schools the tenant's form proves an address for, and its council. */
  private async placeOf(tenant: Chapter): Promise<InterestFormPlace> {
    return isCouncil(tenant)
      ? councilPlace(await this.councilState(tenant.id))
      : this.forms.findPlace(tenant.id);
  }

  private async offeredForm(
    chapterId: string,
    actor: string,
  ): Promise<ChapterInterestForm> {
    const chapter = await this.chapters.findById(chapterId);
    if (!hasForm(chapter)) {
      if (chapter && isCouncil(chapter)) {
        throw new NotAllowedError({
          code: COUNCIL_RECRUITMENT_OFF_CODE,
          message: "Your council doesn't run recruitment on Frapp.",
        });
      }
      throw new ConflictError({
        code: INTEREST_FORM_REFUSAL.notOffered,
        message: INTEREST_FORM_SETTINGS_COPY.nphc,
      });
    }
    return this.liveForm(chapter, actor);
  }

  /**
   * The live form a slug names, and its chapter. A replaced form, an unknown
   * slug and a chapter that takes no interest all answer the same 404, so
   * the page tells a guesser nothing.
   */
  private async publicForm(
    slug: string,
  ): Promise<{ form: ChapterInterestForm; chapter: Chapter }> {
    if (!SLUG_SHAPE.test(slug)) throw formNotFound();
    const form = await this.forms.findBySlug(slug);
    if (!form || form.replaced_at) throw formNotFound();
    const chapter = await this.chapters.findById(form.chapter_id);
    if (!hasForm(chapter)) throw formNotFound();
    return { form, chapter };
  }
}

/** 32 random bytes, base64url: what the receipt email's link carries. */
const WITHDRAW_TOKEN_SHAPE = /^[A-Za-z0-9_-]{43}$/;

function hashWithdrawToken(token: string): string {
  return hashInterestFormSecret('interest-form-withdraw', token);
}

/** An unknown, spent or expired link: one answer, so it tells a guesser nothing. */
function badWithdrawToken(): InvalidInputError {
  return new InvalidInputError({
    code: INTEREST_FORM_REFUSAL.withdrawInvalid,
    message: INTEREST_FORM_WITHDRAW_COPY.invalidBody,
  });
}

function badProof(): InvalidInputError {
  return new InvalidInputError({
    code: INTEREST_FORM_REFUSAL.badProof,
    message: INTEREST_FORM_REFUSAL_COPY.badProof,
  });
}

/** The refusal for a form that takes nobody now, in its tenant's words. */
function closedFor(tenant: Chapter): ConflictError {
  return isCouncil(tenant) ? councilFormClosed() : formClosed();
}

function councilPlace(
  state: CouncilInterestFormState | null,
): InterestFormPlace {
  return { schools: state?.school ? [state.school] : [], council: null };
}

function consentNames(chapter: Chapter, place: InterestFormPlace) {
  const school = place.schools[0] ?? null;
  return {
    chapter: chapter.name,
    school: school?.name ?? null,
    council: school ? (place.council?.name ?? null) : null,
  };
}

/** The submission's answers, each as its question's words and the answer's. */
function answerLines(
  questions: readonly FormQuestion[],
  submission: InterestFormSubmission,
): { question: string; answer: string }[] {
  const lines: { question: string; answer: string }[] = [];
  for (const question of questions) {
    const raw = submission.answers[question.id];
    if (raw === undefined) continue;
    const labelOf = (id: string) =>
      question.options?.find((option) => option.id === id)?.label ?? id;
    const answer = Array.isArray(raw)
      ? raw.map(labelOf).join(', ')
      : question.type === 'yes_no'
        ? raw === 'yes'
          ? 'Yes'
          : 'No'
        : question.options
          ? labelOf(raw)
          : raw;
    lines.push({ question: question.title, answer });
  }
  return lines;
}
