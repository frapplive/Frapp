import { Injectable } from '@nestjs/common';
import { CronExpression } from '@nestjs/schedule';
import { AskHistoryService } from '../services/ask/ask-history.service';
import { ReportedCron } from './reported-cron.decorator';

/**
 * Keeps Ask History's promises (#7363, #7364, `ai.md` § Stored AI text):
 * deletes each chat 90 days after it was last opened, and takes out the
 * answers that read a member who no longer shares chat with AI, whatever
 * the change was (a new sheet version, a deleted account, the chapter's
 * chat switch). A No takes effect at once without it (the service's
 * listener), and reads never serve a chat past its 90 days, so this is what
 * makes both true in the database within the hour.
 *
 * Runs whether or not `AI_ENABLED` is still on: turning AI off must not
 * leave stored text behind past its date.
 */
@Injectable()
export class AskHistorySweepService {
  constructor(private readonly history: AskHistoryService) {}

  @ReportedCron(CronExpression.EVERY_HOUR, { keepWhenMoved: true })
  async handleAskHistorySweep(): Promise<void> {
    await this.sweep(new Date());
  }

  /** One tick. */
  sweep(now: Date): Promise<{ deleted: number; takenOut: number }> {
    return this.history.sweep(now);
  }
}
