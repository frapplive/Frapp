import { Injectable, Logger } from '@nestjs/common';
import type {
  IEmailProvider,
  SendInterestFormCodeEmailParams,
  SendInterestFormPushedUpEmailParams,
  SendJoinRequestEmailParams,
  SendInterestFormReceiptEmailParams,
  SendInviteEmailParams,
  SendBillingReminderEmailParams,
  SendCouncilAskEmailParams,
  SendCouncilChapterInviteEmailParams,
  SendPlanCanceledEmailParams,
  SendCouncilDecisionEmailParams,
  SendCouncilSchoolShareEmailParams,
  SendCouncilFormReceiptEmailParams,
  SendCouncilWaitingEmailParams,
  SendSchoolCodeEmailParams,
  SendSharedReportEmailParams,
  SendSuggestionEmailParams,
  SendWaitlistJoinedEmailParams,
} from '#domain/adapters/email.interface';

/**
 * Fallback email provider used when no `RESEND_API_KEY` is configured.
 *
 * Local and CI: reports success so an unconfigured
 * environment never fails an invite write or misreports a partial-failure
 * count for addresses nobody expects to actually receive mail.
 *
 * Production (production Supabase, still no key): reports failure so the
 * wizard cannot print “Sent N invites” when nothing was delivered. Tokens
 * are still created; copy-link remains the working path (#1889). Never throws.
 */
@Injectable()
export class NoopEmailProvider implements IEmailProvider {
  private readonly logger = new Logger(NoopEmailProvider.name);

  constructor(private readonly reportDeliveryFailure = false) {}

  sendInviteEmail(params: SendInviteEmailParams): Promise<boolean> {
    this.logger.debug(
      `email(noop${this.reportDeliveryFailure ? ',undelivered' : ''}) invite -> ${params.joinUrl}`,
    );
    return Promise.resolve(!this.reportDeliveryFailure);
  }

  /**
   * Logs neither the code nor the address: a code in a log would verify the
   * address for whoever reads it.
   */
  sendSchoolCodeEmail(params: SendSchoolCodeEmailParams): Promise<boolean> {
    this.logger.debug(
      `email(noop${this.reportDeliveryFailure ? ',undelivered' : ''}) school code for ${params.schoolName}`,
    );
    return Promise.resolve(!this.reportDeliveryFailure);
  }

  /** Logs neither the code nor the address, as the school code. */
  sendContactEmailCode(): Promise<boolean> {
    this.logger.debug(
      `email(noop${this.reportDeliveryFailure ? ',undelivered' : ''}) alumni email code`,
    );
    return Promise.resolve(!this.reportDeliveryFailure);
  }

  /** Logs neither the code nor the address, as the school code. */
  sendInterestFormCodeEmail(
    params: SendInterestFormCodeEmailParams,
  ): Promise<boolean> {
    this.logger.debug(
      `email(noop${this.reportDeliveryFailure ? ',undelivered' : ''}) interest form code for ${params.chapterName}`,
    );
    return Promise.resolve(!this.reportDeliveryFailure);
  }

  sendInterestFormReceiptEmail(
    params: SendInterestFormReceiptEmailParams,
  ): Promise<boolean> {
    this.logger.debug(
      `email(noop${this.reportDeliveryFailure ? ',undelivered' : ''}) interest form receipt for ${params.chapterName}`,
    );
    return Promise.resolve(!this.reportDeliveryFailure);
  }

  sendCouncilFormReceiptEmail(
    params: SendCouncilFormReceiptEmailParams,
  ): Promise<boolean> {
    this.logger.debug(
      `email(noop${this.reportDeliveryFailure ? ',undelivered' : ''}) council form receipt for ${params.councilName}`,
    );
    return Promise.resolve(!this.reportDeliveryFailure);
  }

  sendInterestFormPushedUpEmail(
    params: SendInterestFormPushedUpEmailParams,
  ): Promise<boolean> {
    this.logger.debug(
      `email(noop${this.reportDeliveryFailure ? ',undelivered' : ''}) interest form push-up for ${params.chapterName}`,
    );
    return Promise.resolve(!this.reportDeliveryFailure);
  }

  /** Not the link: its token opens the review. */
  sendCouncilWaitingEmail(
    params: SendCouncilWaitingEmailParams,
  ): Promise<boolean> {
    this.logger.debug(
      `email(noop${this.reportDeliveryFailure ? ',undelivered' : ''}) council waiting: ${params.review.council_name}`,
    );
    return Promise.resolve(!this.reportDeliveryFailure);
  }

  sendCouncilDecisionEmail(
    params: SendCouncilDecisionEmailParams,
  ): Promise<boolean> {
    this.logger.debug(
      `email(noop${this.reportDeliveryFailure ? ',undelivered' : ''}) council ${params.decision}: ${params.councilName}`,
    );
    return Promise.resolve(!this.reportDeliveryFailure);
  }

  sendCouncilAskEmail(params: SendCouncilAskEmailParams): Promise<boolean> {
    this.logger.debug(
      `email(noop${this.reportDeliveryFailure ? ',undelivered' : ''}) council ask from ${params.askedBy}: ${params.councilName}, ${params.chapterName}`,
    );
    return Promise.resolve(!this.reportDeliveryFailure);
  }

  sendCouncilChapterInviteEmail(
    params: SendCouncilChapterInviteEmailParams,
  ): Promise<boolean> {
    this.logger.debug(
      `email(noop${this.reportDeliveryFailure ? ',undelivered' : ''}) council invite: ${params.councilName}, ${params.chapterName}`,
    );
    return Promise.resolve(!this.reportDeliveryFailure);
  }

  sendPlanCanceledEmail(params: SendPlanCanceledEmailParams): Promise<boolean> {
    this.logger.debug(
      `email(noop${this.reportDeliveryFailure ? ',undelivered' : ''}) plan canceled: ${params.chapterName}`,
    );
    return Promise.resolve(!this.reportDeliveryFailure);
  }

  sendBillingReminderEmail(
    params: SendBillingReminderEmailParams,
  ): Promise<boolean> {
    this.logger.debug(
      `email(noop${this.reportDeliveryFailure ? ',undelivered' : ''}) billing ${params.reminder.kind}: ${params.chapterName}`,
    );
    return Promise.resolve(!this.reportDeliveryFailure);
  }

  sendCouncilSchoolShareEmail(
    params: SendCouncilSchoolShareEmailParams,
  ): Promise<boolean> {
    this.logger.debug(
      `email(noop${this.reportDeliveryFailure ? ',undelivered' : ''}) school share from ${params.councilName}`,
    );
    return Promise.resolve(!this.reportDeliveryFailure);
  }

  sendSuggestionEmail(params: SendSuggestionEmailParams): Promise<boolean> {
    this.logger.debug(
      `email(noop${this.reportDeliveryFailure ? ',undelivered' : ''}) ${params.mail.kind} on the suggestions board`,
    );
    return Promise.resolve(!this.reportDeliveryFailure);
  }

  sendSharedReportEmail(params: SendSharedReportEmailParams): Promise<boolean> {
    this.logger.debug(
      `email(noop${this.reportDeliveryFailure ? ',undelivered' : ''}) message reported between chapters -> ${params.url}`,
    );
    return Promise.resolve(!this.reportDeliveryFailure);
  }

  sendJoinRequestEmail(params: SendJoinRequestEmailParams): Promise<boolean> {
    this.logger.debug(
      `email(noop${this.reportDeliveryFailure ? ',undelivered' : ''}) join request: ${params.councilUrl}`,
    );
    return Promise.resolve(!this.reportDeliveryFailure);
  }

  sendWaitlistJoinedEmail(
    params: SendWaitlistJoinedEmailParams,
  ): Promise<boolean> {
    // No address in the log line: the waitlist mail has nothing else to name.
    this.logger.debug(
      `email(noop${this.reportDeliveryFailure ? ',undelivered' : ''}) waitlist confirmation, founding ${params.foundingCount}`,
    );
    return Promise.resolve(!this.reportDeliveryFailure);
  }
}
