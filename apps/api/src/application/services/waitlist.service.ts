import { randomBytes } from 'node:crypto';
import { sha256Hex } from '#domain/utils/token-hash';
import { Inject, Injectable, Logger } from '@nestjs/common';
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
import { InvalidInputError } from '#domain/errors/domain-error';

/**
 * Trimmed, with inner runs of space folded; blank or `null` clears it, and
 * `undefined` (left out of the request) leaves it as it is.
 */
function cleanText(
  value: string | null | undefined,
): string | null | undefined {
  if (value === undefined) return undefined;
  const cleaned = value?.replace(/\s+/g, ' ').trim();
  return cleaned ? cleaned : null;
}

/**
 * ASCII letters only: full Unicode lower-casing can lengthen an address
 * ("İ" becomes two code points) past the length the DTO just checked, and
 * the domain part, the half case never matters in, is ASCII in practice.
 */
function normalizeEmail(value: string): string {
  return value.trim().replace(/[A-Z]/g, (letter) => letter.toLowerCase());
}

/**
 * The marketing site's chapter waitlist (#7520). Joining answers a token the
 * same way, and as fast, whether or not the address was already on the list,
 * so the route never tells a stranger who has joined: the confirmation mail
 * goes out after the answer, not before it. Only a new address gets the
 * mail, so joining again can't be used to mail someone over and over. A
 * rejoin's token only fills details still empty, so typing someone else's
 * address can't change what their chapter saved. No log line here carries
 * the address.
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
    const email = normalizeEmail(input.email);
    const token = randomBytes(32).toString('base64url');
    const joined = await this.waitlist.join({
      email,
      siteVersion: input.siteVersion.trim(),
      tokenHash: sha256Hex(token),
    });
    // Not awaited: waiting on Resend only for a new address would let the
    // answer's timing say whether the address was already on the list.
    // `confirm` never throws (the provider doesn't, and it catches its write).
    if (joined.created) void this.confirm(joined.id, email);
    return { token };
  }

  async saveDetails(input: {
    token: string;
    school?: string | null;
    organization?: string | null;
  }): Promise<void> {
    const saved = await this.waitlist.saveDetails(sha256Hex(input.token), {
      school: cleanText(input.school),
      organization: cleanText(input.organization),
    });
    if (!saved) {
      throw new InvalidInputError({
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
