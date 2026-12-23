import { Injectable, Logger } from '@nestjs/common';
import type {
  IEmailProvider,
  SendInterestFormCodeEmailParams,
  SendInterestFormPushedUpEmailParams,
  SendInterestFormReceiptEmailParams,
  SendInviteEmailParams,
  SendBidConfirmEmailParams,
  SendBidEmailParams,
  SendCouncilDecisionEmailParams,
  SendCouncilSchoolShareEmailParams,
  SendCouncilFormReceiptEmailParams,
  SendCouncilWaitingEmailParams,
  SendSchoolCodeEmailParams,
  SendWaitlistJoinedEmailParams,
} from '#domain/adapters/email.interface';
import { FRAPP_TEAM_EMAIL } from '@repo/validation';
import { logThrowable } from '../observability/log-throwable';
import { drawHousePicture } from './house/house-picture';
import {
  EMAIL_CONTENT_WIDTH,
  renderEmail,
  type EmailContent,
} from './layout/email-layout';
import { bidConfirmEmail } from './templates/bid-confirm.email';
import {
  BID_HOUSE_CONTENT_ID,
  BID_PICTURE_MAX_HEIGHT,
  bidEmail,
  type BidEmailPicture,
} from './templates/bid.email';
import { councilFormReceiptEmail } from './templates/council-form-receipt.email';
import {
  councilDecisionEmail,
  councilWaitingEmail,
} from './templates/council-review.email';
import { councilSchoolShareEmail } from './templates/council-school-share.email';
import { interestFormCodeEmail } from './templates/interest-form-code.email';
import { interestFormPushedUpEmail } from './templates/interest-form-pushed-up.email';
import { interestFormReceiptEmail } from './templates/interest-form-receipt.email';
import { inviteEmail } from './templates/invite.email';
import { schoolCodeEmail } from './templates/school-code.email';
import { waitlistJoinedEmail } from './templates/waitlist.email';

/** A file sent with an email; with `content_id`, a picture its HTML shows. */
type ResendAttachment = {
  filename: string;
  /** Base64. */
  content: string;
  content_type: string;
  content_id?: string;
};

/** What one send posts, besides who it's from. */
type ResendMessage = {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** Resend's field name; the waitlist mail and a council's answer set one. */
  reply_to?: string;
  attachments?: ResendAttachment[];
};

function message(to: string, content: EmailContent): ResendMessage {
  return { to, ...renderEmail(content) };
}

export interface ResendProviderOptions {
  apiKey: string;
  /** e.g. `"Frapp <invites@mail.frapp.live>"`. Must be on a domain verified with Resend. */
  fromAddress: string;
}

const RESEND_API_URL = 'https://api.resend.com/emails';

/**
 * Resend's own words for a refused send (`{ name, message }`), for the log:
 * a bare 403 doesn't say whether the key, the domain or the recipient was
 * refused (#2655). Addresses are masked, since a refusal can quote one, and
 * the text is clipped. Never throws.
 */
async function refusalReason(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as {
      name?: unknown;
      message?: unknown;
    };
    const reason = [body.name, body.message]
      .filter((part): part is string => typeof part === 'string')
      .join(': ')
      .replace(/[^\s<>"']+@[^\s<>"']+/g, '<address>')
      .slice(0, 200);
    return reason ? ` (${reason})` : '';
  } catch {
    return '';
  }
}

/**
 * Invite email transport over the Resend REST API using the global `fetch`
 * (Node 18+) rather than the `resend` SDK. PostHog product events now go
 * through `posthog-node` (lifecycle-safe batching); this path stays a
 * single fetch because one POST per invite is the whole contract.
 *
 *
 * `sendInviteEmail` is best-effort per address: failures are logged and
 * swallowed into a `false` return so one bad address never fails a bulk send.
 * The recipient address is deliberately not included in warning logs.
 */
@Injectable()
export class ResendEmailProvider implements IEmailProvider {
  private readonly logger = new Logger(ResendEmailProvider.name);
  private readonly apiKey: string;
  private readonly fromAddress: string;

  constructor(options: ResendProviderOptions) {
    this.apiKey = options.apiKey;
    this.fromAddress = options.fromAddress;
  }

  sendInviteEmail(params: SendInviteEmailParams): Promise<boolean> {
    return this.send('invite', () => message(params.to, inviteEmail(params)));
  }

  sendSchoolCodeEmail(params: SendSchoolCodeEmailParams): Promise<boolean> {
    return this.send('school code', () =>
      message(params.to, schoolCodeEmail(params)),
    );
  }

  sendInterestFormCodeEmail(
    params: SendInterestFormCodeEmailParams,
  ): Promise<boolean> {
    return this.send('interest form code', () =>
      message(params.to, interestFormCodeEmail(params)),
    );
  }

  sendInterestFormReceiptEmail(
    params: SendInterestFormReceiptEmailParams,
  ): Promise<boolean> {
    return this.send('interest form receipt', () =>
      message(params.to, interestFormReceiptEmail(params)),
    );
  }

  sendCouncilFormReceiptEmail(
    params: SendCouncilFormReceiptEmailParams,
  ): Promise<boolean> {
    return this.send('council form receipt', () =>
      message(params.to, councilFormReceiptEmail(params)),
    );
  }

  sendInterestFormPushedUpEmail(
    params: SendInterestFormPushedUpEmailParams,
  ): Promise<boolean> {
    return this.send('interest form push-up', () =>
      message(params.to, interestFormPushedUpEmail(params)),
    );
  }

  sendBidConfirmEmail(params: SendBidConfirmEmailParams): Promise<boolean> {
    return this.send('bid confirmation', () =>
      message(params.to, bidConfirmEmail(params)),
    );
  }

  /**
   * The bid, with its picture of the house when one can be drawn (#6566).
   * A picture that can't be drawn is logged and left out: the email goes
   * without it, never not at all.
   */
  async sendBidEmail(params: SendBidEmailParams): Promise<boolean> {
    const picture = await this.housePicture(params);
    return this.send('bid', () => ({
      ...message(params.to, bidEmail(params, picture ? picture.shown : null)),
      ...(picture
        ? {
            attachments: [
              {
                filename: 'house.png',
                content: picture.png.toString('base64'),
                content_type: 'image/png',
                content_id: BID_HOUSE_CONTENT_ID,
              },
            ],
          }
        : {}),
    }));
  }

  private async housePicture(
    params: SendBidEmailParams,
  ): Promise<{ png: Buffer; shown: BidEmailPicture } | null> {
    if (!params.house) return null;
    try {
      const { counts } = params.house;
      const { png, width, height } = await drawHousePicture({
        counts,
        marks: params.house.marks,
        accent: params.house.accent,
        maxWidth: EMAIL_CONTENT_WIDTH,
        maxHeight: BID_PICTURE_MAX_HEIGHT,
      });
      return { png, shown: { width, height, counts } };
    } catch (error) {
      logThrowable(
        this.logger,
        'warn',
        'The bid email went without its picture of the house',
        error,
      );
      return null;
    }
  }

  sendCouncilWaitingEmail(
    params: SendCouncilWaitingEmailParams,
  ): Promise<boolean> {
    return this.send('council waiting', () =>
      message(FRAPP_TEAM_EMAIL, councilWaitingEmail(params)),
    );
  }

  /** A reply reaches the team, so a council can answer from its inbox too. */
  sendCouncilDecisionEmail(
    params: SendCouncilDecisionEmailParams,
  ): Promise<boolean> {
    return this.send('council decision', () => ({
      ...message(params.to, councilDecisionEmail(params)),
      reply_to: FRAPP_TEAM_EMAIL,
    }));
  }

  sendCouncilSchoolShareEmail(
    params: SendCouncilSchoolShareEmailParams,
  ): Promise<boolean> {
    return this.send('council school share', () =>
      message(params.to, councilSchoolShareEmail(params)),
    );
  }

  sendWaitlistJoinedEmail(
    params: SendWaitlistJoinedEmailParams,
  ): Promise<boolean> {
    return this.send('waitlist', () => ({
      ...message(params.to, waitlistJoinedEmail(params)),
      reply_to: FRAPP_TEAM_EMAIL,
    }));
  }

  /**
   * One POST to Resend. The message is built inside the `try`, so a throw
   * while building it is a `false` like any other failure, never an escape
   * from the provider's never-throw contract.
   */
  private async send(
    kind: string,
    build: () => ResendMessage,
  ): Promise<boolean> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10_000);
    try {
      const message = build();
      const response = await fetch(RESEND_API_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ from: this.fromAddress, ...message }),
        signal: controller.signal,
      });
      if (!response.ok) {
        this.logger.warn(
          `Resend ${kind} email send returned ${response.status} ${response.statusText}${await refusalReason(response)}`,
        );
        return false;
      }
      return true;
    } catch (error) {
      logThrowable(
        this.logger,
        'warn',
        `Resend ${kind} email send failed`,
        error,
      );
      return false;
    } finally {
      clearTimeout(timeout);
    }
  }
}
