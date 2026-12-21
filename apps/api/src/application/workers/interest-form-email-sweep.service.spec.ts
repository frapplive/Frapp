import type { InterestFormService } from '../services/interest-form.service';
import { InterestFormEmailSweepService } from './interest-form-email-sweep.service';

describe('InterestFormEmailSweepService', () => {
  it('tries the owed push-up emails each tick', async () => {
    const retryPushUpEmails = jest
      .fn()
      .mockResolvedValue({ sent: 1, failed: 0 });
    const sweep = new InterestFormEmailSweepService({
      retryPushUpEmails,
    } as unknown as InterestFormService);
    await sweep.handlePushUpEmailRetry();
    expect(retryPushUpEmails).toHaveBeenCalledTimes(1);
  });

  it("doesn't start a tick while one is still running", async () => {
    let finish: () => void = () => undefined;
    const retryPushUpEmails = jest.fn().mockReturnValue(
      new Promise((resolve) => {
        finish = () => resolve({ sent: 0, failed: 0 });
      }),
    );
    const sweep = new InterestFormEmailSweepService({
      retryPushUpEmails,
    } as unknown as InterestFormService);
    const first = sweep.handlePushUpEmailRetry();
    await sweep.handlePushUpEmailRetry();
    finish();
    await first;
    expect(retryPushUpEmails).toHaveBeenCalledTimes(1);
  });
});
