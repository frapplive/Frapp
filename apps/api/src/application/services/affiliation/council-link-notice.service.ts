import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  COUNCIL_NOTICE_SCREENS,
  councilNoticeWords,
  spaceLink,
  writableEmail,
  type CouncilAsker,
} from '@repo/validation';
import {
  EMAIL_PROVIDER,
  type IEmailProvider,
} from '#domain/adapters/email.interface';
import { COUNCIL_NOTIFICATION_CATEGORY } from '#domain/constants/council';
import type {
  AffiliationSide,
  CouncilChapterRow,
} from '#domain/entities/council-chapter.entity';
import {
  AFFILIATION_REPOSITORY,
  type IAffiliationRepository,
  type TenantListing,
} from '#domain/repositories/affiliation.repository.interface';
import {
  USER_REPOSITORY,
  type IUserRepository,
} from '#domain/repositories/user.repository.interface';
import { mapWithConcurrency } from '#domain/utils/map-with-concurrency';
import { resolveAppOrigin } from '../../../infrastructure/email/invite-link.util';
import { reportCaughtFailure } from '../../../infrastructure/observability/report-caught-failure';
import { AnalyticsService } from '../analytics.service';
import { EMAIL_SEND_CONCURRENCY } from '../email-send-pool';
import { NotificationService } from '../notification.service';
import { DEFAULT_PUSH_TIME_ZONE, formatSentDay } from '../push-copy';
import { RbacService } from '../rbac.service';
import {
  ANSWERING_PERMISSION,
  CouncilAskService,
  answeringSide,
  seesSignUps,
} from './council-ask.service';

const DAY_MS = 24 * 60 * 60 * 1000;
/** Days until the next reminder, after the first telling and after the second. */
const REMIND_AFTER_DAYS = [3, 7];
const SWEEP_BATCH = 20;
/** A notice that has failed this often is worth an alert, not only a log line. */
const REPORT_AFTER_TRIES = 6;

/** A claimed notice with both sides known. */
interface Notice {
  link: CouncilChapterRow;
  council: TenantListing;
  chapter: TenantListing;
}

/**
 * Telling the other side (#8916, `school-layer.md` § 2.4): an invite or a
 * request reaches every officer who can answer it, as a notification and an
 * email, at once and again after 3 and 10 days; whoever asked hears the
 * answer. What is owed sits on the link's own row, so a failed send is the
 * sweep's to retry, and an answered, cancelled or left link owes nothing
 * more to the officers who were asked.
 */
@Injectable()
export class CouncilLinkNoticeService {
  private readonly logger = new Logger(CouncilLinkNoticeService.name);
  private readonly appOrigin: string;

  constructor(
    @Inject(AFFILIATION_REPOSITORY)
    private readonly affiliations: IAffiliationRepository,
    @Inject(USER_REPOSITORY) private readonly users: IUserRepository,
    @Inject(EMAIL_PROVIDER) private readonly email: IEmailProvider,
    private readonly asks: CouncilAskService,
    private readonly rbac: RbacService,
    private readonly notifications: NotificationService,
    private readonly analytics: AnalyticsService,
    config: ConfigService,
  ) {
    this.appOrigin = resolveAppOrigin(config);
  }

  /** Right after a step. The step is saved, so a failure is the sweep's, never the caller's. */
  async tell(linkId: string): Promise<void> {
    try {
      await this.sendClaimed(await this.affiliations.claimNotices(1, linkId));
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'council-link-notice',
        message: `Could not send council link ${linkId}'s notice; the sweep will`,
        error,
      });
    }
  }

  /** The sweep: every notice that is due, reminders included. */
  async sendDue(): Promise<{ sent: number; failed: number }> {
    const results = await this.sendClaimed(
      await this.affiliations.claimNotices(SWEEP_BATCH),
    );
    const sent = results.filter(Boolean).length;
    return { sent, failed: results.length - sent };
  }

  private async sendClaimed(claimed: CouncilChapterRow[]): Promise<boolean[]> {
    if (!claimed.length) return [];
    const listings = await this.asks.listingsOf(claimed);
    const results: boolean[] = [];
    // One link at a time: its own emails already use the provider's rate.
    for (const link of claimed) {
      const council = listings.get(link.council_id);
      const chapter = listings.get(link.chapter_id);
      if (!council || !chapter) continue;
      results.push(await this.sendOne({ link, council, chapter }));
    }
    return results;
  }

  private async sendOne(notice: Notice): Promise<boolean> {
    const { link } = notice;
    let failure: unknown;
    let sent = false;
    try {
      const asking = link.status === 'proposed';
      sent = asking ? await this.ask(notice) : await this.answer(notice);
      if (sent) {
        const days = asking ? REMIND_AFTER_DAYS[link.notice_sent] : undefined;
        await this.affiliations.settleNotice(
          link,
          days === undefined ? null : new Date(Date.now() + days * DAY_MS),
        );
      }
    } catch (error) {
      failure = error;
      sent = false;
    }
    void this.analytics.trackForChapter(
      'council_link_notice_sent',
      link.proposed_by_side === 'council' ? link.chapter_id : link.council_id,
      {
        asked_by: link.proposed_by_side,
        status: link.status,
        time: link.notice_sent + 1,
        attempt: link.notice_attempts,
        sent,
      },
    );
    if (failure || (!sent && link.notice_attempts >= REPORT_AFTER_TRIES)) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'council-link-notice',
        message: `Council link ${link.id}'s ${link.status} notice failed ${link.notice_attempts} times`,
        error: failure,
      });
    }
    return sent;
  }

  /**
   * The officers who can answer, each told in the app and by email. Once it
   * is in the app, a retry only sends the emails again. True once one went, or nobody has an
   * address to write to.
   */
  private async ask(notice: Notice): Promise<boolean> {
    const { link, council, chapter } = notice;
    const side = answeringSide(link);
    const tenantId = side === 'chapter' ? link.chapter_id : link.council_id;
    const officers = await this.rbac.findUserIdsWithPermissions(tenantId, [
      ANSWERING_PERMISSION[side],
    ]);
    const askers = await this.asks.askersOf(
      [link],
      new Map([
        [council.id, council],
        [chapter.id, chapter],
      ]),
    );
    const by = askers.get(link.id) ?? null;
    if (!link.notice_in_app) {
      if (!(await this.notify(notice, side, officers, by))) return false;
      await this.affiliations.markNoticeInApp(link);
    }
    const contacts = await this.users.findContactsByIds(officers);
    const addresses = contacts.flatMap(
      (person) => writableEmail(person.email) ?? [],
    );
    if (!addresses.length) return true;
    const send = async (to: string[]): Promise<string[]> => {
      const results = await mapWithConcurrency(
        to,
        EMAIL_SEND_CONCURRENCY,
        (address) =>
          this.email.sendCouncilAskEmail({
            to: address,
            askedBy: link.proposed_by_side,
            councilName: council.name,
            chapterName: chapter.name,
            asker: by,
            day: formatSentDay(link.sent_at, DEFAULT_PUSH_TIME_ZONE),
            recruits: seesSignUps(council, chapter),
            reminder: link.notice_sent > 0,
            answerUrl: spaceLink(this.appOrigin, '/', tenantId),
          }),
      );
      return to.filter((_, index) => !results[index]);
    };
    const failed = await send(addresses);
    if (failed.length === addresses.length) return false;
    // Some went, so the sweep would write to those people twice: the rest get
    // their second try here.
    const unsent = failed.length ? await send(failed) : [];
    if (unsent.length) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'council-link-notice',
        message: `Council link ${link.id}'s email reached ${addresses.length - unsent.length} of ${addresses.length} officers`,
      });
    }
    return true;
  }

  /** Whoever asked, while they can still act for their side. */
  private async answer(notice: Notice): Promise<boolean> {
    const { link } = notice;
    const side = link.proposed_by_side;
    const tenantId = side === 'chapter' ? link.chapter_id : link.council_id;
    if (!link.proposed_by) return true;
    const officers = await this.rbac.findUserIdsWithPermissions(tenantId, [
      ANSWERING_PERMISSION[side],
    ]);
    if (!officers.includes(link.proposed_by)) return true;
    const [decider] = link.decided_by
      ? await this.users.findDisplayIdentitiesByIds([link.decided_by])
      : [];
    return this.notify(
      notice,
      side,
      [link.proposed_by],
      decider ? { name: decider.display_name, title: null } : null,
    );
  }

  /**
   * Whether it reached anyone's notifications, or had nobody to reach. Only
   * one that saved no row at all is tried again: a second try would tell
   * whoever it did reach twice.
   */
  private async notify(
    { link, council, chapter }: Notice,
    side: AffiliationSide,
    userIds: string[],
    by: Pick<CouncilAsker, 'name' | 'title'> | null,
  ): Promise<boolean> {
    const words = (timeZone: string) =>
      councilNoticeWords({
        status:
          link.status === 'accepted' || link.status === 'declined'
            ? link.status
            : 'proposed',
        askedBy: link.proposed_by_side,
        council: council.name,
        chapter: chapter.name,
        by,
        reminder: link.notice_sent > 0,
        day: formatSentDay(link.sent_at, timeZone),
      });
    const result = await this.notifications.notifyMembers(
      side === 'chapter' ? chapter.id : council.id,
      userIds,
      {
        ...words(DEFAULT_PUSH_TIME_ZONE),
        personalize: ({ timeZone }) =>
          words(timeZone ?? DEFAULT_PUSH_TIME_ZONE),
        category: COUNCIL_NOTIFICATION_CATEGORY,
        data: { target: { screen: COUNCIL_NOTICE_SCREENS[side] } },
      },
    );
    return !result.failedUserIds.length || result.insertedUserIds.length > 0;
  }
}
