import { Inject, Injectable, Logger } from '@nestjs/common';
import { CronExpression } from '@nestjs/schedule';
import { ReportedCron } from './reported-cron.decorator';
import { FindTimeEndingService } from '../services/find-time-ending.service';
import {
  SCHEDULED_JOBS_REPOSITORY,
  type IScheduledJobsRepository,
} from '#domain/repositories/scheduled-jobs.repository.interface';

/** Ends the Find a time cards whose answers are in (#9181). */
@Injectable()
export class FindTimeSweepService {
  private readonly logger = new Logger(FindTimeSweepService.name);

  constructor(
    @Inject(SCHEDULED_JOBS_REPOSITORY)
    private readonly repository: IScheduledJobsRepository,
    private readonly findTimeEndings: FindTimeEndingService,
  ) {}

  @ReportedCron(CronExpression.EVERY_5_MINUTES)
  async handleFindTimeEndingSweep(): Promise<void> {
    await this.sweepFindTimes(new Date());
  }

  /**
   * The event is made, or whoever posted the card is asked. Which cards those
   * are and what happens to them is `FindTimeEndingService`'s, which takes its
   * own claim on each card rather than a dispatch row.
   */
  async sweepFindTimes(now: Date): Promise<{ ended: number }> {
    const cards = await this.repository.findUnendedFindTimes();
    const { ended } = await this.findTimeEndings.endFinished(cards, now);
    if (ended > 0) this.logger.log(`find-time sweep: ended ${ended} cards`);
    return { ended };
  }
}
