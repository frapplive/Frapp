import { createHash, randomBytes } from 'node:crypto';
import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import {
  FOUNDING_CHAPTER_COUNT,
  WAITLIST_DETAILS_INVALID_CODE,
} from '@repo/validation';
import {
  EMAIL_PROVIDER,
  type IEmailProvider,
} from '#domain/adapters/email.interface';
import {
  WAITLIST_REPOSITORY,
  type IWaitlistRepository,
} from '#domain/repositories/waitlist.repository.interface';
import { logThrowable } from '../../infrastructure/observability/log-throwable';

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** Trimmed, with inner runs of space folded; blank becomes null. */
function cleanText(value: string | null | undefined): string | null {
  const cleaned = value?.replace(/\s+/g, ' ').trim();
  return cleaned ? cleaned : null;
}

/**
 * The marketing site's chapter waitlist (#6138). Joining answers a token the
 * same way whether or not the address was already on the list, so the route
 * never tells a stranger who has joined. Only a new address gets the
 * confirmation mail, so joining again can't be used to mail someone over and
 * over. No log line here carries the address.
 */
@Injectable()
export class WaitlistService {
  private readonly logger = new Logger(WaitlistService.name);

  constructor(
    @Inject(WAITLIST_REPOSITORY)
    private readonly waitlist: IWaitlistRepository,
    @Inject(EMAIL_PROVIDER) private readonly email: IEmailProvider,
  ) {}

  async join(input: {
    email: string;
    siteVersion: string;
  }): Promise<{ token: string }> {
    const email = input.email.trim().toLowerCase();
    const token = randomBytes(32).toString('base64url');
    const joined = await this.waitlist.join({
      email,
      siteVersion: input.siteVersion.trim(),
      editTokenHash: hashToken(token),
    });
    if (joined.created) await this.confirm(joined.id, email);
    return { token };
  }

  async saveDetails(input: {
    token: string;
    school?: string | null;
    organization?: string | null;
  }): Promise<void> {
    const saved = await this.waitlist.saveDetails({
      editTokenHash: hashToken(input.token),
      school: cleanText(input.school),
      organization: cleanText(input.organization),
    });
    if (!saved) {
      throw new BadRequestException({
        code: WAITLIST_DETAILS_INVALID_CODE,
        message: 'Join the waitlist again to add your chapter.',
      });
    }
  }

  /**
   * The confirmation mail, once. A send that fails keeps the sign-up: the
   * row is what matters, and `confirmation_sent_at` stays empty so the
   * chapters that never got the mail can be found.
   */
  private async confirm(id: string, email: string): Promise<void> {
    const sent = await this.email.sendWaitlistJoinedEmail({
      to: email,
      foundingCount: FOUNDING_CHAPTER_COUNT,
    });
    if (!sent) {
      this.logger.warn(`Waitlist confirmation did not go out for ${id}`);
      return;
    }
    try {
      await this.waitlist.markConfirmationSent(id);
    } catch (error) {
      logThrowable(
        this.logger,
        'warn',
        `Could not record the waitlist confirmation for ${id}`,
        error,
      );
    }
  }
}
