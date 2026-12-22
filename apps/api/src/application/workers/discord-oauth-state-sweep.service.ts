import { Inject, Injectable, Logger } from '@nestjs/common';
import { CronExpression } from '@nestjs/schedule';
import {
  DISCORD_OAUTH_STATE_REPOSITORY,
  type IDiscordOAuthStateRepository,
} from '#domain/repositories/discord-oauth-state.repository.interface';
import { ReportedCron } from './reported-cron.decorator';

/** How long an expired handshake is kept, so its return still reads. */
const KEEP_PAST_EXPIRY_MS = 24 * 60 * 60_000;

/**
 * Deletes spent and expired Discord link handshakes, which hold the Discord
 * account a member proved and are dead within 15 minutes.
 *
 * A row is kept a day past its expiry (#5414): a callback that comes back
 * after the handshake expired still reads where it was headed, so a phone
 * that started the link gets its `expired` answer in the app rather than a web
 * page its sign-in sheet can't close on. Safe on every replica, and a failure
 * is reported by `@ReportedCron` and tried again the next hour.
 */
@Injectable()
export class DiscordOAuthStateSweepService {
  private readonly logger = new Logger(DiscordOAuthStateSweepService.name);

  constructor(
    @Inject(DISCORD_OAUTH_STATE_REPOSITORY)
    private readonly states: IDiscordOAuthStateRepository,
  ) {}

  @ReportedCron(CronExpression.EVERY_HOUR)
  async handleOAuthStateSweep(): Promise<void> {
    const deleted = await this.states.deleteExpiredStates(
      new Date(Date.now() - KEEP_PAST_EXPIRY_MS),
    );
    if (deleted > 0) {
      this.logger.log(`Deleted ${deleted} expired Discord link handshakes`);
    }
  }
}
