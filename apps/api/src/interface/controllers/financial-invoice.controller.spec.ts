import { NotFoundError } from '#domain/errors/domain-error';
import { FinancialInvoiceController } from './financial-invoice.controller';

/**
 * The retired `/v1/invoices` routes, kept only for the mobile builds already
 * in the stores (Paul, 2026-12-18): they answer as if the member had no
 * invoices, and never reach the tables.
 */
describe('FinancialInvoiceController (retired)', () => {
  const controller = new FinancialInvoiceController();
  const ID = '00000000-0000-4000-8000-000000000001';

  it('lists no invoices, whoever asks and for whom', () => {
    expect(controller.list({})).toEqual([]);
    expect(controller.list({ user_id: ID })).toEqual([]);
  });

  it('lists nothing overdue', () => {
    expect(controller.listOverdue()).toEqual([]);
  });

  it('has no invoice to read', () => {
    expect(() => controller.getOne(ID)).toThrow(NotFoundError);
  });

  it('has no invoice to move to another status', () => {
    expect(() => controller.transitionStatus(ID, { status: 'PAID' })).toThrow(
      NotFoundError,
    );
  });

  it('has no invoice to pay', () => {
    expect(() => controller.createPaymentIntent(ID)).toThrow(NotFoundError);
  });
});
