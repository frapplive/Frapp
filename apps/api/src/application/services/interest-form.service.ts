import { randomBytes, randomInt } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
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
} from '@repo/validation';
import { chapterCardMarkText } from '#domain/utils/chapter-card-mark';
import { EMAIL_PROVIDER } from '#domain/adapters/email.interface';
import type { IEmailProvider } from '#domain/adapters/email.interface';
import { SystemPermissions } from '#domain/constants/permissions';
import type { Chapter } from '#domain/entities/chapter.entity';
import type {
  ChapterInterestForm,
  ChapterInterestFormLabel,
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
import { EMAIL_SEND_CONCURRENCY, mapWithConcurrency } from './email-send-pool';
import { InterestFormCardService } from './interest-form-card.service';
import { NotificationService } from './notification.service';
import { hashCodeIp, hashSchoolCode } from './school.service';
import { RbacService } from './rbac.service';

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

/** What the public page reads: the form's public fields only. */
export interface PublicInterestFormView {
  slug: string;
  is_open: boolean;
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
}

export interface InterestFormSubmitInput {
  proof: string;
  first_name: string;
  last_name: string;
  preferred_name?: string | null;
  class_year?: number | null;
  phone?: string | null;
  answers?: Record<string, unknown>;
  referrer?: string | null;
  source_label?: string | null;
  agree: boolean;
}

export interface InterestFormSubmitted {
  chapter_name: string;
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

/**
 * The card channel warning's target (#5985). No client routes it yet, so a
 * tap lands on the notification list, not on the pipeline.
 */
export const RUSH_SETTINGS_NOTIFICATION_SCREEN = 'rush_settings';

/** Owed push-up emails one sweep tick tries, across every chapter. */
export const PUSH_UP_EMAIL_RETRY_BATCH = 50;

/** The namesake offer is gone: linked, dismissed, or the row removed since. */
function namesakeGone(): ConflictException {
  return new ConflictException({
    code: INTEREST_FORM_REFUSAL.noNamesake,
    message: 'That prospect is no longer offered as the same person.',
  });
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

function refused(
  status: HttpStatus,
  code: string,
  message: string,
): HttpException {
  return new HttpException({ code, message }, status);
}

function formNotFound(): NotFoundException {
  return new NotFoundException({
    code: INTEREST_FORM_REFUSAL.notFound,
    message: INTEREST_FORM_COPY.notFoundBody,
  });
}

function formClosed(): ConflictException {
  return new ConflictException({
    code: INTEREST_FORM_REFUSAL.closed,
    message: INTEREST_FORM_COPY.closedBody,
  });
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
 * § Chapter interest forms): its settings for `rush:manage`, the public
 * page at `/f/<form-slug>` (ADR-27), the one-time code that comes first,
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
    private readonly card: InterestFormCardService,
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
    const form = await this.liveForm(chapterId, actor);
    return this.settingsView(chapterId, form);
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
        throw new BadRequestException(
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
    return this.settingsView(chapterId, updated);
  }

  async addLabel(
    chapterId: string,
    actor: string,
    raw: string,
  ): Promise<InterestFormSettingsView> {
    const form = await this.offeredForm(chapterId, actor);
    const label = normalizeInterestFormLabel(raw);
    if (!INTEREST_FORM_LABEL_PATTERN.test(label)) {
      throw new BadRequestException({
        code: INTEREST_FORM_REFUSAL.invalidLabel,
        message: 'Name the code with letters or digits, such as tabling-quad.',
      });
    }
    const labels = await this.forms.findLabels(form.id);
    if (labels.length >= INTEREST_FORM_LABELS_MAX) {
      throw new BadRequestException({
        code: INTEREST_FORM_REFUSAL.tooManyLabels,
        message: `A form can have at most ${INTEREST_FORM_LABELS_MAX} QR codes.`,
      });
    }
    const added = await this.forms.addLabel(form.id, label);
    if (!added) {
      throw new ConflictException({
        code: INTEREST_FORM_REFUSAL.labelExists,
        message: `The form already has a ${label} code.`,
      });
    }
    return this.settingsView(chapterId, form);
  }

  async removeLabel(
    chapterId: string,
    actor: string,
    labelId: string,
  ): Promise<InterestFormSettingsView> {
    const form = await this.offeredForm(chapterId, actor);
    const removed = await this.forms.removeLabel(form.id, labelId);
    if (!removed) throw new NotFoundException('No such QR code');
    return this.settingsView(chapterId, form);
  }

  /**
   * Replaces the form: its slug and every printed code stop answering, and
   * a new slug takes their place with the same settings and labels (ADR-27).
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
      chapterId,
      next ?? (await this.liveForm(chapterId, actor)),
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
  ): Promise<{ candidate_id: string }> {
    const result = await this.forms.linkNamesake(chapterId, candidateId);
    if (result.ok && result.candidate_id) {
      return { candidate_id: result.candidate_id };
    }
    if (result.reason === 'not_found') {
      throw new NotFoundException('Prospect not found');
    }
    if (result.reason === 'has_bid') {
      // A live bid is the chapter's word to the PNM: rescinded first.
      throw new ConflictException({
        code: INTEREST_FORM_REFUSAL.namesakeHasBid,
        message:
          'This prospect has an open or accepted bid. Rescind it before linking them.',
      });
    }
    throw namesakeGone();
  }

  /** "Not the same person": the offer goes, and both candidates stay. */
  async dismissNamesake(chapterId: string, candidateId: string): Promise<void> {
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
    const submission = await this.forms.findLatestSubmission(
      chapterId,
      candidateId,
    );
    if (!submission) throw new NotFoundException('Prospect not found');
    const changed =
      decision === 'confirm'
        ? await this.forms.confirmReferrer(chapterId, submission.id, actorId)
        : await this.forms.dismissReferrer(chapterId, submission.id);
    if (!changed) {
      throw new ConflictException({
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
    const [place, labels] = await Promise.all([
      this.forms.findPlace(chapter.id),
      this.forms.findLabels(form.id),
    ]);
    const label = sourceLabel ? normalizeInterestFormLabel(sourceLabel) : '';
    const school = place.schools[0] ?? null;
    return {
      slug: form.slug,
      is_open: form.is_open,
      chapter: {
        name: chapter.name,
        university: chapter.university,
        mark_text: chapterCardMarkText(chapter),
        accent_color: chapter.accent_color,
      },
      blurb: form.blurb,
      questions: form.is_open ? form.questions : [],
      ask_referrer: form.ask_referrer,
      source_label: labels.some((row) => row.label === label) ? label : null,
      verify: {
        school_name: school?.name ?? null,
        domains: place.schools.flatMap((row) => row.domains),
      },
      consent: {
        version: INTEREST_FORM_CONSENT_VERSION,
        runs: interestFormConsentText(consentNames(chapter, place)),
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
    if (!form.is_open) throw formClosed();
    const email = rawEmail.trim().toLowerCase();
    if (!isPlainSchoolEmail(email)) {
      throw new BadRequestException({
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
          throw formClosed();
        case 'wrong_domain': {
          const place = await this.forms.findPlace(chapter.id);
          throw new BadRequestException({
            code: INTEREST_FORM_REFUSAL.wrongDomain,
            message: schoolWrongDomainLine(
              place.schools[0]?.name ?? 'school',
              place.schools.flatMap((row) => row.domains),
            ),
          });
        }
        case 'school_not_verifiable':
          throw new ConflictException({
            code: INTEREST_FORM_REFUSAL.unavailable,
            message: INTEREST_FORM_REFUSAL_COPY.unavailable,
          });
        case 'cooldown':
          throw refused(
            HttpStatus.TOO_MANY_REQUESTS,
            INTEREST_FORM_REFUSAL.cooldown,
            schoolRateLimitedLine(result.retry_after_seconds ?? 30),
          );
        default:
          // address_limit, ip_limit: one sentence for both, so the refusal
          // doesn't say whose ceiling it is.
          throw refused(
            HttpStatus.TOO_MANY_REQUESTS,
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
      throw new ServiceUnavailableException({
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
    if (!form.is_open) throw formClosed();
    const email = rawEmail.trim().toLowerCase();
    const latest = await this.forms.findLatestCode(form.id, email);
    if (!latest) {
      throw new BadRequestException({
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
          throw new BadRequestException({
            code: INTEREST_FORM_REFUSAL.expired,
            message: INTEREST_FORM_REFUSAL_COPY.expired,
          });
        case 'too_many_attempts':
          throw refused(
            HttpStatus.TOO_MANY_REQUESTS,
            INTEREST_FORM_REFUSAL.tooManyAttempts,
            INTEREST_FORM_REFUSAL_COPY.tooManyAttempts,
          );
        case 'wrong_code':
          throw new BadRequestException({
            code: INTEREST_FORM_REFUSAL.wrongCode,
            message: INTEREST_FORM_REFUSAL_COPY.wrongCode,
          });
        default:
          throw new BadRequestException({
            code: INTEREST_FORM_REFUSAL.noCode,
            message: INTEREST_FORM_REFUSAL_COPY.noCode,
          });
      }
    }
    const place = await this.forms.findPlace(chapter.id);
    const prefill = await this.forms.findPrefill(
      chapter.id,
      place.schools.map((row) => row.id),
      email,
    );
    return { email, proof: `${latest.id}.${secret}`, prefill };
  }

  async submit(
    slug: string,
    input: InterestFormSubmitInput,
  ): Promise<InterestFormSubmitted> {
    const { form, chapter } = await this.publicForm(slug);
    if (!form.is_open) throw formClosed();
    if (input.agree !== true) {
      throw new BadRequestException({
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
      throw new BadRequestException({
        code: INTEREST_FORM_REFUSAL.invalidAnswers,
        message: INTEREST_FORM_COPY.phoneInvalid,
      });
    }

    const checked = normalizeFormAnswers(form.questions, input.answers ?? {});
    // The emailed "Withdraw or delete my info" link's token: only its hash
    // is stored, and spending it deletes the row that holds it.
    const withdrawToken = randomBytes(32).toString('base64url');
    if ('error' in checked) {
      throw new BadRequestException({
        code: INTEREST_FORM_REFUSAL.invalidAnswers,
        message: checked.error,
      });
    }

    const result = await this.forms.submit({
      formId: form.id,
      verificationId,
      proofHash: hashInterestFormSecret(verificationId, secret),
      firstName: input.first_name.trim(),
      lastName: input.last_name.trim(),
      preferredName: input.preferred_name?.trim() || null,
      classYear: input.class_year ?? null,
      phone,
      answers: checked.answers,
      referrerText: form.ask_referrer ? input.referrer?.trim() || null : null,
      sourceLabel: input.source_label?.trim() || null,
      consentVersion: INTEREST_FORM_CONSENT_VERSION,
      consentBoxes: [INTEREST_FORM_AGREE_BOX],
      withdrawTokenHash: hashWithdrawToken(withdrawToken),
      withdrawTtlSeconds: INTEREST_FORM_WITHDRAW_TTL_SECONDS,
    });
    if (!result.ok || !result.candidate_id || !result.email) {
      switch (result.reason) {
        case 'bad_proof':
          throw badProof();
        case 'form_closed':
          throw formClosed();
        default:
          // `wrong_domain`, `not_at_school`, `school_not_found`: the
          // chapter's school changed between the code and the submission.
          this.logger.warn(
            `Interest form submission refused (${result.reason ?? 'unknown'}, form ${form.id})`,
          );
          throw new ConflictException({
            code: INTEREST_FORM_REFUSAL.unavailable,
            message: INTEREST_FORM_REFUSAL_COPY.unavailable,
          });
      }
    }

    await this.tellChapter(chapter, form, {
      candidateId: result.candidate_id,
      displayName: result.display_name ?? input.first_name,
      created: result.candidate_created === true,
    });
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
    return { chapter_name: chapter.name };
  }

  // The withdraw link ----------------------------------------------------------------

  /**
   * What the link's page shows before the choice (§ The PNM's own view):
   * the chapter, and whether "everywhere" reaches a school-wide record. The
   * token reads nothing else.
   */
  async previewWithdrawal(
    token: string,
  ): Promise<{ chapter_name: string; at_school: boolean }> {
    if (!WITHDRAW_TOKEN_SHAPE.test(token)) throw badWithdrawToken();
    const result = await this.forms.previewWithdrawal(hashWithdrawToken(token));
    if (!result.ok || !result.chapter_name) throw badWithdrawToken();
    return {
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
   * (§ What a submission does, 5). Then the optional card in the card
   * channel ({@link postCard}). Best-effort: the submission stands.
   */
  private async tellChapter(
    chapter: Chapter,
    form: ChapterInterestForm,
    candidate: { candidateId: string; displayName: string; created: boolean },
  ): Promise<void> {
    await this.notifyChapter(chapter, candidate);
    await this.postCard(chapter.id, candidate.candidateId);
  }

  /**
   * The card, once per prospect (`interestFormCardKey`): when the card
   * channel no longer passes its privacy rule, nothing is posted and
   * `rush:manage` holders are told once. Never throws.
   */
  private async postCard(
    chapterId: string,
    candidateId: string,
  ): Promise<void> {
    try {
      const outcome = await this.card.post(chapterId, candidateId);
      if (outcome.status === 'not_private') {
        await this.warnCardChannel(chapterId, outcome);
      }
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'interest-form-card',
        message: `Could not post the interest form card in chapter ${chapterId} (candidate ${candidateId})`,
        error,
      });
    }
  }

  /**
   * Tells `rush:manage` holders, once, that the card channel stopped being
   * private enough. The mark is claimed before the notice so two submissions
   * at once send one, and released when the notice doesn't go out (no one
   * to tell, or the send failed), so the next submission tries again. The
   * bid card's check is the same one, so both kinds of card stop.
   */
  private async warnCardChannel(
    chapterId: string,
    channel: { channelId: string; channelName: string },
  ): Promise<void> {
    if (!(await this.card.claimWarning(chapterId, channel.channelId))) return;
    let sent = false;
    try {
      const access = await this.rbac.getChapterMemberAccess(chapterId);
      const managers = access
        .filter(
          ({ permissions }) =>
            permissions.has('*') ||
            permissions.has(SystemPermissions.RUSH_MANAGE),
        )
        .map(({ user_id }) => user_id);
      if (managers.length === 0) return;
      await this.notifications.notifyMembers(chapterId, managers, {
        title: 'Recruitment cards stopped',
        body: `Someone who can read #${channel.channelName} can't open recruitment, so interest form and bid cards aren't posted there. Pick a channel only recruitment can see in Recruitment settings.`,
        priority: 'NORMAL',
        category: 'members',
        // No screen routes to the Recruitment settings yet, and `rush`
        // would open the pipeline and mark its rows read.
        data: { target: { screen: RUSH_SETTINGS_NOTIFICATION_SCREEN } },
      });
      sent = true;
    } finally {
      if (!sent) {
        await this.card.releaseWarning(chapterId, channel.channelId);
      }
    }
  }

  private async notifyChapter(
    chapter: Chapter,
    candidate: { candidateId: string; displayName: string; created: boolean },
  ): Promise<void> {
    try {
      const receivers = await this.receivers(chapter.id);
      if (receivers.length === 0) return;
      await this.notifications.notifyMembers(chapter.id, receivers, {
        title: candidate.created
          ? 'New interest form'
          : 'Interest form updated',
        body: candidate.created
          ? `${candidate.displayName} filled in your interest form.`
          : `${candidate.displayName} sent your interest form again.`,
        priority: 'NORMAL',
        category: 'members',
        data: {
          target: { screen: 'rush', candidateId: candidate.candidateId },
        },
      });
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'interest-form-notify',
        message: `Could not tell chapter ${chapter.id} about a form submission`,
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
    chapterId: string,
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
      throw new BadRequestException({
        code: INTEREST_FORM_REFUSAL.invalidQuestions,
        message: `A form can have at most ${INTEREST_FORM_QUESTIONS_MAX} questions of your own.`,
      });
    }
    const checked = normalizeFormQuestions(raw);
    if ('error' in checked) {
      throw new BadRequestException({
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
        throw new BadRequestException({
          code: INTEREST_FORM_REFUSAL.sensitiveQuestion,
          message: interestFormSensitiveLine(topic),
        });
      }
    }
    return checked.questions;
  }

  private async liveForm(
    chapterId: string,
    actor: string,
  ): Promise<ChapterInterestForm> {
    return (
      (await this.forms.findLiveForm(chapterId)) ??
      (await this.forms.createForm(chapterId, mintInterestFormSlug(), actor))
    );
  }

  private async offeredForm(
    chapterId: string,
    actor: string,
  ): Promise<ChapterInterestForm> {
    const chapter = await this.chapters.findById(chapterId);
    if (!chapterTakesInterest(chapter)) {
      throw new ConflictException({
        code: INTEREST_FORM_REFUSAL.notOffered,
        message: INTEREST_FORM_SETTINGS_COPY.nphc,
      });
    }
    return this.liveForm(chapterId, actor);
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
    if (!chapterTakesInterest(chapter)) throw formNotFound();
    return { form, chapter };
  }
}

/** 32 random bytes, base64url: what the receipt email's link carries. */
const WITHDRAW_TOKEN_SHAPE = /^[A-Za-z0-9_-]{43}$/;

function hashWithdrawToken(token: string): string {
  return hashInterestFormSecret('interest-form-withdraw', token);
}

/** An unknown, spent or expired link: one answer, so it tells a guesser nothing. */
function badWithdrawToken(): BadRequestException {
  return new BadRequestException({
    code: INTEREST_FORM_REFUSAL.withdrawInvalid,
    message: INTEREST_FORM_WITHDRAW_COPY.invalidBody,
  });
}

function badProof(): BadRequestException {
  return new BadRequestException({
    code: INTEREST_FORM_REFUSAL.badProof,
    message: INTEREST_FORM_REFUSAL_COPY.badProof,
  });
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
