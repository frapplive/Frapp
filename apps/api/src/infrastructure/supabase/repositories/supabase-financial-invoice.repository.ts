import { Inject, Injectable } from '@nestjs/common';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type {
  FrappSupabaseClient,
  TablesInsert,
  TablesUpdate,
} from '../database.types';
import { IFinancialInvoiceRepository } from '#domain/repositories/financial-invoice.repository.interface';
import { FinancialInvoice } from '#domain/entities/financial-invoice.entity';
import { SupabaseQueryError } from '../supabase-query-error';
import { fetchAllById, fetchCountedPages } from '../supabase.utils';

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

  async findByChapter(chapterId: string): Promise<FinancialInvoice[]> {
    // Paged: PostgREST caps a response at 1000 rows with no error, and dues
    // invoice every member every term, so the oldest invoices dropped off.
    // `id` breaks a `created_at` tie, so the order is total across pages.
    const { rows } = await fetchCountedPages(
      (from, to, withCount) =>
        this.supabase
          .from('financial_invoices')
          .select('*', withCount ? { count: 'exact' } : undefined)
          .eq('chapter_id', chapterId)
          .order('created_at', { ascending: false })
          .order('id', { ascending: false })
          .range(from, to),
      { pageSize: 1000 },
    );
    return rows;
  }

  async findByUser(
    userId: string,
    chapterId: string,
  ): Promise<FinancialInvoice[]> {
    // Paged like `findByChapter`: one member's billing history only grows.
    const { rows } = await fetchCountedPages(
      (from, to, withCount) =>
        this.supabase
          .from('financial_invoices')
          .select('*', withCount ? { count: 'exact' } : undefined)
          .eq('user_id', userId)
          .eq('chapter_id', chapterId)
          .order('created_at', { ascending: false })
          .order('id', { ascending: false })
          .range(from, to),
      { pageSize: 1000 },
    );
    return rows;
  }

  async findOverdue(
    chapterId: string,
    graceDays = 0,
  ): Promise<FinancialInvoice[]> {
    // Overdue = OPEN and past due_date + grace: due_date < today - graceDays.
    const cutoff = new Date(Date.now() - graceDays * 24 * 60 * 60 * 1000)
      .toISOString()
      .split('T')[0];
    // Read by id, not by offset: a cut list here hides overdue invoices from
    // the officers chasing them, and an invoice paid mid-read would shift an
    // offset page past one. Earliest due first, `id` breaking a `due_date`
    // tie (a dues run gives every member the same date).
    const rows = await fetchAllById<FinancialInvoice>((after) => {
      let query = this.supabase
        .from('financial_invoices')
        .select('*')
        .eq('chapter_id', chapterId)
        .eq('status', 'OPEN')
        .lt('due_date', cutoff);
      if (after !== null) query = query.gt('id', after);
      return query.order('id', { ascending: true }).limit(1000);
    });
    return rows.sort(
      (x, y) =>
        (x.due_date < y.due_date ? -1 : x.due_date > y.due_date ? 1 : 0) ||
        (x.id < y.id ? -1 : x.id > y.id ? 1 : 0),
    );
  }

  async create(
    data: TablesInsert<'financial_invoices'>,
  ): Promise<FinancialInvoice> {
    const { data: created, error } = await this.supabase
      .from('financial_invoices')
      .insert(data)
      .select()
      .single();
    if (error) throw new SupabaseQueryError(error);
    return created;
  }

  async update(
    id: string,
    chapterId: string,
    data: TablesUpdate<'financial_invoices'>,
  ): Promise<FinancialInvoice> {
    const { data: updated, error } = await this.supabase
      .from('financial_invoices')
      .update(data)
      .eq('id', id)
      .eq('chapter_id', chapterId)
      .select()
      .single();
    if (error) throw new SupabaseQueryError(error);
    return updated;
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

  async setPaymentIntentIfOpen(
    id: string,
    chapterId: string,
    paymentIntentId: string,
  ): Promise<FinancialInvoice | null> {
    const { data, error } = await this.supabase
      .from('financial_invoices')
      .update({
        stripe_payment_intent_id: paymentIntentId,
        last_payment_attempt_at: new Date().toISOString(),
        last_payment_failed_at: null,
        last_payment_failure_reason: null,
      } satisfies TablesUpdate<'financial_invoices'>)
      .eq('id', id)
      .eq('chapter_id', chapterId)
      .eq('status', 'OPEN')
      .select()
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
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
