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
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import { AnalyticsService } from './analytics.service';
import { EMAIL_SEND_CONCURRENCY, mapWithConcurrency } from './email-send-pool';

const SWEEP_BATCH = 20;
/** The claim's last try (`claim_suggestion_mail`): nobody hears of it after. */
const LAST_TRY = 6;

/**
 * Tells Frapp's team about each new suggestion and each report (#8869). The
 * email is owed on the row, so the sweep sends any that didn't go with the
 * request that wrote it.
 */
@Injectable()
export class SuggestionMailService {
  private readonly logger = new Logger(SuggestionMailService.name);
  private readonly origin: string;

  constructor(
    @Inject(SUGGESTION_REPOSITORY)
    private readonly suggestions: ISuggestionRepository,
    @Inject(EMAIL_PROVIDER) private readonly email: IEmailProvider,
    private readonly analytics: AnalyticsService,
    config: ConfigService,
  ) {
    this.origin = resolveAppOrigin(config);
  }

  /** The first try, for the suggestion or report just written. Never throws. */
  async sendNew(id: string, chapterId: string): Promise<void> {
    try {
      await this.sendClaimed(await this.suggestions.claimMail(1, id));
    } catch (error) {
      await this.analytics.trackForChapter('suggestion-emailed', chapterId, {
        sent: false,
        attempt: 0,
      });
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'suggestion-send',
        message: `Could not email the team about ${id}; the sweep will`,
        error,
      });
    }
  }

  /** The sweep: every email that is due. */
  async sendDue(): Promise<{ sent: number; failed: number }> {
    const went = await this.sendClaimed(
      await this.suggestions.claimMail(SWEEP_BATCH),
    );
    const sent = went.filter(Boolean).length;
    return { sent, failed: went.length - sent };
  }

  private sendClaimed(claimed: ClaimedSuggestionMail[]): Promise<boolean[]> {
    return mapWithConcurrency(claimed, EMAIL_SEND_CONCURRENCY, async (mail) => {
      let failure: unknown;
      const sent = await this.email
        .sendSuggestionEmail({
          mail,
          url: `${this.origin}${mail.suggestion_id ? suggestionPath(mail.suggestion_id) : SUGGESTIONS_PATH}`,
        })
        .then(async (went) => {
          if (went) await this.suggestions.markMailed(mail);
          return went;
        })
        .catch((error: unknown) => {
          failure = error;
          return false;
        });
      if (failure || (!sent && mail.attempts >= LAST_TRY)) {
        reportCaughtFailure(this.logger, {
          level: 'warning',
          site: 'suggestion-email',
          message: `The team's email about ${mail.kind} ${mail.id} failed ${mail.attempts} times`,
          error: failure,
          tags: { kind: mail.kind },
        });
      }
      await this.analytics.trackForChapter(
        'suggestion-emailed',
        mail.chapter_id,
        { of: mail.kind, sent, attempt: mail.attempts },
      );
      return sent;
    });
  }
}
