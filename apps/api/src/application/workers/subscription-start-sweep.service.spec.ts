import type { BillingService } from '../services/billing.service';
import { SubscriptionStartSweepService } from './subscription-start-sweep.service';

describe('SubscriptionStartSweepService', () => {
  const sweepOver = (startMissingSubscriptions: jest.Mock) =>
    new SubscriptionStartSweepService({
      startMissingSubscriptions,
    } as unknown as BillingService);

  it('never overlaps itself, and runs again once a tick is done', async () => {
    let finish!: () => void;
    const start = jest.fn().mockReturnValueOnce(
      new Promise((resolve) => {
        finish = () => resolve({ started: 1, failed: 0 });
      }),
    );
    start.mockResolvedValue({ started: 0, failed: 0 });
    const sweep = sweepOver(start);

    const first = sweep.handleMissingSubscriptions();
    await sweep.handleMissingSubscriptions();
    expect(start).toHaveBeenCalledTimes(1);

    finish();
    await first;
    await sweep.handleMissingSubscriptions();
    expect(start).toHaveBeenCalledTimes(2);
  });

  it('runs again after a tick that failed', async () => {
    const start = jest
      .fn()
      .mockRejectedValueOnce(new Error('database down'))
      .mockResolvedValue({ started: 0, failed: 0 });
    const sweep = sweepOver(start);

    await sweep.handleMissingSubscriptions().catch(() => undefined);
    await sweep.handleMissingSubscriptions();
    expect(start).toHaveBeenCalledTimes(2);
  });
});
