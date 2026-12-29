import { Injectable, Logger } from '@nestjs/common';
import { CronExpression } from '@nestjs/schedule';
import { ReadersTranscriptService } from '../services/readers-transcript.service';
import { ReportedCron } from './reported-cron.decorator';

/**
 * Asks for the readers' transcript of posted minutes that have none (#9375),
 * every ten minutes, in every chapter: the ones posted before it existed, and
 * the ones a failure left. A run is asked for once however many instances
 * tick, and one that can't be made waits a day. A failure is reported by
 * `@ReportedCron` and the next tick tries again.
 */
@Injectable()
export class ReadersTranscriptSweepService {
  private readonly logger = new Logger(ReadersTranscriptSweepService.name);

  constructor(private readonly transcripts: ReadersTranscriptService) {}

  @ReportedCron(CronExpression.EVERY_10_MINUTES)
  async handleReadersTranscriptSweep(): Promise<void> {
    const asked = await this.transcripts.sweep();
    if (asked > 0) this.logger.log(`Asked for ${asked} readers' transcripts`);
  }
}
