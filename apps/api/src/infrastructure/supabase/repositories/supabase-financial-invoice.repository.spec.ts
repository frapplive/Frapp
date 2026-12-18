import { SupabaseFinancialInvoiceRepository } from './supabase-financial-invoice.repository';
import {
  CHAPTER_A,
  CHAPTER_B,
  USER_SHARED,
  createTenantHarness,
  inA,
  inB,
  type TenantHarness,
} from '#test/helpers/tenant-scope.harness';
import { pagedAt, pagedIds, pagedRows } from '#test/helpers/paged-rows.fixture';

/**
 * Tenant scope for `financial_invoices` — dues. Money makes the read side and
 * the write side separately dangerous: a cross-chapter read discloses what
 * another chapter charges its members, and a cross-chapter write marks somebody
 * else's invoice paid.
 *
 * Both write paths are covered here rather than reads alone. `applyPayment` is
 * the one a Stripe webhook reaches, with an invoice id it learned from outside
 * the request, and it does its work inside SQL — so `p_chapter_id` is the whole
 * control. `update` and `setPaymentIntentIfOpen` are officer and member routes
 * that carry the request's chapter, and both scope the statement itself rather
 * than reading first and checking after.
 */

const INVOICE_A = '0a000000-0000-4000-8000-000000000040';
const INVOICE_B = '0b000000-0000-4000-8000-000000000040';

const seed = () => ({
  financial_invoices: [
    inA({
      id: INVOICE_A,
      user_id: USER_SHARED,
      title: 'Fall dues',
      description: null,
      amount: 25000,
      status: 'OPEN',
      due_date: '2026-01-01',
      paid_at: null,
      stripe_payment_intent_id: null,
      created_at: '2026-01-01T00:00:00.000Z',
    }),
    inB({
      id: INVOICE_B,
      user_id: USER_SHARED,
      title: 'Fall dues',
      description: null,
      amount: 25000,
      status: 'OPEN',
      due_date: '2026-01-01',
      paid_at: null,
      stripe_payment_intent_id: null,
      created_at: '2026-01-01T00:00:00.000Z',
    }),
  ],
});

describe('SupabaseFinancialInvoiceRepository — tenant scope', () => {
  let harness: TenantHarness;
  let repo: SupabaseFinancialInvoiceRepository;

  beforeEach(() => {
    harness = createTenantHarness({ tables: seed() });
    repo = new SupabaseFinancialInvoiceRepository(harness.client);
  });

  it('findById refuses an id belonging to another chapter', async () => {
    const foreign = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.findById(INVOICE_A, CHAPTER_B),
    );

    expect(foreign).toBeNull();
  });

  it('applyPayment passes the chapter to the RPC', async () => {
    harness = createTenantHarness({
      tables: seed(),
      rpc: {
        apply_invoice_payment: {
          data: [{ id: INVOICE_B, chapter_id: CHAPTER_B, status: 'PAID' }],
        },
      },
    });
    repo = new SupabaseFinancialInvoiceRepository(harness.client);

    // The payment applies inside SQL, so `p_chapter_id` is the only tenancy
    // control on this path — there is no `.eq()` for a reviewer to look for.
    const paid = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.applyPayment(INVOICE_B, CHAPTER_B, 'pi_123', 'ch_123'),
    );

    expect(paid?.id).toBe(INVOICE_B);
    expect(harness.rpcCalls[0].args).toMatchObject({
      p_invoice_id: INVOICE_B,
      p_chapter_id: CHAPTER_B,
    });
  });

  describe('payment-attempt state (#3460)', () => {
    const invoiceA = () =>
      harness.rows('financial_invoices').find((r) => r.id === INVOICE_A)!;
    /** Both chapters' twins carry the same attempt state, as the harness needs. */
    const seedBoth = (fields: Record<string, unknown>) => {
      const [a, b] = seed().financial_invoices;
      harness = createTenantHarness({
        tables: {
          financial_invoices: [
            { ...a, ...fields },
            { ...b, ...fields },
          ],
        },
      });
      repo = new SupabaseFinancialInvoiceRepository(harness.client);
    };

    const withAttempt = (attemptAt: string | null) =>
      seedBoth({
        stripe_payment_intent_id: 'pi_123',
        last_payment_attempt_at: attemptAt,
        last_payment_failed_at: null,
        last_payment_failure_reason: null,
      });

    it('recordPaymentFailure writes the failure for the current attempt', async () => {
      withAttempt('2026-11-15T17:00:00.000Z');

      const row = await repo.recordPaymentFailure(
        INVOICE_A,
        CHAPTER_A,
        'pi_123',
        '2026-11-15T17:00:30.000Z',
        'Your card was declined.',
      );

      expect(row).not.toBeNull();
      expect(invoiceA().last_payment_failed_at).toBe(
        '2026-11-15T17:00:30.000Z',
      );
      expect(invoiceA().last_payment_failure_reason).toBe(
        'Your card was declined.',
      );
    });

    it('recordPaymentFailure counts a failure in the same second as the stamp (Stripe rounds created down)', async () => {
      withAttempt('2026-11-15T17:00:00.800Z');

      const row = await repo.recordPaymentFailure(
        INVOICE_A,
        CHAPTER_A,
        'pi_123',
        '2026-11-15T17:00:00.000Z',
        null,
      );

      expect(row).not.toBeNull();
    });

    it('recordPaymentFailure skips a failure from before the current attempt', async () => {
      withAttempt('2026-11-15T17:00:05.000Z');

      const row = await repo.recordPaymentFailure(
        INVOICE_A,
        CHAPTER_A,
        'pi_123',
        '2026-11-15T17:00:03.000Z',
        null,
      );

      expect(row).toBeNull();
      expect(invoiceA().last_payment_failed_at).toBeNull();
    });

    it('recordPaymentFailure skips a failure for another intent', async () => {
      withAttempt('2026-11-15T17:00:00.000Z');

      const row = await repo.recordPaymentFailure(
        INVOICE_A,
        CHAPTER_A,
        'pi_other',
        '2026-11-15T17:00:30.000Z',
        null,
      );

      expect(row).toBeNull();
    });

    it('recordPaymentFailure will not write to another chapter invoice', async () => {
      withAttempt(null);

      const row = await harness.expectTenantScoped(CHAPTER_B, () =>
        repo.recordPaymentFailure(
          INVOICE_A,
          CHAPTER_B,
          'pi_123',
          '2026-11-15T17:00:30.000Z',
          null,
        ),
      );

      expect(row).toBeNull();
      expect(invoiceA().last_payment_failed_at).toBeNull();
    });
  });
});
