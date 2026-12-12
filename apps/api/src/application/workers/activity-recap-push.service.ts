import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { CronExpression } from '@nestjs/schedule';
import { RECAP_PUSH_AUDIENCE } from '@repo/validation';
import { recapFigures } from '@repo/formatting';
import { ReportedCron } from './reported-cron.decorator';
import {
  CHAPTER_REPOSITORY,
  type ChapterRecapPushTarget,
  type IChapterRepository,
} from '#domain/repositories/chapter.repository.interface';
import {
  ACTIVITY_RECAP_PUSH_REPOSITORY,
  type IActivityRecapPushRepository,
} from '#domain/repositories/activity-recap-push.repository.interface';
import { zonedTimeToUtc } from '#domain/utils/zoned-time';
import {
  ActivityRecapService,
  type ActivityRecap,
} from '../services/activity-recap.service';
import {
  NotificationService,
  type NotifyRecipientOverride,
} from '../services/notification.service';
import { RbacService } from '../services/rbac.service';
import { DEFAULT_PUSH_TIME_ZONE } from '../services/push-copy';
import { localClock, localDateKey } from '../services/local-clock';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import { InvariantError } from '#domain/errors/domain-error';

/**
 * The window, in the member's own zone, in which their weekly recap push goes
 * out: Sunday from 9 AM to noon, the first hourly tick in it. The same
 * morning window as the daily task reminders (#4788), on the first day of
 * the member's week, when Activity's "Last week" card starts showing.
 * `morning_work_pending` (`20261202204747_wake_api_for_morning_reminders.sql`) wakes a
 * sleeping staging API before 09:00 on Sunday; change both together.
 */
const RECAP_PUSH_FROM_HOUR = 9;
const RECAP_PUSH_UNTIL_HOUR = 12;

/** Maximum concurrent recap loads per chapter sweep batch. */
const RECAP_LOAD_CONCURRENCY = 10;

/**
 * Maximum due members claimed, loaded, and dispatched in one batch. Keeping
 * each batch bounded limits how many weekly claims are in flight before
 * `notifyMembers` runs, matching `ID_CHUNK_SIZE` and Expo's 100-message chunk.
 */
export const RECAP_BATCH_SIZE = 100;

/**
 * The preference category the push is sent under: the "Weekly recap" switch
 * in notification settings (`NOTIFICATION_CATEGORIES` in `@repo/validation`).
 */
export const RECAP_NOTIFICATION_CATEGORY = 'recap';

/** The week a recap push sums up, in the member's own zone. */
export interface RecapPushWeek {
  /** Where the member's current week began: this Sunday's local midnight. */
  weekStart: Date;
  /** Where the recapped week began: last Sunday's local midnight. */
  lastWeekStart: Date;
  /** Last Sunday's date, `YYYY-MM-DD`: the push's once-a-week key. */
  firstDay: string;
}

/**
 * The week whose recap is due at `now` for a member in `timeZone`, or null
 * when it isn't Sunday morning there ({@link RECAP_PUSH_FROM_HOUR} to
 * {@link RECAP_PUSH_UNTIL_HOUR}). A member with no zone, or one this runtime
 * can't read, is placed in the zone their pushes fall back to.
 */
export function recapPushWeek(
  now: Date,
  timeZone: string | null,
): RecapPushWeek | null {
  let zone = timeZone ?? DEFAULT_PUSH_TIME_ZONE;
  let clock = localClock(now, zone);
  if (!clock) {
    zone = DEFAULT_PUSH_TIME_ZONE;
    clock = localClock(now, zone);
  }
  if (!clock) return null;
  const { year, month, day, hour } = clock;
  if (new Date(Date.UTC(year, month - 1, day)).getUTCDay() !== 0) return null;
  if (hour < RECAP_PUSH_FROM_HOUR || hour >= RECAP_PUSH_UNTIL_HOUR) {
    return null;
  }
  const lastSunday = new Date(Date.UTC(year, month - 1, day - 7));
  const firstDay = localDateKey({
    year: lastSunday.getUTCFullYear(),
    month: lastSunday.getUTCMonth() + 1,
    day: lastSunday.getUTCDate(),
  });
  // Each Sunday's own local midnight, so a week that crossed a clock change
  // is an hour longer or shorter, as the card's is; a skipped midnight
  // begins the day at the first instant it has.
  const weekStart = zonedTimeToUtc(localDateKey(clock), '00:00', zone);
  const lastWeekStart = zonedTimeToUtc(firstDay, '00:00', zone);
  if (!weekStart || !lastWeekStart) return null;
  return { weekStart, lastWeekStart, firstDay };
}

/**
 * Whether it is Sunday morning anywhere a member can be: from 9 AM Sunday at
 * UTC+14 (Saturday 19:00 UTC) to noon Sunday at UTC−12 (Monday 00:00 UTC).
 * Outside it a tick reads nothing.
 */
export function recapPushSeason(now: Date): boolean {
  const day = now.getUTCDay();
  return day === 0 || (day === 6 && now.getUTCHours() >= 19);
}

/**
 * The push's line: the recap's figures as Activity's "Last week" card words
 * them (`recapFigures` in `@repo/formatting`, the card's own wording), each
 * in a few words, joined with " · ". With nothing to recap there is no push.
 */
export function recapPushBody(recap: ActivityRecap): string | null {
  const figures = recapFigures(recap);
  return figures.length > 0
    ? figures.map((figure) => figure.spokenLabel).join(' · ')
    : null;
}

/**
 * The weekly recap push (#4985, `spec/behavior/activity.md` § Recap): on
 * Sunday morning in each member's own zone, last week's recap line, the
 * figures Activity's "Last week" card shows, for each chapter they're in.
 * Sent to the members who can read the recap (`members:view`, the route's
 * permission), under the `recap` category, so the "Weekly recap" switch in
 * notification settings turns it off. Nothing is sent for a week with
 * nothing to recap.
 *
 * Runs hourly on every API replica, as the daily reminders do (#4788).
 * Before reading a member's recap, a sweep claims their week for the chapter
 * (`activity_recap_pushes`, keyed by chapter, member and the week's first
 * day): only the claim that lands sends, so a member hears once however many
 * replicas tick. A recap that couldn't be read whole, or a send that failed
 * before its in-app row was written (`notifyMembers` reports those in
 * `failedUserIds` or throws; a push the provider drops after that is reported
 * there and not retried, or the row would be written twice), gives its claim
 * back, so the next tick in the window tries again; an empty week keeps it, so
 * it isn't read again each hour. Due members are processed in batches of
 * {@link RECAP_BATCH_SIZE} and any unsent claims in flight are released on
 * shutdown, so an instance stopping mid-sweep does not strand a chapter's week.
 * Ticks on one replica don't overlap. A canceled chapter sends none.
 */
@Injectable()
export class ActivityRecapPushService implements OnApplicationShutdown {
  private readonly logger = new Logger(ActivityRecapPushService.name);
  private running = false;
  private shuttingDown = false;
  /**
   * Claims won in the active batch that have not yet been handed to
   * `notifyMembers` (and are not empty weeks). Released on shutdown so an
   * instance stopped between load and send does not lose those members' week.
   */
  private readonly pendingClaims = new Map<
    string,
    { chapterId: string; userId: string; firstDay: string }
  >();

  constructor(
    @Inject(CHAPTER_REPOSITORY)
    private readonly chapterRepo: IChapterRepository,
    @Inject(ACTIVITY_RECAP_PUSH_REPOSITORY)
    private readonly claims: IActivityRecapPushRepository,
    private readonly rbac: RbacService,
    private readonly recapService: ActivityRecapService,
    private readonly notificationService: NotificationService,
  ) {}

  @ReportedCron(CronExpression.EVERY_HOUR)
  async handleRecapPushes(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      await this.sweep(new Date());
    } finally {
      this.running = false;
    }
  }

  async onApplicationShutdown(): Promise<void> {
    this.shuttingDown = true;
    const toRelease = [...this.pendingClaims.values()];
    this.pendingClaims.clear();
    await Promise.all(
      toRelease.map((entry) =>
        this.releaseClaim(entry.chapterId, entry.userId, entry.firstDay),
      ),
    );
  }

  /** One pass over every chapter. Returns how many pushes went out. */
  async sweep(now: Date): Promise<number> {
    if (this.shuttingDown || !recapPushSeason(now)) return 0;
    const chapters = await this.chapterRepo.findForRecapPush();
    let sent = 0;
    for (const chapter of chapters) {
      if (this.shuttingDown) break;
      try {
        sent += await this.sweepChapter(chapter, now);
      } catch (error) {
        // One chapter's failure doesn't hold back the rest; its members are
        // tried again next tick.
        reportCaughtFailure(this.logger, {
          level: 'warning',
          site: 'activity-recap-push',
          message: `recap pushes failed for chapter ${chapter.id}; tried again next tick`,
          error,
        });
      }
    }
    return sent;
  }

  private async sweepChapter(
    chapter: ChapterRecapPushTarget,
    now: Date,
  ): Promise<number> {
    // The audience the "Weekly recap" switch is drawn for, so the switch and
    // the push can't name different members.
    const readers = await this.rbac.findUserIdsWithAnyPermissions(
      chapter.id,
      RECAP_PUSH_AUDIENCE,
    );
    if (readers.length === 0 || this.shuttingDown) return 0;
    // The zone a push to the member would use (`recipientTimeZone`).
    const zones = await this.notificationService.timeZonesFor(readers);

    const dueReaders: Array<{ userId: string; week: RecapPushWeek }> = [];
    for (const userId of readers) {
      const week = recapPushWeek(now, zones.get(userId) ?? null);
      if (week) dueReaders.push({ userId, week });
    }
    if (dueReaders.length === 0 || this.shuttingDown) return 0;

    let sent = 0;
    for (
      let offset = 0;
      offset < dueReaders.length && !this.shuttingDown;
      offset += RECAP_BATCH_SIZE
    ) {
      const batch = dueReaders.slice(offset, offset + RECAP_BATCH_SIZE);
      sent += await this.sweepChapterBatch(chapter, batch, now);
    }
    return sent;
  }

  private async sweepChapterBatch(
    chapter: ChapterRecapPushTarget,
    batch: ReadonlyArray<{ userId: string; week: RecapPushWeek }>,
    now: Date,
  ): Promise<number> {
    const ready: Array<{
      userId: string;
      week: RecapPushWeek;
      body: string;
      claimKey: string;
    }> = [];
    let nextIndex = 0;
    const workerCount = Math.min(RECAP_LOAD_CONCURRENCY, batch.length);

    await Promise.all(
      Array.from({ length: workerCount }, async () => {
        while (nextIndex < batch.length && !this.shuttingDown) {
          const { userId, week } = batch[nextIndex++];
          const claimKey = `${chapter.id}:${userId}:${week.firstDay}`;
          let claimed = false;
          try {
            claimed = await this.claims.claim(
              chapter.id,
              userId,
              week.firstDay,
            );
            if (!claimed) continue;

            if (this.shuttingDown) {
              await this.releaseClaim(chapter.id, userId, week.firstDay);
              break;
            }
            this.pendingClaims.set(claimKey, {
              chapterId: chapter.id,
              userId,
              firstDay: week.firstDay,
            });

            const body = await this.loadRecapBody(chapter, userId, week, now);
            if (!body) {
              // Empty week: keep the claim so it is not read again this hour.
              this.pendingClaims.delete(claimKey);
              continue;
            }

            if (this.shuttingDown) {
              if (this.pendingClaims.delete(claimKey)) {
                await this.releaseClaim(chapter.id, userId, week.firstDay);
              }
              break;
            }

            ready.push({ userId, week, body, claimKey });
          } catch (error) {
            reportCaughtFailure(this.logger, {
              level: 'warning',
              site: 'activity-recap-push',
              message: `recap push failed for a member of chapter ${chapter.id}; tried again next tick`,
              error,
            });
            if (claimed && this.pendingClaims.delete(claimKey)) {
              await this.releaseClaim(chapter.id, userId, week.firstDay);
            }
          }
        }
      }),
    );

    if (ready.length === 0) return 0;

    if (this.shuttingDown) {
      await Promise.all(
        ready
          .filter((entry) => this.pendingClaims.delete(entry.claimKey))
          .map((entry) =>
            this.releaseClaim(chapter.id, entry.userId, entry.week.firstDay),
          ),
      );
      return 0;
    }

    // Hand off to `notifyMembers`: once the write is in flight, its
    // `failedUserIds` / `catch` handler owns claim release so we never release
    // a claim whose in-app row is already committing.
    for (const entry of ready) {
      this.pendingClaims.delete(entry.claimKey);
    }

    const readyByUser = new Map(ready.map((entry) => [entry.userId, entry]));
    const overridesByUser = new Map<string, NotifyRecipientOverride>(
      ready.map((entry) => [entry.userId, { body: entry.body }]),
    );

    try {
      const result = await this.notificationService.notifyMembers(
        chapter.id,
        ready.map((entry) => entry.userId),
        {
          title: `Last week in ${chapter.name}`,
          body: ready[0].body,
          category: RECAP_NOTIFICATION_CATEGORY,
          data: { target: { screen: 'activity' } },
        },
        { overridesByUser },
      );

      if (result.failedUserIds.length > 0) {
        const failedChunks =
          result.failedChunks && result.failedChunks.length > 0
            ? result.failedChunks
            : [{ count: result.failedUserIds.length, cause: undefined }];
        for (const chunk of failedChunks) {
          reportCaughtFailure(this.logger, {
            level: 'warning',
            site: 'activity-recap-push',
            message: `recap push failed for ${chunk.count} member(s) of chapter ${chapter.id}; tried again next tick`,
            ...(chunk.cause !== undefined ? { error: chunk.cause } : {}),
          });
        }
        await Promise.all(
          result.failedUserIds.map((failedUserId) => {
            const entry = readyByUser.get(failedUserId);
            if (!entry) return Promise.resolve();
            return this.releaseClaim(
              chapter.id,
              failedUserId,
              entry.week.firstDay,
            );
          }),
        );
      }

      return result.insertedUserIds.length;
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'activity-recap-push',
        message: `recap push failed for ${ready.length} member(s) of chapter ${chapter.id}; tried again next tick`,
        error,
      });
      await Promise.all(
        ready.map((entry) =>
          this.releaseClaim(chapter.id, entry.userId, entry.week.firstDay),
        ),
      );
      return 0;
    }
  }

  private async releaseClaim(
    chapterId: string,
    userId: string,
    firstDay: string,
  ): Promise<void> {
    await this.claims
      .release(chapterId, userId, firstDay)
      .catch((releaseError: unknown) => {
        // The claim stays, so this member's recap won't go out this week.
        reportCaughtFailure(this.logger, {
          level: 'error',
          site: 'activity-recap-push-release',
          message: `recap push claim for a member of chapter ${chapterId} could not be given back; their recap is skipped this week`,
          error: releaseError,
        });
      });
  }

  /**
   * Reads the member's recap and formats its push body. Null for a week with
   * nothing to recap; throws for one that couldn't be read whole, so the caller
   * gives the claim back.
   */
  private async loadRecapBody(
    chapter: ChapterRecapPushTarget,
    userId: string,
    week: RecapPushWeek,
    now: Date,
  ): Promise<string | null> {
    const recap = await this.recapService.getRecap(
      chapter.id,
      userId,
      chapter.enabled_modules,
      {
        weekStart: week.weekStart,
        lastWeekStart: week.lastWeekStart,
        firstDay: week.firstDay,
        now,
      },
    );
    if (recap.unavailable.length > 0) {
      throw new InvariantError(
        `recap parts unavailable: ${recap.unavailable.join(', ')}`,
      );
    }
    return recapPushBody(recap);
  }
}
