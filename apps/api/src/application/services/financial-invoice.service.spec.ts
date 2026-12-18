import * as caughtFailure from '../../infrastructure/observability/report-caught-failure';
import { Test, TestingModule } from '@nestjs/testing';
import { FinancialInvoiceService } from './financial-invoice.service';
import { FINANCIAL_INVOICE_REPOSITORY } from '#domain/repositories/financial-invoice.repository.interface';
import type { IFinancialInvoiceRepository } from '#domain/repositories/financial-invoice.repository.interface';
import { FINANCIAL_TRANSACTION_REPOSITORY } from '#domain/repositories/financial-transaction.repository.interface';
import type { IFinancialTransactionRepository } from '#domain/repositories/financial-transaction.repository.interface';
import type { FinancialInvoice } from '#domain/entities/financial-invoice.entity';
import { NotificationService } from './notification.service';

describe('FinancialInvoiceService', () => {
  let service: FinancialInvoiceService;
  let mockInvoiceRepo: jest.Mocked<IFinancialInvoiceRepository>;
  let mockTransactionRepo: jest.Mocked<IFinancialTransactionRepository>;
  let mockNotificationService: jest.Mocked<
    Pick<NotificationService, 'notifyUser' | 'notifyChapter'>
  >;

  const baseInvoice: FinancialInvoice = {
    id: 'inv-1',
    chapter_id: 'ch-1',
    user_id: 'user-1',
    title: 'Fall 2026 Dues',
    description: 'Semester dues payment',
    amount: 15000,
    status: 'DRAFT',
    due_date: '2026-09-15',
    paid_at: null,
    stripe_payment_intent_id: null,
    last_payment_attempt_at: null,
    last_payment_failed_at: null,
    last_payment_failure_reason: null,
    created_at: '2026-08-01T00:00:00.000Z',
  };

  beforeEach(async () => {
    mockInvoiceRepo = {
      findById: jest.fn(),
      applyPayment: jest.fn(),
      recordPaymentFailure: jest.fn(),
    };

    mockTransactionRepo = {
      findByInvoice: jest.fn().mockResolvedValue([]),
    };

    mockNotificationService = {
      notifyUser: jest.fn().mockResolvedValue(undefined),
      notifyChapter: jest.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        FinancialInvoiceService,
        {
          provide: FINANCIAL_INVOICE_REPOSITORY,
          useValue: mockInvoiceRepo,
        },
        {
          provide: FINANCIAL_TRANSACTION_REPOSITORY,
          useValue: mockTransactionRepo,
        },
        { provide: NotificationService, useValue: mockNotificationService },
      ],
    }).compile();

    service = module.get(FinancialInvoiceService);
  });

  describe('applyStripePaymentSuccess', () => {
    const paidInvoice: FinancialInvoice = {
      ...baseInvoice,
      status: 'PAID',
      paid_at: '2026-09-10T00:00:00.000Z',
      stripe_payment_intent_id: 'pi_1',
    };

    it('should apply the payment and notify the invoice owner', async () => {
      mockInvoiceRepo.applyPayment.mockResolvedValue(paidInvoice);

      await service.applyStripePaymentSuccess({
        invoiceId: 'inv-1',
        chapterId: 'ch-1',
        paymentIntentId: 'pi_1',
        chargeId: 'ch_charge_1',
      });

      expect(mockInvoiceRepo.applyPayment).toHaveBeenCalledWith(
        'inv-1',
        'ch-1',
        'pi_1',
        'ch_charge_1',
      );
      expect(mockNotificationService.notifyUser).toHaveBeenCalledWith(
        'user-1',
        'ch-1',
        expect.objectContaining({
          category: 'billing',
          title: 'Payment received',
        }),
      );
    });

    const ledgerRow = (chargeId: string | null) => ({
      id: 'txn-1',
      chapter_id: 'ch-1',
      invoice_id: 'inv-1',
      amount: 15000,
      type: 'PAYMENT' as const,
      stripe_charge_id: chargeId,
      created_at: '2026-09-10T00:00:00.000Z',
    });

    it('should silently no-op on duplicate delivery for an already PAID invoice', async () => {
      mockInvoiceRepo.applyPayment.mockResolvedValue(null);
      mockInvoiceRepo.findById.mockResolvedValue(paidInvoice);
      // True redelivery: this exact charge already has its ledger row.
      mockTransactionRepo.findByInvoice.mockResolvedValue([
        ledgerRow('ch_charge_1'),
      ]);
      const loggerWarnSpy = jest
        .spyOn(service['logger'], 'warn')
        .mockImplementation(() => {});
      const loggerLogSpy = jest
        .spyOn(service['logger'], 'log')
        .mockImplementation(() => {});

      await expect(
        service.applyStripePaymentSuccess({
          invoiceId: 'inv-1',
          chapterId: 'ch-1',
          paymentIntentId: 'pi_1',
          chargeId: 'ch_charge_1',
        }),
      ).resolves.toBeUndefined();

      expect(mockTransactionRepo.findByInvoice).toHaveBeenCalledWith('inv-1');
      // Already ledgered ⇒ benign duplicate, not a reconciliation alarm.
      expect(loggerWarnSpy).not.toHaveBeenCalled();
      expect(loggerLogSpy).toHaveBeenCalledWith(
        expect.stringContaining('duplicate delivery'),
      );
      expect(mockNotificationService.notifyUser).not.toHaveBeenCalled();

      loggerWarnSpy.mockRestore();
      loggerLogSpy.mockRestore();
    });

    it('should warn about an orphan charge when a second intent hits an already PAID invoice', async () => {
      mockInvoiceRepo.applyPayment.mockResolvedValue(null);
      mockInvoiceRepo.findById.mockResolvedValue(paidInvoice);
      // No ledger row carries this charge — real money moved with nothing
      // recorded against it.
      mockTransactionRepo.findByInvoice.mockResolvedValue([]);
      const loggerWarnSpy = jest
        .spyOn(service['logger'], 'warn')
        .mockImplementation(() => {});

      await expect(
        service.applyStripePaymentSuccess({
          invoiceId: 'inv-1',
          chapterId: 'ch-1',
          paymentIntentId: 'pi_other',
          chargeId: 'ch_charge_other',
        }),
      ).resolves.toBeUndefined();

      expect(loggerWarnSpy).toHaveBeenCalledWith(
        expect.stringContaining('reconcile manually'),
      );
      expect(mockNotificationService.notifyUser).not.toHaveBeenCalled();

      loggerWarnSpy.mockRestore();
    });

    it('should warn as ambiguous on a charge-less miss, even from the settling intent', async () => {
      mockInvoiceRepo.applyPayment.mockResolvedValue(null);
      // Same intent that settled the invoice, and the event carries no
      // latest_charge (older API versions omit it). This LOOKS like an
      // ordinary redelivery, but a cash-marked PAID that raced a real card
      // capture is indistinguishable: the manual path writes a null-charge
      // ledger row and the RPC preserves the stored intent id. Money is
      // involved, so the ambiguity must be surfaced, not assumed benign.
      mockInvoiceRepo.findById.mockResolvedValue(paidInvoice);
      const loggerWarnSpy = jest
        .spyOn(service['logger'], 'warn')
        .mockImplementation(() => {});
      const loggerLogSpy = jest
        .spyOn(service['logger'], 'log')
        .mockImplementation(() => {});

      await expect(
        service.applyStripePaymentSuccess({
          invoiceId: 'inv-1',
          chapterId: 'ch-1',
          paymentIntentId: 'pi_1',
          chargeId: null,
        }),
      ).resolves.toBeUndefined();

      expect(loggerWarnSpy).toHaveBeenCalledWith(
        expect.stringContaining('cannot be matched to the ledger'),
      );
      expect(loggerLogSpy).not.toHaveBeenCalled();
      // With no charge id there is nothing to match a ledger row against, so
      // the ledger scan is skipped entirely.
      expect(mockTransactionRepo.findByInvoice).not.toHaveBeenCalled();
      expect(mockNotificationService.notifyUser).not.toHaveBeenCalled();

      loggerWarnSpy.mockRestore();
      loggerLogSpy.mockRestore();
    });

    it('should warn on a charge-less success from an intent other than the one that settled the invoice', async () => {
      mockInvoiceRepo.applyPayment.mockResolvedValue(null);
      mockInvoiceRepo.findById.mockResolvedValue(paidInvoice); // settled by pi_1
      const loggerWarnSpy = jest
        .spyOn(service['logger'], 'warn')
        .mockImplementation(() => {});

      await expect(
        service.applyStripePaymentSuccess({
          invoiceId: 'inv-1',
          chapterId: 'ch-1',
          paymentIntentId: 'pi_second',
          chargeId: null,
        }),
      ).resolves.toBeUndefined();

      // A different intent captured money against an invoice already settled by
      // pi_1 — an orphan charge with no ledger row, even without a charge id.
      expect(loggerWarnSpy).toHaveBeenCalledWith(
        expect.stringContaining('cannot be matched to the ledger'),
      );
      expect(mockNotificationService.notifyUser).not.toHaveBeenCalled();

      loggerWarnSpy.mockRestore();
    });

    it('should resolve without notifying when the invoice was voided', async () => {
      mockInvoiceRepo.applyPayment.mockResolvedValue(null);
      mockInvoiceRepo.findById.mockResolvedValue({
        ...baseInvoice,
        status: 'VOID',
      });
      mockTransactionRepo.findByInvoice.mockResolvedValue([]);
      const loggerWarnSpy = jest
        .spyOn(service['logger'], 'warn')
        .mockImplementation(() => {});

      await expect(
        service.applyStripePaymentSuccess({
          invoiceId: 'inv-1',
          chapterId: 'ch-1',
          paymentIntentId: 'pi_1',
          chargeId: null,
        }),
      ).resolves.toBeUndefined();

      // A captured charge against a VOID invoice always needs a human.
      expect(loggerWarnSpy).toHaveBeenCalledWith(
        expect.stringContaining('VOID invoice inv-1'),
      );
      expect(mockNotificationService.notifyUser).not.toHaveBeenCalled();

      loggerWarnSpy.mockRestore();
    });

    it('should warn when the invoice is missing entirely on a CAS miss', async () => {
      mockInvoiceRepo.applyPayment.mockResolvedValue(null);
      mockInvoiceRepo.findById.mockResolvedValue(null);
      mockTransactionRepo.findByInvoice.mockResolvedValue([]);
      const loggerWarnSpy = jest
        .spyOn(service['logger'], 'warn')
        .mockImplementation(() => {});

      await expect(
        service.applyStripePaymentSuccess({
          invoiceId: 'inv-1',
          chapterId: 'ch-1',
          paymentIntentId: 'pi_1',
          chargeId: 'ch_charge_1',
        }),
      ).resolves.toBeUndefined();

      expect(loggerWarnSpy).toHaveBeenCalledWith(
        expect.stringContaining('missing invoice inv-1'),
      );

      loggerWarnSpy.mockRestore();
    });

    it('should swallow notification failures, and report them (#4096)', async () => {
      mockInvoiceRepo.applyPayment.mockResolvedValue(paidInvoice);
      mockNotificationService.notifyUser.mockRejectedValue(
        new Error('push provider down'),
      );
      const reported = jest.spyOn(caughtFailure, 'reportCaughtFailure');

      await expect(
        service.applyStripePaymentSuccess({
          invoiceId: 'inv-1',
          chapterId: 'ch-1',
          paymentIntentId: 'pi_1',
          chargeId: 'ch_charge_1',
        }),
      ).resolves.toBeUndefined();
      expect(reported).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          level: 'warning',
          site: 'invoice-paid-notify',
        }),
      );
      reported.mockRestore();
    });
  });

  describe('notifyStripePaymentFailure (#717)', () => {
    const openInvoice: FinancialInvoice = {
      ...baseInvoice,
      status: 'OPEN',
    };

    it('notifies the invoice owner and does not change status', async () => {
      mockInvoiceRepo.findById.mockResolvedValue(openInvoice);

      await service.notifyStripePaymentFailure({
        invoiceId: 'inv-1',
        chapterId: 'ch-1',
        paymentIntentId: 'pi_1',
        failedAt: '2026-11-15T17:00:00.000Z',
        declineReason: 'Your card was declined.',
      });

      expect(mockInvoiceRepo.recordPaymentFailure).toHaveBeenCalledWith(
        'inv-1',
        'ch-1',
        'pi_1',
        '2026-11-15T17:00:00.000Z',
        'Your card was declined.',
      );
      expect(mockInvoiceRepo.applyPayment).not.toHaveBeenCalled();
      expect(mockNotificationService.notifyChapter).not.toHaveBeenCalled();
      expect(mockNotificationService.notifyUser).toHaveBeenCalledWith(
        'user-1',
        'ch-1',
        {
          title: 'Payment declined',
          body: 'Your payment for "Fall 2026 Dues" was declined: Your card was declined. Ask your treasurer how to pay.',
          priority: 'NORMAL',
          category: 'billing',
          data: { target: { screen: 'billing' } },
        },
      );
    });

    it('still notifies a real decline the attempt guard skipped (#3460)', async () => {
      mockInvoiceRepo.findById.mockResolvedValue(openInvoice);
      mockInvoiceRepo.recordPaymentFailure.mockResolvedValue(null);

      await service.notifyStripePaymentFailure({
        invoiceId: 'inv-1',
        chapterId: 'ch-1',
        paymentIntentId: 'pi_old',
        failedAt: '2026-11-15T17:00:00.000Z',
        declineReason: null,
      });

      expect(mockNotificationService.notifyUser).toHaveBeenCalledTimes(1);
    });

    it('omits the reason clause when Stripe sent none', async () => {
      mockInvoiceRepo.findById.mockResolvedValue(openInvoice);

      await service.notifyStripePaymentFailure({
        invoiceId: 'inv-1',
        chapterId: 'ch-1',
        paymentIntentId: 'pi_1',
        failedAt: '2026-11-15T17:00:00.000Z',
        declineReason: null,
      });

      expect(mockNotificationService.notifyUser).toHaveBeenCalledWith(
        'user-1',
        'ch-1',
        expect.objectContaining({
          body: 'Your payment for "Fall 2026 Dues" was declined. Ask your treasurer how to pay.',
        }),
      );
    });

    it('acks a missing invoice without notifying', async () => {
      mockInvoiceRepo.findById.mockResolvedValue(null);

      await expect(
        service.notifyStripePaymentFailure({
          invoiceId: 'inv-1',
          chapterId: 'ch-1',
          paymentIntentId: 'pi_1',
          failedAt: '2026-11-15T17:00:00.000Z',
          declineReason: 'declined',
        }),
      ).resolves.toBeUndefined();

      expect(mockNotificationService.notifyUser).not.toHaveBeenCalled();
    });

    it.each(['PAID', 'VOID', 'DRAFT'] as const)(
      'does not notify when the invoice is %s',
      async (status) => {
        mockInvoiceRepo.findById.mockResolvedValue({
          ...baseInvoice,
          status,
        });

        await service.notifyStripePaymentFailure({
          invoiceId: 'inv-1',
          chapterId: 'ch-1',
          paymentIntentId: 'pi_1',
          failedAt: '2026-11-15T17:00:00.000Z',
          declineReason: 'declined',
        });

        expect(mockNotificationService.notifyUser).not.toHaveBeenCalled();
        expect(mockInvoiceRepo.applyPayment).not.toHaveBeenCalled();
        expect(mockInvoiceRepo.recordPaymentFailure).not.toHaveBeenCalled();
      },
    );
  });
});
