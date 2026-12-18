import { Inject, Injectable } from '@nestjs/common';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type { FrappSupabaseClient, TablesUpdate } from '../database.types';
import { IFinancialInvoiceRepository } from '#domain/repositories/financial-invoice.repository.interface';
import { FinancialInvoice } from '#domain/entities/financial-invoice.entity';
import { SupabaseQueryError } from '../supabase-query-error';

@Injectable()
export class SupabaseFinancialInvoiceRepository implements IFinancialInvoiceRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: FrappSupabaseClient,
  ) {}

  async findById(
    id: string,
    chapterId: string,
  ): Promise<FinancialInvoice | null> {
    const { data, error } = await this.supabase
      .from('financial_invoices')
      .select('*')
      .eq('id', id)
      .eq('chapter_id', chapterId)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async applyPayment(
    id: string,
    chapterId: string,
    paymentIntentId: string | null,
    chargeId: string | null,
  ): Promise<FinancialInvoice | null> {
    const { data, error } = await this.supabase.rpc('apply_invoice_payment', {
      p_invoice_id: id,
      p_chapter_id: chapterId,
      p_payment_intent_id: paymentIntentId,
      p_charge_id: chargeId,
    });
    if (error) throw new SupabaseQueryError(error);
    const rows = data ?? [];
    return rows.length > 0 ? rows[0] : null;
  }

  async recordPaymentFailure(
    id: string,
    chapterId: string,
    paymentIntentId: string,
    failedAt: string,
    reason: string | null,
  ): Promise<FinancialInvoice | null> {
    const { data, error } = await this.supabase
      .from('financial_invoices')
      .update({
        last_payment_failed_at: failedAt,
        last_payment_failure_reason: reason,
      } satisfies TablesUpdate<'financial_invoices'>)
      .eq('id', id)
      .eq('chapter_id', chapterId)
      .eq('status', 'OPEN')
      .eq('stripe_payment_intent_id', paymentIntentId)
      // A row from before #3460 has no attempt stamp; its failure still counts.
      // Stripe's `created` is whole seconds, so `failedAt` is rounded down:
      // compare against the end of that second, or a failure in the same
      // second as the stamp would be dropped.
      .or(
        `last_payment_attempt_at.is.null,last_payment_attempt_at.lte."${endOfSecond(failedAt)}"`,
      )
      .select()
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }
}

/** The last millisecond of the second `iso` falls in. */
function endOfSecond(iso: string): string {
  const ms = Date.parse(iso);
  return new Date(Math.floor(ms / 1000) * 1000 + 999).toISOString();
}
