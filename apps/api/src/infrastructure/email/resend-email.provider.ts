import { Injectable, Logger } from '@nestjs/common';
import type {
  IEmailProvider,
  SendContactEmailCodeParams,
  SendInterestFormCodeEmailParams,
  SendInterestFormPushedUpEmailParams,
  SendJoinRequestEmailParams,
  SendInterestFormReceiptEmailParams,
  SendInviteEmailParams,
  SendCouncilAskEmailParams,
  SendCouncilChapterInviteEmailParams,
  SendCouncilDecisionEmailParams,
  SendCouncilSchoolShareEmailParams,
  SendCouncilFormReceiptEmailParams,
  SendCouncilWaitingEmailParams,
  SendSchoolCodeEmailParams,
  SendSharedReportEmailParams,
  SendSuggestionEmailParams,
  SendBillingReminderEmailParams,
  SendPlanCanceledEmailParams,
  SendWaitlistJoinedEmailParams,
} from '#domain/adapters/email.interface';
import { FRAPP_TEAM_EMAIL } from '@repo/validation';
import { logThrowable } from '../observability/log-throwable';
import { renderEmail, type EmailContent } from './layout/email-layout';
import { contactEmailCodeEmail } from './templates/contact-email-code.email';
import { councilFormReceiptEmail } from './templates/council-form-receipt.email';
import {
  councilDecisionEmail,
  councilWaitingEmail,
} from './templates/council-review.email';
import { councilAskEmail } from './templates/council-ask.email';
import { councilChapterInviteEmail } from './templates/council-chapter-invite.email';
import { councilSchoolShareEmail } from './templates/council-school-share.email';
import { interestFormCodeEmail } from './templates/interest-form-code.email';
import { interestFormPushedUpEmail } from './templates/interest-form-pushed-up.email';
import { interestFormReceiptEmail } from './templates/interest-form-receipt.email';
import { inviteEmail } from './templates/invite.email';
import { schoolCodeEmail } from './templates/school-code.email';
import { billingReminderEmail } from './templates/billing-reminder.email';
import { planCanceledEmail } from './templates/plan-canceled.email';
import { sharedReportEmail } from './templates/shared-report.email';
import { suggestionEmail } from './templates/suggestion.email';
import { joinRequestEmail } from './templates/join-request.email';
import { waitlistJoinedEmail } from './templates/waitlist.email';

/** What one send posts, besides who it's from. */
type ResendMessage = {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** Resend's field name; the waitlist mail and a council's answer set one. */
  reply_to?: string;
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

  sendContactEmailCode(params: SendContactEmailCodeParams): Promise<boolean> {
    return this.send('alumni email code', () =>
      message(params.to, contactEmailCodeEmail(params)),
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

  sendCouncilAskEmail(params: SendCouncilAskEmailParams): Promise<boolean> {
    return this.send('council ask', () =>
      message(params.to, councilAskEmail(params)),
    );
  }

  sendCouncilChapterInviteEmail(
    params: SendCouncilChapterInviteEmailParams,
  ): Promise<boolean> {
    return this.send('council chapter invite', () =>
      message(params.to, councilChapterInviteEmail(params)),
    );
  }

  sendCouncilSchoolShareEmail(
    params: SendCouncilSchoolShareEmailParams,
  ): Promise<boolean> {
    return this.send('council school share', () =>
      message(params.to, councilSchoolShareEmail(params)),
    );
  }

  sendSuggestionEmail(params: SendSuggestionEmailParams): Promise<boolean> {
    return this.send('suggestion', () =>
      message(FRAPP_TEAM_EMAIL, suggestionEmail(params)),
    );
  }

  sendSharedReportEmail(params: SendSharedReportEmailParams): Promise<boolean> {
    return this.send('shared report', () =>
      message(FRAPP_TEAM_EMAIL, sharedReportEmail(params)),
    );
  }

  sendPlanCanceledEmail(params: SendPlanCanceledEmailParams): Promise<boolean> {
    return this.send('plan canceled', () =>
      message(FRAPP_TEAM_EMAIL, planCanceledEmail(params)),
    );
  }

  sendBillingReminderEmail(
    params: SendBillingReminderEmailParams,
  ): Promise<boolean> {
    return this.send('billing reminder', () => ({
      ...message(params.to, billingReminderEmail(params)),
      reply_to: FRAPP_TEAM_EMAIL,
    }));
  }

  sendJoinRequestEmail(params: SendJoinRequestEmailParams): Promise<boolean> {
    return this.send('join request', () =>
      message(params.to, joinRequestEmail(params)),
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
