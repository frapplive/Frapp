export type InvoiceStatus = 'DRAFT' | 'OPEN' | 'PAID' | 'VOID';

export interface FinancialInvoice {
  id: string;
  chapter_id: string;
  user_id: string;
  title: string;
  description: string | null;
  amount: number;
  status: InvoiceStatus;
  due_date: string;
  paid_at: string | null;
  stripe_payment_intent_id: string | null;
  /**
   * Payment-attempt state (#3460), from when members paid dues in the app.
   * Nothing writes `last_payment_attempt_at` any more. The
   * `payment_intent.payment_failed` webhook still sets the failure pair for a
   * payment begun before dues were taken out (#8258), and no route reads it.
   */
  last_payment_attempt_at: string | null;
  last_payment_failed_at: string | null;
  /** Stripe's member-facing decline message, when it sent one. */
  last_payment_failure_reason: string | null;
  created_at: string;
}
