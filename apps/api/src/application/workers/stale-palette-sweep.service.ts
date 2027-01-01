import { Inject, Injectable, Logger } from '@nestjs/common';
import { CronExpression } from '@nestjs/schedule';
import { CHAPTER_PALETTE_ENGINE_VERSION } from '@repo/chapter-theme';
import { ReportedCron } from './reported-cron.decorator';
import {
  SCHEDULED_JOBS_REPOSITORY,
  type IScheduledJobsRepository,
} from '#domain/repositories/scheduled-jobs.repository.interface';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import {
  buildChapterPalette,
  chapterPaletteColumns,
  logChapterPaletteWarnings,
} from '../services/chapter-palette';

/**
 * Carries an accent-engine change to the chapters already stored (#1165).
 * What it looks for is keyed on the engine version, so it takes no clock.
 */
@Injectable()
export class StalePaletteSweepService {
  private readonly logger = new Logger(StalePaletteSweepService.name);

  constructor(
    @Inject(SCHEDULED_JOBS_REPOSITORY)
    private readonly repository: IScheduledJobsRepository,
  ) {}

  /**
   * Hourly: an engine change reaches every stored chapter within an hour of the
   * deploy that ships it. Nothing else is time-sensitive here, and once every
   * row is current each tick is one query that returns nothing.
   */
  @ReportedCron(CronExpression.EVERY_HOUR)
  async handleStalePaletteSweep(): Promise<void> {
    await this.sweepStalePalettes();
  }

  /**
   * Recompute every stored `theme_palette` the running accent engine did not
   * write (#1165, accent-engine.md §4).
   *
   * The palette is cached on the chapter and never regenerated on read, so
   * before this an engine change reached only the chapters that saved after it
   * shipped. The #2541 fill floor made that an accessibility gap: a dark-accent
   * row written before it paints a sub-3:1 `accent-primary`. Each palette now
   * carries the version that wrote it, and bumping
   * `CHAPTER_PALETTE_ENGINE_VERSION` puts every older row back in this sweep's
   * candidate set.
   *
   * Derivation is `buildChapterPalette`, the same builder every writer uses,
   * seeded from `branding.colors.accent`, the same seed the recompute endpoint
   * reads. The whole map is replaced, as every writer does, so a row still
   * holding the dead legacy keys loses them here.
   *
   * **No dispatch claim.** Two replicas firing together both recompute, and
   * the write is compare-and-set (`writeRecomputedPalette`), so the second finds
   * the row current and writes nothing. The claim table exists to stop a
   * duplicate side effect, and a palette written twice with the same value is
   * not one. The guard's other half, the seed, is what stops this sweep from
   * overwriting an officer's accent save that landed after the read.
   *
   * Converges: an invalid seed still produces a palette (the default seed's,
   * logged once), which stamps the row, so no row is retried forever over bad data.
   * Only a row whose write fails outright stays stale, and it is logged every
   * tick until it succeeds.
   */
  async sweepStalePalettes(): Promise<{
    recomputed: number;
    superseded: number;
    failed: number;
  }> {
    const chapters = await this.repository.findChaptersWithStalePalette(
      CHAPTER_PALETTE_ENGINE_VERSION,
    );

    let recomputed = 0;
    let superseded = 0;
    let failed = 0;
    for (const chapter of chapters) {
      try {
        const seed = chapter.seed ?? undefined;
        const build = buildChapterPalette({ accent: seed });
        logChapterPaletteWarnings(
          this.logger,
          `for chapter ${chapter.id}`,
          seed,
          build,
        );
        const written = await this.repository.writeRecomputedPalette(
          chapter,
          chapterPaletteColumns(build),
        );
        if (written) recomputed += 1;
        else superseded += 1;
      } catch (error) {
        failed += 1;
        reportCaughtFailure(this.logger, {
          level: 'warning',
          site: 'palette-sweep-chapter-recompute',
          message: `palette sweep: chapter ${chapter.id} could not be recomputed; it stays stale until a later tick succeeds`,
          error,
        });
      }
    }

    if (chapters.length > 0) {
      this.logger.log(
        `palette sweep: recomputed ${recomputed}/${chapters.length} stale palettes to engine v${CHAPTER_PALETTE_ENGINE_VERSION}` +
          (superseded > 0
            ? `; ${superseded} changed during the sweep and were left to their newer write`
            : '') +
          (failed > 0 ? `; ${failed} failed` : ''),
      );
    }
    return { recomputed, superseded, failed };
  }
}
