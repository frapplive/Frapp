import { Inject, Injectable, Logger } from '@nestjs/common';
import { CronExpression } from '@nestjs/schedule';
import { ReportedCron } from './reported-cron.decorator';
import { ScheduledWorkProbe } from './scheduled-work-probe.service';
import {
  CHAPTER_DRIVE_REPOSITORY,
  type IChapterDriveRepository,
} from '#domain/repositories/chapter-drive.repository.interface';
import {
  CHAPTER_DRIVE_LINK_REPOSITORY,
  type IChapterDriveLinkRepository,
} from '#domain/repositories/chapter-drive-link.repository.interface';
import type { ChapterDriveConnection } from '#domain/entities/chapter-drive-connection.entity';
import { mapWithConcurrency } from '#domain/utils/map-with-concurrency';
import {
  DRIVE_LEASE_MS,
  GoogleDriveSyncService,
  type DriveSyncOutcome,
} from '../services/google-drive/google-drive-sync.service';
import {
  GoogleDriveLinkService,
  type DriveLinkOutcome,
} from '../services/google-drive/google-drive-link.service';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import { runJob } from '../../infrastructure/observability/run-job';

/** Chapters' folders synced at once on this server. */
export const GOOGLE_DRIVE_SYNCS_AT_ONCE = 2;
/**
 * Linked files checked per tick (#5434). A check is one metadata call, plus a
 * download only when the file changed, so far more fit in a tick than folders.
 */
export const GOOGLE_DRIVE_LINK_BATCH = 40;
/** Linked files checked at once within a tick. */
const LINK_CONCURRENCY = 4;
/**
 * A claimed link's lease. Longer than a tick's checks can take, so two replicas
 * never copy one file at once: 40 links over 4 workers is 10 checks each, and
 * one download is capped at 90 seconds.
 */
const LINK_LEASE_SECONDS = 30 * 60;

/**
 * Keeps chapters' connected Google Drive folders copied into Documents
 * (#5157; `spec/behavior/chapter-docs.md` § Google Drive folder).
 *
 * Every minute it claims the folders that are due (a new connection, Sync
 * now, a pass that left more to copy, or 15 minutes since the last) and the
 * disconnected ones waiting for their copies to be removed. The claim is a
 * leased compare-and-set in the database, so on several API replicas each
 * folder goes to one. A tick claims only what it can start on, so a chapter
 * whose Drive takes long to copy holds up one of the places, not the others'
 * turns. While Google Drive is switched off on this server (the key unset) it
 * syncs nothing, and says so once: something was due, so a chapter is waiting
 * on it.
 */
@Injectable()
export class GoogleDriveSyncSweepService {
  private readonly logger = new Logger(GoogleDriveSyncSweepService.name);
  /** Passes under way, counting places a claim is being made for. */
  private syncing = 0;
  private runningLinks = false;
  private saidOff = false;

  constructor(
    @Inject(CHAPTER_DRIVE_REPOSITORY)
    private readonly repo: IChapterDriveRepository,
    private readonly sync: GoogleDriveSyncService,
    @Inject(CHAPTER_DRIVE_LINK_REPOSITORY)
    private readonly linkRepo: IChapterDriveLinkRepository,
    private readonly links: GoogleDriveLinkService,
    private readonly work: ScheduledWorkProbe,
  ) {}

  @ReportedCron(CronExpression.EVERY_MINUTE)
  async handleGoogleDriveSync(): Promise<void> {
    // One shared read a tick says whether anything is due (#6061).
    if (!(await this.work.isDue('google_drive_folders'))) return;
    await this.sweep(new Date());
  }

  /**
   * Linked files tick on their own, so a long folder pass never holds up
   * their 15-minute checks or Sync now.
   */
  @ReportedCron(CronExpression.EVERY_MINUTE)
  async handleGoogleDriveLinkSync(): Promise<void> {
    // One shared read a tick says whether anything is due (#6061).
    if (!(await this.work.isDue('google_drive_links'))) return;
    if (this.runningLinks) return;
    this.runningLinks = true;
    try {
      await this.sweepLinks(new Date());
    } finally {
      this.runningLinks = false;
    }
  }

  async sweep(now: Date): Promise<Record<DriveSyncOutcome | 'error', number>> {
    const tally: Record<DriveSyncOutcome | 'error', number> = {
      synced: 0,
      more: 0,
      no_access: 0,
      rate_limited: 0,
      disconnected: 0,
      stopped: 0,
      error: 0,
    };
    if (!this.sync.isAvailable()) {
      await this.sayOff('google_drive_folders');
      return tally;
    }
    const free = GOOGLE_DRIVE_SYNCS_AT_ONCE - this.syncing;
    if (free <= 0) return tally;
    this.syncing += free;
    let claimed: ChapterDriveConnection[] = [];
    try {
      claimed = await this.repo.claim(now, free, DRIVE_LEASE_MS / 1000);
    } finally {
      this.syncing -= free - claimed.length;
    }
    await Promise.all(
      claimed.map(async (connection) => {
        try {
          // A row of its own for each pass: how long it took and what it did.
          const outcome = await runJob(
            'google-drive-pass',
            { chapterId: connection.chapter_id },
            () => this.sync.process(connection, now),
          );
          tally[outcome] += 1;
        } catch (error) {
          tally.error += 1;
          reportCaughtFailure(this.logger, {
            level: 'warning',
            site: 'google-drive-sync',
            message: `Google Drive sync broke for connection ${connection.id}; it is tried again in five minutes`,
            error,
          });
        } finally {
          this.syncing -= 1;
        }
      }),
    );
    return tally;
  }

  /** Said of a folder or a linked file that is due, never of a read that failed. */
  private async sayOff(
    key: 'google_drive_folders' | 'google_drive_links',
  ): Promise<void> {
    const waiting = await this.work.foundDue(key);
    // Read after the wait: both ticks ask in the same minute.
    if (!waiting || this.saidOff) return;
    this.saidOff = true;
    reportCaughtFailure(this.logger, {
      level: 'error',
      site: 'google-drive-sync-off',
      message:
        'A chapter has Google Drive connected, but this server has no service account for it, so nothing syncs',
    });
  }

  /**
   * Files added by link (#5434): each due one is checked against Drive and
   * copied again when it changed. A link is due 15 minutes after its last
   * check, or at once after Sync now.
   */
  async sweepLinks(
    now: Date,
  ): Promise<Record<DriveLinkOutcome | 'error', number>> {
    const tally: Record<DriveLinkOutcome | 'error', number> = {
      unchanged: 0,
      updated: 0,
      no_access: 0,
      rate_limited: 0,
      kept: 0,
      gone: 0,
      error: 0,
    };
    if (!this.links.isAvailable()) {
      await this.sayOff('google_drive_links');
      return tally;
    }
    const claimed = await this.linkRepo.claim(
      now,
      GOOGLE_DRIVE_LINK_BATCH,
      LINK_LEASE_SECONDS,
    );
    await mapWithConcurrency(claimed, LINK_CONCURRENCY, async (link) => {
      try {
        tally[await this.links.process(link, now)] += 1;
      } catch (error) {
        tally.error += 1;
        reportCaughtFailure(this.logger, {
          level: 'warning',
          site: 'google-drive-link-sync',
          message: `Google Drive link check broke for link ${link.id}; it is tried again in five minutes`,
          error,
        });
      }
    });
    return tally;
  }
}
