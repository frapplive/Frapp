import { Inject, Injectable, Logger } from '@nestjs/common';
import { FINANCIAL_INVOICE_REPOSITORY } from '#domain/repositories/financial-invoice.repository.interface';
import type { IFinancialInvoiceRepository } from '#domain/repositories/financial-invoice.repository.interface';
import { FINANCIAL_TRANSACTION_REPOSITORY } from '#domain/repositories/financial-transaction.repository.interface';
import type { IFinancialTransactionRepository } from '#domain/repositories/financial-transaction.repository.interface';
import { NotificationService } from './notification.service';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';

export interface ApplyStripePaymentInput {
  invoiceId: string;
  chapterId: string;
  paymentIntentId: string;
  chargeId: string | null;
}

export interface NotifyStripePaymentFailureInput {
  invoiceId: string;
  chapterId: string;
  paymentIntentId: string;
  /** The webhook event's `created` time, as an ISO timestamp. */
  failedAt: string;
  declineReason: string | null;
}

/**
 * No screen pays an invoice any more, so the notice promises no retry and
 * sends the member to their treasurer. Stripe's cardholder message usually
 * already ends with a period.
 */
function declineNotificationBody(
  title: string,
  declineReason: string | null,
): string {
  const ask = 'Ask your treasurer how to pay.';
  if (!declineReason) {
    return `Your payment for "${title}" was declined. ${ask}`;
  }
  const reason = declineReason.replace(/\.+$/, '');
  return `Your payment for "${title}" was declined: ${reason}. ${ask}`;
}

/**
 * What is left of member dues and invoices (Paul, 2026-12-18: "what we have
 * is so old it will just confuse us when time comes to integrate"): only the
 * two Stripe webhook outcomes `BillingService` hands here for a member's
 * dues PaymentIntent. No new intent is made (`POST
 * /v1/invoices/{id}/payment-intent` refuses), but one made before could
 * still settle, and money that moved must reach its invoice and ledger. The
 * tables and their rows stay.
 */
@Injectable()
export class FinancialInvoiceService {
  private readonly logger = new Logger(FinancialInvoiceService.name);

  constructor(
    @Inject(FINANCIAL_INVOICE_REPOSITORY)
    private readonly invoiceRepo: IFinancialInvoiceRepository,
    @Inject(FINANCIAL_TRANSACTION_REPOSITORY)
    private readonly transactionRepo: IFinancialTransactionRepository,
    private readonly notificationService: NotificationService,
  ) {}

  /**
   * Webhook-confirmed payment. Delegates to the apply_invoice_payment RPC,
   * which compare-and-sets OPEN → PAID and inserts the ledger row (with the
   * Stripe charge id) in one transaction — so duplicate deliveries and races
   * with a manual admin PAID transition are idempotent no-ops here.
   */
  async applyStripePaymentSuccess(
    input: ApplyStripePaymentInput,
  ): Promise<void> {
    const { invoiceId, chapterId, paymentIntentId, chargeId } = input;

    const paid = await this.invoiceRepo.applyPayment(
      invoiceId,
      chapterId,
      paymentIntentId,
      chargeId,
    );

    if (!paid) {
      // Missing, already PAID, or VOID. Every payment_intent.succeeded means
      // money actually moved, so a miss is benign ONLY if this charge already
      // has its ledger row (a true redelivery). Anything else — VOID invoice,
      // second intent on a PAID invoice, cash-marked PAID racing a card
      // payment — is a captured charge with no ledger row: warn loudly for
      // manual reconciliation (refund or reissue).
      const current = await this.invoiceRepo.findById(invoiceId, chapterId);
      // Only a charge id can prove a redelivery: a manual PAID writes a
      // null-charge ledger row and the RPC preserves the stored intent id, so
      // "PAID by this intent" looks identical to a cash entry that raced a
      // real card capture. Without a charge id we cannot tell them apart and
      // must not stay silent about money.
      const ledgered = chargeId
        ? (await this.transactionRepo.findByInvoice(invoiceId)).some(
            (t) => t.stripe_charge_id === chargeId,
          )
        : false;
      if (ledgered) {
        this.logger.log(
          `payment_intent.succeeded for invoice ${invoiceId} skipped — duplicate delivery of already-ledgered charge ${chargeId}`,
        );
      } else if (chargeId === null) {
        this.logger.warn(
          `payment_intent.succeeded for ${current?.status ?? 'missing'} invoice ${invoiceId} (chapter ${chapterId}, intent ${paymentIntentId}) carried no charge id, so it cannot be matched to the ledger — this is either a redelivery or an unrecorded capture; verify in Stripe. Pinning a Stripe API version that sends latest_charge removes this ambiguity.`,
        );
      } else {
        this.logger.warn(
          `payment_intent.succeeded for ${current?.status ?? 'missing'} invoice ${invoiceId} (chapter ${chapterId}, intent ${paymentIntentId}, charge ${chargeId ?? 'unknown'}, stored intent ${current?.stripe_payment_intent_id ?? 'none'}) — captured payment with no ledger row; reconcile manually`,
        );
      }
      return;
    }

    try {
      await this.notificationService.notifyUser(paid.user_id, chapterId, {
        title: 'Payment received',
        body: `Your payment for "${paid.title}" was received.`,
        priority: 'NORMAL',
        category: 'billing',
        data: { target: { screen: 'billing' } },
      });
    } catch (error) {
      // A notification nobody retries (#4096): best-effort for the caller,
      // reported so a failing notifications write isn't silent.
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'invoice-paid-notify',
        message: `Could not notify member ${paid.user_id} that invoice ${paid.id} was paid`,
        error,
      });
    }
  }

  /**
   * Member dues payment declined (#717). Does not change invoice status — OPEN
   * is already correct.
   *
   * It records the failure on the invoice (#3460) so the invoice reads tell a
   * dues screen holding "confirmation pending" that the attempt didn't go
   * through. The write is conditional (`recordPaymentFailure`): an OPEN invoice
   * whose stored intent is this one, and whose current attempt began at or
   * before the failure. A failure the guard skips (an older intent, or an
   * attempt the member has since retried) is still notified when the invoice
   * is OPEN, since it was a real decline; it just doesn't end the newer hold.
   *
   * Missing / non-OPEN invoices are acked silently: notifying about a VOID or
   * already-PAID row would contradict what the member sees.
   */
  async notifyStripePaymentFailure(
    input: NotifyStripePaymentFailureInput,
  ): Promise<void> {
    const invoice = await this.invoiceRepo.findById(
      input.invoiceId,
      input.chapterId,
    );
    if (!invoice) {
      this.logger.debug(
        `payment_intent.payment_failed for unknown invoice ${input.invoiceId} (chapter ${input.chapterId}) — ignoring`,
      );
      return;
    }
    if (invoice.status !== 'OPEN') {
      this.logger.debug(
        `payment_intent.payment_failed for ${invoice.status} invoice ${input.invoiceId} — not notifying`,
      );
      return;
    }

    const recorded = await this.invoiceRepo.recordPaymentFailure(
      invoice.id,
      input.chapterId,
      input.paymentIntentId,
      input.failedAt,
      input.declineReason,
    );
    if (!recorded) {
      this.logger.debug(
        `payment_intent.payment_failed for invoice ${input.invoiceId} (intent ${input.paymentIntentId}) predates its current attempt or intent — not recorded`,
      );
    }

    const body = declineNotificationBody(invoice.title, input.declineReason);

    await this.notificationService.notifyUser(
      invoice.user_id,
      input.chapterId,
      {
        title: 'Payment declined',
        body,
        priority: 'NORMAL',
        category: 'billing',
        // No screen opens an invoice any more, so the notice names none.
        data: { target: { screen: 'billing' } },
      },
    );
  }
}
