import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { CronExpression } from '@nestjs/schedule';
import {
  MEMBER_NUDGE_REPOSITORY,
  type IMemberNudgeRepository,
} from '#domain/repositories/member-nudge.repository.interface';
import { AiConsentService } from '../services/ai/ai-consent.service';
import { ReportedCron } from './reported-cron.decorator';

/**
 * What member nudges (#4781) still owe now that they are out (Paul,
 * 2026-12-18; epic #4777 keeps the idea): the AI's words on cards that were
 * showing when they went are cleared, as `spec/behavior/ai.md` § Nudges and
 * the privacy policy promise.
 *
 * - A No on the AI sheet deletes the member's showing AI-written cards at
 *   once (the listener below; safe to run twice).
 * - Hourly, every showing card is closed and its words deleted. No card can
 *   show any more, so none waits for its own time to pass. After the first
 *   tick this finds nothing.
 *
 * Runs on every replica and on a staging that moved to production: an update
 * another replica already made changes nothing, and it only deletes words.
 */
@Injectable()
export class MemberNudgeRetentionService implements OnModuleInit {
  private readonly logger = new Logger(MemberNudgeRetentionService.name);

  constructor(
    @Inject(MEMBER_NUDGE_REPOSITORY)
    private readonly nudges: IMemberNudgeRepository,
    private readonly consent: AiConsentService,
  ) {}

  onModuleInit(): void {
    this.consent.onConsentWithdrawn(async (userId) => {
      await this.nudges.deleteWrittenByUser(userId);
    });
  }

  @ReportedCron(CronExpression.EVERY_HOUR, { keepWhenMoved: true })
  async handleMemberNudgeRetentionSweep(): Promise<void> {
    await this.sweep(new Date());
  }

  async sweep(now: Date): Promise<number> {
    const closed = await this.nudges.closeAllShowing(now.toISOString());
    if (closed > 0) {
      this.logger.log(`member nudge sweep: closed ${closed} showing cards`);
    }
    return closed;
  }
}
