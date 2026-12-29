import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  JOIN_REQUEST_COUNCIL_NOT_FOUND_CODE,
  JOIN_REQUEST_GONE_CODE,
  JOIN_REQUEST_INVITE_NOT_SENT_CODE,
  JOIN_REQUEST_NOTICE,
  JOIN_REQUEST_WORDS as WORDS,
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
import {
  NotFoundError,
  ServerError,
  UnavailableError,
} from '#domain/errors/domain-error';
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
import { NotificationService } from './notification.service';
import { RbacService } from './rbac.service';

/** An ask as an officer reads it: where the invite goes stays here. */
export type JoinRequestView = Omit<OpenJoinRequest, 'account_email'>;

/**
 * Asking to join a council that's already on Frapp (#8757;
 * `school-layer.md` § 5.3 "Asking to join"). A school has one council of
 * each type, so whoever comes second asks the first. Someone who can invite
 * people sends the normal invite, which has all an invite's own limits, or
 * puts the ask away; the person who asked is never told it was put away.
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
    @Inject(COUNCIL_REVIEW_REPOSITORY)
    private readonly reviews: ICouncilReviewRepository,
    @Inject(EMAIL_PROVIDER) private readonly email: IEmailProvider,
    private readonly invites: InviteService,
    private readonly notifications: NotificationService,
    private readonly rbac: RbacService,
    private readonly analytics: AnalyticsService,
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

  /** Records the ask and, when it's new, tells the council. */
  async ask(
    schoolId: string,
    councilId: string,
    userId: string,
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

  /**
   * Sends them the council's normal invite, at the school address they
   * proved: the officers see where an invite went, and their account's own
   * address isn't theirs to see. Opening it isn't bound to the address.
   */
  async accept(
    councilId: string,
    requestId: string,
    actorId: string,
  ): Promise<void> {
    const request = (await this.requests.findOpen(councilId)).find(
      (row) => row.id === requestId,
    );
    // Answered first, so two officers can't send two invites.
    if (
      !request ||
      !(await this.requests.decide(councilId, requestId, {
        status: 'accepted',
        decidedBy: actorId,
      }))
    ) {
      throw gone();
    }
    try {
      const { failed } = await this.invites.createWithEmails(
        councilId,
        actorId,
        undefined,
        [request.school_email ?? request.account_email],
      );
      if (failed.length > 0) {
        throw new UnavailableError({
          code: JOIN_REQUEST_INVITE_NOT_SENT_CODE,
          message: "The invite's email didn't send.",
        });
      }
    } catch (error) {
      await this.requests.reopen(councilId, requestId);
      throw error;
    }
    this.record('council-join-answered', councilId, 'invited');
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
            councilUrl: spaceLink(
              this.appOrigin,
              '/members?tab=invited',
              council.id,
            ),
          })
        : true,
    ]);
    if (!sent) throw new ServerError('The email to its starter was refused');
  }

  private record(
    event: 'council-join-asked' | 'council-join-answered',
    councilId: string,
    answer?: 'invited' | 'dismissed',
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
