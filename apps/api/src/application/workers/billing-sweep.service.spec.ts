import type { BillingReminderService } from '../services/billing-reminder.service';
import type { BillingService } from '../services/billing.service';
import type { FreeMonthsService } from '../services/free-months.service';
import type { PlanChangeService } from '../services/plan-change.service';
import { BillingSweepService } from './billing-sweep.service';

describe('BillingSweepService', () => {
  const start = jest.fn();
  const check = jest.fn();
  const remind = jest.fn();
  const free = jest.fn();
  let sweep: BillingSweepService;

  beforeEach(() => {
    start.mockReset().mockResolvedValue({ started: 0, failed: 0 });
    check.mockReset().mockResolvedValue({ corrected: 0, failed: 0 });
    remind.mockReset().mockResolvedValue({ sent: 0, failed: 0 });
    free.mockReset().mockResolvedValue({ given: 0, failed: 0 });
    sweep = new BillingSweepService(
      {
        startMissingSubscriptions: start,
        checkSubscriptions: check,
      } as unknown as BillingService,
      { sendDue: remind } as unknown as BillingReminderService,
      { emailUnsent: jest.fn() } as unknown as PlanChangeService,
      { sweep: free } as unknown as FreeMonthsService,
    );
  });

  it('never overlaps a job with itself, and runs it again once done', async () => {
    let finish!: () => void;
    start.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = () => resolve({ started: 1, failed: 0 });
      }),
    );

    const first = sweep.handleMissingSubscriptions();
    await sweep.handleMissingSubscriptions();
    expect(start).toHaveBeenCalledTimes(1);
    // A slow one holds up only itself.
    await sweep.handleSubscriptionCheck();
    await sweep.handleBillingReminders();
    await sweep.handleFreeMonths();
    expect(check).toHaveBeenCalledTimes(1);
    expect(remind).toHaveBeenCalledTimes(1);
    expect(free).toHaveBeenCalledTimes(1);

    finish();
    await first;
    await sweep.handleMissingSubscriptions();
    expect(start).toHaveBeenCalledTimes(2);
  });

  it('runs again after a tick that failed', async () => {
    start.mockRejectedValueOnce(new Error('database down'));
    await sweep.handleMissingSubscriptions().catch(() => undefined);
    await sweep.handleMissingSubscriptions();
    expect(start).toHaveBeenCalledTimes(2);
  });
});
