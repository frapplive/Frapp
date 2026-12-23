import { Injectable, Logger } from '@nestjs/common';
import { CronExpression } from '@nestjs/schedule';
import { PnmService } from '../services/pnm.service';
import { ReportedCron } from './reported-cron.decorator';

/**
 * Councils' recruitment seasons open and close on their dates (#8788,
 * `ifc-recruitment.md` § The season). Hourly: `advance_recruitment_seasons`
 * moves each season, and the chapters of every open one then send up any
 * sign-up that hasn't gone: those made before it opened, and any whose first
 * try failed. What already went up isn't sent twice.
 */
@Injectable()
export class RecruitmentSeasonWorkerService {
  private readonly logger = new Logger(RecruitmentSeasonWorkerService.name);

  constructor(private readonly pnms: PnmService) {}

  @ReportedCron(CronExpression.EVERY_HOUR)
  async handleRecruitmentSeasons(): Promise<void> {
    const open = await this.pnms.advanceSeasons(new Date());
    if (open > 0) this.logger.log(`recruitment seasons: ${open} open`);
  }
}
