import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SUGGESTIONS_PATH, suggestionPath } from '@repo/validation';
import {
  EMAIL_PROVIDER,
  type IEmailProvider,
} from '#domain/adapters/email.interface';
import type { ClaimedSuggestionMail } from '#domain/entities/suggestion.entity';
import {
  SUGGESTION_REPOSITORY,
  type ISuggestionRepository,
} from '#domain/repositories/suggestion.repository.interface';
import { resolveAppOrigin } from '../../infrastructure/email/invite-link.util';
import { AnalyticsService } from './analytics.service';
import {
  sendDueTeamMail,
  sendNewTeamMail,
  type OwedTeamMail,
} from './owed-team-mail';

/**
 * Tells Frapp's team about each new suggestion and each report (#8869). The
 * email is owed on the row, so the sweep sends any that didn't go with the
 * request that wrote it.
 */
@Injectable()
export class SuggestionMailService {
  private readonly owed: OwedTeamMail<ClaimedSuggestionMail>;

  constructor(
    @Inject(SUGGESTION_REPOSITORY) suggestions: ISuggestionRepository,
    @Inject(EMAIL_PROVIDER) email: IEmailProvider,
    private readonly analytics: AnalyticsService,
    config: ConfigService,
  ) {
    const origin = resolveAppOrigin(config);
    this.owed = {
      logger: new Logger(SuggestionMailService.name),
      site: 'suggestion',
      claim: (limit, id) => suggestions.claimMail(limit, id),
      send: (mail) =>
        email.sendSuggestionEmail({
          mail,
          url: `${origin}${mail.suggestion_id ? suggestionPath(mail.suggestion_id) : SUGGESTIONS_PATH}`,
        }),
      markSent: (mail) => suggestions.markMailed(mail),
      record: (mail, tried) =>
        analytics.trackForChapter('suggestion-emailed', mail.chapter_id, {
          of: mail.kind,
          ...tried,
        }),
      tags: ({ kind }) => ({ kind }),
    };
  }

  /** The first try, for the suggestion or report just written. Never throws. */
  async sendNew(id: string, chapterId: string): Promise<void> {
    if (await sendNewTeamMail(this.owed, id)) return;
    await this.analytics.trackForChapter('suggestion-emailed', chapterId, {
      sent: false,
      attempt: 0,
    });
  }

  /** The sweep: every email that is due. */
  sendDue(): Promise<{ sent: number; failed: number }> {
    return sendDueTeamMail(this.owed);
  }
}
