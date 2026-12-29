import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  JOIN_REQUEST_COUNCIL_NOT_FOUND_CODE,
  JOIN_REQUEST_GONE_CODE,
  JOIN_REQUEST_NOTICE,
  JOIN_REQUEST_WORDS as WORDS,
  JOIN_REQUESTS_EMAILED,
  spaceLink,
  writableEmail,
} from '@repo/validation';
import {
  EMAIL_PROVIDER,
  type IEmailProvider,
} from '#domain/adapters/email.interface';
import { SystemPermissions } from '#domain/constants/permissions';
import type {
  OpenJoinRequest,
  SchoolCouncil,
} from '#domain/entities/join-request.entity';
import { NotFoundError, ServerError } from '#domain/errors/domain-error';
import {
  CHAPTER_REPOSITORY,
  type IChapterRepository,
} from '#domain/repositories/chapter.repository.interface';
import {
  COUNCIL_REVIEW_REPOSITORY,
  type ICouncilReviewRepository,
} from '#domain/repositories/council-review.repository.interface';
import {
  JOIN_REQUEST_REPOSITORY,
  type IJoinRequestRepository,
} from '#domain/repositories/join-request.repository.interface';
import {
  SCHOOL_REPOSITORY,
  type ISchoolRepository,
} from '#domain/repositories/school.repository.interface';
import {
  USER_REPOSITORY,
  type IUserRepository,
} from '#domain/repositories/user.repository.interface';
import { resolveAppOrigin } from '../../infrastructure/email/invite-link.util';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import { AnalyticsService } from './analytics.service';
import { InviteService } from './invite.service';
import { LegalAcceptanceService } from './legal-acceptance.service';
import { NotificationService } from './notification.service';
import { RbacService } from './rbac.service';

/** An ask as an officer reads it: the address of their account stays here. */
export type JoinRequestView = Omit<OpenJoinRequest, 'account_email'>;

/**
 * Asking to join a council that's already on Frapp (#8757;
 * `school-layer.md` § 5.3 "Asking to join"). A school has one council of
 * each type, so whoever comes second asks the first. Someone who can invite
 * people accepts, which makes them a member, or declines, which they are
 * never told.
 */
@Injectable()
export class JoinRequestService {
  private readonly logger = new Logger(JoinRequestService.name);
  private readonly appOrigin: string;

  constructor(
    @Inject(JOIN_REQUEST_REPOSITORY)
    private readonly requests: IJoinRequestRepository,
    @Inject(SCHOOL_REPOSITORY) private readonly schools: ISchoolRepository,
    @Inject(USER_REPOSITORY) private readonly users: IUserRepository,
    @Inject(CHAPTER_REPOSITORY) private readonly chapters: IChapterRepository,
    @Inject(COUNCIL_REVIEW_REPOSITORY)
    private readonly reviews: ICouncilReviewRepository,
    @Inject(EMAIL_PROVIDER) private readonly email: IEmailProvider,
    private readonly invites: InviteService,
    private readonly notifications: NotificationService,
    private readonly rbac: RbacService,
    private readonly analytics: AnalyticsService,
    private readonly legalAcceptance: LegalAcceptanceService,
    config: ConfigService,
  ) {
    this.appOrigin = resolveAppOrigin(config);
  }

  /**
   * The school's councils, for someone verified there. A school the caller
   * isn't verified at answers none, so it says nothing about the school.
   */
  async councilsAt(schoolId: string, userId: string): Promise<SchoolCouncil[]> {
    const membership = await this.schools.findLiveMembership(schoolId, userId);
    return membership ? this.requests.schoolCouncils(schoolId, userId) : [];
  }

  /**
   * Records the ask and, when it's new, tells the council. An officer's yes
   * makes them a member with nothing more to press, so they agree to the
   * Terms here. An app from before the Terms line on the page that asks says
   * nothing of them: that ask stands too, and the Terms page is the first
   * thing the person meets once they're in (`spec/behavior/legal.md`).
   */
  async ask(
    schoolId: string,
    councilId: string,
    userId: string,
    acceptTerms: boolean,
  ): Promise<void> {
    const council = (await this.councilsAt(schoolId, userId)).find(
      (row) => row.id === councilId,
    );
    if (!council) {
      throw new NotFoundError({
        code: JOIN_REQUEST_COUNCIL_NOT_FOUND_CODE,
        message: 'No council like that at your school.',
      });
    }
    if (acceptTerms) await this.legalAcceptance.requireOrAccept(userId, true);
    if (!(await this.requests.ask(councilId, userId))) return;
    this.record('council-join-asked', councilId);
    // The ask is saved and listed either way; the notice is best effort.
    void this.tell(council, userId).catch((error: unknown) =>
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'join-request-notice',
        message: `Could not tell council ${councilId} someone asked to join`,
        error,
      }),
    );
  }

  async list(councilId: string): Promise<JoinRequestView[]> {
    return (await this.requests.findOpen(councilId)).map(
      ({ id, name, school_email, asked_at }) => ({
        id,
        name,
        school_email,
        asked_at,
      }),
    );
  }

  /** Makes them a member, and tells them. */
  async accept(
    councilId: string,
    requestId: string,
    actorId: string,
  ): Promise<void> {
    const request = (await this.requests.findOpen(councilId)).find(
      (row) => row.id === requestId,
    );
    if (!request) throw gone();
    // Answered first, so two officers can't both let them in.
    const askerId = await this.requests.decide(councilId, requestId, {
      status: 'accepted',
      decidedBy: actorId,
    });
    if (!askerId) throw gone();
    try {
      await this.invites.admit(councilId, actorId, {
        userId: askerId,
        emails: [request.school_email, request.account_email],
      });
    } catch (error) {
      await this.requests.reopen(councilId, requestId);
      throw error;
    }
    this.record('council-join-answered', councilId, 'accepted');
    // They're in either way; hearing of it is best effort.
    void this.tellAccepted(councilId, askerId, request).catch(
      (error: unknown) =>
        reportCaughtFailure(this.logger, {
          level: 'warning',
          site: 'join-request-accepted-notice',
          message: `Could not tell someone council ${councilId} let them in`,
          error,
        }),
    );
  }

  async dismiss(
    councilId: string,
    requestId: string,
    actorId: string,
  ): Promise<void> {
    const answered = await this.requests.decide(councilId, requestId, {
      status: 'dismissed',
      decidedBy: actorId,
    });
    if (!answered) throw gone();
    this.record('council-join-answered', councilId, 'dismissed');
  }

  /**
   * A notice to everyone who can invite, and an email to whoever started the
   * council: in its first days that is one person, who may have no phone app.
   * It goes where the council's own emails go, the school address they proved.
   */
  private async tell(council: SchoolCouncil, askerId: string): Promise<void> {
    const [asker, officers, review, facts] = await Promise.all([
      this.users.findById(askerId),
      this.rbac.findUserIdsWithPermissions(council.id, [
        SystemPermissions.MEMBERS_INVITE,
      ]),
      this.reviews.find(council.id),
      this.reviews.findFacts(council.id),
    ]);
    const title = WORDS.asked(
      asker?.display_name?.trim() || WORDS.someone,
      council.name,
    );
    // Everyone who could answer has left or deleted their account.
    if (officers.length === 0) throw new ServerError('Nobody in it can invite');
    const starterId = review?.started_by;
    const to =
      starterId && officers.includes(starterId)
        ? (writableEmail(facts?.started_by_email) ??
          writableEmail((await this.users.findById(starterId))?.email))
        : null;
    const [, sent] = await Promise.all([
      this.notifications.notifyMembers(council.id, officers, {
        title,
        body: WORDS.open,
        priority: 'NORMAL',
        category: 'members',
        data: { target: { ...JOIN_REQUEST_NOTICE } },
      }),
      to
        ? this.email.sendJoinRequestEmail({
            to,
            title,
            open: WORDS.open,
            councilUrl: spaceLink(
              this.appOrigin,
              JOIN_REQUESTS_EMAILED,
              council.id,
            ),
          })
        : true,
    ]);
    if (!sent) throw new ServerError('The email to its starter was refused');
  }

  /**
   * A notice, and an email for someone with no phone app. It goes to the
   * address they sign in with, where they hear from Frapp, or to the school's
   * when nobody can be written to there.
   */
  private async tellAccepted(
    councilId: string,
    askerId: string,
    { account_email, school_email }: OpenJoinRequest,
  ): Promise<void> {
    const council = await this.chapters.findById(councilId);
    if (!council) return;
    const title = WORDS.accepted(council.name);
    const to = writableEmail(account_email) ?? writableEmail(school_email);
    const [, sent] = await Promise.all([
      this.notifications.notifyMembers(councilId, [askerId], {
        title,
        body: WORDS.acceptedLine,
        priority: 'NORMAL',
        category: 'council',
        data: { target: { screen: 'members' } },
      }),
      to
        ? this.email.sendJoinRequestEmail({
            to,
            title,
            open: WORDS.openCouncil,
            councilUrl: spaceLink(this.appOrigin, '/', councilId),
          })
        : true,
    ]);
    if (!sent) throw new ServerError('The email to who asked was refused');
  }

  private record(
    event: 'council-join-asked' | 'council-join-answered',
    councilId: string,
    answer?: 'accepted' | 'dismissed',
  ): void {
    void this.analytics.trackForChapter(
      event,
      councilId,
      answer ? { answer } : {},
    );
  }
}

function gone(): NotFoundError {
  return new NotFoundError({
    code: JOIN_REQUEST_GONE_CODE,
    message: 'That was already answered.',
  });
}
