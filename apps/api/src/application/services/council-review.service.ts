import { randomBytes } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  COUNCIL_REVIEW_DECIDED_CODE,
  COUNCIL_REVIEW_LINK_GONE_CODE,
  COUNCIL_REVIEW_OWN_COUNCIL_CODE,
  COUNCIL_REVIEW_PATH,
  type CouncilReviewDecision,
  type CouncilReviewState,
} from '@repo/validation';
import {
  EMAIL_PROVIDER,
  type IEmailProvider,
} from '#domain/adapters/email.interface';
import type {
  ClaimedCouncilReviewMail,
  CouncilReviewFacts,
  DecideCouncilReviewResult,
} from '#domain/entities/council-review.entity';
import {
  ConflictError,
  NotAllowedError,
  NotFoundError,
} from '#domain/errors/domain-error';
import {
  AFFILIATION_REPOSITORY,
  type IAffiliationRepository,
} from '#domain/repositories/affiliation.repository.interface';
import {
  COUNCIL_REVIEW_REPOSITORY,
  type ICouncilReviewRepository,
} from '#domain/repositories/council-review.repository.interface';
import { sha256Hex } from '#domain/utils/token-hash';
import { resolveAppOrigin } from '../../infrastructure/email/invite-link.util';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import { EMAIL_SEND_CONCURRENCY, mapWithConcurrency } from './email-send-pool';
import { InterestFormService } from './interest-form.service';

const DAY_MS = 24 * 60 * 60 * 1000;
/** How long a Review email's link works. A reminder mints a new one sooner. */
const LINK_DAYS = 30;
/** How often the team hears again about a council nobody has answered. */
const REMIND_DAYS = 3;
const SWEEP_BATCH = 20;
/** A send that has failed this often is worth an alert, not only a log line. */
const REPORT_AFTER_TRIES = 6;

/** A review as its page shows it: no council id, no email state. */
export type CouncilReviewPage = Omit<CouncilReviewFacts, 'council_id'>;

/**
 * The Frapp team's check of each new council (#8756; `school-layer.md` § 5.3
 * "Who checks a council"). Starting a council emails the team a link; the
 * page it opens approves the council or asks it for more; the person who
 * started it hears back. An email is owed on the review's row until it goes,
 * so a failed send is the sweep's to retry, never a council nobody heard of.
 *
 * The link is the team inbox's: its 256-bit token is the credential, as a
 * bid's is. The page also needs a sign-in, so who approved is on record, and
 * nobody in the council can answer for it (`decide_council_review`).
 */
@Injectable()
export class CouncilReviewService {
  private readonly logger = new Logger(CouncilReviewService.name);
  private readonly appOrigin: string;

  constructor(
    @Inject(COUNCIL_REVIEW_REPOSITORY)
    private readonly reviews: ICouncilReviewRepository,
    @Inject(AFFILIATION_REPOSITORY)
    private readonly affiliations: IAffiliationRepository,
    @Inject(EMAIL_PROVIDER) private readonly email: IEmailProvider,
    private readonly interestForms: InterestFormService,
    config: ConfigService,
  ) {
    this.appOrigin = resolveAppOrigin(config);
  }

  /**
   * After a council is created: what its founder said, then the team's
   * email. Never throws: the council exists, and its row (opened by the
   * database with it) still owes the email.
   */
  async started(
    councilId: string,
    start: { title: string; reference: string | null },
  ): Promise<void> {
    try {
      await this.reviews.saveStart(councilId, {
        started_title: start.title,
        reference: start.reference,
      });
      await this.sendOwed(councilId);
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'council-review-started',
        message: `Could not tell the team about council ${councilId}; the sweep will`,
        error,
      });
    }
  }

  /** Where the check stands, for the council's own members. */
  async stateFor(
    councilId: string,
    userId: string,
  ): Promise<CouncilReviewState | null> {
    const review = await this.reviews.find(councilId);
    if (!review) return null;
    const mine = review.started_by === userId;
    const waiting = review.status !== 'approved';
    return {
      status: review.status,
      decided_at: review.decided_at,
      notify_email:
        mine && waiting
          ? ((await this.reviews.findFacts(councilId))?.started_by_email ??
            null)
          : null,
    };
  }

  /** The page the Review email opens. */
  async open(token: string): Promise<CouncilReviewPage> {
    const councilId = await this.reviews.findCouncilByLink(sha256Hex(token));
    const facts = councilId ? await this.reviews.findFacts(councilId) : null;
    if (!facts) throw linkGone();
    return pageOf(facts);
  }

  /**
   * Approve, or Ask for more. Approving releases the invites the council set
   * up (a chapter sees none before) and pushes each accepted chapter's form
   * candidates up to its list (#5985, item 5).
   */
  async decide(
    token: string,
    userId: string,
    decision: CouncilReviewDecision,
  ): Promise<CouncilReviewPage> {
    const result = await this.reviews.decide(
      sha256Hex(token),
      userId,
      decision,
    );
    if (!result.ok) throw refusal(result.reason);
    const councilId = result.council_id;
    if (decision === 'approve') await this.pushUpChapters(councilId);
    await this.sendOwedQuietly(councilId);
    const facts = await this.reviews.findFacts(councilId);
    if (!facts) throw linkGone();
    return pageOf(facts);
  }

  /** The council answers Ask for more, which puts it back with the team. */
  async answer(councilId: string, proof: string): Promise<void> {
    if (!(await this.reviews.answer(councilId, proof))) {
      throw new ConflictError({
        code: COUNCIL_REVIEW_DECIDED_CODE,
        message: "Your council's approval changed. Refresh to see it.",
      });
    }
    await this.sendOwedQuietly(councilId);
  }

  /** The sweep: every email that is due. */
  async sendDue(): Promise<{ sent: number; failed: number }> {
    const sent = await this.sendClaimed(
      await this.reviews.claimMail(SWEEP_BATCH),
    );
    const went = sent.filter(Boolean).length;
    return { sent: went, failed: sent.length - went };
  }

  private async sendOwed(councilId: string): Promise<void> {
    await this.sendClaimed(await this.reviews.claimMail(1, councilId));
  }

  /** The step is saved and the email stays owed, so a failure isn't the caller's. */
  private async sendOwedQuietly(councilId: string): Promise<void> {
    try {
      await this.sendOwed(councilId);
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'council-review-send',
        message: `Could not send council ${councilId}'s review email; the sweep will`,
        error,
      });
    }
  }

  private sendClaimed(claimed: ClaimedCouncilReviewMail[]): Promise<boolean[]> {
    return mapWithConcurrency(claimed, EMAIL_SEND_CONCURRENCY, async (mail) => {
      const sent = await this.sendOne(mail);
      if (!sent && mail.attempts >= REPORT_AFTER_TRIES) {
        reportCaughtFailure(this.logger, {
          level: 'warning',
          site: 'council-review-email',
          message: `Council ${mail.council_id}'s ${mail.status} email failed ${mail.attempts} times`,
        });
      }
      return sent;
    });
  }

  /** The email the review's status owes, and what is owed after it. */
  private async sendOne(mail: ClaimedCouncilReviewMail): Promise<boolean> {
    if (mail.status === 'waiting') {
      const token = randomBytes(32).toString('base64url');
      await this.reviews.setLink(
        mail.council_id,
        sha256Hex(token),
        new Date(Date.now() + LINK_DAYS * DAY_MS),
      );
      const sent = await this.email.sendCouncilWaitingEmail({
        review: mail,
        reviewUrl: `${this.appOrigin}${COUNCIL_REVIEW_PATH}#${token}`,
      });
      if (sent) {
        await this.reviews.settleMail(
          mail.council_id,
          'waiting',
          new Date(Date.now() + REMIND_DAYS * DAY_MS),
        );
      }
      return sent;
    }
    const approved = mail.status === 'approved';
    // Nobody left to tell once they left the school or deleted their account.
    const sent =
      mail.started_by_email === null ||
      (await this.email.sendCouncilDecisionEmail({
        to: mail.started_by_email,
        decision: approved ? 'approve' : 'ask',
        councilName: mail.council_name,
        schoolName: mail.school_name,
        invitesSent: approved ? mail.invites_waiting : 0,
        councilUrl: this.appOrigin,
      }));
    if (sent) {
      await this.reviews.settleMail(mail.council_id, mail.status, null);
    }
    return sent;
  }

  /** `pushUpChapter` never throws; a failed read here must not either. */
  private async pushUpChapters(councilId: string): Promise<void> {
    try {
      const links = await this.affiliations.findLiveLinksForCouncil(councilId);
      for (const link of links) {
        if (link.status !== 'accepted') continue;
        await this.interestForms.pushUpChapter(link.chapter_id);
      }
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'error',
        site: 'council-review-push-up',
        message: `Council ${councilId} is approved, but its chapters' candidates were not pushed up`,
        error,
      });
    }
  }
}

function pageOf(facts: CouncilReviewFacts): CouncilReviewPage {
  const page: CouncilReviewPage & { council_id?: string } = { ...facts };
  delete page.council_id;
  return page;
}

function linkGone(): NotFoundError {
  return new NotFoundError({
    code: COUNCIL_REVIEW_LINK_GONE_CODE,
    message: "This link doesn't work any more.",
  });
}

function refusal(
  reason: Extract<DecideCouncilReviewResult, { ok: false }>['reason'],
): Error {
  switch (reason) {
    case 'own_council':
      return new NotAllowedError({
        code: COUNCIL_REVIEW_OWN_COUNCIL_CODE,
        message: "You're in this council, so someone else has to approve it.",
      });
    case 'already_approved':
      return new ConflictError({
        code: COUNCIL_REVIEW_DECIDED_CODE,
        message: 'This council is already approved.',
      });
    case 'already_asked':
      return new ConflictError({
        code: COUNCIL_REVIEW_DECIDED_CODE,
        message: "This council was asked for more and hasn't answered yet.",
      });
    default:
      return linkGone();
  }
}
