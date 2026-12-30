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
 * Deletes the conversations between chapters that nobody could open for a year
 * (`spec/behavior/chat/between-chapters.md` § When someone leaves or changes).
 * The database decides which, and a replica running at the same moment deletes
 * nothing twice. A conversation whose files wouldn't delete is answered again
 * the next day, until they do.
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
    const ended = await this.conversations.deleteEnded(
      ENDED_CONVERSATIONS_PER_RUN,
    );
    let finished = 0;
    for (const id of ended) {
      try {
        await this.attachments.deleteEndedConversationFiles(id);
        await this.conversations.forgetEnded(id);
        finished += 1;
      } catch (error) {
        reportCaughtFailure(this.logger, {
          level: 'warning',
          site: 'ended-shared-conversation-files',
          message: `ended conversation sweep: the files of ${id} are still stored`,
          error,
        });
      }
    }
    if (ended.length > 0) {
      this.logger.log(
        `ended conversation sweep: deleted ${finished} of ${ended.length} conversations nobody could open`,
      );
    }
  }
}
