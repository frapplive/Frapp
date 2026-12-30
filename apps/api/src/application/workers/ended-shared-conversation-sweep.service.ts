import { Inject, Injectable, Logger } from '@nestjs/common';
import { CronExpression } from '@nestjs/schedule';
import {
  SHARED_CONVERSATION_REPOSITORY,
  type ISharedConversationRepository,
} from '#domain/repositories/shared-conversation.repository.interface';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import { ChatAttachmentService } from '../services/chat-attachment.service';
import { ReportedCron } from './reported-cron.decorator';

/** The most one day deletes. The rest wait for the next. */
export const ENDED_CONVERSATIONS_PER_RUN = 100;

/**
 * Deletes the conversations between chapters that have had nobody in them for a
 * year (`spec/behavior/chat/between-chapters.md` § When someone leaves or
 * changes). The database decides which, so two replicas at once are harmless. Each
 * one is on its own: what fails is reported and tried again the next day.
 */
@Injectable()
export class EndedSharedConversationSweepService {
  private readonly logger = new Logger(
    EndedSharedConversationSweepService.name,
  );

  constructor(
    @Inject(SHARED_CONVERSATION_REPOSITORY)
    private readonly conversations: ISharedConversationRepository,
    private readonly attachments: ChatAttachmentService,
  ) {}

  @ReportedCron(CronExpression.EVERY_DAY_AT_5AM)
  async handleEndedSharedConversationSweep(): Promise<void> {
    const ended = await this.conversations.findEnded(
      ENDED_CONVERSATIONS_PER_RUN,
    );
    let deleted = 0;
    for (const id of ended) {
      try {
        if (!(await this.conversations.deleteEnded(id))) continue;
        await this.attachments.deleteEndedConversationFiles(id);
        await this.conversations.forgetEnded(id);
        deleted += 1;
      } catch (error) {
        reportCaughtFailure(this.logger, {
          level: 'warning',
          site: 'ended-shared-conversation',
          message: `ended conversation sweep: ${id} is not all deleted; trying again tomorrow`,
          error,
        });
      }
    }
    if (ended.length > 0) {
      this.logger.log(
        `ended conversation sweep: deleted ${deleted} of ${ended.length} conversations with nobody in them`,
      );
    }
  }
}
