import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { CronExpression } from '@nestjs/schedule';
import {
  CHAPTER_DRIVE_ACCESS_REPOSITORY,
  type IChapterDriveAccessRepository,
} from '#domain/repositories/chapter-drive-access.repository.interface';
import {
  DRIVE_ACCESS_LEASE_SECONDS,
  GoogleDriveAccessRunService,
} from '../services/google-drive/google-drive-access-run.service';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import { runJob } from '../../infrastructure/observability/run-job';
import { ReportedCron } from './reported-cron.decorator';
import { ScheduledWorkProbe } from './scheduled-work-probe.service';

/**
 * Chapters worked on at once by one replica. Google counts calls by service
 * account, which every chapter shares.
 */
const CHAPTERS_AT_ONCE = 3;
/** How long a shutdown waits for the change each run is making. */
const SHUTDOWN_WAIT_MS = 15_000;

/**
 * Keeps who opens a chapter's Google Drive folders the same as who sees them in
 * Frapp (#6598; `spec/behavior/chapter-docs.md` § Access in Google Drive).
 *
 * Every minute it takes the chapters that are due: one where something changed
 * that could move someone's access (the database marks it in the same save), one
 * an officer is reviewing, and each one that is on about once a day, at a time of
 * its own. The claim is a leased compare-and-set, so on several replicas each
 * chapter goes to one. A chapter whose run is still going doesn't hold up the
 * next tick: it takes what room is left.
 */
@Injectable()
export class GoogleDriveAccessSweepService implements OnApplicationShutdown {
  private readonly logger = new Logger(GoogleDriveAccessSweepService.name);
  private readonly running = new Set<Promise<void>>();
  /** Claims in progress, which count as room taken. */
  private claiming = 0;
  private stopping = false;

  constructor(
    @Inject(CHAPTER_DRIVE_ACCESS_REPOSITORY)
    private readonly access: IChapterDriveAccessRepository,
    private readonly runs: GoogleDriveAccessRunService,
    private readonly work: ScheduledWorkProbe,
  ) {}

  @ReportedCron(CronExpression.EVERY_MINUTE)
  async handleGoogleDriveAccess(): Promise<void> {
    // One shared read a tick says whether anything is due (#6061).
    if (!(await this.work.isDue('google_drive_access'))) return;
    await this.sweep(new Date());
    await this.idle();
  }

  /** An officer is waiting: takes what is due now, not at the next minute. */
  wake(): void {
    this.sweep(new Date()).catch((error: unknown) => {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'google-drive-access-wake',
        message: 'Drive access claim failed; the next tick takes it',
        error,
      });
    });
  }

  /** Starts a run for each chapter that is due, as far as there is room. */
  async sweep(now: Date): Promise<number> {
    const room = CHAPTERS_AT_ONCE - this.running.size - this.claiming;
    if (this.stopping || room <= 0 || !this.runs.isAvailable()) return 0;
    this.claiming += room;
    try {
      const claimed = await this.access.claim(
        now,
        room,
        DRIVE_ACCESS_LEASE_SECONDS,
      );
      for (const chapter of claimed) {
        // A row of its own for each run: how long it took and what it did.
        const run = runJob(
          'google-drive-access-pass',
          { chapterId: chapter.chapter_id },
          () => this.runs.process(chapter),
        )
          .then(() => undefined)
          .catch((error: unknown) => {
            reportCaughtFailure(this.logger, {
              level: 'error',
              site: 'google-drive-access',
              message: `Drive access broke for chapter ${chapter.chapter_id}; its lease runs out and it is tried again`,
              error,
            });
          })
          .finally(() => this.running.delete(run));
        this.running.add(run);
      }
      return claimed.length;
    } finally {
      this.claiming -= room;
    }
  }

  /** Resolves once the runs in progress have ended. */
  async idle(): Promise<void> {
    await Promise.all(this.running);
  }

  /** A deploy gives each chapter back after the change it is making. */
  async onApplicationShutdown(): Promise<void> {
    this.stopping = true;
    this.runs.stop();
    let timer: NodeJS.Timeout | undefined;
    await Promise.race([
      this.idle(),
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, SHUTDOWN_WAIT_MS);
        timer.unref?.();
      }),
    ]);
    clearTimeout(timer);
  }
}
