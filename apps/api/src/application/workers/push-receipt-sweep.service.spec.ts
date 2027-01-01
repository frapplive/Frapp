import { Test } from '@nestjs/testing';
import * as Sentry from '@sentry/nestjs';
import { NotificationService } from '../services/notification.service';
import { PushReceiptSweepService } from './push-receipt-sweep.service';

jest.mock('@sentry/nestjs', () => ({
  ...jest.requireActual<object>('@sentry/nestjs'),
  captureException: jest.fn(() => 'event-exception'),
  captureMessage: jest.fn(() => 'event-message'),
}));

const captureException = jest.mocked(Sentry.captureException);

describe('PushReceiptSweepService', () => {
  let service: PushReceiptSweepService;
  let sweepPushReceipts: jest.Mock;

  beforeEach(async () => {
    captureException.mockClear();
    sweepPushReceipts = jest.fn().mockResolvedValue({ read: 0, pruned: 0 });

    const mod = await Test.createTestingModule({
      providers: [
        PushReceiptSweepService,
        { provide: NotificationService, useValue: { sweepPushReceipts } },
      ],
    }).compile();

    service = mod.get(PushReceiptSweepService);
  });

  describe('handlePushReceiptSweep (#1517)', () => {
    it('reads push receipts against the real clock', async () => {
      await service.handlePushReceiptSweep();
      expect(sweepPushReceipts).toHaveBeenCalledWith(expect.any(Date));
    });

    it('does not let a failed receipt read escape the cron handler', async () => {
      sweepPushReceipts.mockRejectedValue(new Error('boom'));
      await expect(service.handlePushReceiptSweep()).resolves.toBeUndefined();
      expect(captureException).toHaveBeenCalledTimes(1);
    });
  });
});
