import { FinancialInvoice } from '../entities/financial-invoice.entity';

export const FINANCIAL_INVOICE_REPOSITORY = 'FINANCIAL_INVOICE_REPOSITORY';

/**
 * What `FinancialInvoiceService` still needs: the two Stripe webhook outcomes
 * for a member's dues payment (Paul, 2026-12-18, took the rest out).
 */
export interface IFinancialInvoiceRepository {
  findById(id: string, chapterId: string): Promise<FinancialInvoice | null>;
  /**
   * Atomically move an OPEN invoice to PAID and insert its PAYMENT ledger row
   * in one transaction, from the webhook's intent and charge ids. Returns null
   * when the invoice is missing, already
   * PAID, or VOID — the caller decides whether that is a benign no-op.
   */
  applyPayment(
    id: string,
    chapterId: string,
    paymentIntentId: string | null,
    chargeId: string | null,
  ): Promise<FinancialInvoice | null>;
  /**
   * Record that the invoice's current payment attempt failed (#3460). Writes
   * only while the invoice is OPEN, still carries `paymentIntentId`, and its
   * current attempt began at or before `failedAt`, so a late failure for an
   * attempt the member already retried can't mark the retry failed. Returns
   * null (without writing) otherwise.
   */
  recordPaymentFailure(
    id: string,
    chapterId: string,
    paymentIntentId: string,
    failedAt: string,
    reason: string | null,
  ): Promise<FinancialInvoice | null>;
}
